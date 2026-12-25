/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Header, HeaderAppPage } from './components/Header';
import { InstructorPortal } from './pages/InstructorPortal';
import { AssessmentPortal } from './pages/AssessmentPortal';
import { ResultsDashboard } from './pages/ResultsDashboard';
import { LoginPage } from './pages/LoginPage';
import { SignUpPage } from './pages/SignUpPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { AdminDashboard } from './pages/AdminDashboard';
import { InstructorViolationAlertModal } from './components/InstructorViolationAlertModal';
import { InstructorMonitorClient, playViolationAlertChime } from './services/proctoringSocket';
import { assessmentApi, setAuthToken } from './services/api';
import { InstructorSession, LiveProctorSession, LiveViolationAlert } from './types';

type AppPage = HeaderAppPage;

export default function App() {
  // Parse initial route from URL path, search query, or hash
  const getInitialPage = (): { page: AppPage; testCode?: string } => {
    if (typeof window === 'undefined') {
      return { page: 'instructor' };
    }

    const rawPath = window.location.pathname;
    const path = rawPath.toLowerCase();
    const params = new URLSearchParams(window.location.search);
    const hashStr = window.location.hash || '';
    const hashQueryIdx = hashStr.indexOf('?');
    const hashParams = new URLSearchParams(
      hashQueryIdx >= 0 ? hashStr.slice(hashQueryIdx + 1) : hashStr.replace(/^#/, '')
    );

    const getParamCI = (key: string): string | undefined => {
      const target = key.toLowerCase();
      for (const [k, v] of params.entries()) {
        if (k.toLowerCase() === target && v.trim()) return v.trim();
      }
      for (const [k, v] of hashParams.entries()) {
        if (k.toLowerCase() === target && v.trim()) return v.trim();
      }
      return undefined;
    };

    const pageParam = getParamCI('page')?.toLowerCase();
    const pathMatch = rawPath.match(/\/assessment\/([^/?#]+)/i);
    const pathTestCode = pathMatch?.[1] ? decodeURIComponent(pathMatch[1]).trim() : undefined;
    const testId = getParamCI('testId') || getParamCI('code') || pathTestCode || undefined;

    if (path.includes('admin') || pageParam === 'admin') {
      return { page: 'admin', testCode: testId };
    }
    if (path.includes('forgot-password') || pageParam === 'forgot-password') {
      return { page: 'forgot-password', testCode: testId };
    }
    if (path.includes('results') || pageParam === 'results') {
      return { page: 'results', testCode: testId };
    }
    if (path.includes('signup') || pageParam === 'signup') {
      return { page: 'signup', testCode: testId };
    }
    if (path.includes('login') || pageParam === 'login') {
      return { page: 'login', testCode: testId };
    }
    if (path.includes('instructor') || pageParam === 'instructor') {
      return { page: 'instructor', testCode: testId };
    }
    if (path.includes('assessment') || pageParam === 'assessment' || testId) {
      return { page: 'assessment', testCode: testId };
    }

    return { page: 'assessment', testCode: testId };
  };

  const initialRoute = getInitialPage();
  const [currentPage, setCurrentPage] = useState<AppPage>(initialRoute.page);
  const [activeTestCode, setActiveTestCode] = useState<string | undefined>(initialRoute.testCode);
  const [isExamInProgress, setIsExamInProgress] = useState(false);
  const [intendedPage, setIntendedPage] = useState<AppPage>(
    initialRoute.page === 'login' || initialRoute.page === 'signup' || initialRoute.page === 'forgot-password'
      ? 'instructor'
      : initialRoute.page
  );
  const [authFormMode, setAuthFormMode] = useState<'instructor' | 'admin'>(
    initialRoute.page === 'admin' ? 'admin' : 'instructor'
  );
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState('');
  const [pendingApprovalCount, setPendingApprovalCount] = useState(0);

  const isLockedTerminal =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('locked')?.toLowerCase() === 'true'
      : false;

  // Server-verified session held strictly in React memory (never persisted in localStorage/sessionStorage)
  const [instructorSession, setInstructorSession] = useState<InstructorSession>({
    isAuthenticated: false,
    email: '',
    name: '',
    rank: '',
  });

  // Clean up any legacy client-side credential/session keys from localStorage
  useEffect(() => {
    try {
      localStorage.removeItem('cadeteval_instructor_session');
      localStorage.removeItem('cadeteval_registered_users');
    } catch {}
  }, []);

  // Load pending approval count whenever an Admin is signed in
  useEffect(() => {
    if (!instructorSession.isAuthenticated || instructorSession.role !== 'admin') {
      setPendingApprovalCount(0);
      return;
    }
    let active = true;
    assessmentApi.getAdminOverview().then((res) => {
      if (active && res.success && res.stats) {
        setPendingApprovalCount(res.stats.pendingApprovals);
      }
    });
    return () => {
      active = false;
    };
  }, [instructorSession.isAuthenticated, instructorSession.role]);

  // Real-Time Assessment Proctoring & Violation Monitoring State (Instructor/Admin)
  const [liveSessions, setLiveSessions] = useState<LiveProctorSession[]>([]);
  const [liveAlerts, setLiveAlerts] = useState<LiveViolationAlert[]>([]);
  const [proctorWsConnected, setProctorWsConnected] = useState(false);
  const [alertSoundEnabled, setAlertSoundEnabled] = useState(true);
  const [highlightedSessionId, setHighlightedSessionId] = useState<string | null>(null);
  const [requestedInstructorTab, setRequestedInstructorTab] = useState<
    'create' | 'preview' | 'bank' | 'monitor' | null
  >(null);
  const monitorClientRef = useRef<InstructorMonitorClient | null>(null);
  const alertSoundEnabledRef = useRef(alertSoundEnabled);
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  alertSoundEnabledRef.current = alertSoundEnabled;

  useEffect(() => {
    if (!instructorSession.isAuthenticated) {
      monitorClientRef.current?.disconnect();
      monitorClientRef.current = null;
      seenAlertIdsRef.current.clear();
      setProctorWsConnected(false);
      setLiveSessions([]);
      setLiveAlerts([]);
      return;
    }

    const client = new InstructorMonitorClient({
      onConnectionChange: (connected) => setProctorWsConnected(connected),
      onInit: ({ sessions, alerts }) => {
        setLiveSessions(sessions || []);
        setLiveAlerts(alerts || []);
      },
      onSessionUpserted: (session) => {
        setLiveSessions((prev) => {
          const exists = prev.some((s) => s.sessionId === session.sessionId);
          const next = exists
            ? prev.map((s) => (s.sessionId === session.sessionId ? session : s))
            : [session, ...prev];
          return next.sort(
            (a, b) => new Date(b.lastHeartbeatAt).getTime() - new Date(a.lastHeartbeatAt).getTime()
          );
        });
      },
      onViolationAlert: (alert) => {
        if (seenAlertIdsRef.current.has(alert.alertId)) {
          return;
        }
        seenAlertIdsRef.current.add(alert.alertId);
        if (alertSoundEnabledRef.current) {
          playViolationAlertChime(alert.severity);
        }
        setLiveAlerts((prev) => {
          if (prev.some((a) => a.alertId === alert.alertId)) {
            return prev;
          }
          return [alert, ...prev].slice(0, 100);
        });
      },
      onAlertAcknowledged: (alertId) => {
        setLiveAlerts((prev) =>
          prev.map((a) => (a.alertId === alertId ? { ...a, acknowledged: true } : a))
        );
      },
      onAlertsAcknowledgedAll: () => {
        setLiveAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: true })));
      },
    });

    monitorClientRef.current = client;
    client.connect(instructorSession.email || undefined);

    return () => {
      client.disconnect();
      if (monitorClientRef.current === client) {
        monitorClientRef.current = null;
      }
    };
  }, [instructorSession.isAuthenticated, instructorSession.email]);

  const handleAcknowledgeAlert = useCallback((alertId: string) => {
    setLiveAlerts((prev) =>
      prev.map((a) => (a.alertId === alertId ? { ...a, acknowledged: true } : a))
    );
    monitorClientRef.current?.acknowledgeAlert(alertId);
  }, []);

  const handleAcknowledgeAllAlerts = useCallback(() => {
    setLiveAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: true })));
    monitorClientRef.current?.acknowledgeAll();
  }, []);

  const handleWarnCadet = useCallback(
    (sessionId: string, message: string) => {
      monitorClientRef.current?.warnCadet(sessionId, message, instructorSession.name || 'Instructor');
    },
    [instructorSession.name]
  );

  const handleTerminateSession = useCallback((sessionId: string, reason: string) => {
    monitorClientRef.current?.terminateSession(sessionId, reason);
  }, []);

  const handleClearFinishedSessions = useCallback(() => {
    monitorClientRef.current?.clearFinished();
  }, []);

  const activeExamineeCount = liveSessions.filter(
    (s) => s.status === 'active' || s.status === 'flagged'
  ).length;
  const unacknowledgedAlertCount = liveAlerts.filter((a) => !a.acknowledged).length;

  // Handle SPA URL change
  const navigateTo = (page: AppPage, testIdOrCode?: string, replaceUrl = false) => {
    if (isLockedTerminal && page !== 'assessment') {
      console.warn('Navigation blocked: Terminal is in locked assessment mode.');
      return;
    }

    if (page === 'admin') {
      setAuthFormMode('admin');
    }

    setCurrentPage(page);
    if (page !== 'login' && page !== 'signup' && page !== 'forgot-password') {
      setIntendedPage(page);
    }
    if (testIdOrCode) {
      setActiveTestCode(testIdOrCode);
    }

    const targetUrl = testIdOrCode
      ? `/?page=${page}&testId=${encodeURIComponent(testIdOrCode)}`
      : `/?page=${page}`;

    if (replaceUrl) {
      window.history.replaceState({ page, testCode: testIdOrCode }, '', targetUrl);
    } else {
      window.history.pushState({ page, testCode: testIdOrCode }, '', targetUrl);
    }
  };

  // Sync with browser back/forward buttons
  useEffect(() => {
    const handlePopState = () => {
      const route = getInitialPage();
      setCurrentPage(route.page);
      if (route.page !== 'login' && route.page !== 'signup' && route.page !== 'forgot-password') {
        setIntendedPage(route.page);
      }
      if (route.testCode) {
        setActiveTestCode(route.testCode);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Login / Signup handler
  const handleLoginSuccess = (session: InstructorSession) => {
    setAuthToken(session.token || null);
    setInstructorSession(session);

    if (session.role === 'admin') {
      const adminDest: AppPage =
        intendedPage === 'results' || intendedPage === 'instructor' ? intendedPage : 'admin';
      navigateTo(adminDest);
    } else {
      const dest: AppPage =
        intendedPage === 'results' || intendedPage === 'instructor' ? intendedPage : 'instructor';
      navigateTo(dest);
    }
  };

  // Logout handler
  const handleLogout = async () => {
    await assessmentApi.logout();
    const emptySession: InstructorSession = {
      isAuthenticated: false,
      email: '',
      name: '',
      rank: '',
    };
    setInstructorSession(emptySession);
    setPendingApprovalCount(0);
    navigateTo('login');
  };

  const openSignUp = (mode: 'instructor' | 'admin' = 'instructor') => {
    setAuthFormMode(mode);
    navigateTo('signup');
  };

  const openLogin = (mode: 'instructor' | 'admin' = 'instructor') => {
    setAuthFormMode(mode);
    navigateTo('login');
  };

  const openForgotPassword = (prefillEmail?: string) => {
    if (prefillEmail) setForgotPasswordEmail(prefillEmail);
    navigateTo('forgot-password');
  };

  return (
    <div className="min-h-screen bg-ocean-50 text-ocean-950 flex flex-col font-sans antialiased selection:bg-ocean-700 selection:text-white">
      {/* Universal Institutional Header */}
      {!isExamInProgress && (
        <Header
          currentPage={currentPage}
          onNavigate={navigateTo}
          instructorSession={instructorSession}
          onLogout={handleLogout}
          currentTestCode={activeTestCode}
          isExamInProgress={isExamInProgress}
          isLocked={isLockedTerminal}
          activeExamineeCount={activeExamineeCount}
          unacknowledgedAlertCount={unacknowledgedAlertCount}
          pendingApprovalCount={pendingApprovalCount}
          onOpenLiveMonitor={() => {
            setRequestedInstructorTab('monitor');
            navigateTo('instructor');
          }}
        />
      )}

      {/* Real-Time Instructor Violation Prompt Overlay */}
      {instructorSession.isAuthenticated && currentPage !== 'assessment' && !isLockedTerminal && (
        <InstructorViolationAlertModal
          alerts={liveAlerts}
          soundEnabled={alertSoundEnabled}
          onToggleSound={() => setAlertSoundEnabled((prev) => !prev)}
          onAcknowledge={handleAcknowledgeAlert}
          onAcknowledgeAll={handleAcknowledgeAllAlerts}
          onOpenLiveMonitor={(sessionId) => {
            if (sessionId) {
              setHighlightedSessionId(sessionId);
              setTimeout(
                () => setHighlightedSessionId((curr) => (curr === sessionId ? null : curr)),
                6000
              );
            }
            setRequestedInstructorTab('monitor');
            navigateTo('instructor');
          }}
          onWarnCadet={handleWarnCadet}
          onTerminateSession={handleTerminateSession}
        />
      )}

      {/* Main Multi-Page Routed View */}
      <main className="flex-1">
        {currentPage === 'admin' &&
          (instructorSession.isAuthenticated && instructorSession.role === 'admin' ? (
            <AdminDashboard
              adminSession={instructorSession}
              onPendingCountChange={setPendingApprovalCount}
            />
          ) : (
            <LoginPage
              initialMode="admin"
              onLoginSuccess={handleLoginSuccess}
              onNavigateToAssessment={() => navigateTo('assessment')}
              onNavigateToSignUp={openSignUp}
              onNavigateToForgotPassword={openForgotPassword}
            />
          ))}

        {currentPage === 'instructor' &&
          (instructorSession.isAuthenticated ? (
            <InstructorPortal
              onNavigateToAssessment={(testCode) => navigateTo('assessment', testCode)}
              onNavigateToResults={(testId) => navigateTo('results', testId)}
              instructorSession={instructorSession}
              liveSessions={liveSessions}
              liveAlerts={liveAlerts}
              proctorWsConnected={proctorWsConnected}
              alertSoundEnabled={alertSoundEnabled}
              highlightedSessionId={highlightedSessionId}
              requestedTab={requestedInstructorTab}
              onClearRequestedTab={() => setRequestedInstructorTab(null)}
              onToggleAlertSound={() => setAlertSoundEnabled((prev) => !prev)}
              onAcknowledgeAlert={handleAcknowledgeAlert}
              onAcknowledgeAllAlerts={handleAcknowledgeAllAlerts}
              onWarnCadet={handleWarnCadet}
              onTerminateSession={handleTerminateSession}
              onClearFinishedSessions={handleClearFinishedSessions}
            />
          ) : (
            <LoginPage
              initialMode="instructor"
              onLoginSuccess={handleLoginSuccess}
              onNavigateToAssessment={() => navigateTo('assessment')}
              onNavigateToSignUp={openSignUp}
              onNavigateToForgotPassword={openForgotPassword}
            />
          ))}

        {currentPage === 'assessment' && (
          <AssessmentPortal
            initialTestIdOrCode={activeTestCode}
            isInstructorPreview={instructorSession.isAuthenticated}
            onNavigateToResults={(testId) => navigateTo('results', testId)}
            onNavigateToInstructor={() => navigateTo('instructor')}
            onExamStatusChange={setIsExamInProgress}
          />
        )}

        {currentPage === 'results' &&
          (instructorSession.isAuthenticated ? (
            <ResultsDashboard
              selectedTestId={activeTestCode}
              onNavigateToInstructor={() => navigateTo('instructor')}
              onNavigateToAssessment={(testId) => navigateTo('assessment', testId)}
              instructorSession={instructorSession}
            />
          ) : (
            <LoginPage
              initialMode="instructor"
              onLoginSuccess={handleLoginSuccess}
              onNavigateToAssessment={() => navigateTo('assessment')}
              onNavigateToSignUp={openSignUp}
              onNavigateToForgotPassword={openForgotPassword}
            />
          ))}

        {currentPage === 'login' && (
          <LoginPage
            initialMode={authFormMode}
            onLoginSuccess={handleLoginSuccess}
            onNavigateToAssessment={() => navigateTo('assessment')}
            onNavigateToSignUp={openSignUp}
            onNavigateToForgotPassword={openForgotPassword}
          />
        )}

        {currentPage === 'signup' && (
          <SignUpPage
            initialMode={authFormMode}
            onSignUpSuccess={handleLoginSuccess}
            onNavigateToLogin={openLogin}
            onNavigateToAssessment={() => navigateTo('assessment')}
          />
        )}

        {currentPage === 'forgot-password' && (
          <ForgotPasswordPage
            initialEmail={forgotPasswordEmail}
            onNavigateToLogin={openLogin}
          />
        )}
      </main>

      {/* Minimalist Ocean-Tinted Footer */}
      {!isExamInProgress && (
        <footer className="bg-white border-t border-ocean-200/70 text-slate-500 py-5 px-4 text-xs">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1">
              <span className="font-semibold text-ocean-900">Cadet Evaluation System</span>
              <span className="text-ocean-300">·</span>
              <span className="text-slate-500">
                &copy; {new Date().getFullYear()} Paolo Angelo D. Samson. All rights reserved.
              </span>
            </div>
            {currentPage === 'assessment' || isExamInProgress ? (
              <span className="text-slate-500">
                Proctored examination terminal · Academic integrity protocols active
              </span>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
                <button
                  type="button"
                  onClick={() => navigateTo('admin')}
                  className={`hover:text-ocean-700 transition-colors cursor-pointer ${
                    currentPage === 'admin' ? 'text-ocean-800 font-semibold' : ''
                  }`}
                >
                  Admin
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('instructor')}
                  className={`hover:text-ocean-700 transition-colors cursor-pointer ${
                    currentPage === 'instructor' ? 'text-ocean-800 font-semibold' : ''
                  }`}
                >
                  Instructor
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('assessment', activeTestCode)}
                  className={`hover:text-ocean-700 transition-colors cursor-pointer ${
                    currentPage === 'assessment' ? 'text-ocean-800 font-semibold' : ''
                  }`}
                >
                  Assessment
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('results')}
                  className={`hover:text-ocean-700 transition-colors cursor-pointer ${
                    currentPage === 'results' ? 'text-ocean-800 font-semibold' : ''
                  }`}
                >
                  Results
                </button>
              </div>
            )}
          </div>
        </footer>
      )}
    </div>
  );
}
