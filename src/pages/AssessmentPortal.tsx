/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import QRCode from 'qrcode';
import { buildAssessmentPath, getPublicUrl, matchesTestIdentifier, normalizeAccessCodeInput } from '../utils/url';
import { 
  ShieldAlert, 
  ShieldCheck, 
  Clock, 
  AlertTriangle, 
  Maximize, 
  Minimize, 
  CheckCircle2, 
  Flag, 
  ChevronLeft, 
  ChevronRight, 
  Send, 
  Lock, 
  UserCheck, 
  Award,
  FileCheck,
  RotateCcw,
  BookOpen,
  BarChart3,
  EyeOff,
  ArrowLeft,
  Home,
  LayoutDashboard,
  Trash2,
  X,
  FileText,
  Copy,
  Check
} from 'lucide-react';
import { AssessmentTest, Question, CadetSubmission, ViolationRecord, sortQuestionsByExamType, isAssessmentExpired, formatExpirationDateTime } from '../types';
import { assessmentApi } from '../services/api';
import { sampleTests } from '../data/sampleTests';
import { MathRenderer } from '../components/MathRenderer';
import { CadetProctorClient } from '../services/proctoringSocket';

interface AssessmentPortalProps {
  initialTestIdOrCode?: string;
  isInstructorPreview?: boolean;
  onNavigateToResults: (testId?: string) => void;
  onNavigateToInstructor: () => void;
  onExamStatusChange?: (inProgress: boolean) => void;
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function shuffleQuestionsByType(questions: Question[]): string[] {
  const sorted = sortQuestionsByExamType(questions);
  const mcq = shuffleArray(sorted.filter((q) => q.format === 'mcq'));
  const identification = shuffleArray(sorted.filter((q) => q.format === 'identification'));
  const essay = shuffleArray(sorted.filter((q) => q.format === 'essay'));
  const other = shuffleArray(
    sorted.filter((q) => q.format !== 'mcq' && q.format !== 'identification' && q.format !== 'essay')
  );
  return [...mcq, ...identification, ...essay, ...other].map((q) => q.id);
}

export const AssessmentPortal: React.FC<AssessmentPortalProps> = ({
  initialTestIdOrCode,
  isInstructorPreview,
  onNavigateToResults,
  onNavigateToInstructor,
  onExamStatusChange
}) => {
  // Test loading & selection
  const [test, setTest] = useState<AssessmentTest | null>(null);
  const [availableTests, setAvailableTests] = useState<AssessmentTest[]>([]);
  const [loadingTest, setLoadingTest] = useState(true);
  const [testAccessInput, setTestAccessInput] = useState(initialTestIdOrCode || '');
  const [testNotFound, setTestNotFound] = useState(false);
  const [terminalQrCode, setTerminalQrCode] = useState<string | null>(null);
  const [copiedTerminalLink, setCopiedTerminalLink] = useState(false);

  const handleCopyTerminalLink = () => {
    const url = getPublicUrl(`/?page=assessment&locked=true`);
    navigator.clipboard.writeText(url);
    setCopiedTerminalLink(true);
    setTimeout(() => setCopiedTerminalLink(false), 2000);
  };

  // Generate QR code for this terminal
  useEffect(() => {
    async function generateQr() {
      try {
        const url = getPublicUrl(`/?page=assessment&locked=true`);
        const qr = await QRCode.toDataURL(url, {
          width: 200,
          margin: 1,
          color: { dark: '#0f172a', light: '#ffffff' }
        });
        setTerminalQrCode(qr);
      } catch (err) {
        console.warn('Failed to generate terminal QR code', err);
      }
    }
    generateQr();
  }, []);

  // Cadet Identity State - Empty by default so user never has to backspace sample text
  const [cadetName, setCadetName] = useState('');
  const [cadetId, setCadetId] = useState('');
  const [section, setSection] = useState('');
  const [honorPledgeAccepted, setHonorPledgeAccepted] = useState(false);

  // Track whether input currently contains demo/sample text
  const [isSampleData, setIsSampleData] = useState({ name: false, id: false, section: false });

  // Exam Progress State
  const [examStarted, setExamStarted] = useState(false);
  const [examSubmitted, setExamSubmitted] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<CadetSubmission | null>(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [flaggedQuestions, setFlaggedQuestions] = useState<Record<string, boolean>>({});
  const [questionOrder, setQuestionOrder] = useState<string[]>([]);
  const [choiceOrders, setChoiceOrders] = useState<Record<string, number[]>>({});
  const [timeRemainingSeconds, setTimeRemainingSeconds] = useState(45 * 60);
  const [showSubmitConfirmModal, setShowSubmitConfirmModal] = useState(false);

  const orderedQuestions = useMemo(() => {
    if (!test) return [] as Question[];
    if (!test.shuffleQuestions || questionOrder.length === 0) {
      return test.questions;
    }
    const byId = new Map<string, Question>(test.questions.map((q) => [q.id, q]));
    const ordered: Question[] = [];
    const seen = new Set<string>();
    for (const id of questionOrder) {
      const q = byId.get(id);
      if (q && !seen.has(id)) {
        ordered.push(q);
        seen.add(id);
      }
    }
    for (const q of test.questions) {
      if (!seen.has(q.id)) {
        ordered.push(q);
      }
    }
    return sortQuestionsByExamType(ordered);
  }, [test, questionOrder]);

  // Lockdown & Proctoring State
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [fullscreenFallbackNotice, setFullscreenFallbackNotice] = useState<string | null>(null);
  const [violationCount, setViolationCount] = useState(0);
  const [violationLog, setViolationLog] = useState<ViolationRecord[]>([]);
  const [activeWarningModal, setActiveWarningModal] = useState<string | null>(null);
  const [showFullscreenOverlay, setShowFullscreenOverlay] = useState(false);
  const [hasSavedProgress, setHasSavedProgress] = useState(false);
  const [launchValidationError, setLaunchValidationError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!test?.expiresAt || examStarted || examSubmitted) return;
    setNowMs(Date.now());
    const interval = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(interval);
  }, [test?.expiresAt, examStarted, examSubmitted]);

  const isTestExpired = isAssessmentExpired(test, nowMs);

  // Synchronization refs to prevent React state race conditions during auto-submission
  const violationCountRef = useRef<number>(0);
  const violationLogRef = useRef<ViolationRecord[]>([]);
  const isSubmittingRef = useRef<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [autoSubmittingReason, setAutoSubmittingReason] = useState<string | null>(null);
  const [instructorWarningBanner, setInstructorWarningBanner] = useState<{
    message: string;
    instructorName: string;
    timestamp: string;
  } | null>(null);

  const startTimeRef = useRef<string>('');
  const proctorClientRef = useRef<CadetProctorClient | null>(null);
  const proctorSessionIdRef = useRef<string>('');
  const lastViolationRef = useRef<ViolationRecord | null>(null);
  const lastTabSwitchAtRef = useRef<number>(0);
  const lastStrikeAtMsRef = useRef<number>(0);
  const examStartedAtMsRef = useRef<number>(0);
  const fullscreenTransitionAtMsRef = useRef<number>(0);
  const lastTouchActivityAtRef = useRef<number>(0);
  const hasTouchActivityRef = useRef<boolean>(false);
  const lastInputFocusAtMsRef = useRef<number>(0);
  const lastViewportResizeAtMsRef = useRef<number>(0);
  const hasEnteredNativeFullscreenRef = useRef<boolean>(false);
  const examContainerRef = useRef<HTMLDivElement | null>(null);
  const testRef = useRef<AssessmentTest | null>(test);
  const cadetNameRef = useRef<string>(cadetName);
  const cadetIdRef = useRef<string>(cadetId);
  const sectionRef = useRef<string>(section);
  const examSubmittedRef = useRef<boolean>(examSubmitted);
  const responsesRef = useRef<Record<string, string>>(responses);
  const flaggedQuestionsRef = useRef<Record<string, boolean>>(flaggedQuestions);
  const questionOrderRef = useRef<string[]>(questionOrder);
  const choiceOrdersRef = useRef<Record<string, number[]>>(choiceOrders);
  const currentQuestionIndexRef = useRef<number>(currentQuestionIndex);
  const timeRemainingRef = useRef<number>(timeRemainingSeconds);
  const isFullscreenRef = useRef<boolean>(isFullscreen);
  const triggerAutoSubmissionRef = useRef<(strikes: number, reason?: string, isViolationTermination?: boolean) => void>(() => {});
  const logViolationRef = useRef<(type: ViolationRecord['type'], description: string) => void>(() => {});
  const handleStrikeViolationRef = useRef<(message: string) => void>(() => {});

  testRef.current = test;
  cadetNameRef.current = cadetName;
  cadetIdRef.current = cadetId;
  sectionRef.current = section;
  examSubmittedRef.current = examSubmitted;
  responsesRef.current = responses;
  flaggedQuestionsRef.current = flaggedQuestions;
  questionOrderRef.current = questionOrder;
  choiceOrdersRef.current = choiceOrders;
  currentQuestionIndexRef.current = currentQuestionIndex;
  timeRemainingRef.current = timeRemainingSeconds;
  isFullscreenRef.current = isFullscreen;

  const liveAnsweredCount = useMemo(
    () => Object.keys(responses).filter((k) => (responses[k] || '').trim().length > 0).length,
    [responses]
  );

  // Cleanup proctoring WebSocket & Firestore listeners on unmount
  useEffect(() => {
    return () => {
      proctorClientRef.current?.disconnect();
      proctorClientRef.current = null;
    };
  }, []);

  // Push live progress updates to instructor monitor when answered count, question, or fullscreen state changes
  useEffect(() => {
    if (!examStarted || examSubmitted || !proctorClientRef.current || !proctorSessionIdRef.current) return;
    proctorClientRef.current.sendProgress({
      sessionId: proctorSessionIdRef.current,
      answeredCount: liveAnsweredCount,
      currentQuestionIndex,
      timeRemainingSeconds: timeRemainingRef.current,
      isFullscreen,
    });
  }, [examStarted, examSubmitted, liveAnsweredCount, currentQuestionIndex, isFullscreen]);

  // 20-second live heartbeat for remaining time and presence awareness
  useEffect(() => {
    if (!examStarted || examSubmitted) return;
    const hb = setInterval(() => {
      if (!proctorClientRef.current || !proctorSessionIdRef.current) return;
      const answered = Object.keys(responsesRef.current).filter(k => (responsesRef.current[k] || '').trim().length > 0).length;
      proctorClientRef.current.sendProgress({
        sessionId: proctorSessionIdRef.current,
        answeredCount: answered,
        currentQuestionIndex: currentQuestionIndexRef.current,
        timeRemainingSeconds: timeRemainingRef.current,
        isFullscreen: isFullscreenRef.current,
      });
    }, 20000);
    return () => clearInterval(hb);
  }, [examStarted, examSubmitted]);

