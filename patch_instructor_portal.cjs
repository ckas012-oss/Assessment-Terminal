const fs = require('fs');

let file = fs.readFileSync('src/pages/InstructorPortal.tsx', 'utf8');

// Add state for collapsed topics
file = file.replace(
  /const \[questionBank, setQuestionBank\] = useState<Record<string, Question\[\]>>/,
  `const [collapsedTopics, setCollapsedTopics] = useState<Record<string, boolean>>({});
  const toggleTopicCollapse = (topic: string) => {
    setCollapsedTopics(prev => ({ ...prev, [topic]: !prev[topic] }));
  };
  const [questionBank, setQuestionBank] = useState<Record<string, Question[]>>`
);

// We need to import ChevronDown and ChevronRight from lucide-react if they aren't. Let's check imports.
if (!file.includes('ChevronDown')) {
  file = file.replace(/import \{([^}]+)\} from 'lucide-react';/, "import { $1, ChevronDown, ChevronRight } from 'lucide-react';");
}

// Add the collapse toggle to the Topic Header Bar
file = file.replace(
  /<BookOpen className="w-4 h-4 text-slate-500" \/>\s*<h3 className="text-base font-bold text-slate-900">\s*\{topic\}\s*<\/h3>/g,
  `<button 
    onClick={() => toggleTopicCollapse(topic)}
    className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity focus:outline-none"
  >
    {collapsedTopics[topic] ? <ChevronRight className="w-5 h-5 text-slate-500" /> : <ChevronDown className="w-5 h-5 text-slate-500" />}
    <BookOpen className="w-4 h-4 text-slate-500 hidden sm:block" />
    <h3 className="text-base font-bold text-slate-900 select-none">
      {topic}
    </h3>
  </button>`
);

// Conditionally render the questions list
file = file.replace(
  /\{\/\* Topic Questions List \*\/\}\s*<div className="p-4 bg-white max-h-\[450px\] overflow-y-auto space-y-3">/g,
  `{/* Topic Questions List */}
  {!collapsedTopics[topic] && (
    <div className="p-4 bg-white max-h-[450px] overflow-y-auto space-y-3 border-t border-slate-200">`
);

// Find where the questions list ends. It's after the questions.map.
// Let's use a regex that matches the map and its close. Since this is complex, we'll do it carefully.
// The map is: {questions.map((q, idx) => ( ... ))}
