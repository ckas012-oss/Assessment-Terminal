const fs = require('fs');

let file = fs.readFileSync('server.ts', 'utf8');

// Remove firebase-admin imports
file = file.replace(/import \{ initializeApp, applicationDefault, getApps \} from "firebase-admin\/app";\n/, '');
file = file.replace(/import \{ getFirestore \} from "firebase-admin\/firestore";\n/, '');

// Add firebase/app and firebase/firestore imports
const importFirebase = `import { initializeApp } from "firebase/app";\nimport { getFirestore, collection, getDocs, doc, setDoc, getDoc, writeBatch } from "firebase/firestore";\n`;
file = file.replace(/import fs from "fs";\n/, `import fs from "fs";\n${importFirebase}`);

// Replace initialization
const initAdmin = `try {
  const config = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
  if (getApps().length === 0) {
    initializeApp({
      credential: applicationDefault(),
      projectId: config.projectId,
    });
  }
  db = getFirestore(getApps()[0], config.firestoreDatabaseId);
  testsCollection = db.collection('tests');
  submissionsCollection = db.collection('submissions');
  console.log("Firebase Admin initialized with Firestore Database ID:", config.firestoreDatabaseId);
} catch (err) {
  console.error("Firebase initialization failed:", err);
}`;

const initClient = `try {
  const config = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
  const app = initializeApp(config);
  db = getFirestore(app, config.firestoreDatabaseId);
  testsCollection = collection(db, 'tests');
  submissionsCollection = collection(db, 'submissions');
  console.log("Firebase Client SDK initialized with Database ID:", config.firestoreDatabaseId);
} catch (err) {
  console.error("Firebase initialization failed:", err);
}`;

file = file.replace(initAdmin, initClient);

// Fix fallback logic inside initialize
const oldInitAdmin = /try \{\s*const config = JSON\.parse\(fs\.readFileSync\('\.\/firebase-applet-config\.json', 'utf8'\)\);\s*if \(getApps\(\)\.length === 0\) \{\s*initializeApp\(\{\s*credential: applicationDefault\(\),\s*projectId: config\.projectId,\s*\}\);\s*\}\s*db = getFirestore\(\);\s*db\.settings\(\{ databaseId: config\.firestoreDatabaseId \}\);\s*testsCollection = db\.collection\('tests'\);\s*submissionsCollection = db\.collection\('submissions'\);\s*console\.log\("Firebase Admin initialized with Firestore Database ID:", config\.firestoreDatabaseId\);\s*\} catch \(err\) \{\s*console\.error\("Firebase initialization failed:", err\);\s*\}/;
file = file.replace(oldInitAdmin, initClient);

// Update DB functions
const getAllTestsAdmin = `async function getAllTests() {
  if (testsCollection) {
    try {
      const snap = await testsCollection.get();
      return snap.docs.map(d => d.data() as AssessmentTest);
    } catch (e) { console.warn('Firestore error:', e); }
  }
  return Array.from(new Set(testsDatabase.values()));
}`;
const getAllTestsClient = `async function getAllTests() {
  if (testsCollection) {
    try {
      const snap = await getDocs(testsCollection);
      return snap.docs.map(d => d.data() as AssessmentTest);
    } catch (e) { console.warn('Firestore error:', e); }
  }
  return Array.from(new Set(testsDatabase.values()));
}`;
file = file.replace(getAllTestsAdmin, getAllTestsClient);

const getTestAdmin = `async function getTest(id: string) {
  if (testsCollection) {
    try {
      const docRef = testsCollection.doc(id);
      const snap = await docRef.get();
      if (snap.exists) return snap.data() as AssessmentTest;
    } catch (e) { console.warn('Firestore error:', e); }
  }
  return testsDatabase.get(id) || Array.from(new Set(testsDatabase.values())).find(t => t.accessCode === id);
}`;
const getTestClient = `async function getTest(id: string) {
  if (testsCollection) {
    try {
      const docRef = doc(db, 'tests', id);
      const snap = await getDoc(docRef);
      if (snap.exists()) return snap.data() as AssessmentTest;
    } catch (e) { console.warn('Firestore error:', e); }
  }
  return testsDatabase.get(id) || Array.from(new Set(testsDatabase.values())).find(t => t.accessCode === id);
}`;
file = file.replace(getTestAdmin, getTestClient);

const saveTestAdmin = `async function saveTest(test: AssessmentTest) {
  testsDatabase.set(test.id, test);
  if (testsCollection) {
    try {
      await testsCollection.doc(test.id).set(test);
    } catch (e) { console.warn('Firestore error:', e); }
  }
}`;
const saveTestClient = `async function saveTest(test: AssessmentTest) {
  testsDatabase.set(test.id, test);
  if (testsCollection) {
    try {
      await setDoc(doc(db, 'tests', test.id), test);
    } catch (e) { console.warn('Firestore error:', e); }
  }
}`;
file = file.replace(saveTestAdmin, saveTestClient);

const resetSubsAdmin = `async function resetSubmissions() {
  submissionsDatabase.clear();
  if (submissionsCollection) {
    try {
      const snap = await submissionsCollection.get();
      const batch = db.batch();
      snap.docs.forEach((doc: any) => batch.delete(doc.ref));
      await batch.commit();
    } catch (e) { console.warn('Firestore error:', e); }
  }
}`;
const resetSubsClient = `async function resetSubmissions() {
  submissionsDatabase.clear();
  if (submissionsCollection) {
    try {
      const snap = await getDocs(submissionsCollection);
      const batch = writeBatch(db);
      snap.docs.forEach((d: any) => batch.delete(d.ref));
      await batch.commit();
    } catch (e) { console.warn('Firestore error:', e); }
  }
}`;
file = file.replace(resetSubsAdmin, resetSubsClient);

const saveSubAdmin = `async function saveSubmission(sub: CadetSubmission) {
  submissionsDatabase.set(sub.id, sub);
  if (submissionsCollection) {
    try {
      await submissionsCollection.doc(sub.id).set(sub);
    } catch (e) { console.warn('Firestore error:', e); }
  }
}`;
const saveSubClient = `async function saveSubmission(sub: CadetSubmission) {
  submissionsDatabase.set(sub.id, sub);
  if (submissionsCollection) {
    try {
      await setDoc(doc(db, 'submissions', sub.id), sub);
    } catch (e) { console.warn('Firestore error:', e); }
  }
}`;
file = file.replace(saveSubAdmin, saveSubClient);

const getSubsAdmin = `async function getSubmissionsForTest(testId: string) {
  if (submissionsCollection) {
    try {
      const snap = await submissionsCollection.get();
      let subs = snap.docs.map(d => d.data() as CadetSubmission);
      if (testId !== "all") {
        subs = subs.filter(s => s.testId === testId);
      }
      return subs.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
    } catch (e) { console.warn('Firestore error:', e); }
  }
  let subs = Array.from(new Set(submissionsDatabase.values()));
  if (testId !== "all") {
    subs = subs.filter(s => s.testId === testId);
  }
  return subs.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
}`;
const getSubsClient = `async function getSubmissionsForTest(testId: string) {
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
  let subs = Array.from(new Set(submissionsDatabase.values()));
  if (testId !== "all") {
    subs = subs.filter(s => s.testId === testId);
  }
  return subs.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
}`;
file = file.replace(getSubsAdmin, getSubsClient);

fs.writeFileSync('server.ts', file);
