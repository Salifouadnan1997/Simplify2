const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/DocumentEditor.tsx', 'utf8');

content = content.replace(
  /setExportProgress\("Génération Excel\.\.\."\);/g,
  `setExportProgress("Génération Excel...");\n        await new Promise(r => setTimeout(r, 100));`
);

content = content.replace(
  /setExportProgress\("Génération DOCX\.\.\."\);/g,
  `setExportProgress("Génération DOCX...");\n        await new Promise(r => setTimeout(r, 100));`
);

content = content.replace(
  /setExportProgress\("Extraction texte\.\.\."\);/g,
  `setExportProgress("Extraction texte...");\n        await new Promise(r => setTimeout(r, 100));`
);

fs.writeFileSync('/app/applet/src/components/DocumentEditor.tsx', content);
console.log('Patched progress updates');
