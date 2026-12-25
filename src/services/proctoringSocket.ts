/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import { LiveProctorSession, LiveViolationAlert, ViolationRecord } from '../types';
import { proctorFirestoreService, sanitizeFirestoreDocId } from './firebaseClient';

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
  private progressSyncTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private closedManually = false;
  private pendingQueue: Record<string, unknown>[] = [];
  private lastJoinPayload: CadetJoinPayload | null = null;
  private currentSession: LiveProctorSession | null = null;
  private firestoreUnsub: (() => void) | null = null;
  private lastHandledWarningId: string | null = null;
  private terminateHandled = false;
  private callbacks: CadetProctorCallbacks;

  constructor(callbacks: CadetProctorCallbacks = {}) {
    this.callbacks = callbacks;
  }

  connect(joinPayload: CadetJoinPayload) {
    this.closedManually = false;
    this.terminateHandled = false;
    this.lastHandledWarningId = null;

    const safeSessionId = sanitizeFirestoreDocId(joinPayload.sessionId, 'sess');
    const normalizedPayload: CadetJoinPayload = {
      ...joinPayload,
      sessionId: safeSessionId,
    };
    this.lastJoinPayload = normalizedPayload;

    const now = new Date().toISOString();
    this.currentSession = {
      sessionId: safeSessionId,
      testId: normalizedPayload.testId,
      testTitle: normalizedPayload.testTitle,
      accessCode: normalizedPayload.accessCode,
      ...(normalizedPayload.instructorId ? { instructorId: normalizedPayload.instructorId } : {}),
      cadetName: normalizedPayload.cadetName,
      cadetId: normalizedPayload.cadetId,
      section: normalizedPayload.section,
      status: normalizedPayload.violationCount > 0 ? 'flagged' : 'active',
      startedAt: normalizedPayload.startedAt || now,
      lastHeartbeatAt: now,
      answeredCount: normalizedPayload.answeredCount,
      totalQuestions: normalizedPayload.totalQuestions,
      currentQuestionIndex: normalizedPayload.currentQuestionIndex,
      timeRemainingSeconds: normalizedPayload.timeRemainingSeconds,
      violationCount: normalizedPayload.violationCount,
      maxViolations: normalizedPayload.maxViolations,
      violationLog: [...(normalizedPayload.violationLog || [])],
      isFullscreen: normalizedPayload.isFullscreen,
      proctorWarningsSent: 0,
    };

    // 1. Immediately persist live session to Cloud Firestore for real-time cross-device monitoring
    proctorFirestoreService.upsertSession(this.currentSession).catch(() => {});

    // 2. Subscribe to instructor warnings & force-terminate commands via Firestore
    this.firestoreUnsub?.();
    this.firestoreUnsub = proctorFirestoreService.subscribeToCadetSession(safeSessionId, (remote) => {
      if (this.closedManually) return;
      if (remote.latestWarning && remote.latestWarning.id && remote.latestWarning.id !== this.lastHandledWarningId) {
        this.lastHandledWarningId = remote.latestWarning.id;
        this.callbacks.onProctorWarning?.({
          message: remote.latestWarning.message,
          instructorName: remote.latestWarning.instructorName,
          timestamp: remote.latestWarning.timestamp,
        });
      }
      if (remote.terminateCommand && !this.terminateHandled) {
        this.terminateHandled = true;
        this.callbacks.onProctorTerminate?.({
          reason: remote.terminateCommand.reason,
          timestamp: remote.terminateCommand.timestamp,
        });
      }
    });

    // 3. Fire HTTP join immediately so server has session even before/without WebSocket
    sendHttpFallback({ type: 'cadet:join', payload: normalizedPayload });

    // 4. Open WebSocket for ultra-low-latency direct streaming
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
            const warnKey = `${msg.payload.timestamp || ''}-${msg.payload.message || ''}`;
            if (warnKey !== this.lastHandledWarningId) {
              this.lastHandledWarningId = warnKey;
              this.callbacks.onProctorWarning?.(msg.payload);
            }
          } else if (msg.type === 'proctor:terminate' && msg.payload && !this.terminateHandled) {
            this.terminateHandled = true;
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
      // Fallback handled by Firestore + HTTP keepalive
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
    const safeSessionId = sanitizeFirestoreDocId(payload.sessionId, 'sess');
    const now = new Date().toISOString();

    if (this.lastJoinPayload) {
      this.lastJoinPayload = {
        ...this.lastJoinPayload,
        answeredCount: payload.answeredCount,
        currentQuestionIndex: payload.currentQuestionIndex,
        timeRemainingSeconds: payload.timeRemainingSeconds,
        isFullscreen: payload.isFullscreen,
      };
    }

    if (this.currentSession) {
      this.currentSession = {
        ...this.currentSession,
        lastHeartbeatAt: now,
        answeredCount: payload.answeredCount,
        currentQuestionIndex: payload.currentQuestionIndex,
        timeRemainingSeconds: payload.timeRemainingSeconds,
        isFullscreen: payload.isFullscreen,
      };

      // Debounce Firestore progress writes (>= 1.5s) to stay quota-efficient
      if (!this.progressSyncTimer) {
        this.progressSyncTimer = setTimeout(() => {
          this.progressSyncTimer = null;
          if (this.currentSession && !this.closedManually) {
            proctorFirestoreService.upsertSession(this.currentSession).catch(() => {});
          }
        }, 1500);
      }
    }

    const event = {
      type: 'cadet:progress',
      payload: {
        ...payload,
        sessionId: safeSessionId,
        ...(this.lastJoinPayload
          ? {
              testId: this.lastJoinPayload.testId,
              testTitle: this.lastJoinPayload.testTitle,
              accessCode: this.lastJoinPayload.accessCode,
              instructorId: this.lastJoinPayload.instructorId,
              cadetName: this.lastJoinPayload.cadetName,
              cadetId: this.lastJoinPayload.cadetId,
              section: this.lastJoinPayload.section,
              totalQuestions: this.lastJoinPayload.totalQuestions,
              maxViolations: this.lastJoinPayload.maxViolations,
            }
          : {}),
      },
    };
    if (!this.sendRaw(event)) {
      sendHttpFallback(event);
    }
  }

  sendViolation(payload: CadetViolationPayload) {
    const safeSessionId = sanitizeFirestoreDocId(payload.sessionId, 'sess');
    const safeAlertId = sanitizeFirestoreDocId(payload.alertId, 'alert');
    const now = payload.timestamp || new Date().toISOString();
    const record: ViolationRecord = {
      timestamp: now,
      type: payload.violationType,
      description: payload.description,
    };

    const nextStatus: LiveProctorSession['status'] =
      payload.strikeCount >= payload.maxViolations ? 'auto_submitted' : 'flagged';

    const existingLog = this.currentSession?.violationLog || this.lastJoinPayload?.violationLog || [];
    const nextLog = [...existingLog, record].slice(-500);

    if (this.lastJoinPayload) {
      this.lastJoinPayload = {
        ...this.lastJoinPayload,
        violationCount: payload.strikeCount,
        violationLog: nextLog,
        answeredCount: payload.answeredCount,
        currentQuestionIndex: payload.currentQuestionIndex,
        timeRemainingSeconds: payload.timeRemainingSeconds,
        isFullscreen: payload.isFullscreen,
      };
    }

    this.currentSession = {
      sessionId: safeSessionId,
      testId: payload.testId,
      testTitle: payload.testTitle,
      accessCode: payload.accessCode,
      ...(payload.instructorId ? { instructorId: payload.instructorId } : {}),
      cadetName: payload.cadetName,
      cadetId: payload.cadetId,
      section: payload.section,
      status: nextStatus,
      startedAt: this.currentSession?.startedAt || this.lastJoinPayload?.startedAt || now,
      lastHeartbeatAt: now,
      answeredCount: payload.answeredCount,
      totalQuestions: payload.totalQuestions,
      currentQuestionIndex: payload.currentQuestionIndex,
      timeRemainingSeconds: payload.timeRemainingSeconds,
      violationCount: payload.strikeCount,
      maxViolations: payload.maxViolations,
      violationLog: nextLog,
      isFullscreen: payload.isFullscreen,
      proctorWarningsSent: this.currentSession?.proctorWarningsSent || 0,
    };

    const alert: LiveViolationAlert = {
      alertId: safeAlertId,
      sessionId: safeSessionId,
      testId: payload.testId,
      testTitle: payload.testTitle,
      accessCode: payload.accessCode,
      ...(payload.instructorId ? { instructorId: payload.instructorId } : {}),
      cadetName: payload.cadetName,
      cadetId: payload.cadetId,
      section: payload.section,
      violationType: payload.violationType,
      description: payload.description,
      strikeCount: payload.strikeCount,
      maxViolations: payload.maxViolations,
      severity: payload.strikeCount >= payload.maxViolations ? 'critical' : 'warning',
      timestamp: now,
      acknowledged: false,
    };

    // 1. Immediately push violation alert + updated session to Cloud Firestore (real-time cross-device)
    proctorFirestoreService.recordViolation(this.currentSession, alert).catch(() => {});

    // 2. Push over WebSocket AND keepalive HTTP fallback (server deduplicates by alertId)
    const normalizedEvent = {
      type: 'cadet:violation',
      payload: {
        ...payload,
        alertId: safeAlertId,
        sessionId: safeSessionId,
        timestamp: now,
      },
    };
    const sent = this.sendRaw(normalizedEvent);
    if (!sent) {
      this.pendingQueue.push(normalizedEvent);
    }
    sendHttpFallback(normalizedEvent);
  }

  sendSubmit(payload: { sessionId: string; answeredCount: number; violationCount: number; forced: boolean }) {
    const safeSessionId = sanitizeFirestoreDocId(payload.sessionId, 'sess');
    const now = new Date().toISOString();

    if (this.progressSyncTimer) {
      clearTimeout(this.progressSyncTimer);
      this.progressSyncTimer = null;
    }

    if (this.currentSession) {
      this.currentSession = {
        ...this.currentSession,
        lastHeartbeatAt: now,
        answeredCount: payload.answeredCount,
        violationCount: Math.max(this.currentSession.violationCount, payload.violationCount),
        status: payload.forced ? 'auto_submitted' : 'submitted',
      };
      proctorFirestoreService.upsertSession(this.currentSession).catch(() => {});
    }

    const event = {
      type: 'cadet:submit',
      payload: {
        ...payload,
        sessionId: safeSessionId,
      },
    };
    if (!this.sendRaw(event)) {
      sendHttpFallback(event);
    }
  }

  disconnect() {
    this.closedManually = true;
    if (this.progressSyncTimer) {
      clearTimeout(this.progressSyncTimer);
      this.progressSyncTimer = null;
    }
    if (this.firestoreUnsub) {
      this.firestoreUnsub();
      this.firestoreUnsub = null;
    }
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

function mergeSessionRecords(
  existing: LiveProctorSession | undefined,
  incoming: LiveProctorSession
): LiveProctorSession {
  if (!existing) return incoming;
  const existingTime = Date.parse(existing.lastHeartbeatAt || '') || 0;
  const incomingTime = Date.parse(incoming.lastHeartbeatAt || '') || 0;
  const isTerminal = (s: LiveProctorSession['status']) => s === 'submitted' || s === 'auto_submitted';

  const newer = incomingTime >= existingTime ? incoming : existing;
  const older = incomingTime >= existingTime ? existing : incoming;

  const mergedLog =
    (incoming.violationLog?.length || 0) >= (existing.violationLog?.length || 0)
      ? incoming.violationLog || []
      : existing.violationLog || [];
  const mergedViolationCount = Math.max(
    existing.violationCount || 0,
    incoming.violationCount || 0,
    mergedLog.length
  );

  let status = newer.status;
  if (isTerminal(existing.status) && !isTerminal(incoming.status)) {
    status = existing.status;
  } else if (isTerminal(incoming.status)) {
    status = incoming.status;
  } else if (mergedViolationCount > 0 && status === 'active') {
    status = 'flagged';
  }

  return {
    ...older,
    ...newer,
    status,
    violationCount: mergedViolationCount,
    violationLog: mergedLog,
    proctorWarningsSent: Math.max(existing.proctorWarningsSent || 0, incoming.proctorWarningsSent || 0),
  };
}

export class InstructorMonitorClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private firestoreUnsub: (() => void) | null = null;
  private reconnectAttempts = 0;
  private closedManually = false;
  private instructorId?: string;
  private wsConnected = false;
  private firestoreConnected = false;
  private initialFirestoreAlertsLoaded = false;
  private sessionsById = new Map<string, LiveProctorSession>();
  private alertsById = new Map<string, LiveViolationAlert>();
  private knownAlertIds = new Set<string>();
  private callbacks: InstructorMonitorCallbacks;

  constructor(callbacks: InstructorMonitorCallbacks = {}) {
    this.callbacks = callbacks;
  }

  private emitConnectionStatus() {
    this.callbacks.onConnectionChange?.(this.wsConnected || this.firestoreConnected);
  }

  private getSortedSessions(): LiveProctorSession[] {
    return Array.from(this.sessionsById.values()).sort(
      (a, b) => new Date(b.lastHeartbeatAt).getTime() - new Date(a.lastHeartbeatAt).getTime()
    );
  }

  private getSortedAlerts(): LiveViolationAlert[] {
    return Array.from(this.alertsById.values())
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 100);
  }

  private emitFullSnapshot() {
    this.callbacks.onInit?.({
      sessions: this.getSortedSessions(),
      alerts: this.getSortedAlerts(),
    });
  }

  connect(instructorId?: string) {
    this.closedManually = false;
    this.instructorId = instructorId;
    this.initialFirestoreAlertsLoaded = false;
    this.sessionsById.clear();
    this.alertsById.clear();
    this.knownAlertIds.clear();

    // 1. Primary cross-device real-time transport: Cloud Firestore onSnapshot
    this.firestoreUnsub?.();
    this.firestoreUnsub = proctorFirestoreService.subscribeToInstructorMonitor(instructorId, {
      onStatus: (connected) => {
        this.firestoreConnected = connected;
        this.emitConnectionStatus();
      },
      onSessions: (remoteSessions) => {
        const remoteIds = new Set(remoteSessions.map((s) => s.sessionId));
        for (const remote of remoteSessions) {
          const merged = mergeSessionRecords(this.sessionsById.get(remote.sessionId), remote);
          this.sessionsById.set(remote.sessionId, merged);
        }
        // Remove sessions deleted via Clear Completed in Firestore
        for (const [id, sess] of this.sessionsById.entries()) {
          if (
            !remoteIds.has(id) &&
            (sess.status === 'submitted' || sess.status === 'auto_submitted' || sess.status === 'disconnected')
          ) {
            this.sessionsById.delete(id);
          }
        }
        this.emitFullSnapshot();
      },
      onAlerts: (remoteAlerts) => {
        const newlyArrivedAlerts: LiveViolationAlert[] = [];
        for (const alert of remoteAlerts) {
          const existing = this.alertsById.get(alert.alertId);
          const merged: LiveViolationAlert = existing
            ? { ...existing, ...alert, acknowledged: Boolean(existing.acknowledged || alert.acknowledged) }
            : alert;
          this.alertsById.set(alert.alertId, merged);

          if (!this.knownAlertIds.has(alert.alertId)) {
            this.knownAlertIds.add(alert.alertId);
            if (this.initialFirestoreAlertsLoaded && !merged.acknowledged) {
              newlyArrivedAlerts.push(merged);
            }
          }
        }

        if (!this.initialFirestoreAlertsLoaded) {
          this.initialFirestoreAlertsLoaded = true;
          this.emitFullSnapshot();
        } else {
          this.emitFullSnapshot();
          for (const fresh of newlyArrivedAlerts) {
            this.callbacks.onViolationAlert?.(fresh);
          }
        }
      },
    });

    // 2. Initial HTTP snapshot fallback (for same-origin server memory state)
    this.fetchInitialHttpSnapshot();

    // 3. Secondary ultra-low-latency transport: WebSocket
    this.openSocket();
  }

  private async fetchInitialHttpSnapshot() {
    if (typeof window === 'undefined') return;
    try {
      const qs = this.instructorId ? `?instructorId=${encodeURIComponent(this.instructorId)}` : '';
      const res = await fetch(`/api/proctoring/sessions${qs}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (this.closedManually) return;
      let changed = false;
      for (const s of (data.sessions || []) as LiveProctorSession[]) {
        if (s?.sessionId) {
          this.sessionsById.set(s.sessionId, mergeSessionRecords(this.sessionsById.get(s.sessionId), s));
          changed = true;
        }
      }
      for (const a of (data.alerts || []) as LiveViolationAlert[]) {
        if (a?.alertId) {
          const existing = this.alertsById.get(a.alertId);
          this.alertsById.set(a.alertId, existing ? { ...existing, ...a, acknowledged: Boolean(existing.acknowledged || a.acknowledged) } : a);
          this.knownAlertIds.add(a.alertId);
          changed = true;
        }
      }
      if (changed) {
        this.emitFullSnapshot();
      }
    } catch {
      // Firestore listener remains active
    }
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
        this.wsConnected = true;
        this.emitConnectionStatus();
        this.sendWsOnly({
          type: 'instructor:subscribe',
          payload: { instructorId: this.instructorId },
        });
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          this.sendWsOnly({ type: 'ping' });
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'monitor:init' && msg.payload) {
            const incomingSessions = (msg.payload.sessions || []) as LiveProctorSession[];
            const incomingAlerts = (msg.payload.alerts || []) as LiveViolationAlert[];
            for (const s of incomingSessions) {
              if (s?.sessionId) {
                this.sessionsById.set(s.sessionId, mergeSessionRecords(this.sessionsById.get(s.sessionId), s));
              }
            }
            for (const a of incomingAlerts) {
              if (a?.alertId) {
                const existing = this.alertsById.get(a.alertId);
                this.alertsById.set(a.alertId, existing ? { ...existing, ...a, acknowledged: Boolean(existing.acknowledged || a.acknowledged) } : a);
                this.knownAlertIds.add(a.alertId);
              }
            }
            this.emitFullSnapshot();
          } else if (msg.type === 'session:upserted' && msg.payload) {
            const incoming = msg.payload as LiveProctorSession;
            const merged = mergeSessionRecords(this.sessionsById.get(incoming.sessionId), incoming);
            this.sessionsById.set(merged.sessionId, merged);
            this.callbacks.onSessionUpserted?.(merged);
          } else if (msg.type === 'violation:alert' && msg.payload) {
            const alert = msg.payload as LiveViolationAlert;
            const existing = this.alertsById.get(alert.alertId);
            const merged: LiveViolationAlert = existing
              ? { ...existing, ...alert, acknowledged: Boolean(existing.acknowledged || alert.acknowledged) }
              : alert;
            this.alertsById.set(alert.alertId, merged);
            if (!this.knownAlertIds.has(alert.alertId)) {
              this.knownAlertIds.add(alert.alertId);
              this.callbacks.onViolationAlert?.(merged);
            }
          } else if (msg.type === 'alert:acknowledged' && msg.payload?.alertId) {
            const existing = this.alertsById.get(msg.payload.alertId);
            if (existing) {
              this.alertsById.set(existing.alertId, { ...existing, acknowledged: true });
            }
            this.callbacks.onAlertAcknowledged?.(msg.payload.alertId);
          } else if (msg.type === 'alerts:acknowledged_all') {
            for (const [id, alert] of this.alertsById.entries()) {
              this.alertsById.set(id, { ...alert, acknowledged: true });
            }
            this.callbacks.onAlertsAcknowledgedAll?.();
          }
        } catch {
          // Ignore malformed payloads
        }
      };

      ws.onclose = () => {
        this.wsConnected = false;
        this.emitConnectionStatus();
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
      this.wsConnected = false;
      this.emitConnectionStatus();
    }
  }

  private sendWsOnly(event: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(event));
      } catch {}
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
    const existing = this.alertsById.get(alertId);
    if (existing) {
      this.alertsById.set(alertId, { ...existing, acknowledged: true });
    }
    proctorFirestoreService.acknowledgeAlert(alertId).catch(() => {});
    this.send({ type: 'instructor:acknowledge_alert', payload: { alertId } });
  }

  acknowledgeAll() {
    const unackIds: string[] = [];
    for (const [id, alert] of this.alertsById.entries()) {
      if (!alert.acknowledged) {
        unackIds.push(id);
        this.alertsById.set(id, { ...alert, acknowledged: true });
      }
    }
    if (unackIds.length > 0) {
      proctorFirestoreService.acknowledgeAllAlerts(unackIds).catch(() => {});
    }
    this.send({ type: 'instructor:acknowledge_all', payload: { instructorId: this.instructorId } });
  }

  warnCadet(sessionId: string, message: string, instructorName?: string) {
    const now = new Date().toISOString();
    const existing = this.sessionsById.get(sessionId);
    const nextWarningsCount = (existing?.proctorWarningsSent || 0) + 1;
    const warning = {
      id: `warn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      message,
      instructorName: instructorName || 'Proctoring Instructor',
      timestamp: now,
    };
    if (existing) {
      const updated = {
        ...existing,
        proctorWarningsSent: nextWarningsCount,
        latestWarning: warning,
        lastHeartbeatAt: now,
      };
      this.sessionsById.set(sessionId, updated);
      this.callbacks.onSessionUpserted?.(updated);
    }
    proctorFirestoreService.sendWarning(sessionId, warning, nextWarningsCount).catch(() => {});
    this.send({
      type: 'instructor:warn_cadet',
      payload: { sessionId, message, instructorName },
    });
  }

  terminateSession(sessionId: string, reason?: string) {
    const now = new Date().toISOString();
    const finalReason = reason || 'Assessment terminated by proctoring instructor due to lockdown violations.';
    const existing = this.sessionsById.get(sessionId);
    if (existing) {
      const updated: LiveProctorSession = {
        ...existing,
        status: 'auto_submitted',
        lastHeartbeatAt: now,
        terminateCommand: { reason: finalReason, timestamp: now },
      };
      this.sessionsById.set(sessionId, updated);
      this.callbacks.onSessionUpserted?.(updated);
    }
    proctorFirestoreService.terminateSession(sessionId, finalReason, now).catch(() => {});
    this.send({
      type: 'instructor:terminate_session',
      payload: { sessionId, reason: finalReason },
    });
  }

  clearFinished() {
    const finishedIds: string[] = [];
    for (const [id, session] of this.sessionsById.entries()) {
      if (
        session.status === 'submitted' ||
        session.status === 'auto_submitted' ||
        session.status === 'disconnected'
      ) {
        finishedIds.push(id);
        this.sessionsById.delete(id);
      }
    }
    if (finishedIds.length > 0) {
      proctorFirestoreService.deleteFinishedSessions(finishedIds).catch(() => {});
      this.emitFullSnapshot();
    }
    this.send({
      type: 'instructor:clear_finished',
      payload: { instructorId: this.instructorId },
    });
  }

  disconnect() {
    this.closedManually = true;
    if (this.firestoreUnsub) {
      this.firestoreUnsub();
      this.firestoreUnsub = null;
    }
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
    this.wsConnected = false;
    this.firestoreConnected = false;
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
