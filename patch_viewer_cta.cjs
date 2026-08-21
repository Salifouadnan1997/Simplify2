const fs = require('fs');
const file = 'src/components/flipbook/FlipbookViewer.tsx';
let content = fs.readFileSync(file, 'utf8');

const targetStr = `{/* @ts-expect-error - react-pageflip types don't match its implementation perfectly */}`;
const replacementStr = `<div className="absolute top-4 right-4 sm:top-6 sm:right-6 z-[10000]">
        <button 
          onClick={() => window.location.href = "/"}
          className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-5 rounded-xl shadow-lg transition-transform hover:scale-105 flex items-center gap-2 text-sm border border-blue-500/50"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08"/><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.35 2.53 2.02 4.02 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/></svg>
          Créer ton Flipbook
        </button>
      </div>
      
        {/* @ts-expect-error - react-pageflip types don't match its implementation perfectly */}`;

if (content.includes(targetStr)) {
    content = content.replace(targetStr, replacementStr);
    fs.writeFileSync(file, content);
    console.log("Viewer patched.");
} else {
    console.log("Could not find target in viewer.");
}
