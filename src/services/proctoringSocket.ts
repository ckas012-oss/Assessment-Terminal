import { LiveProctorSession, LiveViolationAlert, ViolationRecord } from '../types';

function getProctoringWsUrl(): string {
  if (typeof window === 'undefined') return '';
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/proctoring`;
}

function sendHttpFallback(event: Record<string, unknown>) {
  try {
    fetch('/api/proctoring/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Best-effort backup transport
  }
}

export interface CadetJoinPayload {
  sessionId: string;
  testId: string;
  testTitle: string;
  accessCode: string;
  instructorId?: string;
  cadetName: string;
  cadetId: string;
  section: string;
  startedAt: string;
  answeredCount: number;
  totalQuestions: number;
  currentQuestionIndex: number;
  timeRemainingSeconds: number;
  violationCount: number;
  maxViolations: number;
  violationLog: ViolationRecord[];
  isFullscreen: boolean;
}

export interface CadetProgressPayload {
  sessionId: string;
  answeredCount: number;
  currentQuestionIndex: number;
  timeRemainingSeconds: number;
  isFullscreen: boolean;
}

export interface CadetViolationPayload {
  alertId: string;
  sessionId: string;
  testId: string;
  testTitle: string;
  accessCode: string;
  instructorId?: string;
  cadetName: string;
  cadetId: string;
  section: string;
  violationType: ViolationRecord['type'];
  description: string;
  strikeCount: number;
  maxViolations: number;
  answeredCount: number;
  totalQuestions: number;
  currentQuestionIndex: number;
  timeRemainingSeconds: number;
  isFullscreen: boolean;
  timestamp: string;
}

export interface CadetProctorCallbacks {
  onProctorWarning?: (data: { message: string; instructorName: string; timestamp: string }) => void;
  onProctorTerminate?: (data: { reason: string; timestamp: string }) => void;
}

export class CadetProctorClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectAttempts = 0;
  private closedManually = false;
  private pendingQueue: Record<string, unknown>[] = [];
  private lastJoinPayload: CadetJoinPayload | null = null;
  private callbacks: CadetProctorCallbacks;

  constructor(callbacks: CadetProctorCallbacks = {}) {
    this.callbacks = callbacks;
  }

  connect(joinPayload: CadetJoinPayload) {
    this.closedManually = false;
    this.lastJoinPayload = joinPayload;
    this.openSocket();
  }

  private openSocket() {
    if (this.closedManually || typeof window === 'undefined') return;
    const url = getProctoringWsUrl();
    if (!url) return;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempts = 0;
        if (this.lastJoinPayload) {
          this.sendRaw({ type: 'cadet:join', payload: this.lastJoinPayload });
        }
        while (this.pendingQueue.length > 0) {
          const item = this.pendingQueue.shift();
          if (item) this.sendRaw(item);
        }
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          this.sendRaw({ type: 'ping' });
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'proctor:warning' && msg.payload) {
            this.callbacks.onProctorWarning?.(msg.payload);
          } else if (msg.type === 'proctor:terminate' && msg.payload) {
            this.callbacks.onProctorTerminate?.(msg.payload);
          }
        } catch {
          // Ignore non-JSON frames
        }
      };

      ws.onclose = () => {
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (!this.closedManually) {
          const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 10000);
          this.reconnectAttempts += 1;
          this.reconnectTimer = setTimeout(() => this.openSocket(), delay);
        }
      };

      ws.onerror = () => {
        // onclose handles reconnection
      };
    } catch {
      // Fallback handled by HTTP keepalive on critical events
    }
  }

  private sendRaw(event: Record<string, unknown>): boolean {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(event));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  sendProgress(payload: CadetProgressPayload) {
    if (this.lastJoinPayload) {
      this.lastJoinPayload = {
        ...this.lastJoinPayload,
        answeredCount: payload.answeredCount,
        currentQuestionIndex: payload.currentQuestionIndex,
        timeRemainingSeconds: payload.timeRemainingSeconds,
        isFullscreen: payload.isFullscreen,
      };
    }
    const event = { type: 'cadet:progress', payload };
    if (!this.sendRaw(event)) {
      sendHttpFallback(event);
    }
  }

  sendViolation(payload: CadetViolationPayload) {
    if (this.lastJoinPayload) {
      this.lastJoinPayload = {
        ...this.lastJoinPayload,
        violationCount: payload.strikeCount,
        answeredCount: payload.answeredCount,
        currentQuestionIndex: payload.currentQuestionIndex,
        timeRemainingSeconds: payload.timeRemainingSeconds,
        isFullscreen: payload.isFullscreen,
      };
    }
    const event = { type: 'cadet:violation', payload };
    const sent = this.sendRaw(event);
    if (!sent) {
      this.pendingQueue.push(event);
    }
    // Always also fire keepalive HTTP fallback (server deduplicates by alertId)
    // so sudden tab switches or window closes never drop a violation alert
    sendHttpFallback(event);
  }

  sendSubmit(payload: { sessionId: string; answeredCount: number; violationCount: number; forced: boolean }) {
    const event = { type: 'cadet:submit', payload };
    if (!this.sendRaw(event)) {
      sendHttpFallback(event);
    }
  }

  disconnect() {
    this.closedManually = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
  }
}

export interface InstructorMonitorCallbacks {
  onConnectionChange?: (connected: boolean) => void;
  onInit?: (data: { sessions: LiveProctorSession[]; alerts: LiveViolationAlert[] }) => void;
  onSessionUpserted?: (session: LiveProctorSession) => void;
  onViolationAlert?: (alert: LiveViolationAlert) => void;
  onAlertAcknowledged?: (alertId: string) => void;
  onAlertsAcknowledgedAll?: () => void;
}

export class InstructorMonitorClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectAttempts = 0;
  private closedManually = false;
  private instructorId?: string;
  private callbacks: InstructorMonitorCallbacks;

  constructor(callbacks: InstructorMonitorCallbacks = {}) {
    this.callbacks = callbacks;
  }

  connect(instructorId?: string) {
    this.closedManually = false;
    this.instructorId = instructorId;
    this.openSocket();
  }

  private openSocket() {
    if (this.closedManually || typeof window === 'undefined') return;
    const url = getProctoringWsUrl();
    if (!url) return;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.callbacks.onConnectionChange?.(true);
        this.send({
          type: 'instructor:subscribe',
          payload: { instructorId: this.instructorId },
        });
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          this.send({ type: 'ping' });
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'monitor:init' && msg.payload) {
            this.callbacks.onInit?.(msg.payload);
          } else if (msg.type === 'session:upserted' && msg.payload) {
            this.callbacks.onSessionUpserted?.(msg.payload);
          } else if (msg.type === 'violation:alert' && msg.payload) {
            this.callbacks.onViolationAlert?.(msg.payload);
          } else if (msg.type === 'alert:acknowledged' && msg.payload?.alertId) {
            this.callbacks.onAlertAcknowledged?.(msg.payload.alertId);
          } else if (msg.type === 'alerts:acknowledged_all') {
            this.callbacks.onAlertsAcknowledgedAll?.();
          }
        } catch {
          // Ignore malformed payloads
        }
      };

      ws.onclose = () => {
        this.callbacks.onConnectionChange?.(false);
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (!this.closedManually) {
          const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 10000);
          this.reconnectAttempts += 1;
          this.reconnectTimer = setTimeout(() => this.openSocket(), delay);
        }
      };

      ws.onerror = () => {
        // Handled by onclose
      };
    } catch {
      this.callbacks.onConnectionChange?.(false);
    }
  }

  private send(event: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(event));
        return;
      } catch {}
    }
    sendHttpFallback(event);
  }

  acknowledgeAlert(alertId: string) {
    this.send({ type: 'instructor:acknowledge_alert', payload: { alertId } });
  }

  acknowledgeAll() {
    this.send({ type: 'instructor:acknowledge_all', payload: { instructorId: this.instructorId } });
  }

  warnCadet(sessionId: string, message: string, instructorName?: string) {
    this.send({
      type: 'instructor:warn_cadet',
      payload: { sessionId, message, instructorName },
    });
  }

  terminateSession(sessionId: string, reason?: string) {
    this.send({
      type: 'instructor:terminate_session',
      payload: { sessionId, reason },
    });
  }

  clearFinished() {
    this.send({
      type: 'instructor:clear_finished',
      payload: { instructorId: this.instructorId },
    });
  }

  disconnect() {
    this.closedManually = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
  }
}

export function playViolationAlertChime(severity: 'warning' | 'critical' = 'warning') {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones = severity === 'critical' ? [880, 660, 880] : [740, 587];

    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = severity === 'critical' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.13);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 800);
  } catch {
    // AudioContext may be blocked until user interacts with page
  }
}
