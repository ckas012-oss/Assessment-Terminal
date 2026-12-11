import React, { useState, useRef, useEffect } from 'react';
import QRCode from 'qrcode';
import { buildAssessmentPath, getPublicUrl } from '../utils/url';
import { 
  UploadCloud, 
  FileText, 
  Sparkles, 
  QrCode, 
  Copy, 
  Check, 
  ExternalLink, 
  RefreshCw, 
  ShieldAlert, 
  Layers, 
  BookOpen, 
  Clock, 
  Percent, 
  Sliders, 
  Award,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Trash2,
  Eye,
  AlertCircle,
  Download,
  Plus,
  Edit3,
  X,
  HelpCircle,
  CheckSquare,
  Square,
  Radio,
  Shuffle,
  Calendar
} from 'lucide-react';
import { BloomsLevel, QuestionFormat, DistributionMatrix, AssessmentTest, Question, InstructorSession, LiveProctorSession, LiveViolationAlert, sortQuestionsByExamType, isAssessmentExpired, formatExpirationDateTime } from '../types';
import { assessmentApi } from '../services/api';
import { defaultDistribution, sampleTests } from '../data/sampleTests';
import { parseDocumentFile, fileToBase64 } from '../utils/documentParser';
import { parseMoodleXML } from '../utils/moodleParser';
import { MathRenderer } from '../components/MathRenderer';
import { LatexQuickToolbar } from '../components/LatexQuickToolbar';
import { LiveMonitoringPanel } from '../components/LiveMonitoringPanel';

interface InstructorPortalProps {
  onNavigateToAssessment: (testIdOrCode: string) => void;
  onNavigateToResults: (testId?: string) => void;
  instructorSession?: InstructorSession | null;
  liveSessions?: LiveProctorSession[];
  liveAlerts?: LiveViolationAlert[];
  proctorWsConnected?: boolean;
  alertSoundEnabled?: boolean;
  highlightedSessionId?: string | null;
  requestedTab?: 'create' | 'preview' | 'bank' | 'monitor' | null;
  onClearRequestedTab?: () => void;
  onToggleAlertSound?: () => void;
  onAcknowledgeAlert?: (alertId: string) => void;
  onAcknowledgeAllAlerts?: () => void;
  onWarnCadet?: (sessionId: string, message: string) => void;
  onTerminateSession?: (sessionId: string, reason: string) => void;
  onClearFinishedSessions?: () => void;
}

const BLOOM_DETAILS: Record<BloomsLevel, { label: string; color: string; desc: string }> = {
  remembering: {
    label: '1. Remembering',
    color: 'bg-sky-100 text-sky-800 border-sky-300',
    desc: 'Recall facts and basic concepts (Define, list, state, name)'
  },
  understanding: {
    label: '2. Understanding',
    color: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    desc: 'Explain ideas or concepts (Classify, describe, explain, identify)'
  },
  applying: {
    label: '3. Applying',
    color: 'bg-amber-100 text-amber-800 border-amber-300',
    desc: 'Use information in practical situations (Execute, solve, implement)'
  },
  analyzing: {
    label: '4. Analyzing',
    color: 'bg-orange-100 text-orange-800 border-orange-300',
    desc: 'Draw connections among ideas (Differentiate, organize, relate)'
  },
  evaluating: {
    label: '5. Evaluating',
    color: 'bg-rose-100 text-rose-800 border-rose-300',
    desc: 'Justify a stance or tactical decision (Appraise, defend, judge)'
  },
  creating: {
    label: '6. Creating',
    color: 'bg-purple-100 text-purple-800 border-purple-300',
    desc: 'Produce new or original work (Design, formulate, construct)'
  }
};

