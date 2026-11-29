const fs = require('fs');
let file = fs.readFileSync('server.ts', 'utf8');
file = file.replace(
  /db = getFirestore\(\);\s*db\.settings\(\{ databaseId: config\.firestoreDatabaseId \}\);/,
  "db = getFirestore(getApps()[0], config.firestoreDatabaseId);"
);
fs.writeFileSync('server.ts', file);
