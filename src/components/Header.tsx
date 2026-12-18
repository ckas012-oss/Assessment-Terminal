import React from 'react';
import {
  ShieldCheck,
  Shield,
  BookOpen,
  BarChart3,
  Lock,
  LogIn,
  LogOut,
  UserCheck,
  Radio,
  ShieldAlert,
} from 'lucide-react';
import { InstructorSession } from '../types';

export type HeaderAppPage =
  | 'instructor'
  | 'assessment'
  | 'results'
  | 'login'
  | 'signup'
  | 'forgot-password'
  | 'admin';

interface HeaderProps {
  currentPage: HeaderAppPage;
  onNavigate: (page: HeaderAppPage, testIdOrCode?: string) => void;
  instructorSession: InstructorSession;
  onLogout: () => void;
  currentTestCode?: string;
  isExamInProgress?: boolean;
  isLocked?: boolean;
  activeExamineeCount?: number;
  unacknowledgedAlertCount?: number;
  pendingApprovalCount?: number;
  onOpenLiveMonitor?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentPage,
  onNavigate,
  instructorSession,
  onLogout,
  currentTestCode,
  isExamInProgress = false,
  isLocked = false,
  activeExamineeCount = 0,
  unacknowledgedAlertCount = 0,
  pendingApprovalCount = 0,
  onOpenLiveMonitor,
}) => {
  const isCadetAssessment = currentPage === 'assessment';
  const isAdminUser = instructorSession.isAuthenticated && instructorSession.role === 'admin';

  return (
    <header className="bg-slate-900 border-b border-slate-800 text-slate-100 sticky top-0 z-40 shadow-sm">
      {/* Top institution banner */}
      <div className="bg-slate-950 px-4 sm:px-8 py-2 text-xs border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-slate-400 font-mono">
        <div className="flex items-center gap-2.5">
          <span className="inline-block w-2 h-2 rounded-full bg-emerald-500"></span>
          <span className="font-bold text-slate-200 uppercase tracking-wider">Assessment Terminal</span>
          <span className="text-slate-700">|</span>
          <span className="text-slate-400 hidden sm:inline">Lockdown Proctoring</span>
        </div>
        <div className="flex items-center gap-4 text-[11px]">
          {isExamInProgress || isLocked ? (
            <div className="flex items-center gap-2 text-amber-400 font-mono font-bold uppercase tracking-wider text-[10px]">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
              <span>SECURE EXAMINATION MODE • LOCKDOWN ENFORCED</span>
            </div>
          ) : instructorSession.isAuthenticated ? (
            <div className="flex items-center gap-2.5 text-slate-300 font-sans">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isAdminUser ? 'bg-amber-400' : 'bg-emerald-400'
                }`}
              ></span>
              <span className="font-bold text-white text-xs">{instructorSession.name}</span>
              {isAdminUser && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 font-mono text-[9px] font-bold uppercase tracking-wider">
                  Admin
                </span>
              )}
              <button
                onClick={onLogout}
                className="text-slate-400 hover:text-rose-400 flex items-center gap-1 ml-1 font-bold uppercase tracking-wider text-[10px] transition-colors cursor-pointer"
                title="Sign out"
              >
                <LogOut className="w-3 h-3" /> Log Out
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={() => onNavigate('admin')}
                className={`flex items-center gap-1 font-bold uppercase tracking-wider text-xs cursor-pointer py-1 px-2.5 rounded transition-colors ${
                  currentPage === 'admin'
                    ? 'bg-amber-600 text-white border border-amber-500'
                    : 'text-amber-400 hover:text-amber-300 bg-amber-950/50 border border-amber-800/60'
                }`}
              >
                <Shield className="w-3.5 h-3.5" /> Admin
              </button>
              <button
                onClick={() => onNavigate('login')}
                className={`flex items-center gap-1 font-bold uppercase tracking-wider text-xs cursor-pointer py-1 px-2.5 rounded transition-colors ${
                  currentPage === 'login'
                    ? 'bg-blue-600 text-white border border-blue-500'
                    : 'text-blue-400 hover:text-blue-300 bg-blue-950/60 border border-blue-800/60'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" /> Sign In
              </button>
              <button
                onClick={() => onNavigate('signup')}
                className={`flex items-center gap-1 font-bold uppercase tracking-wider text-xs cursor-pointer py-1 px-2.5 rounded transition-colors ${
                  currentPage === 'signup'
                    ? 'bg-emerald-600 text-white border border-emerald-500'
                    : 'text-emerald-400 hover:text-emerald-300 bg-emerald-950/60 border border-emerald-800/60'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" /> Sign Up
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main navigation bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">
          {/* Logo & title */}
          <div
            onClick={() => {
              if (!isExamInProgress && !isLocked) {
                if (isAdminUser) {
                  onNavigate('admin');
                } else if (instructorSession.isAuthenticated) {
                  onNavigate('instructor');
                } else {
                  onNavigate('assessment');
                }
              }
            }}
            className={`flex items-center gap-3.5 select-none ${
              isExamInProgress || isLocked ? 'cursor-default' : 'cursor-pointer group'
            }`}
          >
            <div className="w-9 h-9 rounded bg-blue-600 flex items-center justify-center font-bold text-lg text-white shadow-sm border border-blue-500">
              A
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-xl tracking-tight text-white">
                  ASTRA<span className="text-blue-400 font-light">.EDU</span>
                </span>
                <span className="text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 rounded bg-blue-950/80 text-blue-300 border border-blue-800/80 font-mono">
                  {currentPage === 'admin'
                    ? 'ADMIN CONSOLE'
                    : isCadetAssessment
                    ? 'ASSESSMENT TERMINAL'
                    : 'CADETEVAL'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 uppercase tracking-wider font-mono -mt-0.5">
                {currentPage === 'admin'
                  ? 'Account Approvals & Security'
                  : isCadetAssessment
                  ? 'Cadet Examination Environment'
                  : 'Assessment Generator & Proctor'}
              </p>
            </div>
          </div>

          {/* Navigation Links */}
          {isExamInProgress || isLocked ? (
            <div className="hidden md:flex items-center gap-2 px-3.5 py-1.5 rounded bg-amber-950/40 border border-amber-800/60 text-amber-300 text-xs font-mono font-bold uppercase tracking-wider">
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span>CADET TERMINAL • NAVIGATION RESTRICTED</span>
            </div>
          ) : (
            <nav className="hidden md:flex items-center gap-1 bg-slate-950 p-1 rounded border border-slate-800">
              {isAdminUser && (
                <button
                  onClick={() => onNavigate('admin')}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                    currentPage === 'admin'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-amber-400 hover:text-white hover:bg-slate-900'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Admin Console</span>
                  {pendingApprovalCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-mono">
                      {pendingApprovalCount}
                    </span>
                  )}
                </button>
              )}

              <button
                onClick={() => onNavigate('instructor')}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  currentPage === 'instructor'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Instructor Portal</span>
              </button>

              <button
                onClick={() => onNavigate('assessment', currentTestCode)}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  currentPage === 'assessment'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Cadet Assessment</span>
              </button>

              <button
                onClick={() => onNavigate('results')}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  currentPage === 'results'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Results History</span>
              </button>
            </nav>
          )}

          {/* Right section */}
          <div className="flex items-center gap-3">
            {isExamInProgress || isLocked ? (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 rounded font-mono text-xs font-bold uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>PROCTORING ACTIVE</span>
              </div>
            ) : instructorSession.isAuthenticated && onOpenLiveMonitor ? (
              <button
                type="button"
                onClick={onOpenLiveMonitor}
                className={`flex items-center gap-2 px-3 py-1.5 rounded border font-mono text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  unacknowledgedAlertCount > 0
                    ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-400 shadow-sm'
                    : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                }`}
                title="Open Real-Time Assessment Monitor"
              >
                {unacknowledgedAlertCount > 0 ? (
                  <ShieldAlert className="w-3.5 h-3.5 animate-pulse" />
                ) : (
                  <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                )}
                <span className="hidden sm:inline">Live Monitor</span>
                <span className="px-1.5 py-0.5 rounded bg-black/25 text-[10px]">
                  {unacknowledgedAlertCount > 0
                    ? `${unacknowledgedAlertCount} Alert${unacknowledgedAlertCount > 1 ? 's' : ''}`
                    : `${activeExamineeCount} Live`}
                </span>
              </button>
            ) : (
              <div className="hidden sm:flex items-center gap-2 px-3 py-1 bg-amber-500/10 text-amber-400 border border-amber-500/30 rounded-full text-[11px] font-bold uppercase tracking-wide">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
                Lockdown Mode Ready
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile nav bar */}
      {!(isExamInProgress || isLocked) && (
        <div className="md:hidden flex items-center justify-around border-t border-slate-800 bg-slate-950 px-2 py-2 text-xs">
          {isAdminUser && (
            <button
              onClick={() => onNavigate('admin')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-bold uppercase tracking-wider ${
                currentPage === 'admin' ? 'bg-amber-600 text-white' : 'text-amber-400'
              }`}
            >
              <Shield className="w-3 h-3" /> Admin
              {pendingApprovalCount > 0 && (
                <span className="px-1 rounded bg-rose-600 text-white text-[9px]">{pendingApprovalCount}</span>
              )}
            </button>
          )}
          <button
            onClick={() => onNavigate('instructor')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-bold uppercase tracking-wider ${
              currentPage === 'instructor' ? 'bg-blue-600 text-white' : 'text-slate-400'
            }`}
          >
            <BookOpen className="w-3 h-3" /> Instructor
          </button>
          <button
            onClick={() => onNavigate('assessment', currentTestCode)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-bold uppercase tracking-wider ${
              currentPage === 'assessment' ? 'bg-blue-600 text-white' : 'text-slate-400'
            }`}
          >
            <ShieldCheck className="w-3 h-3" /> Cadet
          </button>
          <button
            onClick={() => onNavigate('results')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-bold uppercase tracking-wider ${
              currentPage === 'results' ? 'bg-blue-600 text-white' : 'text-slate-400'
            }`}
          >
            <BarChart3 className="w-3 h-3" /> Results
          </button>
        </div>
      )}
    </header>
  );
};
