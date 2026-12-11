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
      <div className="bg-slate-900 text-white rounded-md border border-slate-800 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded flex items-center justify-center border ${
            wsConnected
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
              : 'bg-amber-500/15 border-amber-500/40 text-amber-400'
          }`}>
            <Radio className={`w-5 h-5 ${wsConnected ? 'animate-pulse' : ''}`} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold tracking-tight">Real-Time Assessment Proctoring Console</h2>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider border ${
                  wsConnected
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                }`}
              >
                {wsConnected ? 'Live Stream Connected' : 'Reconnecting...'}
              </span>
            </div>
            <p className="text-xs font-mono text-slate-400 mt-0.5">
              Instant lockdown violation telemetry, live progress tracking, and direct cadet intervention
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {uniqueTests.length > 0 && (
            <select
              value={selectedTestFilter}
              onChange={(e) => setSelectedTestFilter(e.target.value)}
              className="bg-slate-950 border border-slate-700 text-slate-200 text-xs font-mono rounded px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
            >
              <option value="all">All Active Assessments ({sessions.length})</option>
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
            className={`px-3 py-1.5 rounded border text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors ${
              soundEnabled
                ? 'bg-slate-800 border-slate-700 text-emerald-300 hover:bg-slate-700'
                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{soundEnabled ? 'Alert Sound On' : 'Muted'}</span>
          </button>

          {clearableCount > 0 && (
            <button
              type="button"
              onClick={onClearFinished}
              className="px-3 py-1.5 rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5 text-slate-400" />
              <span>Clear Completed</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-md border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-mono text-slate-500 uppercase font-bold">
            <span>Active Examinees</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-1 font-mono">{activeCount}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Currently taking assessment</p>
        </div>

        <div className={`rounded-md border p-4 shadow-2xs ${flaggedCount > 0 ? 'bg-rose-50 border-rose-200' : 'bg-white border-slate-200'}`}>
          <div className="flex items-center justify-between text-xs font-mono text-slate-600 uppercase font-bold">
            <span>Violations Flagged</span>
            <ShieldAlert className={`w-4 h-4 ${flaggedCount > 0 ? 'text-rose-600' : 'text-slate-400'}`} />
          </div>
          <p className={`text-2xl font-black mt-1 font-mono ${flaggedCount > 0 ? 'text-rose-700' : 'text-slate-900'}`}>
            {flaggedCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Examinees with lockdown strikes</p>
        </div>

        <div className={`rounded-md border p-4 shadow-2xs ${unackCount > 0 ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200'}`}>
          <div className="flex items-center justify-between text-xs font-mono text-slate-600 uppercase font-bold">
            <span>Pending Alerts</span>
            <Bell className={`w-4 h-4 ${unackCount > 0 ? 'text-amber-600' : 'text-slate-400'}`} />
          </div>
          <p className={`text-2xl font-black mt-1 font-mono ${unackCount > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
            {unackCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Unacknowledged violation events</p>
        </div>

        <div className="bg-white rounded-md border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-mono text-slate-500 uppercase font-bold">
            <span>Completed / Ended</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-1 font-mono">{submittedCount}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Submitted this monitoring session</p>
        </div>
      </div>

      {/* Main Split: Sessions Table + Live Violation Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Active Cadet Roster */}
        <div className="lg:col-span-2 bg-white rounded-md border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-800">
                Live Examination Terminals ({filteredSessions.length})
              </h3>
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              {wsConnected ? 'Live Cloud Sync Active' : 'Connecting to Live Stream...'}
            </span>
          </div>

          {filteredSessions.length === 0 ? (
            <div className="p-12 text-center">
              <div className="w-12 h-12 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto mb-3 text-slate-400">
                <Radio className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-slate-700">No Active Examination Sessions Yet</h4>
              <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                As soon as a cadet launches an assessment via the link, QR code, or access code, their live progress, fullscreen status, and any lockdown violations will stream here in real time.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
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
                    className={`p-4 transition-colors ${
                      isHighlighted
                        ? 'bg-amber-50/80 ring-2 ring-inset ring-amber-400'
                        : session.status === 'flagged'
                        ? 'bg-rose-50/40'
                        : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">{session.cadetName}</span>
                          <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                            {session.cadetId}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">{session.section}</span>

                          {session.status === 'active' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-emerald-100 text-emerald-800 border border-emerald-200">
                              <ShieldCheck className="w-3 h-3" /> In Progress
                            </span>
                          )}
                          {session.status === 'flagged' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-rose-100 text-rose-800 border border-rose-300">
                              <ShieldAlert className="w-3 h-3" /> Violation Flagged
                            </span>
                          )}
                          {session.status === 'auto_submitted' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-rose-600 text-white">
                              <OctagonAlert className="w-3 h-3" /> Auto-Submitted
                            </span>
                          )}
                          {session.status === 'submitted' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-blue-100 text-blue-800 border border-blue-200">
                              <CheckCircle2 className="w-3 h-3" /> Submitted
                            </span>
                          )}
                          {session.status === 'disconnected' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-slate-200 text-slate-700 border border-slate-300">
                              <WifiOff className="w-3 h-3" /> Disconnected
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-slate-500 mt-1">
                          {session.testTitle} ({session.accessCode}) • Item {Math.min(session.currentQuestionIndex + 1, Math.max(1, session.totalQuestions))} of {session.totalQuestions}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right font-mono">
                          <div className="text-xs font-bold text-slate-800 flex items-center justify-end gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            <span>{formatSeconds(session.timeRemainingSeconds)}</span>
                          </div>
                          <div className={`text-[10px] font-bold flex items-center justify-end gap-1 mt-0.5 ${
                            session.isFullscreen ? 'text-emerald-600' : 'text-rose-600'
                          }`}>
                            {session.isFullscreen ? <Maximize2 className="w-3 h-3" /> : <Minimize2 className="w-3 h-3" />}
                            <span>{session.isFullscreen ? 'Fullscreen' : 'Not Fullscreen'}</span>
                          </div>
                        </div>

                        <div className={`px-2.5 py-1.5 rounded border text-center font-mono ${
                          session.violationCount >= session.maxViolations
                            ? 'bg-rose-600 text-white border-rose-700'
                            : session.violationCount > 0
                            ? 'bg-amber-100 text-amber-900 border-amber-300'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}>
                          <div className="text-[9px] uppercase font-bold opacity-80">Strikes</div>
                          <div className="text-sm font-black leading-none mt-0.5">
                            {session.violationCount}/{session.maxViolations}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="mt-3">
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 mb-1">
                        <span>Answered {session.answeredCount} / {session.totalQuestions} items</span>
                        <span>{progressPct}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            session.violationCount > 0 ? 'bg-amber-500' : 'bg-blue-600'
                          }`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Live Proctor Controls */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleExpand(session.sessionId)}
                        className="text-xs font-mono font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
                      >
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        <span>Violation Log ({session.violationLog.length})</span>
                      </button>

                      {isLive && (
                        <div className="flex items-center gap-2">
                          {sentFeedbackId === session.sessionId && (
                            <span className="text-[11px] font-mono font-bold text-emerald-700 flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" /> Warning Sent
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setOpenWarnBoxId(openWarnBoxId === session.sessionId ? null : session.sessionId)
                            }
                            className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded text-[11px] font-mono font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                          >
                            <Send className="w-3 h-3" />
                            <span>Send Warning</span>
                          </button>

                          {confirmTerminateId === session.sessionId ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onTerminateSession(
                                    session.sessionId,
                                    'Assessment terminated by instructor from Live Monitor.'
                                  );
                                  setConfirmTerminateId(null);
                                }}
                                className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-[11px] font-mono font-bold uppercase cursor-pointer"
                              >
                                Confirm Force Submit
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmTerminateId(null)}
                                className="px-2 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded text-[11px] font-mono font-bold uppercase cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmTerminateId(session.sessionId)}
                              className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded text-[11px] font-mono font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                            >
                              <OctagonAlert className="w-3 h-3" />
                              <span>Force Submit</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Inline Send Proctor Warning Input */}
                    {openWarnBoxId === session.sessionId && isLive && (
                      <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={warningDrafts[session.sessionId] || ''}
                          onChange={(e) =>
                            setWarningDrafts((prev) => ({ ...prev, [session.sessionId]: e.target.value }))
                          }
                          placeholder="Type proctor warning to display on cadet's terminal..."
                          className="flex-1 text-xs font-mono bg-white border border-amber-300 rounded px-2.5 py-1.5 text-slate-900 focus:outline-none focus:border-amber-500"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSendWarning(session.sessionId);
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => handleSendWarning(session.sessionId)}
                          className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-xs font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Dispatch</span>
                        </button>
                      </div>
                    )}

                    {/* Expandable Violation Log */}
                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-slate-200 space-y-1.5">
                        {session.violationLog.length === 0 ? (
                          <p className="text-xs font-mono text-emerald-700">
                            No lockdown proctoring violations recorded for this examinee.
                          </p>
                        ) : (
                          session.violationLog.map((v, idx) => (
                            <div
                              key={`${session.sessionId}-v-${idx}`}
                              className="p-2 bg-rose-50 border border-rose-200 rounded text-xs flex items-start justify-between gap-2"
                            >
                              <div>
                                <span className="font-mono font-bold text-rose-800 uppercase text-[10px]">
                                  #{idx + 1} • {VIOLATION_TYPE_LABELS[v.type] || v.type}
                                </span>
                                <p className="text-rose-900 mt-0.5">{v.description}</p>
                              </div>
                              <span className="text-[10px] font-mono text-rose-600 shrink-0">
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
        <div className="bg-white rounded-md border border-slate-200 shadow-2xs overflow-hidden flex flex-col max-h-[680px]">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className={`w-4 h-4 ${unackCount > 0 ? 'text-rose-600' : 'text-slate-500'}`} />
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-800">
                Violation Alert Feed ({filteredAlerts.length})
              </h3>
            </div>
            {unackCount > 0 && (
              <button
                type="button"
                onClick={onAcknowledgeAllAlerts}
                className="text-[10px] font-mono font-bold uppercase text-blue-600 hover:text-blue-800 cursor-pointer"
              >
                Ack All ({unackCount})
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {filteredAlerts.length === 0 ? (
              <div className="p-8 text-center">
                <ShieldCheck className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                <p className="text-xs font-bold text-slate-700">All Terminals Compliant</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Lockdown violations (tab switching, focus loss, fullscreen exit, copy/paste, restricted keys) appear here immediately.
                </p>
              </div>
            ) : (
              filteredAlerts.map((alert) => (
                <div
                  key={alert.alertId}
                  className={`p-3.5 transition-colors ${
                    !alert.acknowledged
                      ? alert.severity === 'critical'
                        ? 'bg-rose-50 border-l-4 border-l-rose-600'
                        : 'bg-amber-50/70 border-l-4 border-l-amber-500'
                      : 'bg-white opacity-75'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-xs text-slate-900 truncate">{alert.cadetName}</span>
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase ${
                          alert.severity === 'critical'
                            ? 'bg-rose-600 text-white'
                            : 'bg-amber-200 text-amber-900'
                        }`}>
                          {alert.strikeCount}/{alert.maxViolations}
                        </span>
                      </div>
                      <p className="text-[10px] font-mono text-slate-500">
                        {alert.cadetId} • {alert.accessCode}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {new Date(alert.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                  </div>

                  <p className="text-[11px] font-mono font-bold uppercase text-rose-700 mt-1.5">
                    {VIOLATION_TYPE_LABELS[alert.violationType] || alert.violationType}
                  </p>
                  <p className="text-xs text-slate-700 mt-0.5 leading-snug">{alert.description}</p>

                  {!alert.acknowledged && (
                    <div className="mt-2 flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => onAcknowledgeAlert(alert.alertId)}
                        className="px-2 py-0.5 bg-white hover:bg-slate-100 border border-slate-300 rounded text-[10px] font-mono font-bold uppercase text-slate-700 cursor-pointer"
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
