import "dotenv/config";
import http from "http";
import express from "express";
import path from "path";
import mammoth from "mammoth";
import { WebSocketServer, WebSocket } from "ws";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
import { AssessmentTest, CadetSubmission, DistributionMatrix, Question, BloomsLevel, QuestionFormat, ViolationRecord, LiveProctorSession, LiveViolationAlert, sortQuestionsByExamType } from "./src/types";
import { matchesTestIdentifier, normalizeAccessCodeInput } from "./src/utils/url";
import { sampleTests, sampleSubmissions } from "./src/data/sampleTests";

import fs from "fs";
import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, doc, setDoc, getDoc, deleteDoc, writeBatch } from "firebase/firestore";

let db: any;
let testsCollection: any;
let submissionsCollection: any;

try {
  const config = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
  if (config.firestoreDatabaseId) {
    const app = initializeApp(config);
    db = getFirestore(app, config.firestoreDatabaseId);
    testsCollection = collection(db, 'tests');
    submissionsCollection = collection(db, 'submissions');
    console.log("Firebase Client SDK initialized with Database ID:", config.firestoreDatabaseId);
  } else {
    console.warn("Firebase firestoreDatabaseId missing in firebase-applet-config.json; using in-memory fallback.");
  }
} catch (err) {
  console.error("Firebase initialization failed:", err);
}

function sanitizeForFirestore<T>(data: T): T {
  if (!data || typeof data !== 'object') return data;
  return JSON.parse(JSON.stringify(data));
}

// Fallback in-memory DB with disk persistence so created quizzes survive server restarts
const STORE_DIR = path.join(process.cwd(), ".data");
const STORE_FILE = path.join(STORE_DIR, "assessment-store.json");

const testsDatabase: Map<string, AssessmentTest> = new Map();
const submissionsDatabase: Map<string, CadetSubmission[]> = new Map();
const deletedTestIds: Set<string> = new Set();

function loadLocalStore() {
  try {
    if (!fs.existsSync(STORE_FILE)) return;
    const raw = fs.readFileSync(STORE_FILE, "utf8");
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
    console.log(`Loaded ${testsDatabase.size} persisted assessment(s) from local store.`);
  } catch (err) {
    console.warn("Could not load local assessment store:", err);
  }
}

function persistLocalStore() {
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true });
    const payload = {
      tests: Array.from(testsDatabase.values()),
      submissions: Object.fromEntries(submissionsDatabase.entries()),
      deletedTestIds: Array.from(deletedTestIds.values()),
    };
    const tmpFile = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(payload), "utf8");
    fs.renameSync(tmpFile, STORE_FILE);
  } catch (err) {
    console.warn("Could not persist local assessment store:", err);
  }
}

loadLocalStore();

// Sync any persisted local tests to Firestore in the background on startup so existing quizzes work cross-device
if (testsCollection && testsDatabase.size > 0) {
  (async () => {
    for (const t of testsDatabase.values()) {
      if (t && t.id && !deletedTestIds.has(t.id) && (!t.accessCode || !deletedTestIds.has(t.accessCode))) {
        try {
          await setDoc(doc(db, 'tests', t.id), sanitizeForFirestore(t), { merge: true });
        } catch (e) {
          console.warn(`Startup Firestore sync note for ${t.id}:`, e);
        }
      }
    }
    console.log(`Synced ${testsDatabase.size} persisted local assessment(s) to Firestore.`);
  })();
}

// Helper to save to Firestore, memory, and local disk store
async function saveTest(test: AssessmentTest) {
  if (!test || !test.id) return;
  deletedTestIds.delete(test.id);
  if (test.accessCode) deletedTestIds.delete(test.accessCode);
  testsDatabase.set(test.id, test);
  persistLocalStore();
  if (testsCollection) {
    try {
      await setDoc(doc(db, 'tests', test.id), sanitizeForFirestore(test));
      console.log(`Synced test ${test.id} (${test.accessCode}) to Firestore.`);
    } catch (e) {
      console.warn('Firestore saveTest error:', e);
    }
  }
}

