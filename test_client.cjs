const { initializeApp } = require('firebase/app');
const { getFirestore, collection, getDocs } = require('firebase/firestore');
const fs = require('fs');

async function run() {
  const firebaseConfig = JSON.parse(fs.readFileSync('./firebase-applet-config.json', 'utf8'));
  const app = initializeApp(firebaseConfig);
  const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  const testsCollection = collection(db, 'tests');
  
  try {
    console.log("Fetching tests using client SDK...");
    const snap = await getDocs(testsCollection);
    console.log("Success! Found", snap.size, "tests.");
  } catch (err) {
    console.error("Failed:", err);
  }
}
run();
