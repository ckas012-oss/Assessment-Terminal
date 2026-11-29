import React, { useState } from 'react';
import {
  ShieldAlert,
  AlertTriangle,
  X,
  Eye,
  Send,
  OctagonAlert,
  Check,
  Volume2,
  VolumeX,
  Clock,
  User,
} from 'lucide-react';
import { LiveViolationAlert } from '../types';

interface InstructorViolationAlertModalProps {
  alerts: LiveViolationAlert[];
  soundEnabled: boolean;
  onToggleSound: () => void;
  onAcknowledge: (alertId: string) => void;
  onAcknowledgeAll: () => void;
  onOpenLiveMonitor: (sessionId?: string) => void;
  onWarnCadet: (sessionId: string, message: string) => void;
  onTerminateSession: (sessionId: string, reason: string) => void;
}

const VIOLATION_TYPE_LABELS: Record<LiveViolationAlert['violationType'], string> = {
  tab_switch: 'Tab Switch / Focus Lost',
  fullscreen_exit: 'Fullscreen Terminated',
  context_menu: 'Right-Click Context Menu',
  copy_paste_attempt: 'Copy / Paste Intercepted',
  devtools_or_key: 'Restricted Shortcut / DevTools',
};

export const InstructorViolationAlertModal: React.FC<InstructorViolationAlertModalProps> = ({
  alerts,
  soundEnabled,
  onToggleSound,
  onAcknowledge,
  onAcknowledgeAll,
  onOpenLiveMonitor,
  onWarnCadet,
  onTerminateSession,
}) => {
  const [confirmTerminateId, setConfirmTerminateId] = useState<string | null>(null);
  const [warnedAlertIds, setWarnedAlertIds] = useState<Record<string, boolean>>({});

  const unacknowledged = alerts.filter((a) => !a.acknowledged);
  if (unacknowledged.length === 0) return null;

  const visibleAlerts = unacknowledged.slice(0, 3);
  const overflowCount = unacknowledged.length - visibleAlerts.length;

  const handleQuickWarn = (alert: LiveViolationAlert) => {
    onWarnCadet(
      alert.sessionId,
      `Proctor Alert (${VIOLATION_TYPE_LABELS[alert.violationType]}): You have ${alert.strikeCount} of ${alert.maxViolations} strikes. Return to strict compliance immediately.`
    );
    setWarnedAlertIds((prev) => ({ ...prev, [alert.alertId]: true }));
  };

  return (
    <div
      className="fixed top-20 right-4 z-50 w-full max-w-md space-y-2.5 pointer-events-auto"
      role="alertdialog"
      aria-live="assertive"
      aria-label="Lockdown Proctoring Violation Alerts"
    >
      {/* Top control bar when multiple alerts are queued */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900 border border-rose-500/60 rounded shadow-lg text-xs font-mono">
        <div className="flex items-center gap-2 text-rose-400 font-bold uppercase tracking-wider">
          <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
          <span>Proctoring Violation Prompt ({unacknowledged.length})</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleSound}
            className="p-1 text-slate-300 hover:text-white rounded hover:bg-slate-800 transition-colors cursor-pointer"
            title={soundEnabled ? 'Mute alert chime' : 'Enable alert chime'}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> : <VolumeX className="w-3.5 h-3.5 text-slate-500" />}
          </button>
          {unacknowledged.length > 1 && (
            <button
              type="button"
              onClick={onAcknowledgeAll}
              className="px-2 py-0.5 text-[10px] font-bold uppercase bg-slate-800 hover:bg-slate-700 text-slate-200 rounded border border-slate-700 cursor-pointer"
            >
              Ack All
            </button>
          )}
        </div>
      </div>

      {visibleAlerts.map((alert) => {
        const isCritical = alert.severity === 'critical' || alert.strikeCount >= alert.maxViolations;
        const isConfirmingTerminate = confirmTerminateId === alert.alertId;
        const alreadyWarned = Boolean(warnedAlertIds[alert.alertId]);

        return (
          <div
            key={alert.alertId}
            className={`rounded-md border-2 shadow-xl overflow-hidden bg-white ${
              isCritical ? 'border-rose-600' : 'border-amber-500'
            }`}
          >
            {/* Header Strip */}
            <div
              className={`px-3.5 py-2 flex items-center justify-between gap-2 text-white ${
                isCritical ? 'bg-rose-600' : 'bg-amber-600'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {isCritical ? (
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span className="font-mono font-bold text-xs uppercase tracking-wider truncate">
                  {isCritical ? 'CRITICAL VIOLATION THRESHOLD' : 'LOCKDOWN VIOLATION DETECTED'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-2 py-0.5 rounded bg-black/25 font-mono text-[10px] font-black uppercase">
                  Strike {alert.strikeCount}/{alert.maxViolations}
                </span>
                <button
                  type="button"
                  onClick={() => onAcknowledge(alert.alertId)}
                  className="p-0.5 rounded hover:bg-black/20 text-white/90 hover:text-white cursor-pointer"
                  title="Acknowledge and dismiss alert"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-slate-900 font-bold text-sm">
                    <User className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate">{alert.cadetName}</span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                    ID: {alert.cadetId} • {alert.section} • {alert.testTitle}
                  </p>
                </div>
                <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1 shrink-0">
                  <Clock className="w-3 h-3" />
                  {new Date(alert.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              </div>

              <div
                className={`p-2.5 rounded border text-xs ${
                  isCritical
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <div className="font-mono font-bold text-[11px] uppercase tracking-wider mb-0.5">
                  {VIOLATION_TYPE_LABELS[alert.violationType] || alert.violationType}
                </div>
                <p className="text-xs leading-snug">{alert.description}</p>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onOpenLiveMonitor(alert.sessionId);
                    onAcknowledge(alert.alertId);
                  }}
                  className="flex-1 min-w-[110px] px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded text-[11px] font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Eye className="w-3.5 h-3.5 text-blue-400" />
                  <span>Monitor</span>
                </button>

                {!isCritical && (
                  <button
                    type="button"
                    onClick={() => handleQuickWarn(alert)}
                    disabled={alreadyWarned}
                    className={`flex-1 min-w-[110px] px-2.5 py-1.5 rounded text-[11px] font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors ${
                      alreadyWarned
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                        : 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 cursor-pointer'
                    }`}
                  >
                    {alreadyWarned ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                    <span>{alreadyWarned ? 'Warned' : 'Warn Cadet'}</span>
                  </button>
                )}

                {!isCritical && (
                  isConfirmingTerminate ? (
                    <button
                      type="button"
                      onClick={() => {
                        onTerminateSession(
                          alert.sessionId,
                          `Assessment terminated by proctor after ${VIOLATION_TYPE_LABELS[alert.violationType]}.`
                        );
                        onAcknowledge(alert.alertId);
                        setConfirmTerminateId(null);
                      }}
                      className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded text-[11px] font-mono font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                    >
                      <OctagonAlert className="w-3.5 h-3.5" />
                      <span>Confirm End</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmTerminateId(alert.alertId)}
                      className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded text-[11px] font-mono font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                      title="Force submit cadet exam immediately"
                    >
                      <OctagonAlert className="w-3.5 h-3.5" />
                      <span>End Exam</span>
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => onAcknowledge(alert.alertId)}
                  className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-mono font-bold uppercase tracking-wider cursor-pointer"
                >
                  Ack
                </button>
              </div>
            </div>
          </div>
        );
      })}

      {overflowCount > 0 && (
        <button
          type="button"
          onClick={() => onOpenLiveMonitor()}
          className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-amber-300 border border-slate-700 rounded text-xs font-mono font-bold uppercase tracking-wider shadow-md cursor-pointer"
        >
          + {overflowCount} more unacknowledged violation{overflowCount > 1 ? 's' : ''} — View Live Monitor
        </button>
      )}
    </div>
  );
};