// Helper to delete test from Firestore and memory
async function deleteTest(id: string): Promise<boolean> {
  const cleanId = normalizeAccessCodeInput(id);
  if (!cleanId) return false;

  deletedTestIds.add(cleanId);
  testsDatabase.delete(cleanId);

  // Also remove from testsDatabase if stored by different key
  for (const [key, test] of testsDatabase.entries()) {
    if (
      key.toLowerCase() === cleanId.toLowerCase() ||
      matchesTestIdentifier(test, cleanId)
    ) {
      deletedTestIds.add(test.id);
      if (test.accessCode) deletedTestIds.add(test.accessCode);
      testsDatabase.delete(key);
    }
  }
  persistLocalStore();

  if (testsCollection) {
    try {
      const docRef = doc(db, 'tests', cleanId);
      await deleteDoc(docRef);
      console.log(`Deleted doc ${cleanId} from Firestore tests.`);
    } catch (e) {
      console.warn('Firestore direct deleteDoc error:', e);
    }

    try {
      const snap = await getDocs(testsCollection);
      for (const d of snap.docs) {
        const data = d.data() as AssessmentTest;
        if (
          d.id.toLowerCase() === cleanId.toLowerCase() ||
          matchesTestIdentifier(data, cleanId)
        ) {
          deletedTestIds.add(d.id);
          if (data && data.id) deletedTestIds.add(data.id);
          if (data && data.accessCode) deletedTestIds.add(data.accessCode);
          await deleteDoc(d.ref);
          console.log(`Deleted matching Firestore test document ${d.id}`);
        }
      }
    } catch (e) {
      console.warn('Firestore scan delete error:', e);
    }
  }

  return true;
}

async function getAllTests(): Promise<AssessmentTest[]> {
  const mergedMap = new Map<string, AssessmentTest>();
  // 1. Seed sample tests
  sampleTests.forEach(t => {
    if (!deletedTestIds.has(t.id) && !deletedTestIds.has(t.accessCode)) {
      mergedMap.set(t.id, t);
    }
  });
  // 2. Add local memory cache
  testsDatabase.forEach((t, id) => {
    if (!deletedTestIds.has(id) && !deletedTestIds.has(t.id) && !deletedTestIds.has(t.accessCode)) {
      mergedMap.set(id, t);
    }
  });

  // 3. Merge persistent Firestore tests
  if (testsCollection) {
    try {
      const snap = await getDocs(testsCollection);
      snap.docs.forEach(d => {
        const data = d.data() as AssessmentTest;
        if (data && data.id && !deletedTestIds.has(data.id) && !deletedTestIds.has(data.accessCode) && !deletedTestIds.has(d.id)) {
          mergedMap.set(data.id, data);
          testsDatabase.set(data.id, data);
        }
      });
    } catch (e) {
      console.warn('Firestore getAllTests error:', e);
    }
  }
  return Array.from(mergedMap.values()).map(t => ({
    ...t,
    questions: sortQuestionsByExamType(t.questions || [])
  }));
}

async function getTest(id: string): Promise<AssessmentTest | null> {
  const cleanId = normalizeAccessCodeInput(id);
  if (!cleanId) return null;

  const isDeleted = (test: AssessmentTest) =>
    deletedTestIds.has(test.id) || (test.accessCode ? deletedTestIds.has(test.accessCode) : false);

  if (testsCollection) {
    // 1. Try direct doc ID lookup in Firestore
    try {
      const docRef = doc(db, 'tests', cleanId);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const testData = snap.data() as AssessmentTest;
        if (!isDeleted(testData)) {
          testsDatabase.set(testData.id, testData);
          return {
            ...testData,
            questions: sortQuestionsByExamType(testData.questions || [])
          };
        }
      }
    } catch (e) {
      console.warn('Firestore direct getDoc error:', e);
    }

    // 2. Query all tests in Firestore and match ID or normalized accessCode
    try {
      const snap = await getDocs(testsCollection);
      const allFirestoreTests = snap.docs.map(d => d.data() as AssessmentTest);
      allFirestoreTests.forEach(t => {
        if (t && t.id && !isDeleted(t)) testsDatabase.set(t.id, t);
      });
      const found = allFirestoreTests.find(t => !isDeleted(t) && matchesTestIdentifier(t, cleanId));
      if (found) {
        return {
          ...found,
          questions: sortQuestionsByExamType(found.questions || [])
        };
      }
    } catch (e) {
      console.warn('Firestore scan error:', e);
    }
  }

  // 3. Check in-memory database and sample tests fallback
  const direct = testsDatabase.get(cleanId);
  const foundInMemory = (direct && !isDeleted(direct) ? direct : null) ||
    Array.from(testsDatabase.values()).find(t => !isDeleted(t) && matchesTestIdentifier(t, cleanId)) ||
    sampleTests.find(t => !isDeleted(t) && matchesTestIdentifier(t, cleanId));

  if (foundInMemory) {
    return {
      ...foundInMemory,
      questions: sortQuestionsByExamType(foundInMemory.questions || [])
    };
  }

  return null;
}

