import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { InstructorPortal } from './pages/InstructorPortal';
import { AssessmentPortal } from './pages/AssessmentPortal';
import { ResultsDashboard } from './pages/ResultsDashboard';
import { LoginPage } from './pages/LoginPage';
import { SignUpPage } from './pages/SignUpPage';
import { InstructorSession } from './types';

type AppPage = 'instructor' | 'assessment' | 'results' | 'login' | 'signup';

export default function App() {
  // Parse initial route from URL path or search query
  const getInitialPage = (): { page: AppPage; testCode?: string } => {
    if (typeof window === 'undefined') {
      return { page: 'instructor' };
    }

    const path = window.location.pathname.toLowerCase();
    const params = new URLSearchParams(window.location.search);
    const pageParam = params.get('page')?.toLowerCase();
    const testId = params.get('testId') || params.get('code') || undefined;

    if (path.includes('assessment') || pageParam === 'assessment') {
      return { page: 'assessment', testCode: testId };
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

    return { page: 'assessment', testCode: testId };
  };

  const initialRoute = getInitialPage();
  const [currentPage, setCurrentPage] = useState<AppPage>(initialRoute.page);
  const [activeTestCode, setActiveTestCode] = useState<string | undefined>(initialRoute.testCode);
  const [isExamInProgress, setIsExamInProgress] = useState(false);
  const [intendedPage, setIntendedPage] = useState<AppPage>(initialRoute.page === 'login' || initialRoute.page === 'signup' ? 'instructor' : initialRoute.page);

  const isLockedTerminal = typeof window !== 'undefined' 
    ? new URLSearchParams(window.location.search).get('locked') === 'true' 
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
      {/* Universal Institutional Header with Multi-Page Navigation */}
      <Header
        currentPage={currentPage}
        onNavigate={navigateTo}
        instructorSession={instructorSession}
        onLogout={handleLogout}
        currentTestCode={activeTestCode}
        isExamInProgress={isExamInProgress}
        isLocked={isLockedTerminal}
      />

      {/* Main Multi-Page Routed View */}
      <main className="flex-1">
        {currentPage === 'instructor' && (
          instructorSession.isAuthenticated ? (
            <InstructorPortal
              onNavigateToAssessment={(testCode) => navigateTo('assessment', testCode)}
              onNavigateToResults={(testId) => navigateTo('results', testId)}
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

      {/* Institutional Footer */}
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
    </div>
  );
}
