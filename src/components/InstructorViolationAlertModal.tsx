/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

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
      {/* Top control bar */}
      <div className="flex items-center justify-between px-3.5 py-2 bg-white border border-ocean-200 rounded-xl shadow-md text-xs">
        <div className="flex items-center gap-2 text-rose-700 font-medium">
          <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
          <span>Proctoring alerts ({unacknowledged.length})</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSound}
            className="p-1 text-ocean-600 hover:text-ocean-950 rounded-md hover:bg-ocean-50 transition-colors cursor-pointer"
            title={soundEnabled ? 'Mute alert chime' : 'Enable alert chime'}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-ocean-700" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
          </button>
          {unacknowledged.length > 1 && (
            <button
              type="button"
              onClick={onAcknowledgeAll}
              className="px-2 py-1 text-xs font-medium bg-ocean-50 hover:bg-ocean-100 text-ocean-900 rounded-md cursor-pointer"
            >
              Ack all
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
            className={`rounded-2xl border shadow-xl overflow-hidden bg-white ${
              isCritical ? 'border-rose-300' : 'border-ocean-200'
            }`}
          >
            {/* Subtle top status bar */}
            <div
              className={`px-4 py-2.5 flex items-center justify-between gap-2 border-b ${
                isCritical
                  ? 'bg-rose-50 border-rose-200/80 text-rose-900'
                  : 'bg-amber-50/80 border-amber-200/80 text-amber-950'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {isCritical ? (
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span className="font-semibold text-xs truncate">
                  {isCritical ? 'Critical violation threshold' : 'Lockdown violation detected'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`font-mono tabular-nums text-xs font-semibold ${
                    isCritical ? 'text-rose-700' : 'text-amber-800'
                  }`}
                >
                  {alert.strikeCount}/{alert.maxViolations}
                </span>
                <button
                  type="button"
                  onClick={() => onAcknowledge(alert.alertId)}
                  className="p-0.5 rounded-md hover:bg-black/5 text-slate-500 hover:text-ocean-950 cursor-pointer"
                  title="Acknowledge and dismiss alert"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-ocean-950 font-semibold text-sm">
                    <User className="w-3.5 h-3.5 text-ocean-500 shrink-0" />
                    <span className="truncate">{alert.cadetName}</span>
                  </div>
                  <p className="text-xs font-mono text-slate-500 mt-0.5 truncate">
                    {alert.cadetId} · {alert.section} · {alert.testTitle}
                  </p>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-400 flex items-center gap-1 shrink-0">
                  <Clock className="w-3 h-3" />
                  {new Date(alert.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-ocean-50/60 border border-ocean-100 text-xs">
                <div className={`font-medium mb-0.5 ${isCritical ? 'text-rose-700' : 'text-ocean-950'}`}>
                  {VIOLATION_TYPE_LABELS[alert.violationType] || alert.violationType}
                </div>
                <p className="text-slate-600 leading-snug">{alert.description}</p>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onOpenLiveMonitor(alert.sessionId);
                    onAcknowledge(alert.alertId);
                  }}
                  className="flex-1 min-w-[100px] h-8 px-2.5 bg-ocean-700 hover:bg-ocean-800 text-white rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Monitor</span>
                </button>

                {!isCritical && (
                  <button
                    type="button"
                    onClick={() => handleQuickWarn(alert)}
                    disabled={alreadyWarned}
                    className={`flex-1 min-w-[100px] h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors border ${
                      alreadyWarned
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default'
                        : 'bg-white hover:bg-ocean-50 text-ocean-900 border-ocean-200 cursor-pointer'
                    }`}
                  >
                    {alreadyWarned ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5 text-ocean-600" />}
                    <span>{alreadyWarned ? 'Warned' : 'Warn'}</span>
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
                      className="h-8 px-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <OctagonAlert className="w-3.5 h-3.5" />
                      <span>Confirm end</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmTerminateId(alert.alertId)}
                      className="h-8 px-2.5 bg-white hover:bg-rose-50 text-rose-700 border border-ocean-200 hover:border-rose-200 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      title="Force submit cadet exam immediately"
                    >
                      <OctagonAlert className="w-3.5 h-3.5" />
                      <span>End</span>
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => onAcknowledge(alert.alertId)}
                  className="h-8 px-2.5 bg-ocean-50 hover:bg-ocean-100 text-ocean-900 rounded-lg text-xs font-medium cursor-pointer"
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
          className="w-full h-9 px-3 bg-ocean-700 hover:bg-ocean-800 text-white rounded-xl text-xs font-medium shadow-md cursor-pointer"
        >
          +{overflowCount} more violation{overflowCount > 1 ? 's' : ''} — View Live Monitor
        </button>
      )}
    </div>
  );
};