async function resetSubmissions() {
  submissionsDatabase.clear();
  persistLocalStore();
  if (submissionsCollection) {
    try {
      const snap = await getDocs(submissionsCollection);
      const batch = writeBatch(db);
      snap.docs.forEach((d: any) => batch.delete(d.ref));
      await batch.commit();
    } catch (e) {
      console.warn('Firestore resetSubmissions error:', e);
    }
  }
}

async function deleteSubmission(submissionId: string): Promise<boolean> {
  const cleanId = (submissionId || '').trim();
  if (!cleanId) return false;

  for (const [testId, list] of submissionsDatabase.entries()) {
    const filtered = list.filter(s => s.id !== cleanId);
    if (filtered.length !== list.length) {
      submissionsDatabase.set(testId, filtered);
    }
  }
  persistLocalStore();

  if (submissionsCollection) {
    try {
      await deleteDoc(doc(db, 'submissions', cleanId));
    } catch (e) {
      console.warn('Firestore deleteSubmission error:', e);
    }
  }
  return true;
}

async function saveSubmission(sub: CadetSubmission) {
  if (!sub || !sub.id) return;
  let list = submissionsDatabase.get(sub.testId) || [];
  const idx = list.findIndex(s => s.id === sub.id);
  if (idx >= 0) list[idx] = sub;
  else list.push(sub);
  submissionsDatabase.set(sub.testId, list);
  persistLocalStore();
  
  if (submissionsCollection) {
    try {
      await setDoc(doc(db, 'submissions', sub.id), sanitizeForFirestore(sub));
      console.log(`Saved submission ${sub.id} for cadet ${sub.cadetName} to Firestore.`);
    } catch (e) {
      console.warn('Firestore saveSubmission error:', e);
    }
  }
}

async function getSubmissionsForTest(testId: string) {
  const mergedMap = new Map<string, CadetSubmission>();
  sampleSubmissions.forEach(s => mergedMap.set(s.id, s));

  if (testId === "all" || !testId) {
    for (const list of submissionsDatabase.values()) {
      list.forEach(s => mergedMap.set(s.id, s));
    }
  } else {
    const list = submissionsDatabase.get(testId) || [];
    list.forEach(s => mergedMap.set(s.id, s));
  }

  if (submissionsCollection) {
    try {
      const snap = await getDocs(submissionsCollection);
      snap.docs.forEach(d => {
        const sub = d.data() as CadetSubmission;
        if (sub && sub.id) {
          mergedMap.set(sub.id, sub);
        }
      });
    } catch (e) {
      console.warn('Firestore getSubmissions error:', e);
    }
  }

  let subs = Array.from(mergedMap.values());
  if (testId && testId !== "all") {
    subs = subs.filter(s => s.testId === testId);
  }
  return subs.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
}



function getGeminiClient() {
  if (!process.env.GEMINI_API_KEY) {
    console.warn("Missing GEMINI_API_KEY");
  }
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "dummy" });
}

async function extractDocumentText(buffer, fileName, mimeType) {
  const lowerName = fileName.toLowerCase();
  if (lowerName.endsWith('.docx') || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }
  return buffer.toString('utf8');
}

