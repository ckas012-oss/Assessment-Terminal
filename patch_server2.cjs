const fs = require('fs');

let file = fs.readFileSync('server.ts', 'utf8');

// The file might contain multiple 'try {' blocks. We just want to replace the FIRST try block.
// Let's just find the first occurrence of "try {" and everything up to "console.error("Firebase initialization failed:", err);"
const firstTry = file.substring(file.indexOf('try {'), file.indexOf('}', file.indexOf('console.error("Firebase initialization failed:", err)')) + 1);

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

file = file.replace(firstTry, initClient);
// Now remove the other try block if we have a duplicate
const secondTry = file.substring(file.indexOf('try {', file.indexOf(initClient) + initClient.length), file.indexOf('}', file.indexOf('console.error("Firebase initialization failed:', file.indexOf(initClient) + initClient.length)) + 1);
if (secondTry.includes("initializeApp")) {
  file = file.replace(secondTry, '');
}

fs.writeFileSync('server.ts', file);
