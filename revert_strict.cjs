const fs = require('fs');
let file = fs.readFileSync('src/pages/AssessmentPortal.tsx', 'utf8');

// Revert keyboard lock in enterFullscreen
file = file.replace(
  /if \(typeof navigator !== 'undefined' && 'keyboard' in navigator && \(navigator as any\)\.keyboard && \(navigator as any\)\.keyboard\.lock\) \{\s*try \{\s*await \(navigator as any\)\.keyboard\.lock\(\);\s*\} catch \(e\) \{\s*console\.warn\('Keyboard lock failed', e\);\s*\}\s*\}/,
  ''
);

// Revert keyboard unlock in handleFullscreenChange
file = file.replace(
  /if \(\!isNowFullscreen && typeof navigator !== 'undefined' && 'keyboard' in navigator && \(navigator as any\)\.keyboard && \(navigator as any\)\.keyboard\.unlock\) \{\s*\(navigator as any\)\.keyboard\.unlock\(\);\s*\}/,
  ''
);

// Revert strict auto-submission in handleVisibilityChange
file = file.replace(
  /if \(test\?\.lockdownStrictness === 'strict'\) \{\s*triggerAutoSubmission\(99\); \/\/ Instant lock\/submission\s*\} else \{\s*handleStrikeViolation\('Tab or window switch detected\. Assessment focus lost\.'\);\s*\}/g,
  `handleStrikeViolation('Tab or window switch detected. Assessment focus lost.');`
);

// Revert strict auto-submission in handleWindowBlur
file = file.replace(
  /if \(test\?\.lockdownStrictness === 'strict'\) \{\s*triggerAutoSubmission\(99\); \/\/ Instant lock\/submission\s*\} else \{\s*handleStrikeViolation\('Window blur detected\. Ensure the examination remains frontmost\.'\);\s*\}/g,
  `handleStrikeViolation('Window blur detected. Ensure the examination remains frontmost.');`
);

fs.writeFileSync('src/pages/AssessmentPortal.tsx', file);
