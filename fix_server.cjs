const fs = require('fs');
let file = fs.readFileSync('server.ts', 'utf8');

// The file got mangled at line 5. 
// "import { createServer as createViteServer }try {" 
// I'll just write a fresh top section of server.ts.
const correctTop = `import "dotenv/config";
import express from "express";
import path from "path";
import mammoth from "mammoth";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
import { AssessmentTest, CadetSubmission, DistributionMatrix, Question, BloomsLevel, QuestionFormat, sortQuestionsByExamType } from "./src/types";
import { sampleTests, sampleSubmissions } from "./src/data/sampleTests";

import fs from "fs";
import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, doc, setDoc, getDoc, writeBatch } from "firebase/firestore";

let db: any;
let testsCollection: any;
let submissionsCollection: any;

try {
  const config = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
  const app = initializeApp(config);
  db = getFirestore(app, config.firestoreDatabaseId);
  testsCollection = collection(db, 'tests');
  submissionsCollection = collection(db, 'submissions');
  console.log("Firebase Client SDK initialized with Database ID:", config.firestoreDatabaseId);
} catch (err) {
  console.error("Firebase initialization failed:", err);
}

// Fallback in-memory DB if Firebase fails (for local development without credentials)
const testsDatabase: Map<string, AssessmentTest> = new Map();
const submissionsDatabase: Map<string, CadetSubmission[]> = new Map();

// Helper to save to Firestore or memory
async function saveTest(test: AssessmentTest) {
  testsDatabase.set(test.id, test);
  if (testsCollection) {
    try {
      await setDoc(doc(db, 'tests', test.id), test);
    } catch (e) { console.warn('Firestore error:', e); }
  }
}

async function getAllTests() {
  if (testsCollection) {
    try {
      const snap = await getDocs(testsCollection);
      return snap.docs.map(d => d.data() as AssessmentTest);
    } catch (e) { console.warn('Firestore error:', e); }
  }
  return Array.from(new Set(testsDatabase.values()));
}

async function getTest(id: string) {
  if (testsCollection) {
    try {
      const docRef = doc(db, 'tests', id);
      const snap = await getDoc(docRef);
      if (snap.exists()) return snap.data() as AssessmentTest;
    } catch (e) { console.warn('Firestore error:', e); }
  }
  return testsDatabase.get(id) || Array.from(new Set(testsDatabase.values())).find(t => t.accessCode === id);
}

async function resetSubmissions() {
  submissionsDatabase.clear();
  if (submissionsCollection) {
    try {
      const snap = await getDocs(submissionsCollection);
      const batch = writeBatch(db);
      snap.docs.forEach((d: any) => batch.delete(d.ref));
      await batch.commit();
    } catch (e) { console.warn('Firestore error:', e); }
  }
}

async function saveSubmission(sub: CadetSubmission) {
  let list = submissionsDatabase.get(sub.testId) || [];
  const idx = list.findIndex(s => s.id === sub.id);
  if (idx >= 0) list[idx] = sub;
  else list.push(sub);
  submissionsDatabase.set(sub.testId, list);
  
  if (submissionsCollection) {
    try {
      await setDoc(doc(db, 'submissions', sub.id), sub);
    } catch (e) { console.warn('Firestore error:', e); }
  }
}

async function getSubmissionsForTest(testId: string) {
  if (submissionsCollection) {
    try {
      const snap = await getDocs(submissionsCollection);
      let subs = snap.docs.map(d => d.data() as CadetSubmission);
      if (testId !== "all") {
        subs = subs.filter(s => s.testId === testId);
      }
      return subs.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
    } catch (e) { console.warn('Firestore error:', e); }
  }
  
  let subs: CadetSubmission[] = [];
  if (testId === "all") {
    for (const list of submissionsDatabase.values()) subs.push(...list);
  } else {
    subs = submissionsDatabase.get(testId) || [];
  }
  return subs.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
}
`;

// Find where to splice. Let's find "async function generateFallbackQuestions"
const splitIdx = file.indexOf('// Algorithmic fallback generator');
if (splitIdx === -1) {
    // try to find const ai = 
    const aiIdx = file.indexOf('const ai =');
    file = correctTop + "\n" + file.substring(aiIdx);
} else {
    // Just find "const ai = new GoogleGenAI" and start there.
    const aiIdx = file.indexOf('const ai = new GoogleGenAI');
    file = correctTop + "\n" + file.substring(aiIdx);
}

fs.writeFileSync('server.ts', file);
