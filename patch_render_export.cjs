const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/DocumentEditor.tsx', 'utf8');

// Replace the conditional rendering
content = content.replace(
  /\{isExporting \? \(\s*<div className="flex items-center space-x-1">\s*<button[\s\S]*?<\/div>\s*\) : \(\s*<div className="flex items-center gap-1.5">\s*<ExportMenu[\s\S]*?<\/div>\s*\)\}/,
  `<div className="flex items-center gap-1.5">
              {isExporting && (
                <button
                  onClick={() => { abortExportRef.current = true; setIsExporting(false); setExportProgress(null); }}
                  className="flex items-center space-x-1 px-2 py-1.5 bg-red-100 hover:bg-red-200 text-red-600 rounded-md transition-colors text-xs font-bold shadow-sm cursor-pointer"
                  title={t("Annuler le téléchargement", "Annuler le téléchargement")}
                >
                  <X size={14} />
                </button>
              )}
              <ExportMenu 
                onExport={handleExport}
                isExporting={isExporting}
                progressText={exportProgress}
                documentName={doc.title || "Document"}
              />
            </div>`
);

fs.writeFileSync('/app/applet/src/components/DocumentEditor.tsx', content);
console.log('Fixed ExportMenu conditional rendering');
