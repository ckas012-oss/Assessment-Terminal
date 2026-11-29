import React from 'react';
import { AlertTriangle, Trash2, Edit3, UploadCloud, RefreshCw, X } from 'lucide-react';

export interface DriveConfirmState {
  isOpen: boolean;
  title: string;
  description: string;
  items?: string[];
  confirmLabel: string;
  variant: 'danger' | 'warning' | 'info';
  isProcessing?: boolean;
  onConfirm: () => Promise<void> | void;
}

interface DriveConfirmModalProps {
  state: DriveConfirmState;
  onCancel: () => void;
}

export const DriveConfirmModal: React.FC<DriveConfirmModalProps> = ({ state, onCancel }) => {
  if (!state.isOpen) return null;

  const isDanger = state.variant === 'danger';
  const isWarning = state.variant === 'warning';

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4 font-sans">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`p-2.5 rounded-full shrink-0 ${
                isDanger
                  ? 'bg-rose-100 text-rose-600'
                  : isWarning
                  ? 'bg-amber-100 text-amber-600'
                  : 'bg-blue-100 text-blue-600'
              }`}
            >
              {isDanger ? (
                <Trash2 className="w-5 h-5" />
              ) : isWarning ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <Edit3 className="w-5 h-5" />
              )}
            </div>
            <div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 block">
                Google Drive Confirmation
              </span>
              <h3 className="text-base font-bold text-slate-900">{state.title}</h3>
            </div>
          </div>
          <button
            type="button"
            disabled={state.isProcessing}
            onClick={onCancel}
            className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed">{state.description}</p>

        {state.items && state.items.length > 0 && (
          <div className="bg-slate-50 border border-slate-200 rounded p-3 max-h-36 overflow-y-auto space-y-1">
            <span className="text-[10px] font-mono font-bold uppercase text-slate-500 block">
              Affected Google Drive Item{state.items.length > 1 ? 's' : ''} ({state.items.length}):
            </span>
            {state.items.map((item, idx) => (
              <div key={idx} className="text-xs font-mono font-semibold text-slate-800 truncate">
                • {item}
              </div>
            ))}
          </div>
        )}

        <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
          <button
            type="button"
            disabled={state.isProcessing}
            onClick={onCancel}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={state.isProcessing}
            onClick={state.onConfirm}
            className={`px-4 py-2 text-white text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
              isDanger
                ? 'bg-rose-600 hover:bg-rose-700'
                : isWarning
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {state.isProcessing ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Processing...</span>
              </>
            ) : (
              <>
                {isDanger ? (
                  <Trash2 className="w-3.5 h-3.5" />
                ) : (
                  <UploadCloud className="w-3.5 h-3.5" />
                )}
                <span>{state.confirmLabel}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