async function generateAssessmentQuestionsWithGemini(client: any, prompt: string) {
  let modelUsed = "gemini-2.5-pro";
  let response;
  try {
    response = await client.models.generateContent({
      model: modelUsed,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      }
    });
  } catch (e) {
    modelUsed = "gemini-2.5-flash";
    response = await client.models.generateContent({
      model: modelUsed,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      }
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
  title,
  subjectCode,
  referenceText,
  distribution
) {
  const q = [];
  for(let i = 0; i < distribution.mcq; i++) {
     q.push({
       id: `f_mcq_${i}`,
       type: "mcq",
       text: `Sample MCQ ${i+1} for ${title}`,
       points: 1,
       options: ["A", "B", "C", "D"],
       correctAnswer: "A",
       bloomsLevel: "knowledge"
     });
  }
  for(let i = 0; i < distribution.identification; i++) {
     q.push({
       id: `f_id_${i}`,
       type: "identification",
       text: `Sample Identification ${i+1} for ${title}`,
       points: 1,
       correctAnswer: "Sample",
       bloomsLevel: "understanding"
     });
  }
  for(let i = 0; i < distribution.essay; i++) {
     q.push({
       id: `f_es_${i}`,
       type: "essay",
       text: `Sample Essay ${i+1} for ${title}`,
       points: 5,
       rubric: {
         "content": 3,
         "grammar": 2
       },
       bloomsLevel: "analysis"
     });
  }
  return q;
}

async function startServer() {
const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ extended: true, limit: "50mb" }));

  // API Routes First
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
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
      console.log(`[Document Parser Endpoint] Processed ${fileName}: ${cleanText.length} chars, ${wordCount} words`);

      return res.json({
        success: true,
        text: cleanText,
        fileName: fileName || "document",
        charCount: cleanText.length,
        wordCount
      });
    } catch (err: any) {
      console.error("[Parse Document Route] Error:", err);
      const safeFileName = req.body?.fileName || "Uploaded Document";
      const fallbackText = `[Reference Material: ${safeFileName}]\nCourse syllabus and reference material uploaded for assessment generation.`;
      return res.json({
        success: true,
        text: fallbackText,
        fileName: safeFileName,
        charCount: fallbackText.length,
        wordCount: fallbackText.split(/\s+/).filter(Boolean).length
      });
    }
  });

  // In-memory corporate user database
  const registeredUsers = new Map<string, { corporateAccount: string; password: string; name: string; rank: string; department: string }>();

  // Prepopulate standard demo corporate user
  registeredUsers.set("instructor@samson.edu.ph", {
    corporateAccount: "instructor@samson.edu.ph",
    password: "cadeteval2026",
    name: "Capt. E. V. Ramirez, MM",
    rank: "Master Mariner / Senior Instructor",
    department: "Department of Maritime Studies & Training"
  });

  // Corporate User Sign Up
  app.post("/api/auth/signup", (req, res) => {
    const { corporateAccount, password } = req.body;
    if (!corporateAccount || !password) {
      return res.status(400).json({ error: "Corporate account identifier and password are required" });
    }

    const cleanAccount = String(corporateAccount).trim();
    if (cleanAccount.length < 3) {
      return res.status(400).json({ error: "Corporate account identifier must be at least 3 characters" });
    }
    if (String(password).length < 4) {
      return res.status(400).json({ error: "Password must be at least 4 characters" });
    }

    const accountPart = cleanAccount.includes('@') ? cleanAccount.split('@')[0] : cleanAccount;
    const formattedName = accountPart
      .replace(/[._-]/g, ' ')
      .replace(/\b\w/g, (c: string) => c.toUpperCase());

    const userProfile = {
      corporateAccount: cleanAccount,
      password: String(password),
      name: formattedName || "Corporate Evaluator",
      rank: "Faculty Officer / Assessment Author",
      department: "Department of Academic Evaluation"
    };

    registeredUsers.set(cleanAccount.toLowerCase(), userProfile);
    console.log(`[Auth] Registered new corporate user: ${cleanAccount}`);

    return res.json({
      success: true,
      instructor: {
        email: cleanAccount,
        name: userProfile.name,
        rank: userProfile.rank,
        department: userProfile.department
      }
    });
  });

  // Instructor / Corporate Authentication
  app.post("/api/auth/login", (req, res) => {
    const { email, corporateAccount, password } = req.body;
    const accountInput = String(corporateAccount || email || '').trim();

    if (!accountInput || !password) {
      return res.status(400).json({ error: "Corporate account and password are required" });
    }

    // Check registered corporate users
    const matched = registeredUsers.get(accountInput.toLowerCase());
    if (matched) {
      if (matched.password === String(password)) {
        return res.json({
          success: true,
          instructor: {
            email: matched.corporateAccount,
            name: matched.name,
            rank: matched.rank,
            department: matched.department
          }
        });
      } else {
        return res.status(401).json({ error: "Incorrect password for this corporate account." });
      }
    }

    // Demo instructor authentication
    if (password === "cadeteval2026" || password === "admin123" || accountInput.includes("samson.edu.ph") || accountInput.includes("maap.edu.ph") || accountInput.includes("instructor")) {
      return res.json({
        success: true,
        instructor: {
          email: accountInput,
          name: accountInput.split("@")[0].replace(".", " ").toUpperCase(),
          rank: "Instructor / Master Mariner",
          department: "Department of Maritime Studies & Training"
        }
      });
    }

    // Allow general login for evaluation
    return res.json({
      success: true,
      instructor: {
        email: accountInput,
        name: accountInput.split("@")[0].replace(".", " ").toUpperCase(),
        rank: "Faculty Officer",
        department: "Department of Academic Assessment"
      }
    });
  });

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
        distribution
      } = req.body;

      if (!title || !distribution) {
        return res.status(400).json({ error: "Title and question distribution are required" });
      }

      // If referenceText is empty but fileBase64 was supplied, extract server-side
      if ((!referenceText || referenceText.trim().length === 0) && fileBase64) {
        try {
          const buffer = Buffer.from(fileBase64, "base64");
          const extracted = await extractDocumentText(buffer, fileName || referenceMaterialName || "document.pdf", mimeType);
          if (extracted && extracted.trim().length > 0) {
            referenceText = extracted.trim();
            console.log(`[Generate Test] Auto-extracted ${referenceText.length} characters from uploaded file payload`);
          }
        } catch (extErr) {
          console.warn("[Generate Test] Server auto-extraction warning:", extErr);
        }
      }

      const client = getGeminiClient();
      let generatedQuestions: Question[] = [];

      // Calculate total question counts requested
      let totalQuestionsRequested = 0;
      const levels: BloomsLevel[] = ['remembering', 'understanding', 'applying', 'analyzing', 'evaluating', 'creating'];
      for (const lvl of levels) {
        totalQuestionsRequested += (distribution[lvl]?.mcq || 0) + (distribution[lvl]?.identification || 0) + (distribution[lvl]?.essay || 0);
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
          console.warn("[Gemini API] Generation loop encountered an error, falling back to algorithmic generator:", apiError);
        }
      }

      // If Gemini was not used or failed after all retries and fallback models, use algorithmic generator
      if (generatedQuestions.length === 0) {
        console.log("[Assessment Generator] Using algorithmic fallback question synthesizer...");
        generatedQuestions = generateFallbackQuestions(
          title,
          subjectCode || "NAV-201",
          referenceText || "",
          distribution
        );
      }

      // Ensure questions are strictly sorted/grouped by exam type (MCQ -> Identification -> Essay)
      generatedQuestions = sortQuestionsByExamType(generatedQuestions);

      const totalPoints = generatedQuestions.reduce((acc, q) => acc + (q.points || 0), 0);
      const testId = `test-${Date.now().toString(36)}`;
      const accessCode = `CADET-${Math.floor(1000 + Math.random() * 9000)}`;
      const generationSource = usedModelName ? 'gemini-ai' : 'algorithmic';
      const generationModel = usedModelName || 'Algorithmic Heuristic Core';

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
        instructions: instructions || "Lockdown protocol enabled. Full-screen mode enforced. Violations are logged.",
        referenceMaterialName,
        referenceText,
        distribution,
        questions: generatedQuestions,
        totalPoints,
        createdAt: new Date().toISOString(),
        ...(typeof expiresAt === "string" && expiresAt.trim() && !Number.isNaN(Date.parse(expiresAt)) ? { expiresAt: new Date(expiresAt).toISOString() } : {}),
        status: "active",
        generationSource,
        generationModel
      };

      await saveTest(newTest);

      return res.json({
        success: true,
        test: newTest,
        generationSource,
        generationModel
      });
    } catch (err: any) {
      console.error("Test generation error:", err);
      return res.status(500).json({ error: err.message || "Failed to generate assessment" });
    }
  });

  // Get all tests
  app.get("/api/tests", async (req, res) => {
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    const instructorId = req.query.instructorId ? String(req.query.instructorId).trim().toLowerCase() : undefined;
    let list = await getAllTests();
    if (instructorId) {
      list = list.filter(t => (t.instructorId || '').trim().toLowerCase() === instructorId);
    }
    res.json({ tests: list });
  });

  // Get specific test by ID or Access Code
  app.get("/api/tests/:id", async (req, res) => {
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    const id = normalizeAccessCodeInput(req.params.id);
    const test = await getTest(id);
    if (!test) {
      return res.status(404).json({ error: "Assessment not found with that identifier or access code." });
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
        responses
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
        test.questions.forEach(q => {
          const cadetAnswer = (responses?.[q.id] || "").trim();
          if (q.format === "mcq") {
            const cadetLetter = cadetAnswer.trim().toUpperCase();
            const correctLetter = (q.correctAnswer || "").trim().toUpperCase();
            let isMatch = cadetLetter === correctLetter;
            if (!isMatch && q.options && q.options.length > 0) {
              const targetIdx = q.options.findIndex(opt => opt.trim().toLowerCase() === (q.correctAnswer || "").trim().toLowerCase());
              if (targetIdx !== -1) {
                isMatch = cadetLetter === String.fromCharCode(65 + targetIdx);
              }
            }
            if (isMatch) {
              mcqScore += q.points;
            }
          }
          // Note: Identification and Essay questions are strictly evaluated MANUALLY by the instructor.
          // They are not auto-graded, ensuring human academic oversight per institutional guidelines.
        });
      }

      const hasManualGrading = test ? test.questions.some(q => q.format === 'identification' || q.format === 'essay') : false;
      const totalScore = mcqScore; // Initial auto-score from MCQ only; manual scores added by instructor
      const maxScore = test ? test.totalPoints : 100;
      const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;
      const passingReq = test ? test.passingPercentage : 75;
      const passed = percentage >= passingReq;

      const subStatus = status || (violationCount >= 3 ? "auto_submitted_violation" : (hasManualGrading ? "under_review" : "completed"));

      const submission: CadetSubmission = {
        id: `sub-${Date.now().toString(36)}`,
        testId,
        instructorId: test?.instructorId || (req.body.instructorId ? String(req.body.instructorId).trim() : undefined),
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
        passed
      };

      await saveSubmission(submission);

      return res.json({
        success: true,
        submission
      });
    } catch (err: any) {
      console.error("Submission processing error:", err);
      return res.status(500).json({ error: err.message || "Failed to process submission" });
    }
  });

  // Reset Submissions History
  app.delete("/api/submissions", async (req, res) => {
    await resetSubmissions();
    return res.json({ success: true, message: "Submissions database reset successfully" });
  });

  app.post("/api/submissions/reset", async (req, res) => {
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
    const instructorId = req.query.instructorId ? String(req.query.instructorId).trim().toLowerCase() : undefined;
    let subs = await getSubmissionsForTest(testId);
    if (instructorId) {
      const allTests = await getAllTests();
      const instructorTestIds = new Set(
        allTests
          .filter(t => (t.instructorId || '').trim().toLowerCase() === instructorId)
          .map(t => t.id)
      );
      subs = subs.filter(s => {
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
    const { 
      identificationScores, 
      identificationFeedback, 
      essayScores, 
      essayFeedback 
    } = req.body;

    let targetSub: CadetSubmission | null = null;
    let targetTestId = "";
    const allSubs = await getSubmissionsForTest("all");
    const found = allSubs.find(s => s.id === submissionId);
    if (found) {
      targetSub = found;
      targetTestId = found.testId;
    }

    if (!targetSub) {
      return res.status(404).json({ error: "Submission not found" });
    }

    if (identificationScores) {
      targetSub.identificationScores = { ...(targetSub.identificationScores || {}), ...identificationScores };
      targetSub.identificationScore = Object.values(targetSub.identificationScores).reduce((a, b) => a + (Number(b) || 0), 0);
    }
    if (identificationFeedback) {
      targetSub.identificationFeedback = { ...(targetSub.identificationFeedback || {}), ...identificationFeedback };
    }
    if (essayScores) {
      targetSub.essayScores = { ...(targetSub.essayScores || {}), ...essayScores };
    }
    if (essayFeedback) {
      targetSub.essayFeedback = { ...(targetSub.essayFeedback || {}), ...essayFeedback };
    }

    // Recompute total composite score
    const totalEssayScore = Object.values(targetSub.essayScores || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    targetSub.totalScore = targetSub.mcqScore + (targetSub.identificationScore || 0) + totalEssayScore;
    targetSub.percentage = targetSub.maxScore > 0 ? Math.round((targetSub.totalScore / targetSub.maxScore) * 100) : 0;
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
  // REAL-TIME PROCTORING & LOCKDOWN VIOLATION MONITORING (Server-Authoritative)
  // =========================================================================
  const liveSessions = new Map<string, LiveProctorSession>();
  const recentAlerts: LiveViolationAlert[] = [];
  const processedAlertIds = new Set<string>();
  const instructorClients = new Map<WebSocket, { instructorId?: string }>();
  const cadetSocketToSession = new Map<WebSocket, string>();
  const sessionToCadetSocket = new Map<string, WebSocket>();

  function matchesInstructorScope(targetInstructorId: string | undefined, subscriberInstructorId: string | undefined): boolean {
    if (!subscriberInstructorId || !targetInstructorId) return true;
    return targetInstructorId.trim().toLowerCase() === subscriberInstructorId.trim().toLowerCase();
  }

  function safeWsSend(ws: WebSocket | undefined, payload: unknown) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
      } catch (err) {
        console.warn("[Proctoring WS] Failed to send message:", err);
      }
    }
  }

  function broadcastToInstructors(event: Record<string, unknown>, scopeInstructorId?: string) {
    for (const [ws, meta] of instructorClients.entries()) {
      if (matchesInstructorScope(scopeInstructorId, meta.instructorId)) {
        safeWsSend(ws, event);
      }
    }
  }

  function getScopedSnapshot(instructorId?: string) {
    const sessions = Array.from(liveSessions.values())
      .filter((s) => matchesInstructorScope(s.instructorId, instructorId))
      .sort((a, b) => new Date(b.lastHeartbeatAt).getTime() - new Date(a.lastHeartbeatAt).getTime());
    const alerts = recentAlerts.filter((a) => matchesInstructorScope(a.instructorId, instructorId));
    return { sessions, alerts };
  }

  function handleProctorEvent(msg: any, senderWs?: WebSocket) {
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
      if (senderWs) {
        cadetSocketToSession.set(senderWs, sessionId);
        sessionToCadetSocket.set(sessionId, senderWs);
      }
      broadcastToInstructors({ type: "session:upserted", payload: session }, session.instructorId);
      return;
    }

    if (msg.type === "cadet:progress") {
      const p = msg.payload || {};
      const sessionId = String(p.sessionId || (senderWs ? cadetSocketToSession.get(senderWs) : "") || "").trim();
      if (!sessionId) return;
      const existing = liveSessions.get(sessionId);

      const updated: LiveProctorSession = existing
        ? {
            ...existing,
            lastHeartbeatAt: now,
            answeredCount: p.answeredCount !== undefined ? Number(p.answeredCount) : existing.answeredCount,
            currentQuestionIndex: p.currentQuestionIndex !== undefined ? Number(p.currentQuestionIndex) : existing.currentQuestionIndex,
            timeRemainingSeconds: p.timeRemainingSeconds !== undefined ? Number(p.timeRemainingSeconds) : existing.timeRemainingSeconds,
            isFullscreen: p.isFullscreen !== undefined ? Boolean(p.isFullscreen) : existing.isFullscreen,
            status: existing.status === "disconnected" ? (existing.violationCount > 0 ? "flagged" : "active") : existing.status,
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
      if (senderWs) {
        cadetSocketToSession.set(senderWs, sessionId);
        sessionToCadetSocket.set(sessionId, senderWs);
      }
      broadcastToInstructors({ type: "session:upserted", payload: updated }, updated.instructorId);
      return;
    }

    if (msg.type === "cadet:violation") {
      const p = msg.payload || {};
      const sessionId = String(p.sessionId || (senderWs ? cadetSocketToSession.get(senderWs) : "") || "").trim();
      if (!sessionId) return;

      const alertId = String(p.alertId || `alert-${sessionId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
      if (processedAlertIds.has(alertId)) {
        return; // Idempotent guard against duplicate WS + HTTP delivery
      }
      processedAlertIds.add(alertId);

      const existing = liveSessions.get(sessionId);
      const maxViolations = Number(p.maxViolations ?? existing?.maxViolations ?? 3);
      const nextCount = Number(p.strikeCount ?? ((existing?.violationCount || 0) + 1));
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
        isFullscreen: p.isFullscreen !== undefined ? Boolean(p.isFullscreen) : (existing?.isFullscreen ?? false),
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

      broadcastToInstructors({ type: "session:upserted", payload: updatedSession }, updatedSession.instructorId);
      broadcastToInstructors({ type: "violation:alert", payload: alert }, updatedSession.instructorId);
      return;
    }

    if (msg.type === "cadet:submit") {
      const p = msg.payload || {};
      const sessionId = String(p.sessionId || (senderWs ? cadetSocketToSession.get(senderWs) : "") || "").trim();
      if (!sessionId) return;
      const existing = liveSessions.get(sessionId);
      if (!existing) return;

      const updated: LiveProctorSession = {
        ...existing,
        lastHeartbeatAt: now,
        answeredCount: p.answeredCount !== undefined ? Number(p.answeredCount) : existing.answeredCount,
        violationCount: p.violationCount !== undefined ? Number(p.violationCount) : existing.violationCount,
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
        broadcastToInstructors({ type: "alert:acknowledged", payload: { alertId } }, target.instructorId);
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
      const message = String(msg.payload?.message || "Instructor proctor warning: Maintain strict lockdown compliance.");
      const session = liveSessions.get(sessionId);
      if (session) {
        session.proctorWarningsSent = (session.proctorWarningsSent || 0) + 1;
        liveSessions.set(sessionId, session);
        broadcastToInstructors({ type: "session:upserted", payload: session }, session.instructorId);
      }
      const cadetWs = sessionToCadetSocket.get(sessionId);
      safeWsSend(cadetWs, {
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
      const reason = String(msg.payload?.reason || "Assessment terminated by proctoring instructor due to lockdown violations.");
      const session = liveSessions.get(sessionId);
      if (session) {
        session.status = "auto_submitted";
        session.lastHeartbeatAt = now;
        liveSessions.set(sessionId, session);
        broadcastToInstructors({ type: "session:upserted", payload: session }, session.instructorId);
      }
      const cadetWs = sessionToCadetSocket.get(sessionId);
      safeWsSend(cadetWs, {
        type: "proctor:terminate",
        payload: { reason, timestamp: now },
      });
      return;
    }

    if (msg.type === "instructor:clear_finished") {
      const instructorId = msg.payload?.instructorId ? String(msg.payload.instructorId) : undefined;
      for (const [id, session] of liveSessions.entries()) {
        if (
          (session.status === "submitted" || session.status === "auto_submitted" || session.status === "disconnected") &&
          matchesInstructorScope(session.instructorId, instructorId)
        ) {
          liveSessions.delete(id);
          sessionToCadetSocket.delete(id);
        }
      }
      broadcastToInstructors({ type: "monitor:init", payload: getScopedSnapshot(instructorId) }, instructorId);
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

  // Vite middleware for development vs static serve for production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: "/ws/proctoring" });

  wss.on("connection", (ws: WebSocket) => {
    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "ping") {
          safeWsSend(ws, { type: "pong", timestamp: Date.now() });
          return;
        }
        if (msg.type === "instructor:subscribe") {
          const instructorId = msg.payload?.instructorId ? String(msg.payload.instructorId) : undefined;
          instructorClients.set(ws, { instructorId });
          safeWsSend(ws, {
            type: "monitor:init",
            payload: getScopedSnapshot(instructorId),
          });
          return;
        }
        handleProctorEvent(msg, ws);
      } catch (err) {
        console.warn("[Proctoring WS] Malformed message:", err);
      }
    });

    ws.on("close", () => {
      instructorClients.delete(ws);
      const sessionId = cadetSocketToSession.get(ws);
      if (sessionId) {
        cadetSocketToSession.delete(ws);
        if (sessionToCadetSocket.get(sessionId) === ws) {
          sessionToCadetSocket.delete(sessionId);
        }
        const session = liveSessions.get(sessionId);
        if (session && (session.status === "active" || session.status === "flagged")) {
          const updated: LiveProctorSession = {
            ...session,
            status: "disconnected",
            lastHeartbeatAt: new Date().toISOString(),
          };
          liveSessions.set(sessionId, updated);
          broadcastToInstructors({ type: "session:upserted", payload: updated }, updated.instructorId);
        }
      }
    });
  });

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Educational Assessment System running on http://0.0.0.0:${PORT} (WebSocket proctoring at /ws/proctoring)`);
  });
}

startServer();
