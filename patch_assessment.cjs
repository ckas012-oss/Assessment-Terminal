const fs = require('fs');

let file = fs.readFileSync('src/pages/AssessmentPortal.tsx', 'utf8');

// 1. Add keyboard.lock to enterFullscreen
file = file.replace(
  /const enterFullscreen = async \(\) => \{\n\s*try \{\n\s*if \(document\.documentElement\.requestFullscreen\) \{\n\s*await document\.documentElement\.requestFullscreen\(\);\n\s*\} else if \(\(document\.documentElement as any\)\.webkitRequestFullscreen\) \{\n\s*await \(\(document\.documentElement as any\)\.webkitRequestFullscreen\)\(\);\n\s*\}/,
  `const enterFullscreen = async () => {
    try {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else if ((document.documentElement as any).webkitRequestFullscreen) {
        await (document.documentElement as any).webkitRequestFullscreen();
      }
      
      if (typeof navigator !== 'undefined' && 'keyboard' in navigator && (navigator as any).keyboard && (navigator as any).keyboard.lock) {
        try {
          await (navigator as any).keyboard.lock();
        } catch (e) {
          console.warn('Keyboard lock failed', e);
        }
      }`
);

// 2. We can also add it to resume fullscreen button
file = file.replace(
  /const handleFullscreenChange = \(\) => \{\n\s*const isNowFullscreen = \!\!\(document\.fullscreenElement \|\| \(document as any\)\.webkitFullscreenElement\);\n\s*setIsFullscreen\(isNowFullscreen\);/g,
  `const handleFullscreenChange = () => {
      const isNowFullscreen = !!(document.fullscreenElement || (document as any).webkitFullscreenElement);
      setIsFullscreen(isNowFullscreen);
      
      if (!isNowFullscreen && typeof navigator !== 'undefined' && 'keyboard' in navigator && (navigator as any).keyboard && (navigator as any).keyboard.unlock) {
        (navigator as any).keyboard.unlock();
      }`
);

fs.writeFileSync('src/pages/AssessmentPortal.tsx', file);
