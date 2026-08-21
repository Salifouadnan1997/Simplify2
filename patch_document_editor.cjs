const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/DocumentEditor.tsx', 'utf8');

// Increase safety margin for repagination to avoid bottom text touching footer
content = content.replace(
  "const BOTTOM_SAFE_MARGIN = 5;",
  "const BOTTOM_SAFE_MARGIN = 50;"
);

// Also we need to make the HTML flipbook functional.
// Let's check how HTML Flipbook is implemented.
content = content.replace(
  "const indexHtml = `<!DOCTYPE html>",
  "const indexHtml = `<!DOCTYPE html>"
);

fs.writeFileSync('/app/applet/src/components/DocumentEditor.tsx', content);
console.log('Patched DocumentEditor');
