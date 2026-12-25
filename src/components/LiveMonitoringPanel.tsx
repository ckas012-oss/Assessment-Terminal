/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import React, { useState } from 'react';
import {
  Radio,
  ShieldAlert,
  ShieldCheck,
  Users,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Maximize2,
  Minimize2,
  Send,
  OctagonAlert,
  ChevronDown,
  ChevronUp,
  Volume2,
  VolumeX,
  Trash2,
  WifiOff,
  Check,
  Bell,
} from 'lucide-react';
import { LiveProctorSession, LiveViolationAlert } from '../types';

interface LiveMonitoringPanelProps {
  sessions: LiveProctorSession[];
  alerts: LiveViolationAlert[];
  wsConnected: boolean;
  soundEnabled: boolean;
  highlightedSessionId?: string | null;
  onToggleSound: () => void;
  onAcknowledgeAlert: (alertId: string) => void;
  onAcknowledgeAllAlerts: () => void;
  onWarnCadet: (sessionId: string, message: string) => void;
  onTerminateSession: (sessionId: string, reason: string) => void;
  onClearFinished: () => void;
}

const VIOLATION_TYPE_LABELS: Record<LiveViolationAlert['violationType'], string> = {
  tab_switch: 'Tab Switch / Focus Lost',
  fullscreen_exit: 'Fullscreen Exit',
  context_menu: 'Right-Click Menu',
  copy_paste_attempt: 'Copy/Paste Attempt',
  devtools_or_key: 'Restricted Shortcut',
};