export const InstructorPortal: React.FC<InstructorPortalProps> = ({
  onNavigateToAssessment,
  onNavigateToResults,
  instructorSession,
  liveSessions = [],
  liveAlerts = [],
  proctorWsConnected = false,
  alertSoundEnabled = true,
  highlightedSessionId = null,
  requestedTab = null,
  onClearRequestedTab,
  onToggleAlertSound,
  onAcknowledgeAlert,
  onAcknowledgeAllAlerts,
  onWarnCadet,
  onTerminateSession,
  onClearFinishedSessions,
}) => {
  // Test Parameters
  const [title, setTitle] = useState('');
  const [subjectCode, setSubjectCode] = useState('');
  const [instructorName, setInstructorName] = useState('');
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(45);
  const [passingPercentage, setPassingPercentage] = useState(75);
  const [lockdownStrictness, setLockdownStrictness] = useState<'strict' | 'moderate' | 'relaxed'>('strict');
  const [instructions, setInstructions] = useState('Full-screen mode is strictly enforced. Any window-blur, tab-switch, right-click, or copy-paste event is permanently logged. Three infractions trigger automatic submission.');

  // Reference Material State
  const [referenceFile, setReferenceFile] = useState<{ name: string; size: string; type: string } | null>(null);
  const [referenceFileBase64, setReferenceFileBase64] = useState<string>('');
  const [referenceText, setReferenceText] = useState<string>('');
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [parsingError, setParsingError] = useState<string | null>(null);
  const [extractionStats, setExtractionStats] = useState<{ words: number; chars: number } | null>(null);
  const [showReferencePreview, setShowReferencePreview] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Question Distribution Matrix
  const [distribution, setDistribution] = useState<DistributionMatrix>(defaultDistribution);

  // Generation & Output State
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedTest, setGeneratedTest] = useState<AssessmentTest | null>(null);
  const generatedTestRef = useRef<AssessmentTest | null>(null);
  const qrRequestIdRef = useRef<number>(0);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [activeTab, setActiveTab] = useState<'create' | 'preview' | 'bank' | 'monitor'>('create');

  useEffect(() => {
    if (requestedTab) {
      setActiveTab(requestedTab);
      onClearRequestedTab?.();
    }
  }, [requestedTab, onClearRequestedTab]);

  const activeExamineeCount = liveSessions.filter((s) => s.status === 'active' || s.status === 'flagged').length;
  const unackViolationCount = liveAlerts.filter((a) => !a.acknowledged).length;
  const [generationStepText, setGenerationStepText] = useState('');
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleChoices, setShuffleChoices] = useState(false);
  const [expirationDate, setExpirationDate] = useState('');
  const [expirationTime, setExpirationTime] = useState('');
  const [editExpDate, setEditExpDate] = useState('');
  const [editExpTime, setEditExpTime] = useState('');
  const [savingExpiration, setSavingExpiration] = useState(false);
  const [expirationSavedNotice, setExpirationSavedNotice] = useState(false);
  const [collapsedTopics, setCollapsedTopics] = useState<Record<string, boolean>>({});

  const buildExpirationIso = (dateStr: string, timeStr: string): string | undefined => {
    const cleanDate = dateStr.trim();
    const cleanTime = timeStr.trim();
    if (!cleanDate && !cleanTime) return undefined;
    const now = new Date();
    const fallbackDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const resolvedDate = cleanDate || fallbackDate;
    const resolvedTime = cleanTime || '23:59';
    const parsed = new Date(`${resolvedDate}T${resolvedTime}`);
    if (Number.isNaN(parsed.getTime())) return undefined;
    return parsed.toISOString();
  };

  const splitIsoToLocalDateTime = (iso?: string): { date: string; time: string } => {
    if (!iso) return { date: '', time: '' };
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return { date: '', time: '' };
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return { date, time };
  };

  useEffect(() => {
    const { date, time } = splitIsoToLocalDateTime(generatedTest?.expiresAt);
    setEditExpDate(date);
    setEditExpTime(time);
    setExpirationSavedNotice(false);
  }, [generatedTest?.id, generatedTest?.expiresAt]);

  const handleUpdateGeneratedTestExpiration = async (clear = false) => {
    if (!generatedTest) return;
    setSavingExpiration(true);
    try {
      const nextExpiresAt = clear ? undefined : buildExpirationIso(editExpDate, editExpTime);
      const updatedTest: AssessmentTest = { ...generatedTest };
      if (nextExpiresAt) {
        updatedTest.expiresAt = nextExpiresAt;
      } else {
        delete updatedTest.expiresAt;
      }

      await assessmentApi.saveTest(updatedTest);
      generatedTestRef.current = updatedTest;
      setGeneratedTest(updatedTest);
      setPublishedAssessments(prev => prev.map(t => (t.id === updatedTest.id ? updatedTest : t)));
      if (clear) {
        setEditExpDate('');
        setEditExpTime('');
      }
      setExpirationSavedNotice(true);
      setTimeout(() => setExpirationSavedNotice(false), 2500);
    } catch (e) {
      console.warn('Failed to update assessment expiration', e);
    } finally {
      setSavingExpiration(false);
    }
  };
  const toggleTopicCollapse = (topic: string) => {
    setCollapsedTopics(prev => ({ ...prev, [topic]: !prev[topic] }));
  };

  // Question Bank State
  const [questionBank, setQuestionBank] = useState<Record<string, Question[]>>(() => {
    try {
      const saved = localStorage.getItem(`cadet_eval_question_bank_${instructorSession?.email}`);
      if (saved !== null) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.warn('Failed to load question bank from localStorage', e);
    }
    // Default initial question bank
    const defaultBank: Record<string, Question[]> = {};
    if (sampleTests && sampleTests.length > 0) {
      sampleTests.forEach(test => {
        const cat = test.subjectCode ? `${test.subjectCode} - ${test.title}` : test.title;
        defaultBank[cat] = test.questions || [];
      });
    }
    return defaultBank;
  });

  useEffect(() => {
    try {
      if (instructorSession?.email) {
        localStorage.setItem(`cadet_eval_question_bank_${instructorSession.email}`, JSON.stringify(questionBank));
      }
    } catch (e) {
      console.warn('Failed to save question bank to localStorage', e);
    }
  }, [questionBank]);

  // Published Assessments State & Management
  const [publishedAssessments, setPublishedAssessments] = useState<AssessmentTest[]>([]);
  const [loadingPublished, setLoadingPublished] = useState(false);
  const [testToDelete, setTestToDelete] = useState<AssessmentTest | null>(null);
  const [isDeletingTest, setIsDeletingTest] = useState(false);

  const buildAssessmentUrl = (test: AssessmentTest) => {
    return getPublicUrl(buildAssessmentPath(test));
  };

  // Always keep QR code strictly synchronized with the currently selected generatedTest
  useEffect(() => {
    if (!generatedTest) {
      setQrCodeDataUrl('');
      return;
    }
    let cancelled = false;
    const reqId = ++qrRequestIdRef.current;
    const targetAssessmentUrl = buildAssessmentUrl(generatedTest);
    void assessmentApi.syncTestToServer(generatedTest);

    QRCode.toDataURL(targetAssessmentUrl, {
      width: 360,
      margin: 3,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' }
    })
      .then((qr) => {
        if (!cancelled && reqId === qrRequestIdRef.current) {
          setQrCodeDataUrl(qr);
        }
      })
      .catch((e) => {
        console.warn('QR generation error:', e);
      });

    return () => {
      cancelled = true;
    };
  }, [generatedTest?.id, generatedTest?.accessCode]);

  const fetchPublishedAssessments = async (preserveCurrent = false) => {
    try {
      setLoadingPublished(true);
      const list = await assessmentApi.getTests(instructorSession?.email);
      setPublishedAssessments(list);
      if (list.length > 0 && !preserveCurrent && !generatedTestRef.current) {
        await selectActiveAssessment(list[0]);
      }
    } catch (e) {
      console.warn('Failed to load published assessments', e);
    } finally {
      setLoadingPublished(false);
    }
  };

  useEffect(() => {
    fetchPublishedAssessments();
  }, []);

  const selectActiveAssessment = async (test: AssessmentTest) => {
    generatedTestRef.current = test;
    setGeneratedTest(test);
    // Ensure the quiz exists on the backend server so mobile QR scans and manual access codes resolve immediately
    await assessmentApi.syncTestToServer(test);
  };

  const handleDeletePublishedTest = async () => {
    if (!testToDelete) return;
    setIsDeletingTest(true);
    try {
      await assessmentApi.deleteTest(testToDelete.id);
      const updated = publishedAssessments.filter(t => t.id !== testToDelete.id);
      setPublishedAssessments(updated);

      if (generatedTest?.id === testToDelete.id) {
        if (updated.length > 0) {
          selectActiveAssessment(updated[0]);
        } else {
          generatedTestRef.current = null;
          setGeneratedTest(null);
          setQrCodeDataUrl('');
          setActiveTab('create');
        }
      }
      setTestToDelete(null);
    } catch (e) {
      console.error('Failed to delete test', e);
      alert('Failed to delete assessment. Please try again.');
    } finally {
      setIsDeletingTest(false);
    }
  };

  // Topic Management State
  const [isAddingTopic, setIsAddingTopic] = useState(false);
  const [newTopicTitle, setNewTopicTitle] = useState('');
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [editingTopicName, setEditingTopicName] = useState('');
  const [deleteTopicModal, setDeleteTopicModal] = useState<{ isOpen: boolean; topic: string }>({ isOpen: false, topic: '' });
  const [xmlIsDragging, setXmlIsDragging] = useState(false);

  // Quiz Generator State (Selecting Topics from Bank)
  const [selectedBankTopics, setSelectedBankTopics] = useState<string[]>([]);
  const [topicRandomCounts, setTopicRandomCounts] = useState<Record<string, string>>({});
  const [quizQuestionLimit, setQuizQuestionLimit] = useState<number>(0); // 0 = all questions
  const [showAiReferenceSection, setShowAiReferenceSection] = useState(false);

  const getEffectiveTopicItemCount = (topic: string, availableCount: number): number => {
    if (availableCount <= 0) return 0;
    const raw = topicRandomCounts[topic];
    if (raw === undefined || raw.trim() === '') return availableCount;
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed <= 0) return 0;
    return Math.min(parsed, availableCount);
  };

  // Auto-sync selectedBankTopics with available topic keys if empty
  useEffect(() => {
    const keys = Object.keys(questionBank);
    if (keys.length > 0 && selectedBankTopics.length === 0) {
      setSelectedBankTopics(keys);
    }
  }, [questionBank]);

  // Question Editor Modal State
  const [questionModal, setQuestionModal] = useState<{
    isOpen: boolean;
    topic: string;
    editIndex: number | null;
    stem: string;
    format: QuestionFormat;
    bloomLevel: BloomsLevel;
    points: number;
    options: string[];
    correctAnswer: string;
    explanation: string;
    sampleAnswer: string;
  }>({
    isOpen: false,
    topic: '',
    editIndex: null,
    stem: '',
    format: 'mcq',
    bloomLevel: 'remembering',
    points: 2,
    options: ['', '', '', ''],
    correctAnswer: 'A',
    explanation: '',
    sampleAnswer: ''
  });
  const [modalChoiceTarget, setModalChoiceTarget] = useState<number>(0);

  // Matrix cell count update
  const updateCount = (level: BloomsLevel, format: QuestionFormat, delta: number) => {
    setDistribution(prev => {
      const current = prev[level][format] || 0;
      const nextVal = Math.max(0, current + delta);
      return {
        ...prev,
        [level]: {
          ...prev[level],
          [format]: nextVal
        }
      };
    });
  };

  // Matrix totals
  const totalMcq = (Object.values(distribution) as Array<Record<QuestionFormat, number>>).reduce((acc: number, row) => acc + (row.mcq || 0), 0);
  const totalIdent = (Object.values(distribution) as Array<Record<QuestionFormat, number>>).reduce((acc: number, row) => acc + (row.identification || 0), 0);
  const totalEssay = (Object.values(distribution) as Array<Record<QuestionFormat, number>>).reduce((acc: number, row) => acc + (row.essay || 0), 0);
  const totalQuestions = totalMcq + totalIdent + totalEssay;
  const estimatedPoints = (totalMcq * 2) + (totalIdent * 3) + (totalEssay * 10);

  // Document File Processor
  const processUploadedFile = async (file: File) => {
    setIsUploading(true);
    setParsingError(null);
    const fileName = file.name;
    const fileSize = `${(file.size / 1024).toFixed(1)} KB`;
    const extension = fileName.split('.').pop()?.toLowerCase();

    setReferenceFile({
      name: fileName,
      size: fileSize,
      type: file.type || extension || 'document'
    });

    try {
      try {
        const b64 = await fileToBase64(file);
        setReferenceFileBase64(b64);
      } catch (b64Err) {
        console.warn('Base64 encoding warning:', b64Err);
      }

      const parseResult = await parseDocumentFile(file);

      if (parseResult.success && parseResult.text && parseResult.text.trim().length > 0) {
        setReferenceText(parseResult.text);
        setExtractionStats({
          words: parseResult.wordCount,
          chars: parseResult.charCount
        });
        setParsingError(null);

        if (!title) {
          const cleanName = fileName.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ');
          setTitle(`${cleanName.charAt(0).toUpperCase() + cleanName.slice(1)} Assessment`);
        }
      } else {
        throw new Error(parseResult.error || 'Failed to extract text from document');
      }
    } catch (err: any) {
      console.error('File parsing error:', err);
      setParsingError(err?.message || 'Unable to parse document format.');
      try {
        const rawText = await file.text();
        if (rawText && rawText.length > 50 && !rawText.startsWith('%PDF')) {
          setReferenceText(rawText);
        }
      } catch {
        // ignore
      }
    } finally {
      setIsUploading(false);
      setShowReferencePreview(true);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processUploadedFile(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      await processUploadedFile(files[0]);
    }
  };

  // Matrix Presets
  const applyPreset = (preset: 'balanced' | 'rigorous' | 'recall') => {
    if (preset === 'balanced') {
      setDistribution({
        remembering: { mcq: 2, identification: 1, essay: 0 },
        understanding: { mcq: 2, identification: 1, essay: 0 },
        applying: { mcq: 2, identification: 1, essay: 1 },
        analyzing: { mcq: 1, identification: 0, essay: 1 },
        evaluating: { mcq: 1, identification: 0, essay: 1 },
        creating: { mcq: 0, identification: 0, essay: 1 }
      });
    } else if (preset === 'rigorous') {
      setDistribution({
        remembering: { mcq: 1, identification: 0, essay: 0 },
        understanding: { mcq: 1, identification: 1, essay: 0 },
        applying: { mcq: 1, identification: 1, essay: 1 },
        analyzing: { mcq: 1, identification: 0, essay: 1 },
        evaluating: { mcq: 0, identification: 0, essay: 2 },
        creating: { mcq: 0, identification: 0, essay: 1 }
      });
    } else {
      setDistribution({
        remembering: { mcq: 4, identification: 2, essay: 0 },
        understanding: { mcq: 3, identification: 2, essay: 0 },
        applying: { mcq: 2, identification: 1, essay: 0 },
        analyzing: { mcq: 1, identification: 0, essay: 0 },
        evaluating: { mcq: 0, identification: 0, essay: 0 },
        creating: { mcq: 0, identification: 0, essay: 0 }
      });
    }
  };

  // Create Quiz from Selected Question Bank Topics
  const handleCreateQuizFromSelectedTopics = async () => {
    if (selectedBankTopics.length === 0) {
      alert('Please select at least one topic from the Question Bank.');
      return;
    }

    let questionPool: Question[] = [];
    selectedBankTopics.forEach(topic => {
      const topicQuestions = questionBank[topic] || [];
      if (topicQuestions.length === 0) return;

      const rawCount = topicRandomCounts[topic];
      const hasPerTopicCount = rawCount !== undefined && rawCount.trim() !== '';

      if (hasPerTopicCount) {
        const requestedCount = parseInt(rawCount, 10);
        if (Number.isNaN(requestedCount) || requestedCount <= 0) {
          return;
        }
        const shuffledTopic = [...topicQuestions];
        for (let i = shuffledTopic.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffledTopic[i], shuffledTopic[j]] = [shuffledTopic[j], shuffledTopic[i]];
        }
        questionPool = [...questionPool, ...shuffledTopic.slice(0, Math.min(requestedCount, shuffledTopic.length))];
      } else {
        questionPool = [...questionPool, ...topicQuestions];
      }
    });

    if (questionPool.length === 0) {
      alert('No questions were selected. Please check that the selected topic(s) contain questions and have at least 1 randomized item set.');
      return;
    }

    let finalQuestions = [...questionPool];
    if (quizQuestionLimit > 0 && quizQuestionLimit < questionPool.length) {
      // Shuffle & limit
      const shuffled = [...questionPool];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      finalQuestions = shuffled.slice(0, quizQuestionLimit);
    }
    finalQuestions = sortQuestionsByExamType(finalQuestions);

    const quizTitle = title.trim() || (selectedBankTopics.length === 1 
      ? `${selectedBankTopics[0]} Quiz` 
      : `Question Bank Quiz (${selectedBankTopics.length} Topics)`);
    const quizSubjectCode = subjectCode.trim() || 'GEN-101';
    const accessCode = `CADET-${Math.floor(1000 + Math.random() * 9000)}`;
    const totalPoints = finalQuestions.reduce((sum, q) => sum + (q.points || 2), 0);

    const expiresAt = buildExpirationIso(expirationDate, expirationTime);

    const testPayload: AssessmentTest = {
      id: `test-${Date.now().toString(36)}`,
      accessCode,
      title: quizTitle,
      subjectCode: quizSubjectCode,
      instructorName: instructorName || 'Capt. Instructor',
      instructorId: instructorSession?.email,
      timeLimitMinutes: timeLimitMinutes || 45,
      passingPercentage: passingPercentage || 75,
      lockdownStrictness: lockdownStrictness || 'strict',
      maxAttempts: maxAttempts || 1,
      shuffleQuestions,
      shuffleChoices,
      instructions: instructions || 'Quiz generated from Question Bank.',
      distribution: defaultDistribution,
      questions: finalQuestions,
      totalPoints,
      createdAt: new Date().toISOString(),
      ...(expiresAt ? { expiresAt } : {}),
      status: 'active',
      generationSource: 'algorithmic'
    };

    try {
      await assessmentApi.saveTest(testPayload);
    } catch (e) {
      console.warn('Saved quiz to local state.', e);
    }

    await selectActiveAssessment(testPayload);
    void fetchPublishedAssessments(true);
    setActiveTab('preview');
  };

  // AI Document Test Generation
  const handleGenerateTest = async () => {
    if (totalQuestions === 0) {
      alert('Please specify at least one question in the Bloom’s Taxonomy distribution matrix.');
      return;
    }

    if (!referenceText || referenceText.trim().length < 20) {
      alert('Please upload a reference document or enter syllabus text before generating AI questions.');
      return;
    }

    setIsGenerating(true);
    setGenerationStepText('Grounding test synthesis strictly on uploaded reference material...');

    try {
      const stepTimer1 = setTimeout(() => setGenerationStepText('Generating Bloom’s aligned questions, options, and distractors...'), 1200);
      const stepTimer2 = setTimeout(() => setGenerationStepText('Formulating Identification terms and Essay rubrics...'), 2400);

      const result = await assessmentApi.generateTest({
        title: title || 'AI Generated Assessment',
        subjectCode: subjectCode || 'GEN-101',
        instructorName,
        instructorId: instructorSession?.email,
        timeLimitMinutes,
        passingPercentage,
        lockdownStrictness,
        maxAttempts,
        shuffleQuestions,
        shuffleChoices,
        expiresAt: buildExpirationIso(expirationDate, expirationTime),
        instructions,
        referenceMaterialName: referenceFile?.name,
        referenceText,
        fileBase64: referenceFileBase64 || undefined,
        fileName: referenceFile?.name,
        mimeType: referenceFile?.type,
        distribution
      });

      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);

      if (result.success && result.test) {
        // Automatically save generated questions to Question Bank
        const categoryName = result.test.subjectCode 
          ? `${result.test.subjectCode} - ${result.test.title}`
          : result.test.title || 'General Assessment';

        if (result.test.questions && result.test.questions.length > 0) {
          const genQuestions = result.test.questions;
          setQuestionBank(prev => {
            const existing = prev[categoryName] || [];
            const existingStems = new Set(existing.map(q => q.stem));
            const filteredNew = genQuestions.filter(q => !existingStems.has(q.stem));
            return {
              ...prev,
              [categoryName]: [...existing, ...filteredNew]
            };
          });
        }

        await selectActiveAssessment(result.test);
        void fetchPublishedAssessments(true);
        setActiveTab('preview');
      } else {
        alert(result.error || 'Failed to generate test');
      }
    } catch (err: any) {
      alert('Error during test generation: ' + (err.message || 'Unknown error'));
    } finally {
      setIsGenerating(false);
      setGenerationStepText('');
    }
  };

  const getAssessmentUrl = () => {
    if (!generatedTest) return '';
    return buildAssessmentUrl(generatedTest);
  };

  const handleCopyLink = () => {
    const url = getAssessmentUrl();
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const downloadQrCode = () => {
    if (!qrCodeDataUrl) return;
    const a = document.createElement('a');
    a.href = qrCodeDataUrl;
    a.download = `CadetEval_QR_${generatedTest?.accessCode || 'Test'}.png`;
    a.click();
  };

  // Moodle XML Import with Drag and Drop Support
  const processMoodleXmlFile = (file: File) => {
    if (!file) return;

    const fileName = file.name || 'imported_questions.xml';
    const isXml = fileName.toLowerCase().endsWith('.xml') ||
                  file.type.toLowerCase().includes('xml') ||
                  file.type === 'text/plain' ||
                  file.type === '';

    if (!isXml) {
      alert('Invalid file format. Please upload a valid Moodle XML file (.xml).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        if (!content || !content.trim()) {
          alert('The uploaded XML file is empty.');
          return;
        }

        const questions = parseMoodleXML(content);
        if (questions && questions.length > 0) {
          const topicName = fileName.replace(/\.xml$/i, '').trim() || 'Imported XML Bank';
          setQuestionBank(prev => ({
            ...prev,
            [topicName]: [...(prev[topicName] || []), ...questions]
          }));
          setSelectedBankTopics(prev => prev.includes(topicName) ? prev : [...prev, topicName]);
          alert(`Successfully imported ${questions.length} question(s) from "${fileName}" into topic "${topicName}".`);
        } else {
          alert('No valid questions could be extracted from this XML file. Please ensure it is a valid Moodle XML format containing <question> elements.');
        }
      } catch (err: any) {
        console.error('Failed to parse Moodle XML', err);
        alert('Failed to parse the XML file: ' + (err?.message || 'Invalid format'));
      }
    };
    reader.onerror = () => {
      alert('Error reading file from disk.');
    };
    reader.readAsText(file);
  };

  const handleImportMoodleXML = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processMoodleXmlFile(file);
    e.target.value = '';
  };

  const handleXmlDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!xmlIsDragging) setXmlIsDragging(true);
  };

  const handleXmlDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setXmlIsDragging(false);
  };

  const handleXmlDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setXmlIsDragging(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      processMoodleXmlFile(files[0]);
    }
  };

  // Create single test from one topic in bank
  const handleCreateTestFromBank = async (topic: string, questions: Question[]) => {
    const fallbackId = `test-${Date.now().toString(36)}`;
    const accessCode = `CADET-${Math.floor(1000 + Math.random() * 9000)}`;
    const totalPoints = questions.reduce((sum, q) => sum + (q.points || 2), 0);

    const expiresAt = buildExpirationIso(expirationDate, expirationTime);

    const testPayload: AssessmentTest = {
      id: fallbackId,
      accessCode,
      title: `${topic} - Quiz`,
      subjectCode: 'GEN-101',
      instructorName: instructorName || 'Instructor',
      instructorId: instructorSession?.email,
      timeLimitMinutes: 45,
      passingPercentage: 75,
      lockdownStrictness: 'strict',
      shuffleQuestions,
      shuffleChoices,
      instructions: 'Assessment generated from Question Bank.',
      distribution: defaultDistribution,
      questions: questions,
      totalPoints,
      createdAt: new Date().toISOString(),
      ...(expiresAt ? { expiresAt } : {}),
      status: 'active'
    };

    try {
      await assessmentApi.saveTest(testPayload);
    } catch (e) {
      console.warn('Saved test locally.', e);
    }
    await selectActiveAssessment(testPayload);
    void fetchPublishedAssessments(true);
    setActiveTab('preview');
  };

  // --- Topic Management Handlers ---
  const handleAddTopic = () => {
    const trimmed = newTopicTitle.trim();
    if (!trimmed) {
      alert('Please enter a topic title.');
      return;
    }
    if (questionBank[trimmed]) {
      alert('A topic with this title already exists.');
      return;
    }
    setQuestionBank(prev => ({
      ...prev,
      [trimmed]: []
    }));
    setSelectedBankTopics(prev => [...prev, trimmed]);
    setNewTopicTitle('');
    setIsAddingTopic(false);
  };

  const handleRenameTopic = (oldTopic: string) => {
    const trimmed = editingTopicName.trim();
    if (!trimmed || trimmed === oldTopic) {
      setEditingTopicId(null);
      return;
    }
    if (questionBank[trimmed]) {
      alert('A topic with this name already exists.');
      return;
    }
    setQuestionBank(prev => {
      const newBank = { ...prev };
      newBank[trimmed] = newBank[oldTopic] || [];
      delete newBank[oldTopic];
      return newBank;
    });
    setSelectedBankTopics(prev => prev.map(t => t === oldTopic ? trimmed : t));
    setTopicRandomCounts(prev => {
      if (!(oldTopic in prev)) return prev;
      const next = { ...prev };
      next[trimmed] = next[oldTopic];
      delete next[oldTopic];
      return next;
    });
    setEditingTopicId(null);
  };

  const handleOpenDeleteTopicModal = (topic: string) => {
    setDeleteTopicModal({ isOpen: true, topic });
  };

  const handleConfirmDeleteTopic = () => {
    const topic = deleteTopicModal.topic;
    if (!topic) return;
    setQuestionBank(prev => {
      const newBank = { ...prev };
      delete newBank[topic];
      return newBank;
    });
    setSelectedBankTopics(prev => prev.filter(t => t !== topic));
    setTopicRandomCounts(prev => {
      if (!(topic in prev)) return prev;
      const next = { ...prev };
      delete next[topic];
      return next;
    });
    setDeleteTopicModal({ isOpen: false, topic: '' });
  };

  // --- Question Modal Handlers ---
  const handleOpenAddQuestionModal = (topic: string) => {
    setQuestionModal({
      isOpen: true,
      topic,
      editIndex: null,
      stem: '',
      format: 'mcq',
      bloomLevel: 'remembering',
      points: 2,
      options: ['', '', '', ''],
      correctAnswer: 'A',
      explanation: '',
      sampleAnswer: ''
    });
  };

  const handleOpenEditQuestionModal = (topic: string, index: number, q: Question) => {
    const opts = q.options && q.options.length === 4 ? [...q.options] : ['', '', '', ''];
    setQuestionModal({
      isOpen: true,
      topic,
      editIndex: index,
      stem: q.stem || '',
      format: q.format || 'mcq',
      bloomLevel: q.bloomLevel || 'remembering',
      points: q.points || 2,
      options: opts,
      correctAnswer: q.correctAnswer || 'A',
      explanation: q.explanation || '',
      sampleAnswer: q.sampleAnswer || ''
    });
  };

  const handleSaveQuestionModal = () => {
    if (!questionModal.stem.trim()) {
      alert('Please enter a question stem.');
      return;
    }

    const { topic, editIndex, stem, format, bloomLevel, points, options, correctAnswer, explanation, sampleAnswer } = questionModal;

    const newQ: Question = {
      id: editIndex !== null && questionBank[topic]?.[editIndex]?.id 
        ? questionBank[topic][editIndex].id 
        : `q-${Date.now().toString(36)}-${Math.floor(Math.random()*1000)}`,
      stem: stem.trim(),
      format,
      bloomLevel,
      points: Number(points) || 2,
      options: format === 'mcq' ? options : undefined,
      correctAnswer: format !== 'essay' ? correctAnswer : undefined,
      explanation: explanation.trim() || undefined,
      sampleAnswer: format === 'essay' ? sampleAnswer.trim() : undefined,
      rubrics: format === 'essay' && sampleAnswer.trim() ? ['Graded on accuracy of model response'] : undefined
    };

    setQuestionBank(prev => {
      const list = [...(prev[topic] || [])];
      if (editIndex !== null && editIndex >= 0 && editIndex < list.length) {
        list[editIndex] = newQ;
      } else {
        list.push(newQ);
      }
      return {
        ...prev,
        [topic]: list
      };
    });

    setQuestionModal(prev => ({ ...prev, isOpen: false }));
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 font-sans">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div></div>

        {/* Navigation / Action controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {generatedTest && (
            <button
              onClick={() => setActiveTab('preview')}
              className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded border flex items-center gap-2 shadow-xs transition-all cursor-pointer ${
                activeTab === 'preview' ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <QrCode className={`w-3.5 h-3.5 ${activeTab === 'preview' ? 'text-white' : 'text-blue-600'}`} />
              <span>View Active Quiz & QR</span>
            </button>
          )}

          {/* Quiz Generator Button (Replaces "Generate") */}
          <button
            onClick={() => setActiveTab('create')}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded border flex items-center gap-2 shadow-xs transition-all cursor-pointer ${
              activeTab === 'create' ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
            }`}
          >
            <Sparkles className={`w-3.5 h-3.5 ${activeTab === 'create' ? 'text-white' : 'text-blue-600'}`} />
            <span>Quiz Generator</span>
          </button>

          <button
            onClick={() => setActiveTab('bank')}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded border flex items-center gap-2 shadow-xs transition-all cursor-pointer ${
              activeTab === 'bank' ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
            }`}
          >
            <Layers className={`w-3.5 h-3.5 ${activeTab === 'bank' ? 'text-white' : 'text-slate-600'}`} />
            <span>Question Bank</span>
          </button>

          <button
            onClick={() => setActiveTab('monitor')}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded border flex items-center gap-2 shadow-xs transition-all cursor-pointer ${
              activeTab === 'monitor'
                ? 'bg-slate-900 text-white border-slate-900'
                : unackViolationCount > 0
                ? 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-300'
                : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
            }`}
          >
            <Radio className={`w-3.5 h-3.5 ${
              activeTab === 'monitor'
                ? 'text-emerald-400 animate-pulse'
                : unackViolationCount > 0
                ? 'text-rose-600 animate-pulse'
                : 'text-emerald-600'
            }`} />
            <span>Live Monitor</span>
            {(unackViolationCount > 0 || activeExamineeCount > 0) && (
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-black ${
                unackViolationCount > 0
                  ? 'bg-rose-600 text-white'
                  : activeTab === 'monitor'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-emerald-100 text-emerald-800'
              }`}>
                {unackViolationCount > 0 ? `${unackViolationCount}!` : activeExamineeCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Main Views */}
      {activeTab === 'create' ? (
        /* QUIZ GENERATOR SCREEN */
        <div className="mt-8 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Topic Selector from Question Bank */}
            <div className="lg:col-span-7 space-y-6">
              {/* Card 1: Select Question Bank Topics */}
              <div className="bg-white rounded-md p-6 border border-slate-200 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="w-1 h-5 bg-blue-600"></span>
                      <h2 className="font-bold text-slate-800 text-base flex items-center gap-2">
                        <Layers className="w-4 h-4 text-blue-600" />
                        1. Select Question Bank Topics
                      </h2>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Select topics from your question bank and optionally set how many randomized items to draw from each topic.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedBankTopics(Object.keys(questionBank))}
                      className="text-[11px] font-mono font-bold text-blue-700 hover:text-blue-800 bg-blue-50 px-2.5 py-1 rounded border border-blue-200 transition-colors"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedBankTopics([])}
                      className="text-[11px] font-mono font-bold text-slate-600 hover:text-slate-800 bg-slate-100 px-2.5 py-1 rounded border border-slate-200 transition-colors"
                    >
                      Deselect All
                    </button>
                  </div>
                </div>

                {Object.keys(questionBank).length === 0 ? (
                  <div className="p-8 text-center border-2 border-dashed border-slate-200 rounded">
                    <p className="text-sm font-medium text-slate-600">Your Question Bank is currently empty.</p>
                    <p className="text-xs text-slate-400 mt-1">Go to the Question Bank tab to add topics & questions, or upload a reference file below.</p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('bank')}
                      className="mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold uppercase tracking-wider rounded transition-colors inline-flex items-center gap-1.5 shadow-xs"
                    >
                      <Plus className="w-4 h-4" /> Go to Question Bank
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                    {(Object.entries(questionBank) as [string, Question[]][]).map(([topic, questions]) => {
                      const isSelected = selectedBankTopics.includes(topic);
                      const rawTopicCount = topicRandomCounts[topic] ?? '';
                      return (
                        <div
                          key={topic}
                          onClick={() => {
                            if (isSelected) {
                              setSelectedBankTopics(prev => prev.filter(t => t !== topic));
                            } else {
                              setSelectedBankTopics(prev => [...prev, topic]);
                            }
                          }}
                          className={`p-3.5 rounded border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            isSelected
                              ? 'bg-blue-50/60 border-blue-300 ring-1 ring-blue-300'
                              : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {isSelected ? (
                              <CheckSquare className="w-5 h-5 text-blue-600 shrink-0" />
                            ) : (
                              <Square className="w-5 h-5 text-slate-400 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2 truncate">
                                {topic}
                              </h3>
                              <p className="text-[11px] text-slate-500 font-mono">
                                {questions.length} Question items available
                              </p>
                            </div>
                          </div>

                          {isSelected && questions.length > 0 ? (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="flex items-center gap-2 shrink-0 bg-white px-2.5 py-1.5 rounded border border-blue-200 shadow-2xs"
                            >
                              <Shuffle className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                                Random Items:
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={questions.length}
                                value={rawTopicCount}
                                placeholder="All"
                                title="Set number of items to randomize from this topic (leave blank for all items)"
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val === '') {
                                    setTopicRandomCounts(prev => {
                                      const next = { ...prev };
                                      delete next[topic];
                                      return next;
                                    });
                                    return;
                                  }
                                  const parsed = parseInt(val, 10);
                                  if (Number.isNaN(parsed)) return;
                                  const clamped = Math.max(0, Math.min(parsed, questions.length));
                                  setTopicRandomCounts(prev => ({
                                    ...prev,
                                    [topic]: String(clamped)
                                  }));
                                }}
                                className="w-16 text-xs font-mono font-bold text-center bg-slate-50 border border-slate-300 rounded px-1.5 py-1 text-slate-800 focus:bg-white focus:outline-none focus:border-blue-500"
                              />
                              <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
                                / {questions.length}
                              </span>
                            </div>
                          ) : (
                            <span className={`px-2.5 py-1 rounded text-xs font-mono font-bold border self-start sm:self-auto shrink-0 ${
                              isSelected ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-200'
                            }`}>
                              {questions.length} Items
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Question Limit Configuration */}
                {selectedBankTopics.length > 0 && (() => {
                  const totalAvailablePool = selectedBankTopics.reduce(
                    (sum, t) => sum + (questionBank[t]?.length || 0),
                    0
                  );
                  const totalPerTopicSelected = selectedBankTopics.reduce(
                    (sum, t) => sum + getEffectiveTopicItemCount(t, questionBank[t]?.length || 0),
                    0
                  );
                  const effectiveQuizItems =
                    quizQuestionLimit > 0
                      ? Math.min(totalPerTopicSelected, quizQuestionLimit)
                      : totalPerTopicSelected;

                  return (
                    <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1">
                          Question Selection Rule
                        </label>
                        <select
                          value={quizQuestionLimit}
                          onChange={(e) => setQuizQuestionLimit(Number(e.target.value))}
                          className="w-full text-xs font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                        >
                          <option value={0}>Include ALL questions from selected topics</option>
                          <option value={5}>Randomly sample 5 questions</option>
                          <option value={10}>Randomly sample 10 questions</option>
                          <option value={15}>Randomly sample 15 questions</option>
                          <option value={20}>Randomly sample 20 questions</option>
                          <option value={25}>Randomly sample 25 questions</option>
                        </select>
                      </div>

                      <div className="p-3 bg-slate-50 rounded border border-slate-200 flex items-center justify-between font-mono text-xs">
                        <div>
                          <span className="text-[10px] uppercase font-bold text-slate-400 block">
                            {effectiveQuizItems !== totalAvailablePool ? 'Randomized Quiz Items:' : 'Total Selected Pool:'}
                          </span>
                          <span className="font-bold text-blue-700 text-sm">
                            {effectiveQuizItems !== totalAvailablePool
                              ? `${effectiveQuizItems} / ${totalAvailablePool} Questions`
                              : `${totalAvailablePool} Questions`}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-bold text-slate-400 block">Topics Included:</span>
                          <span className="font-bold text-slate-800 text-sm">
                            {selectedBankTopics.length} Topics
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Right Column: Quiz Parameters & Lockdown Enforcement */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white rounded-md p-6 border border-slate-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <span className="w-1 h-5 bg-blue-600"></span>
                    <h2 className="font-bold text-slate-800 text-base flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-blue-600" />
                      2. Quiz Parameters & Lockdown
                    </h2>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1">
                    Quiz Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full text-sm font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1">
                      Subject / Course Code
                    </label>
                    <input
                      type="text"
                      value={subjectCode}
                      onChange={(e) => setSubjectCode(e.target.value)}
                      className="w-full text-sm font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1">
                      Instructor Name
                    </label>
                    <input
                      type="text"
                      value={instructorName}
                      onChange={(e) => setInstructorName(e.target.value)}
                      className="w-full text-sm font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1 flex items-center gap-1">
                      <Clock className="w-3 h-3 text-slate-400" /> Time (Mins)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={180}
                      value={timeLimitMinutes}
                      onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
                      className="w-full text-sm font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1 flex items-center gap-1">
                      <Percent className="w-3 h-3 text-slate-400" /> Passing %
                    </label>
                    <input
                      type="number"
                      min={50}
                      max={100}
                      value={passingPercentage}
                      onChange={(e) => setPassingPercentage(Number(e.target.value))}
                      className="w-full text-sm font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1 flex items-center gap-1">
                      <RefreshCw className="w-3 h-3 text-slate-400" /> Max Attempts
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={maxAttempts}
                      onChange={(e) => setMaxAttempts(Number(e.target.value))}
                      className="w-full text-sm font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Expiration Date & Time */}
                <div className="p-3 bg-slate-50 rounded border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-blue-600" /> Quiz Expiration Date & Time (Optional)
                    </label>
                    {(expirationDate || expirationTime) && (
                      <button
                        type="button"
                        onClick={() => {
                          setExpirationDate('');
                          setExpirationTime('');
                        }}
                        className="text-[10px] font-mono font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <span className="block text-[10px] font-mono text-slate-400 mb-0.5">Expiration Date</span>
                      <input
                        type="date"
                        value={expirationDate}
                        onChange={(e) => setExpirationDate(e.target.value)}
                        className="w-full text-xs font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <span className="block text-[10px] font-mono text-slate-400 mb-0.5">Expiration Time</span>
                      <input
                        type="time"
                        value={expirationTime}
                        onChange={(e) => setExpirationTime(e.target.value)}
                        className="w-full text-xs font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                  <p className="text-[10px] font-mono text-slate-500">
                    {(() => {
                      const previewIso = buildExpirationIso(expirationDate, expirationTime);
                      return previewIso
                        ? `Quiz will automatically close on ${formatExpirationDateTime(previewIso)}.`
                        : 'Leave blank for no expiration limit.';
                    })()}
                  </p>
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1 flex items-center gap-1">
                    <ShieldAlert className="w-3 h-3 text-amber-600" /> Lockdown Policy
                  </label>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setLockdownStrictness('strict')}
                      className={`py-2 px-2 rounded border text-center font-medium transition-all ${
                        lockdownStrictness === 'strict'
                          ? 'bg-rose-50 border-rose-300 text-rose-800 font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <span className="block font-bold uppercase tracking-wider text-[11px]">Strict</span>
                      <span className="text-[10px] text-slate-500 font-mono">3 strikes</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setLockdownStrictness('moderate')}
                      className={`py-2 px-2 rounded border text-center font-medium transition-all ${
                        lockdownStrictness === 'moderate'
                          ? 'bg-amber-50 border-amber-300 text-amber-800 font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <span className="block font-bold uppercase tracking-wider text-[11px]">Moderate</span>
                      <span className="text-[10px] text-slate-500 font-mono">5 strikes</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setLockdownStrictness('relaxed')}
                      className={`py-2 px-2 rounded border text-center font-medium transition-all ${
                        lockdownStrictness === 'relaxed'
                          ? 'bg-blue-50 border-blue-300 text-blue-800 font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <span className="block font-bold uppercase tracking-wider text-[11px]">Monitor</span>
                      <span className="text-[10px] text-slate-500 font-mono">Log only</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1.5 flex items-center gap-1">
                    <Shuffle className="w-3 h-3 text-blue-600" /> Randomization Options
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label
                      className={`flex items-start gap-2.5 p-2.5 rounded border cursor-pointer transition-all select-none ${
                        shuffleQuestions
                          ? 'bg-blue-50/70 border-blue-300 text-slate-900'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={shuffleQuestions}
                        onChange={(e) => setShuffleQuestions(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer accent-blue-600"
                      />
                      <span className="leading-tight">
                        <span className="block text-xs font-bold text-slate-800">Shuffle Questions</span>
                        <span className="block text-[10px] font-mono text-slate-500 mt-0.5">Randomize item order</span>
                      </span>
                    </label>

                    <label
                      className={`flex items-start gap-2.5 p-2.5 rounded border cursor-pointer transition-all select-none ${
                        shuffleChoices
                          ? 'bg-blue-50/70 border-blue-300 text-slate-900'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={shuffleChoices}
                        onChange={(e) => setShuffleChoices(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer accent-blue-600"
                      />
                      <span className="leading-tight">
                        <span className="block text-xs font-bold text-slate-800">Shuffle Choices</span>
                        <span className="block text-[10px] font-mono text-slate-500 mt-0.5">Randomize MCQ options</span>
                      </span>
                    </label>
                  </div>
                </div>

                {/* CTA Button to Generate Quiz from Bank - Moved after setting quiz parameters & lockdown */}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleCreateQuizFromSelectedTopics}
                    disabled={selectedBankTopics.length === 0}
                    className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-mono font-bold uppercase tracking-wider rounded text-sm flex items-center justify-center gap-2.5 shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Sparkles className="w-5 h-5 text-amber-300" />
                    <span>CREATE QUIZ FROM SELECTED QUESTION BANK TOPICS</span>
                  </button>
                  {selectedBankTopics.length === 0 && (
                    <p className="text-[11px] text-slate-400 text-center font-mono mt-1.5">
                      Select at least one topic from Step 1 to generate quiz
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* ACTIVE PUBLISHED ASSESSMENTS SECTION */}
          {publishedAssessments.length > 0 && (
            <div className="bg-white rounded-md p-6 border border-slate-200 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200 mb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-1 h-5 bg-emerald-600"></span>
                    <h2 className="font-bold text-slate-800 text-base flex items-center gap-2">
                      <QrCode className="w-4 h-4 text-emerald-600" />
                      Active Published Assessments ({publishedAssessments.length})
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Assessments currently active and accessible via QR Code or Access Code on student terminals.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fetchPublishedAssessments}
                  className="text-[11px] font-mono font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded flex items-center gap-1.5 transition-colors self-start sm:self-auto cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingPublished ? 'animate-spin' : ''}`} />
                  <span>Refresh List</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {publishedAssessments.map((test) => {
                  const isCurrent = generatedTest?.id === test.id;
                  const expired = isAssessmentExpired(test);
                  return (
                    <div
                      key={test.id}
                      className={`p-4 rounded-md border transition-all flex flex-col justify-between ${
                        isCurrent 
                          ? 'border-blue-500 bg-blue-50/40 shadow-xs' 
                          : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          {expired ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-100 text-rose-800 border border-rose-200 uppercase">
                              Expired
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 uppercase">
                              Active
                            </span>
                          )}
                          <span className="font-mono text-xs font-bold text-blue-700 bg-white px-2 py-0.5 rounded border border-blue-200">
                            {test.accessCode}
                          </span>
                        </div>
                        <h4 className="font-bold text-slate-900 text-sm leading-snug line-clamp-2">
                          {test.title}
                        </h4>
                        <div className="mt-2 text-[11px] font-mono text-slate-500 space-y-0.5">
                          <p>{test.subjectCode} • {test.timeLimitMinutes || 45} mins</p>
                          <p>{test.questions?.length || 0} Questions • {test.totalPoints || 0} Points</p>
                          {test.expiresAt && (
                            <p className={`text-[10px] font-bold flex items-center gap-1 pt-0.5 ${expired ? 'text-rose-700' : 'text-amber-700'}`}>
                              <Calendar className="w-3 h-3 shrink-0" />
                              <span>{expired ? 'Closed:' : 'Expires:'} {formatExpirationDateTime(test.expiresAt)}</span>
                            </p>
                          )}
                          {(test.shuffleQuestions || test.shuffleChoices) && (
                            <p className="text-[10px] text-blue-700 font-bold flex items-center gap-1 pt-0.5">
                              <Shuffle className="w-3 h-3 shrink-0" />
                              <span>
                                {[
                                  test.shuffleQuestions ? 'Shuffle Questions' : null,
                                  test.shuffleChoices ? 'Shuffle Choices' : null
                                ].filter(Boolean).join(' • ')}
                              </span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-200/80 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            selectActiveAssessment(test);
                            setActiveTab('preview');
                          }}
                          className="flex-1 py-1.5 px-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>View QR</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setTestToDelete(test)}
                          className="py-1.5 px-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded text-xs font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-1 transition-colors cursor-pointer"
                          title="Delete Assessment"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : activeTab === 'preview' ? (
        /* PREVIEW & QR CODE PORTAL SCREEN */
        <div className="mt-8 space-y-8">
          {/* Assessment Switcher if multiple tests exist */}
          {publishedAssessments.length > 1 && (
            <div className="bg-white rounded-md p-4 border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold uppercase text-slate-500 tracking-wider">
                  Active Assessment:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {publishedAssessments.map(t => (
                    <button
                      key={t.id}
                      onClick={() => selectActiveAssessment(t)}
                      className={`px-3 py-1 text-xs font-mono rounded font-bold transition-all cursor-pointer ${
                        generatedTest?.id === t.id
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                      }`}
                    >
                      {t.accessCode} ({t.subjectCode})
                    </button>
                  ))}
                </div>
              </div>
              {generatedTest && (
                <button
                  type="button"
                  onClick={() => setTestToDelete(generatedTest)}
                  className="text-xs font-mono font-bold uppercase tracking-wider text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-1.5 rounded flex items-center gap-1.5 self-start sm:self-auto transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete This Assessment</span>
                </button>
              )}
            </div>
          )}

          {generatedTest ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* QR Code & Access Card */}
              <div className="lg:col-span-5 bg-white rounded-md p-6 border border-slate-200 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div className="flex items-center gap-1.5">
                      {isAssessmentExpired(generatedTest) ? (
                        <span className="px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200">
                          Quiz Expired
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Quiz Published & Active
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-slate-500 font-bold">
                        {generatedTest.accessCode}
                      </span>
                      <button
                        onClick={() => setTestToDelete(generatedTest)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 transition-colors"
                        title="Delete this assessment"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="w-1 h-5 bg-blue-600"></span>
                    <h2 className="text-xl font-bold text-slate-800 tracking-tight">
                      {generatedTest.title}
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 font-mono">
                    {generatedTest.subjectCode} • {generatedTest.timeLimitMinutes} Mins • {generatedTest.questions.length} Items • {generatedTest.totalPoints} Points
                  </p>
                  {(generatedTest.shuffleQuestions || generatedTest.shuffleChoices) && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {generatedTest.shuffleQuestions && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-blue-50 text-blue-700 border border-blue-200">
                          <Shuffle className="w-3 h-3" /> Questions Shuffled
                        </span>
                      )}
                      {generatedTest.shuffleChoices && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          <Shuffle className="w-3 h-3" /> Choices Shuffled
                        </span>
                      )}
                    </div>
                  )}

                  {/* Expiration Schedule Editor for Generated Quiz */}
                  <div className={`mt-4 p-3 rounded border space-y-2 ${
                    isAssessmentExpired(generatedTest)
                      ? 'bg-rose-50/70 border-rose-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-blue-600" />
                        <span>Quiz Expiration Schedule</span>
                      </span>
                      {expirationSavedNotice && (
                        <span className="text-[10px] font-mono font-bold text-emerald-700 flex items-center gap-1">
                          <Check className="w-3 h-3" /> Updated
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="date"
                        value={editExpDate}
                        onChange={(e) => setEditExpDate(e.target.value)}
                        className="w-full text-xs font-mono bg-white border border-slate-200 rounded px-2 py-1.5 text-slate-800 focus:outline-none focus:border-blue-500"
                        title="Expiration Date"
                      />
                      <input
                        type="time"
                        value={editExpTime}
                        onChange={(e) => setEditExpTime(e.target.value)}
                        className="w-full text-xs font-mono bg-white border border-slate-200 rounded px-2 py-1.5 text-slate-800 focus:outline-none focus:border-blue-500"
                        title="Expiration Time"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className={`text-[10px] font-mono ${
                        isAssessmentExpired(generatedTest) ? 'text-rose-700 font-bold' : 'text-slate-500'
                      }`}>
                        {generatedTest.expiresAt
                          ? `${isAssessmentExpired(generatedTest) ? 'Expired on' : 'Closes on'} ${formatExpirationDateTime(generatedTest.expiresAt)}`
                          : 'No expiration set'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(generatedTest.expiresAt || editExpDate || editExpTime) && (
                          <button
                            type="button"
                            disabled={savingExpiration}
                            onClick={() => handleUpdateGeneratedTestExpiration(true)}
                            className="px-2 py-1 text-[10px] font-mono font-bold uppercase rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer disabled:opacity-50"
                          >
                            Remove
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={savingExpiration || (!editExpDate && !editExpTime)}
                          onClick={() => handleUpdateGeneratedTestExpiration(false)}
                          className="px-2.5 py-1 text-[10px] font-mono font-bold uppercase rounded bg-blue-600 hover:bg-blue-700 text-white cursor-pointer disabled:opacity-50"
                        >
                          {savingExpiration ? 'Saving...' : 'Set Expiry'}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="my-6 p-6 bg-slate-900 rounded-md text-center flex flex-col items-center justify-center border border-slate-800">
                    <div className="bg-white p-3 rounded border border-slate-700 shadow-sm">
                      {qrCodeDataUrl ? (
                        <img 
                          src={qrCodeDataUrl} 
                          alt="Cadet Quiz QR Code" 
                          className="w-52 h-52 object-contain" 
                        />
                      ) : (
                        <div className="w-52 h-52 flex items-center justify-center bg-slate-100 font-mono text-xs text-slate-400">
                          <RefreshCw className="w-6 h-6 animate-spin text-slate-500" />
                        </div>
                      )}
                    </div>

                    {/* Copy Link for Student Sharing directly under QR Code */}
                    <div className="mt-4 w-full max-w-sm">
                      <div className="flex items-center justify-between mb-1 px-1">
                        <span className="text-[10px] uppercase font-bold text-slate-300 font-mono tracking-wider">
                          Share Link with Students
                        </span>
                        <span className="text-[10px] font-mono text-emerald-400 font-semibold">Instant Access</span>
                      </div>
                      <div className="flex items-center gap-1.5 bg-slate-950 p-1.5 rounded border border-slate-700">
                        <input
                          type="text"
                          readOnly
                          value={getAssessmentUrl()}
                          className="w-full text-xs font-mono bg-transparent px-2.5 py-1 text-slate-200 select-all focus:outline-none"
                        />
                        <button
                          onClick={handleCopyLink}
                          className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer shadow-xs"
                          title="Copy assessment link for sharing"
                        >
                          {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-800 w-full text-center">
                      <span className="text-[10px] uppercase tracking-wider font-mono text-slate-400">Manual Entry Access Code</span>
                      <p className="text-3xl font-black font-mono tracking-widest text-blue-400 mt-0.5">
                        {generatedTest.accessCode}
                      </p>
                      <div className="mt-2.5 flex items-center justify-center gap-2">
                        <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
                        <span className="text-[10px] text-slate-400 font-mono uppercase tracking-wider">Mobile & Terminal Synchronized</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-200 space-y-2.5">
                  <button
                    onClick={() => onNavigateToAssessment(generatedTest.id)}
                    className="w-full py-3.5 px-4 bg-amber-500 hover:bg-amber-600 text-slate-950 font-mono font-bold uppercase tracking-wider rounded text-xs flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Launch Cadet Assessment Window (Lockdown Mode)</span>
                  </button>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      onClick={downloadQrCode}
                      className="py-2 px-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider rounded flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Save QR</span>
                    </button>

                    <button
                      onClick={() => onNavigateToResults(generatedTest.id)}
                      className="py-2 px-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-mono font-bold uppercase tracking-wider rounded flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Results</span>
                    </button>

                    <button
                      onClick={() => setTestToDelete(generatedTest)}
                      className="py-2 px-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-mono font-bold uppercase tracking-wider rounded flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Generated Quiz Items Review Card */}
              <div className="lg:col-span-7 bg-white rounded-md p-6 border border-slate-200 shadow-xs">
                <div className="flex items-center justify-between pb-4 border-b border-slate-200 mb-6">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="w-1 h-5 bg-blue-600"></span>
                      <h3 className="text-lg font-bold text-slate-800">
                        Active Quiz Items ({generatedTest.questions.length})
                      </h3>
                    </div>
                    <p className="text-xs text-slate-400 uppercase tracking-wide mt-1 font-mono">
                      Rubric criteria, cognitive classification, and scoring keys
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setActiveTab('create')}
                      className="text-xs text-blue-700 hover:text-blue-800 font-mono font-bold uppercase tracking-wider px-3 py-1.5 bg-blue-50 rounded border border-blue-200 transition-colors"
                    >
                      Reconfigure Quiz
                    </button>
                  </div>
                </div>

                <div className="space-y-4 max-h-[750px] overflow-y-auto pr-2">
                  {generatedTest.questions.map((q, idx) => {
                    const bloomInfo = BLOOM_DETAILS[q.bloomLevel] || {
                      label: q.bloomLevel,
                      color: 'bg-slate-50 text-slate-700 border-slate-200'
                    };

                    return (
                      <div 
                        key={q.id || idx} 
                        className="p-4 rounded border border-slate-200 bg-white hover:border-slate-300 transition-all space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span className="w-5 h-5 rounded bg-slate-900 text-white text-[11px] font-mono font-bold flex items-center justify-center">
                              {idx + 1}
                            </span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border uppercase tracking-wider ${bloomInfo.color}`}>
                              {q.bloomLevel}
                            </span>
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 text-slate-700 uppercase tracking-wider border border-slate-200">
                              {q.format}
                            </span>
                          </div>
                          <span className="text-xs font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">
                            {q.points} Points
                          </span>
                        </div>

                        <div className="text-sm font-medium text-slate-800 leading-relaxed">
                          <MathRenderer text={q.stem} />
                        </div>

                        {q.format === 'mcq' && q.options && (
                          <div className="space-y-1.5 pt-1">
                            {q.options.map((opt, oIdx) => {
                              const letter = String.fromCharCode(65 + oIdx);
                              const isCorrect = q.correctAnswer === letter;

                              return (
                                <div
                                  key={oIdx}
                                  className={`p-2.5 rounded text-xs flex items-center justify-between border ${
                                    isCorrect 
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-medium'
                                      : 'bg-slate-50 border-slate-200 text-slate-700'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5">
                                    <span className={`w-5 h-5 rounded flex items-center justify-center font-mono font-bold text-[11px] shrink-0 ${
                                      isCorrect ? 'bg-emerald-600 text-white' : 'bg-white border border-slate-200 text-slate-600'
                                    }`}>
                                      {letter}
                                    </span>
                                    <span><MathRenderer text={opt} inline /></span>
                                  </div>
                                  {isCorrect && (
                                    <span className="text-[11px] font-mono font-bold text-emerald-700 flex items-center gap-1 shrink-0">
                                      <Check className="w-3.5 h-3.5" /> Correct Answer
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {q.format === 'identification' && (
                          <div className="p-2.5 bg-emerald-50 rounded border border-emerald-200 text-xs">
                            <span className="text-emerald-800 font-bold uppercase tracking-wide text-[10px] font-mono">Target Answer Key: </span>
                            <span className="font-mono font-bold text-emerald-900 ml-1">
                              <MathRenderer text={q.correctAnswer || ''} inline />
                            </span>
                          </div>
                        )}

                        {q.format === 'essay' && q.sampleAnswer && (
                          <div className="p-3 bg-slate-50 rounded border border-slate-200 text-xs text-slate-700">
                            <span className="font-mono font-bold text-slate-800 block mb-1 uppercase tracking-wide text-[10px]">
                              Model Sample Response:
                            </span>
                            <div className="italic text-slate-600 leading-relaxed">
                              <MathRenderer text={q.sampleAnswer} />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-md p-12 border border-slate-200 shadow-xs text-center">
              <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400 mb-4">
                <QrCode className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-slate-800">No Active Assessment Selected</h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto mt-1 mb-6">
                Please create a new quiz or select an active published assessment to view its QR code and details.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('create')}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors shadow-xs"
              >
                Go to Quiz Generator
              </button>
            </div>
          )}
        </div>
      ) : activeTab === 'bank' ? (
        /* QUESTION BANK SCREEN WITH TOPIC ADD / EDIT / DELETE */
        <div className="mt-8 space-y-6">
          <div
            onDragOver={handleXmlDragOver}
            onDragLeave={handleXmlDragLeave}
            onDrop={handleXmlDrop}
            className={`bg-white rounded-md p-6 border transition-all relative ${
              xmlIsDragging ? 'border-blue-500 ring-2 ring-blue-300 shadow-lg' : 'border-slate-200 shadow-xs'
            }`}
          >
            {/* Dragging Overlay indicator */}
            {xmlIsDragging && (
              <div className="absolute inset-0 z-20 bg-blue-600/10 backdrop-blur-2xs border-2 border-dashed border-blue-600 rounded-md flex flex-col items-center justify-center pointer-events-none">
                <div className="p-4 bg-blue-600 text-white rounded-full shadow-lg animate-bounce mb-2">
                  <UploadCloud className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-bold text-blue-900 bg-white/90 px-4 py-1.5 rounded-full border border-blue-200 shadow-xs">
                  Drop Moodle XML File to Import Questions
                </h3>
              </div>
            )}

            {/* Question Bank Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 mb-6">
              <div>
                <h2 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
                  <Layers className="w-5 h-5 text-blue-600" /> Question Bank
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Organize, add, edit, or delete topics and question items for quiz generation.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => setIsAddingTopic(true)}
                  className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors shadow-xs cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Topic</span>
                </button>

                <label className="cursor-pointer flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors shadow-xs border border-slate-300">
                  <UploadCloud className="w-4 h-4" />
                  <span>Import Moodle XML</span>
                  <input 
                    type="file" 
                    accept=".xml" 
                    className="hidden" 
                    onChange={handleImportMoodleXML} 
                  />
                </label>
              </div>
            </div>

            {/* Drag & Drop Dedicated Dropzone Banner */}
            <div className="relative mb-6 p-5 border-2 border-dashed border-slate-300 hover:border-blue-400 bg-slate-50/70 hover:bg-slate-50 rounded-lg transition-all text-center group cursor-pointer">
              <input
                type="file"
                accept=".xml"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                onChange={handleImportMoodleXML}
                title="Drag & drop Moodle XML file here or click to select"
              />
              <div className="flex flex-col items-center justify-center gap-2 pointer-events-none">
                <div className="p-2.5 rounded-full bg-blue-100 group-hover:bg-blue-600 text-blue-600 group-hover:text-white transition-colors">
                  <UploadCloud className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-800 group-hover:text-blue-900 transition-colors">
                    Drag & drop Moodle XML file here, or <span className="text-blue-600 underline underline-offset-2">browse to upload</span>
                  </p>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">
                    Supports standard Moodle XML item exports (.xml) containing multiple choice, essay, and rationale data
                  </p>
                </div>
              </div>
            </div>

            {/* Inline Add Topic Form */}
            {isAddingTopic && (
              <div className="p-4 bg-blue-50/70 border border-blue-200 rounded mb-6 flex flex-col sm:flex-row items-start sm:items-center gap-3">
                <div className="flex-1 w-full">
                  <label className="block text-[10px] font-mono font-bold uppercase text-blue-900 mb-1">
                    New Topic Category Name
                  </label>
                  <input
                    type="text"
                    value={newTopicTitle}
                    onChange={(e) => setNewTopicTitle(e.target.value)}
                    placeholder="e.g. Navigational Instruments & ECDIS"
                    className="w-full text-sm font-mono bg-white border border-blue-300 rounded px-3 py-2 text-slate-800 focus:outline-none focus:border-blue-600"
                    autoFocus
                  />
                </div>
                <div className="flex items-center gap-2 self-end sm:self-center mt-2 sm:mt-4">
                  <button
                    onClick={handleAddTopic}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors cursor-pointer"
                  >
                    Save Topic
                  </button>
                  <button
                    onClick={() => {
                      setIsAddingTopic(false);
                      setNewTopicTitle('');
                    }}
                    className="px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider rounded border border-slate-300 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {Object.keys(questionBank).length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed border-slate-200 rounded">
                <p className="text-sm font-medium text-slate-600">No topics in Question Bank yet.</p>
                <p className="text-xs text-slate-400 mt-1 font-mono">Click "+ Add Topic" above to create your first question category.</p>
              </div>
            ) : (
              <div className="space-y-6">
                {(Object.entries(questionBank) as [string, Question[]][]).map(([topic, questions]) => (
                  <div key={topic} className="border border-slate-200 rounded overflow-hidden shadow-2xs">
                    {/* Topic Header Bar */}
                    <div className="bg-slate-100 p-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      {editingTopicId === topic ? (
                        <div className="flex items-center gap-2 flex-1 max-w-md">
                          <input 
                            type="text" 
                            className="flex-1 text-sm font-mono border border-blue-400 rounded px-3 py-1.5 focus:outline-none"
                            value={editingTopicName}
                            onChange={(e) => setEditingTopicName(e.target.value)}
                            autoFocus
                          />
                          <button
                            onClick={() => handleRenameTopic(topic)}
                            className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            onClick={() => setEditingTopicId(null)}
                            className="text-xs bg-slate-200 hover:bg-slate-300 text-slate-700 px-3 py-1.5 rounded font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button 
                            onClick={() => toggleTopicCollapse(topic)}
                            className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity focus:outline-none"
                          >
                            {collapsedTopics[topic] ? <ChevronRight className="w-5 h-5 text-slate-500" /> : <ChevronDown className="w-5 h-5 text-slate-500" />}
                            <BookOpen className="w-4 h-4 text-slate-500 hidden sm:block" />
                            <h3 className="text-base font-bold text-slate-900 select-none text-left">
                              {topic}
                            </h3>
                          </button>
                          <span className="text-[10px] font-mono bg-blue-100 text-blue-800 px-2.5 py-0.5 rounded-full border border-blue-200 font-bold ml-1">
                            {questions.length} Items
                          </span>
                        </div>
                      )}

                      {!editingTopicId && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            onClick={() => handleOpenAddQuestionModal(topic)}
                            className="text-xs text-blue-700 hover:bg-blue-100 font-mono font-bold uppercase tracking-wider px-2.5 py-1 bg-blue-50 border border-blue-200 rounded transition-colors flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Question</span>
                          </button>

                          <button
                            onClick={() => {
                              setEditingTopicId(topic);
                              setEditingTopicName(topic);
                            }}
                            className="text-xs text-slate-700 hover:text-slate-900 font-mono font-bold uppercase tracking-wider px-2.5 py-1 bg-white rounded border border-slate-300 transition-colors flex items-center gap-1 cursor-pointer"
                            title="Edit Topic Title"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                            <span>Edit Topic</span>
                          </button>

                          <button
                            onClick={() => handleOpenDeleteTopicModal(topic)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                            title="Delete Topic"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Topic Questions List */}
                    {!collapsedTopics[topic] && (
                    <div className="p-4 bg-white max-h-[450px] overflow-y-auto space-y-3 border-t border-slate-200">
                      {questions.length === 0 ? (
                        <p className="text-xs text-slate-400 italic py-3 text-center">
                          No questions added to this topic yet. Click "+ Add Question" to populate this topic.
                        </p>
                      ) : (
                        questions.map((q, idx) => (
                          <div key={q.id + idx} className="p-3.5 bg-slate-50 rounded border border-slate-200 text-xs text-slate-700 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5 flex-1 min-w-0">
                              <span className="font-mono font-bold text-[9px] bg-slate-900 text-white px-1.5 py-0.5 rounded shrink-0">
                                {q.bloomLevel ? q.bloomLevel.substring(0, 4).toUpperCase() : 'BLOOM'}
                              </span>
                              <span className="font-mono font-bold text-[9px] bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded shrink-0 uppercase border border-blue-200">
                                {q.format}
                              </span>
                              <div className="flex-1 min-w-0 space-y-2">
                                <div className="font-medium text-slate-800 leading-relaxed">
                                  <strong className="font-mono text-slate-500 mr-1.5">{idx + 1}.</strong> 
                                  <MathRenderer text={q.stem} />
                                </div>

                                {q.format === 'mcq' && q.options && q.options.length > 0 && (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                                    {q.options.map((opt, oIdx) => {
                                      const letter = String.fromCharCode(65 + oIdx);
                                      const isCorrect = q.correctAnswer === letter;
                                      return (
                                        <div
                                          key={oIdx}
                                          className={`px-2 py-1 rounded text-[11px] flex items-center gap-2 border ${
                                            isCorrect
                                              ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-medium'
                                              : 'bg-white border-slate-200 text-slate-600'
                                          }`}
                                        >
                                          <span className={`w-4 h-4 rounded text-[10px] font-mono font-bold flex items-center justify-center shrink-0 ${
                                            isCorrect ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-500'
                                          }`}>
                                            {letter}
                                          </span>
                                          <span className="truncate"><MathRenderer text={opt} inline /></span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                {q.format !== 'mcq' && q.correctAnswer && (
                                  <div className="text-[11px] text-emerald-800 font-mono flex items-center gap-1.5 bg-emerald-50/70 px-2 py-1 rounded border border-emerald-200">
                                    <span className="font-bold uppercase text-[9px]">Key:</span>
                                    <span><MathRenderer text={q.correctAnswer} inline /></span>
                                  </div>
                                )}

                                {q.explanation && (
                                  <div className="text-[11px] text-slate-600 bg-white p-2 rounded border border-slate-200">
                                    <span className="font-mono font-bold text-slate-500 text-[10px] uppercase block mb-0.5">Rationale:</span>
                                    <MathRenderer text={q.explanation} />
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 shrink-0 self-end sm:self-start">
                              <span className="text-[11px] font-mono font-bold text-slate-600 bg-white px-2 py-1 rounded border border-slate-200">
                                {q.points || 2} pts
                              </span>

                              <button
                                onClick={() => handleOpenEditQuestionModal(topic, idx, q)}
                                className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                                title="Edit Question"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>

                              <button
                                onClick={() => {
                                  setQuestionBank(prev => {
                                    const newBank = { ...prev };
                                    newBank[topic] = newBank[topic].filter((_, qIdx) => qIdx !== idx);
                                    return newBank;
                                  });
                                }}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                                title="Delete Question"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'monitor' ? (
        <div className="mt-6">
          <LiveMonitoringPanel
            sessions={liveSessions}
            alerts={liveAlerts}
            wsConnected={proctorWsConnected}
            soundEnabled={alertSoundEnabled}
            highlightedSessionId={highlightedSessionId}
            onToggleSound={() => onToggleAlertSound?.()}
            onAcknowledgeAlert={(id) => onAcknowledgeAlert?.(id)}
            onAcknowledgeAllAlerts={() => onAcknowledgeAllAlerts?.()}
            onWarnCadet={(sessionId, msg) => onWarnCadet?.(sessionId, msg)}
            onTerminateSession={(sessionId, reason) => onTerminateSession?.(sessionId, reason)}
            onClearFinished={() => onClearFinishedSessions?.()}
          />
        </div>
      ) : null}

      {/* QUESTION EDITOR MODAL */}
      {questionModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-lg border border-slate-200 shadow-xl max-w-2xl w-full p-6 space-y-4 font-sans max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-blue-600" />
                {questionModal.editIndex !== null ? 'Edit Question' : 'Add New Question'}
                <span className="text-xs font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 ml-2">
                  Topic: {questionModal.topic}
                </span>
              </h3>
              <button
                onClick={() => setQuestionModal(prev => ({ ...prev, isOpen: false }))}
                className="p-1 text-slate-400 hover:text-slate-600 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Question Stem */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-mono font-bold uppercase text-slate-500">
                    Question Stem / Text
                  </label>
                  <span className="text-[10px] font-mono text-slate-400">
                    Supports LaTeX math: <code className="bg-slate-100 px-1 py-0.5 rounded text-blue-600">$...$</code> or <code className="bg-slate-100 px-1 py-0.5 rounded text-blue-600">$$...$$</code>
                  </span>
                </div>

                {/* Math Shortcuts Quick Toolbar for Stem */}
                <div className="mb-2">
                  <LatexQuickToolbar
                    label="Stem Math:"
                    onInsert={(template) => setQuestionModal(prev => ({
                      ...prev,
                      stem: (prev.stem ? prev.stem + ' ' : '') + template
                    }))}
                  />
                </div>

                <textarea
                  value={questionModal.stem}
                  onChange={(e) => setQuestionModal(prev => ({ ...prev, stem: e.target.value }))}
                  rows={3}
                  className="w-full text-sm font-sans bg-white border border-slate-300 rounded p-2.5 text-slate-800 focus:outline-none focus:border-blue-500"
                  placeholder="Enter question text here (e.g. Calculate the kinetic energy $E_k = \frac{1}{2}mv^2$ for a 2kg mass...)"
                />

                {/* Live Formula Preview for Stem */}
                {questionModal.stem && (questionModal.stem.includes('$') || questionModal.stem.includes('\\(') || questionModal.stem.includes('\\[')) && (
                  <div className="mt-2 p-2.5 bg-blue-50/60 border border-blue-200 rounded text-xs">
                    <span className="font-mono font-bold text-blue-900 text-[10px] uppercase block mb-1">
                      LaTeX Live Math Preview (Stem):
                    </span>
                    <div className="text-slate-900 bg-white p-2.5 rounded border border-blue-100">
                      <MathRenderer text={questionModal.stem} />
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-mono font-bold uppercase text-slate-500 mb-1">
                    Question Format
                  </label>
                  <select
                    value={questionModal.format}
                    onChange={(e) => setQuestionModal(prev => ({ ...prev, format: e.target.value as QuestionFormat }))}
                    className="w-full text-xs font-mono bg-white border border-slate-300 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                  >
                    <option value="mcq">Multiple Choice (MCQ)</option>
                    <option value="identification">Identification</option>
                    <option value="essay">Essay / Rubric</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-mono font-bold uppercase text-slate-500 mb-1">
                    Bloom's Taxonomy
                  </label>
                  <select
                    value={questionModal.bloomLevel}
                    onChange={(e) => setQuestionModal(prev => ({ ...prev, bloomLevel: e.target.value as BloomsLevel }))}
                    className="w-full text-xs font-mono bg-white border border-slate-300 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                  >
                    <option value="remembering">1. Remembering</option>
                    <option value="understanding">2. Understanding</option>
                    <option value="applying">3. Applying</option>
                    <option value="analyzing">4. Analyzing</option>
                    <option value="evaluating">5. Evaluating</option>
                    <option value="creating">6. Creating</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-mono font-bold uppercase text-slate-500 mb-1">
                    Point Value
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={questionModal.points}
                    onChange={(e) => setQuestionModal(prev => ({ ...prev, points: Number(e.target.value) }))}
                    className="w-full text-xs font-mono bg-white border border-slate-300 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {/* MCQ Options with LaTeX Toolbar & Live Previews */}
              {questionModal.format === 'mcq' && (
                <div className="space-y-3 bg-slate-50 p-3.5 rounded border border-slate-200">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <label className="block text-[11px] font-mono font-bold uppercase text-slate-700">
                      MCQ Choices & Correct Key
                    </label>
                    <span className="text-[10px] font-mono text-slate-400">
                      Insert formula into active choice:
                    </span>
                  </div>

                  {/* Math Shortcuts Quick Toolbar for Choices */}
                  <LatexQuickToolbar
                    label="Choice Math:"
                    targetOptions={questionModal.options.map((_, idx) => ({
                      label: `Option ${String.fromCharCode(65 + idx)}`,
                      value: String(idx)
                    }))}
                    selectedTarget={String(modalChoiceTarget)}
                    onTargetChange={(val) => setModalChoiceTarget(Number(val))}
                    onInsert={(template) => {
                      setQuestionModal(prev => {
                        const newOpts = [...prev.options];
                        const targetIdx = modalChoiceTarget >= 0 && modalChoiceTarget < newOpts.length ? modalChoiceTarget : 0;
                        newOpts[targetIdx] = (newOpts[targetIdx] ? newOpts[targetIdx] + ' ' : '') + template;
                        return { ...prev, options: newOpts };
                      });
                    }}
                  />

                  <div className="space-y-2 pt-1">
                    {questionModal.options.map((opt, idx) => {
                      const letter = String.fromCharCode(65 + idx);
                      const isCorrect = questionModal.correctAnswer === letter;
                      const isTargeted = modalChoiceTarget === idx;
                      const hasMath = opt && (opt.includes('$') || opt.includes('\\(') || opt.includes('\\'));

                      return (
                        <div
                          key={idx}
                          className={`p-2 rounded border transition-colors ${
                            isTargeted
                              ? 'bg-blue-50/40 border-blue-300 ring-1 ring-blue-200'
                              : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setModalChoiceTarget(idx)}
                              title={`Focus Option ${letter} for formula insertion`}
                              className={`w-6 h-6 rounded font-mono font-bold text-xs flex items-center justify-center shrink-0 transition-colors ${
                                isTargeted
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              {letter}
                            </button>
                            <input
                              type="text"
                              value={opt}
                              onFocus={() => setModalChoiceTarget(idx)}
                              onChange={(e) => {
                                const newOpts = [...questionModal.options];
                                newOpts[idx] = e.target.value;
                                setQuestionModal(prev => ({ ...prev, options: newOpts }));
                              }}
                              placeholder={`Option ${letter} (e.g. $v = \\sqrt{2gh}$ or standard text)`}
                              className="flex-1 text-xs font-sans border border-slate-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-blue-500 bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setModalChoiceTarget(idx);
                                setQuestionModal(prev => ({ ...prev, correctAnswer: letter }));
                              }}
                              className={`px-2.5 py-1.5 text-[11px] font-mono font-bold rounded border uppercase transition-colors shrink-0 ${
                                isCorrect 
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs' 
                                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {isCorrect ? 'Correct Key' : 'Mark Key'}
                            </button>
                          </div>

                          {/* Live LaTeX preview for this option */}
                          {hasMath && (
                            <div className="mt-1.5 pl-8 text-xs flex items-center gap-2 text-slate-700">
                              <span className="text-[9px] font-mono font-bold uppercase text-slate-400 shrink-0">Preview:</span>
                              <div className="inline-block px-2 py-0.5 bg-slate-50 rounded border border-slate-200 text-slate-900">
                                <MathRenderer text={opt} inline />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Identification Correct Answer with LaTeX Toolbar */}
              {questionModal.format === 'identification' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between mb-0.5">
                    <label className="block text-[11px] font-mono font-bold uppercase text-slate-500">
                      Correct Answer Keyword / Phrase / Formula
                    </label>
                    <span className="text-[10px] font-mono text-slate-400">
                      Supports LaTeX formula: <code className="bg-slate-100 px-1 py-0.5 rounded text-blue-600">$...$</code>
                    </span>
                  </div>

                  <LatexQuickToolbar
                    label="Key Math:"
                    onInsert={(template) => setQuestionModal(prev => ({
                      ...prev,
                      correctAnswer: (prev.correctAnswer ? prev.correctAnswer + ' ' : '') + template
                    }))}
                  />

                  <input
                    type="text"
                    value={questionModal.correctAnswer}
                    onChange={(e) => setQuestionModal(prev => ({ ...prev, correctAnswer: e.target.value }))}
                    className="w-full text-xs font-mono bg-white border border-slate-300 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                    placeholder="e.g. Safe Speed or $F = ma$"
                  />

                  {questionModal.correctAnswer && (questionModal.correctAnswer.includes('$') || questionModal.correctAnswer.includes('\\')) && (
                    <div className="p-2 bg-emerald-50/70 border border-emerald-200 rounded text-xs flex items-center gap-2">
                      <span className="font-mono font-bold text-emerald-900 text-[10px] uppercase">Preview:</span>
                      <div className="text-emerald-950 font-medium">
                        <MathRenderer text={questionModal.correctAnswer} inline />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Essay Sample Answer with LaTeX Toolbar */}
              {questionModal.format === 'essay' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between mb-0.5">
                    <label className="block text-[11px] font-mono font-bold uppercase text-slate-500">
                      Model Sample Response / Rubric Criteria
                    </label>
                    <span className="text-[10px] font-mono text-slate-400">
                      Supports LaTeX formula: <code className="bg-slate-100 px-1 py-0.5 rounded text-blue-600">$...$</code>
                    </span>
                  </div>

                  <LatexQuickToolbar
                    label="Rubric Math:"
                    onInsert={(template) => setQuestionModal(prev => ({
                      ...prev,
                      sampleAnswer: (prev.sampleAnswer ? prev.sampleAnswer + ' ' : '') + template
                    }))}
                  />

                  <textarea
                    value={questionModal.sampleAnswer}
                    onChange={(e) => setQuestionModal(prev => ({ ...prev, sampleAnswer: e.target.value }))}
                    rows={3}
                    className="w-full text-xs font-mono bg-white border border-slate-300 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                    placeholder="Provide model answer criteria for manual scoring reference..."
                  />

                  {questionModal.sampleAnswer && (questionModal.sampleAnswer.includes('$') || questionModal.sampleAnswer.includes('\\')) && (
                    <div className="p-2.5 bg-blue-50/50 border border-blue-200 rounded text-xs">
                      <span className="font-mono font-bold text-blue-900 text-[10px] uppercase block mb-1">
                        LaTeX Live Math Preview (Rubric):
                      </span>
                      <div className="text-slate-900 bg-white p-2 rounded border border-blue-100">
                        <MathRenderer text={questionModal.sampleAnswer} />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Explanation / Rationale with LaTeX Toolbar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between mb-0.5">
                  <label className="block text-[11px] font-mono font-bold uppercase text-slate-500">
                    Explanation / Rationale (Optional)
                  </label>
                  <span className="text-[10px] font-mono text-slate-400">
                    Supports LaTeX math: <code className="bg-slate-100 px-1 py-0.5 rounded text-blue-600">$...$</code> or <code className="bg-slate-100 px-1 py-0.5 rounded text-blue-600">$$...$$</code>
                  </span>
                </div>

                <LatexQuickToolbar
                  label="Explanation Math:"
                  onInsert={(template) => setQuestionModal(prev => ({
                    ...prev,
                    explanation: (prev.explanation ? prev.explanation + ' ' : '') + template
                  }))}
                />

                <textarea
                  value={questionModal.explanation}
                  onChange={(e) => setQuestionModal(prev => ({ ...prev, explanation: e.target.value }))}
                  rows={2}
                  className="w-full text-xs font-sans bg-white border border-slate-300 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                  placeholder="Reference rationale or mathematical derivation for students after submission..."
                />

                {/* Live Formula Preview for Explanation */}
                {questionModal.explanation && (questionModal.explanation.includes('$') || questionModal.explanation.includes('\\(') || questionModal.explanation.includes('\\[')) && (
                  <div className="mt-1.5 p-2.5 bg-blue-50/50 border border-blue-200 rounded text-xs">
                    <span className="font-mono font-bold text-blue-900 text-[10px] uppercase block mb-1">
                      LaTeX Live Math Preview (Explanation):
                    </span>
                    <div className="text-slate-900 bg-white p-2 rounded border border-blue-100">
                      <MathRenderer text={questionModal.explanation} />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuestionModal(prev => ({ ...prev, isOpen: false }))}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveQuestionModal}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors shadow-xs"
              >
                Save Question Item
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE TOPIC CONFIRMATION MODAL */}
      {deleteTopicModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4 font-sans">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-2 bg-rose-100 rounded-full">
                <AlertCircle className="w-6 h-6 text-rose-600" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">Delete Topic?</h3>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">
              Are you sure you want to delete topic <strong className="text-slate-900 font-bold">"{deleteTopicModal.topic}"</strong> and all of its <strong className="text-slate-900 font-bold">{questionBank[deleteTopicModal.topic]?.length || 0} question items</strong>?
            </p>

            <div className="bg-amber-50 border border-amber-200 rounded p-3 text-xs text-amber-800 flex items-center gap-2 font-mono">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              <span>This action will permanently remove this topic from your Question Bank.</span>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTopicModal({ isOpen: false, topic: '' })}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteTopic}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete Topic</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE PUBLISHED ASSESSMENT CONFIRMATION MODAL */}
      {testToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4 font-sans">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-2.5 bg-rose-100 rounded-full">
                <Trash2 className="w-6 h-6 text-rose-600" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Delete Published Assessment?</h3>
                <span className="text-xs font-mono text-slate-500 font-bold uppercase tracking-wider">
                  Access Code: {testToDelete.accessCode}
                </span>
              </div>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">
              Are you sure you want to permanently delete <strong className="text-slate-900 font-bold">"{testToDelete.title}"</strong> ({testToDelete.subjectCode})?
            </p>

            <div className="bg-rose-50 border border-rose-200 rounded p-3 text-xs text-rose-800 flex items-start gap-2 font-mono">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>This will immediately deactivate the assessment, revoke QR code access, and remove it from student terminals.</span>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isDeletingTest}
                onClick={() => setTestToDelete(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingTest}
                onClick={handleDeletePublishedTest}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isDeletingTest ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Delete Assessment</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
