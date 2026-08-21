const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/ExportMenu.tsx', 'utf8');

content = content.replace(
  /\{isExporting && \(\s*<div className="fixed inset-0/,
  `{isExporting && createPortal(
        <div className="fixed inset-0`
);

content = content.replace(
  /<\/div>\s*\)\}\s*<\/div>\s*<\/>\s*\);/g,
  "</div>\n      )}</>\n  );" // But wait, we need to match the end of the portal properly.
);

// Better to just string replace the specific end
content = content.replace(
  /\{\/\* Global Exporting Overlay \*\/\}\s*\{isExporting && \([\s\S]*?<\/div>\s*\)\}\s*<\/>\s*\);/,
  `{/* Global Exporting Overlay */}
      {isExporting && createPortal(
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[99999] flex flex-col items-center justify-center animate-in fade-in duration-200">
          <div className="bg-white p-8 rounded-2xl shadow-2xl flex flex-col items-center max-w-sm w-full mx-4 relative overflow-hidden">
            {/* Background decoration */}
            <div className="absolute -top-24 -right-24 w-48 h-48 bg-blue-50 rounded-full blur-3xl opacity-50"></div>
            <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-indigo-50 rounded-full blur-3xl opacity-50"></div>
            
            <div className="relative z-10 flex flex-col items-center">
              <div className="relative">
                <div className="w-16 h-16 border-4 border-slate-100 rounded-full"></div>
                <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin absolute top-0 left-0"></div>
                <div className="absolute inset-0 flex items-center justify-center text-blue-600">
                  <Download size={24} className="animate-pulse" />
                </div>
              </div>
              
              <h3 className="mt-6 text-xl font-bold text-slate-800 text-center">Préparation du fichier</h3>
              <p className="mt-2 text-sm font-medium text-slate-500 text-center">
                {documentName}
              </p>
              
              <div className="mt-6 w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                <div className="bg-blue-600 h-full rounded-full animate-[pulse_1s_ease-in-out_infinite]" style={{ width: '100%' }}></div>
              </div>
              
              <p className="mt-4 text-xs font-bold text-blue-600 bg-blue-50 px-4 py-2 rounded-full uppercase tracking-wider">
                {progressText || "Veuillez patienter..."}
              </p>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );`
);

fs.writeFileSync('/app/applet/src/components/ExportMenu.tsx', content);
console.log('Fixed Exporting overlay portal');
