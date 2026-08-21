const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/ExportMenu.tsx', 'utf8');

// Add to ExportFormat type
content = content.replace(
  /\| 'txt';/,
  "| 'txt'\n  | 'excel';"
);

// Import Sheet as ExcelIcon 
if (!content.includes('Sheet as ExcelIcon')) {
  content = content.replace(
    "Loader2 } from 'lucide-react';",
    "Loader2, Sheet as ExcelIcon } from 'lucide-react';"
  );
}

// Add button
const excelButton = `
              <button onClick={() => handleSelect('excel')} className="w-full flex items-center px-2 py-1 hover:bg-emerald-50 rounded-lg text-left group transition-all border border-transparent hover:border-emerald-100">
                <div className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                  <ExcelIcon size={14} />
                </div>
                <div className="ml-2.5 flex-1">
                  <div className="text-[11px] font-bold text-slate-800 group-hover:text-emerald-700">Excel (.xlsx)</div>
                </div>
              </button>`;

content = content.replace(
  /<button onClick=\{\(\) => handleSelect\('txt'\)\}/,
  `${excelButton}\n              <button onClick={() => handleSelect('txt')}`
);

fs.writeFileSync('/app/applet/src/components/ExportMenu.tsx', content);
console.log('Added Excel button to ExportMenu');
