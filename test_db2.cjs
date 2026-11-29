const { initializeApp, applicationDefault, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');

async function run() {
  const firebaseConfig = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
  
  if (getApps().length === 0) {
    initializeApp({
      credential: applicationDefault(),
      projectId: firebaseConfig.projectId
    });
  }
  const db = getFirestore();
  if (firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)') {
    db.settings({ databaseId: firebaseConfig.firestoreDatabaseId });
  }
  
  const testsCollection = db.collection('tests');
  
  try {
    console.log("Fetching tests...");
    const snap = await testsCollection.limit(1).get();
    console.log("Success! Found", snap.size, "tests.");
  } catch (err) {
    console.error("Failed:", err);
  }
}
run();
