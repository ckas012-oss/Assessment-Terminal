const fs = require('fs');
let file = fs.readFileSync('src/pages/InstructorPortal.tsx', 'utf8');

file = file.replace(
  /<div className="flex items-center gap-2">\s*<BookOpen className="w-4 h-4 text-slate-500" \/>\s*<h3 className="text-base font-bold text-slate-900">\s*\{topic\}\s*<\/h3>/gm,
  `<div className="flex items-center gap-2">
                          <button 
                            onClick={() => toggleTopicCollapse(topic)}
                            className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity focus:outline-none"
                          >
                            {collapsedTopics[topic] ? <ChevronRight className="w-5 h-5 text-slate-500" /> : <ChevronDown className="w-5 h-5 text-slate-500" />}
                            <BookOpen className="w-4 h-4 text-slate-500 hidden sm:block" />
                            <h3 className="text-base font-bold text-slate-900 select-none text-left">
                              {topic}
                            </h3>
                          </button>`
);

fs.writeFileSync('src/pages/InstructorPortal.tsx', file);
