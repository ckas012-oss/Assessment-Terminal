const fs = require('fs');
let file = fs.readFileSync('src/pages/InstructorPortal.tsx', 'utf8');

file = file.replace(
  /import \{\n\s*FileText,\n\s*Users,\n\s*BookOpen,\n\s*Settings,\n\s*Save,\n\s*Play,\n\s*Plus,\n\s*Trash2,\n\s*Edit3,\n\s*Check,\n\s*ExternalLink,\n\s*RefreshCw,\n\s*ShieldAlert,\n\s*Layers,\n\s*Clock,\n\s*Percent,\n\s*Sliders,\n\s*Award,\n\s*ChevronDown,\n\s*Upload,\n\s*Sparkles,\n\s*FileQuestion,\n\s*Square,\n\s*CheckSquare\n\} from 'lucide-react';/,
  `import {
  FileText,
  Users,
  BookOpen,
  Settings,
  Save,
  Play,
  Plus,
  Trash2,
  Edit3,
  Check,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  Layers,
  Clock,
  Percent,
  Sliders,
  Award,
  ChevronDown,
  ChevronRight,
  Upload,
  Sparkles,
  FileQuestion,
  Square,
  CheckSquare
} from 'lucide-react';`
);

fs.writeFileSync('src/pages/InstructorPortal.tsx', file);
