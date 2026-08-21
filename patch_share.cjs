const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/DocumentEditor.tsx', 'utf8');

content = content.replace(
  `         const blob = new Blob([indexHtml], { type: "text/html;charset=utf-8" });
         saveAs(blob, \`\${docTitle}-Flipbook.html\`);`,
  `         const blob = new Blob([indexHtml], { type: "text/html;charset=utf-8" });
         const file = new File([blob], \`\${docTitle}-Flipbook.html\`, { type: "text/html" });
         
         if (navigator.canShare && navigator.canShare({ files: [file] })) {
             try {
                 await navigator.share({
                     title: docTitle,
                     text: "Voici le document interactif (Flipbook).",
                     files: [file]
                 });
             } catch (err) {
                 if (err.name !== 'AbortError') {
                     saveAs(blob, \`\${docTitle}-Flipbook.html\`);
                 }
             }
         } else {
             saveAs(blob, \`\${docTitle}-Flipbook.html\`);
         }`
);

fs.writeFileSync('/app/applet/src/components/DocumentEditor.tsx', content);
