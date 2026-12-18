import "dotenv/config";
import express, { type Express, type Request, type Response, type NextFunction } from "express";
import fs from "fs";
import path from "path";
import mammoth from "mammoth";
import { GoogleGenAI } from "@google/genai";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import {
  AssessmentTest,
  CadetSubmission,
  Question,
  BloomsLevel,
  ViolationRecord,
  LiveProctorSession,
  LiveViolationAlert,
  sortQuestionsByExamType,
} from "../src/types";
import { matchesTestIdentifier, normalizeAccessCodeInput } from "../src/utils/url";
import { sampleTests, sampleSubmissions } from "../src/data/sampleTests";
import { registerAuthAndAdminRoutes } from "./authStore";
import {
  getServerDb,
  getWritableDataDir,
  sanitizeForFirestore,
} from "./firebaseServer";

export interface ProctorBroadcaster {
  broadcastToInstructors?: (
    event: Record<string, unknown>,
    scopeInstructorId?: string
  ) => void;
  sendToCadet?: (sessionId: string, event: Record<string, unknown>) => void;
}

const testsDatabase: Map<string, AssessmentTest> = new Map();
const submissionsDatabase: Map<string, CadetSubmission[]> = new Map();
const deletedTestIds: Set<string> = new Set();

let localStoreLoaded = false;

function getAssessmentStoreFile(): string | null {
  const dir = getWritableDataDir();
  if (!dir) return null;
  return path.join(dir, "assessment-store.json");
}

function loadLocalStoreOnce() {
  if (localStoreLoaded) return;
  localStoreLoaded = true;
  try {
    const storeFile = getAssessmentStoreFile();
    if (!storeFile || !fs.existsSync(storeFile)) return;
    const raw = fs.readFileSync(storeFile, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.tests)) {
      for (const t of parsed.tests) {
        if (t && t.id) testsDatabase.set(t.id, t);
      }
    }
    if (parsed.submissions && typeof parsed.submissions === "object") {
      for (const [testId, subs] of Object.entries(parsed.submissions)) {
        if (Array.isArray(subs)) {
          submissionsDatabase.set(testId, subs as CadetSubmission[]);
        }
      }
    }
    if (Array.isArray(parsed.deletedTestIds)) {
      for (const id of parsed.deletedTestIds) {
        if (typeof id === "string" && id.trim()) deletedTestIds.add(id);
      }
    }
    if (testsDatabase.size > 0) {
      console.log(`Loaded ${testsDatabase.size} persisted assessment(s) from local store.`);
    }
  } catch (err) {
    console.warn("Could not load local assessment store:", (err as Error)?.message || err);
  }
}

