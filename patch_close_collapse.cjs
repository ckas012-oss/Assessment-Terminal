const fs = require('fs');
let file = fs.readFileSync('src/pages/InstructorPortal.tsx', 'utf8');

file = file.replace(
  /\{\/\* Topic Questions List \*\/\}\s*<div className="p-4 bg-white max-h-\[450px\] overflow-y-auto space-y-3">/g,
  `{/* Topic Questions List */}
                    {!collapsedTopics[topic] && (
                    <div className="p-4 bg-white max-h-[450px] overflow-y-auto space-y-3 border-t border-slate-200">`
);

file = file.replace(
  /                        \)\)\s*\)\}\s*<\/div>\s*<\/div>\s*\)\)\}/,
  `                        ))
                      )}
                    </div>
                    )}
                  </div>
                ))}`
);

fs.writeFileSync('src/pages/InstructorPortal.tsx', file);
