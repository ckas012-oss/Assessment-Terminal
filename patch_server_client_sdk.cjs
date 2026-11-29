const fs = require('fs');
let server = fs.readFileSync('server.ts', 'utf8');

// Replace the firebase-admin imports and init
const oldInit = `import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import fs from "fs";

let db;
try {
  const config = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
  initializeApp({
    credential: applicationDefault(),
    projectId: config.projectId,
  });
  db = getFirestore();
  db.settings({ databaseId: config.firestoreDatabaseId });
  console.log("Firebase Admin initialized with Firestore Database ID:", config.firestoreDatabaseId);
} catch (err) {
  console.error("Failed to initialize Firebase Admin:", err);
}

const testsCollection = db ? db.collection('tests') : null;
const submissionsCollection = db ? db.collection('submissions') : null;`;

const newInit = `import { initializeApp } from "firebase/app";
import { getFirestore, collection, doc, setDoc, getDoc, getDocs, query, where, deleteDoc, writeBatch } from "firebase/firestore";
import fs from "fs";

let db: any;
let testsCollection: any;
let submissionsCollection: any;

try {
  const config = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
  const app = initializeApp(config);
  db = getFirestore(app, config.firestoreDatabaseId);
  testsCollection = collection(db, 'tests');
  submissionsCollection = collection(db, 'submissions');
  console.log("Firebase Client initialized with Firestore Database ID:", config.firestoreDatabaseId);
} catch (err) {
  console.error("Failed to initialize Firebase Client:", err);
}
`;

server = server.replace(oldInit, newInit);

// Now update the saveTest, getTest, saveSubmission, etc.
server = server.replace(/await testsCollection\.doc\(test\.id\)\.set\(test\);/g, `await setDoc(doc(testsCollection, test.id), test);`);
server = server.replace(/const doc = await testsCollection\.doc\(id\)\.get\(\);/g, `const docSnap = await getDoc(doc(testsCollection, id));`);
server = server.replace(/if \(doc\.exists\) return doc\.data\(\) as AssessmentTest;/g, `if (docSnap.exists()) return docSnap.data() as AssessmentTest;`);
server = server.replace(/const snapshot = await testsCollection\.where\('accessCode', '==', id\.toUpperCase\(\)\)\.limit\(1\)\.get\(\);/g, `const q = query(testsCollection, where('accessCode', '==', id.toUpperCase()));\n      const snapshot = await getDocs(q);`);
server = server.replace(/await submissionsCollection\.doc\(sub\.id\)\.set\(sub\);/g, `await setDoc(doc(submissionsCollection, sub.id), sub);`);
server = server.replace(/const snap = await submissionsCollection\.get\(\);/g, `const snap = await getDocs(submissionsCollection);`);
server = server.replace(/const snap = await submissionsCollection\.where\('testId', '==', testId\)\.get\(\);/g, `const q = query(submissionsCollection, where('testId', '==', testId));\n      const snap = await getDocs(q);`);
server = server.replace(/const snap = await testsCollection\.get\(\);/g, `const snap = await getDocs(testsCollection);`);
server = server.replace(/const batch = db\.batch\(\);\s*snap\.docs\.forEach\(doc => batch\.delete\(doc\.ref\)\);\s*await batch\.commit\(\);/g, `const batch = writeBatch(db);\n      snap.docs.forEach(docSnap => batch.delete(docSnap.ref));\n      await batch.commit();`);
server = server.replace(/testsCollection\.doc\(test\.id\)\.get\(\)\.then\(doc => \{/g, `getDoc(doc(testsCollection, test.id)).then(docSnap => {`);
server = server.replace(/if \(\!doc\.exists\) testsCollection\.doc\(test\.id\)\.set\(test\);/g, `if (!docSnap.exists()) setDoc(doc(testsCollection, test.id), test);`);
server = server.replace(/submissionsCollection\.doc\(sub\.id\)\.get\(\)\.then\(doc => \{/g, `getDoc(doc(submissionsCollection, sub.id)).then(docSnap => {`);
server = server.replace(/if \(\!doc\.exists\) submissionsCollection\.doc\(sub\.id\)\.set\(sub\);/g, `if (!docSnap.exists()) setDoc(doc(submissionsCollection, sub.id), sub);`);

fs.writeFileSync('server.ts', server);
console.log('Patched server.ts with Firebase Client SDK.');
