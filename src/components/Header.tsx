/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import React from 'react';
import { Lock, LogOut, Radio, ShieldAlert } from 'lucide-react';
import { InstructorSession } from '../types';

export type HeaderAppPage =
  | 'instructor'
  | 'question-bank'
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
  const isAdminUser = instructorSession.isAuthenticated && instructorSession.role === 'admin';
  const lockedState = isExamInProgress || isLocked;

  const handleBrandClick = () => {
    if (lockedState) return;
    if (isAdminUser) {
      onNavigate('admin');
    } else if (instructorSession.isAuthenticated) {
      onNavigate('instructor');
    } else {
      onNavigate('assessment');
    }
  };

  return (
    <header className="bg-ocean-900 text-white border-b border-ocean-800 sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-4">
          {/* Zone 1: Minimal Ocean Brand Mark & Wordmark */}
          <button
            type="button"
            onClick={handleBrandClick}
            disabled={lockedState}
            className={`flex items-center gap-2.5 select-none whitespace-nowrap shrink-0 text-left ${
              lockedState ? 'cursor-default' : 'cursor-pointer'
            }`}
          >
            <span className="w-8 h-8 rounded-lg bg-ocean-700 border border-ocean-500/40 text-white flex items-center justify-center text-sm font-semibold tracking-tight shrink-0">
              A
            </span>
            <span className="font-semibold text-[15px] tracking-tight text-white">
              ASTRA<span className="text-ocean-300 font-normal">.EDU</span>
            </span>
          </button>

          {/* Zone 2: Clean Single-Line Navigation */}
          {lockedState ? (
            <div className="hidden md:flex items-center gap-1.5 text-xs font-medium text-amber-300 whitespace-nowrap shrink-0">
              <Lock className="w-3.5 h-3.5" />
              <span>Secure examination mode · Navigation restricted</span>
            </div>
          ) : (
            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
              {isAdminUser && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className={`h-9 px-3 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    currentPage === 'admin'
                      ? 'bg-ocean-800 text-white'
                      : 'text-ocean-200 hover:text-white hover:bg-ocean-800/60'
                  }`}
                >
                  Admin
                  {pendingApprovalCount > 0 && (
                    <span className="ml-1.5 text-xs font-mono tabular-nums text-amber-300">
                      {pendingApprovalCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => onNavigate('instructor')}
                className={`h-9 px-3 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  currentPage === 'instructor'
                    ? 'bg-ocean-800 text-white'
                    : 'text-ocean-200 hover:text-white hover:bg-ocean-800/60'
                }`}
              >
                Instructor
              </button>

              <button
                type="button"
                onClick={() => onNavigate('question-bank')}
                className={`h-9 px-3 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  currentPage === 'question-bank'
                    ? 'bg-ocean-800 text-white'
                    : 'text-ocean-200 hover:text-white hover:bg-ocean-800/60'
                }`}
              >
                Question Bank
              </button>

              <button
                type="button"
                onClick={() => onNavigate('assessment', currentTestCode)}
                className={`h-9 px-3 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  currentPage === 'assessment'
                    ? 'bg-ocean-800 text-white'
                    : 'text-ocean-200 hover:text-white hover:bg-ocean-800/60'
                }`}
              >
                Assessment
              </button>

              <button
                type="button"
                onClick={() => onNavigate('results')}
                className={`h-9 px-3 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  currentPage === 'results'
                    ? 'bg-ocean-800 text-white'
                    : 'text-ocean-200 hover:text-white hover:bg-ocean-800/60'
                }`}
              >
                Results
              </button>
            </nav>
          )}

          {/* Zone 3: Account / Live Monitor Actions */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {lockedState ? (
              <span className="text-xs font-medium text-teal-300 whitespace-nowrap">
                Proctoring active
              </span>
            ) : instructorSession.isAuthenticated ? (
              <>
                {onOpenLiveMonitor && (
                  <button
                    type="button"
                    onClick={onOpenLiveMonitor}
                    className={`h-9 px-3 rounded-lg border text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      unacknowledgedAlertCount > 0
                        ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-500'
                        : 'bg-ocean-800 hover:bg-ocean-700 text-white border-ocean-700'
                    }`}
                    title="Open real-time assessment monitor"
                  >
                    {unacknowledgedAlertCount > 0 ? (
                      <ShieldAlert className="w-3.5 h-3.5" />
                    ) : (
                      <Radio
                        className={`w-3.5 h-3.5 ${
                          activeExamineeCount > 0 ? 'text-teal-300' : 'text-ocean-300'
                        }`}
                      />
                    )}
                    <span className="hidden sm:inline">Live Monitor</span>
                    {(unacknowledgedAlertCount > 0 || activeExamineeCount > 0) && (
                      <span className="font-mono text-xs tabular-nums">
                        {unacknowledgedAlertCount > 0
                          ? unacknowledgedAlertCount
                          : activeExamineeCount}
                      </span>
                    )}
                  </button>
                )}

                <span className="hidden lg:inline text-sm text-ocean-200 truncate max-w-[150px]">
                  {instructorSession.name}
                </span>

                <button
                  type="button"
                  onClick={onLogout}
                  className="h-9 px-2.5 rounded-lg text-sm font-medium text-ocean-200 hover:text-white hover:bg-ocean-800 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className={`hidden sm:inline-flex h-9 px-2.5 items-center rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    currentPage === 'admin'
                      ? 'text-white bg-ocean-800'
                      : 'text-ocean-200 hover:text-white'
                  }`}
                >
                  Admin
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className={`h-9 px-2.5 sm:px-3 inline-flex items-center rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    currentPage === 'login'
                      ? 'text-white bg-ocean-800'
                      : 'text-ocean-200 hover:text-white'
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('signup')}
                  className="h-9 px-3.5 inline-flex items-center rounded-lg bg-ocean-500 hover:bg-ocean-400 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Sign up
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mobile navigation strip */}
      {!lockedState && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden flex items-center justify-around border-t border-ocean-800 bg-ocean-900 px-2 h-10 text-xs"
        >
          {isAdminUser && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
                currentPage === 'admin' ? 'bg-ocean-800 text-white' : 'text-ocean-200'
              }`}
            >
              Admin{pendingApprovalCount > 0 ? ` (${pendingApprovalCount})` : ''}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('instructor')}
            className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
              currentPage === 'instructor' ? 'bg-ocean-800 text-white' : 'text-ocean-200'
            }`}
          >
            Instructor
          </button>
          <button
            type="button"
            onClick={() => onNavigate('question-bank')}
            className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
              currentPage === 'question-bank' ? 'bg-ocean-800 text-white' : 'text-ocean-200'
            }`}
          >
            Question Bank
          </button>
          <button
            type="button"
            onClick={() => onNavigate('assessment', currentTestCode)}
            className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
              currentPage === 'assessment' ? 'bg-ocean-800 text-white' : 'text-ocean-200'
            }`}
          >
            Assessment
          </button>
          <button
            type="button"
            onClick={() => onNavigate('results')}
            className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
              currentPage === 'results' ? 'bg-ocean-800 text-white' : 'text-ocean-200'
            }`}
          >
            Results
          </button>
        </nav>
      )}
    </header>
  );
};