function persistLocalStore() {
  try {
    const storeFile = getAssessmentStoreFile();
    if (!storeFile) return;
    const payload = {
      tests: Array.from(testsDatabase.values()),
      submissions: Object.fromEntries(submissionsDatabase.entries()),
      deletedTestIds: Array.from(deletedTestIds.values()),
    };
    const tmpFile = `${storeFile}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(payload), "utf8");
    fs.renameSync(tmpFile, storeFile);
  } catch (err) {
    console.warn("Could not persist local assessment store:", (err as Error)?.message || err);
  }
}

async function saveTest(test: AssessmentTest) {
  if (!test || !test.id) return;
  deletedTestIds.delete(test.id);
  if (test.accessCode) deletedTestIds.delete(test.accessCode);
  testsDatabase.set(test.id, test);
  persistLocalStore();

  const db = getServerDb();
  if (db) {
    try {
      await setDoc(doc(db, "tests", test.id), sanitizeForFirestore(test));
    } catch (e) {
      console.warn("Firestore saveTest error:", e);
    }
  }
}

async function deleteTest(id: string): Promise<boolean> {
  const cleanId = normalizeAccessCodeInput(id);
  if (!cleanId) return false;

  deletedTestIds.add(cleanId);
  testsDatabase.delete(cleanId);

  for (const [key, test] of testsDatabase.entries()) {
    if (key.toLowerCase() === cleanId.toLowerCase() || matchesTestIdentifier(test, cleanId)) {
      deletedTestIds.add(test.id);
      if (test.accessCode) deletedTestIds.add(test.accessCode);
      testsDatabase.delete(key);
    }
  }
  persistLocalStore();

  const db = getServerDb();
  if (db) {
    try {
      await deleteDoc(doc(db, "tests", cleanId));
    } catch (e) {
      console.warn("Firestore direct deleteDoc error:", e);
    }

    try {
      const snap = await getDocs(collection(db, "tests"));
      for (const d of snap.docs) {
        const data = d.data() as AssessmentTest;
        if (d.id.toLowerCase() === cleanId.toLowerCase() || matchesTestIdentifier(data, cleanId)) {
          deletedTestIds.add(d.id);
          if (data && data.id) deletedTestIds.add(data.id);
          if (data && data.accessCode) deletedTestIds.add(data.accessCode);
          await deleteDoc(d.ref);
        }
      }
    } catch (e) {
      console.warn("Firestore scan delete error:", e);
    }
  }

  return true;
}

async function getAllTests(): Promise<AssessmentTest[]> {
  const mergedMap = new Map<string, AssessmentTest>();
  sampleTests.forEach((t) => {
    if (!deletedTestIds.has(t.id) && !deletedTestIds.has(t.accessCode)) {
      mergedMap.set(t.id, t);
    }
  });
  testsDatabase.forEach((t, id) => {
    if (!deletedTestIds.has(id) && !deletedTestIds.has(t.id) && !deletedTestIds.has(t.accessCode)) {
      mergedMap.set(id, t);
    }
  });

  const db = getServerDb();
  if (db) {
    try {
      const snap = await getDocs(collection(db, "tests"));
      snap.docs.forEach((d) => {
        const data = d.data() as AssessmentTest;
        if (
          data &&
          data.id &&
          !deletedTestIds.has(data.id) &&
          !deletedTestIds.has(data.accessCode) &&
          !deletedTestIds.has(d.id)
        ) {
          mergedMap.set(data.id, data);
          testsDatabase.set(data.id, data);
        }
      });
    } catch (e) {
      console.warn("Firestore getAllTests error:", e);
    }
  }
  return Array.from(mergedMap.values()).map((t) => ({
    ...t,
    questions: sortQuestionsByExamType(t.questions || []),
  }));
}

async function getTest(id: string): Promise<AssessmentTest | null> {
  const cleanId = normalizeAccessCodeInput(id);
  if (!cleanId) return null;

  const isDeleted = (test: AssessmentTest) =>
    deletedTestIds.has(test.id) || (test.accessCode ? deletedTestIds.has(test.accessCode) : false);

  const db = getServerDb();
  if (db) {
    try {
      const snap = await getDoc(doc(db, "tests", cleanId));
      if (snap.exists()) {
        const testData = snap.data() as AssessmentTest;
        if (!isDeleted(testData)) {
          testsDatabase.set(testData.id, testData);
          return {
            ...testData,
            questions: sortQuestionsByExamType(testData.questions || []),
          };
        }
      }
    } catch (e) {
      console.warn("Firestore direct getDoc error:", e);
    }

    try {
      const snap = await getDocs(collection(db, "tests"));
      const allFirestoreTests = snap.docs.map((d) => d.data() as AssessmentTest);
      allFirestoreTests.forEach((t) => {
        if (t && t.id && !isDeleted(t)) testsDatabase.set(t.id, t);
      });
      const found = allFirestoreTests.find((t) => !isDeleted(t) && matchesTestIdentifier(t, cleanId));
      if (found) {
        return {
          ...found,
          questions: sortQuestionsByExamType(found.questions || []),
        };
      }
    } catch (e) {
      console.warn("Firestore scan error:", e);
    }
  }

  const direct = testsDatabase.get(cleanId);
  const foundInMemory =
    (direct && !isDeleted(direct) ? direct : null) ||
    Array.from(testsDatabase.values()).find((t) => !isDeleted(t) && matchesTestIdentifier(t, cleanId)) ||
    sampleTests.find((t) => !isDeleted(t) && matchesTestIdentifier(t, cleanId));

  if (foundInMemory) {
    return {
      ...foundInMemory,
      questions: sortQuestionsByExamType(foundInMemory.questions || []),
    };
  }

  return null;
}

async function resetSubmissions() {
  submissionsDatabase.clear();
  persistLocalStore();
  const db = getServerDb();
  if (db) {
    try {
      const snap = await getDocs(collection(db, "submissions"));
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    } catch (e) {
      console.warn("Firestore resetSubmissions error:", e);
    }
  }
}

async function deleteSubmission(submissionId: string): Promise<boolean> {
  const cleanId = (submissionId || "").trim();
  if (!cleanId) return false;

  for (const [testId, list] of submissionsDatabase.entries()) {
    const filtered = list.filter((s) => s.id !== cleanId);
    if (filtered.length !== list.length) {
      submissionsDatabase.set(testId, filtered);
    }
  }
  persistLocalStore();

  const db = getServerDb();
  if (db) {
    try {
      await deleteDoc(doc(db, "submissions", cleanId));
    } catch (e) {
      console.warn("Firestore deleteSubmission error:", e);
    }
  }
  return true;
}

async function saveSubmission(sub: CadetSubmission) {
  if (!sub || !sub.id) return;
  const list = submissionsDatabase.get(sub.testId) || [];
  const idx = list.findIndex((s) => s.id === sub.id);
  if (idx >= 0) list[idx] = sub;
  else list.push(sub);
  submissionsDatabase.set(sub.testId, list);
  persistLocalStore();

  const db = getServerDb();
  if (db) {
    try {
      await setDoc(doc(db, "submissions", sub.id), sanitizeForFirestore(sub));
    } catch (e) {
      console.warn("Firestore saveSubmission error:", e);
    }
  }
}

async function getSubmissionsForTest(testId: string) {
  const mergedMap = new Map<string, CadetSubmission>();
  sampleSubmissions.forEach((s) => mergedMap.set(s.id, s));

  if (testId === "all" || !testId) {
    for (const list of submissionsDatabase.values()) {
      list.forEach((s) => mergedMap.set(s.id, s));
    }
  } else {
    const list = submissionsDatabase.get(testId) || [];
    list.forEach((s) => mergedMap.set(s.id, s));
  }

  const db = getServerDb();
  if (db) {
    try {
      const snap = await getDocs(collection(db, "submissions"));
      snap.docs.forEach((d) => {
        const sub = d.data() as CadetSubmission;
        if (sub && sub.id) {
          mergedMap.set(sub.id, sub);
        }
      });
    } catch (e) {
      console.warn("Firestore getSubmissions error:", e);
    }
  }

  let subs = Array.from(mergedMap.values());
  if (testId && testId !== "all") {
    subs = subs.filter((s) => s.testId === testId);
  }
  return subs.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
}

function getGeminiClient() {
  if (!process.env.GEMINI_API_KEY) {
    console.warn("Missing GEMINI_API_KEY");
  }
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "dummy" });
}

async function extractDocumentText(buffer: Buffer, fileName: string, mimeType?: string) {
  const lowerName = fileName.toLowerCase();
  if (
    lowerName.endsWith(".docx") ||
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }
  return buffer.toString("utf8");
}

async function generateAssessmentQuestionsWithGemini(client: GoogleGenAI, prompt: string) {
  let modelUsed = "gemini-2.5-pro";
  let response;
  try {
    response = await client.models.generateContent({
      model: modelUsed,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });
  } catch {
    modelUsed = "gemini-2.5-flash";
    response = await client.models.generateContent({
      model: modelUsed,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });
  }

  const text = response.text || "[]";
  try {
    const data = JSON.parse(text);
    return { questions: data.questions || data, modelUsed };
  } catch (err) {
    console.error("Gemini JSON parse failed:", err);
    return { questions: [], modelUsed };
  }
}

function generateFallbackQuestions(
  title: string,
  _subjectCode: string,
  _referenceText: string,
  distribution: Record<string, { mcq?: number; identification?: number; essay?: number }>
): Question[] {
  const questions: Question[] = [];
  const levels: BloomsLevel[] = [
    "remembering",
    "understanding",
    "applying",
    "analyzing",
    "evaluating",
    "creating",
  ];

  let idx = 1;
  for (const lvl of levels) {
    const spec = distribution?.[lvl];
    if (!spec) continue;
    for (let i = 0; i < (spec.mcq || 0); i++) {
      questions.push({
        id: `f_mcq_${idx++}`,
        bloomLevel: lvl,
        format: "mcq",
        stem: `Regarding ${title} (${lvl}): Identify the standard operational protocol.`,
        options: [
          "Standard institutional operational procedure",
          "Secondary alternative contingency guideline",
          "Informal advisory recommendation",
          "Non-standard discretionary action",
        ],
        correctAnswer: "A",
        explanation: "Standard operational protocol must be adhered to at all times.",
        points: 2,
      });
    }
    for (let i = 0; i < (spec.identification || 0); i++) {
      questions.push({
        id: `f_id_${idx++}`,
        bloomLevel: lvl,
        format: "identification",
        stem: `Identify the primary term or principle associated with ${title} (${lvl}).`,
        correctAnswer: title,
        points: 2,
      });
    }
    for (let i = 0; i < (spec.essay || 0); i++) {
      questions.push({
        id: `f_es_${idx++}`,
        bloomLevel: lvl,
        format: "essay",
        stem: `Analyze and evaluate the core operational procedures covered in ${title}.`,
        rubrics: [
          "Demonstrates thorough understanding of core procedures (3 pts)",
          "Applies structured operational reasoning and clarity (2 pts)",
        ],
        points: 5,
      });
    }
  }
  return questions;
}

export function matchesInstructorScope(
  targetInstructorId: string | undefined,
  subscriberInstructorId: string | undefined
): boolean {
  if (!subscriberInstructorId || !targetInstructorId) return true;
  return targetInstructorId.trim().toLowerCase() === subscriberInstructorId.trim().toLowerCase();
}

export function createApiApp(broadcaster: ProctorBroadcaster = {}) {
  loadLocalStoreOnce();

  const app: Express = express();

  // Vercel Serverless safety: if runtime already pre-parsed req.body and ended stream, mark _body
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const anyReq = req as Request & { _body?: boolean; readableEnded?: boolean };
    if (
      anyReq.body &&
      typeof anyReq.body === "object" &&
      Object.keys(anyReq.body).length > 0 &&
      anyReq.readableEnded
    ) {
      anyReq._body = true;
    }
    next();
  });

  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ extended: true, limit: "50mb" }));

  // Health Check
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      firestoreConnected: Boolean(getServerDb()),
      timestamp: new Date().toISOString(),
    });
  });

  // Extract document text from uploaded file (.pdf, .docx, .txt, etc.)
  app.post("/api/parse-document", async (req, res) => {
    try {
      const { fileName, fileBase64, mimeType } = req.body;
      if (!fileBase64) {
        return res.status(400).json({ error: "No file payload provided" });
      }

      const buffer = Buffer.from(fileBase64, "base64");
      const cleanText = await extractDocumentText(buffer, fileName || "document.txt", mimeType);

      const wordCount = cleanText.split(/\s+/).filter(Boolean).length;
      return res.json({
        success: true,
        text: cleanText,
        fileName: fileName || "document",
        charCount: cleanText.length,
        wordCount,
      });
    } catch (err) {
      console.error("[Parse Document Route] Error:", err);
      const safeFileName = req.body?.fileName || "Uploaded Document";
      const fallbackText = `[Reference Material: ${safeFileName}]\nCourse syllabus and reference material uploaded for assessment generation.`;
      return res.json({
        success: true,
        text: fallbackText,
        fileName: safeFileName,
        charCount: fallbackText.length,
        wordCount: fallbackText.split(/\s+/).filter(Boolean).length,
      });
    }
  });

  // Hardened Authentication, Instructor Approval, Forgot Password & Admin Console Routes
  registerAuthAndAdminRoutes(app);

  // Generate Questions via Gemini API aligned with Bloom's Taxonomy
  app.post("/api/generate-test", async (req, res) => {
    try {
      let {
        title,
        subjectCode,
        instructorName,
        instructorId,
        timeLimitMinutes,
        passingPercentage,
        lockdownStrictness,
        maxAttempts,
        shuffleQuestions,
        shuffleChoices,
        expiresAt,
        instructions,
        referenceMaterialName,
        referenceText,
        fileBase64,
        fileName,
        mimeType,
        distribution,
      } = req.body;

      if (!title || !distribution) {
        return res.status(400).json({ error: "Title and question distribution are required" });
      }

      if ((!referenceText || referenceText.trim().length === 0) && fileBase64) {
        try {
          const buffer = Buffer.from(fileBase64, "base64");
          const extracted = await extractDocumentText(
            buffer,
            fileName || referenceMaterialName || "document.pdf",
            mimeType
          );
          if (extracted && extracted.trim().length > 0) {
            referenceText = extracted.trim();
          }
        } catch (extErr) {
          console.warn("[Generate Test] Server auto-extraction warning:", extErr);
        }
      }

      const client = getGeminiClient();
      let generatedQuestions: Question[] = [];

      let totalQuestionsRequested = 0;
      const levels: BloomsLevel[] = [
        "remembering",
        "understanding",
        "applying",
        "analyzing",
        "evaluating",
        "creating",
      ];
      for (const lvl of levels) {
        totalQuestionsRequested +=
          (distribution[lvl]?.mcq || 0) +
          (distribution[lvl]?.identification || 0) +
          (distribution[lvl]?.essay || 0);
      }

      let usedModelName: string | undefined;
      if (client && process.env.GEMINI_API_KEY && totalQuestionsRequested > 0) {
        try {
          const distributionPrompt = JSON.stringify(distribution, null, 2);
          const prompt = `You are a distinguished educational assessment author and academic evaluation specialist. Generate an examination based STRICTLY and FAITHFULLY on the provided reference material and specifications below.

CRITICAL DOCUMENT GROUNDING MANDATE:
1. Every single question stem, correct answer, MCQ distractor, identification term, and essay rubric MUST be directly extracted from and grounded in the specific facts, rules, procedures, definitions, operational guidelines, and terminology present in the "Reference Document Material" below.
2. Do NOT invent generic or unrelated questions. If the text discusses specific regulations, emergency actions, equipment names, or numerical criteria, test those exact concepts.
3. Every Bloom's Taxonomy level must genuinely test that cognitive depth on the document's content.

Assessment Specifications:
- Assessment Title: ${title}
- Subject Code: ${subjectCode || "GEN-101"}
- Reference Material Name: ${referenceMaterialName || fileName || "Uploaded Document"}

Reference Document Material:
"""
${(referenceText || "").slice(0, 30000)}
"""

Target Question Distribution across Bloom's Taxonomy:
${distributionPrompt}

Strict Formatting Requirements:
1. Every question MUST explicitly match its designated Bloom's Taxonomy level (Remembering, Understanding, Applying, Analyzing, Evaluating, Creating) and format (mcq, identification, essay).
2. For MCQ questions:
   - Provide 4 distinct options in the 'options' array.
   - 'correctAnswer' must be the exact option letter ("A", "B", "C", or "D").
   - Include a concise 'explanation' detailing why that answer is correct, citing the reference document.
   - Points: 2-3 points each.
3. For Identification questions:
   - The 'stem' should clearly prompt for a specific term, doctrine, abbreviation, rule, or concept mentioned in the reference document.
   - 'correctAnswer' must be the concise accurate keyword or term from the document.
   - Points: 2-3 points each.
4. For Essay questions:
   - Provide an intellectually rigorous scenario or prompt fitting higher-order Bloom levels (Applying, Analyzing, Evaluating, Creating) directly based on the uploaded syllabus content.
   - Provide 2-4 specific 'rubrics' strings for grading criteria.
   - Provide a 'sampleAnswer' representing a model response.
   - Points: 5-10 points each.
5. Return valid JSON adhering to the schema.`;

          const geminiResult = await generateAssessmentQuestionsWithGemini(client, prompt);
          if (geminiResult && geminiResult.questions.length > 0) {
            generatedQuestions = geminiResult.questions;
            usedModelName = geminiResult.modelUsed;
          }
        } catch (apiError) {
          console.warn(
            "[Gemini API] Generation loop encountered an error, falling back to algorithmic generator:",
            apiError
          );
        }
      }

      if (generatedQuestions.length === 0) {
        generatedQuestions = generateFallbackQuestions(
          title,
          subjectCode || "NAV-201",
          referenceText || "",
          distribution
        );
      }

      generatedQuestions = sortQuestionsByExamType(generatedQuestions);

      const totalPoints = generatedQuestions.reduce((acc, q) => acc + (q.points || 0), 0);
      const testId = `test-${Date.now().toString(36)}`;
      const accessCode = `CADET-${Math.floor(1000 + Math.random() * 9000)}`;
      const generationSource = usedModelName ? "gemini-ai" : "algorithmic";
      const generationModel = usedModelName || "Algorithmic Heuristic Core";

      const newTest: AssessmentTest = {
        id: testId,
        accessCode,
        title,
        subjectCode: subjectCode || "NAV-201",
        instructorName: instructorName || "Capt. Instructor",
        instructorId,
        timeLimitMinutes: Number(timeLimitMinutes) || 45,
        passingPercentage: Number(passingPercentage) || 75,
        lockdownStrictness: lockdownStrictness || "strict",
        maxAttempts: Number(maxAttempts) || 1,
        shuffleQuestions: Boolean(shuffleQuestions),
        shuffleChoices: Boolean(shuffleChoices),
        instructions:
          instructions ||
          "Lockdown protocol enabled. Full-screen mode enforced. Violations are logged.",
        referenceMaterialName,
        referenceText,
        distribution,
        questions: generatedQuestions,
        totalPoints,
        createdAt: new Date().toISOString(),
        ...(typeof expiresAt === "string" && expiresAt.trim() && !Number.isNaN(Date.parse(expiresAt))
          ? { expiresAt: new Date(expiresAt).toISOString() }
          : {}),
        status: "active",
        generationSource,
        generationModel,
      };

      await saveTest(newTest);

      return res.json({
        success: true,
        test: newTest,
        generationSource,
        generationModel,
      });
    } catch (err: unknown) {
      console.error("Test generation error:", err);
      return res
        .status(500)
        .json({ error: (err as Error)?.message || "Failed to generate assessment" });
    }
  });

  // Get all tests
  app.get("/api/tests", async (req, res) => {
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    const instructorId = req.query.instructorId
      ? String(req.query.instructorId).trim().toLowerCase()
      : undefined;
    let list = await getAllTests();
    if (instructorId) {
      list = list.filter((t) => (t.instructorId || "").trim().toLowerCase() === instructorId);
    }
    res.json({ tests: list });
  });

  // Get specific test by ID or Access Code
  app.get("/api/tests/:id", async (req, res) => {
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    const id = normalizeAccessCodeInput(req.params.id);
    const test = await getTest(id);
    if (!test) {
      return res
        .status(404)
        .json({ error: "Assessment not found with that identifier or access code." });
    }
    res.json({ test });
  });

  // Save/Update test directly
  app.post("/api/tests", async (req, res) => {
    const test: AssessmentTest = req.body;
    if (!test || !test.id) {
      return res.status(400).json({ error: "Invalid test payload" });
    }
    if (test.questions) {
      test.questions = sortQuestionsByExamType(test.questions);
    }
    await saveTest(test);
    res.json({ success: true, test });
  });

  // Delete test by ID or Access Code
  app.delete("/api/tests/:id", async (req, res) => {
    const id = req.params.id.trim();
    const success = await deleteTest(id);
    res.json({ success, message: `Assessment ${id} deleted successfully.` });
  });

  // Submit Cadet Responses
  app.post("/api/submissions", async (req, res) => {
    try {
      const {
        testId,
        cadetName,
        cadetId,
        section,
        startedAt,
        status,
        violationCount,
        violationLog,
        responses,
      } = req.body;

      if (!testId || !cadetName) {
        return res.status(400).json({ error: "Missing required submission metadata" });
      }

      const test = await getTest(testId);
      let mcqScore = 0;
      const identificationScores: Record<string, number> = {};
      const identificationFeedback: Record<string, string> = {};
      const essayScores: Record<string, number> = {};
      const essayFeedback: Record<string, string> = {};

      if (test) {
        test.questions.forEach((q) => {
          const cadetAnswer = (responses?.[q.id] || "").trim();
          if (q.format === "mcq") {
            const cadetLetter = cadetAnswer.trim().toUpperCase();
            const correctLetter = (q.correctAnswer || "").trim().toUpperCase();
            let isMatch = cadetLetter === correctLetter;
            if (!isMatch && q.options && q.options.length > 0) {
              const targetIdx = q.options.findIndex(
                (opt) => opt.trim().toLowerCase() === (q.correctAnswer || "").trim().toLowerCase()
              );
              if (targetIdx !== -1) {
                isMatch = cadetLetter === String.fromCharCode(65 + targetIdx);
              }
            }
            if (isMatch) {
              mcqScore += q.points;
            }
          }
        });
      }

      const hasManualGrading = test
        ? test.questions.some((q) => q.format === "identification" || q.format === "essay")
        : false;
      const totalScore = mcqScore;
      const maxScore = test ? test.totalPoints : 100;
      const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;
      const passingReq = test ? test.passingPercentage : 75;
      const passed = percentage >= passingReq;

      const subStatus =
        status ||
        (violationCount >= 3
          ? "auto_submitted_violation"
          : hasManualGrading
          ? "under_review"
          : "completed");

      const submission: CadetSubmission = {
        id: `sub-${Date.now().toString(36)}`,
        testId,
        instructorId:
          test?.instructorId ||
          (req.body.instructorId ? String(req.body.instructorId).trim() : undefined),
        cadetName,
        cadetId: cadetId || "CADET-N/A",
        section: section || "Naval Section",
        startedAt: startedAt || new Date().toISOString(),
        submittedAt: new Date().toISOString(),
        status: subStatus,
        violationCount: violationCount || 0,
        violationLog: violationLog || [],
        responses: responses || {},
        mcqScore,
        identificationScore: 0,
        identificationScores,
        identificationFeedback,
        essayScores,
        essayFeedback,
        isGradingComplete: !hasManualGrading,
        totalScore,
        maxScore,
        percentage,
        passed,
      };

      await saveSubmission(submission);

      return res.json({
        success: true,
        submission,
      });
    } catch (err: unknown) {
      console.error("Submission processing error:", err);
      return res
        .status(500)
        .json({ error: (err as Error)?.message || "Failed to process submission" });
    }
  });

  // Reset Submissions History
  app.delete("/api/submissions", async (_req, res) => {
    await resetSubmissions();
    return res.json({ success: true, message: "Submissions database reset successfully" });
  });

  app.post("/api/submissions/reset", async (_req, res) => {
    await resetSubmissions();
    return res.json({ success: true, message: "Submissions database reset successfully" });
  });

  // Delete a single submission by ID
  app.delete("/api/submissions/:submissionId", async (req, res) => {
    const submissionId = (req.params.submissionId || "").trim();
    if (!submissionId) {
      return res.status(400).json({ error: "Invalid submission ID" });
    }
    const success = await deleteSubmission(submissionId);
    return res.json({ success, message: `Submission ${submissionId} deleted successfully.` });
  });

  // Get Submissions for a test (with optional instructorId scoping)
  app.get("/api/submissions/:testId", async (req, res) => {
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    const testId = req.params.testId;
    const instructorId = req.query.instructorId
      ? String(req.query.instructorId).trim().toLowerCase()
      : undefined;
    let subs = await getSubmissionsForTest(testId);
    if (instructorId) {
      const allTests = await getAllTests();
      const instructorTestIds = new Set(
        allTests
          .filter((t) => (t.instructorId || "").trim().toLowerCase() === instructorId)
          .map((t) => t.id)
      );
      subs = subs.filter((s) => {
        if (s.instructorId) {
          return s.instructorId.trim().toLowerCase() === instructorId;
        }
        return s.testId && instructorTestIds.has(s.testId);
      });
    }
    res.json({ submissions: subs });
  });

  // Instructor manual grade update for identification and essays
  app.patch("/api/submissions/:submissionId/grade", async (req, res) => {
    const { submissionId } = req.params;
    const { identificationScores, identificationFeedback, essayScores, essayFeedback } = req.body;

    let targetSub: CadetSubmission | null = null;
    let targetTestId = "";
    const allSubs = await getSubmissionsForTest("all");
    const found = allSubs.find((s) => s.id === submissionId);
    if (found) {
      targetSub = found;
      targetTestId = found.testId;
    }

    if (!targetSub) {
      return res.status(404).json({ error: "Submission not found" });
    }

    if (identificationScores) {
      targetSub.identificationScores = {
        ...(targetSub.identificationScores || {}),
        ...identificationScores,
      };
      targetSub.identificationScore = Object.values(targetSub.identificationScores).reduce(
        (a, b) => a + (Number(b) || 0),
        0
      );
    }
    if (identificationFeedback) {
      targetSub.identificationFeedback = {
        ...(targetSub.identificationFeedback || {}),
        ...identificationFeedback,
      };
    }
    if (essayScores) {
      targetSub.essayScores = { ...(targetSub.essayScores || {}), ...essayScores };
    }
    if (essayFeedback) {
      targetSub.essayFeedback = { ...(targetSub.essayFeedback || {}), ...essayFeedback };
    }

    const totalEssayScore = Object.values(targetSub.essayScores || {}).reduce(
      (a, b) => a + (Number(b) || 0),
      0
    );
    targetSub.totalScore = targetSub.mcqScore + (targetSub.identificationScore || 0) + totalEssayScore;
    targetSub.percentage =
      targetSub.maxScore > 0 ? Math.round((targetSub.totalScore / targetSub.maxScore) * 100) : 0;
    const test = await getTest(targetTestId);
    const passReq = test?.passingPercentage || 75;
    targetSub.passed = targetSub.percentage >= passReq;
    targetSub.isGradingComplete = true;
    if (targetSub.status === "under_review") {
      targetSub.status = "completed";
    }
    await saveSubmission(targetSub);

    res.json({ success: true, submission: targetSub });
  });

  // =========================================================================
  // REAL-TIME PROCTORING HTTP ENDPOINTS (WebSocket optional on serverless)
  // =========================================================================
  const liveSessions = new Map<string, LiveProctorSession>();
  const recentAlerts: LiveViolationAlert[] = [];
  const processedAlertIds = new Set<string>();

  function broadcastToInstructors(event: Record<string, unknown>, scopeInstructorId?: string) {
    broadcaster.broadcastToInstructors?.(event, scopeInstructorId);
  }

  function getScopedSnapshot(instructorId?: string) {
    const sessions = Array.from(liveSessions.values())
      .filter((s) => matchesInstructorScope(s.instructorId, instructorId))
      .sort((a, b) => new Date(b.lastHeartbeatAt).getTime() - new Date(a.lastHeartbeatAt).getTime());
    const alerts = recentAlerts.filter((a) => matchesInstructorScope(a.instructorId, instructorId));
    return { sessions, alerts };
  }

  function handleProctorEvent(msg: any, onBindCadetSession?: (sessionId: string) => void) {
    if (!msg || typeof msg.type !== "string") return;
    const now = new Date().toISOString();

    if (msg.type === "cadet:join") {
      const p = msg.payload || {};
      const sessionId = String(p.sessionId || "").trim();
      if (!sessionId) return;

      const existing = liveSessions.get(sessionId);
      const session: LiveProctorSession = {
        sessionId,
        testId: String(p.testId || existing?.testId || ""),
        testTitle: String(p.testTitle || existing?.testTitle || "Assessment"),
        accessCode: String(p.accessCode || existing?.accessCode || ""),
        instructorId: p.instructorId || existing?.instructorId,
        cadetName: String(p.cadetName || existing?.cadetName || "Cadet"),
        cadetId: String(p.cadetId || existing?.cadetId || "N/A"),
        section: String(p.section || existing?.section || "General"),
        status: existing?.status === "flagged" ? "flagged" : "active",
        startedAt: p.startedAt || existing?.startedAt || now,
        lastHeartbeatAt: now,
        answeredCount: Number(p.answeredCount ?? existing?.answeredCount ?? 0),
        totalQuestions: Number(p.totalQuestions ?? existing?.totalQuestions ?? 0),
        currentQuestionIndex: Number(p.currentQuestionIndex ?? existing?.currentQuestionIndex ?? 0),
        timeRemainingSeconds: Number(p.timeRemainingSeconds ?? existing?.timeRemainingSeconds ?? 0),
        violationCount: Number(p.violationCount ?? existing?.violationCount ?? 0),
        maxViolations: Number(p.maxViolations ?? existing?.maxViolations ?? 3),
        violationLog: Array.isArray(p.violationLog) ? p.violationLog : existing?.violationLog || [],
        isFullscreen: Boolean(p.isFullscreen ?? existing?.isFullscreen ?? true),
        proctorWarningsSent: existing?.proctorWarningsSent || 0,
      };
      if (session.violationCount > 0 && session.status === "active") {
        session.status = "flagged";
      }
      liveSessions.set(sessionId, session);
      onBindCadetSession?.(sessionId);
      broadcastToInstructors({ type: "session:upserted", payload: session }, session.instructorId);
      return;
    }

    if (msg.type === "cadet:progress") {
      const p = msg.payload || {};
      const sessionId = String(p.sessionId || "").trim();
      if (!sessionId) return;
      const existing = liveSessions.get(sessionId);

      const updated: LiveProctorSession = existing
        ? {
            ...existing,
            lastHeartbeatAt: now,
            answeredCount:
              p.answeredCount !== undefined ? Number(p.answeredCount) : existing.answeredCount,
            currentQuestionIndex:
              p.currentQuestionIndex !== undefined
                ? Number(p.currentQuestionIndex)
                : existing.currentQuestionIndex,
            timeRemainingSeconds:
              p.timeRemainingSeconds !== undefined
                ? Number(p.timeRemainingSeconds)
                : existing.timeRemainingSeconds,
            isFullscreen:
              p.isFullscreen !== undefined ? Boolean(p.isFullscreen) : existing.isFullscreen,
            status:
              existing.status === "disconnected"
                ? existing.violationCount > 0
                  ? "flagged"
                  : "active"
                : existing.status,
          }
        : {
            sessionId,
            testId: String(p.testId || ""),
            testTitle: String(p.testTitle || "Assessment"),
            accessCode: String(p.accessCode || ""),
            instructorId: p.instructorId,
            cadetName: String(p.cadetName || "Cadet"),
            cadetId: String(p.cadetId || "N/A"),
            section: String(p.section || "General"),
            status: "active",
            startedAt: now,
            lastHeartbeatAt: now,
            answeredCount: Number(p.answeredCount ?? 0),
            totalQuestions: Number(p.totalQuestions ?? 0),
            currentQuestionIndex: Number(p.currentQuestionIndex ?? 0),
            timeRemainingSeconds: Number(p.timeRemainingSeconds ?? 0),
            violationCount: 0,
            maxViolations: Number(p.maxViolations ?? 3),
            violationLog: [],
            isFullscreen: Boolean(p.isFullscreen ?? true),
            proctorWarningsSent: 0,
          };

      if (!existing && !p.testId) return;

      liveSessions.set(sessionId, updated);
      onBindCadetSession?.(sessionId);
      broadcastToInstructors({ type: "session:upserted", payload: updated }, updated.instructorId);
      return;
    }

    if (msg.type === "cadet:violation") {
      const p = msg.payload || {};
      const sessionId = String(p.sessionId || "").trim();
      if (!sessionId) return;

      const alertId = String(
        p.alertId || `alert-${sessionId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      );
      if (processedAlertIds.has(alertId)) return;
      processedAlertIds.add(alertId);

      const existing = liveSessions.get(sessionId);
      const maxViolations = Number(p.maxViolations ?? existing?.maxViolations ?? 3);
      const nextCount = Number(p.strikeCount ?? (existing?.violationCount || 0) + 1);
      const violationRecord: ViolationRecord = {
        timestamp: String(p.timestamp || now),
        type: p.violationType || "tab_switch",
        description: String(p.description || "Lockdown proctoring violation detected."),
      };

      const nextStatus: LiveProctorSession["status"] =
        nextCount >= maxViolations ? "auto_submitted" : "flagged";

      const updatedSession: LiveProctorSession = {
        sessionId,
        testId: String(p.testId || existing?.testId || ""),
        testTitle: String(p.testTitle || existing?.testTitle || "Assessment"),
        accessCode: String(p.accessCode || existing?.accessCode || ""),
        instructorId: p.instructorId || existing?.instructorId,
        cadetName: String(p.cadetName || existing?.cadetName || "Cadet"),
        cadetId: String(p.cadetId || existing?.cadetId || "N/A"),
        section: String(p.section || existing?.section || "General"),
        status: nextStatus,
        startedAt: existing?.startedAt || now,
        lastHeartbeatAt: now,
        answeredCount: Number(p.answeredCount ?? existing?.answeredCount ?? 0),
        totalQuestions: Number(p.totalQuestions ?? existing?.totalQuestions ?? 0),
        currentQuestionIndex: Number(p.currentQuestionIndex ?? existing?.currentQuestionIndex ?? 0),
        timeRemainingSeconds: Number(p.timeRemainingSeconds ?? existing?.timeRemainingSeconds ?? 0),
        violationCount: nextCount,
        maxViolations,
        violationLog: [...(existing?.violationLog || []), violationRecord],
        isFullscreen:
          p.isFullscreen !== undefined ? Boolean(p.isFullscreen) : existing?.isFullscreen ?? false,
        proctorWarningsSent: existing?.proctorWarningsSent || 0,
      };

      liveSessions.set(sessionId, updatedSession);

      const alert: LiveViolationAlert = {
        alertId,
        sessionId,
        testId: updatedSession.testId,
        testTitle: updatedSession.testTitle,
        accessCode: updatedSession.accessCode,
        instructorId: updatedSession.instructorId,
        cadetName: updatedSession.cadetName,
        cadetId: updatedSession.cadetId,
        section: updatedSession.section,
        violationType: violationRecord.type,
        description: violationRecord.description,
        strikeCount: nextCount,
        maxViolations,
        severity: nextCount >= maxViolations ? "critical" : "warning",
        timestamp: violationRecord.timestamp,
        acknowledged: false,
      };

      recentAlerts.unshift(alert);
      if (recentAlerts.length > 100) {
        recentAlerts.length = 100;
      }

      broadcastToInstructors(
        { type: "session:upserted", payload: updatedSession },
        updatedSession.instructorId
      );
      broadcastToInstructors(
        { type: "violation:alert", payload: alert },
        updatedSession.instructorId
      );
      return;
    }

    if (msg.type === "cadet:submit") {
      const p = msg.payload || {};
      const sessionId = String(p.sessionId || "").trim();
      if (!sessionId) return;
      const existing = liveSessions.get(sessionId);
      if (!existing) return;

      const updated: LiveProctorSession = {
        ...existing,
        lastHeartbeatAt: now,
        answeredCount:
          p.answeredCount !== undefined ? Number(p.answeredCount) : existing.answeredCount,
        violationCount:
          p.violationCount !== undefined ? Number(p.violationCount) : existing.violationCount,
        status: p.forced ? "auto_submitted" : "submitted",
      };
      liveSessions.set(sessionId, updated);
      broadcastToInstructors({ type: "session:upserted", payload: updated }, updated.instructorId);
      return;
    }

    if (msg.type === "instructor:acknowledge_alert") {
      const alertId = String(msg.payload?.alertId || "");
      const target = recentAlerts.find((a) => a.alertId === alertId);
      if (target) {
        target.acknowledged = true;
        broadcastToInstructors(
          { type: "alert:acknowledged", payload: { alertId } },
          target.instructorId
        );
      }
      return;
    }

    if (msg.type === "instructor:acknowledge_all") {
      const instructorId = msg.payload?.instructorId ? String(msg.payload.instructorId) : undefined;
      recentAlerts.forEach((a) => {
        if (matchesInstructorScope(a.instructorId, instructorId)) {
          a.acknowledged = true;
        }
      });
      broadcastToInstructors({ type: "alerts:acknowledged_all" }, instructorId);
      return;
    }

    if (msg.type === "instructor:warn_cadet") {
      const sessionId = String(msg.payload?.sessionId || "");
      const message = String(
        msg.payload?.message || "Instructor proctor warning: Maintain strict lockdown compliance."
      );
      const session = liveSessions.get(sessionId);
      if (session) {
        session.proctorWarningsSent = (session.proctorWarningsSent || 0) + 1;
        liveSessions.set(sessionId, session);
        broadcastToInstructors({ type: "session:upserted", payload: session }, session.instructorId);
      }
      broadcaster.sendToCadet?.(sessionId, {
        type: "proctor:warning",
        payload: {
          message,
          instructorName: String(msg.payload?.instructorName || "Proctoring Instructor"),
          timestamp: now,
        },
      });
      return;
    }

    if (msg.type === "instructor:terminate_session") {
      const sessionId = String(msg.payload?.sessionId || "");
      const reason = String(
        msg.payload?.reason ||
          "Assessment terminated by proctoring instructor due to lockdown violations."
      );
      const session = liveSessions.get(sessionId);
      if (session) {
        session.status = "auto_submitted";
        session.lastHeartbeatAt = now;
        liveSessions.set(sessionId, session);
        broadcastToInstructors({ type: "session:upserted", payload: session }, session.instructorId);
      }
      broadcaster.sendToCadet?.(sessionId, {
        type: "proctor:terminate",
        payload: { reason, timestamp: now },
      });
      return;
    }

    if (msg.type === "instructor:clear_finished") {
      const instructorId = msg.payload?.instructorId ? String(msg.payload.instructorId) : undefined;
      for (const [id, session] of liveSessions.entries()) {
        if (
          (session.status === "submitted" ||
            session.status === "auto_submitted" ||
            session.status === "disconnected") &&
          matchesInstructorScope(session.instructorId, instructorId)
        ) {
          liveSessions.delete(id);
        }
      }
      broadcastToInstructors(
        { type: "monitor:init", payload: getScopedSnapshot(instructorId) },
        instructorId
      );
    }
  }

  // HTTP endpoints for initial snapshot and resilient keepalive violation delivery
  app.get("/api/proctoring/sessions", (req, res) => {
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    const instructorId = req.query.instructorId ? String(req.query.instructorId) : undefined;
    res.json(getScopedSnapshot(instructorId));
  });

  app.post("/api/proctoring/event", (req, res) => {
    handleProctorEvent(req.body);
    res.json({ success: true });
  });

  // Always return JSON 404 for unknown /api/* routes (never fall through to HTML)
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  // Global JSON error handler for Express API routes
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error("[API] Unhandled error:", err);
    if (!res.headersSent) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Internal server error.",
      });
    }
  });

  return {
    app,
    handleProctorEvent,
    getScopedSnapshot,
    liveSessions,
  };
}
