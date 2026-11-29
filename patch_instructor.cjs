const fs = require('fs');
let file = fs.readFileSync('src/pages/InstructorPortal.tsx', 'utf8');

// 1. Remove text 'Instructor Portal instructor.html' and 'Quiz Generator & Question Bank'
file = file.replace(
  /<div className="flex items-center gap-2">\s*<span className="px-2\.5 py-0\.5 rounded text-\[10px\] font-mono font-bold uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200">\s*Instructor Portal\s*<\/span>\s*<span className="text-xs text-slate-400 font-mono">instructor\.html<\/span>\s*<\/div>\s*<div className="flex items-center gap-3 mt-1\.5">\s*<span className="w-1\.5 h-7 bg-blue-600 rounded-xs"><\/span>\s*<h1 className="text-2xl sm:text-3xl font-bold text-slate-800 tracking-tight">\s*Quiz Generator & Question Bank\s*<\/h1>\s*<\/div>\s*<p className="text-sm text-slate-500 mt-1">\s*Create quizzes from your question bank topics, manage topics & items, and publish secure lockdown access codes\.\s*<\/p>/,
  ''
);

// We should check if the above regex is perfect. I'll do this in a multi-step replacement using file indices instead of regex if it's too complex, or I'll just use a more lenient regex.