  // Load Test and all active tests from Server or Initial Props
  useEffect(() => {
    let isMounted = true;

    const extractTargetIdentifiers = (): { candidates: string[]; preferredDisplayCode: string } => {
      const candidates: string[] = [];
      const addCandidate = (val?: string | null) => {
        const clean = (val || '').trim();
        if (clean && !candidates.some((c) => c.toLowerCase() === clean.toLowerCase())) {
          candidates.push(clean);
        }
      };

      addCandidate(initialTestIdOrCode);

      let displayCode = '';
      if (typeof window !== 'undefined') {
        const searchParams = new URLSearchParams(window.location.search);
        const hashStr = window.location.hash || '';
        const hashQueryIdx = hashStr.indexOf('?');
        const hashParams = new URLSearchParams(
          hashQueryIdx >= 0 ? hashStr.slice(hashQueryIdx + 1) : hashStr.replace(/^#/, '')
        );

        const getCI = (params: URLSearchParams, key: string) => {
          const target = key.toLowerCase();
          for (const [k, v] of params.entries()) {
            if (k.toLowerCase() === target && v.trim()) return v.trim();
          }
          return null;
        };

        const searchTestId = getCI(searchParams, 'testId');
        const searchCode = getCI(searchParams, 'code');
        const hashTestId = getCI(hashParams, 'testId');
        const hashCode = getCI(hashParams, 'code');
        const pathMatch = window.location.pathname.match(/\/assessment\/([^/?#]+)/i);
        const pathCode = pathMatch?.[1] ? decodeURIComponent(pathMatch[1]).trim() : null;

        addCandidate(searchTestId);
        addCandidate(searchCode);
        addCandidate(hashTestId);
        addCandidate(hashCode);
        addCandidate(pathCode);

        displayCode = searchCode || hashCode || pathCode || initialTestIdOrCode || searchTestId || hashTestId || '';
      } else {
        displayCode = initialTestIdOrCode || '';
      }

      return { candidates, preferredDisplayCode: displayCode.trim() };
    };

    const findInList = (list: AssessmentTest[], candidates: string[]): AssessmentTest | null => {
      for (const q of candidates) {
        const match = list.find((t) => matchesTestIdentifier(t, q));
        if (match) return match;
      }
      return null;
    };

    async function load() {
      setLoadingTest(true);
      setTestNotFound(false);

      const { candidates, preferredDisplayCode } = extractTargetIdentifiers();

      const resolveFromCandidates = async (): Promise<{ loaded: AssessmentTest | null; all: AssessmentTest[] }> => {
        let loaded: AssessmentTest | null = null;
        for (const candidate of candidates) {
          loaded = await assessmentApi.getTestById(candidate);
          if (loaded) break;
        }

        let all: AssessmentTest[] = [];
        try {
          all = await assessmentApi.getTests();
        } catch (err) {
          console.warn('Error loading tests:', err);
        }

        if (!loaded && all.length > 0) {
          loaded = findInList(all, candidates);
        }

        return { loaded, all };
      };

      if (candidates.length > 0) {
        if (isMounted && preferredDisplayCode) {
          setTestAccessInput(preferredDisplayCode);
        }

        let { loaded, all } = await resolveFromCandidates();

        // Retry once briefly in case the QR code was scanned while the server sync was still completing
        if (!loaded && isMounted) {
          await new Promise((resolve) => setTimeout(resolve, 600));
          if (isMounted) {
            const retryResult = await resolveFromCandidates();
            loaded = retryResult.loaded;
            if (retryResult.all.length > 0) {
              all = retryResult.all;
            }
          }
        }

        if (isMounted) {
          setAvailableTests(all);
          if (loaded) {
            setTest(loaded);
            setTestAccessInput(loaded.accessCode);
            setTimeRemainingSeconds(loaded.timeLimitMinutes * 60);
          } else {
            setTest(null);
            setTestNotFound(true);
          }
        }
      } else {
        try {
          const all = await assessmentApi.getTests();
          if (isMounted) {
            setAvailableTests(all);
          }
        } catch (err) {
          console.warn('Error loading tests:', err);
        }
        if (isMounted) {
          setTest(null);
        }
      }
      if (isMounted) {
        setLoadingTest(false);
      }
    }
    load();
    return () => {
      isMounted = false;
    };
  }, [initialTestIdOrCode]);

  // Notify parent of exam status
  useEffect(() => {
    if (onExamStatusChange) {
      onExamStatusChange(examStarted && !examSubmitted);
    }
  }, [examStarted, examSubmitted, onExamStatusChange]);

  // Check for saved progress
  useEffect(() => {
    if (test && !examStarted && !examSubmitted) {
      const saved = localStorage.getItem(`cadet_exam_progress_${test.id}`);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Date.now() - parsed.timestamp < 2 * 60 * 60 * 1000) {
            setHasSavedProgress(true);
            setResponses(parsed.responses || {});
            setFlaggedQuestions(parsed.flaggedQuestions || {});
            setTimeRemainingSeconds(parsed.timeRemainingSeconds || (test.timeLimitMinutes * 60));
            setCurrentQuestionIndex(parsed.currentQuestionIndex || 0);
            setViolationCount(parsed.violationCount || 0);
            setViolationLog(parsed.violationLog || []);
            setCadetName(parsed.cadetName || '');
            setCadetId(parsed.cadetId || '');
            setSection(parsed.section || '');
            setQuestionOrder(Array.isArray(parsed.questionOrder) ? parsed.questionOrder : []);
            setChoiceOrders(parsed.choiceOrders && typeof parsed.choiceOrders === 'object' ? parsed.choiceOrders : {});
            setHonorPledgeAccepted(true);
          } else {
            localStorage.removeItem(`cadet_exam_progress_${test.id}`);
          }
        } catch (e) {
          console.warn('Failed to parse saved exam progress');
        }
      } else {
        setHasSavedProgress(false);
        setResponses({});
        setFlaggedQuestions({});
        setCurrentQuestionIndex(0);
        setQuestionOrder([]);
        setChoiceOrders({});
        setTimeRemainingSeconds(test.timeLimitMinutes * 60);
      }
    }
  }, [test, examStarted, examSubmitted]);

  // Persist exam progress helper using refs so intervals never reset every second
  const saveProgressSnapshot = () => {
    const activeTest = testRef.current;
    if (!activeTest || examSubmittedRef.current) return;
    try {
      const stateToSave = {
        responses: responsesRef.current,
        flaggedQuestions: flaggedQuestionsRef.current,
        timeRemainingSeconds: timeRemainingRef.current,
        currentQuestionIndex: currentQuestionIndexRef.current,
        violationCount: violationCountRef.current,
        violationLog: violationLogRef.current,
        cadetName: cadetNameRef.current,
        cadetId: cadetIdRef.current,
        section: sectionRef.current,
        questionOrder: questionOrderRef.current,
        choiceOrders: choiceOrdersRef.current,
        testId: activeTest.id,
        timestamp: Date.now()
      };
      localStorage.setItem(`cadet_exam_progress_${activeTest.id}`, JSON.stringify(stateToSave));
    } catch {
      // Ignore storage quota errors
    }
  };

  // Auto-save progress every 10 seconds (stable interval, not reset on timer ticks)
  useEffect(() => {
    if (!examStarted || examSubmitted || !test?.id) return;
    const interval = setInterval(saveProgressSnapshot, 10000);
    return () => clearInterval(interval);
  }, [examStarted, examSubmitted, test?.id]);

  // Save immediately (debounced) whenever cadet records an answer or navigates questions
  useEffect(() => {
    if (!examStarted || examSubmitted || !test?.id) return;
    const t = setTimeout(saveProgressSnapshot, 400);
    return () => clearTimeout(t);
  }, [examStarted, examSubmitted, test?.id, responses, flaggedQuestions, currentQuestionIndex]);

  // Lock body overscroll during active exam so tablet swipes don't trigger pull-to-refresh or swipe-back
  useEffect(() => {
    if (!examStarted || examSubmitted || typeof document === 'undefined') return;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overscrollBehavior = 'none';
    document.body.style.overscrollBehavior = 'none';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [examStarted, examSubmitted]);

  // Scroll question container back to top smoothly when moving between items
  useEffect(() => {
    if (!examStarted || examSubmitted) return;
    examContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [currentQuestionIndex, examStarted, examSubmitted]);

  // Clear cadet inputs
  const handleClearCadetInputs = () => {
    setCadetName('');
    setCadetId('');
    setSection('');
    setHonorPledgeAccepted(false);
    setIsSampleData({ name: false, id: false, section: false });
  };

  // Helper to test if device is a touch/tablet device (including iPadOS & Android tablets in Desktop Site mode)
  const isTouchDevice = typeof window !== 'undefined' && (
    /iPad|iPhone|iPod|Android|Tablet|Silk/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    ('ontouchstart' in window && navigator.maxTouchPoints > 0)
  );

  const isIOSDevice = typeof window !== 'undefined' && (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );

  const getFullscreenElement = (): Element | null => {
    if (typeof document === 'undefined') return null;
    const doc = document as any;
    return (
      document.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.webkitCurrentFullScreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement ||
      null
    );
  };

  const isDocumentFullscreenSupported = (): boolean => {
    if (typeof document === 'undefined') return false;
    const doc = document as any;
    const el = document.documentElement as any;
    const body = document.body as any;

    // Respect explicit browser refusal (e.g., iOS Chrome/Edge/Firefox WKWebView or restricted iframe)
    if (
      doc.fullscreenEnabled === false &&
      doc.webkitFullscreenEnabled !== true &&
      doc.mozFullScreenEnabled !== true &&
      doc.msFullscreenEnabled !== true
    ) {
      return false;
    }

    const hasMethod = Boolean(
      el?.requestFullscreen ||
      el?.webkitRequestFullscreen ||
      el?.webkitRequestFullScreen ||
      el?.mozRequestFullScreen ||
      el?.msRequestFullscreen ||
      body?.requestFullscreen ||
      body?.webkitRequestFullscreen ||
      body?.webkitRequestFullScreen
    );
    if (!hasMethod) return false;

    if (typeof doc.fullscreenEnabled === 'boolean') return doc.fullscreenEnabled;
    if (typeof doc.webkitFullscreenEnabled === 'boolean') return doc.webkitFullscreenEnabled;
    if (typeof doc.mozFullScreenEnabled === 'boolean') return doc.mozFullScreenEnabled;
    if (typeof doc.msFullscreenEnabled === 'boolean') return doc.msFullscreenEnabled;
    return true;
  };

  // Focus handler: Selecting text & immediately clearing sample input if filled
  const handleFieldFocus = (field: 'name' | 'id' | 'section', e: React.FocusEvent<HTMLInputElement>) => {
    if (!isTouchDevice) {
      e.target.select();
    }
    if (isSampleData[field]) {
      if (field === 'name') setCadetName('');
      if (field === 'id') setCadetId('');
      if (field === 'section') setSection('');
      setIsSampleData(prev => ({ ...prev, [field]: false }));
    }
  };

  // Click handler: clear sample data immediately if clicked
  const handleFieldClick = (field: 'name' | 'id' | 'section') => {
    if (isSampleData[field]) {
      if (field === 'name') setCadetName('');
      if (field === 'id') setCadetId('');
      if (field === 'section') setSection('');
      setIsSampleData(prev => ({ ...prev, [field]: false }));
    }
  };

  // Change handler: replace cleanly
  const handleFieldChange = (field: 'name' | 'id' | 'section', value: string) => {
    if (isSampleData[field]) {
      setIsSampleData(prev => ({ ...prev, [field]: false }));
    }
    if (field === 'name') setCadetName(value);
    if (field === 'id') setCadetId(value);
    if (field === 'section') setSection(value);
  };

  // Handle manual test code submit
  const handleLoadTestByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedInput = normalizeAccessCodeInput(testAccessInput);
    if (!cleanedInput) return;

    setLoadingTest(true);
    setTestNotFound(false);

    let loaded = await assessmentApi.getTestById(cleanedInput);

    // Fallback: check already loaded tests or refresh full test list
    if (!loaded && availableTests.length > 0) {
      loaded = availableTests.find((t) => matchesTestIdentifier(t, cleanedInput)) || null;
    }
    if (!loaded) {
      try {
        const refreshed = await assessmentApi.getTests();
        setAvailableTests(refreshed);
        loaded = refreshed.find((t) => matchesTestIdentifier(t, cleanedInput)) || null;
      } catch (err) {
        console.warn('Error refreshing tests during manual code entry:', err);
      }
    }

    if (loaded) {
      setTest(loaded);
      setTestAccessInput(loaded.accessCode);
      setTimeRemainingSeconds(loaded.timeLimitMinutes * 60);
      setExamStarted(false);
      setExamSubmitted(false);
      if (typeof window !== 'undefined') {
        window.history.replaceState({}, '', buildAssessmentPath(loaded));
      }
    } else {
      setTestNotFound(true);
    }
    setLoadingTest(false);
  };

  // Lockdown: Anti-Copy / Anti-Paste / Context Menu / Tab & Focus Loss listeners
  // Calibrated for both Desktop and Touch/Tablet devices to eliminate false positives from taps, swipes, and virtual keyboards
  useEffect(() => {
    if (!examStarted || examSubmitted) return;

    let blurCheckTimer: ReturnType<typeof setTimeout> | null = null;
    let hiddenCheckTimer: ReturnType<typeof setTimeout> | null = null;

    const isEditableElement = (el: Element | null): boolean => {
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || (el as HTMLElement).isContentEditable === true;
    };

    const isTouchInteractionActive = (): boolean =>
      isTouchDevice || hasTouchActivityRef.current || Date.now() - lastTouchActivityAtRef.current < 10000;

    const isInStartupOrFullscreenGrace = (): boolean => {
      const now = Date.now();
      return (
        now - examStartedAtMsRef.current < 3000 ||
        now - fullscreenTransitionAtMsRef.current < 2500
      );
    };

    const clearPendingBlurTimer = () => {
      if (blurCheckTimer) {
        clearTimeout(blurCheckTimer);
        blurCheckTimer = null;
      }
    };

    const markTouchActivity = () => {
      hasTouchActivityRef.current = true;
      lastTouchActivityAtRef.current = Date.now();
      clearPendingBlurTimer();
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        markTouchActivity();
      } else {
        clearPendingBlurTimer();
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      clearPendingBlurTimer();
      if (isEditableElement(e.target as Element | null)) {
        lastInputFocusAtMsRef.current = Date.now();
      }
    };

    const handleVisualViewportResize = () => {
      // Virtual keyboard opening/closing on iPad & Android tablets triggers visualViewport resize + transient blur
      lastViewportResizeAtMsRef.current = Date.now();
      clearPendingBlurTimer();
    };

    const handleWindowFocus = () => {
      clearPendingBlurTimer();
      if (hiddenCheckTimer) {
        clearTimeout(hiddenCheckTimer);
        hiddenCheckTimer = null;
      }
    };

    const recordTabOrFocusSwitch = (description: string, warningText: string) => {
      if (examSubmittedRef.current || isSubmittingRef.current) return;
      const now = Date.now();
      // Deduplicate rapid blur + visibilitychange/pagehide/fullscreen pairs for the same switch
      if (now - lastTabSwitchAtRef.current < 2000 || now - lastStrikeAtMsRef.current < 1500) {
        return;
      }
      lastTabSwitchAtRef.current = now;
      logViolationRef.current('tab_switch', description);
      handleStrikeViolationRef.current(warningText);
    };

    const preventCopyPaste = (e: ClipboardEvent) => {
      e.preventDefault();
      if (examSubmittedRef.current || isSubmittingRef.current) return;
      const now = Date.now();
      if (now - lastStrikeAtMsRef.current < 1500) return;
      logViolationRef.current('copy_paste_attempt', 'Attempted copy/cut/paste action intercepted.');
      handleStrikeViolationRef.current('Clipboard operations (Copy/Paste) are strictly prohibited during the assessment.');
    };

    const preventContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      // Allow native cursor positioning in input and textarea fields
      if (isEditableElement(target)) {
        return;
      }
      e.preventDefault();

      // On tablets/touchscreens, normal long-presses, slow taps, or swipe pauses fire `contextmenu`.
      // Silently block the menu without issuing a false violation strike.
      const pointerType = (e as unknown as PointerEvent).pointerType;
      if (
        pointerType === 'touch' ||
        pointerType === 'pen' ||
        isTouchDevice ||
        Date.now() - lastTouchActivityAtRef.current < 3000
      ) {
        return;
      }

      if (examSubmittedRef.current || isSubmittingRef.current) return;
      const now = Date.now();
      if (now - lastStrikeAtMsRef.current < 1500) return;
      logViolationRef.current('context_menu', 'Right-click context menu invoked.');
      handleStrikeViolationRef.current('Right-click context menu is disabled by lockdown protocol.');
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return; // Never spam multiple strikes when a key is held down
      if (examSubmittedRef.current || isSubmittingRef.current) return;

      const lowerKey = e.key.toLowerCase();
      const targetEditable = isEditableElement(e.target as Element | null);

      // Allow Ctrl/Cmd+A inside essay/identification inputs so cadets can edit their own answers
      const blockedCtrlKeys = targetEditable ? ['c', 'v', 'x', 'u', 'p'] : ['c', 'v', 'x', 'u', 'a', 'p'];
      if ((e.ctrlKey || e.metaKey) && blockedCtrlKeys.includes(lowerKey)) {
        e.preventDefault();
        if (Date.now() - lastStrikeAtMsRef.current < 1500) return;
        logViolationRef.current('devtools_or_key', `Restricted key combination pressed (${e.ctrlKey ? 'Ctrl' : 'Cmd'}+${e.key.toUpperCase()}).`);
        handleStrikeViolationRef.current(`Restricted keyboard shortcut (${e.ctrlKey ? 'Ctrl' : 'Cmd'}+${e.key.toUpperCase()}) is locked.`);
        return;
      }
      // Intercept DevTools shortcuts (Ctrl/Cmd+Shift+I/J/C)
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(lowerKey)) {
        e.preventDefault();
        if (Date.now() - lastStrikeAtMsRef.current < 1500) return;
        logViolationRef.current('devtools_or_key', `Developer tools shortcut pressed (${e.ctrlKey ? 'Ctrl' : 'Cmd'}+Shift+${e.key.toUpperCase()}).`);
        handleStrikeViolationRef.current('Developer tools shortcuts are strictly prohibited during the assessment.');
        return;
      }
      if (e.key === 'F12') {
        e.preventDefault();
        if (Date.now() - lastStrikeAtMsRef.current < 1500) return;
        logViolationRef.current('devtools_or_key', 'F12 Developer Tools key attempted.');
        handleStrikeViolationRef.current('Developer tools inspection key (F12) is forbidden.');
      }
    };

    // Tab switch & visibility change detection (primary signal on tablets & desktop)
    const handleVisibilityChange = () => {
      const isHidden = document.hidden || document.visibilityState === 'hidden';
      if (!isHidden) {
        if (hiddenCheckTimer) {
          clearTimeout(hiddenCheckTimer);
          hiddenCheckTimer = null;
        }
        return;
      }

      clearPendingBlurTimer();
      if (examSubmittedRef.current || isSubmittingRef.current) return;
      if (Date.now() - examStartedAtMsRef.current < 2000) return;

      // Brief 250ms confirmation prevents sub-frame OS/fullscreen transition flickers while still catching every real tab/app switch
      if (hiddenCheckTimer) clearTimeout(hiddenCheckTimer);
      hiddenCheckTimer = setTimeout(() => {
        hiddenCheckTimer = null;
        if (examSubmittedRef.current || isSubmittingRef.current) return;
        if (document.hidden || document.visibilityState === 'hidden') {
          recordTabOrFocusSwitch(
            'Cadet switched away from assessment tab or minimized window.',
            'Tab or window switch detected. Assessment focus lost.'
          );
        }
      }, 250);
    };

    // Mobile/WebView app switch or backgrounding detection
    const handlePageHide = () => {
      saveProgressSnapshot();
      if (examSubmittedRef.current || isSubmittingRef.current) return;
      if (Date.now() - examStartedAtMsRef.current < 2500) return;
      recordTabOrFocusSwitch(
        'Cadet navigated away from the assessment page or backgrounded the browser.',
        'Assessment page backgrounded. Remain inside the examination window.'
      );
    };

    // Window focus loss: calibrated so tablet taps, swipes, edge-bar peeks, and virtual keyboards NEVER trigger false strikes
    const handleWindowBlur = () => {
      if (examSubmittedRef.current || isSubmittingRef.current) return;
      if (isInStartupOrFullscreenGrace()) return;

      const touchSession = isTouchInteractionActive();
      const now = Date.now();

      // On touch/tablet devices, normal clicking/swiping, virtual keyboard open/close, and OS status bar peeks
      // fire transient window blur events even while the assessment remains visible on screen.
      if (touchSession) {
        if (
          isEditableElement(document.activeElement) ||
          now - lastInputFocusAtMsRef.current < 2500 ||
          now - lastViewportResizeAtMsRef.current < 2500 ||
          now - lastTouchActivityAtRef.current < 2000
        ) {
          return;
        }
      }

      clearPendingBlurTimer();
      // Desktop: 450ms to filter browser fullscreen banners; Touch/Tablet: 3000ms sustained check to catch split-screen only
      const verifyDelayMs = touchSession ? 3000 : 450;
      const blurStartedAt = Date.now();

      blurCheckTimer = setTimeout(() => {
        blurCheckTimer = null;
        if (examSubmittedRef.current || isSubmittingRef.current) return;
        if (isInStartupOrFullscreenGrace()) return;
        if (document.hasFocus()) return;

        if (touchSession) {
          // If the page is still visible and the cadet interacted inside the exam, opened a keyboard, or is typing, do not penalize
          const stillVisible = !document.hidden && document.visibilityState !== 'hidden';
          if (
            stillVisible &&
            (lastTouchActivityAtRef.current > blurStartedAt ||
              lastInputFocusAtMsRef.current > blurStartedAt ||
              lastViewportResizeAtMsRef.current > blurStartedAt ||
              isEditableElement(document.activeElement))
          ) {
            return;
          }
        }

        recordTabOrFocusSwitch(
          document.hidden || document.visibilityState === 'hidden'
            ? 'Cadet switched away from assessment tab or minimized window.'
            : 'Assessment window lost active operating system focus.',
          'Window focus lost. Assessment must remain the frontmost active window.'
        );
      }, verifyDelayMs);
    };

    const handleFullscreenChange = () => {
      const isNowFullscreen = Boolean(getFullscreenElement());
      setIsNativeFullscreen(isNowFullscreen);

      if (isNowFullscreen) {
        hasEnteredNativeFullscreenRef.current = true;
        fullscreenTransitionAtMsRef.current = Date.now();
        clearPendingBlurTimer();
        setIsFullscreen(true);
        setShowFullscreenOverlay(false);
        setFullscreenFallbackNotice(null);
        return;
      }

      // Only handle fullscreen exit if this device actually entered native fullscreen and exam is still active
      if (!hasEnteredNativeFullscreenRef.current || examSubmittedRef.current || isSubmittingRef.current) {
        return;
      }

      const now = Date.now();
      fullscreenTransitionAtMsRef.current = now;
      clearPendingBlurTimer();

      // Ignore immediate transition jitter right after launching fullscreen
      if (now - examStartedAtMsRef.current < 2500) {
        return;
      }

      const touchSession = isTouchInteractionActive();

      if (touchSession) {
        const keyboardTriggered =
          isEditableElement(document.activeElement) ||
          now - lastInputFocusAtMsRef.current < 2500 ||
          now - lastViewportResizeAtMsRef.current < 2500;

        if (keyboardTriggered) {
          // iPadOS / Android browsers frequently exit native fullscreen automatically when the virtual keyboard opens.
          // Seamlessly stay in full-viewport immersive mode with zero penalty so the cadet can type uninterrupted.
          hasEnteredNativeFullscreenRef.current = false;
          setIsFullscreen(true);
          setShowFullscreenOverlay(false);
          return;
        }

        // On tablets, swiping to scroll near the top/bottom/side edges often exits native fullscreen accidentally
        // while the exam stays completely visible. Prompt the cadet to resume without issuing a false strike.
        if (!document.hidden && document.visibilityState !== 'hidden') {
          setIsFullscreen(false);
          setShowFullscreenOverlay(true);
          return;
        }
      }

      // Desktop deliberate fullscreen exit (Esc / F11)
      setIsFullscreen(false);
      setShowFullscreenOverlay(true);
      if (now - lastStrikeAtMsRef.current < 1500) {
        return;
      }
      lastTabSwitchAtRef.current = now;
      logViolationRef.current('fullscreen_exit', 'Cadet exited secure full-screen mode.');
      handleStrikeViolationRef.current('Full-screen mode was terminated. Return to full-screen immediately.');
    };

    document.addEventListener('copy', preventCopyPaste);
    document.addEventListener('cut', preventCopyPaste);
    document.addEventListener('paste', preventCopyPaste);
    document.addEventListener('contextmenu', preventContextMenu);
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('touchstart', markTouchActivity, { passive: true });
    document.addEventListener('touchmove', markTouchActivity, { passive: true });
    document.addEventListener('pointerdown', handlePointerDown, { passive: true });
    document.addEventListener('focusin', handleFocusIn);
    window.visualViewport?.addEventListener('resize', handleVisualViewportResize);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    return () => {
      clearPendingBlurTimer();
      if (hiddenCheckTimer) clearTimeout(hiddenCheckTimer);
      document.removeEventListener('copy', preventCopyPaste);
      document.removeEventListener('cut', preventCopyPaste);
      document.removeEventListener('paste', preventCopyPaste);
      document.removeEventListener('contextmenu', preventContextMenu);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('touchstart', markTouchActivity);
      document.removeEventListener('touchmove', markTouchActivity);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('focusin', handleFocusIn);
      window.visualViewport?.removeEventListener('resize', handleVisualViewportResize);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, [examStarted, examSubmitted]);

  // Log violation helper
  const logViolation = (type: ViolationRecord['type'], description: string) => {
    const record: ViolationRecord = {
      timestamp: new Date().toISOString(),
      type,
      description
    };
    lastViolationRef.current = record;
    violationLogRef.current.push(record);
    setViolationLog(prev => [...prev, record]);
  };
  logViolationRef.current = logViolation;

  const handleStrikeViolation = (message: string) => {
    if (isSubmittingRef.current || examSubmittedRef.current) return;

    lastStrikeAtMsRef.current = Date.now();
    violationCountRef.current += 1;
    const nextCount = violationCountRef.current;
    setViolationCount(nextCount);

    const activeTest = testRef.current;
    const threshold = activeTest?.lockdownStrictness === 'moderate' ? 5 : activeTest?.lockdownStrictness === 'relaxed' ? 99 : 3;

    // Immediately broadcast real-time violation alert to proctoring instructor (Firestore + WS + HTTP)
    if (activeTest && proctorSessionIdRef.current) {
      const latestRecord = lastViolationRef.current;
      const answered = Object.keys(responsesRef.current).filter(k => (responsesRef.current[k] || '').trim().length > 0).length;
      proctorClientRef.current?.sendViolation({
        alertId: `alert-${proctorSessionIdRef.current}-${nextCount}-${Date.now().toString(36)}`,
        sessionId: proctorSessionIdRef.current,
        testId: activeTest.id,
        testTitle: activeTest.title,
        accessCode: activeTest.accessCode,
        instructorId: activeTest.instructorId,
        cadetName: cadetNameRef.current.trim() || 'Cadet',
        cadetId: cadetIdRef.current.trim() || 'N/A',
        section: sectionRef.current.trim() || 'General',
        violationType: latestRecord?.type || 'tab_switch',
        description: latestRecord?.description || message,
        strikeCount: nextCount,
        maxViolations: threshold,
        answeredCount: answered,
        totalQuestions: activeTest.questions.length,
        currentQuestionIndex: currentQuestionIndexRef.current,
        timeRemainingSeconds: timeRemainingRef.current,
        isFullscreen: isFullscreenRef.current,
        timestamp: latestRecord?.timestamp || new Date().toISOString(),
      });
    }

    if (nextCount >= threshold) {
      // Enforce automatic submission immediately
      triggerAutoSubmissionRef.current(
        nextCount,
        `Lockdown violation threshold reached (${nextCount} of ${threshold} strikes logged).`,
        true
      );
    } else {
      setActiveWarningModal(
        `LOCKDOWN VIOLATION (Strike ${nextCount} of ${threshold}): ${message}\nRepeated violations will trigger automatic test termination.`
      );
    }
  };
  handleStrikeViolationRef.current = handleStrikeViolation;

  // Countdown timer effect (pure state tick; expiration handled cleanly outside state updater)
  useEffect(() => {
    if (!examStarted || examSubmitted) return;

    const timer = setInterval(() => {
      setTimeRemainingSeconds(prev => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [examStarted, examSubmitted]);

  // Trigger normal (non-violation) auto-submission when countdown reaches zero
  useEffect(() => {
    if (examStarted && !examSubmitted && timeRemainingSeconds <= 0 && !isSubmittingRef.current) {
      triggerAutoSubmissionRef.current(
        violationCountRef.current,
        'Time limit expired. Submitting your recorded answers automatically.',
        false
      );
    }
  }, [examStarted, examSubmitted, timeRemainingSeconds]);

  // Request Fullscreen synchronously inside the user gesture (critical for iPadOS Safari & Android tablets)
  const triggerNativeFullscreenSync = (): Promise<boolean> => {
    if (typeof document === 'undefined') return Promise.resolve(false);
    if (getFullscreenElement()) return Promise.resolve(true);

    const targets = [document.documentElement, document.body].filter(Boolean) as any[];

    for (const el of targets) {
      // 1. Standard Fullscreen API (with navigationUI: 'hide' for Android tablets)
      if (typeof el.requestFullscreen === 'function') {
        try {
          const result = el.requestFullscreen({ navigationUI: 'hide' });
          if (result && typeof result.then === 'function') {
            return result
              .then(() => Boolean(getFullscreenElement()))
              .catch(() => {
                // Retry without options if browser rejected navigationUI parameter
                try {
                  const fallbackRes = el.requestFullscreen();
                  if (fallbackRes && typeof fallbackRes.then === 'function') {
                    return fallbackRes.then(() => Boolean(getFullscreenElement())).catch(() => false);
                  }
                  return Boolean(getFullscreenElement());
                } catch {
                  return false;
                }
              });
          }
          return Promise.resolve(Boolean(getFullscreenElement()));
        } catch {
          try {
            const plainRes = el.requestFullscreen();
            if (plainRes && typeof plainRes.then === 'function') {
              return plainRes.then(() => Boolean(getFullscreenElement())).catch(() => false);
            }
          } catch {}
        }
      }

      // 2. WebKit Fullscreen API (iPadOS Safari, older Android WebKit)
      const webkitMethod = el.webkitRequestFullscreen || el.webkitRequestFullScreen;
      if (typeof webkitMethod === 'function') {
        try {
          const res = webkitMethod.call(el);
          if (res && typeof res.then === 'function') {
            return res.then(() => Boolean(getFullscreenElement())).catch(() => false);
          }
          // Safari updates webkitFullscreenElement asynchronously without returning a Promise
          return new Promise((resolve) => {
            setTimeout(() => resolve(Boolean(getFullscreenElement())), 180);
          });
        } catch {}
      }

      // 3. Gecko / Edge Legacy prefixes
      const otherMethod = el.mozRequestFullScreen || el.msRequestFullscreen;
      if (typeof otherMethod === 'function') {
        try {
          const res = otherMethod.call(el);
          if (res && typeof res.then === 'function') {
            return res.then(() => Boolean(getFullscreenElement())).catch(() => false);
          }
          return new Promise((resolve) => {
            setTimeout(() => resolve(Boolean(getFullscreenElement())), 180);
          });
        } catch {}
      }
    }

    return Promise.resolve(false);
  };

  const enterFullscreen = async () => {
    fullscreenTransitionAtMsRef.current = Date.now();
    const enteredNative = await triggerNativeFullscreenSync();
    const isNowNative = enteredNative || Boolean(getFullscreenElement());

    if (isNowNative) {
      hasEnteredNativeFullscreenRef.current = true;
      fullscreenTransitionAtMsRef.current = Date.now();
      setIsNativeFullscreen(true);
      setIsFullscreen(true);
      setShowFullscreenOverlay(false);
      setFullscreenFallbackNotice(null);
      return true;
    }

    // Fallback: Engage full-viewport immersive lockdown mode for tablets/browsers
    // that restrict native OS Fullscreen API (e.g., Chrome/Edge on iPadOS, QR in-app WebViews)
    hasEnteredNativeFullscreenRef.current = false;
    setIsNativeFullscreen(false);
    setIsFullscreen(true);
    setShowFullscreenOverlay(false);
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 1);
    }

    if (isIOSDevice) {
      setFullscreenFallbackNotice(
        'Immersive Full-Viewport Lockdown is active. This browser restricts OS fullscreen on iPad/iOS—use Safari or Add to Home Screen for full OS fullscreen.'
      );
    } else if (isTouchDevice) {
      setFullscreenFallbackNotice(
        'Immersive Full-Viewport Lockdown is active. If your tablet opened this inside a QR scanner app, tap "Open in Chrome/Safari" or tap Fullscreen above.'
      );
    } else {
      setFullscreenFallbackNotice(null);
    }
    return false;
  };

  // Start Assessment
  const handleStartExam = async () => {
    if (isAssessmentExpired(test)) {
      setNowMs(Date.now());
      setLaunchValidationError(
        `This assessment expired on ${formatExpirationDateTime(test?.expiresAt)} and is no longer accepting new entries.`
      );
      return;
    }
    if (!cadetName.trim() || !cadetId.trim()) {
      setLaunchValidationError('Please provide your complete Cadet Name and Service ID before entering.');
      return;
    }
    if (!honorPledgeAccepted) {
      setLaunchValidationError('You must solemnly affirm the Cadet Honor Code pledge before starting.');
      return;
    }

    // Invoke native fullscreen FIRST synchronously within the tap/click gesture before any state/async work
    hasEnteredNativeFullscreenRef.current = false;
    examStartedAtMsRef.current = Date.now();
    fullscreenTransitionAtMsRef.current = Date.now();
    const fullscreenPromise = enterFullscreen();

    setLaunchValidationError(null);
    const initialViolationCount = hasSavedProgress ? violationCount : 0;
    const initialViolationLog = hasSavedProgress ? [...violationLog] : [];
    violationCountRef.current = initialViolationCount;
    violationLogRef.current = initialViolationLog;
    lastTabSwitchAtRef.current = 0;
    lastStrikeAtMsRef.current = 0;
    isSubmittingRef.current = false;
    setViolationCount(initialViolationCount);
    setViolationLog(initialViolationLog);

    await fullscreenPromise;
    examStartedAtMsRef.current = Date.now();
    const startedIso = new Date().toISOString();
    startTimeRef.current = startedIso;
    setInstructorWarningBanner(null);

    if (test) {
      if (test.shuffleQuestions && questionOrder.length !== test.questions.length) {
        setQuestionOrder(shuffleQuestionsByType(test.questions));
      }
      if (test.shuffleChoices && Object.keys(choiceOrders).length === 0) {
        const nextChoiceOrders: Record<string, number[]> = {};
        test.questions.forEach((q) => {
          if (q.format === 'mcq' && q.options && q.options.length > 1) {
            nextChoiceOrders[q.id] = shuffleArray(q.options.map((_, idx) => idx));
          }
        });
        setChoiceOrders(nextChoiceOrders);
      }

      const safeTestSlug = (test.id || 'exam').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
      const sessionId = `sess-${safeTestSlug}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      proctorSessionIdRef.current = sessionId;
      proctorClientRef.current?.disconnect();
      const client = new CadetProctorClient({
        onProctorWarning: (data) => {
          setInstructorWarningBanner(data);
        },
        onProctorTerminate: (data) => {
          triggerAutoSubmissionRef.current(violationCountRef.current, data.reason);
        },
      });
      proctorClientRef.current = client;
      const threshold = test.lockdownStrictness === 'moderate' ? 5 : test.lockdownStrictness === 'relaxed' ? 99 : 3;
      const answered = Object.keys(responsesRef.current).filter(k => (responsesRef.current[k] || '').trim().length > 0).length;
      client.connect({
        sessionId,
        testId: test.id,
        testTitle: test.title,
        accessCode: test.accessCode,
        instructorId: test.instructorId,
        cadetName: cadetName.trim(),
        cadetId: cadetId.trim(),
        section: section.trim() || 'General',
        startedAt: startedIso,
        answeredCount: answered,
        totalQuestions: test.questions.length,
        currentQuestionIndex: currentQuestionIndexRef.current,
        timeRemainingSeconds: timeRemainingRef.current || test.timeLimitMinutes * 60,
        violationCount: initialViolationCount,
        maxViolations: threshold,
        violationLog: initialViolationLog,
        isFullscreen: true,
      });
    }

    setExamStarted(true);
  };

  // Answer recording
  const handleRecordAnswer = (questionId: string, value: string) => {
    setResponses(prev => ({
      ...prev,
      [questionId]: value
    }));
  };

  // Toggle flag
  const toggleFlag = (questionId: string) => {
    setFlaggedQuestions(prev => ({
      ...prev,
      [questionId]: !prev[questionId]
    }));
  };

  // Final Assessment Submission (reads latest refs so timer/proctor auto-submit never drops answers)
  const handleSubmitAssessment = async (forcedStatus?: 'completed' | 'auto_submitted_violation', explicitStrikes?: number) => {
    const activeTest = testRef.current;
    if (!activeTest || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);

    const latestResponses = { ...responsesRef.current };
    const latestCadetName = cadetNameRef.current;
    const latestCadetId = cadetIdRef.current;
    const latestSection = sectionRef.current;
    const currentStrikes = explicitStrikes !== undefined ? explicitStrikes : violationCountRef.current;
    const threshold = activeTest.lockdownStrictness === 'moderate' ? 5 : activeTest.lockdownStrictness === 'relaxed' ? 99 : 3;
    const finalStatus = forcedStatus || (currentStrikes >= threshold ? 'auto_submitted_violation' : 'completed');

    const subPayload: Partial<CadetSubmission> = {
      testId: activeTest.id,
      instructorId: activeTest.instructorId,
      cadetName: latestCadetName,
      cadetId: latestCadetId,
      section: latestSection,
      startedAt: startTimeRef.current || new Date().toISOString(),
      status: finalStatus,
      violationCount: currentStrikes,
      violationLog: [...violationLogRef.current],
      responses: latestResponses
    };

    try {
      const res = await assessmentApi.submitCadetAssessment(subPayload);
      if (res && res.success && res.submission) {
        setSubmissionResult(res.submission);
      } else {
        // Fallback local submission object so cadet is never locked or stuck
        const fallbackSub: CadetSubmission = {
          id: `sub-${Date.now().toString(36)}`,
          testId: activeTest.id,
          instructorId: activeTest.instructorId,
          cadetName: latestCadetName,
          cadetId: latestCadetId,
          section: latestSection,
          startedAt: startTimeRef.current || new Date().toISOString(),
          submittedAt: new Date().toISOString(),
          status: finalStatus,
          violationCount: currentStrikes,
          violationLog: [...violationLogRef.current],
          responses: latestResponses,
          mcqScore: 0,
          identificationScore: 0,
          identificationScores: {},
          identificationFeedback: {},
          essayScores: {},
          essayFeedback: {},
          isGradingComplete: false,
          totalScore: 0,
          maxScore: activeTest.totalPoints,
          percentage: 0,
          passed: false
        };
        setSubmissionResult(fallbackSub);
      }
      setExamSubmitted(true);
      setShowSubmitConfirmModal(false);
      setActiveWarningModal(null);
      setShowFullscreenOverlay(false);

      localStorage.removeItem(`cadet_exam_progress_${activeTest.id}`);
      setHasSavedProgress(false);

      if (proctorSessionIdRef.current) {
        const answered = Object.keys(latestResponses).filter(k => (latestResponses[k] || '').trim().length > 0).length;
        const activeClient = proctorClientRef.current;
        activeClient?.sendSubmit({
          sessionId: proctorSessionIdRef.current,
          answeredCount: answered,
          violationCount: currentStrikes,
          forced: finalStatus === 'auto_submitted_violation',
        });
        proctorClientRef.current = null;
        // Brief grace delay so queued WS/Firestore frames flush before closing socket
        setTimeout(() => {
          activeClient?.disconnect();
        }, 400);
      }

      // Exit fullscreen peacefully (supporting vendor prefixes on tablets)
      const docAny = document as any;
      if (getFullscreenElement()) {
        if (document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        } else if (docAny.webkitExitFullscreen) {
          try { docAny.webkitExitFullscreen(); } catch {}
        } else if (docAny.mozCancelFullScreen) {
          try { docAny.mozCancelFullScreen(); } catch {}
        } else if (docAny.msExitFullscreen) {
          try { docAny.msExitFullscreen(); } catch {}
        }
      }
      hasEnteredNativeFullscreenRef.current = false;
      setIsNativeFullscreen(false);
      setFullscreenFallbackNotice(null);
    } catch (err) {
      console.error('Submission processing error:', err);
      const fallbackSub: CadetSubmission = {
        id: `sub-${Date.now().toString(36)}`,
        testId: activeTest.id,
        instructorId: activeTest.instructorId,
        cadetName: latestCadetName,
        cadetId: latestCadetId,
        section: latestSection,
        startedAt: startTimeRef.current || new Date().toISOString(),
        submittedAt: new Date().toISOString(),
        status: finalStatus,
        violationCount: currentStrikes,
        violationLog: [...violationLogRef.current],
        responses: latestResponses,
        mcqScore: 0,
        identificationScore: 0,
        identificationScores: {},
        identificationFeedback: {},
        essayScores: {},
        essayFeedback: {},
        isGradingComplete: false,
        totalScore: 0,
        maxScore: activeTest.totalPoints,
        percentage: 0,
        passed: false
      };
      setSubmissionResult(fallbackSub);
      // Even on error, set submitted state to prevent looping
      setExamSubmitted(true);
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
      setAutoSubmittingReason(null);
    }
  };

  const triggerAutoSubmission = (strikes: number, reason?: string, isViolationTermination: boolean = true) => {
    if (isSubmittingRef.current || examSubmittedRef.current) return;
    const desc =
      reason ||
      (isViolationTermination
        ? `Lockdown violation threshold reached (${strikes} strikes logged).`
        : 'Time limit expired. Submitting assessment.');
    setAutoSubmittingReason(desc);
    setActiveWarningModal(null);
    setShowFullscreenOverlay(false);
    setShowSubmitConfirmModal(false);
    handleSubmitAssessment(isViolationTermination ? 'auto_submitted_violation' : 'completed', strikes);
  };
  triggerAutoSubmissionRef.current = triggerAutoSubmission;

  // Format seconds to mm:ss
  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remainder = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${remainder.toString().padStart(2, '0')}`;
  };

  if (loadingTest) {
    return (
      <div className="min-h-[70vh] bg-ocean-50 flex flex-col items-center justify-center text-slate-600">
        <div className="w-8 h-8 border-2 border-ocean-600 border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-xs text-slate-500">Validating assessment credentials and loading test...</p>
      </div>
    );
  }

  // If no test is loaded, render access code prompt
  if (!test) {
    return (
      <div className="min-h-[calc(100vh-140px)] bg-ocean-50 py-12 px-4 flex items-center justify-center">
        <div className="w-full max-w-xl bg-white rounded-2xl border border-ocean-200/80 shadow-xs p-7 sm:p-10">
          <div className="text-center mb-8">
            <div className="w-11 h-11 bg-ocean-50 text-ocean-700 border border-ocean-200 rounded-xl flex items-center justify-center mx-auto mb-3.5">
              <Lock className="w-5 h-5" />
            </div>
            <h2 className="text-2xl font-semibold text-ocean-950 tracking-tight">
              Cadet Examination Terminal
            </h2>
            <p className="text-sm text-slate-500 mt-1.5">
              Enter the assessment access code provided by your instructor.
            </p>
          </div>

          <div className="flex flex-col md:flex-row items-center justify-center gap-8 mb-8">
            {terminalQrCode && (
              <div className="flex flex-col items-center shrink-0">
                <div className="p-2.5 bg-white border border-ocean-200/80 rounded-xl">
                  <img src={terminalQrCode} alt="Terminal QR Code" className="w-28 h-28" />
                </div>
                <p className="text-xs text-slate-500 mt-2 text-center max-w-[140px]">
                  Scan to open on mobile or tablet
                </p>
                <button
                  type="button"
                  onClick={handleCopyTerminalLink}
                  className="mt-2.5 h-8 px-3 bg-ocean-50 hover:bg-ocean-100 border border-ocean-200 text-ocean-800 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Copy direct terminal link"
                >
                  {copiedTerminalLink ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-ocean-600" />
                  )}
                  <span className={copiedTerminalLink ? 'text-emerald-700' : ''}>
                    {copiedTerminalLink ? 'Link copied' : 'Copy link'}
                  </span>
                </button>
              </div>
            )}

            <form onSubmit={handleLoadTestByCode} className="space-y-4 w-full max-w-xs">
              <div>
                <label
                  htmlFor="assessment-access-code-input"
                  className="block text-xs font-medium text-ocean-900 mb-1.5 text-center md:text-left"
                >
                  Assessment access code
                </label>
                <input
                  type="text"
                  id="assessment-access-code-input"
                  value={testAccessInput}
                  onChange={(e) => setTestAccessInput(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder="e.g. CADET-4421"
                  className="w-full h-12 text-center font-mono font-semibold tracking-widest text-base uppercase bg-ocean-50/60 border border-ocean-200 rounded-xl px-4 text-ocean-950 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 transition-all"
                />
                {testNotFound && (
                  <p className="text-xs text-rose-600 mt-2 flex items-center justify-center md:justify-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>No active test found with code &ldquo;{testAccessInput}&rdquo;.</span>
                  </p>
                )}
              </div>

              <button
                type="submit"
                className="w-full h-11 bg-ocean-700 hover:bg-ocean-800 text-white font-medium rounded-xl text-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Access examination</span>
              </button>
            </form>
          </div>

          <div className="pt-5 border-t border-ocean-100 text-center space-y-1">
            <p className="text-xs text-slate-500">
              Authorized examination access only. Session activity is proctored.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 1. Cadet Pre-Assessment Verification Screen
  if (!examStarted && !examSubmitted) {
    return (
      <div className="min-h-[calc(100vh-140px)] bg-ocean-50 py-8 sm:py-10 px-4">
        <div className="max-w-3xl mx-auto space-y-4">
          {/* Minimalist Context Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs">
            <div className="flex items-center gap-2 text-slate-500">
              <span className="font-medium text-ocean-950">Cadet Terminal</span>
              <span aria-hidden="true">/</span>
              <span>Proctored session</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-slate-500">
                Code: <span className="font-mono font-semibold text-ocean-700">{test.accessCode}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setTest(null);
                  setTestAccessInput('');
                  setTestNotFound(false);
                  if (typeof window !== 'undefined') {
                    window.history.replaceState({}, '', '/?page=assessment&locked=true');
                  }
                }}
                className="text-xs font-medium text-slate-500 hover:text-ocean-700 transition-colors inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Change code</span>
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-ocean-200/80 shadow-xs overflow-hidden">
            {/* Ocean Maritime Header Banner */}
            <div className="bg-ocean-900 px-6 sm:px-8 py-6 text-white">
              <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-ocean-300">
                <span className="font-medium">Secure examination terminal</span>
                <span className="font-mono">
                  Code <span className="text-white font-semibold">{test.accessCode}</span>
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-2">
                {test.title}
              </h1>
              <p className="text-xs text-ocean-200/80 mt-1.5">
                {test.subjectCode} <span aria-hidden="true">·</span> {test.instructorName}
              </p>
            </div>

            {/* Unified Test Metrics Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-ocean-100 border-b border-ocean-100 bg-ocean-50/50 text-center">
              <div className="py-3.5 px-3">
                <span className="text-xs text-slate-500 block">Duration</span>
                <span className="font-semibold text-ocean-950 text-sm font-mono tabular-nums mt-0.5 block">
                  {test.timeLimitMinutes} mins
                </span>
              </div>
              <div className="py-3.5 px-3">
                <span className="text-xs text-slate-500 block">Questions</span>
                <span className="font-semibold text-ocean-950 text-sm font-mono tabular-nums mt-0.5 block">
                  {test.questions.length} items
                </span>
              </div>
              <div className="py-3.5 px-3">
                <span className="text-xs text-slate-500 block">Total points</span>
                <span className="font-semibold text-ocean-950 text-sm font-mono tabular-nums mt-0.5 block">
                  {test.totalPoints} pts
                </span>
              </div>
              <div className="py-3.5 px-3">
                <span className="text-xs text-slate-500 block">Pass threshold</span>
                <span className="font-semibold text-emerald-700 text-sm font-mono tabular-nums mt-0.5 block">
                  {test.passingPercentage}%
                </span>
              </div>
            </div>

            {/* Expiration Status Banner */}
            {test.expiresAt && (
              <div
                className={`px-6 sm:px-8 py-3 border-b text-xs flex items-center justify-between gap-2 flex-wrap ${
                  isTestExpired
                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                    : 'bg-ocean-50/70 border-ocean-100 text-ocean-900'
                }`}
              >
                <div className="flex items-center gap-2 font-medium">
                  {isTestExpired ? (
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  ) : (
                    <Clock className="w-4 h-4 text-ocean-600 shrink-0" />
                  )}
                  <span className="tabular-nums">
                    {isTestExpired
                      ? `Assessment expired — closed on ${formatExpirationDateTime(test.expiresAt)}`
                      : `Closes on ${formatExpirationDateTime(test.expiresAt)}`}
                  </span>
                </div>
                {isTestExpired && (
                  <span className="text-xs font-semibold text-rose-700">Entry closed</span>
                )}
              </div>
            )}

            {/* Body: Cadet Verification & Honor Code */}
            <div className="p-6 sm:p-8 space-y-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-ocean-950 flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-ocean-600" />
                    <span>Cadet identification</span>
                  </h2>

                  {(cadetName || cadetId || section) && (
                    <button
                      type="button"
                      onClick={handleClearCadetInputs}
                      className="text-xs text-slate-500 hover:text-rose-600 px-2 py-1 rounded-lg hover:bg-rose-50 transition-colors inline-flex items-center gap-1 cursor-pointer"
                      title="Clear all fields"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="cadet-name-input" className="block text-xs font-medium text-ocean-900">
                        Cadet full name &amp; rank <span className="text-rose-500">*</span>
                      </label>
                      {isSampleData.name && (
                        <span className="text-[11px] text-amber-700">Sample</span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        id="cadet-name-input"
                        value={cadetName}
                        onChange={(e) => handleFieldChange('name', e.target.value)}
                        onFocus={(e) => handleFieldFocus('name', e)}
                        onClick={() => handleFieldClick('name')}
                        className={`w-full h-11 text-sm border rounded-xl px-3.5 pr-9 focus:bg-white focus:outline-none focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 transition-all ${
                          isSampleData.name
                            ? 'bg-amber-50/50 border-amber-300 text-ocean-950'
                            : 'bg-ocean-50/40 border-ocean-200 text-ocean-950'
                        }`}
                        placeholder="e.g. C/MIDN Juan Dela Cruz"
                        required
                      />
                      {cadetName && (
                        <button
                          type="button"
                          onClick={() => {
                            setCadetName('');
                            setIsSampleData(prev => ({ ...prev, name: false }));
                          }}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-ocean-900 p-1 rounded-full hover:bg-ocean-100 transition-colors cursor-pointer"
                          title="Clear name"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="cadet-id-input" className="block text-xs font-medium text-ocean-900">
                        Midshipman number <span className="text-rose-500">*</span>
                      </label>
                      {isSampleData.id && (
                        <span className="text-[11px] text-amber-700">Sample</span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        id="cadet-id-input"
                        value={cadetId}
                        onChange={(e) => handleFieldChange('id', e.target.value)}
                        onFocus={(e) => handleFieldFocus('id', e)}
                        onClick={() => handleFieldClick('id')}
                        className={`w-full h-11 text-sm border rounded-xl px-3.5 pr-9 focus:bg-white focus:outline-none focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 font-mono transition-all ${
                          isSampleData.id
                            ? 'bg-amber-50/50 border-amber-300 text-ocean-950'
                            : 'bg-ocean-50/40 border-ocean-200 text-ocean-950'
                        }`}
                        placeholder="e.g. 2024-0142-M"
                        required
                      />
                      {cadetId && (
                        <button
                          type="button"
                          onClick={() => {
                            setCadetId('');
                            setIsSampleData(prev => ({ ...prev, id: false }));
                          }}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-ocean-900 p-1 rounded-full hover:bg-ocean-100 transition-colors cursor-pointer"
                          title="Clear midshipman number"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="cadet-section-input" className="block text-xs font-medium text-ocean-900">
                      Section
                    </label>
                    {isSampleData.section && (
                      <span className="text-[11px] text-amber-700">Sample</span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      id="cadet-section-input"
                      value={section}
                      onChange={(e) => handleFieldChange('section', e.target.value)}
                      onFocus={(e) => handleFieldFocus('section', e)}
                      onClick={() => handleFieldClick('section')}
                      className={`w-full h-11 text-sm border rounded-xl px-3.5 pr-9 focus:bg-white focus:outline-none focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 transition-all ${
                        isSampleData.section
                          ? 'bg-amber-50/50 border-amber-300 text-ocean-950'
                          : 'bg-ocean-50/40 border-ocean-200 text-ocean-950'
                      }`}
                      placeholder="Enter section"
                    />
                    {section && (
                      <button
                        type="button"
                        onClick={() => {
                          setSection('');
                          setIsSampleData(prev => ({ ...prev, section: false }));
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-ocean-900 p-1 rounded-full hover:bg-ocean-100 transition-colors cursor-pointer"
                        title="Clear section"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Lockdown Rules Notice */}
              <div className="p-4 bg-amber-50/70 border border-amber-200/90 rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-amber-900 font-semibold text-xs">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Assessment security and lockdown protocol</span>
                </div>
                <ul className="text-xs text-amber-950/90 space-y-1 list-disc list-inside leading-relaxed">
                  <li><strong>Full-screen mode:</strong> Entering the assessment locks your screen into dedicated full-screen mode.</li>
                  <li><strong>Prohibited actions:</strong> Copying, pasting, cutting, and right-click menus are blocked.</li>
                  <li>
                    <strong>Focus lost or tab switch:</strong> Leaving the window records an infraction.{' '}
                    <strong>
                      {test.lockdownStrictness === 'strict'
                        ? '3 strikes'
                        : test.lockdownStrictness === 'moderate'
                          ? '5 strikes'
                          : 'All incidents are logged for instructor review'}
                    </strong>
                    {test.lockdownStrictness !== 'relaxed' ? ' will trigger automatic submission.' : '.'}
                  </li>
                </ul>
              </div>

              {/* Honor Code Affirmation */}
              <div className="p-4 bg-ocean-50/60 border border-ocean-200/80 rounded-xl">
                <label className="flex items-start gap-3 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    id="honor-pledge-checkbox"
                    checked={honorPledgeAccepted}
                    onChange={(e) => setHonorPledgeAccepted(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-ocean-700 rounded border-ocean-300 focus:ring-ocean-500 cursor-pointer"
                  />
                  <span className="text-xs text-slate-700 leading-relaxed">
                    <strong className="text-ocean-950">Cadet Honor Code Affirmation:</strong> I solemnly affirm on my cadet honor that I will neither give nor receive unauthorized assistance on this examination. I understand that all proctoring incidents are logged and submitted to the Academic Board.
                  </span>
                </label>
              </div>

              {/* Launch Validation Error */}
              {launchValidationError && (
                <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{launchValidationError}</span>
                </div>
              )}

              {/* Start Button */}
              <button
                type="button"
                id="start-assessment-button"
                onClick={handleStartExam}
                disabled={isTestExpired || !honorPledgeAccepted || !cadetName.trim() || !cadetId.trim()}
                className={`w-full h-12 font-medium text-sm rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  isTestExpired
                    ? 'bg-rose-600 text-white'
                    : 'bg-ocean-700 hover:bg-ocean-800 text-white'
                }`}
              >
                {isTestExpired ? <Lock className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
                <span>
                  {isTestExpired
                    ? 'Assessment expired — entry closed'
                    : hasSavedProgress
                      ? 'Resume secure full-screen examination'
                      : 'Enter secure full-screen examination'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. Submission Results Receipt Screen
  if (examSubmitted && submissionResult) {
    const isAutoSubmittedViolation = submissionResult.status === 'auto_submitted_violation';

    return (
      <div className="min-h-[calc(100vh-140px)] bg-ocean-50 py-10 px-4">
        <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-ocean-200/80 shadow-xs text-center p-7 sm:p-10 space-y-6">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center mx-auto border ${
              isAutoSubmittedViolation
                ? 'bg-rose-50 border-rose-200 text-rose-600'
                : 'bg-emerald-50 border-emerald-200 text-emerald-600'
            }`}
          >
            {isAutoSubmittedViolation ? (
              <ShieldAlert className="w-6 h-6" />
            ) : (
              <CheckCircle2 className="w-6 h-6" />
            )}
          </div>

          <div className="space-y-1.5">
            <p
              className={`text-xs font-mono ${
                isAutoSubmittedViolation ? 'text-rose-600 font-semibold' : 'text-ocean-600'
              }`}
            >
              {isAutoSubmittedViolation
                ? 'Terminated · Auto-submitted (lockdown violation)'
                : `Receipt ${submissionResult.id}`}
            </p>
            <h1 className="text-2xl font-semibold text-ocean-950 tracking-tight">
              {isAutoSubmittedViolation
                ? 'Assessment terminated and auto-submitted'
                : 'Assessment submitted'}
            </h1>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              {isAutoSubmittedViolation
                ? 'Security infraction threshold was reached. Responses were locked and submitted automatically.'
                : 'Your responses have been recorded on the institutional proctoring server.'}
            </p>
          </div>

          {isAutoSubmittedViolation && (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-left space-y-1.5">
              <div className="flex items-center gap-2 text-rose-900 font-semibold text-xs">
                <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Automatic proctoring termination enforced</span>
              </div>
              <p className="text-xs text-rose-800 leading-relaxed">
                Repeated security infractions exceeded the permitted threshold ({submissionResult.violationCount} total strikes). All responses recorded prior to termination have been archived and forwarded to the instructor.
              </p>
            </div>
          )}

          {/* Cadet Details Summary */}
          <div className="p-4 bg-ocean-50/60 rounded-xl border border-ocean-100 text-left grid grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-slate-500 block">Cadet</span>
              <span className="font-semibold text-ocean-950 mt-0.5 block">{submissionResult.cadetName}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Service ID</span>
              <span className="font-mono font-semibold text-ocean-950 mt-0.5 block">{submissionResult.cadetId}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Submission time</span>
              <span className="font-mono tabular-nums font-medium text-ocean-950 mt-0.5 block">
                {new Date(submissionResult.submittedAt).toLocaleTimeString()}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Security status</span>
              <span
                className={`font-semibold mt-0.5 block ${
                  isAutoSubmittedViolation
                    ? 'text-rose-600'
                    : submissionResult.violationCount > 0
                    ? 'text-amber-600'
                    : 'text-emerald-700'
                }`}
              >
                {isAutoSubmittedViolation
                  ? `Terminated (${submissionResult.violationCount} violations)`
                  : submissionResult.violationCount === 0
                  ? 'Clean (0 infractions)'
                  : `${submissionResult.violationCount} violations logged`}
              </span>
            </div>
          </div>

          {/* Infraction Audit Log if any exist */}
          {submissionResult.violationLog && submissionResult.violationLog.length > 0 && (
            <div className="p-4 bg-ocean-50/40 rounded-xl border border-ocean-100 text-left space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-ocean-950">
                <span>Security infraction log ({submissionResult.violationLog.length})</span>
                <span className="text-[11px] font-normal text-slate-500">Proctoring record</span>
              </div>
              <div className="max-h-36 overflow-y-auto divide-y divide-ocean-100 text-xs">
                {submissionResult.violationLog.map((v, i) => (
                  <div key={i} className="py-2 flex items-start justify-between gap-2 text-slate-700">
                    <div>
                      <span className="font-mono font-semibold text-rose-700 mr-2 uppercase text-[11px]">
                        {v.type}
                      </span>
                      <span>{v.description}</span>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      {new Date(v.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Scoring breakdown preview */}
          <div className="p-4 bg-ocean-50/70 rounded-xl border border-ocean-200/80 text-left space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ocean-950">
                Part I automated score (MCQ)
              </span>
              <span className="text-sm font-mono tabular-nums font-semibold text-ocean-800 bg-white px-2.5 py-1 rounded-lg border border-ocean-200">
                {submissionResult.mcqScore} pts
              </span>
            </div>

            <div className="pt-2.5 border-t border-ocean-200/70 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-ocean-900 font-medium">Parts II &amp; III (Identification &amp; Essay)</span>
                <span className="text-amber-700 font-medium">Manual grading pending</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Identification items and essay responses have been forwarded for manual scoring by{' '}
                <strong className="text-ocean-950">{test.instructorName}</strong>.
              </p>
            </div>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setExamSubmitted(false);
                setExamStarted(false);
                setSubmissionResult(null);
                setCurrentQuestionIndex(0);
                setResponses({});
                setFlaggedQuestions({});
                setQuestionOrder([]);
                setChoiceOrders({});
                setViolationCount(0);
                setViolationLog([]);
                violationCountRef.current = 0;
                violationLogRef.current = [];
                isSubmittingRef.current = false;
                setIsSubmitting(false);
                setAutoSubmittingReason(null);
                setHonorPledgeAccepted(false);
                setTimeRemainingSeconds(test.timeLimitMinutes * 60);
              }}
              className="w-full sm:w-auto h-11 px-6 bg-ocean-700 hover:bg-ocean-800 text-white text-sm font-medium rounded-xl transition-colors cursor-pointer"
            >
              Take another assessment
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. Active Examination Terminal (Lockdown Mode)
  const activeQuestions = orderedQuestions.length > 0 ? orderedQuestions : test.questions;
  const currentQuestion = activeQuestions[currentQuestionIndex] || activeQuestions[0];
  const isLastQuestion = currentQuestionIndex === activeQuestions.length - 1;
  const answeredCount = Object.keys(responses).filter(k => (responses[k] || '').trim().length > 0).length;
  const progressPercent = activeQuestions.length > 0 ? Math.round((answeredCount / activeQuestions.length) * 100) : 0;

  return (
    <div
      ref={examContainerRef}
      className="fixed inset-0 z-40 h-[100dvh] w-screen overflow-y-auto overscroll-none bg-ocean-50 text-ocean-950 select-none [-webkit-touch-callout:none] pb-12"
    >
      {/* Live Proctor Warning Banner from Instructor */}
      {instructorWarningBanner && (
        <div className="bg-rose-600 text-white px-4 py-3 border-b border-rose-700 sticky top-0 z-50">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-rose-100" />
              <div>
                <div className="text-xs font-medium text-rose-100">
                  Live proctor notice · {instructorWarningBanner.instructorName}
                </div>
                <p className="text-sm font-semibold leading-snug">{instructorWarningBanner.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setInstructorWarningBanner(null)}
              className="h-8 px-3.5 bg-white text-rose-700 hover:bg-rose-50 rounded-lg text-xs font-semibold shrink-0 cursor-pointer touch-manipulation"
            >
              Acknowledge
            </button>
          </div>
        </div>
      )}

      {/* Lockdown Status Header Bar */}
      <div className="bg-ocean-900 text-white px-4 py-3 border-b border-ocean-800 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Cadet & Test Info */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="min-w-0">
              <span className="text-sm font-semibold text-white block truncate">{test.title}</span>
              <p className="text-xs text-ocean-300/80 font-mono truncate">
                {cadetName} ({cadetId}){section ? ` · ${section}` : ''}
              </p>
            </div>
          </div>

          {/* Lockdown & Timer HUD */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            {!isNativeFullscreen && isDocumentFullscreenSupported() && (
              <button
                type="button"
                onClick={() => { void enterFullscreen(); }}
                className="h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 bg-ocean-700 hover:bg-ocean-600 text-white transition-colors cursor-pointer touch-manipulation"
                title="Engage full-screen mode"
              >
                <Maximize className="w-3.5 h-3.5" />
                <span>Fullscreen</span>
              </button>
            )}

            {/* Security Indicator */}
            <div
              className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border ${
                violationCount === 0
                  ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/80'
                  : 'bg-rose-950/80 text-rose-200 border-rose-700'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="tabular-nums">
                {violationCount === 0
                  ? 'Lockdown active'
                  : `Infractions: ${violationCount}/${test.lockdownStrictness === 'moderate' ? 5 : test.lockdownStrictness === 'relaxed' ? 99 : 3}`}
              </span>
            </div>

            {/* Countdown Timer */}
            <div
              className={`h-8 px-3 rounded-lg text-xs font-mono font-semibold tabular-nums inline-flex items-center gap-1.5 border ${
                timeRemainingSeconds < 300
                  ? 'bg-rose-600 text-white border-rose-500'
                  : 'bg-ocean-800 text-ocean-200 border-ocean-700'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{formatTime(timeRemainingSeconds)}</span>
            </div>

            {/* Submit Early Button */}
            <button
              type="button"
              onClick={() => setShowSubmitConfirmModal(true)}
              className="h-8 px-3.5 bg-ocean-500 hover:bg-ocean-400 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer touch-manipulation"
            >
              Finish &amp; submit
            </button>
          </div>
        </div>
      </div>

      {/* Tablet Immersive Fallback Notice */}
      {fullscreenFallbackNotice && !isNativeFullscreen && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Maximize className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>{fullscreenFallbackNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setFullscreenFallbackNotice(null)}
              className="text-amber-700 hover:text-amber-950 p-1 cursor-pointer shrink-0 touch-manipulation"
              aria-label="Dismiss fullscreen notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Progress Bar */}
      <div className="w-full bg-ocean-100 h-1">
        <div
          className="bg-ocean-600 h-1 transition-all duration-300"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Main Examination Layout */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left / Center: Active Question Card */}
          <div className="lg:col-span-8">
            <div className="bg-white rounded-2xl p-6 sm:p-8 border border-ocean-200/80 shadow-xs min-h-[480px] flex flex-col justify-between">
              <div>
                {/* Question Header */}
                <div className="flex items-center justify-between gap-3 pb-4 border-b border-ocean-100 mb-6 flex-wrap">
                  <div className="flex items-center gap-2.5 text-xs">
                    <span className="font-semibold text-ocean-950 font-mono tabular-nums">
                      Question {currentQuestionIndex + 1} of {activeQuestions.length}
                    </span>
                    <span className="text-ocean-200" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-ocean-700 font-medium">
                      {currentQuestion.points} {currentQuestion.points === 1 ? 'pt' : 'pts'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleFlag(currentQuestion.id)}
                    className={`h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors touch-manipulation cursor-pointer ${
                      flaggedQuestions[currentQuestion.id]
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-white text-slate-600 hover:bg-ocean-50 hover:text-ocean-900 border-ocean-200'
                    }`}
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>{flaggedQuestions[currentQuestion.id] ? 'Flagged' : 'Flag for review'}</span>
                  </button>
                </div>

                {/* Question Stem */}
                <div className="text-base sm:text-lg font-medium text-ocean-950 leading-relaxed mb-6">
                  <MathRenderer text={currentQuestion.stem} />
                </div>

                {/* 1. MCQ Radio Selection */}
                {currentQuestion.format === 'mcq' && currentQuestion.options && (
                  <div className="space-y-2.5" role="radiogroup" aria-label="Answer choices">
                    {(test.shuffleChoices && choiceOrders[currentQuestion.id]?.length === currentQuestion.options.length
                      ? choiceOrders[currentQuestion.id]
                      : currentQuestion.options.map((_, i) => i)
                    ).map((origIdx, displayIdx) => {
                      const opt = currentQuestion.options![origIdx];
                      const displayLetter = String.fromCharCode(65 + displayIdx);
                      const canonicalLetter = String.fromCharCode(65 + origIdx);
                      const isSelected = responses[currentQuestion.id] === canonicalLetter;

                      return (
                        <button
                          key={origIdx}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => handleRecordAnswer(currentQuestion.id, canonicalLetter)}
                          className={`w-full text-left p-4 rounded-xl border text-sm flex items-center gap-3.5 cursor-pointer transition-all touch-manipulation ${
                            isSelected
                              ? 'bg-ocean-50/80 border-ocean-600 text-ocean-950 font-medium'
                              : 'bg-white border-ocean-200/80 text-slate-700 hover:bg-ocean-50/40 hover:border-ocean-300'
                          }`}
                        >
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center font-mono font-semibold text-xs shrink-0 transition-colors ${
                              isSelected
                                ? 'bg-ocean-700 text-white'
                                : 'bg-ocean-50 border border-ocean-200 text-ocean-800'
                            }`}
                          >
                            {displayLetter}
                          </div>
                          <span className="leading-snug">
                            <MathRenderer text={opt} inline />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* 2. Identification Text Input (strictly empty, no placeholder) */}
                {currentQuestion.format === 'identification' && (
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-ocean-900">
                      Identification answer
                    </label>
                    <input
                      key={currentQuestion.id}
                      type="text"
                      autoComplete="off"
                      value={responses[currentQuestion.id] || ''}
                      onChange={(e) => handleRecordAnswer(currentQuestion.id, e.target.value)}
                      aria-label="Identification answer"
                      className="w-full h-12 text-sm font-mono bg-ocean-50/40 border border-ocean-200 rounded-xl px-4 text-ocean-950 focus:bg-white focus:outline-none focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 select-text [-webkit-user-select:text] [-webkit-touch-callout:default]"
                    />
                    <p className="text-xs text-slate-500">
                      Evaluated case-insensitively against the instructor answer key.
                    </p>
                  </div>
                )}

                {/* 3. Essay Text Area (strictly empty, no placeholder) */}
                {currentQuestion.format === 'essay' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-medium text-ocean-900">Essay response</span>
                      <span className="font-mono tabular-nums">
                        {(responses[currentQuestion.id] || '').trim().split(/\s+/).filter(Boolean).length} words
                      </span>
                    </div>
                    <textarea
                      key={currentQuestion.id}
                      rows={8}
                      autoComplete="off"
                      value={responses[currentQuestion.id] || ''}
                      onChange={(e) => handleRecordAnswer(currentQuestion.id, e.target.value)}
                      aria-label="Essay response"
                      className="w-full text-sm bg-ocean-50/40 border border-ocean-200 rounded-xl p-4 text-ocean-950 focus:bg-white focus:outline-none focus:border-ocean-600 focus:ring-2 focus:ring-ocean-500/15 leading-relaxed font-normal select-text [-webkit-user-select:text] [-webkit-touch-callout:default]"
                    />
                    {currentQuestion.rubrics && currentQuestion.rubrics.length > 0 && (
                      <div className="p-4 bg-ocean-50/60 rounded-xl border border-ocean-200/80 text-xs text-slate-700">
                        <span className="font-semibold block mb-1.5 text-ocean-950">
                          Evaluation rubric
                        </span>
                        <ul className="list-disc list-inside space-y-1 text-slate-600">
                          {currentQuestion.rubrics.map((r, rIdx) => (
                            <li key={rIdx}>{r}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Navigation Controls */}
              <div className="pt-6 border-t border-ocean-100 flex items-center justify-between mt-8">
                <button
                  type="button"
                  disabled={currentQuestionIndex === 0}
                  onClick={() => setCurrentQuestionIndex(prev => Math.max(0, prev - 1))}
                  className="h-10 px-4 rounded-xl border border-ocean-200 bg-white hover:bg-ocean-50 text-ocean-900 text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer touch-manipulation"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Previous</span>
                </button>

                {isLastQuestion ? (
                  <button
                    type="button"
                    onClick={() => setShowSubmitConfirmModal(true)}
                    className="h-10 px-5 rounded-xl bg-ocean-700 hover:bg-ocean-800 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer touch-manipulation"
                  >
                    <span>Review &amp; submit</span>
                    <Send className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCurrentQuestionIndex(prev => Math.min(activeQuestions.length - 1, prev + 1))}
                    className="h-10 px-5 rounded-xl bg-ocean-700 hover:bg-ocean-800 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer touch-manipulation"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Question Palette & Proctoring Status */}
          <div className="lg:col-span-4 space-y-4">
            {/* Question Palette */}
            <div className="bg-white rounded-2xl p-5 border border-ocean-200/80 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-ocean-100 pb-3">
                <h4 className="text-sm font-semibold text-ocean-950">Question palette</h4>
                <span className="text-xs font-mono tabular-nums text-ocean-700 font-medium">
                  {answeredCount}/{test.questions.length} answered
                </span>
              </div>

              <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
                {activeQuestions.map((q, idx) => {
                  const isCurrent = idx === currentQuestionIndex;
                  const isAnswered = !!(responses[q.id] && responses[q.id].trim().length > 0);
                  const isFlagged = !!flaggedQuestions[q.id];

                  let cellStyle = 'bg-ocean-50/50 text-ocean-900 border-ocean-200/80 hover:bg-ocean-100/70';
                  if (isCurrent) {
                    cellStyle = 'bg-ocean-700 text-white border-ocean-800 font-semibold ring-2 ring-ocean-300';
                  } else if (isFlagged) {
                    cellStyle = 'bg-amber-50 text-amber-800 border-amber-300 font-semibold';
                  } else if (isAnswered) {
                    cellStyle = 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold';
                  }

                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentQuestionIndex(idx)}
                      className={`h-9 rounded-lg text-xs font-mono tabular-nums border flex items-center justify-center transition-all cursor-pointer touch-manipulation ${cellStyle}`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              {/* Legend */}
              <div className="pt-3 border-t border-ocean-100 grid grid-cols-2 gap-2 text-xs text-slate-500">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-50 border border-emerald-300" />
                  <span>Answered</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-50 border border-amber-300" />
                  <span>Flagged</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-xs bg-ocean-50 border border-ocean-200" />
                  <span>Unanswered</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-xs bg-ocean-700 border border-ocean-800" />
                  <span>Current</span>
                </div>
              </div>
            </div>

            {/* Security Audit Trail Card */}
            <div className="bg-white rounded-2xl p-5 border border-ocean-200/80 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-ocean-950 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-ocean-600" />
                  <span>Proctoring log</span>
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {violationLog.length} events
                </span>
              </div>

              <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                {violationLog.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">
                    No security infractions recorded. Lockdown is active.
                  </p>
                ) : (
                  violationLog.map((v, vIdx) => (
                    <div
                      key={vIdx}
                      className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200 text-xs text-rose-950 space-y-0.5"
                    >
                      <div className="flex items-center justify-between font-semibold text-rose-800 font-mono text-[11px]">
                        <span>{v.type.toUpperCase()}</span>
                        <span className="tabular-nums">{new Date(v.timestamp).toLocaleTimeString()}</span>
                      </div>
                      <p className="text-rose-900">{v.description}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Warning Modal Overlay */}
      {activeWarningModal && (
        <div className="fixed inset-0 z-[9999] bg-ocean-950/75 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 sm:p-7 text-center space-y-4 border border-rose-200 shadow-lg animate-shake">
            <div className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-ocean-950">
              Lockdown infraction warning
            </h3>
            <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">
              {activeWarningModal}
            </p>
            <button
              type="button"
              onClick={() => setActiveWarningModal(null)}
              className="w-full h-11 bg-rose-600 hover:bg-rose-700 text-white font-medium text-sm rounded-xl transition-colors cursor-pointer touch-manipulation"
            >
              Acknowledge and return
            </button>
          </div>
        </div>
      )}

      {/* Fullscreen Resumption Overlay */}
      {showFullscreenOverlay && (
        <div className="fixed inset-0 z-50 bg-ocean-950/85 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 sm:p-7 text-center space-y-4 border border-ocean-200 shadow-lg">
            <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
              <Maximize className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-ocean-950">
              Full-screen mode interrupted
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Institutional proctoring requires full-screen mode. Re-engage full-screen to continue your examination.
            </p>
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => { void enterFullscreen(); }}
                className="w-full h-11 bg-ocean-700 hover:bg-ocean-800 text-white font-medium text-sm rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2 touch-manipulation"
              >
                <Maximize className="w-4 h-4" />
                <span>Resume full-screen examination</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  hasEnteredNativeFullscreenRef.current = false;
                  fullscreenTransitionAtMsRef.current = Date.now();
                  setIsNativeFullscreen(false);
                  setIsFullscreen(true);
                  setShowFullscreenOverlay(false);
                }}
                className="w-full h-10 bg-ocean-50 hover:bg-ocean-100 text-ocean-900 text-xs font-medium rounded-xl transition-colors cursor-pointer touch-manipulation"
              >
                Continue in immersive tablet mode
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auto-Submitting Enforcement Overlay */}
      {isSubmitting && (
        <div className="fixed inset-0 z-[10000] bg-ocean-950/85 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-7 text-center space-y-4 border border-ocean-200 shadow-xl">
            <div className="w-12 h-12 rounded-xl bg-ocean-50 border border-ocean-200 text-ocean-700 flex items-center justify-center mx-auto">
              <div className="w-6 h-6 border-2 border-ocean-700 border-t-transparent rounded-full animate-spin" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-ocean-950">
                {autoSubmittingReason
                  ? autoSubmittingReason.toLowerCase().includes('time limit')
                    ? 'Time limit reached — auto-submitting'
                    : 'Lockdown enforcement activated'
                  : 'Submitting assessment'}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {autoSubmittingReason || 'Encrypting and transmitting your examination responses to the institutional server...'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Final Submit Confirmation Modal */}
      {showSubmitConfirmModal && (
        <div className="fixed inset-0 z-50 bg-ocean-950/55 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 sm:p-7 space-y-5 shadow-lg border border-ocean-200/80">
            <div>
              <h3 className="text-base font-semibold text-ocean-950">
                Confirm assessment submission
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Review your progress before locking and submitting your responses.
              </p>
            </div>

            <div className="p-4 bg-ocean-50/60 rounded-xl border border-ocean-100 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-600">Answered questions</span>
                <span className="font-mono tabular-nums font-semibold text-emerald-700">
                  {answeredCount} of {test.questions.length}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Unanswered questions</span>
                <span className="font-mono tabular-nums font-semibold text-amber-700">
                  {test.questions.length - answeredCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Flagged for review</span>
                <span className="font-mono tabular-nums font-semibold text-amber-700">
                  {Object.values(flaggedQuestions).filter(Boolean).length}
                </span>
              </div>
            </div>

            {answeredCount < test.questions.length ? (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{test.questions.length - answeredCount} unanswered items remaining</span>
                </div>
                <p className="text-amber-800 leading-relaxed">
                  Unanswered questions receive zero points. Once submitted, your assessment cannot be reopened.
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed">
                All {test.questions.length} items have been completed. Once submitted, your responses are finalized and locked.
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowSubmitConfirmModal(false)}
                className="h-10 px-4 border border-ocean-200 hover:bg-ocean-50 text-ocean-900 text-sm font-medium rounded-xl transition-colors cursor-pointer touch-manipulation"
              >
                Return to exam
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => handleSubmitAssessment()}
                className="h-10 px-5 bg-ocean-700 hover:bg-ocean-800 text-white text-sm font-medium rounded-xl transition-colors cursor-pointer touch-manipulation disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Submitting...' : 'Confirm & submit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
