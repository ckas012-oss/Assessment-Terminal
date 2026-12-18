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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 font-sans">
      {/* Page Header & Segmented Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-neutral-200/80">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-950 [text-wrap:balance]">
            Instructor portal
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            Build assessments from your question bank, distribute QR access codes, and monitor live sessions.
          </p>
        </div>

        {/* Segmented Tab Bar */}
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-neutral-100 rounded-xl self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('create')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'create'
                ? 'bg-white text-neutral-950 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-950'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Quiz Generator</span>
          </button>

          {generatedTest && (
            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'preview'
                  ? 'bg-white text-neutral-950 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-950'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Active Quiz & QR</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('bank')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'bank'
                ? 'bg-white text-neutral-950 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-950'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Question Bank</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('monitor')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'monitor'
                ? 'bg-white text-neutral-950 shadow-xs'
                : unackViolationCount > 0
                ? 'text-rose-700 hover:text-rose-800'
                : 'text-neutral-600 hover:text-neutral-950'
            }`}
          >
            <Radio
              className={`w-3.5 h-3.5 ${
                unackViolationCount > 0 ? 'text-rose-600' : activeTab === 'monitor' ? 'text-neutral-950' : 'text-neutral-500'
              }`}
            />
            <span>Live Monitor</span>
            {(unackViolationCount > 0 || activeExamineeCount > 0) && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-semibold ${
                  unackViolationCount > 0
                    ? 'bg-rose-600 text-white'
                    : 'bg-neutral-200/80 text-neutral-800'
                }`}
              >
                {unackViolationCount > 0 ? `${unackViolationCount}` : activeExamineeCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Main Views */}
      {activeTab === 'create' ? (
        /* QUIZ GENERATOR SCREEN */
        <div className="mt-8 space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Topic Selector from Question Bank */}
            <div className="lg:col-span-7">
              <div className="bg-white rounded-2xl p-6 sm:p-7 border border-neutral-200/90">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-5 border-b border-neutral-100">
                  <div>
                    <h2 className="text-base font-semibold text-neutral-950 tracking-tight">
                      1. Select question bank topics
                    </h2>
                    <p className="text-xs text-neutral-500 mt-1">
                      Choose topics to include and optionally set how many randomized items to draw per topic.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedBankTopics(Object.keys(questionBank))}
                      className="text-xs font-medium text-neutral-700 hover:text-neutral-950 bg-neutral-100 hover:bg-neutral-200/70 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    >
                      Select all
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedBankTopics([])}
                      className="text-xs font-medium text-neutral-500 hover:text-neutral-900 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="mt-5">
                  {Object.keys(questionBank).length === 0 ? (
                    <div className="p-10 text-center border border-dashed border-neutral-300 rounded-xl bg-neutral-50/50">
                      <p className="text-sm font-medium text-neutral-800">Your question bank is empty</p>
                      <p className="text-xs text-neutral-500 mt-1">
                        Add topics and questions or import a Moodle XML file to start generating assessments.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('bank')}
                        className="mt-4 h-10 px-4 bg-neutral-950 hover:bg-neutral-800 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Open Question Bank</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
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
                            className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                              isSelected
                                ? 'bg-neutral-50 border-neutral-900'
                                : 'bg-white border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50/50'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4 text-neutral-950 shrink-0" />
                              ) : (
                                <Square className="w-4 h-4 text-neutral-300 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <h3 className="text-sm font-medium text-neutral-950 truncate">
                                  {topic}
                                </h3>
                                <p className="text-xs text-neutral-500 font-mono tabular-nums">
                                  {questions.length} {questions.length === 1 ? 'item' : 'items'} available
                                </p>
                              </div>
                            </div>

                            {isSelected && questions.length > 0 ? (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center gap-2 shrink-0 bg-white px-2.5 py-1.5 rounded-lg border border-neutral-200"
                              >
                                <Shuffle className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                                <label className="text-xs text-neutral-600 whitespace-nowrap">
                                  Draw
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
                                  className="w-16 h-8 text-xs font-mono tabular-nums font-medium text-center bg-neutral-50 border border-neutral-200 rounded-md px-1.5 text-neutral-950 focus:bg-white focus:outline-none focus:border-neutral-900"
                                />
                                <span className="text-xs font-mono tabular-nums text-neutral-500 whitespace-nowrap">
                                  / {questions.length}
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs font-mono tabular-nums text-neutral-500 self-start sm:self-auto shrink-0">
                                {questions.length} items
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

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
                    <div className="mt-5 pt-5 border-t border-neutral-100 grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                      <div>
                        <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                          Question selection rule
                        </label>
                        <select
                          value={quizQuestionLimit}
                          onChange={(e) => setQuizQuestionLimit(Number(e.target.value))}
                          className="w-full h-10 text-sm bg-white border border-neutral-200 rounded-lg px-3 text-neutral-950 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                        >
                          <option value={0}>Include all questions from selected topics</option>
                          <option value={5}>Randomly sample 5 questions</option>
                          <option value={10}>Randomly sample 10 questions</option>
                          <option value={15}>Randomly sample 15 questions</option>
                          <option value={20}>Randomly sample 20 questions</option>
                          <option value={25}>Randomly sample 25 questions</option>
                        </select>
                      </div>

                      <div className="h-10 px-3.5 bg-neutral-50 rounded-lg border border-neutral-200/80 flex items-center justify-between text-xs">
                        <span className="text-neutral-500">
                          {effectiveQuizItems !== totalAvailablePool ? 'Sampled pool' : 'Selected pool'}
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-neutral-950">
                          {effectiveQuizItems !== totalAvailablePool
                            ? `${effectiveQuizItems} / ${totalAvailablePool} items`
                            : `${totalAvailablePool} items`}{' '}
                          <span className="text-neutral-400 font-normal">· {selectedBankTopics.length} topics</span>
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Right Column: Quiz Parameters & Lockdown Enforcement */}
            <div className="lg:col-span-5">
              <div className="bg-white rounded-2xl p-6 sm:p-7 border border-neutral-200/90 space-y-5">
                <div className="pb-4 border-b border-neutral-100">
                  <h2 className="text-base font-semibold text-neutral-950 tracking-tight">
                    2. Assessment parameters
                  </h2>
                  <p className="text-xs text-neutral-500 mt-1">
                    Configure duration, passing threshold, schedule, and lockdown rules.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-neutral-700 mb-1.5">
                      Quiz title
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-neutral-700 mb-1.5">
                        Subject code
                      </label>
                      <input
                        type="text"
                        value={subjectCode}
                        onChange={(e) => setSubjectCode(e.target.value)}
                        className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm text-neutral-950 font-mono focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-neutral-700 mb-1.5">
                        Instructor
                      </label>
                      <input
                        type="text"
                        value={instructorName}
                        onChange={(e) => setInstructorName(e.target.value)}
                        className="w-full h-11 rounded-lg border border-neutral-200 bg-white px-3.5 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                        Time (mins)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={180}
                        value={timeLimitMinutes}
                        onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
                        className="w-full h-10 rounded-lg border border-neutral-200 bg-white px-3 text-sm font-mono tabular-nums text-neutral-950 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                        Passing %
                      </label>
                      <input
                        type="number"
                        min={50}
                        max={100}
                        value={passingPercentage}
                        onChange={(e) => setPassingPercentage(Number(e.target.value))}
                        className="w-full h-10 rounded-lg border border-neutral-200 bg-white px-3 text-sm font-mono tabular-nums text-neutral-950 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                        Max attempts
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={maxAttempts}
                        onChange={(e) => setMaxAttempts(Number(e.target.value))}
                        className="w-full h-10 rounded-lg border border-neutral-200 bg-white px-3 text-sm font-mono tabular-nums text-neutral-950 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                      />
                    </div>
                  </div>

                  {/* Expiration Date & Time */}
                  <div className="pt-4 border-t border-neutral-100 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-neutral-700 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-neutral-400" />
                        <span>Expiration schedule (optional)</span>
                      </label>
                      {(expirationDate || expirationTime) && (
                        <button
                          type="button"
                          onClick={() => {
                            setExpirationDate('');
                            setExpirationTime('');
                          }}
                          className="text-xs font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="date"
                        value={expirationDate}
                        onChange={(e) => setExpirationDate(e.target.value)}
                        className="w-full h-10 text-xs font-mono bg-white border border-neutral-200 rounded-lg px-3 text-neutral-950 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                      />
                      <input
                        type="time"
                        value={expirationTime}
                        onChange={(e) => setExpirationTime(e.target.value)}
                        className="w-full h-10 text-xs font-mono bg-white border border-neutral-200 rounded-lg px-3 text-neutral-950 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                      />
                    </div>
                    <p className="text-xs text-neutral-500">
                      {(() => {
                        const previewIso = buildExpirationIso(expirationDate, expirationTime);
                        return previewIso
                          ? `Closes automatically on ${formatExpirationDateTime(previewIso)}.`
                          : 'Leave blank for no expiration limit.';
                      })()}
                    </p>
                  </div>

                  {/* Lockdown Policy */}
                  <div className="pt-4 border-t border-neutral-100">
                    <label className="block text-xs font-medium text-neutral-700 mb-2">
                      Lockdown policy
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 p-1 bg-neutral-100 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setLockdownStrictness('strict')}
                        className={`py-2 px-2 rounded-lg text-center transition-all cursor-pointer ${
                          lockdownStrictness === 'strict'
                            ? 'bg-white text-neutral-950 shadow-xs'
                            : 'text-neutral-600 hover:text-neutral-900'
                        }`}
                      >
                        <span className="block text-xs font-medium">Strict</span>
                        <span className="block text-[11px] text-neutral-500 font-mono">3 strikes</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setLockdownStrictness('moderate')}
                        className={`py-2 px-2 rounded-lg text-center transition-all cursor-pointer ${
                          lockdownStrictness === 'moderate'
                            ? 'bg-white text-neutral-950 shadow-xs'
                            : 'text-neutral-600 hover:text-neutral-900'
                        }`}
                      >
                        <span className="block text-xs font-medium">Moderate</span>
                        <span className="block text-[11px] text-neutral-500 font-mono">5 strikes</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setLockdownStrictness('relaxed')}
                        className={`py-2 px-2 rounded-lg text-center transition-all cursor-pointer ${
                          lockdownStrictness === 'relaxed'
                            ? 'bg-white text-neutral-950 shadow-xs'
                            : 'text-neutral-600 hover:text-neutral-900'
                        }`}
                      >
                        <span className="block text-xs font-medium">Monitor</span>
                        <span className="block text-[11px] text-neutral-500 font-mono">Log only</span>
                      </button>
                    </div>
                  </div>

                  {/* Randomization Options */}
                  <div className="pt-4 border-t border-neutral-100">
                    <label className="block text-xs font-medium text-neutral-700 mb-2">
                      Randomization
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label
                        className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all select-none ${
                          shuffleQuestions
                            ? 'bg-neutral-50 border-neutral-900'
                            : 'bg-white border-neutral-200 hover:border-neutral-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={shuffleQuestions}
                          onChange={(e) => setShuffleQuestions(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-neutral-950 focus:ring-neutral-900 cursor-pointer accent-neutral-950"
                        />
                        <span className="leading-tight">
                          <span className="block text-xs font-medium text-neutral-900">Shuffle questions</span>
                          <span className="block text-[11px] text-neutral-500 mt-0.5">Randomize item order</span>
                        </span>
                      </label>

                      <label
                        className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all select-none ${
                          shuffleChoices
                            ? 'bg-neutral-50 border-neutral-900'
                            : 'bg-white border-neutral-200 hover:border-neutral-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={shuffleChoices}
                          onChange={(e) => setShuffleChoices(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-neutral-950 focus:ring-neutral-900 cursor-pointer accent-neutral-950"
                        />
                        <span className="leading-tight">
                          <span className="block text-xs font-medium text-neutral-900">Shuffle choices</span>
                          <span className="block text-[11px] text-neutral-500 mt-0.5">Randomize MCQ options</span>
                        </span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Primary CTA */}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleCreateQuizFromSelectedTopics}
                    disabled={selectedBankTopics.length === 0}
                    className="w-full h-11 px-4 bg-neutral-950 hover:bg-neutral-800 text-white font-medium rounded-lg text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Create quiz from selected topics</span>
                  </button>
                  {selectedBankTopics.length === 0 && (
                    <p className="text-xs text-neutral-400 text-center mt-2">
                      Select at least one topic to generate a quiz.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* ACTIVE PUBLISHED ASSESSMENTS SECTION */}
          {publishedAssessments.length > 0 && (
            <div className="bg-white rounded-2xl p-6 sm:p-7 border border-neutral-200/90">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-neutral-100 mb-5">
                <div>
                  <h2 className="text-base font-semibold text-neutral-950 tracking-tight">
                    Published assessments ({publishedAssessments.length})
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Currently published quizzes accessible via QR code or access code.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fetchPublishedAssessments()}
                  className="h-9 px-3.5 text-xs font-medium text-neutral-700 hover:text-neutral-950 bg-white hover:bg-neutral-50 border border-neutral-200 rounded-lg inline-flex items-center gap-1.5 transition-colors self-start sm:self-auto cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingPublished ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {publishedAssessments.map((test) => {
                  const isCurrent = generatedTest?.id === test.id;
                  const expired = isAssessmentExpired(test);
                  return (
                    <div
                      key={test.id}
                      className={`p-4 rounded-xl border transition-all flex flex-col justify-between ${
                        isCurrent
                          ? 'border-neutral-900 bg-neutral-50/70'
                          : 'border-neutral-200 bg-white hover:border-neutral-300'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2.5">
                          <span
                            className={`text-xs font-medium inline-flex items-center gap-1.5 ${
                              expired ? 'text-rose-600' : 'text-emerald-700'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                expired ? 'bg-rose-500' : 'bg-emerald-500'
                              }`}
                            />
                            {expired ? 'Expired' : 'Active'}
                          </span>
                          <span className="font-mono text-xs font-semibold text-neutral-900 bg-neutral-100 px-2 py-0.5 rounded-md tabular-nums">
                            {test.accessCode}
                          </span>
                        </div>
                        <h4 className="font-semibold text-neutral-950 text-sm leading-snug line-clamp-2">
                          {test.title}
                        </h4>
                        <div className="mt-2 text-xs text-neutral-500 space-y-1">
                          <p className="font-mono tabular-nums">
                            {test.subjectCode} · {test.timeLimitMinutes || 45}m · {test.questions?.length || 0} items · {test.totalPoints || 0} pts
                          </p>
                          {test.expiresAt && (
                            <p className={`text-xs flex items-center gap-1 ${expired ? 'text-rose-600' : 'text-amber-700'}`}>
                              <Calendar className="w-3 h-3 shrink-0" />
                              <span>{expired ? 'Closed' : 'Closes'} {formatExpirationDateTime(test.expiresAt)}</span>
                            </p>
                          )}
                          {(test.shuffleQuestions || test.shuffleChoices) && (
                            <p className="text-xs text-neutral-500 flex items-center gap-1">
                              <Shuffle className="w-3 h-3 shrink-0" />
                              <span>
                                {[
                                  test.shuffleQuestions ? 'Questions shuffled' : null,
                                  test.shuffleChoices ? 'Choices shuffled' : null
                                ].filter(Boolean).join(' · ')}
                              </span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-neutral-100 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            selectActiveAssessment(test);
                            setActiveTab('preview');
                          }}
                          className="flex-1 h-9 px-3 bg-neutral-950 hover:bg-neutral-800 text-white rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>View QR</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setTestToDelete(test)}
                          className="h-9 px-3 bg-white hover:bg-rose-50 text-neutral-600 hover:text-rose-700 border border-neutral-200 hover:border-rose-200 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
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
        <div className="mt-8 space-y-6">
          {/* Assessment Switcher if multiple tests exist */}
          {publishedAssessments.length > 1 && (
            <div className="bg-white rounded-2xl p-4 border border-neutral-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-neutral-500 mr-1">
                  Switch quiz:
                </span>
                {publishedAssessments.map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectActiveAssessment(t)}
                    className={`px-3 py-1.5 text-xs font-mono rounded-lg font-medium transition-colors cursor-pointer ${
                      generatedTest?.id === t.id
                        ? 'bg-neutral-950 text-white'
                        : 'bg-neutral-100 hover:bg-neutral-200/70 text-neutral-700'
                    }`}
                  >
                    {t.accessCode} · {t.subjectCode}
                  </button>
                ))}
              </div>
              {generatedTest && (
                <button
                  type="button"
                  onClick={() => setTestToDelete(generatedTest)}
                  className="text-xs font-medium text-rose-600 hover:text-rose-700 px-3 py-1.5 rounded-lg hover:bg-rose-50 inline-flex items-center gap-1.5 self-start sm:self-auto transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete assessment</span>
                </button>
              )}
            </div>
          )}

          {generatedTest ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* QR Code & Access Card */}
              <div className="lg:col-span-5 bg-white rounded-2xl p-6 sm:p-7 border border-neutral-200/90 flex flex-col justify-between space-y-5">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span
                      className={`text-xs font-medium inline-flex items-center gap-1.5 ${
                        isAssessmentExpired(generatedTest) ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isAssessmentExpired(generatedTest) ? 'bg-rose-500' : 'bg-emerald-500'
                        }`}
                      />
                      {isAssessmentExpired(generatedTest) ? 'Quiz expired' : 'Published & active'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTestToDelete(generatedTest)}
                      className="p-1.5 text-neutral-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                      title="Delete this assessment"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <h2 className="text-xl font-semibold text-neutral-950 tracking-tight [text-wrap:balance]">
                    {generatedTest.title}
                  </h2>
                  <p className="text-xs text-neutral-500 mt-1 font-mono tabular-nums">
                    {generatedTest.subjectCode} · {generatedTest.timeLimitMinutes} mins · {generatedTest.questions.length} items · {generatedTest.totalPoints} pts
                  </p>
                  {(generatedTest.shuffleQuestions || generatedTest.shuffleChoices) && (
                    <p className="mt-1.5 text-xs text-neutral-500 inline-flex items-center gap-1.5">
                      <Shuffle className="w-3.5 h-3.5 text-neutral-400" />
                      <span>
                        {[
                          generatedTest.shuffleQuestions ? 'Questions shuffled' : null,
                          generatedTest.shuffleChoices ? 'Choices shuffled' : null
                        ].filter(Boolean).join(' · ')}
                      </span>
                    </p>
                  )}

                  {/* QR Code & Share Link */}
                  <div className="mt-5 p-5 bg-neutral-50 rounded-xl border border-neutral-200/80 text-center flex flex-col items-center">
                    <div className="bg-white p-3 rounded-xl border border-neutral-200/90">
                      {qrCodeDataUrl ? (
                        <img
                          src={qrCodeDataUrl}
                          alt="Cadet Quiz QR Code"
                          className="w-48 h-48 object-contain"
                        />
                      ) : (
                        <div className="w-48 h-48 flex items-center justify-center bg-neutral-50 text-neutral-400">
                          <RefreshCw className="w-5 h-5 animate-spin" />
                        </div>
                      )}
                    </div>

                    <div className="mt-4 pt-4 border-t border-neutral-200/80 w-full text-center">
                      <span className="text-xs text-neutral-500">Access code</span>
                      <p className="text-3xl font-semibold font-mono tracking-[0.2em] text-neutral-950 mt-0.5 tabular-nums">
                        {generatedTest.accessCode}
                      </p>
                    </div>

                    {/* Copy Link */}
                    <div className="mt-4 w-full">
                      <div className="flex items-center gap-1.5 bg-white p-1.5 rounded-lg border border-neutral-200">
                        <input
                          type="text"
                          readOnly
                          value={getAssessmentUrl()}
                          className="w-full text-xs font-mono bg-transparent px-2 text-neutral-600 select-all focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleCopyLink}
                          className="h-8 px-3 bg-neutral-950 hover:bg-neutral-800 text-white rounded-md text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                          title="Copy assessment link for sharing"
                        >
                          {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Expiration Schedule Editor */}
                  <div
                    className={`mt-5 p-4 rounded-xl border space-y-2.5 ${
                      isAssessmentExpired(generatedTest)
                        ? 'bg-rose-50/50 border-rose-200'
                        : 'bg-white border-neutral-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-neutral-700 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-neutral-400" />
                        <span>Expiration schedule</span>
                      </span>
                      {expirationSavedNotice && (
                        <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" /> Updated
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="date"
                        value={editExpDate}
                        onChange={(e) => setEditExpDate(e.target.value)}
                        className="w-full h-9 text-xs font-mono bg-white border border-neutral-200 rounded-lg px-2.5 text-neutral-950 focus:border-neutral-900 focus:outline-none"
                        title="Expiration Date"
                      />
                      <input
                        type="time"
                        value={editExpTime}
                        onChange={(e) => setEditExpTime(e.target.value)}
                        className="w-full h-9 text-xs font-mono bg-white border border-neutral-200 rounded-lg px-2.5 text-neutral-950 focus:border-neutral-900 focus:outline-none"
                        title="Expiration Time"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span
                        className={`text-xs ${
                          isAssessmentExpired(generatedTest) ? 'text-rose-600 font-medium' : 'text-neutral-500'
                        }`}
                      >
                        {generatedTest.expiresAt
                          ? `${isAssessmentExpired(generatedTest) ? 'Expired' : 'Closes'} ${formatExpirationDateTime(generatedTest.expiresAt)}`
                          : 'No expiration set'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(generatedTest.expiresAt || editExpDate || editExpTime) && (
                          <button
                            type="button"
                            disabled={savingExpiration}
                            onClick={() => handleUpdateGeneratedTestExpiration(true)}
                            className="h-8 px-2.5 text-xs font-medium rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer disabled:opacity-50"
                          >
                            Remove
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={savingExpiration || (!editExpDate && !editExpTime)}
                          onClick={() => handleUpdateGeneratedTestExpiration(false)}
                          className="h-8 px-3 text-xs font-medium rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white cursor-pointer disabled:opacity-40"
                        >
                          {savingExpiration ? 'Saving...' : 'Save'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="pt-4 border-t border-neutral-100 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigateToAssessment(generatedTest.id)}
                    className="w-full h-11 px-4 bg-neutral-950 hover:bg-neutral-800 text-white font-medium rounded-lg text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Launch cadet assessment window</span>
                  </button>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={downloadQrCode}
                      className="h-9 px-2 border border-neutral-200 hover:bg-neutral-50 text-neutral-700 text-xs font-medium rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Save QR</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onNavigateToResults(generatedTest.id)}
                      className="h-9 px-2 border border-neutral-200 hover:bg-neutral-50 text-neutral-700 text-xs font-medium rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Results</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTestToDelete(generatedTest)}
                      className="h-9 px-2 border border-neutral-200 hover:border-rose-200 hover:bg-rose-50 text-neutral-600 hover:text-rose-700 text-xs font-medium rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Generated Quiz Items Review Card */}
              <div className="lg:col-span-7 bg-white rounded-2xl p-6 sm:p-7 border border-neutral-200/90">
                <div className="flex items-center justify-between gap-3 pb-5 border-b border-neutral-100 mb-5">
                  <div>
                    <h3 className="text-base font-semibold text-neutral-950 tracking-tight">
                      Assessment items ({generatedTest.questions.length})
                    </h3>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Cognitive classification, answer keys, and point distribution.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('create')}
                    className="h-9 px-3.5 text-xs font-medium text-neutral-700 hover:text-neutral-950 bg-white hover:bg-neutral-50 rounded-lg border border-neutral-200 transition-colors cursor-pointer shrink-0"
                  >
                    Reconfigure quiz
                  </button>
                </div>

                <div className="divide-y divide-neutral-100 max-h-[760px] overflow-y-auto pr-1">
                  {generatedTest.questions.map((q, idx) => (
                    <div key={q.id || idx} className="py-5 first:pt-0 last:pb-0 space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 text-xs text-neutral-500">
                          <span className="font-mono font-semibold text-neutral-950 tabular-nums">
                            Q{idx + 1}
                          </span>
                          <span>·</span>
                          <span className="capitalize">{q.bloomLevel}</span>
                          <span>·</span>
                          <span className="uppercase font-mono text-[11px]">{q.format}</span>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-neutral-600">
                          {q.points} {q.points === 1 ? 'pt' : 'pts'}
                        </span>
                      </div>

                      <div className="text-sm text-neutral-900 leading-relaxed">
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
                                className={`px-3 py-2 rounded-lg text-xs flex items-center justify-between border ${
                                  isCorrect
                                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950 font-medium'
                                    : 'bg-neutral-50/70 border-neutral-200/70 text-neutral-700'
                                }`}
                              >
                                <div className="flex items-center gap-2.5">
                                  <span
                                    className={`w-5 h-5 rounded-md flex items-center justify-center font-mono text-[11px] font-semibold shrink-0 ${
                                      isCorrect ? 'bg-emerald-600 text-white' : 'bg-white border border-neutral-200 text-neutral-600'
                                    }`}
                                  >
                                    {letter}
                                  </span>
                                  <span>
                                    <MathRenderer text={opt} inline />
                                  </span>
                                </div>
                                {isCorrect && (
                                  <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1 shrink-0">
                                    <Check className="w-3.5 h-3.5" /> Correct
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {q.format === 'identification' && (
                        <div className="px-3 py-2 bg-emerald-50/70 rounded-lg border border-emerald-200 text-xs text-emerald-900">
                          <span className="font-medium text-emerald-700">Answer key: </span>
                          <span className="font-mono font-semibold">
                            <MathRenderer text={q.correctAnswer || ''} inline />
                          </span>
                        </div>
                      )}

                      {q.format === 'essay' && q.sampleAnswer && (
                        <div className="p-3 bg-neutral-50 rounded-lg border border-neutral-200/80 text-xs text-neutral-600">
                          <span className="font-medium text-neutral-800 block mb-1">
                            Model response
                          </span>
                          <div className="leading-relaxed">
                            <MathRenderer text={q.sampleAnswer} />
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl p-12 border border-neutral-200/90 text-center">
              <div className="w-11 h-11 rounded-full bg-neutral-100 flex items-center justify-center mx-auto text-neutral-500 mb-4">
                <QrCode className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-neutral-950">No assessment selected</h3>
              <p className="text-sm text-neutral-500 max-w-md mx-auto mt-1 mb-6">
                Create a new quiz or select an active published assessment to view its QR code and items.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('create')}
                className="h-10 px-5 bg-neutral-950 hover:bg-neutral-800 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
              >
                Open Quiz Generator
              </button>
            </div>
          )}
        </div>
      ) : activeTab === 'bank' ? (
        /* QUESTION BANK SCREEN WITH TOPIC ADD / EDIT / DELETE */
        <div className="mt-8">
          <div
            onDragOver={handleXmlDragOver}
            onDragLeave={handleXmlDragLeave}
            onDrop={handleXmlDrop}
            className={`bg-white rounded-2xl p-6 sm:p-7 border transition-all relative ${
              xmlIsDragging ? 'border-neutral-900 ring-2 ring-neutral-900/10' : 'border-neutral-200/90'
            }`}
          >
            {/* Dragging Overlay */}
            {xmlIsDragging && (
              <div className="absolute inset-0 z-20 bg-white/90 backdrop-blur-xs border-2 border-dashed border-neutral-900 rounded-2xl flex flex-col items-center justify-center pointer-events-none">
                <div className="w-12 h-12 rounded-full bg-neutral-950 text-white flex items-center justify-center mb-3">
                  <UploadCloud className="w-6 h-6" />
                </div>
                <h3 className="text-base font-semibold text-neutral-950">
                  Drop Moodle XML file to import questions
                </h3>
              </div>
            )}

            {/* Question Bank Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-neutral-100 mb-6">
              <div>
                <h2 className="text-lg font-semibold text-neutral-950 tracking-tight">
                  Question bank
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Organize topics, author items with LaTeX formulas, or import from Moodle XML.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddingTopic(true)}
                  className="h-10 px-4 bg-neutral-950 hover:bg-neutral-800 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add topic</span>
                </button>

                <label className="cursor-pointer h-10 px-4 bg-white hover:bg-neutral-50 text-neutral-800 text-sm font-medium rounded-lg transition-colors border border-neutral-200 inline-flex items-center gap-1.5">
                  <UploadCloud className="w-4 h-4 text-neutral-500" />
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

            {/* Drag & Drop Dropzone */}
            <div className="relative mb-6 px-5 py-6 border border-dashed border-neutral-300 hover:border-neutral-400 bg-neutral-50/70 hover:bg-neutral-50 rounded-xl transition-colors text-center cursor-pointer">
              <input
                type="file"
                accept=".xml"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                onChange={handleImportMoodleXML}
                title="Drag & drop Moodle XML file here or click to select"
              />
              <div className="flex flex-col items-center justify-center gap-1.5 pointer-events-none">
                <UploadCloud className="w-5 h-5 text-neutral-400" />
                <p className="text-sm text-neutral-700">
                  Drag and drop a Moodle XML file here, or{' '}
                  <span className="font-medium text-neutral-950 underline underline-offset-4">
                    browse files
                  </span>
                </p>
                <p className="text-xs text-neutral-500">
                  Supports standard Moodle XML exports (.xml) with multiple choice, essay, and rationale fields.
                </p>
              </div>
            </div>

            {/* Inline Add Topic Form */}
            {isAddingTopic && (
              <div className="p-4 bg-neutral-50 border border-neutral-200 rounded-xl mb-6 flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
                <div className="flex-1">
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    New topic name
                  </label>
                  <input
                    type="text"
                    value={newTopicTitle}
                    onChange={(e) => setNewTopicTitle(e.target.value)}
                    placeholder="e.g. Navigational Instruments & ECDIS"
                    className="w-full h-10 text-sm bg-white border border-neutral-200 rounded-lg px-3.5 text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                    autoFocus
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAddTopic}
                    className="h-10 px-4 bg-neutral-950 hover:bg-neutral-800 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
                  >
                    Save topic
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingTopic(false);
                      setNewTopicTitle('');
                    }}
                    className="h-10 px-3.5 bg-white hover:bg-neutral-50 text-neutral-700 text-sm font-medium rounded-lg border border-neutral-200 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {Object.keys(questionBank).length === 0 ? (
              <div className="text-center py-12 border border-dashed border-neutral-200 rounded-xl">
                <p className="text-sm font-medium text-neutral-700">No topics in your question bank yet.</p>
                <p className="text-xs text-neutral-500 mt-1">
                  Click "Add topic" above or upload a Moodle XML file to get started.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {(Object.entries(questionBank) as [string, Question[]][]).map(([topic, questions]) => (
                  <div key={topic} className="border border-neutral-200 rounded-xl overflow-hidden">
                    {/* Topic Header Bar */}
                    <div className="bg-neutral-50/80 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                      {editingTopicId === topic ? (
                        <div className="flex items-center gap-2 flex-1 max-w-md">
                          <input
                            type="text"
                            className="flex-1 h-9 text-sm bg-white border border-neutral-300 rounded-lg px-3 text-neutral-950 focus:border-neutral-900 focus:outline-none"
                            value={editingTopicName}
                            onChange={(e) => setEditingTopicName(e.target.value)}
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameTopic(topic)}
                            className="h-9 px-3 bg-neutral-950 hover:bg-neutral-800 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTopicId(null)}
                            className="h-9 px-3 bg-white hover:bg-neutral-100 text-neutral-700 text-xs font-medium rounded-lg border border-neutral-200 transition-colors cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleTopicCollapse(topic)}
                            className="flex items-center gap-2 cursor-pointer text-left focus:outline-none min-w-0"
                          >
                            {collapsedTopics[topic] ? (
                              <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-neutral-400 shrink-0" />
                            )}
                            <h3 className="text-sm font-semibold text-neutral-950 select-none truncate">
                              {topic}
                            </h3>
                          </button>
                          <span className="text-xs font-mono tabular-nums text-neutral-500">
                            · {questions.length} {questions.length === 1 ? 'item' : 'items'}
                          </span>
                        </div>
                      )}

                      {!editingTopicId && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenAddQuestionModal(topic)}
                            className="h-8 px-3 bg-neutral-950 hover:bg-neutral-800 text-white text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add question</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingTopicId(topic);
                              setEditingTopicName(topic);
                            }}
                            className="h-8 px-2.5 bg-white hover:bg-neutral-100 text-neutral-700 text-xs font-medium rounded-lg border border-neutral-200 transition-colors inline-flex items-center gap-1 cursor-pointer"
                            title="Rename Topic"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-neutral-500" />
                            <span>Rename</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenDeleteTopicModal(topic)}
                            className="h-8 w-8 inline-flex items-center justify-center text-neutral-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            title="Delete Topic"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Topic Questions List */}
                    {!collapsedTopics[topic] && (
                      <div className="bg-white max-h-[460px] overflow-y-auto divide-y divide-neutral-100 border-t border-neutral-200/80">
                        {questions.length === 0 ? (
                          <p className="text-xs text-neutral-400 py-6 text-center">
                            No questions in this topic yet. Click "Add question" to create one.
                          </p>
                        ) : (
                          questions.map((q, idx) => (
                            <div
                              key={q.id + idx}
                              className="p-4 text-xs text-neutral-700 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-neutral-50/40 transition-colors"
                            >
                              <div className="flex-1 min-w-0 space-y-2">
                                <div className="flex items-center gap-2 text-xs text-neutral-500">
                                  <span className="font-mono font-semibold text-neutral-900 tabular-nums">
                                    #{idx + 1}
                                  </span>
                                  <span>·</span>
                                  <span className="capitalize">{q.bloomLevel || 'remembering'}</span>
                                  <span>·</span>
                                  <span className="uppercase font-mono text-[11px]">{q.format}</span>
                                  <span>·</span>
                                  <span className="font-mono tabular-nums">{q.points || 2} pts</span>
                                </div>

                                <div className="text-sm text-neutral-900 leading-relaxed">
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
                                          className={`px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-2 border ${
                                            isCorrect
                                              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950 font-medium'
                                              : 'bg-neutral-50/70 border-neutral-200/70 text-neutral-600'
                                          }`}
                                        >
                                          <span
                                            className={`w-4 h-4 rounded text-[10px] font-mono font-semibold flex items-center justify-center shrink-0 ${
                                              isCorrect ? 'bg-emerald-600 text-white' : 'bg-white border border-neutral-200 text-neutral-500'
                                            }`}
                                          >
                                            {letter}
                                          </span>
                                          <span className="truncate">
                                            <MathRenderer text={opt} inline />
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                {q.format !== 'mcq' && q.correctAnswer && (
                                  <div className="text-xs text-emerald-800 bg-emerald-50/70 px-2.5 py-1.5 rounded-lg border border-emerald-200 inline-flex items-center gap-1.5">
                                    <span className="font-medium text-emerald-700">Key:</span>
                                    <span className="font-mono font-semibold">
                                      <MathRenderer text={q.correctAnswer} inline />
                                    </span>
                                  </div>
                                )}

                                {q.explanation && (
                                  <div className="text-xs text-neutral-600 bg-neutral-50 p-2.5 rounded-lg border border-neutral-200/70">
                                    <span className="font-medium text-neutral-800 mr-1">Rationale:</span>
                                    <MathRenderer text={q.explanation} />
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center justify-end gap-1 shrink-0 self-end sm:self-start">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditQuestionModal(topic, idx, q)}
                                  className="p-1.5 text-neutral-400 hover:text-neutral-950 hover:bg-neutral-100 rounded-lg transition-colors cursor-pointer"
                                  title="Edit Question"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setQuestionBank(prev => {
                                      const newBank = { ...prev };
                                      newBank[topic] = newBank[topic].filter((_, qIdx) => qIdx !== idx);
                                      return newBank;
                                    });
                                  }}
                                  className="p-1.5 text-neutral-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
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
        <div className="mt-8">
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
        <div className="fixed inset-0 z-50 bg-neutral-950/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-neutral-200 shadow-xl max-w-2xl w-full p-6 space-y-5 font-sans max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between pb-4 border-b border-neutral-100">
              <div>
                <h3 className="text-lg font-semibold text-neutral-950 tracking-tight">
                  {questionModal.editIndex !== null ? 'Edit question' : 'Add question'}
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Topic: {questionModal.topic}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuestionModal(prev => ({ ...prev, isOpen: false }))}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Question Stem */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-neutral-700">
                    Question stem
                  </label>
                  <span className="text-[11px] text-neutral-400">
                    LaTeX math: <code className="bg-neutral-100 px-1 py-0.5 rounded text-neutral-700">$...$</code> or <code className="bg-neutral-100 px-1 py-0.5 rounded text-neutral-700">$$...$$</code>
                  </span>
                </div>

                <div className="mb-2">
                  <LatexQuickToolbar
                    label="Stem math"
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
                  className="w-full text-sm bg-white border border-neutral-200 rounded-lg p-3 text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10"
                  placeholder="Enter question text (e.g. Calculate the kinetic energy $E_k = \frac{1}{2}mv^2$ for a 2kg mass...)"
                />

                {questionModal.stem && (questionModal.stem.includes('$') || questionModal.stem.includes('\\(') || questionModal.stem.includes('\\[')) && (
                  <div className="mt-2 p-3 bg-neutral-50 border border-neutral-200 rounded-lg text-xs">
                    <span className="font-medium text-neutral-500 block mb-1">Live math preview</span>
                    <div className="text-neutral-950">
                      <MathRenderer text={questionModal.stem} />
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Format
                  </label>
                  <select
                    value={questionModal.format}
                    onChange={(e) => setQuestionModal(prev => ({ ...prev, format: e.target.value as QuestionFormat }))}
                    className="w-full h-10 text-sm bg-white border border-neutral-200 rounded-lg px-3 text-neutral-950 focus:border-neutral-900 focus:outline-none"
                  >
                    <option value="mcq">Multiple Choice</option>
                    <option value="identification">Identification</option>
                    <option value="essay">Essay / Rubric</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Bloom&apos;s taxonomy
                  </label>
                  <select
                    value={questionModal.bloomLevel}
                    onChange={(e) => setQuestionModal(prev => ({ ...prev, bloomLevel: e.target.value as BloomsLevel }))}
                    className="w-full h-10 text-sm bg-white border border-neutral-200 rounded-lg px-3 text-neutral-950 focus:border-neutral-900 focus:outline-none"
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
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Points
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={questionModal.points}
                    onChange={(e) => setQuestionModal(prev => ({ ...prev, points: Number(e.target.value) }))}
                    className="w-full h-10 text-sm font-mono tabular-nums bg-white border border-neutral-200 rounded-lg px-3 text-neutral-950 focus:border-neutral-900 focus:outline-none"
                  />
                </div>
              </div>

              {/* MCQ Options */}
              {questionModal.format === 'mcq' && (
                <div className="space-y-3 bg-neutral-50 p-4 rounded-xl border border-neutral-200/80">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <label className="block text-xs font-medium text-neutral-800">
                      Choices &amp; answer key
                    </label>
                    <span className="text-[11px] text-neutral-500">
                      Insert formula into the focused option
                    </span>
                  </div>

                  <LatexQuickToolbar
                    label="Choice math"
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
                          className={`p-2 rounded-lg border transition-colors ${
                            isTargeted
                              ? 'bg-white border-neutral-900'
                              : 'bg-white border-neutral-200'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setModalChoiceTarget(idx)}
                              title={`Focus Option ${letter} for formula insertion`}
                              className={`w-7 h-7 rounded-md font-mono font-semibold text-xs flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                isTargeted
                                  ? 'bg-neutral-950 text-white'
                                  : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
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
                              placeholder={`Option ${letter}`}
                              className="flex-1 h-9 text-sm border border-neutral-200 rounded-lg px-2.5 text-neutral-950 focus:outline-none focus:border-neutral-900 bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setModalChoiceTarget(idx);
                                setQuestionModal(prev => ({ ...prev, correctAnswer: letter }));
                              }}
                              className={`h-9 px-3 text-xs font-medium rounded-lg border transition-colors shrink-0 cursor-pointer ${
                                isCorrect
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50'
                              }`}
                            >
                              {isCorrect ? 'Correct' : 'Set key'}
                            </button>
                          </div>

                          {hasMath && (
                            <div className="mt-1.5 pl-9 text-xs flex items-center gap-2 text-neutral-700">
                              <span className="text-[11px] text-neutral-400 shrink-0">Preview:</span>
                              <MathRenderer text={opt} inline />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Identification Correct Answer */}
              {questionModal.format === 'identification' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-neutral-700">
                      Correct answer keyword or formula
                    </label>
                    <span className="text-[11px] text-neutral-400">
                      Supports <code className="bg-neutral-100 px-1 py-0.5 rounded text-neutral-700">$...$</code>
                    </span>
                  </div>

                  <LatexQuickToolbar
                    label="Key math"
                    onInsert={(template) => setQuestionModal(prev => ({
                      ...prev,
                      correctAnswer: (prev.correctAnswer ? prev.correctAnswer + ' ' : '') + template
                    }))}
                  />

                  <input
                    type="text"
                    value={questionModal.correctAnswer}
                    onChange={(e) => setQuestionModal(prev => ({ ...prev, correctAnswer: e.target.value }))}
                    className="w-full h-10 text-sm font-mono bg-white border border-neutral-200 rounded-lg px-3 text-neutral-950 focus:border-neutral-900 focus:outline-none"
                    placeholder="e.g. Safe Speed or $F = ma$"
                  />

                  {questionModal.correctAnswer && (questionModal.correctAnswer.includes('$') || questionModal.correctAnswer.includes('\\')) && (
                    <div className="p-2.5 bg-emerald-50/70 border border-emerald-200 rounded-lg text-xs flex items-center gap-2">
                      <span className="font-medium text-emerald-800">Preview:</span>
                      <MathRenderer text={questionModal.correctAnswer} inline />
                    </div>
                  )}
                </div>
              )}

              {/* Essay Sample Answer */}
              {questionModal.format === 'essay' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-neutral-700">
                      Model response / rubric criteria
                    </label>
                    <span className="text-[11px] text-neutral-400">
                      Supports <code className="bg-neutral-100 px-1 py-0.5 rounded text-neutral-700">$...$</code>
                    </span>
                  </div>

                  <LatexQuickToolbar
                    label="Rubric math"
                    onInsert={(template) => setQuestionModal(prev => ({
                      ...prev,
                      sampleAnswer: (prev.sampleAnswer ? prev.sampleAnswer + ' ' : '') + template
                    }))}
                  />

                  <textarea
                    value={questionModal.sampleAnswer}
                    onChange={(e) => setQuestionModal(prev => ({ ...prev, sampleAnswer: e.target.value }))}
                    rows={3}
                    className="w-full text-sm bg-white border border-neutral-200 rounded-lg p-3 text-neutral-950 focus:border-neutral-900 focus:outline-none"
                    placeholder="Provide model answer criteria for manual grading..."
                  />

                  {questionModal.sampleAnswer && (questionModal.sampleAnswer.includes('$') || questionModal.sampleAnswer.includes('\\')) && (
                    <div className="p-3 bg-neutral-50 border border-neutral-200 rounded-lg text-xs">
                      <span className="font-medium text-neutral-500 block mb-1">Live math preview</span>
                      <MathRenderer text={questionModal.sampleAnswer} />
                    </div>
                  )}
                </div>
              )}

              {/* Explanation / Rationale */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-neutral-700">
                    Explanation / rationale (optional)
                  </label>
                  <span className="text-[11px] text-neutral-400">
                    Supports <code className="bg-neutral-100 px-1 py-0.5 rounded text-neutral-700">$...$</code>
                  </span>
                </div>

                <LatexQuickToolbar
                  label="Rationale math"
                  onInsert={(template) => setQuestionModal(prev => ({
                    ...prev,
                    explanation: (prev.explanation ? prev.explanation + ' ' : '') + template
                  }))}
                />

                <textarea
                  value={questionModal.explanation}
                  onChange={(e) => setQuestionModal(prev => ({ ...prev, explanation: e.target.value }))}
                  rows={2}
                  className="w-full text-sm bg-white border border-neutral-200 rounded-lg p-3 text-neutral-950 focus:border-neutral-900 focus:outline-none"
                  placeholder="Reference rationale or derivation for post-assessment review..."
                />

                {questionModal.explanation && (questionModal.explanation.includes('$') || questionModal.explanation.includes('\\(') || questionModal.explanation.includes('\\[')) && (
                  <div className="p-3 bg-neutral-50 border border-neutral-200 rounded-lg text-xs">
                    <span className="font-medium text-neutral-500 block mb-1">Live math preview</span>
                    <MathRenderer text={questionModal.explanation} />
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-neutral-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuestionModal(prev => ({ ...prev, isOpen: false }))}
                className="h-10 px-4 bg-white hover:bg-neutral-50 text-neutral-700 border border-neutral-200 text-sm font-medium rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveQuestionModal}
                className="h-10 px-5 bg-neutral-950 hover:bg-neutral-800 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
              >
                Save question
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE TOPIC CONFIRMATION MODAL */}
      {deleteTopicModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-neutral-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 shadow-xl max-w-md w-full p-6 space-y-4 font-sans">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-neutral-950">Delete topic?</h3>
                <p className="text-sm text-neutral-600 mt-1 leading-relaxed">
                  Are you sure you want to permanently remove{' '}
                  <strong className="font-medium text-neutral-950">&ldquo;{deleteTopicModal.topic}&rdquo;</strong> and all{' '}
                  <strong className="font-medium text-neutral-950">
                    {questionBank[deleteTopicModal.topic]?.length || 0}
                  </strong>{' '}
                  questions in it?
                </p>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTopicModal({ isOpen: false, topic: '' })}
                className="h-10 px-4 bg-white hover:bg-neutral-50 text-neutral-700 border border-neutral-200 text-sm font-medium rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteTopic}
                className="h-10 px-4 bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete topic</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE PUBLISHED ASSESSMENT CONFIRMATION MODAL */}
      {testToDelete && (
        <div className="fixed inset-0 z-50 bg-neutral-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 shadow-xl max-w-md w-full p-6 space-y-4 font-sans">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-neutral-950">Delete published assessment?</h3>
                <p className="text-xs font-mono text-neutral-500 mt-0.5">
                  Code: {testToDelete.accessCode}
                </p>
              </div>
            </div>

            <p className="text-sm text-neutral-600 leading-relaxed">
              This will permanently delete{' '}
              <strong className="font-medium text-neutral-950">&ldquo;{testToDelete.title}&rdquo;</strong> ({testToDelete.subjectCode}), deactivate its QR code, and remove it from cadet terminals.
            </p>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeletingTest}
                onClick={() => setTestToDelete(null)}
                className="h-10 px-4 bg-white hover:bg-neutral-50 text-neutral-700 border border-neutral-200 text-sm font-medium rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingTest}
                onClick={handleDeletePublishedTest}
                className="h-10 px-4 bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isDeletingTest ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Delete assessment</span>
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
