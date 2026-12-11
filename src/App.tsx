import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Header } from './components/Header';
import { InstructorPortal } from './pages/InstructorPortal';
import { AssessmentPortal } from './pages/AssessmentPortal';
import { ResultsDashboard } from './pages/ResultsDashboard';
import { LoginPage } from './pages/LoginPage';
import { SignUpPage } from './pages/SignUpPage';
import { InstructorViolationAlertModal } from './components/InstructorViolationAlertModal';
import { InstructorMonitorClient, playViolationAlertChime } from './services/proctoringSocket';
import { InstructorSession, LiveProctorSession, LiveViolationAlert } from './types';

type AppPage = 'instructor' | 'assessment' | 'results' | 'login' | 'signup';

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
    const hashParams = new URLSearchParams(hashQueryIdx >= 0 ? hashStr.slice(hashQueryIdx + 1) : hashStr.replace(/^#/, ''));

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
  const [intendedPage, setIntendedPage] = useState<AppPage>(initialRoute.page === 'login' || initialRoute.page === 'signup' ? 'instructor' : initialRoute.page);

  const isLockedTerminal = typeof window !== 'undefined' 
    ? new URLSearchParams(window.location.search).get('locked')?.toLowerCase() === 'true'
    : false;

  // Instructor session state (persisted in localStorage)
  const [instructorSession, setInstructorSession] = useState<InstructorSession>(() => {
    try {
      const saved = localStorage.getItem('cadeteval_instructor_session');
      if (saved) {
        return JSON.parse(saved);
      }
    } catch {}
    return {
      isAuthenticated: false,
      email: '',
      name: '',
      rank: ''
    };
  });

  // Real-Time Assessment Proctoring & Violation Monitoring State (Instructor)
  const [liveSessions, setLiveSessions] = useState<LiveProctorSession[]>([]);
  const [liveAlerts, setLiveAlerts] = useState<LiveViolationAlert[]>([]);
  const [proctorWsConnected, setProctorWsConnected] = useState(false);
  const [alertSoundEnabled, setAlertSoundEnabled] = useState(true);
  const [highlightedSessionId, setHighlightedSessionId] = useState<string | null>(null);
  const [requestedInstructorTab, setRequestedInstructorTab] = useState<'create' | 'preview' | 'bank' | 'monitor' | null>(null);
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

  const handleWarnCadet = useCallback((sessionId: string, message: string) => {
    monitorClientRef.current?.warnCadet(sessionId, message, instructorSession.name || 'Instructor');
  }, [instructorSession.name]);

  const handleTerminateSession = useCallback((sessionId: string, reason: string) => {
    monitorClientRef.current?.terminateSession(sessionId, reason);
  }, []);

  const handleClearFinishedSessions = useCallback(() => {
    monitorClientRef.current?.clearFinished();
  }, []);

  const activeExamineeCount = liveSessions.filter((s) => s.status === 'active' || s.status === 'flagged').length;
  const unacknowledgedAlertCount = liveAlerts.filter((a) => !a.acknowledged).length;

  // Handle URL change
  const navigateTo = (page: AppPage, testIdOrCode?: string, replaceUrl = false) => {
    if (isLockedTerminal && page !== 'assessment') {
      console.warn("Navigation blocked: Terminal is in locked assessment mode.");
      return;
    }

    setCurrentPage(page);
    if (page !== 'login' && page !== 'signup') {
      setIntendedPage(page);
    }
    if (testIdOrCode) {
      setActiveTestCode(testIdOrCode);
    }

    // In a SPA, using query parameters is safer for environments like Vercel
    const targetUrl = testIdOrCode ? `/?page=${page}&testId=${encodeURIComponent(testIdOrCode)}` : `/?page=${page}`;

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
      if (route.page !== 'login' && route.page !== 'signup') {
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
    setInstructorSession(session);
    try {
      localStorage.setItem('cadeteval_instructor_session', JSON.stringify(session));
    } catch {}
    // Navigate to the user's intended target page (e.g., results or instructor)
    const destination = intendedPage && intendedPage !== 'login' && intendedPage !== 'signup' ? intendedPage : 'instructor';
    navigateTo(destination);
  };

  // Logout handler
  const handleLogout = () => {
    const emptySession: InstructorSession = {
      isAuthenticated: false,
      email: '',
      name: '',
      rank: ''
    };
    setInstructorSession(emptySession);
    try {
      localStorage.removeItem('cadeteval_instructor_session');
    } catch {}
    navigateTo('login');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans antialiased selection:bg-blue-600 selection:text-white">
      {/* Universal Institutional Header with Multi-Page Navigation (hidden during active full-screen exam) */}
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
          onOpenLiveMonitor={() => {
            setRequestedInstructorTab('monitor');
            navigateTo('instructor');
          }}
        />
      )}

      {/* Real-Time Instructor Violation Prompt Overlay (active across all instructor pages) */}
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
              setTimeout(() => setHighlightedSessionId((curr) => (curr === sessionId ? null : curr)), 6000);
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
        {currentPage === 'instructor' && (
          instructorSession.isAuthenticated ? (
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
              onLoginSuccess={handleLoginSuccess}
              onNavigateToAssessment={() => navigateTo('assessment')}
              onNavigateToSignUp={() => navigateTo('signup')}
            />
          )
        )}

        {currentPage === 'assessment' && (
          <AssessmentPortal
            initialTestIdOrCode={activeTestCode}
            isInstructorPreview={instructorSession.isAuthenticated}
            onNavigateToResults={(testId) => navigateTo('results', testId)}
            onNavigateToInstructor={() => navigateTo('instructor')}
            onExamStatusChange={setIsExamInProgress}
          />
        )}

        {currentPage === 'results' && (
          instructorSession.isAuthenticated ? (
            <ResultsDashboard
              selectedTestId={activeTestCode}
              onNavigateToInstructor={() => navigateTo('instructor')}
              onNavigateToAssessment={(testId) => navigateTo('assessment', testId)}
              instructorSession={instructorSession}
            />
          ) : (
            <LoginPage
              onLoginSuccess={handleLoginSuccess}
              onNavigateToAssessment={() => navigateTo('assessment')}
              onNavigateToSignUp={() => navigateTo('signup')}
            />
          )
        )}

        {currentPage === 'login' && (
          <LoginPage
            onLoginSuccess={handleLoginSuccess}
            onNavigateToAssessment={() => navigateTo('assessment')}
            onNavigateToSignUp={() => navigateTo('signup')}
          />
        )}

        {currentPage === 'signup' && (
          <SignUpPage
            onSignUpSuccess={handleLoginSuccess}
            onNavigateToLogin={() => navigateTo('login')}
            onNavigateToAssessment={() => navigateTo('assessment')}
          />
        )}
      </main>

      {/* Institutional Footer (hidden during active full-screen exam) */}
      {!isExamInProgress && (
        <footer className="bg-slate-900 border-t border-slate-800 text-slate-400 py-6 px-4 text-xs font-mono">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
            <div>
              <span className="font-bold text-slate-200">
                Cadet Evaluation System
              </span>
              <p className="text-slate-400 text-[11px] mt-0.5">
                Secure Assessment Terminal & Proctoring
              </p>
            </div>
            {currentPage === 'assessment' || isExamInProgress ? (
              <div className="flex items-center gap-2 text-slate-400 font-mono text-[11px]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>🔒 Proctored Examination Terminal • Academic Integrity Protocols Active</span>
              </div>
            ) : (
              <div className="flex items-center gap-4 text-[11px]">
                <button 
                  onClick={() => navigateTo('instructor')} 
                  className={`hover:text-white transition-colors cursor-pointer ${currentPage === 'instructor' ? 'text-blue-400 font-bold' : ''}`}
                >
                  Instructor Portal
                </button>
                <span className="text-slate-700">•</span>
                <button 
                  onClick={() => navigateTo('assessment', activeTestCode)} 
                  className={`hover:text-white transition-colors cursor-pointer ${currentPage === 'assessment' ? 'text-blue-400 font-bold' : ''}`}
                >
                  Cadet Terminal
                </button>
                <span className="text-slate-700">•</span>
                <button 
                  onClick={() => navigateTo('results')} 
                  className={`hover:text-white transition-colors cursor-pointer ${currentPage === 'results' ? 'text-blue-400 font-bold' : ''}`}
                >
                  Results History
                </button>
              </div>
            )}
          </div>
        </footer>
      )}
    </div>
  );
}
