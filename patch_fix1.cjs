const fs = require('fs');
let file = fs.readFileSync('src/pages/InstructorPortal.tsx', 'utf8');

file = file.replace(
  /\{\/\* Right Column: Quiz Parameters & Lockdown Enforcement \*\/\}/,
  `</div>\n            {/* Right Column: Quiz Parameters & Lockdown Enforcement */}`
);

fs.writeFileSync('src/pages/InstructorPortal.tsx', file);
