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
  const hasEnteredNativeFullscreenRef = useRef<boolean>(false);
  const testRef = useRef<AssessmentTest | null>(test);
  const cadetNameRef = useRef<string>(cadetName);
  const cadetIdRef = useRef<string>(cadetId);
  const sectionRef = useRef<string>(section);
  const examSubmittedRef = useRef<boolean>(examSubmitted);
  const responsesRef = useRef<Record<string, string>>(responses);
  const currentQuestionIndexRef = useRef<number>(currentQuestionIndex);
  const timeRemainingRef = useRef<number>(timeRemainingSeconds);
  const isFullscreenRef = useRef<boolean>(isFullscreen);
  const triggerAutoSubmissionRef = useRef<(strikes: number, reason?: string) => void>(() => {});
  const logViolationRef = useRef<(type: ViolationRecord['type'], description: string) => void>(() => {});
  const handleStrikeViolationRef = useRef<(message: string) => void>(() => {});

  testRef.current = test;
  cadetNameRef.current = cadetName;
  cadetIdRef.current = cadetId;
  sectionRef.current = section;
  examSubmittedRef.current = examSubmitted;
  responsesRef.current = responses;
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
        setQuestionOrder([]);
        setChoiceOrders({});
        setTimeRemainingSeconds(test.timeLimitMinutes * 60);
      }
    }
  }, [test, examStarted, examSubmitted]);

  // Auto-save progress every 15 seconds
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (examStarted && !examSubmitted && test) {
      interval = setInterval(() => {
        const stateToSave = {
          responses,
          flaggedQuestions,
          timeRemainingSeconds,
          currentQuestionIndex,
          violationCount,
          violationLog,
          cadetName,
          cadetId,
          section,
          questionOrder,
          choiceOrders,
          testId: test.id,
          timestamp: Date.now()
        };
        localStorage.setItem(`cadet_exam_progress_${test.id}`, JSON.stringify(stateToSave));
      }, 15000);
    }
    return () => clearInterval(interval);
  }, [examStarted, examSubmitted, responses, flaggedQuestions, timeRemainingSeconds, currentQuestionIndex, violationCount, violationLog, cadetName, cadetId, section, questionOrder, choiceOrders, test]);

  // Clear cadet inputs
  const handleClearCadetInputs = () => {
    setCadetName('');
    setCadetId('');
    setSection('');
    setHonorPledgeAccepted(false);
    setIsSampleData({ name: false, id: false, section: false });
  };

  // Helper to test if device is a touch/tablet device
  const isTouchDevice = typeof window !== 'undefined' && (
    /iPad|iPhone|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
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
  useEffect(() => {
    if (!examStarted || examSubmitted) return;

    let blurCheckTimer: ReturnType<typeof setTimeout> | null = null;

    const recordTabOrFocusSwitch = (description: string, warningText: string) => {
      const now = Date.now();
      // Deduplicate rapid blur + visibilitychange/pagehide pair for the same switch
      if (now - lastTabSwitchAtRef.current < 1500) {
        return;
      }
      lastTabSwitchAtRef.current = now;
      logViolationRef.current('tab_switch', description);
      handleStrikeViolationRef.current(warningText);
    };

    const preventCopyPaste = (e: ClipboardEvent) => {
      e.preventDefault();
      logViolationRef.current('copy_paste_attempt', 'Attempted copy/cut/paste action intercepted.');
      handleStrikeViolationRef.current('Clipboard operations (Copy/Paste) are strictly prohibited during the assessment.');
    };

    const preventContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      // Allow native selection and cursor positioning in input and textarea fields
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      e.preventDefault();
      logViolationRef.current('context_menu', 'Right-click context menu invoked.');
      handleStrikeViolationRef.current('Right-click context menu is disabled by lockdown protocol.');
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const lowerKey = e.key.toLowerCase();
      // Intercept Ctrl+C, Ctrl+V, Ctrl+X, Ctrl+U, Ctrl+A, Ctrl+P
      if ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'u', 'a', 'p'].includes(lowerKey)) {
        e.preventDefault();
        logViolationRef.current('devtools_or_key', `Restricted key combination pressed (${e.ctrlKey ? 'Ctrl' : 'Cmd'}+${e.key.toUpperCase()}).`);
        handleStrikeViolationRef.current(`Restricted keyboard shortcut (${e.ctrlKey ? 'Ctrl' : 'Cmd'}+${e.key.toUpperCase()}) is locked.`);
      }
      // Intercept DevTools shortcuts (Ctrl/Cmd+Shift+I/J/C)
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(lowerKey)) {
        e.preventDefault();
        logViolationRef.current('devtools_or_key', `Developer tools shortcut pressed (${e.ctrlKey ? 'Ctrl' : 'Cmd'}+Shift+${e.key.toUpperCase()}).`);
        handleStrikeViolationRef.current('Developer tools shortcuts are strictly prohibited during the assessment.');
      }
      if (e.key === 'F12') {
        e.preventDefault();
        logViolationRef.current('devtools_or_key', 'F12 Developer Tools key attempted.');
        handleStrikeViolationRef.current('Developer tools inspection key (F12) is forbidden.');
      }
    };

    // Tab switch & visibility change detection
    const handleVisibilityChange = () => {
      const isHidden = document.hidden || document.visibilityState === 'hidden';
      if (isHidden) {
        if (blurCheckTimer) {
          clearTimeout(blurCheckTimer);
          blurCheckTimer = null;
        }
        recordTabOrFocusSwitch(
          'Cadet switched away from assessment tab or minimized window.',
          'Tab or window switch detected. Assessment focus lost.'
        );
      }
    };

    // Mobile/WebView app switch or backgrounding detection
    const handlePageHide = () => {
      recordTabOrFocusSwitch(
        'Cadet navigated away from the assessment page or backgrounded the browser.',
        'Assessment page backgrounded. Remain inside the examination window.'
      );
    };

    // Window focus loss (clicking another app, split-screen, or dual-monitor window — even while focused in an input/textarea)
    const handleWindowBlur = () => {
      if (blurCheckTimer) clearTimeout(blurCheckTimer);
      blurCheckTimer = setTimeout(() => {
        blurCheckTimer = null;
        if (examSubmittedRef.current || isSubmittingRef.current) return;
        // On touch devices, virtual keyboard opening does not drop document focus
        if (document.hasFocus()) return;
        recordTabOrFocusSwitch(
          document.hidden || document.visibilityState === 'hidden'
            ? 'Cadet switched away from assessment tab or minimized window.'
            : 'Assessment window lost active operating system focus.',
          'Window focus lost. Assessment must remain the frontmost active window.'
        );
      }, 150);
    };

    const handleFullscreenChange = () => {
      const isNowFullscreen = Boolean(getFullscreenElement());
      setIsNativeFullscreen(isNowFullscreen);

      if (isNowFullscreen) {
        hasEnteredNativeFullscreenRef.current = true;
        setIsFullscreen(true);
        setShowFullscreenOverlay(false);
        setFullscreenFallbackNotice(null);
        return;
      }

      // Only enforce fullscreen exit modal & strikes if this device actually entered native fullscreen
      if (hasEnteredNativeFullscreenRef.current && !examSubmittedRef.current) {
        setIsFullscreen(false);
        logViolationRef.current('fullscreen_exit', 'Cadet exited secure full-screen mode.');
        setShowFullscreenOverlay(true);
        handleStrikeViolationRef.current('Full-screen mode was terminated. Return to full-screen immediately.');
      }
    };

    document.addEventListener('copy', preventCopyPaste);
    document.addEventListener('cut', preventCopyPaste);
    document.addEventListener('paste', preventCopyPaste);
    document.addEventListener('contextmenu', preventContextMenu);
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    return () => {
      if (blurCheckTimer) clearTimeout(blurCheckTimer);
      document.removeEventListener('copy', preventCopyPaste);
      document.removeEventListener('cut', preventCopyPaste);
      document.removeEventListener('paste', preventCopyPaste);
      document.removeEventListener('contextmenu', preventContextMenu);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('blur', handleWindowBlur);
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
      triggerAutoSubmissionRef.current(nextCount, `Lockdown violation threshold reached (${nextCount} of ${threshold} strikes logged).`);
    } else {
      setActiveWarningModal(
        `LOCKDOWN VIOLATION (Strike ${nextCount} of ${threshold}): ${message}\nRepeated violations will trigger automatic test termination.`
      );
    }
  };
  handleStrikeViolationRef.current = handleStrikeViolation;

  // Countdown timer effect
  useEffect(() => {
    if (!examStarted || examSubmitted) return;

    const timer = setInterval(() => {
      setTimeRemainingSeconds(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          triggerAutoSubmission(violationCountRef.current, 'Time limit expired.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [examStarted, examSubmitted]);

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
    const enteredNative = await triggerNativeFullscreenSync();
    const isNowNative = enteredNative || Boolean(getFullscreenElement());

    if (isNowNative) {
      hasEnteredNativeFullscreenRef.current = true;
      setIsNativeFullscreen(true);
      setIsFullscreen(true);
      setShowFullscreenOverlay(false);
      setFullscreenFallbackNotice(null);
      return true;
    }

    // Fallback: Engage full-viewport immersive lockdown mode for tablets/browsers
    // that restrict native OS Fullscreen API (e.g., Chrome/Edge on iPadOS, QR in-app WebViews)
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
    const fullscreenPromise = enterFullscreen();

    setLaunchValidationError(null);
    const initialViolationCount = hasSavedProgress ? violationCount : 0;
    const initialViolationLog = hasSavedProgress ? [...violationLog] : [];
    violationCountRef.current = initialViolationCount;
    violationLogRef.current = initialViolationLog;
    lastTabSwitchAtRef.current = 0;
    isSubmittingRef.current = false;
    setViolationCount(initialViolationCount);
    setViolationLog(initialViolationLog);

    await fullscreenPromise;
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

  // Final Assessment Submission
  const handleSubmitAssessment = async (forcedStatus?: 'auto_submitted_violation', explicitStrikes?: number) => {
    if (!test || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);

    const currentStrikes = explicitStrikes !== undefined ? explicitStrikes : violationCountRef.current;
    const threshold = test.lockdownStrictness === 'moderate' ? 5 : test.lockdownStrictness === 'relaxed' ? 99 : 3;
    const finalStatus = forcedStatus || (currentStrikes >= threshold ? 'auto_submitted_violation' : 'completed');

    const subPayload: Partial<CadetSubmission> = {
      testId: test.id,
      instructorId: test.instructorId,
      cadetName,
      cadetId,
      section,
      startedAt: startTimeRef.current || new Date().toISOString(),
      status: finalStatus,
      violationCount: currentStrikes,
      violationLog: [...violationLogRef.current],
      responses
    };

    try {
      const res = await assessmentApi.submitCadetAssessment(subPayload);
      if (res && res.success && res.submission) {
        setSubmissionResult(res.submission);
      } else {
        // Fallback local submission object so cadet is never locked or stuck
        const fallbackSub: CadetSubmission = {
          id: `sub-${Date.now().toString(36)}`,
          testId: test.id,
          instructorId: test.instructorId,
          cadetName,
          cadetId,
          section,
          startedAt: startTimeRef.current || new Date().toISOString(),
          submittedAt: new Date().toISOString(),
          status: finalStatus,
          violationCount: currentStrikes,
          violationLog: [...violationLogRef.current],
          responses,
          mcqScore: 0,
          identificationScore: 0,
          identificationScores: {},
          identificationFeedback: {},
          essayScores: {},
          essayFeedback: {},
          isGradingComplete: false,
          totalScore: 0,
          maxScore: test.totalPoints,
          percentage: 0,
          passed: false
        };
        setSubmissionResult(fallbackSub);
      }
      setExamSubmitted(true);
      setShowSubmitConfirmModal(false);
      setActiveWarningModal(null);
      setShowFullscreenOverlay(false);
      
      if (test) {
        localStorage.removeItem(`cadet_exam_progress_${test.id}`);
        setHasSavedProgress(false);
      }

      if (proctorSessionIdRef.current) {
        const answered = Object.keys(responsesRef.current).filter(k => (responsesRef.current[k] || '').trim().length > 0).length;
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
        testId: test.id,
        instructorId: test.instructorId,
        cadetName,
        cadetId,
        section,
        startedAt: startTimeRef.current || new Date().toISOString(),
        submittedAt: new Date().toISOString(),
        status: finalStatus,
        violationCount: currentStrikes,
        violationLog: [...violationLogRef.current],
        responses,
        mcqScore: 0,
        identificationScore: 0,
        identificationScores: {},
        identificationFeedback: {},
        essayScores: {},
        essayFeedback: {},
        isGradingComplete: false,
        totalScore: 0,
        maxScore: test.totalPoints,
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

  const triggerAutoSubmission = (strikes: number, reason?: string) => {
    if (isSubmittingRef.current || examSubmitted) return;
    const desc = reason || `Lockdown violation threshold reached (${strikes} strikes logged).`;
    setAutoSubmittingReason(desc);
    setActiveWarningModal(null);
    setShowFullscreenOverlay(false);
    setShowSubmitConfirmModal(false);
    handleSubmitAssessment('auto_submitted_violation', strikes);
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
      <div className="min-h-[70vh] flex flex-col items-center justify-center text-slate-600">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mb-3"></div>
        <p className="font-mono text-xs text-slate-500 uppercase tracking-wider">Validating Assessment Credentials & Loading Test...</p>
      </div>
    );
  }

  // If no test is loaded, render access code prompt
  if (!test) {
    return (
      <div className="max-w-2xl mx-auto my-12 px-4">
        <div className="bg-white rounded-md border border-slate-200 shadow-xs p-6 sm:p-8 mt-8">
          <div className="text-center mb-6">
            <div className="w-12 h-12 bg-blue-50 text-blue-600 border border-blue-200 rounded-lg flex items-center justify-center mx-auto mb-3">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-800 tracking-tight">Cadet Examination Terminal</h2>
            <p className="text-xs text-slate-500 font-mono uppercase tracking-wide mt-1">
              Enter assessment access code or select an active institutional examination
            </p>
          </div>

          <div className="flex flex-col md:flex-row items-center justify-center gap-8 mb-8">
            {terminalQrCode && (
              <div className="flex flex-col items-center">
                <div className="p-2 bg-white border border-slate-200 rounded-lg shadow-xs">
                  <img src={terminalQrCode} alt="Terminal QR Code" className="w-32 h-32" />
                </div>
                <p className="text-[10px] font-mono text-slate-500 mt-2 text-center max-w-[150px]">
                  Scan to open terminal on mobile device
                </p>
                <button
                  type="button"
                  onClick={handleCopyTerminalLink}
                  className="mt-2.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider rounded flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                  title="Copy direct terminal link"
                >
                  {copiedTerminalLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-600" />}
                  <span className={copiedTerminalLink ? "text-emerald-700" : ""}>{copiedTerminalLink ? 'Link Copied' : 'Copy Link'}</span>
                </button>
              </div>
            )}

            <form onSubmit={handleLoadTestByCode} className="space-y-4 w-full max-w-sm">
              <div>
                <label className="block text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider mb-1 text-center">
                  Enter Assessment Access Code
                </label>
                <input
                  type="text"
                  id="assessment-access-code-input"
                  value={testAccessInput}
                  onChange={(e) => setTestAccessInput(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder="e.g. CADET-4421"
                  className="w-full text-center font-mono font-bold tracking-widest text-lg uppercase bg-slate-50 border border-slate-300 rounded p-3 text-slate-800 focus:bg-white focus:outline-none focus:border-blue-500 shadow-inner"
                />
                {testNotFound && (
                  <p className="text-xs font-mono text-rose-600 mt-2 flex items-center justify-center gap-1">
                    <AlertTriangle className="w-4 h-4" /> No active test found with code "{testAccessInput}".
                  </p>
                )}
              </div>

              <button
                type="submit"
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-mono font-bold uppercase tracking-wider rounded text-xs transition-colors shadow-xs cursor-pointer flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Access Examination Terminal</span>
              </button>
            </form>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200 text-center">
            <p className="text-xs font-mono text-slate-400">
              Please enter the assessment access code provided by your instructor.
            </p>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200 text-center flex flex-col items-center gap-1.5">
            <p className="text-xs font-mono text-slate-400">
              🔒 Cadet Assessment Terminal • Authorized examination access only
            </p>
            <p className="text-[10px] font-mono text-slate-400">
              Session is actively proctored. Navigation to instructor portals or institutional analytics is strictly prohibited.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 1. Cadet Pre-Assessment Verification Screen
  if (!examStarted && !examSubmitted) {
    return (
      <div className="max-w-3xl mx-auto my-8 px-4">
        {/* Top Status Bar - Strictly assessment focused */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded border border-slate-200 shadow-2xs font-mono text-xs">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="font-bold text-slate-800 uppercase tracking-wider">Cadet Terminal</span>
            <span className="text-slate-300">/</span>
            <span className="text-slate-500 font-bold">Proctored Assessment Session</span>
          </div>
          <div className="text-slate-400 font-mono text-[11px] flex items-center gap-3">
            <span>Code: <span className="font-bold text-blue-600">{test.accessCode}</span></span>
            <button 
              onClick={() => {
                setTest(null);
                setTestAccessInput('');
                setTestNotFound(false);
                if (typeof window !== 'undefined') {
                  window.history.replaceState({}, '', '/?page=assessment&locked=true');
                }
              }}
              className="text-xs text-slate-400 hover:text-rose-600 transition-colors flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Change
            </button>
          </div>
        </div>

        <div className="bg-white rounded-md border border-slate-200 shadow-xs overflow-hidden">
          {/* Header Banner */}
          <div className="bg-slate-900 p-6 text-white border-b border-slate-800">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-blue-950 text-blue-400 border border-blue-800">
                Secure Examination Terminal
              </span>
              <span className="text-xs font-mono text-slate-400">
                Code: <span className="text-blue-400 font-bold">{test.accessCode}</span>
              </span>
            </div>
            <div className="flex items-center gap-2 mt-2">
              <span className="w-1 h-6 bg-blue-600"></span>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {test.title}
              </h1>
            </div>
            <p className="text-xs text-slate-400 mt-1 font-mono">
              Course: <span className="text-slate-200">{test.subjectCode}</span> • Instructor: <span className="text-slate-200">{test.instructorName}</span>
            </p>
          </div>

          {/* Test Metrics Bar */}
          <div className="grid grid-cols-4 divide-x divide-slate-200 border-b border-slate-200 bg-slate-50 text-center py-3 text-xs font-mono">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Duration</span>
              <span className="font-bold text-slate-800 text-sm font-mono">{test.timeLimitMinutes} Mins</span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Questions</span>
              <span className="font-bold text-slate-800 text-sm font-mono">{test.questions.length} Items</span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Total Points</span>
              <span className="font-bold text-slate-800 text-sm font-mono">{test.totalPoints} Pts</span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Pass Threshold</span>
              <span className="font-bold text-emerald-700 text-sm font-mono">{test.passingPercentage}%</span>
            </div>
          </div>

          {/* Expiration Status Banner */}
          {test.expiresAt && (
            <div className={`px-6 py-3 border-b text-xs font-mono flex items-center justify-between gap-2 flex-wrap ${
              isTestExpired
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-blue-50/70 border-blue-200 text-blue-900'
            }`}>
              <div className="flex items-center gap-2 font-bold">
                {isTestExpired ? (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                ) : (
                  <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                )}
                <span>
                  {isTestExpired
                    ? `Assessment Expired: Closed on ${formatExpirationDateTime(test.expiresAt)}`
                    : `Closes on: ${formatExpirationDateTime(test.expiresAt)}`}
                </span>
              </div>
              {isTestExpired && (
                <span className="px-2 py-0.5 rounded bg-rose-100 border border-rose-300 text-rose-800 text-[10px] uppercase font-bold">
                  Entry Closed
                </span>
              )}
            </div>
          )}

          {/* Body: Cadet Verification & Honor Code */}
          <div className="p-6 sm:p-8 space-y-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-1 h-4 bg-blue-600"></span>
                  <h2 className="text-xs font-mono font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-blue-600" />
                    Cadet Identification
                  </h2>
                </div>

                {/* Clear button */}
                {(cadetName || cadetId || section) && (
                  <button
                    type="button"
                    onClick={handleClearCadetInputs}
                    className="text-[11px] font-mono text-slate-500 hover:text-rose-600 hover:bg-rose-50 px-2 py-1 rounded transition-colors flex items-center gap-1 cursor-pointer"
                    title="Clear all fields"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider">
                      Cadet Full Name & Rank <span className="text-rose-500">*</span>
                    </label>
                    {isSampleData.name && (
                      <span className="text-[10px] font-mono text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                        Demo Data (Auto-clears on type)
                      </span>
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
                      className={`w-full text-xs border rounded p-2.5 pr-8 focus:bg-white focus:outline-none focus:border-blue-500 font-medium transition-all ${
                        isSampleData.name
                          ? 'bg-amber-50/50 border-amber-300 text-slate-900'
                          : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}
                      placeholder="Enter cadet full name (e.g. C/MIDN Juan Dela Cruz)"
                      required
                    />
                    {cadetName && (
                      <button
                        type="button"
                        onClick={() => {
                          setCadetName('');
                          setIsSampleData(prev => ({ ...prev, name: false }));
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 rounded-full hover:bg-slate-200 transition-colors cursor-pointer"
                        title="Clear name"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider">
                      Midshipman Number <span className="text-rose-500">*</span>
                    </label>
                    {isSampleData.id && (
                      <span className="text-[10px] font-mono text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                        Demo Data (Auto-clears on type)
                      </span>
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
                      className={`w-full text-xs border rounded p-2.5 pr-8 focus:bg-white focus:outline-none focus:border-blue-500 font-mono font-bold transition-all ${
                        isSampleData.id
                          ? 'bg-amber-50/50 border-amber-300 text-slate-900'
                          : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}
                      placeholder="Enter midshipman number (e.g. 2024-0142-M)"
                      required
                    />
                    {cadetId && (
                      <button
                        type="button"
                        onClick={() => {
                          setCadetId('');
                          setIsSampleData(prev => ({ ...prev, id: false }));
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 rounded-full hover:bg-slate-200 transition-colors cursor-pointer"
                        title="Clear midshipman number"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider">
                    Section
                  </label>
                  {isSampleData.section && (
                    <span className="text-[10px] font-mono text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                      Demo Data (Auto-clears on type)
                    </span>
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
                    className={`w-full text-xs border rounded p-2.5 pr-8 focus:bg-white focus:outline-none focus:border-blue-500 font-medium transition-all ${
                      isSampleData.section
                        ? 'bg-amber-50/50 border-amber-300 text-slate-900'
                        : 'bg-slate-50 border-slate-200 text-slate-800'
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
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 rounded-full hover:bg-slate-200 transition-colors cursor-pointer"
                      title="Clear section"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Lockdown Rules Notice */}
            <div className="p-4 bg-amber-50 border border-amber-200 rounded space-y-2">
              <div className="flex items-center gap-2 text-amber-900 font-mono font-bold text-xs uppercase tracking-wider">
                <ShieldAlert className="w-4 h-4 text-amber-700" />
                Mandatory Assessment Security & Lockdown Protocol
              </div>
              <ul className="text-xs text-amber-950 space-y-1 list-disc list-inside">
                <li><strong>Full-Screen Mode:</strong> Entering the assessment locks your screen into dedicated full-screen mode.</li>
                <li><strong>Prohibited Actions:</strong> Copying, pasting, cutting, and right-click context menus are completely blocked.</li>
                <li><strong>Focus Lost / Tab Switch:</strong> Navigating away from this window triggers an infraction strike. <strong>{test.lockdownStrictness === 'strict' ? '3 strikes' : '5 strikes'}</strong> will trigger instant automatic submission.</li>
              </ul>
            </div>

            {/* Honor Code Affirmation */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded">
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  id="honor-pledge-checkbox"
                  checked={honorPledgeAccepted}
                  onChange={(e) => setHonorPledgeAccepted(e.target.checked)}
                  className="mt-0.5 w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                />
                <span className="text-xs text-slate-700 leading-relaxed font-medium">
                  <strong className="text-slate-800">Cadet Honor Code Affirmation:</strong> I solemnly affirm on my cadet honor that I will neither give nor receive unauthorized assistance on this examination. I understand that all proctoring incidents are logged and submitted to the Academic Board.
                </span>
              </label>
            </div>

            {/* Launch Validation Error */}
            {launchValidationError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-mono rounded flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-600 flex-shrink-0" />
                <span>{launchValidationError}</span>
              </div>
            )}

            {/* Start Button */}
            <button
              type="button"
              id="start-assessment-button"
              onClick={handleStartExam}
              disabled={isTestExpired || !honorPledgeAccepted || !cadetName.trim() || !cadetId.trim()}
              className={`w-full py-3.5 font-mono font-bold text-xs uppercase tracking-wider rounded shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                isTestExpired
                  ? 'bg-rose-600 text-white'
                  : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
              }`}
            >
              {isTestExpired ? <Lock className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
              <span>
                {isTestExpired
                  ? 'Assessment Expired — Entry Closed'
                  : hasSavedProgress
                    ? 'Resume Secure Full-Screen Examination'
                    : 'Enter Secure Full-Screen Examination'}
              </span>
            </button>

            {/* Terminal Lockdown Footer */}
            <div className="pt-2 text-center">
              <p className="text-[11px] font-mono text-slate-400">
                🔒 Cadet Terminal • Terminal strictly restricted to proctored examination
              </p>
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
      <div className="max-w-2xl mx-auto my-12 px-4">
        <div className="bg-white rounded-md border border-slate-200 shadow-xs text-center p-8 space-y-6">
          <div className={`w-14 h-14 rounded flex items-center justify-center mx-auto ${
            isAutoSubmittedViolation
              ? 'bg-rose-50 border border-rose-200 text-rose-600'
              : 'bg-emerald-50 border border-emerald-200 text-emerald-600'
          }`}>
            {isAutoSubmittedViolation ? (
              <ShieldAlert className="w-8 h-8" />
            ) : (
              <CheckCircle2 className="w-8 h-8" />
            )}
          </div>

          <div>
            <span className={`px-3 py-1 rounded text-xs font-bold font-mono uppercase tracking-wider border ${
              isAutoSubmittedViolation
                ? 'bg-rose-100 text-rose-800 border-rose-300'
                : 'bg-slate-100 text-slate-700 border-slate-200'
            }`}>
              {isAutoSubmittedViolation ? 'TERMINATED • AUTO-SUBMITTED (LOCKDOWN VIOLATION)' : `Receipt: ${submissionResult.id}`}
            </span>
            <div className="flex items-center justify-center gap-2 mt-3">
              <span className={`w-1 h-5 ${isAutoSubmittedViolation ? 'bg-rose-500' : 'bg-emerald-500'}`}></span>
              <h1 className="text-2xl font-bold text-slate-800 tracking-tight">
                {isAutoSubmittedViolation ? 'Assessment Terminated & Auto-Submitted' : 'Assessment Submitted Successfully'}
              </h1>
            </div>
            <p className="text-xs text-slate-500 mt-1 font-mono">
              {isAutoSubmittedViolation
                ? 'Security infraction threshold reached. Responses locked and automatically submitted to proctoring records.'
                : 'Your responses have been recorded on the institutional proctoring server.'}
            </p>
          </div>

          {/* Security Alert Banner if Auto-submitted */}
          {isAutoSubmittedViolation && (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded text-left space-y-2">
              <div className="flex items-center gap-2 text-rose-900 font-mono font-bold text-xs uppercase tracking-wider">
                <ShieldAlert className="w-4 h-4 text-rose-700" />
                Automatic Proctoring Termination Enforced
              </div>
              <p className="text-xs text-rose-800 leading-relaxed font-mono">
                The institutional lockdown proctoring system recorded repeated security infractions exceeding the permissible threshold ({submissionResult.violationCount} total strikes). All responses recorded prior to termination have been archived and forwarded to the instructor.
              </p>
            </div>
          )}

          {/* Cadet Details Badge */}
          <div className="p-4 bg-slate-50 rounded border border-slate-200 text-left grid grid-cols-2 gap-3 text-xs font-mono">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Cadet</span>
              <span className="font-bold text-slate-800">{submissionResult.cadetName}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Service ID</span>
              <span className="font-mono font-bold text-slate-800">{submissionResult.cadetId}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Submission Time</span>
              <span className="font-bold text-slate-800">
                {new Date(submissionResult.submittedAt).toLocaleTimeString()}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Security Status</span>
              <span className={`font-bold ${
                isAutoSubmittedViolation
                  ? 'text-rose-600'
                  : submissionResult.violationCount > 0 
                  ? 'text-amber-600' 
                  : 'text-emerald-700'
              }`}>
                {isAutoSubmittedViolation
                  ? `Terminated (${submissionResult.violationCount} Violations)`
                  : submissionResult.violationCount === 0 
                  ? 'Clean (0 Infractions)' 
                  : `${submissionResult.violationCount} Violations Logged`}
              </span>
            </div>
          </div>

          {/* Infraction Audit Log if any exist */}
          {submissionResult.violationLog && submissionResult.violationLog.length > 0 && (
            <div className="p-4 bg-slate-50 rounded border border-slate-200 text-left space-y-2 font-mono">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 uppercase">
                <span>Security Infraction Log ({submissionResult.violationLog.length})</span>
                <span className="text-[10px] text-slate-400 font-normal">Recorded by Proctoring Protocol</span>
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1.5 divide-y divide-slate-200/60 text-[11px]">
                {submissionResult.violationLog.map((v, i) => (
                  <div key={i} className="pt-1.5 flex items-start justify-between gap-2 text-slate-700">
                    <div>
                      <span className="font-bold text-rose-600 uppercase text-[10px] mr-1.5 px-1 py-0.5 bg-rose-50 border border-rose-200 rounded">
                        {v.type}
                      </span>
                      <span>{v.description}</span>
                    </div>
                    <span className="text-[10px] text-slate-400 flex-shrink-0">
                      {new Date(v.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Scoring breakdown preview: Objective auto-scoring vs Manual evaluation */}
          <div className="p-4 bg-blue-50/50 rounded border border-blue-200 text-left space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold text-blue-950 uppercase tracking-wide">
                Part I Automated Score (MCQ):
              </span>
              <span className="text-sm font-mono font-bold text-blue-900 bg-white px-2 py-0.5 rounded border border-blue-200">
                {submissionResult.mcqScore} Points
              </span>
            </div>

            <div className="pt-2 border-t border-blue-200/70 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-slate-700 font-bold">Parts II & III (Identification & Essay):</span>
                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                  Manual Grading Pending
                </span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed font-mono">
                Identification items and qualitative essay responses are forwarded for manual scoring by <strong className="text-slate-800">{test.instructorName}</strong> based on institutional evaluation criteria.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-center gap-3">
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
              className="w-full sm:w-auto px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-mono font-bold uppercase tracking-wider rounded shadow-xs transition-colors cursor-pointer"
            >
              Take Another Assessment
            </button>
          </div>
          <p className="text-[11px] font-mono text-slate-400">
            Official examination record encrypted and submitted to institutional proctoring records.
          </p>
        </div>
      </div>
    );
  }

  // 3. Active Examination Terminal (Lockdown Mode)
  const activeQuestions = orderedQuestions.length > 0 ? orderedQuestions : test.questions;
  const currentQuestion = activeQuestions[currentQuestionIndex] || activeQuestions[0];
  const isLastQuestion = currentQuestionIndex === activeQuestions.length - 1;
  const answeredCount = Object.keys(responses).filter(k => (responses[k] || '').trim().length > 0).length;
  const progressPercent = Math.round((answeredCount / activeQuestions.length) * 100);

  return (
    <div className="fixed inset-0 z-40 h-[100dvh] w-screen overflow-y-auto overscroll-none bg-slate-50 text-slate-900 select-none pb-12">
      {/* Live Proctor Warning Banner from Instructor */}
      {instructorWarningBanner && (
        <div className="bg-rose-600 text-white px-4 py-3 border-b-2 border-rose-800 sticky top-0 z-50 shadow-md">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-200" />
              <div>
                <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-rose-100">
                  Live Proctor Notice • {instructorWarningBanner.instructorName}
                </div>
                <p className="text-sm font-bold leading-snug">{instructorWarningBanner.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setInstructorWarningBanner(null)}
              className="px-3 py-1.5 bg-white text-rose-700 hover:bg-rose-50 rounded text-xs font-mono font-bold uppercase tracking-wider shrink-0 cursor-pointer"
            >
              Acknowledge
            </button>
          </div>
        </div>
      )}

      {/* Lockdown Status Header Bar */}
      <div className="bg-slate-900 text-white px-4 py-2.5 border-b border-slate-800 sticky top-0 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Cadet & Test Info */}
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
            <div className="min-w-0">
              <span className="text-xs font-bold text-slate-100 block truncate">{test.title}</span>
              <p className="text-[11px] text-slate-400 font-mono truncate">
                {cadetName} ({cadetId}) • {section}
              </p>
            </div>
          </div>

          {/* Lockdown & Timer HUD */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {/* One-tap Fullscreen button if native fullscreen is supported but not currently engaged */}
            {!isNativeFullscreen && isDocumentFullscreenSupported() && (
              <button
                type="button"
                onClick={() => { void enterFullscreen(); }}
                className="px-2.5 py-1 rounded text-[10px] font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 border bg-blue-600 hover:bg-blue-500 text-white border-blue-500 transition-colors cursor-pointer"
                title="Engage full-screen mode"
              >
                <Maximize className="w-3.5 h-3.5" />
                <span>Fullscreen</span>
              </button>
            )}

            {/* Security Indicator */}
            <div className={`px-2.5 py-1 rounded text-[10px] font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 border ${
              violationCount === 0
                ? 'bg-emerald-950/80 text-emerald-400 border-emerald-800'
                : 'bg-rose-950/80 text-rose-400 border-rose-800 animate-pulse'
            }`}>
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {violationCount === 0
                  ? 'Lockdown Active'
                  : `Infractions: ${violationCount}/${test.lockdownStrictness === 'moderate' ? 5 : test.lockdownStrictness === 'relaxed' ? 99 : 3}`}
              </span>
            </div>

            {/* Countdown Timer */}
            <div className={`px-3 py-1 rounded text-xs font-mono font-bold flex items-center gap-1.5 border ${
              timeRemainingSeconds < 300
                ? 'bg-rose-600 text-white border-rose-700 animate-bounce'
                : 'bg-slate-800 text-blue-400 border-slate-700'
            }`}>
              <Clock className="w-3.5 h-3.5" />
              <span>{formatTime(timeRemainingSeconds)}</span>
            </div>

            {/* Submit Early Button */}
            <button
              onClick={() => setShowSubmitConfirmModal(true)}
              className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors cursor-pointer"
            >
              Finish & Submit
            </button>
          </div>
        </div>
      </div>

      {/* Tablet Immersive Fallback Notice (only when browser restricts OS Fullscreen API) */}
      {fullscreenFallbackNotice && !isNativeFullscreen && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-[11px] font-mono text-amber-900">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Maximize className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>{fullscreenFallbackNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setFullscreenFallbackNotice(null)}
              className="text-amber-700 hover:text-amber-950 p-0.5 cursor-pointer shrink-0"
              aria-label="Dismiss fullscreen notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Progress Bar */}
      <div className="w-full bg-slate-200 h-1">
        <div 
          className="bg-blue-600 h-1 transition-all duration-300"
          style={{ width: `${progressPercent}%` }}
        ></div>
      </div>

      {/* Main Examination Layout */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left / Center: Active Question Card */}
          <div className="lg:col-span-8 space-y-4">
            <div className="bg-white rounded-md p-6 sm:p-8 border border-slate-200 shadow-xs min-h-[480px] flex flex-col justify-between">
              <div>
                {/* Question Header */}
                <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 mb-6">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded bg-slate-900 text-white font-mono font-bold text-xs">
                      Question {currentQuestionIndex + 1} of {test.questions.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleFlag(currentQuestion.id)}
                      className={`flex items-center gap-1 text-xs font-mono font-bold uppercase tracking-wider px-2.5 py-1 rounded border transition-colors ${
                        flaggedQuestions[currentQuestion.id]
                          ? 'bg-amber-100 text-amber-900 border-amber-300'
                          : 'text-slate-500 hover:bg-slate-50 border-slate-200'
                      }`}
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>{flaggedQuestions[currentQuestion.id] ? 'Flagged' : 'Flag for Review'}</span>
                    </button>
                    <span className="text-xs font-mono font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded border border-blue-100">
                      {currentQuestion.points} Points
                    </span>
                  </div>
                </div>

                {/* Question Stem */}
                <div className="text-base sm:text-lg font-bold text-slate-800 leading-relaxed mb-6">
                  <MathRenderer text={currentQuestion.stem} />
                </div>

                {/* Question Format Interactive Inputs */}

                {/* 1. MCQ Radio Selection */}
                {currentQuestion.format === 'mcq' && currentQuestion.options && (
                  <div className="space-y-2.5">
                    {(test.shuffleChoices && choiceOrders[currentQuestion.id]?.length === currentQuestion.options.length
                      ? choiceOrders[currentQuestion.id]
                      : currentQuestion.options.map((_, i) => i)
                    ).map((origIdx, displayIdx) => {
                      const opt = currentQuestion.options![origIdx];
                      const displayLetter = String.fromCharCode(65 + displayIdx);
                      const canonicalLetter = String.fromCharCode(65 + origIdx);
                      const isSelected = responses[currentQuestion.id] === canonicalLetter;

                      return (
                        <div
                          key={origIdx}
                          onClick={() => handleRecordAnswer(currentQuestion.id, canonicalLetter)}
                          className={`p-3.5 rounded border text-sm flex items-center gap-3 cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-blue-50/70 border-blue-500 text-slate-900 font-medium'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <div className={`w-6 h-6 rounded flex items-center justify-center font-mono font-bold text-xs shrink-0 transition-colors ${
                            isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 border border-slate-200 text-slate-600'
                          }`}>
                            {displayLetter}
                          </div>
                          <span className="leading-snug">
                            <MathRenderer text={opt} inline />
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 2. Identification Text Input */}
                {currentQuestion.format === 'identification' && (
                  <div className="space-y-2">
                    <label className="block text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider">
                      Enter Concise Identification Answer:
                    </label>
                    <input
                      type="text"
                      value={responses[currentQuestion.id] || ''}
                      onChange={(e) => handleRecordAnswer(currentQuestion.id, e.target.value)}
                      placeholder="Type regulatory doctrine, terminology, or keyword..."
                      className="w-full text-sm font-mono font-bold bg-slate-50 border border-slate-200 rounded p-3 text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
                    />
                    <p className="text-[11px] text-slate-400 font-mono">
                      Answer is evaluated case-insensitively against authorized assessment keys.
                    </p>
                  </div>
                )}

                {/* 3. Essay Text Area */}
                {currentQuestion.format === 'essay' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
                      <span className="font-bold uppercase tracking-wider text-[10px]">Cadet Response Composition:</span>
                      <span>
                        {(responses[currentQuestion.id] || '').trim().split(/\s+/).filter(Boolean).length} Words
                      </span>
                    </div>
                    <textarea
                      rows={8}
                      value={responses[currentQuestion.id] || ''}
                      onChange={(e) => handleRecordAnswer(currentQuestion.id, e.target.value)}
                      placeholder="Compose your structured operational reasoning. Address statutory regulations, contingency procedures, and command decision matrices..."
                      className="w-full text-sm bg-slate-50 border border-slate-200 rounded p-4 text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500 leading-relaxed font-normal"
                    />
                    {currentQuestion.rubrics && currentQuestion.rubrics.length > 0 && (
                      <div className="p-3 bg-blue-50/50 rounded border border-blue-200 text-xs text-slate-700">
                        <span className="font-mono font-bold block mb-1 text-blue-900 uppercase tracking-wide text-[10px]">
                          Assessment Evaluation Rubric:
                        </span>
                        <ul className="list-disc list-inside space-y-0.5 text-slate-600">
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
              <div className="pt-6 border-t border-slate-200 flex items-center justify-between mt-8">
                <button
                  type="button"
                  disabled={currentQuestionIndex === 0}
                  onClick={() => setCurrentQuestionIndex(prev => Math.max(0, prev - 1))}
                  className="px-4 py-2 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Previous Item</span>
                </button>

                {isLastQuestion ? (
                  <button
                    type="button"
                    onClick={() => setShowSubmitConfirmModal(true)}
                    className="px-6 py-2 rounded bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                  >
                    <span>Final Review & Submit</span>
                    <Send className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCurrentQuestionIndex(prev => Math.min(test.questions.length - 1, prev + 1))}
                    className="px-5 py-2 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                  >
                    <span>Next Item</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Question Palette & Proctoring Status */}
          <div className="lg:col-span-4 space-y-4">
            {/* Question Palette Grouped by Exam Type */}
            <div className="bg-white rounded-md p-5 border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-1 h-4 bg-blue-600"></span>
                  <h4 className="text-xs font-mono font-bold text-slate-800 uppercase tracking-wider">
                    Question Palette
                  </h4>
                </div>
                <span className="text-xs font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">
                  {answeredCount}/{test.questions.length} Answered
                </span>
              </div>

              {/* Question Item Grid */}
              <div className="grid grid-cols-5 sm:grid-cols-6 gap-1.5 pt-1">
                {activeQuestions.map((q, idx) => {
                  const isCurrent = idx === currentQuestionIndex;
                  const isAnswered = !!(responses[q.id] && responses[q.id].trim().length > 0);
                  const isFlagged = !!flaggedQuestions[q.id];

                  let cellStyle = 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100';
                  if (isCurrent) {
                    cellStyle = 'bg-blue-600 text-white border-blue-700 font-bold ring-2 ring-blue-300';
                  } else if (isFlagged) {
                    cellStyle = 'bg-amber-100 text-amber-900 border-amber-300 font-bold';
                  } else if (isAnswered) {
                    cellStyle = 'bg-emerald-50 text-emerald-800 border-emerald-200 font-bold';
                  }

                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentQuestionIndex(idx)}
                      className={`h-9 rounded text-xs font-mono border flex items-center justify-center transition-all cursor-pointer ${cellStyle}`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              {/* Legend */}
              <div className="mt-3 pt-3 border-t border-slate-200 grid grid-cols-2 gap-2 text-[10px] font-mono text-slate-500 uppercase tracking-wider">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded bg-emerald-50 border border-emerald-300"></span>
                  <span>Answered</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded bg-amber-100 border border-amber-300"></span>
                  <span>Flagged</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded bg-slate-50 border border-slate-300"></span>
                  <span>Unanswered</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded bg-blue-600 border border-blue-700"></span>
                  <span>Current</span>
                </div>
              </div>
            </div>

            {/* Security Audit Trail Card */}
            <div className="bg-white rounded-md p-5 border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-1 h-4 bg-blue-600"></span>
                  <span className="text-xs font-mono font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-blue-600" />
                    Proctoring Audit Log
                  </span>
                </div>
                <span className="text-[10px] font-mono text-slate-400">
                  {violationLog.length} Events
                </span>
              </div>

              <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                {violationLog.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-2 font-mono">
                    No security infractions recorded. Lockdown active.
                  </p>
                ) : (
                  violationLog.map((v, vIdx) => (
                    <div 
                      key={vIdx}
                      className="p-2 rounded bg-rose-50 border border-rose-200 text-[11px] text-rose-950 font-mono space-y-0.5"
                    >
                      <div className="flex items-center justify-between font-bold text-rose-800">
                        <span>{v.type.toUpperCase()}</span>
                        <span>{new Date(v.timestamp).toLocaleTimeString()}</span>
                      </div>
                      <p>{v.description}</p>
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
        <div className="fixed inset-0 z-[9999] bg-slate-950/80 flex items-center justify-center p-4">
          <div className="bg-white rounded-md max-w-md w-full p-6 text-center space-y-4 border border-rose-500 shadow-lg animate-shake">
            <div className="w-10 h-10 rounded bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-800">
              Lockdown Infraction Warning
            </h3>
            <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed font-mono">
              {activeWarningModal}
            </p>
            <button
              type="button"
              onClick={() => setActiveWarningModal(null)}
              className="w-full py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-mono font-bold text-xs uppercase tracking-wider rounded shadow-xs transition-colors cursor-pointer"
            >
              I Acknowledge & Return to Assessment
            </button>
          </div>
        </div>
      )}

      {/* Fullscreen Resumption Overlay */}
      {showFullscreenOverlay && (
        <div className="fixed inset-0 z-50 bg-slate-950/95 flex items-center justify-center p-4">
          <div className="bg-white rounded-md max-w-md w-full p-6 text-center space-y-4 border border-amber-500 shadow-lg">
            <div className="w-10 h-10 rounded bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
              <Maximize className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-800">
              Fullscreen Interruption Detected
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed font-mono">
              Institutional proctoring regulations require full-screen execution. Please re-engage full-screen mode to resume your examination session.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={enterFullscreen}
                className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-mono font-bold text-xs uppercase tracking-wider rounded shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Maximize className="w-4 h-4" />
                <span>Resume Full-Screen Examination</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsFullscreen(true);
                  setShowFullscreenOverlay(false);
                }}
                className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-[11px] font-bold uppercase tracking-wider rounded transition-colors cursor-pointer"
              >
                Continue on Tablet / iPad
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auto-Submitting Enforcement Overlay */}
      {isSubmitting && (
        <div className="fixed inset-0 z-[10000] bg-slate-950/90 flex items-center justify-center p-4">
          <div className="bg-white rounded-md max-w-md w-full p-6 text-center space-y-4 border border-rose-500 shadow-2xl">
            <div className="w-14 h-14 rounded-full bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto animate-pulse">
              <ShieldAlert className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">
                {autoSubmittingReason ? 'Lockdown Enforcement Activated' : 'Securing Assessment Submission'}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed font-mono">
                {autoSubmittingReason || 'Transmitting and encrypting your examination responses with the institutional server...'}
              </p>
            </div>
            <div className="p-3 bg-rose-50/70 rounded border border-rose-200 text-[11px] font-mono text-rose-800 flex items-center justify-center gap-2">
              <div className="w-2 h-2 rounded-full bg-rose-600 animate-ping"></div>
              <span>Finalizing examination record & logging audit timestamp...</span>
            </div>
          </div>
        </div>
      )}

      {/* Final Submit Confirmation Modal */}
      {showSubmitConfirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-md max-w-md w-full p-6 space-y-4 shadow-lg border border-slate-200">
            <div className="flex items-center gap-2">
              <span className="w-1 h-5 bg-blue-600"></span>
              <h3 className="text-base font-bold text-slate-800">
                Confirm Final Assessment Submission
              </h3>
            </div>
            <div className="p-3 bg-slate-50 rounded border border-slate-200 text-xs font-mono space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Answered Questions:</span>
                <span className="font-bold text-emerald-700">{answeredCount} of {test.questions.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Unanswered Questions:</span>
                <span className="font-bold text-amber-600">{test.questions.length - answeredCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Flagged for Review:</span>
                <span className="font-bold text-amber-600">{Object.values(flaggedQuestions).filter(Boolean).length}</span>
              </div>
            </div>

            {answeredCount < test.questions.length ? (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded text-amber-900 text-xs font-mono space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  <span>Unanswered Items ({test.questions.length - answeredCount} remaining)</span>
                </div>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  You are allowed to submit now. Unanswered questions will receive zero points. Once submitted, your assessment cannot be reopened.
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed font-mono">
                All {test.questions.length} items have been completed. Once submitted, your responses are finalized and locked. Are you ready to submit your assessment?
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitConfirmModal(false)}
                className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors cursor-pointer"
              >
                Return to Questions
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => handleSubmitAssessment()}
                className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-mono font-bold uppercase tracking-wider rounded shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Submitting...' : 'Confirm & Submit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