function formatSeconds(secs: number): string {
  const safe = Math.max(0, Math.floor(secs || 0));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins.toString().padStart(2, '0')}:${rem.toString().padStart(2, '0')}`;
}

export const LiveMonitoringPanel: React.FC<LiveMonitoringPanelProps> = ({
  sessions,
  alerts,
  wsConnected,
  soundEnabled,
  highlightedSessionId,
  onToggleSound,
  onAcknowledgeAlert,
  onAcknowledgeAllAlerts,
  onWarnCadet,
  onTerminateSession,
  onClearFinished,
}) => {
  const [selectedTestFilter, setSelectedTestFilter] = useState<string>('all');
  const [expandedSessions, setExpandedSessions] = useState<Record<string, boolean>>({});
  const [warningDrafts, setWarningDrafts] = useState<Record<string, string>>({});
  const [openWarnBoxId, setOpenWarnBoxId] = useState<string | null>(null);
  const [confirmTerminateId, setConfirmTerminateId] = useState<string | null>(null);
  const [sentFeedbackId, setSentFeedbackId] = useState<string | null>(null);

  const uniqueTests = Array.from(
    new Map<string, { id: string; title: string; accessCode: string }>(
      sessions.map((s) => [s.testId, { id: s.testId, title: s.testTitle, accessCode: s.accessCode }])
    ).values()
  );

  const filteredSessions =
    selectedTestFilter === 'all'
      ? sessions
      : sessions.filter((s) => s.testId === selectedTestFilter);

  const filteredAlerts =
    selectedTestFilter === 'all'
      ? alerts
      : alerts.filter((a) => a.testId === selectedTestFilter);

  const activeCount = filteredSessions.filter((s) => s.status === 'active' || s.status === 'flagged').length;
  const flaggedCount = filteredSessions.filter((s) => s.status === 'flagged' || s.violationCount > 0).length;
  const submittedCount = filteredSessions.filter((s) => s.status === 'submitted' || s.status === 'auto_submitted').length;
  const clearableCount = filteredSessions.filter(
    (s) => s.status === 'submitted' || s.status === 'auto_submitted' || s.status === 'disconnected'
  ).length;
  const unackCount = filteredAlerts.filter((a) => !a.acknowledged).length;

  const toggleExpand = (sessionId: string) => {
    setExpandedSessions((prev) => ({ ...prev, [sessionId]: !prev[sessionId] }));
  };

  const handleSendWarning = (sessionId: string) => {
    const msg =
      (warningDrafts[sessionId] || '').trim() ||
      'Proctor Notice: Lockdown irregularity detected. Remain focused in fullscreen mode.';
    onWarnCadet(sessionId, msg);
    setWarningDrafts((prev) => ({ ...prev, [sessionId]: '' }));
    setOpenWarnBoxId(null);
    setSentFeedbackId(sessionId);
    setTimeout(() => setSentFeedbackId(null), 2500);
  };

  return (
    <div className="space-y-6">
      {/* Control Strip */}
      <div className="bg-white rounded-2xl border border-ocean-200/80 shadow-xs p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center border shrink-0 ${
              wsConnected
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-amber-50 border-amber-200 text-amber-700'
            }`}
          >
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-semibold tracking-tight text-ocean-950">
                Real-time proctoring console
              </h2>
              <span
                className={`text-xs font-medium inline-flex items-center gap-1.5 ${
                  wsConnected ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    wsConnected ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {wsConnected ? 'Live' : 'Reconnecting'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Track active cadet terminals, lockdown strikes, and send immediate proctor interventions.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {uniqueTests.length > 0 && (
            <select
              value={selectedTestFilter}
              onChange={(e) => setSelectedTestFilter(e.target.value)}
              className="h-9 bg-white border border-ocean-200 text-ocean-950 text-xs rounded-lg px-3 focus:outline-none focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15"
            >
              <option value="all">All assessments ({sessions.length})</option>
              {uniqueTests.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.accessCode})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={onToggleSound}
            className={`h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              soundEnabled
                ? 'bg-white border-ocean-200 text-ocean-900 hover:bg-ocean-50'
                : 'bg-ocean-50 border-ocean-200 text-slate-500 hover:text-ocean-900'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-ocean-600" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{soundEnabled ? 'Sound on' : 'Muted'}</span>
          </button>

          {clearableCount > 0 && (
            <button
              type="button"
              onClick={onClearFinished}
              className="h-9 px-3 rounded-lg border border-ocean-200 bg-white hover:bg-ocean-50 text-ocean-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5 text-ocean-500" />
              <span>Clear completed</span>
            </button>
          )}
        </div>
      </div>

      {/* Hairline-Divided KPI Strip */}
      <div className="bg-white rounded-2xl border border-ocean-200/80 shadow-xs grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-ocean-100 overflow-hidden">
        <div className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Active examinees</span>
            <Users className="w-4 h-4 text-ocean-500" />
          </div>
          <p className="text-2xl font-semibold text-ocean-950 mt-2 font-mono tabular-nums">
            {activeCount}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">Currently taking exam</p>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Violations flagged</span>
            <ShieldAlert className={`w-4 h-4 ${flaggedCount > 0 ? 'text-rose-500' : 'text-ocean-400'}`} />
          </div>
          <p
            className={`text-2xl font-semibold mt-2 font-mono tabular-nums ${
              flaggedCount > 0 ? 'text-rose-600' : 'text-ocean-950'
            }`}
          >
            {flaggedCount}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">Examinees with strikes</p>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pending alerts</span>
            <Bell className={`w-4 h-4 ${unackCount > 0 ? 'text-amber-500' : 'text-ocean-400'}`} />
          </div>
          <p
            className={`text-2xl font-semibold mt-2 font-mono tabular-nums ${
              unackCount > 0 ? 'text-amber-600' : 'text-ocean-950'
            }`}
          >
            {unackCount}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">Unacknowledged events</p>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Completed</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-semibold text-ocean-950 mt-2 font-mono tabular-nums">
            {submittedCount}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">Submitted this session</p>
        </div>
      </div>

      {/* Main Split: Active Roster + Violation Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left 2 Cols: Active Cadet Roster */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-ocean-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-ocean-100 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ocean-950">
              Live examination terminals ({filteredSessions.length})
            </h3>
            <span className="text-xs text-ocean-600 font-medium">
              {wsConnected ? 'Sync active' : 'Connecting...'}
            </span>
          </div>

          {filteredSessions.length === 0 ? (
            <div className="p-12 text-center">
              <div className="w-11 h-11 rounded-full bg-ocean-50 border border-ocean-100 flex items-center justify-center mx-auto mb-3 text-ocean-500">
                <Radio className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-semibold text-ocean-950">No active sessions yet</h4>
              <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 leading-relaxed">
                When cadets join an assessment via link, QR code, or access code, their live progress, fullscreen state, and any violations appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-ocean-100">
              {filteredSessions.map((session) => {
                const isExpanded = Boolean(expandedSessions[session.sessionId]);
                const isHighlighted = highlightedSessionId === session.sessionId;
                const progressPct =
                  session.totalQuestions > 0
                    ? Math.round((session.answeredCount / session.totalQuestions) * 100)
                    : 0;
                const isLive = session.status === 'active' || session.status === 'flagged';

                return (
                  <div
                    key={session.sessionId}
                    className={`p-5 transition-colors ${
                      isHighlighted
                        ? 'bg-amber-50/70'
                        : session.status === 'flagged'
                        ? 'bg-rose-50/40'
                        : 'hover:bg-ocean-50/40'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="font-semibold text-sm text-ocean-950">
                            {session.cadetName}
                          </span>
                          <span className="text-xs font-mono text-slate-500">
                            {session.cadetId} · {session.section}
                          </span>

                          {session.status === 'active' && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                              <ShieldCheck className="w-3.5 h-3.5" /> In progress
                            </span>
                          )}
                          {session.status === 'flagged' && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-600">
                              <ShieldAlert className="w-3.5 h-3.5" /> Flagged
                            </span>
                          )}
                          {session.status === 'auto_submitted' && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
                              <OctagonAlert className="w-3.5 h-3.5" /> Auto-submitted
                            </span>
                          )}
                          {session.status === 'submitted' && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-ocean-800">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Submitted
                            </span>
                          )}
                          {session.status === 'disconnected' && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                              <WifiOff className="w-3.5 h-3.5" /> Disconnected
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                          {session.testTitle} ({session.accessCode}) · Item{' '}
                          {Math.min(session.currentQuestionIndex + 1, Math.max(1, session.totalQuestions))}/
                          {session.totalQuestions}
                        </p>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <div className="text-right font-mono tabular-nums">
                          <div className="text-xs font-semibold text-ocean-950 flex items-center justify-end gap-1">
                            <Clock className="w-3.5 h-3.5 text-ocean-500" />
                            <span>{formatSeconds(session.timeRemainingSeconds)}</span>
                          </div>
                          <div
                            className={`text-[11px] font-sans font-medium flex items-center justify-end gap-1 mt-0.5 ${
                              session.isFullscreen ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {session.isFullscreen ? (
                              <Maximize2 className="w-3 h-3" />
                            ) : (
                              <Minimize2 className="w-3 h-3" />
                            )}
                            <span>{session.isFullscreen ? 'Fullscreen' : 'Windowed'}</span>
                          </div>
                        </div>

                        <div
                          className={`px-2.5 py-1.5 rounded-lg border text-center font-mono tabular-nums ${
                            session.violationCount >= session.maxViolations
                              ? 'bg-rose-600 text-white border-rose-600'
                              : session.violationCount > 0
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-ocean-50 text-ocean-900 border-ocean-200'
                          }`}
                        >
                          <div className="text-[10px] font-sans opacity-75">Strikes</div>
                          <div className="text-sm font-semibold leading-none mt-0.5">
                            {session.violationCount}/{session.maxViolations}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="mt-3.5">
                      <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5 font-mono tabular-nums">
                        <span>
                          Answered {session.answeredCount} / {session.totalQuestions}
                        </span>
                        <span>{progressPct}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-ocean-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 rounded-full ${
                            session.violationCount > 0 ? 'bg-amber-500' : 'bg-ocean-600'
                          }`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Live Proctor Controls */}
                    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleExpand(session.sessionId)}
                        className="text-xs font-medium text-ocean-700 hover:text-ocean-950 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        <span>Violation log ({session.violationLog.length})</span>
                      </button>

                      {isLive && (
                        <div className="flex items-center gap-2">
                          {sentFeedbackId === session.sessionId && (
                            <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" /> Sent
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setOpenWarnBoxId(openWarnBoxId === session.sessionId ? null : session.sessionId)
                            }
                            className="h-8 px-2.5 bg-white hover:bg-ocean-50 text-ocean-900 border border-ocean-200 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Send className="w-3 h-3 text-ocean-600" />
                            <span>Send warning</span>
                          </button>

                          {confirmTerminateId === session.sessionId ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onTerminateSession(
                                    session.sessionId,
                                    'Assessment terminated by instructor from Live Monitor.'
                                  );
                                  setConfirmTerminateId(null);
                                }}
                                className="h-8 px-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-medium cursor-pointer"
                              >
                                Confirm force submit
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmTerminateId(null)}
                                className="h-8 px-2.5 bg-ocean-50 hover:bg-ocean-100 text-ocean-900 rounded-lg text-xs font-medium cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmTerminateId(session.sessionId)}
                              className="h-8 px-2.5 bg-white hover:bg-rose-50 text-rose-700 border border-ocean-200 hover:border-rose-200 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <OctagonAlert className="w-3 h-3" />
                              <span>Force submit</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Inline Send Proctor Warning Input */}
                    {openWarnBoxId === session.sessionId && isLive && (
                      <div className="mt-3 p-3 bg-ocean-50/70 border border-ocean-200 rounded-xl flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={warningDrafts[session.sessionId] || ''}
                          onChange={(e) =>
                            setWarningDrafts((prev) => ({ ...prev, [session.sessionId]: e.target.value }))
                          }
                          placeholder="Type warning message to display on cadet's screen..."
                          className="flex-1 h-9 text-xs bg-white border border-ocean-200 rounded-lg px-3 text-ocean-950 focus:outline-none focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSendWarning(session.sessionId);
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => handleSendWarning(session.sessionId)}
                          className="h-9 px-3.5 bg-ocean-700 hover:bg-ocean-800 text-white rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Send</span>
                        </button>
                      </div>
                    )}

                    {/* Expandable Violation Log */}
                    {isExpanded && (
                      <div className="mt-3.5 pt-3.5 border-t border-ocean-100 space-y-2">
                        {session.violationLog.length === 0 ? (
                          <p className="text-xs text-emerald-700">
                            No lockdown violations recorded for this examinee.
                          </p>
                        ) : (
                          session.violationLog.map((v, idx) => (
                            <div
                              key={`${session.sessionId}-v-${idx}`}
                              className="p-2.5 bg-rose-50/60 border border-rose-200/80 rounded-lg text-xs flex items-start justify-between gap-2"
                            >
                              <div>
                                <span className="font-medium text-rose-800">
                                  #{idx + 1} · {VIOLATION_TYPE_LABELS[v.type] || v.type}
                                </span>
                                <p className="text-slate-700 mt-0.5">{v.description}</p>
                              </div>
                              <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                                {new Date(v.timestamp).toLocaleTimeString()}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Col: Chronological Live Violation Feed */}
        <div className="bg-white rounded-2xl border border-ocean-200/80 shadow-xs overflow-hidden flex flex-col max-h-[680px]">
          <div className="px-5 py-4 border-b border-ocean-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className={`w-4 h-4 ${unackCount > 0 ? 'text-rose-600' : 'text-ocean-400'}`} />
              <h3 className="text-sm font-semibold text-ocean-950">
                Violation feed ({filteredAlerts.length})
              </h3>
            </div>
            {unackCount > 0 && (
              <button
                type="button"
                onClick={onAcknowledgeAllAlerts}
                className="text-xs font-medium text-ocean-700 hover:text-ocean-950 cursor-pointer"
              >
                Ack all ({unackCount})
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-ocean-100">
            {filteredAlerts.length === 0 ? (
              <div className="p-10 text-center">
                <ShieldCheck className="w-7 h-7 text-emerald-600 mx-auto mb-2.5" />
                <p className="text-sm font-medium text-ocean-950">All terminals compliant</p>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Lockdown violations appear here in real time as soon as they occur.
                </p>
              </div>
            ) : (
              filteredAlerts.map((alert) => (
                <div
                  key={alert.alertId}
                  className={`p-4 transition-colors ${
                    !alert.acknowledged
                      ? alert.severity === 'critical'
                        ? 'bg-rose-50/70'
                        : 'bg-amber-50/50'
                      : 'bg-white opacity-70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-xs text-ocean-950 truncate">
                          {alert.cadetName}
                        </span>
                        <span
                          className={`text-[11px] font-mono tabular-nums font-semibold ${
                            alert.severity === 'critical' ? 'text-rose-700' : 'text-amber-700'
                          }`}
                        >
                          {alert.strikeCount}/{alert.maxViolations}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {alert.cadetId} · {alert.accessCode}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      {new Date(alert.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>

                  <p className="text-xs font-medium text-rose-700 mt-2">
                    {VIOLATION_TYPE_LABELS[alert.violationType] || alert.violationType}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-snug">{alert.description}</p>

                  {!alert.acknowledged && (
                    <div className="mt-2.5 flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => onAcknowledgeAlert(alert.alertId)}
                        className="h-7 px-2.5 bg-white hover:bg-ocean-50 border border-ocean-200 rounded-md text-xs font-medium text-ocean-900 cursor-pointer"
                      >
                        Acknowledge
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
