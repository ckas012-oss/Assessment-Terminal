const fs = require('fs');

let server = fs.readFileSync('server.ts', 'utf8');

const oldInit = `import { initializeApp } from "firebase/app";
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
}`;

const newInit = `import { initializeApp, applicationDefault, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import fs from "fs";

let db: any;
let testsCollection: any;
let submissionsCollection: any;

try {
  const config = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
  if (getApps().length === 0) {
    initializeApp({
      credential: applicationDefault(),
      projectId: config.projectId,
    });
  }
  db = getFirestore();
  db.settings({ databaseId: config.firestoreDatabaseId });
  testsCollection = db.collection('tests');
  submissionsCollection = db.collection('submissions');
  console.log("Firebase Admin initialized with Firestore Database ID:", config.firestoreDatabaseId);
} catch (err) {
  console.error("Failed to initialize Firebase Admin:", err);
}`;

server = server.replace(oldInit, newInit);

server = server.replace(/await setDoc\(doc\(testsCollection, test\.id\), test\);/g, `await testsCollection.doc(test.id).set(test);`);
server = server.replace(/const docSnap = await getDoc\(doc\(testsCollection, id\)\);/g, `const docSnap = await testsCollection.doc(id).get();`);
server = server.replace(/const docSnap = await getDoc\(doc\(testsCollection, test\.id\)\);/g, `const docSnap = await testsCollection.doc(test.id).get();`);
server = server.replace(/if \(docSnap\.exists\(\)\) return docSnap\.data\(\) as AssessmentTest;/g, `if (docSnap.exists) return docSnap.data() as AssessmentTest;`);

server = server.replace(/const q = query\(testsCollection, where\('accessCode', '==', id\.toUpperCase\(\)\)\);\s*const snapshot = await getDocs\(q\);/g, `const snapshot = await testsCollection.where('accessCode', '==', id.toUpperCase()).limit(1).get();`);

server = server.replace(/await setDoc\(doc\(submissionsCollection, sub\.id\), sub\);/g, `await submissionsCollection.doc(sub.id).set(sub);`);
server = server.replace(/const snap = await getDocs\(submissionsCollection\);/g, `const snap = await submissionsCollection.get();`);

server = server.replace(/const q = query\(submissionsCollection, where\('testId', '==', testId\)\);\s*const snap = await getDocs\(q\);/g, `const snap = await submissionsCollection.where('testId', '==', testId).get();`);

server = server.replace(/const snap = await getDocs\(testsCollection\);/g, `const snap = await testsCollection.get();`);

server = server.replace(/const batch = writeBatch\(db\);\s*snap\.docs\.forEach\(docSnap => batch\.delete\(docSnap\.ref\)\);\s*await batch\.commit\(\);/g, `const batch = db.batch();\n      snap.docs.forEach((doc: any) => batch.delete(doc.ref));\n      await batch.commit();`);

server = server.replace(/getDoc\(doc\(testsCollection, test\.id\)\)\.then\(docSnap => \{/g, `testsCollection.doc(test.id).get().then((docSnap: any) => {`);
server = server.replace(/if \(\!docSnap\.exists\(\)\) setDoc\(doc\(testsCollection, test\.id\), test\);/g, `if (!docSnap.exists) testsCollection.doc(test.id).set(test);`);

server = server.replace(/getDoc\(doc\(submissionsCollection, sub\.id\)\)\.then\(docSnap => \{/g, `submissionsCollection.doc(sub.id).get().then((docSnap: any) => {`);
server = server.replace(/if \(\!docSnap\.exists\(\)\) setDoc\(doc\(submissionsCollection, sub\.id\), sub\);/g, `if (!docSnap.exists) submissionsCollection.doc(sub.id).set(sub);`);

fs.writeFileSync('server.ts', server);
console.log('Patched server.ts with Firebase Admin SDK.');
