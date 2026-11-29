const fs = require('fs');
let file = fs.readFileSync('server.ts', 'utf8');

// I will just use a regex to replace everything from the START of the file up to `const ai = new GoogleGenAI`
const match = file.match(/[\s\S]*?(const ai = new GoogleGenAI)/);
if (match) {
  const top = fs.readFileSync('fix_server.cjs', 'utf8').split('const correctTop = `')[1].split('`;')[0];
  file = top + "\n" + match[1] + file.substring(match[0].length);
  fs.writeFileSync('server.ts', file);
} else {
  console.log("Could not find const ai = new GoogleGenAI");
}
