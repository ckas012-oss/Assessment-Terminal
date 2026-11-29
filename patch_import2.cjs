const fs = require('fs');
let file = fs.readFileSync('src/pages/InstructorPortal.tsx', 'utf8');

file = file.replace(
  /ChevronDown,/,
  `ChevronDown,
  ChevronRight,`
);

fs.writeFileSync('src/pages/InstructorPortal.tsx', file);
