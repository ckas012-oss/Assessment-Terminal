const fs = require('fs');
let file = fs.readFileSync('src/pages/InstructorPortal.tsx', 'utf8');

file = file.replace(
  /const \[maxAttempts, setMaxAttempts\] = useState\(1\);/,
  `const [maxAttempts, setMaxAttempts] = useState(1);
  const [collapsedTopics, setCollapsedTopics] = useState<Record<string, boolean>>({});
  const toggleTopicCollapse = (topic: string) => {
    setCollapsedTopics(prev => ({ ...prev, [topic]: !prev[topic] }));
  };`
);

fs.writeFileSync('src/pages/InstructorPortal.tsx', file);
