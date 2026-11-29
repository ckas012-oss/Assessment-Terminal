const fs = require('fs');

let file = fs.readFileSync('src/pages/AssessmentPortal.tsx', 'utf8');

file = file.replace(
  /const handleVisibilityChange = \(\) => \{\n\s*if \(document\.hidden\) \{\n\s*logViolation\('tab_switch', 'Cadet switched away from assessment tab or minimized window\.'\);\n\s*handleStrikeViolation\('Tab or window switch detected\. Assessment focus lost\.'\);\n\s*\}\n\s*\};\n\n\s*const handleWindowBlur = \(\) => \{\n\s*\/\/ Blur can fire on iframe clicks or alt-tabs\n\s*logViolation\('tab_switch', 'Assessment window lost operating system focus\.'\);\n\s*handleStrikeViolation\('Window blur detected\. Ensure the examination remains frontmost\.'\);\n\s*\};/,
  `const handleVisibilityChange = () => {
      if (document.hidden) {
        logViolation('tab_switch', 'Cadet switched away from assessment tab or minimized window.');
        if (test?.lockdownStrictness === 'strict') {
          triggerAutoSubmission(99); // Instant lock/submission
        } else {
          handleStrikeViolation('Tab or window switch detected. Assessment focus lost.');
        }
      }
    };

    const handleWindowBlur = () => {
      // Blur can fire on iframe clicks or alt-tabs
      logViolation('tab_switch', 'Assessment window lost operating system focus.');
      if (test?.lockdownStrictness === 'strict') {
        triggerAutoSubmission(99); // Instant lock/submission
      } else {
        handleStrikeViolation('Window blur detected. Ensure the examination remains frontmost.');
      }
    };`
);

fs.writeFileSync('src/pages/AssessmentPortal.tsx', file);
