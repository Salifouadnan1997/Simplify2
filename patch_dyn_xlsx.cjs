const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/DocumentEditor.tsx', 'utf8');

// Remove top level import
content = content.replace("import * as XLSX from 'xlsx';\n", "");

// Replace usage with dynamic import
content = content.replace(
  "const worksheet = XLSX.utils.aoa_to_sheet(allRows);",
  "const XLSX = await import('xlsx');\n        const worksheet = XLSX.utils.aoa_to_sheet(allRows);"
);

fs.writeFileSync('/app/applet/src/components/DocumentEditor.tsx', content);
console.log('Dynamic import for xlsx');
