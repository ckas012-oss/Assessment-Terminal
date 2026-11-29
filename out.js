import { jsx, jsxs } from "react/jsx-runtime";
import { useState, useRef, useEffect } from "react";
import QRCode from "qrcode";
import {
  UploadCloud,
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
  ChevronDown,
  ChevronRight,
  Trash2,
  AlertCircle,
  Download,
  Plus,
  Edit3,
  X,
  CheckSquare,
  Square
} from "lucide-react";
import { assessmentApi } from "../services/api";
import { defaultDistribution, sampleTests } from "../data/sampleTests";
import { parseDocumentFile, fileToBase64 } from "../utils/documentParser";
import { parseMoodleXML } from "../utils/moodleParser";
const BLOOM_DETAILS = {
  remembering: {
    label: "1. Remembering",
    color: "bg-sky-100 text-sky-800 border-sky-300",
    desc: "Recall facts and basic concepts (Define, list, state, name)"
  },
  understanding: {
    label: "2. Understanding",
    color: "bg-emerald-100 text-emerald-800 border-emerald-300",
    desc: "Explain ideas or concepts (Classify, describe, explain, identify)"
  },
  applying: {
    label: "3. Applying",
    color: "bg-amber-100 text-amber-800 border-amber-300",
    desc: "Use information in practical situations (Execute, solve, implement)"
  },
  analyzing: {
    label: "4. Analyzing",
    color: "bg-orange-100 text-orange-800 border-orange-300",
    desc: "Draw connections among ideas (Differentiate, organize, relate)"
  },
  evaluating: {
    label: "5. Evaluating",
    color: "bg-rose-100 text-rose-800 border-rose-300",
    desc: "Justify a stance or tactical decision (Appraise, defend, judge)"
  },
  creating: {
    label: "6. Creating",
    color: "bg-purple-100 text-purple-800 border-purple-300",
    desc: "Produce new or original work (Design, formulate, construct)"
  }
};
export const InstructorPortal = ({
  onNavigateToAssessment,
  onNavigateToResults
}) => {
  const [title, setTitle] = useState("");
  const [subjectCode, setSubjectCode] = useState("");
  const [instructorName, setInstructorName] = useState("Capt. E. V. Ramirez, MM");
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(45);
  const [passingPercentage, setPassingPercentage] = useState(75);
  const [lockdownStrictness, setLockdownStrictness] = useState("strict");
  const [instructions, setInstructions] = useState("Full-screen mode is strictly enforced. Any window-blur, tab-switch, right-click, or copy-paste event is permanently logged. Three infractions trigger automatic submission.");
  const [referenceFile, setReferenceFile] = useState(null);
  const [referenceFileBase64, setReferenceFileBase64] = useState("");
  const [referenceText, setReferenceText] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [parsingError, setParsingError] = useState(null);
  const [extractionStats, setExtractionStats] = useState(null);
  const [showReferencePreview, setShowReferencePreview] = useState(false);
  const fileInputRef = useRef(null);
  const [distribution, setDistribution] = useState(defaultDistribution);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedTest, setGeneratedTest] = useState(null);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [activeTab, setActiveTab] = useState("create");
  const [generationStepText, setGenerationStepText] = useState("");
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [collapsedTopics, setCollapsedTopics] = useState({});
  const toggleTopicCollapse = (topic) => {
    setCollapsedTopics((prev) => ({ ...prev, [topic]: !prev[topic] }));
  };
  const [questionBank, setQuestionBank] = useState(() => {
    try {
      const saved = localStorage.getItem("cadet_eval_question_bank");
      if (saved !== null) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.warn("Failed to load question bank from localStorage", e);
    }
    const defaultBank = {};
    if (sampleTests && sampleTests.length > 0) {
      sampleTests.forEach((test) => {
        const cat = test.subjectCode ? `${test.subjectCode} - ${test.title}` : test.title;
        defaultBank[cat] = test.questions || [];
      });
    }
    return defaultBank;
  });
  useEffect(() => {
    try {
      localStorage.setItem("cadet_eval_question_bank", JSON.stringify(questionBank));
    } catch (e) {
      console.warn("Failed to save question bank to localStorage", e);
    }
  }, [questionBank]);
  const [isAddingTopic, setIsAddingTopic] = useState(false);
  const [newTopicTitle, setNewTopicTitle] = useState("");
  const [editingTopicId, setEditingTopicId] = useState(null);
  const [editingTopicName, setEditingTopicName] = useState("");
  const [deleteTopicModal, setDeleteTopicModal] = useState({ isOpen: false, topic: "" });
  const [xmlIsDragging, setXmlIsDragging] = useState(false);
  const [selectedBankTopics, setSelectedBankTopics] = useState([]);
  const [quizQuestionLimit, setQuizQuestionLimit] = useState(0);
  const [showAiReferenceSection, setShowAiReferenceSection] = useState(false);
  useEffect(() => {
    const keys = Object.keys(questionBank);
    if (keys.length > 0 && selectedBankTopics.length === 0) {
      setSelectedBankTopics(keys);
    }
  }, [questionBank]);
  const [questionModal, setQuestionModal] = useState({
    isOpen: false,
    topic: "",
    editIndex: null,
    stem: "",
    format: "mcq",
    bloomLevel: "remembering",
    points: 2,
    options: ["", "", "", ""],
    correctAnswer: "A",
    explanation: "",
    sampleAnswer: ""
  });
  const updateCount = (level, format, delta) => {
    setDistribution((prev) => {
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
  const totalMcq = Object.values(distribution).reduce((acc, row) => acc + (row.mcq || 0), 0);
  const totalIdent = Object.values(distribution).reduce((acc, row) => acc + (row.identification || 0), 0);
  const totalEssay = Object.values(distribution).reduce((acc, row) => acc + (row.essay || 0), 0);
  const totalQuestions = totalMcq + totalIdent + totalEssay;
  const estimatedPoints = totalMcq * 2 + totalIdent * 3 + totalEssay * 10;
  const processUploadedFile = async (file) => {
    setIsUploading(true);
    setParsingError(null);
    const fileName = file.name;
    const fileSize = `${(file.size / 1024).toFixed(1)} KB`;
    const extension = fileName.split(".").pop()?.toLowerCase();
    setReferenceFile({
      name: fileName,
      size: fileSize,
      type: file.type || extension || "document"
    });
    try {
      try {
        const b64 = await fileToBase64(file);
        setReferenceFileBase64(b64);
      } catch (b64Err) {
        console.warn("Base64 encoding warning:", b64Err);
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
          const cleanName = fileName.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " ");
          setTitle(`${cleanName.charAt(0).toUpperCase() + cleanName.slice(1)} Assessment`);
        }
      } else {
        throw new Error(parseResult.error || "Failed to extract text from document");
      }
    } catch (err) {
      console.error("File parsing error:", err);
      setParsingError(err?.message || "Unable to parse document format.");
      try {
        const rawText = await file.text();
        if (rawText && rawText.length > 50 && !rawText.startsWith("%PDF")) {
          setReferenceText(rawText);
        }
      } catch {
      }
    } finally {
      setIsUploading(false);
      setShowReferencePreview(true);
    }
  };
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processUploadedFile(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };
  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };
  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };
  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget)) return;
    setIsDragging(false);
  };
  const handleDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      await processUploadedFile(files[0]);
    }
  };
  const applyPreset = (preset) => {
    if (preset === "balanced") {
      setDistribution({
        remembering: { mcq: 2, identification: 1, essay: 0 },
        understanding: { mcq: 2, identification: 1, essay: 0 },
        applying: { mcq: 2, identification: 1, essay: 1 },
        analyzing: { mcq: 1, identification: 0, essay: 1 },
        evaluating: { mcq: 1, identification: 0, essay: 1 },
        creating: { mcq: 0, identification: 0, essay: 1 }
      });
    } else if (preset === "rigorous") {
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
  const handleCreateQuizFromSelectedTopics = async () => {
    if (selectedBankTopics.length === 0) {
      alert("Please select at least one topic from the Question Bank.");
      return;
    }
    let questionPool = [];
    selectedBankTopics.forEach((topic) => {
      if (questionBank[topic]) {
        questionPool = [...questionPool, ...questionBank[topic]];
      }
    });
    if (questionPool.length === 0) {
      alert("The selected topic(s) do not contain any questions yet. Please add questions to the topic or select topics with existing items.");
      return;
    }
    let finalQuestions = [...questionPool];
    if (quizQuestionLimit > 0 && quizQuestionLimit < questionPool.length) {
      const shuffled = [...questionPool];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      finalQuestions = shuffled.slice(0, quizQuestionLimit);
    }
    const quizTitle = title.trim() || (selectedBankTopics.length === 1 ? `${selectedBankTopics[0]} Quiz` : `Question Bank Quiz (${selectedBankTopics.length} Topics)`);
    const quizSubjectCode = subjectCode.trim() || "GEN-101";
    const accessCode = `CADET-${Math.floor(1e3 + Math.random() * 9e3)}`;
    const totalPoints = finalQuestions.reduce((sum, q) => sum + (q.points || 2), 0);
    const testPayload = {
      id: `test-${Date.now().toString(36)}`,
      accessCode,
      title: quizTitle,
      subjectCode: quizSubjectCode,
      instructorName: instructorName || "Capt. Instructor",
      timeLimitMinutes: timeLimitMinutes || 45,
      passingPercentage: passingPercentage || 75,
      lockdownStrictness: lockdownStrictness || "strict",
      maxAttempts: maxAttempts || 1,
      instructions: instructions || "Quiz generated from Question Bank.",
      distribution: defaultDistribution,
      questions: finalQuestions,
      totalPoints,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      status: "active",
      generationSource: "algorithmic"
    };
    try {
      await fetch("/api/tests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(testPayload)
      });
    } catch (e) {
      console.warn("Saved quiz to local state.", e);
    }
    setGeneratedTest(testPayload);
    const targetAssessmentUrl = `${window.location.origin}/assessment.html?testId=${testPayload.id}`;
    const qr = await QRCode.toDataURL(targetAssessmentUrl, {
      width: 320,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" }
    });
    setQrCodeDataUrl(qr);
    setActiveTab("preview");
  };
  const handleGenerateTest = async () => {
    if (totalQuestions === 0) {
      alert("Please specify at least one question in the Bloom\u2019s Taxonomy distribution matrix.");
      return;
    }
    if (!referenceText || referenceText.trim().length < 20) {
      alert("Please upload a reference document or enter syllabus text before generating AI questions.");
      return;
    }
    setIsGenerating(true);
    setGenerationStepText("Grounding test synthesis strictly on uploaded reference material...");
    try {
      const stepTimer1 = setTimeout(() => setGenerationStepText("Generating Bloom\u2019s aligned questions, options, and distractors..."), 1200);
      const stepTimer2 = setTimeout(() => setGenerationStepText("Formulating Identification terms and Essay rubrics..."), 2400);
      const result = await assessmentApi.generateTest({
        title: title || "AI Generated Assessment",
        subjectCode: subjectCode || "GEN-101",
        instructorName,
        timeLimitMinutes,
        passingPercentage,
        lockdownStrictness,
        maxAttempts,
        instructions,
        referenceMaterialName: referenceFile?.name,
        referenceText,
        fileBase64: referenceFileBase64 || void 0,
        fileName: referenceFile?.name,
        mimeType: referenceFile?.type,
        distribution
      });
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      if (result.success && result.test) {
        setGeneratedTest(result.test);
        setActiveTab("preview");
        const categoryName = result.test.subjectCode ? `${result.test.subjectCode} - ${result.test.title}` : result.test.title || "General Assessment";
        if (result.test.questions && result.test.questions.length > 0) {
          const genQuestions = result.test.questions;
          setQuestionBank((prev) => {
            const existing = prev[categoryName] || [];
            const existingStems = new Set(existing.map((q) => q.stem));
            const filteredNew = genQuestions.filter((q) => !existingStems.has(q.stem));
            return {
              ...prev,
              [categoryName]: [...existing, ...filteredNew]
            };
          });
        }
        const targetAssessmentUrl = `${window.location.origin}/assessment.html?testId=${result.test.id}`;
        const qr = await QRCode.toDataURL(targetAssessmentUrl, {
          width: 320,
          margin: 2,
          color: { dark: "#0f172a", light: "#ffffff" }
        });
        setQrCodeDataUrl(qr);
      } else {
        alert(result.error || "Failed to generate test");
      }
    } catch (err) {
      alert("Error during test generation: " + (err.message || "Unknown error"));
    } finally {
      setIsGenerating(false);
      setGenerationStepText("");
    }
  };
  const getAssessmentUrl = () => {
    if (!generatedTest) return "";
    return `${window.location.origin}/assessment.html?testId=${generatedTest.id}`;
  };
  const handleCopyLink = () => {
    const url = getAssessmentUrl();
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2e3);
  };
  const downloadQrCode = () => {
    if (!qrCodeDataUrl) return;
    const a = document.createElement("a");
    a.href = qrCodeDataUrl;
    a.download = `CadetEval_QR_${generatedTest?.accessCode || "Test"}.png`;
    a.click();
  };
  const processMoodleXmlFile = (file) => {
    if (!file) return;
    const fileName = file.name || "imported_questions.xml";
    const isXml = fileName.toLowerCase().endsWith(".xml") || file.type.toLowerCase().includes("xml") || file.type === "text/plain" || file.type === "";
    if (!isXml) {
      alert("Invalid file format. Please upload a valid Moodle XML file (.xml).");
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result;
        if (!content || !content.trim()) {
          alert("The uploaded XML file is empty.");
          return;
        }
        const questions = parseMoodleXML(content);
        if (questions && questions.length > 0) {
          const topicName = fileName.replace(/\.xml$/i, "").trim() || "Imported XML Bank";
          setQuestionBank((prev) => ({
            ...prev,
            [topicName]: [...prev[topicName] || [], ...questions]
          }));
          setSelectedBankTopics((prev) => prev.includes(topicName) ? prev : [...prev, topicName]);
          alert(`Successfully imported ${questions.length} question(s) from "${fileName}" into topic "${topicName}".`);
        } else {
          alert("No valid questions could be extracted from this XML file. Please ensure it is a valid Moodle XML format containing <question> elements.");
        }
      } catch (err) {
        console.error("Failed to parse Moodle XML", err);
        alert("Failed to parse the XML file: " + (err?.message || "Invalid format"));
      }
    };
    reader.onerror = () => {
      alert("Error reading file from disk.");
    };
    reader.readAsText(file);
  };
  const handleImportMoodleXML = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processMoodleXmlFile(file);
    e.target.value = "";
  };
  const handleXmlDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!xmlIsDragging) setXmlIsDragging(true);
  };
  const handleXmlDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget)) return;
    setXmlIsDragging(false);
  };
  const handleXmlDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setXmlIsDragging(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      processMoodleXmlFile(files[0]);
    }
  };
  const handleCreateTestFromBank = async (topic, questions) => {
    const fallbackId = `test-${Date.now().toString(36)}`;
    const accessCode = `CADET-${Math.floor(1e3 + Math.random() * 9e3)}`;
    const totalPoints = questions.reduce((sum, q) => sum + (q.points || 2), 0);
    const testPayload = {
      id: fallbackId,
      accessCode,
      title: `${topic} - Quiz`,
      subjectCode: "GEN-101",
      instructorName: instructorName || "Instructor",
      timeLimitMinutes: 45,
      passingPercentage: 75,
      lockdownStrictness: "strict",
      instructions: "Assessment generated from Question Bank.",
      distribution: defaultDistribution,
      questions,
      totalPoints,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      status: "active"
    };
    try {
      await fetch("/api/tests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(testPayload)
      });
    } catch (e) {
      console.warn("Saved test locally.", e);
    }
    setGeneratedTest(testPayload);
    const targetAssessmentUrl = `${window.location.origin}/assessment.html?testId=${testPayload.id}`;
    const qr = await QRCode.toDataURL(targetAssessmentUrl, {
      width: 320,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" }
    });
    setQrCodeDataUrl(qr);
    setActiveTab("preview");
  };
  const handleAddTopic = () => {
    const trimmed = newTopicTitle.trim();
    if (!trimmed) {
      alert("Please enter a topic title.");
      return;
    }
    if (questionBank[trimmed]) {
      alert("A topic with this title already exists.");
      return;
    }
    setQuestionBank((prev) => ({
      ...prev,
      [trimmed]: []
    }));
    setSelectedBankTopics((prev) => [...prev, trimmed]);
    setNewTopicTitle("");
    setIsAddingTopic(false);
  };
  const handleRenameTopic = (oldTopic) => {
    const trimmed = editingTopicName.trim();
    if (!trimmed || trimmed === oldTopic) {
      setEditingTopicId(null);
      return;
    }
    if (questionBank[trimmed]) {
      alert("A topic with this name already exists.");
      return;
    }
    setQuestionBank((prev) => {
      const newBank = { ...prev };
      newBank[trimmed] = newBank[oldTopic] || [];
      delete newBank[oldTopic];
      return newBank;
    });
    setSelectedBankTopics((prev) => prev.map((t) => t === oldTopic ? trimmed : t));
    setEditingTopicId(null);
  };
  const handleOpenDeleteTopicModal = (topic) => {
    setDeleteTopicModal({ isOpen: true, topic });
  };
  const handleConfirmDeleteTopic = () => {
    const topic = deleteTopicModal.topic;
    if (!topic) return;
    setQuestionBank((prev) => {
      const newBank = { ...prev };
      delete newBank[topic];
      return newBank;
    });
    setSelectedBankTopics((prev) => prev.filter((t) => t !== topic));
    setDeleteTopicModal({ isOpen: false, topic: "" });
  };
  const handleOpenAddQuestionModal = (topic) => {
    setQuestionModal({
      isOpen: true,
      topic,
      editIndex: null,
      stem: "",
      format: "mcq",
      bloomLevel: "remembering",
      points: 2,
      options: ["", "", "", ""],
      correctAnswer: "A",
      explanation: "",
      sampleAnswer: ""
    });
  };
  const handleOpenEditQuestionModal = (topic, index, q) => {
    const opts = q.options && q.options.length === 4 ? [...q.options] : ["", "", "", ""];
    setQuestionModal({
      isOpen: true,
      topic,
      editIndex: index,
      stem: q.stem || "",
      format: q.format || "mcq",
      bloomLevel: q.bloomLevel || "remembering",
      points: q.points || 2,
      options: opts,
      correctAnswer: q.correctAnswer || "A",
      explanation: q.explanation || "",
      sampleAnswer: q.sampleAnswer || ""
    });
  };
  const handleSaveQuestionModal = () => {
    if (!questionModal.stem.trim()) {
      alert("Please enter a question stem.");
      return;
    }
    const { topic, editIndex, stem, format, bloomLevel, points, options, correctAnswer, explanation, sampleAnswer } = questionModal;
    const newQ = {
      id: editIndex !== null && questionBank[topic]?.[editIndex]?.id ? questionBank[topic][editIndex].id : `q-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e3)}`,
      stem: stem.trim(),
      format,
      bloomLevel,
      points: Number(points) || 2,
      options: format === "mcq" ? options : void 0,
      correctAnswer: format !== "essay" ? correctAnswer : void 0,
      explanation: explanation.trim() || void 0,
      sampleAnswer: format === "essay" ? sampleAnswer.trim() : void 0,
      rubrics: format === "essay" && sampleAnswer.trim() ? ["Graded on accuracy of model response"] : void 0
    };
    setQuestionBank((prev) => {
      const list = [...prev[topic] || []];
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
    setQuestionModal((prev) => ({ ...prev, isOpen: false }));
  };
  return /* @__PURE__ */ jsxs("div", { className: "max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 font-sans", children: [
    /* @__PURE__ */ jsxs("div", { className: "flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200", children: [
      /* @__PURE__ */ jsx("div", {}),
      /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-center gap-2.5", children: [
        generatedTest && /* @__PURE__ */ jsxs(
          "button",
          {
            onClick: () => setActiveTab("preview"),
            className: `px-4 py-2 text-xs font-bold uppercase tracking-wider rounded border flex items-center gap-2 shadow-xs transition-all cursor-pointer ${activeTab === "preview" ? "bg-blue-600 text-white border-blue-600" : "border-slate-300 bg-white hover:bg-slate-50 text-slate-700"}`,
            children: [
              /* @__PURE__ */ jsx(QrCode, { className: `w-3.5 h-3.5 ${activeTab === "preview" ? "text-white" : "text-blue-600"}` }),
              /* @__PURE__ */ jsx("span", { children: "View Active Quiz & QR" })
            ]
          }
        ),
        /* @__PURE__ */ jsxs(
          "button",
          {
            onClick: () => setActiveTab("create"),
            className: `px-4 py-2 text-xs font-bold uppercase tracking-wider rounded border flex items-center gap-2 shadow-xs transition-all cursor-pointer ${activeTab === "create" ? "bg-blue-600 text-white border-blue-600" : "border-slate-300 bg-white hover:bg-slate-50 text-slate-700"}`,
            children: [
              /* @__PURE__ */ jsx(Sparkles, { className: `w-3.5 h-3.5 ${activeTab === "create" ? "text-white" : "text-blue-600"}` }),
              /* @__PURE__ */ jsx("span", { children: "Quiz Generator" })
            ]
          }
        ),
        /* @__PURE__ */ jsxs(
          "button",
          {
            onClick: () => setActiveTab("bank"),
            className: `px-4 py-2 text-xs font-bold uppercase tracking-wider rounded border flex items-center gap-2 shadow-xs transition-all cursor-pointer ${activeTab === "bank" ? "bg-blue-600 text-white border-blue-600" : "border-slate-300 bg-white hover:bg-slate-50 text-slate-700"}`,
            children: [
              /* @__PURE__ */ jsx(Layers, { className: `w-3.5 h-3.5 ${activeTab === "bank" ? "text-white" : "text-slate-600"}` }),
              /* @__PURE__ */ jsx("span", { children: "Question Bank" })
            ]
          }
        ),
        /* @__PURE__ */ jsxs(
          "button",
          {
            onClick: () => onNavigateToResults(generatedTest?.id),
            className: "px-5 py-2 text-xs font-bold uppercase tracking-wider rounded bg-slate-900 hover:bg-slate-800 text-white flex items-center gap-2 shadow-xs transition-all cursor-pointer",
            children: [
              /* @__PURE__ */ jsx(BookOpen, { className: "w-3.5 h-3.5" }),
              /* @__PURE__ */ jsx("span", { children: "Results History" })
            ]
          }
        )
      ] })
    ] }),
    activeTab === "create" ? (
      /* QUIZ GENERATOR SCREEN */
      /* @__PURE__ */ jsx("div", { className: "mt-8 space-y-6", children: /* @__PURE__ */ jsxs("div", { className: "grid grid-cols-1 lg:grid-cols-12 gap-6", children: [
        /* @__PURE__ */ jsx("div", { className: "lg:col-span-7 space-y-6", children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-md p-6 border border-slate-200 shadow-xs", children: [
          /* @__PURE__ */ jsxs("div", { className: "flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4", children: [
            /* @__PURE__ */ jsxs("div", { children: [
              /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
                /* @__PURE__ */ jsx("span", { className: "w-1 h-5 bg-blue-600" }),
                /* @__PURE__ */ jsxs("h2", { className: "font-bold text-slate-800 text-base flex items-center gap-2", children: [
                  /* @__PURE__ */ jsx(Layers, { className: "w-4 h-4 text-blue-600" }),
                  "1. Create Quiz from Question Bank Topics"
                ] })
              ] }),
              /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500 mt-0.5", children: "Select which topics from your question bank to combine into this quiz." })
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
              /* @__PURE__ */ jsx(
                "button",
                {
                  type: "button",
                  onClick: () => setSelectedBankTopics(Object.keys(questionBank)),
                  className: "text-[11px] font-mono font-bold text-blue-700 hover:text-blue-800 bg-blue-50 px-2.5 py-1 rounded border border-blue-200 transition-colors",
                  children: "Select All"
                }
              ),
              /* @__PURE__ */ jsx(
                "button",
                {
                  type: "button",
                  onClick: () => setSelectedBankTopics([]),
                  className: "text-[11px] font-mono font-bold text-slate-600 hover:text-slate-800 bg-slate-100 px-2.5 py-1 rounded border border-slate-200 transition-colors",
                  children: "Deselect All"
                }
              )
            ] })
          ] }),
          Object.keys(questionBank).length === 0 ? /* @__PURE__ */ jsxs("div", { className: "p-8 text-center border-2 border-dashed border-slate-200 rounded", children: [
            /* @__PURE__ */ jsx("p", { className: "text-sm font-medium text-slate-600", children: "Your Question Bank is currently empty." }),
            /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400 mt-1", children: "Go to the Question Bank tab to add topics & questions, or upload a reference file below." }),
            /* @__PURE__ */ jsxs(
              "button",
              {
                type: "button",
                onClick: () => setActiveTab("bank"),
                className: "mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold uppercase tracking-wider rounded transition-colors inline-flex items-center gap-1.5 shadow-xs",
                children: [
                  /* @__PURE__ */ jsx(Plus, { className: "w-4 h-4" }),
                  " Go to Question Bank"
                ]
              }
            )
          ] }) : /* @__PURE__ */ jsx("div", { className: "space-y-3 max-h-80 overflow-y-auto pr-1", children: Object.entries(questionBank).map(([topic, questions]) => {
            const isSelected = selectedBankTopics.includes(topic);
            return /* @__PURE__ */ jsxs(
              "div",
              {
                onClick: () => {
                  if (isSelected) {
                    setSelectedBankTopics((prev) => prev.filter((t) => t !== topic));
                  } else {
                    setSelectedBankTopics((prev) => [...prev, topic]);
                  }
                },
                className: `p-3.5 rounded border transition-all cursor-pointer flex items-center justify-between ${isSelected ? "bg-blue-50/60 border-blue-300 ring-1 ring-blue-300" : "bg-slate-50 border-slate-200 hover:bg-slate-100"}`,
                children: [
                  /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3", children: [
                    isSelected ? /* @__PURE__ */ jsx(CheckSquare, { className: "w-5 h-5 text-blue-600 shrink-0" }) : /* @__PURE__ */ jsx(Square, { className: "w-5 h-5 text-slate-400 shrink-0" }),
                    /* @__PURE__ */ jsxs("div", { children: [
                      /* @__PURE__ */ jsx("h3", { className: "text-sm font-bold text-slate-800 flex items-center gap-2", children: topic }),
                      /* @__PURE__ */ jsxs("p", { className: "text-[11px] text-slate-500 font-mono", children: [
                        questions.length,
                        " Question items available"
                      ] })
                    ] })
                  ] }),
                  /* @__PURE__ */ jsxs("span", { className: `px-2.5 py-1 rounded text-xs font-mono font-bold border ${isSelected ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200"}`, children: [
                    questions.length,
                    " Items"
                  ] })
                ]
              },
              topic
            );
          }) }),
          selectedBankTopics.length > 0 && /* @__PURE__ */ jsxs("div", { className: "mt-4 pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4", children: [
            /* @__PURE__ */ jsxs("div", { children: [
              /* @__PURE__ */ jsx("label", { className: "block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1", children: "Question Selection Rule" }),
              /* @__PURE__ */ jsxs(
                "select",
                {
                  value: quizQuestionLimit,
                  onChange: (e) => setQuizQuestionLimit(Number(e.target.value)),
                  className: "w-full text-xs font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500",
                  children: [
                    /* @__PURE__ */ jsx("option", { value: 0, children: "Include ALL questions from selected topics" }),
                    /* @__PURE__ */ jsx("option", { value: 5, children: "Randomly sample 5 questions" }),
                    /* @__PURE__ */ jsx("option", { value: 10, children: "Randomly sample 10 questions" }),
                    /* @__PURE__ */ jsx("option", { value: 15, children: "Randomly sample 15 questions" }),
                    /* @__PURE__ */ jsx("option", { value: 20, children: "Randomly sample 20 questions" }),
                    /* @__PURE__ */ jsx("option", { value: 25, children: "Randomly sample 25 questions" })
                  ]
                }
              )
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "p-3 bg-slate-50 rounded border border-slate-200 flex items-center justify-between font-mono text-xs", children: [
              /* @__PURE__ */ jsxs("div", { children: [
                /* @__PURE__ */ jsx("span", { className: "text-[10px] uppercase font-bold text-slate-400 block", children: "Total Selected Pool:" }),
                /* @__PURE__ */ jsxs("span", { className: "font-bold text-blue-700 text-sm", children: [
                  selectedBankTopics.reduce((sum, t) => sum + (questionBank[t]?.length || 0), 0),
                  " Questions"
                ] })
              ] }),
              /* @__PURE__ */ jsxs("div", { children: [
                /* @__PURE__ */ jsx("span", { className: "text-[10px] uppercase font-bold text-slate-400 block", children: "Topics Included:" }),
                /* @__PURE__ */ jsxs("span", { className: "font-bold text-slate-800 text-sm", children: [
                  selectedBankTopics.length,
                  " Topics"
                ] })
              ] })
            ] })
          ] }),
          /* @__PURE__ */ jsx("div", { className: "mt-6", children: /* @__PURE__ */ jsxs(
            "button",
            {
              type: "button",
              onClick: handleCreateQuizFromSelectedTopics,
              disabled: selectedBankTopics.length === 0,
              className: "w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-mono font-bold uppercase tracking-wider rounded text-sm flex items-center justify-center gap-2.5 shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer",
              children: [
                /* @__PURE__ */ jsx(Sparkles, { className: "w-5 h-5 text-amber-300" }),
                /* @__PURE__ */ jsx("span", { children: "CREATE QUIZ FROM SELECTED QUESTION BANK TOPICS" })
              ]
            }
          ) })
        ] }) }),
        /* @__PURE__ */ jsx("div", { className: "lg:col-span-5 space-y-6", children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-md p-6 border border-slate-200 shadow-xs space-y-4", children: [
          /* @__PURE__ */ jsx("div", { className: "flex items-center justify-between mb-1", children: /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
            /* @__PURE__ */ jsx("span", { className: "w-1 h-5 bg-blue-600" }),
            /* @__PURE__ */ jsx("h2", { className: "font-bold text-slate-800 text-base", children: "Quiz Parameters & Lockdown" })
          ] }) }),
          /* @__PURE__ */ jsxs("div", { children: [
            /* @__PURE__ */ jsx("label", { className: "block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1", children: "Quiz Title" }),
            /* @__PURE__ */ jsx(
              "input",
              {
                type: "text",
                value: title,
                onChange: (e) => setTitle(e.target.value),
                className: "w-full text-sm font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500",
                placeholder: "e.g. COLREGs & Watchkeeping Quiz"
              }
            )
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "grid grid-cols-2 gap-3", children: [
            /* @__PURE__ */ jsxs("div", { children: [
              /* @__PURE__ */ jsx("label", { className: "block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1", children: "Subject / Course Code" }),
              /* @__PURE__ */ jsx(
                "input",
                {
                  type: "text",
                  value: subjectCode,
                  onChange: (e) => setSubjectCode(e.target.value),
                  className: "w-full text-sm font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500",
                  placeholder: "NAV-201"
                }
              )
            ] }),
            /* @__PURE__ */ jsxs("div", { children: [
              /* @__PURE__ */ jsx("label", { className: "block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1", children: "Instructor Name" }),
              /* @__PURE__ */ jsx(
                "input",
                {
                  type: "text",
                  value: instructorName,
                  onChange: (e) => setInstructorName(e.target.value),
                  className: "w-full text-sm font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500",
                  placeholder: "Capt. Instructor"
                }
              )
            ] })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "grid grid-cols-3 gap-3", children: [
            /* @__PURE__ */ jsxs("div", { children: [
              /* @__PURE__ */ jsxs("label", { className: "block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1 flex items-center gap-1", children: [
                /* @__PURE__ */ jsx(Clock, { className: "w-3 h-3 text-slate-400" }),
                " Time (Mins)"
              ] }),
              /* @__PURE__ */ jsx(
                "input",
                {
                  type: "number",
                  min: 5,
                  max: 180,
                  value: timeLimitMinutes,
                  onChange: (e) => setTimeLimitMinutes(Number(e.target.value)),
                  className: "w-full text-sm font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                }
              )
            ] }),
            /* @__PURE__ */ jsxs("div", { children: [
              /* @__PURE__ */ jsxs("label", { className: "block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1 flex items-center gap-1", children: [
                /* @__PURE__ */ jsx(Percent, { className: "w-3 h-3 text-slate-400" }),
                " Passing %"
              ] }),
              /* @__PURE__ */ jsx(
                "input",
                {
                  type: "number",
                  min: 50,
                  max: 100,
                  value: passingPercentage,
                  onChange: (e) => setPassingPercentage(Number(e.target.value)),
                  className: "w-full text-sm font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                }
              )
            ] }),
            /* @__PURE__ */ jsxs("div", { children: [
              /* @__PURE__ */ jsxs("label", { className: "block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1 flex items-center gap-1", children: [
                /* @__PURE__ */ jsx(RefreshCw, { className: "w-3 h-3 text-slate-400" }),
                " Max Attempts"
              ] }),
              /* @__PURE__ */ jsx(
                "input",
                {
                  type: "number",
                  min: 1,
                  max: 10,
                  value: maxAttempts,
                  onChange: (e) => setMaxAttempts(Number(e.target.value)),
                  className: "w-full text-sm font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
                }
              )
            ] })
          ] }),
          /* @__PURE__ */ jsxs("div", { children: [
            /* @__PURE__ */ jsxs("label", { className: "block text-[10px] uppercase font-bold text-slate-400 tracking-wider mb-1 flex items-center gap-1", children: [
              /* @__PURE__ */ jsx(ShieldAlert, { className: "w-3 h-3 text-amber-600" }),
              " Lockdown Policy"
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "grid grid-cols-3 gap-2 text-xs", children: [
              /* @__PURE__ */ jsxs(
                "button",
                {
                  type: "button",
                  onClick: () => setLockdownStrictness("strict"),
                  className: `py-2 px-2 rounded border text-center font-medium transition-all ${lockdownStrictness === "strict" ? "bg-rose-50 border-rose-300 text-rose-800 font-bold" : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"}`,
                  children: [
                    /* @__PURE__ */ jsx("span", { className: "block font-bold uppercase tracking-wider text-[11px]", children: "Strict" }),
                    /* @__PURE__ */ jsx("span", { className: "text-[10px] text-slate-500 font-mono", children: "3 strikes" })
                  ]
                }
              ),
              /* @__PURE__ */ jsxs(
                "button",
                {
                  type: "button",
                  onClick: () => setLockdownStrictness("moderate"),
                  className: `py-2 px-2 rounded border text-center font-medium transition-all ${lockdownStrictness === "moderate" ? "bg-amber-50 border-amber-300 text-amber-800 font-bold" : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"}`,
                  children: [
                    /* @__PURE__ */ jsx("span", { className: "block font-bold uppercase tracking-wider text-[11px]", children: "Moderate" }),
                    /* @__PURE__ */ jsx("span", { className: "text-[10px] text-slate-500 font-mono", children: "5 strikes" })
                  ]
                }
              ),
              /* @__PURE__ */ jsxs(
                "button",
                {
                  type: "button",
                  onClick: () => setLockdownStrictness("relaxed"),
                  className: `py-2 px-2 rounded border text-center font-medium transition-all ${lockdownStrictness === "relaxed" ? "bg-blue-50 border-blue-300 text-blue-800 font-bold" : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"}`,
                  children: [
                    /* @__PURE__ */ jsx("span", { className: "block font-bold uppercase tracking-wider text-[11px]", children: "Monitor" }),
                    /* @__PURE__ */ jsx("span", { className: "text-[10px] text-slate-500 font-mono", children: "Log only" })
                  ]
                }
              )
            ] })
          ] })
        ] }) })
      ] }) })
    ) : activeTab === "preview" ? (
      /* PREVIEW & QR CODE PORTAL SCREEN */
      /* @__PURE__ */ jsx("div", { className: "mt-8 space-y-8", children: generatedTest && /* @__PURE__ */ jsxs("div", { className: "grid grid-cols-1 lg:grid-cols-12 gap-6", children: [
        /* @__PURE__ */ jsxs("div", { className: "lg:col-span-5 bg-white rounded-md p-6 border border-slate-200 shadow-xs flex flex-col justify-between", children: [
          /* @__PURE__ */ jsxs("div", { children: [
            /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-center justify-between gap-2 mb-4", children: [
              /* @__PURE__ */ jsx("div", { className: "flex items-center gap-1.5", children: /* @__PURE__ */ jsx("span", { className: "px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200", children: "Quiz Published & Active" }) }),
              /* @__PURE__ */ jsx("span", { className: "text-xs font-mono text-slate-500 font-bold", children: generatedTest.accessCode })
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
              /* @__PURE__ */ jsx("span", { className: "w-1 h-5 bg-blue-600" }),
              /* @__PURE__ */ jsx("h2", { className: "text-xl font-bold text-slate-800 tracking-tight", children: generatedTest.title })
            ] }),
            /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-500 mt-1 font-mono", children: [
              generatedTest.subjectCode,
              " \u2022 ",
              generatedTest.timeLimitMinutes,
              " Mins \u2022 ",
              generatedTest.questions.length,
              " Items \u2022 ",
              generatedTest.totalPoints,
              " Points"
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "my-6 p-6 bg-slate-900 rounded-md text-center flex flex-col items-center justify-center border border-slate-800", children: [
              /* @__PURE__ */ jsx("div", { className: "bg-white p-3 rounded border border-slate-700 shadow-sm", children: qrCodeDataUrl ? /* @__PURE__ */ jsx(
                "img",
                {
                  src: qrCodeDataUrl,
                  alt: "Cadet Quiz QR Code",
                  className: "w-52 h-52 object-contain"
                }
              ) : /* @__PURE__ */ jsx("div", { className: "w-52 h-52 flex items-center justify-center bg-slate-100 font-mono text-xs text-slate-400", children: /* @__PURE__ */ jsx(RefreshCw, { className: "w-6 h-6 animate-spin text-slate-500" }) }) }),
              /* @__PURE__ */ jsxs("div", { className: "mt-4 text-center", children: [
                /* @__PURE__ */ jsx("span", { className: "text-[10px] uppercase tracking-wider font-mono text-slate-400", children: "Manual Entry Access Code" }),
                /* @__PURE__ */ jsx("p", { className: "text-3xl font-black font-mono tracking-widest text-blue-400 mt-0.5", children: generatedTest.accessCode }),
                /* @__PURE__ */ jsxs("div", { className: "mt-3 flex items-center justify-center gap-2", children: [
                  /* @__PURE__ */ jsx("div", { className: "w-2 h-2 rounded-full bg-emerald-500 animate-pulse" }),
                  /* @__PURE__ */ jsx("span", { className: "text-[10px] text-slate-400 font-mono uppercase tracking-wider", children: "Mobile & Terminal Synchronized" })
                ] })
              ] })
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "p-3 bg-slate-50 rounded border border-slate-200", children: [
              /* @__PURE__ */ jsx("span", { className: "text-[10px] uppercase font-bold text-slate-400 tracking-wider block mb-1", children: "Direct Assessment Portal URL:" }),
              /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
                /* @__PURE__ */ jsx(
                  "input",
                  {
                    type: "text",
                    readOnly: true,
                    value: getAssessmentUrl(),
                    className: "w-full text-xs font-mono bg-white border border-slate-200 rounded px-2.5 py-1.5 text-slate-700 select-all"
                  }
                ),
                /* @__PURE__ */ jsxs(
                  "button",
                  {
                    onClick: handleCopyLink,
                    className: "px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1 shrink-0 transition-colors cursor-pointer",
                    children: [
                      copiedLink ? /* @__PURE__ */ jsx(Check, { className: "w-3.5 h-3.5 text-emerald-400" }) : /* @__PURE__ */ jsx(Copy, { className: "w-3.5 h-3.5" }),
                      /* @__PURE__ */ jsx("span", { children: copiedLink ? "Copied" : "Copy" })
                    ]
                  }
                )
              ] })
            ] })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "mt-6 pt-4 border-t border-slate-200 space-y-2.5", children: [
            /* @__PURE__ */ jsxs(
              "button",
              {
                onClick: () => onNavigateToAssessment(generatedTest.id),
                className: "w-full py-3.5 px-4 bg-amber-500 hover:bg-amber-600 text-slate-950 font-mono font-bold uppercase tracking-wider rounded text-xs flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer",
                children: [
                  /* @__PURE__ */ jsx(ExternalLink, { className: "w-4 h-4" }),
                  /* @__PURE__ */ jsx("span", { children: "Launch Cadet Assessment Window (Lockdown Mode)" })
                ]
              }
            ),
            /* @__PURE__ */ jsxs("div", { className: "grid grid-cols-2 gap-2", children: [
              /* @__PURE__ */ jsxs(
                "button",
                {
                  onClick: downloadQrCode,
                  className: "py-2 px-3 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider rounded flex items-center justify-center gap-1.5 transition-colors cursor-pointer",
                  children: [
                    /* @__PURE__ */ jsx(Download, { className: "w-3.5 h-3.5" }),
                    /* @__PURE__ */ jsx("span", { children: "Save QR Image" })
                  ]
                }
              ),
              /* @__PURE__ */ jsxs(
                "button",
                {
                  onClick: () => onNavigateToResults(generatedTest.id),
                  className: "py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-mono font-bold uppercase tracking-wider rounded flex items-center justify-center gap-1.5 transition-colors cursor-pointer",
                  children: [
                    /* @__PURE__ */ jsx(BookOpen, { className: "w-3.5 h-3.5" }),
                    /* @__PURE__ */ jsx("span", { children: "Live Results Grid" })
                  ]
                }
              )
            ] })
          ] })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "lg:col-span-7 bg-white rounded-md p-6 border border-slate-200 shadow-xs", children: [
          /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between pb-4 border-b border-slate-200 mb-6", children: [
            /* @__PURE__ */ jsxs("div", { children: [
              /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
                /* @__PURE__ */ jsx("span", { className: "w-1 h-5 bg-blue-600" }),
                /* @__PURE__ */ jsxs("h3", { className: "text-lg font-bold text-slate-800", children: [
                  "Active Quiz Items (",
                  generatedTest.questions.length,
                  ")"
                ] })
              ] }),
              /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400 uppercase tracking-wide mt-1 font-mono", children: "Rubric criteria, cognitive classification, and scoring keys" })
            ] }),
            /* @__PURE__ */ jsx("div", { className: "flex items-center gap-2", children: /* @__PURE__ */ jsx(
              "button",
              {
                onClick: () => setActiveTab("create"),
                className: "text-xs text-blue-700 hover:text-blue-800 font-mono font-bold uppercase tracking-wider px-3 py-1.5 bg-blue-50 rounded border border-blue-200 transition-colors",
                children: "Reconfigure Quiz"
              }
            ) })
          ] }),
          /* @__PURE__ */ jsx("div", { className: "space-y-4 max-h-[750px] overflow-y-auto pr-2", children: generatedTest.questions.map((q, idx) => {
            const bloomInfo = BLOOM_DETAILS[q.bloomLevel] || {
              label: q.bloomLevel,
              color: "bg-slate-50 text-slate-700 border-slate-200"
            };
            return /* @__PURE__ */ jsxs(
              "div",
              {
                className: "p-4 rounded border border-slate-200 bg-white hover:border-slate-300 transition-all space-y-3",
                children: [
                  /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between gap-2 flex-wrap", children: [
                    /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
                      /* @__PURE__ */ jsx("span", { className: "w-5 h-5 rounded bg-slate-900 text-white text-[11px] font-mono font-bold flex items-center justify-center", children: idx + 1 }),
                      /* @__PURE__ */ jsx("span", { className: `px-2 py-0.5 rounded text-[10px] font-mono font-bold border uppercase tracking-wider ${bloomInfo.color}`, children: q.bloomLevel }),
                      /* @__PURE__ */ jsx("span", { className: "px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 text-slate-700 uppercase tracking-wider border border-slate-200", children: q.format })
                    ] }),
                    /* @__PURE__ */ jsxs("span", { className: "text-xs font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-100", children: [
                      q.points,
                      " Points"
                    ] })
                  ] }),
                  /* @__PURE__ */ jsx("p", { className: "text-sm font-medium text-slate-800 leading-relaxed", children: q.stem }),
                  q.format === "mcq" && q.options && /* @__PURE__ */ jsx("div", { className: "space-y-1.5 pt-1", children: q.options.map((opt, oIdx) => {
                    const letter = String.fromCharCode(65 + oIdx);
                    const isCorrect = q.correctAnswer === letter;
                    return /* @__PURE__ */ jsxs(
                      "div",
                      {
                        className: `p-2.5 rounded text-xs flex items-center justify-between border ${isCorrect ? "bg-emerald-50 border-emerald-200 text-emerald-900 font-medium" : "bg-slate-50 border-slate-200 text-slate-700"}`,
                        children: [
                          /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2.5", children: [
                            /* @__PURE__ */ jsx("span", { className: `w-5 h-5 rounded flex items-center justify-center font-mono font-bold text-[11px] ${isCorrect ? "bg-emerald-600 text-white" : "bg-white border border-slate-200 text-slate-600"}`, children: letter }),
                            /* @__PURE__ */ jsx("span", { children: opt })
                          ] }),
                          isCorrect && /* @__PURE__ */ jsxs("span", { className: "text-[11px] font-mono font-bold text-emerald-700 flex items-center gap-1", children: [
                            /* @__PURE__ */ jsx(Check, { className: "w-3.5 h-3.5" }),
                            " Correct Answer"
                          ] })
                        ]
                      },
                      oIdx
                    );
                  }) }),
                  q.format === "identification" && /* @__PURE__ */ jsxs("div", { className: "p-2.5 bg-emerald-50 rounded border border-emerald-200 text-xs", children: [
                    /* @__PURE__ */ jsx("span", { className: "text-emerald-800 font-bold uppercase tracking-wide text-[10px] font-mono", children: "Target Answer Key: " }),
                    /* @__PURE__ */ jsx("span", { className: "font-mono font-bold text-emerald-900 ml-1", children: q.correctAnswer })
                  ] }),
                  q.format === "essay" && q.sampleAnswer && /* @__PURE__ */ jsxs("div", { className: "p-3 bg-slate-50 rounded border border-slate-200 text-xs text-slate-700", children: [
                    /* @__PURE__ */ jsx("span", { className: "font-mono font-bold text-slate-800 block mb-1 uppercase tracking-wide text-[10px]", children: "Model Sample Response:" }),
                    /* @__PURE__ */ jsx("p", { className: "italic text-slate-600 leading-relaxed", children: q.sampleAnswer })
                  ] })
                ]
              },
              q.id || idx
            );
          }) })
        ] })
      ] }) })
    ) : activeTab === "bank" ? (
      /* QUESTION BANK SCREEN WITH TOPIC ADD / EDIT / DELETE */
      /* @__PURE__ */ jsx("div", { className: "mt-8 space-y-6", children: /* @__PURE__ */ jsxs(
        "div",
        {
          onDragOver: handleXmlDragOver,
          onDragLeave: handleXmlDragLeave,
          onDrop: handleXmlDrop,
          className: `bg-white rounded-md p-6 border transition-all relative ${xmlIsDragging ? "border-blue-500 ring-2 ring-blue-300 shadow-lg" : "border-slate-200 shadow-xs"}`,
          children: [
            xmlIsDragging && /* @__PURE__ */ jsxs("div", { className: "absolute inset-0 z-20 bg-blue-600/10 backdrop-blur-2xs border-2 border-dashed border-blue-600 rounded-md flex flex-col items-center justify-center pointer-events-none", children: [
              /* @__PURE__ */ jsx("div", { className: "p-4 bg-blue-600 text-white rounded-full shadow-lg animate-bounce mb-2", children: /* @__PURE__ */ jsx(UploadCloud, { className: "w-8 h-8" }) }),
              /* @__PURE__ */ jsx("h3", { className: "text-lg font-bold text-blue-900 bg-white/90 px-4 py-1.5 rounded-full border border-blue-200 shadow-xs", children: "Drop Moodle XML File to Import Questions" })
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 mb-6", children: [
              /* @__PURE__ */ jsxs("div", { children: [
                /* @__PURE__ */ jsxs("h2", { className: "text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2", children: [
                  /* @__PURE__ */ jsx(Layers, { className: "w-5 h-5 text-blue-600" }),
                  " Question Bank"
                ] }),
                /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500 mt-0.5", children: "Organize, add, edit, or delete topics and question items for quiz generation." })
              ] }),
              /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3", children: [
                /* @__PURE__ */ jsxs(
                  "button",
                  {
                    onClick: () => setIsAddingTopic(true),
                    className: "flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors shadow-xs cursor-pointer",
                    children: [
                      /* @__PURE__ */ jsx(Plus, { className: "w-4 h-4" }),
                      /* @__PURE__ */ jsx("span", { children: "Add Topic" })
                    ]
                  }
                ),
                /* @__PURE__ */ jsxs("label", { className: "cursor-pointer flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors shadow-xs border border-slate-300", children: [
                  /* @__PURE__ */ jsx(UploadCloud, { className: "w-4 h-4" }),
                  /* @__PURE__ */ jsx("span", { children: "Import Moodle XML" }),
                  /* @__PURE__ */ jsx(
                    "input",
                    {
                      type: "file",
                      accept: ".xml",
                      className: "hidden",
                      onChange: handleImportMoodleXML
                    }
                  )
                ] })
              ] })
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "relative mb-6 p-5 border-2 border-dashed border-slate-300 hover:border-blue-400 bg-slate-50/70 hover:bg-slate-50 rounded-lg transition-all text-center group cursor-pointer", children: [
              /* @__PURE__ */ jsx(
                "input",
                {
                  type: "file",
                  accept: ".xml",
                  className: "absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10",
                  onChange: handleImportMoodleXML,
                  title: "Drag & drop Moodle XML file here or click to select"
                }
              ),
              /* @__PURE__ */ jsxs("div", { className: "flex flex-col items-center justify-center gap-2 pointer-events-none", children: [
                /* @__PURE__ */ jsx("div", { className: "p-2.5 rounded-full bg-blue-100 group-hover:bg-blue-600 text-blue-600 group-hover:text-white transition-colors", children: /* @__PURE__ */ jsx(UploadCloud, { className: "w-6 h-6" }) }),
                /* @__PURE__ */ jsxs("div", { children: [
                  /* @__PURE__ */ jsxs("p", { className: "text-sm font-bold text-slate-800 group-hover:text-blue-900 transition-colors", children: [
                    "Drag & drop Moodle XML file here, or ",
                    /* @__PURE__ */ jsx("span", { className: "text-blue-600 underline underline-offset-2", children: "browse to upload" })
                  ] }),
                  /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500 font-mono mt-0.5", children: "Supports standard Moodle XML item exports (.xml) containing multiple choice, essay, and rationale data" })
                ] })
              ] })
            ] }),
            isAddingTopic && /* @__PURE__ */ jsxs("div", { className: "p-4 bg-blue-50/70 border border-blue-200 rounded mb-6 flex flex-col sm:flex-row items-start sm:items-center gap-3", children: [
              /* @__PURE__ */ jsxs("div", { className: "flex-1 w-full", children: [
                /* @__PURE__ */ jsx("label", { className: "block text-[10px] font-mono font-bold uppercase text-blue-900 mb-1", children: "New Topic Category Name" }),
                /* @__PURE__ */ jsx(
                  "input",
                  {
                    type: "text",
                    value: newTopicTitle,
                    onChange: (e) => setNewTopicTitle(e.target.value),
                    placeholder: "e.g. Navigational Instruments & ECDIS",
                    className: "w-full text-sm font-mono bg-white border border-blue-300 rounded px-3 py-2 text-slate-800 focus:outline-none focus:border-blue-600",
                    autoFocus: true
                  }
                )
              ] }),
              /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2 self-end sm:self-center mt-2 sm:mt-4", children: [
                /* @__PURE__ */ jsx(
                  "button",
                  {
                    onClick: handleAddTopic,
                    className: "px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors cursor-pointer",
                    children: "Save Topic"
                  }
                ),
                /* @__PURE__ */ jsx(
                  "button",
                  {
                    onClick: () => {
                      setIsAddingTopic(false);
                      setNewTopicTitle("");
                    },
                    className: "px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider rounded border border-slate-300 transition-colors cursor-pointer",
                    children: "Cancel"
                  }
                )
              ] })
            ] }),
            Object.keys(questionBank).length === 0 ? /* @__PURE__ */ jsxs("div", { className: "text-center py-12 border-2 border-dashed border-slate-200 rounded", children: [
              /* @__PURE__ */ jsx("p", { className: "text-sm font-medium text-slate-600", children: "No topics in Question Bank yet." }),
              /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400 mt-1 font-mono", children: 'Click "+ Add Topic" above to create your first question category.' })
            ] }) : /* @__PURE__ */ jsx("div", { className: "space-y-6", children: Object.entries(questionBank).map(([topic, questions]) => /* @__PURE__ */ jsxs("div", { className: "border border-slate-200 rounded overflow-hidden shadow-2xs", children: [
              /* @__PURE__ */ jsxs("div", { className: "bg-slate-100 p-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3", children: [
                editingTopicId === topic ? /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2 flex-1 max-w-md", children: [
                  /* @__PURE__ */ jsx(
                    "input",
                    {
                      type: "text",
                      className: "flex-1 text-sm font-mono border border-blue-400 rounded px-3 py-1.5 focus:outline-none",
                      value: editingTopicName,
                      onChange: (e) => setEditingTopicName(e.target.value),
                      autoFocus: true
                    }
                  ),
                  /* @__PURE__ */ jsx(
                    "button",
                    {
                      onClick: () => handleRenameTopic(topic),
                      className: "text-xs bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer",
                      children: "Save"
                    }
                  ),
                  /* @__PURE__ */ jsx(
                    "button",
                    {
                      onClick: () => setEditingTopicId(null),
                      className: "text-xs bg-slate-200 hover:bg-slate-300 text-slate-700 px-3 py-1.5 rounded font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer",
                      children: "Cancel"
                    }
                  )
                ] }) : /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
                  /* @__PURE__ */ jsxs(
                    "button",
                    {
                      onClick: () => toggleTopicCollapse(topic),
                      className: "flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity focus:outline-none",
                      children: [
                        collapsedTopics[topic] ? /* @__PURE__ */ jsx(ChevronRight, { className: "w-5 h-5 text-slate-500" }) : /* @__PURE__ */ jsx(ChevronDown, { className: "w-5 h-5 text-slate-500" }),
                        /* @__PURE__ */ jsx(BookOpen, { className: "w-4 h-4 text-slate-500 hidden sm:block" }),
                        /* @__PURE__ */ jsx("h3", { className: "text-base font-bold text-slate-900 select-none text-left", children: topic })
                      ]
                    }
                  ),
                  /* @__PURE__ */ jsxs("span", { className: "text-[10px] font-mono bg-blue-100 text-blue-800 px-2.5 py-0.5 rounded-full border border-blue-200 font-bold ml-1", children: [
                    questions.length,
                    " Items"
                  ] })
                ] }),
                !editingTopicId && /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [
                  /* @__PURE__ */ jsxs(
                    "button",
                    {
                      onClick: () => handleOpenAddQuestionModal(topic),
                      className: "text-xs text-blue-700 hover:bg-blue-100 font-mono font-bold uppercase tracking-wider px-2.5 py-1 bg-blue-50 border border-blue-200 rounded transition-colors flex items-center gap-1 cursor-pointer",
                      children: [
                        /* @__PURE__ */ jsx(Plus, { className: "w-3.5 h-3.5" }),
                        /* @__PURE__ */ jsx("span", { children: "Add Question" })
                      ]
                    }
                  ),
                  /* @__PURE__ */ jsxs(
                    "button",
                    {
                      onClick: () => handleCreateTestFromBank(topic, questions),
                      className: "text-xs text-white hover:bg-emerald-700 font-mono font-bold uppercase tracking-wider px-3 py-1 bg-emerald-600 rounded shadow-2xs transition-colors flex items-center gap-1 cursor-pointer",
                      children: [
                        /* @__PURE__ */ jsx(Sparkles, { className: "w-3.5 h-3.5 text-amber-300" }),
                        /* @__PURE__ */ jsx("span", { children: "Create Quiz" })
                      ]
                    }
                  ),
                  /* @__PURE__ */ jsxs(
                    "button",
                    {
                      onClick: () => {
                        setEditingTopicId(topic);
                        setEditingTopicName(topic);
                      },
                      className: "text-xs text-slate-700 hover:text-slate-900 font-mono font-bold uppercase tracking-wider px-2.5 py-1 bg-white rounded border border-slate-300 transition-colors flex items-center gap-1 cursor-pointer",
                      title: "Edit Topic Title",
                      children: [
                        /* @__PURE__ */ jsx(Edit3, { className: "w-3.5 h-3.5 text-slate-500" }),
                        /* @__PURE__ */ jsx("span", { children: "Edit Topic" })
                      ]
                    }
                  ),
                  /* @__PURE__ */ jsx(
                    "button",
                    {
                      onClick: () => handleOpenDeleteTopicModal(topic),
                      className: "p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer",
                      title: "Delete Topic",
                      children: /* @__PURE__ */ jsx(Trash2, { className: "w-4 h-4" })
                    }
                  )
                ] })
              ] }),
              !collapsedTopics[topic] && /* @__PURE__ */ jsx("div", { className: "p-4 bg-white max-h-[450px] overflow-y-auto space-y-3 border-t border-slate-200", children: questions.length === 0 ? /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400 italic py-3 text-center", children: 'No questions added to this topic yet. Click "+ Add Question" to populate this topic.' }) : questions.map((q, idx) => /* @__PURE__ */ jsxs("div", { className: "p-3 bg-slate-50 rounded border border-slate-200 text-xs text-slate-700 flex flex-col sm:flex-row sm:items-start justify-between gap-3", children: [
                /* @__PURE__ */ jsxs("div", { className: "flex items-start gap-2.5 flex-1", children: [
                  /* @__PURE__ */ jsx("span", { className: "font-mono font-bold text-[9px] bg-slate-900 text-white px-1.5 py-0.5 rounded shrink-0", children: q.bloomLevel ? q.bloomLevel.substring(0, 4).toUpperCase() : "BLOOM" }),
                  /* @__PURE__ */ jsx("span", { className: "font-mono font-bold text-[9px] bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded shrink-0 uppercase border border-blue-200", children: q.format }),
                  /* @__PURE__ */ jsxs("div", { children: [
                    /* @__PURE__ */ jsxs("p", { className: "font-medium text-slate-800 leading-relaxed", children: [
                      /* @__PURE__ */ jsxs("strong", { className: "font-mono text-slate-500 mr-1.5", children: [
                        idx + 1,
                        "."
                      ] }),
                      q.stem
                    ] }),
                    q.correctAnswer && /* @__PURE__ */ jsxs("p", { className: "text-[11px] text-emerald-700 font-mono mt-1", children: [
                      "Key: ",
                      /* @__PURE__ */ jsx("strong", { className: "font-bold", children: q.correctAnswer })
                    ] })
                  ] })
                ] }),
                /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-end gap-2 shrink-0 self-end sm:self-start", children: [
                  /* @__PURE__ */ jsxs("span", { className: "text-[11px] font-mono font-bold text-slate-600 bg-white px-2 py-1 rounded border border-slate-200", children: [
                    q.points || 2,
                    " pts"
                  ] }),
                  /* @__PURE__ */ jsx(
                    "button",
                    {
                      onClick: () => handleOpenEditQuestionModal(topic, idx, q),
                      className: "p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors cursor-pointer",
                      title: "Edit Question",
                      children: /* @__PURE__ */ jsx(Edit3, { className: "w-3.5 h-3.5" })
                    }
                  ),
                  /* @__PURE__ */ jsx(
                    "button",
                    {
                      onClick: () => {
                        setQuestionBank((prev) => {
                          const newBank = { ...prev };
                          newBank[topic] = newBank[topic].filter((_, qIdx) => qIdx !== idx);
                          return newBank;
                        });
                      },
                      className: "p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer",
                      title: "Delete Question",
                      children: /* @__PURE__ */ jsx(Trash2, { className: "w-3.5 h-3.5" })
                    }
                  )
                ] })
              ] }, q.id + idx)) })
            ] }, topic)) })
          ]
        }
      ) })
    ) : null,
    questionModal.isOpen && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto", children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-lg border border-slate-200 shadow-xl max-w-2xl w-full p-6 space-y-4 font-sans max-h-[90vh] overflow-y-auto", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between pb-3 border-b border-slate-200", children: [
        /* @__PURE__ */ jsxs("h3", { className: "text-lg font-bold text-slate-900 flex items-center gap-2", children: [
          /* @__PURE__ */ jsx(Edit3, { className: "w-5 h-5 text-blue-600" }),
          questionModal.editIndex !== null ? "Edit Question" : "Add New Question",
          /* @__PURE__ */ jsxs("span", { className: "text-xs font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 ml-2", children: [
            "Topic: ",
            questionModal.topic
          ] })
        ] }),
        /* @__PURE__ */ jsx(
          "button",
          {
            onClick: () => setQuestionModal((prev) => ({ ...prev, isOpen: false })),
            className: "p-1 text-slate-400 hover:text-slate-600 rounded",
            children: /* @__PURE__ */ jsx(X, { className: "w-5 h-5" })
          }
        )
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "space-y-4", children: [
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "block text-[11px] font-mono font-bold uppercase text-slate-500 mb-1", children: "Question Stem / Text" }),
          /* @__PURE__ */ jsx(
            "textarea",
            {
              value: questionModal.stem,
              onChange: (e) => setQuestionModal((prev) => ({ ...prev, stem: e.target.value })),
              rows: 3,
              className: "w-full text-sm font-sans bg-white border border-slate-300 rounded p-2.5 text-slate-800 focus:outline-none focus:border-blue-500",
              placeholder: "Enter question text here..."
            }
          )
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "grid grid-cols-1 sm:grid-cols-3 gap-3", children: [
          /* @__PURE__ */ jsxs("div", { children: [
            /* @__PURE__ */ jsx("label", { className: "block text-[11px] font-mono font-bold uppercase text-slate-500 mb-1", children: "Question Format" }),
            /* @__PURE__ */ jsxs(
              "select",
              {
                value: questionModal.format,
                onChange: (e) => setQuestionModal((prev) => ({ ...prev, format: e.target.value })),
                className: "w-full text-xs font-mono bg-white border border-slate-300 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500",
                children: [
                  /* @__PURE__ */ jsx("option", { value: "mcq", children: "Multiple Choice (MCQ)" }),
                  /* @__PURE__ */ jsx("option", { value: "identification", children: "Identification" }),
                  /* @__PURE__ */ jsx("option", { value: "essay", children: "Essay / Rubric" })
                ]
              }
            )
          ] }),
          /* @__PURE__ */ jsxs("div", { children: [
            /* @__PURE__ */ jsx("label", { className: "block text-[11px] font-mono font-bold uppercase text-slate-500 mb-1", children: "Bloom's Taxonomy" }),
            /* @__PURE__ */ jsxs(
              "select",
              {
                value: questionModal.bloomLevel,
                onChange: (e) => setQuestionModal((prev) => ({ ...prev, bloomLevel: e.target.value })),
                className: "w-full text-xs font-mono bg-white border border-slate-300 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500",
                children: [
                  /* @__PURE__ */ jsx("option", { value: "remembering", children: "1. Remembering" }),
                  /* @__PURE__ */ jsx("option", { value: "understanding", children: "2. Understanding" }),
                  /* @__PURE__ */ jsx("option", { value: "applying", children: "3. Applying" }),
                  /* @__PURE__ */ jsx("option", { value: "analyzing", children: "4. Analyzing" }),
                  /* @__PURE__ */ jsx("option", { value: "evaluating", children: "5. Evaluating" }),
                  /* @__PURE__ */ jsx("option", { value: "creating", children: "6. Creating" })
                ]
              }
            )
          ] }),
          /* @__PURE__ */ jsxs("div", { children: [
            /* @__PURE__ */ jsx("label", { className: "block text-[11px] font-mono font-bold uppercase text-slate-500 mb-1", children: "Point Value" }),
            /* @__PURE__ */ jsx(
              "input",
              {
                type: "number",
                min: 1,
                max: 50,
                value: questionModal.points,
                onChange: (e) => setQuestionModal((prev) => ({ ...prev, points: Number(e.target.value) })),
                className: "w-full text-xs font-mono bg-white border border-slate-300 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500"
              }
            )
          ] })
        ] }),
        questionModal.format === "mcq" && /* @__PURE__ */ jsxs("div", { className: "space-y-2 bg-slate-50 p-3.5 rounded border border-slate-200", children: [
          /* @__PURE__ */ jsx("label", { className: "block text-[11px] font-mono font-bold uppercase text-slate-600", children: "MCQ Choices & Correct Key" }),
          questionModal.options.map((opt, idx) => {
            const letter = String.fromCharCode(65 + idx);
            const isCorrect = questionModal.correctAnswer === letter;
            return /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
              /* @__PURE__ */ jsxs("span", { className: "w-6 font-mono font-bold text-xs text-slate-700 text-center", children: [
                letter,
                "."
              ] }),
              /* @__PURE__ */ jsx(
                "input",
                {
                  type: "text",
                  value: opt,
                  onChange: (e) => {
                    const newOpts = [...questionModal.options];
                    newOpts[idx] = e.target.value;
                    setQuestionModal((prev) => ({ ...prev, options: newOpts }));
                  },
                  placeholder: `Option ${letter}`,
                  className: "flex-1 text-xs font-sans border border-slate-300 rounded px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
                }
              ),
              /* @__PURE__ */ jsx(
                "button",
                {
                  type: "button",
                  onClick: () => setQuestionModal((prev) => ({ ...prev, correctAnswer: letter })),
                  className: `px-2.5 py-1 text-[11px] font-mono font-bold rounded border uppercase transition-colors ${isCorrect ? "bg-emerald-600 text-white border-emerald-600" : "bg-white text-slate-600 border-slate-300 hover:bg-slate-100"}`,
                  children: isCorrect ? "Correct Key" : "Mark Key"
                }
              )
            ] }, idx);
          })
        ] }),
        questionModal.format === "identification" && /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "block text-[11px] font-mono font-bold uppercase text-slate-500 mb-1", children: "Correct Answer Keyword / Phrase" }),
          /* @__PURE__ */ jsx(
            "input",
            {
              type: "text",
              value: questionModal.correctAnswer,
              onChange: (e) => setQuestionModal((prev) => ({ ...prev, correctAnswer: e.target.value })),
              className: "w-full text-xs font-mono bg-white border border-slate-300 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500",
              placeholder: "e.g. Safe Speed"
            }
          )
        ] }),
        questionModal.format === "essay" && /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "block text-[11px] font-mono font-bold uppercase text-slate-500 mb-1", children: "Model Sample Response / Rubric Criteria" }),
          /* @__PURE__ */ jsx(
            "textarea",
            {
              value: questionModal.sampleAnswer,
              onChange: (e) => setQuestionModal((prev) => ({ ...prev, sampleAnswer: e.target.value })),
              rows: 3,
              className: "w-full text-xs font-mono bg-white border border-slate-300 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500",
              placeholder: "Provide model answer criteria for manual scoring reference..."
            }
          )
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "block text-[11px] font-mono font-bold uppercase text-slate-500 mb-1", children: "Explanation / Rationale (Optional)" }),
          /* @__PURE__ */ jsx(
            "input",
            {
              type: "text",
              value: questionModal.explanation,
              onChange: (e) => setQuestionModal((prev) => ({ ...prev, explanation: e.target.value })),
              className: "w-full text-xs font-sans bg-white border border-slate-300 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500",
              placeholder: "Reference rationale for students after submission..."
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "pt-3 border-t border-slate-200 flex items-center justify-end gap-2", children: [
        /* @__PURE__ */ jsx(
          "button",
          {
            type: "button",
            onClick: () => setQuestionModal((prev) => ({ ...prev, isOpen: false })),
            className: "px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors",
            children: "Cancel"
          }
        ),
        /* @__PURE__ */ jsx(
          "button",
          {
            type: "button",
            onClick: handleSaveQuestionModal,
            className: "px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors shadow-xs",
            children: "Save Question Item"
          }
        )
      ] })
    ] }) }),
    deleteTopicModal.isOpen && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4", children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-lg border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4 font-sans", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3 text-rose-600", children: [
        /* @__PURE__ */ jsx("div", { className: "p-2 bg-rose-100 rounded-full", children: /* @__PURE__ */ jsx(AlertCircle, { className: "w-6 h-6 text-rose-600" }) }),
        /* @__PURE__ */ jsx("h3", { className: "text-lg font-bold text-slate-900", children: "Delete Topic?" })
      ] }),
      /* @__PURE__ */ jsxs("p", { className: "text-sm text-slate-600 leading-relaxed", children: [
        "Are you sure you want to delete topic ",
        /* @__PURE__ */ jsxs("strong", { className: "text-slate-900 font-bold", children: [
          '"',
          deleteTopicModal.topic,
          '"'
        ] }),
        " and all of its ",
        /* @__PURE__ */ jsxs("strong", { className: "text-slate-900 font-bold", children: [
          questionBank[deleteTopicModal.topic]?.length || 0,
          " question items"
        ] }),
        "?"
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "bg-amber-50 border border-amber-200 rounded p-3 text-xs text-amber-800 flex items-center gap-2 font-mono", children: [
        /* @__PURE__ */ jsx(ShieldAlert, { className: "w-4 h-4 text-amber-600 shrink-0" }),
        /* @__PURE__ */ jsx("span", { children: "This action will permanently remove this topic from your Question Bank." })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "pt-2 flex items-center justify-end gap-2.5", children: [
        /* @__PURE__ */ jsx(
          "button",
          {
            type: "button",
            onClick: () => setDeleteTopicModal({ isOpen: false, topic: "" }),
            className: "px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors cursor-pointer",
            children: "Cancel"
          }
        ),
        /* @__PURE__ */ jsxs(
          "button",
          {
            type: "button",
            onClick: handleConfirmDeleteTopic,
            className: "px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-mono font-bold uppercase tracking-wider rounded transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer",
            children: [
              /* @__PURE__ */ jsx(Trash2, { className: "w-4 h-4" }),
              /* @__PURE__ */ jsx("span", { children: "Delete Topic" })
            ]
          }
        )
      ] })
    ] }) })
  ] });
};
