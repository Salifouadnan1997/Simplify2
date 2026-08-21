const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/DocumentEditor.tsx', 'utf8');

if (!content.includes("import * as XLSX from 'xlsx';")) {
  content = content.replace(
    "import { saveAs } from 'file-saver';",
    "import { saveAs } from 'file-saver';\nimport * as XLSX from 'xlsx';"
  );
}

const excelExportBlock = `
      // 3. Excel Export
      if (format === 'excel') {
        setExportProgress("Génération Excel...");
        
        let allRows: string[][] = [];
        allRows.push([docTitle]);
        allRows.push([]);
        
        pagesList.forEach((html, idx) => {
          const temp = document.createElement('div');
          temp.innerHTML = html;
          
          allRows.push([\`--- Page \${idx + 1} ---\`]);
          
          // Try to extract tables specifically if they exist
          const tables = temp.querySelectorAll('table');
          if (tables.length > 0) {
            tables.forEach(table => {
              const rows = Array.from(table.querySelectorAll('tr'));
              rows.forEach(row => {
                const cells = Array.from(row.querySelectorAll('td, th')).map(cell => cell.textContent?.trim() || '');
                allRows.push(cells);
              });
              allRows.push([]); // Empty row after table
            });
          } else {
            // Otherwise just dump text lines
            const lines = (temp.textContent || temp.innerText || "").split('\\n').map(l => l.trim()).filter(l => l);
            lines.forEach(line => {
              allRows.push([line]);
            });
          }
          allRows.push([]); // Empty row after page
        });
        
        const worksheet = XLSX.utils.aoa_to_sheet(allRows);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Document");
        
        const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        saveAs(blob, \`\${docTitle}.xlsx\`);
        return;
      }
`;

content = content.replace(
  "      // 2. DOCX Export (using docx library)",
  excelExportBlock + "\n      // 2. DOCX Export (using docx library)"
);

fs.writeFileSync('/app/applet/src/components/DocumentEditor.tsx', content);
console.log('Added Excel export logic');
