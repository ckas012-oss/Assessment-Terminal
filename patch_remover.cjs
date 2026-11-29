const fs = require('fs');
let file = fs.readFileSync('src/pages/InstructorPortal.tsx', 'utf8');

// 1. Remove text 'Instructor Portal instructor.html' and 'Quiz Generator & Question Bank'
file = file.replace(
  /<div>\s*<div className="flex items-center gap-2">\s*<span className="px-2\.5 py-0\.5 rounded text-\[10px\] font-mono font-bold uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200">\s*Instructor Portal\s*<\/span>\s*<span className="text-xs text-slate-400 font-mono">instructor\.html<\/span>\s*<\/div>\s*<div className="flex items-center gap-3 mt-1\.5">\s*<span className="w-1\.5 h-7 bg-blue-600 rounded-xs"><\/span>\s*<h1 className="text-2xl sm:text-3xl font-bold text-slate-800 tracking-tight">\s*Quiz Generator & Question Bank\s*<\/h1>\s*<\/div>\s*<p className="text-sm text-slate-500 mt-1">\s*Create quizzes from your question bank topics, manage topics & items, and publish secure lockdown access codes\.\s*<\/p>\s*<\/div>/,
  '<div></div>'
);

// 2. Remove Item 2 Optional: AI Document Question Synthesis
file = file.replace(
  /\{\/\* Optional Section: AI Reference Material Synthesis \*\/\}\s*<div className="bg-white rounded-md p-6 border border-slate-200 shadow-xs">[\s\S]*?\{\/\* Right Column: Quiz Parameters & Lockdown Enforcement \*\/\}/,
  '{/* Right Column: Quiz Parameters & Lockdown Enforcement */}'
);

// 3. Remove Instructions for cadets and text box
file = file.replace(
  /<div>\s*<label className="block text-\[10px\] uppercase font-bold text-slate-400 tracking-wider mb-1">\s*Instructions for Cadets\s*<\/label>\s*<textarea\s*value=\{instructions\}\s*onChange=\{\(e\) => setInstructions\(e\.target\.value\)\}\s*rows=\{3\}\s*className="w-full text-xs font-mono bg-white border border-slate-200 rounded p-2 text-slate-800 focus:outline-none focus:border-blue-500 leading-relaxed"\s*\/>\s*<\/div>/,
  ''
);

fs.writeFileSync('src/pages/InstructorPortal.tsx', file);
