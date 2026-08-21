const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/DocumentEditor.tsx', 'utf8');

content = content.replace(
  `         const indexHtml = \`<!DOCTYPE html>
<html>`,
  `         const indexHtml = \`<!DOCTYPE html>
<html lang="fr">`
);

content = content.replace(
  `         zip.file("index.html", indexHtml);
         const blob = await zip.generateAsync({ type: "blob" });
         saveAs(blob, \`\${docTitle}-Flipbook.zip\`);`,
  `         const blob = new Blob([indexHtml], { type: "text/html;charset=utf-8" });
         saveAs(blob, \`\${docTitle}-Flipbook.html\`);`
);

fs.writeFileSync('/app/applet/src/components/DocumentEditor.tsx', content);
