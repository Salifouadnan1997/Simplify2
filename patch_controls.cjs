const fs = require('fs');
const file = 'src/components/flipbook/FlipbookControls.tsx';
let content = fs.readFileSync(file, 'utf8');

const target1 = `import { List, Share2, Download, Printer } from 'lucide-react';`;
const repl1 = `import { List, Share2, Download, Printer, Volume2, Square } from 'lucide-react';`;

const target2 = `  onDownloadHtml: () => void;
}`;
const repl2 = `  onDownloadHtml: () => void;
  onToggleAudio?: () => void;
  isAudioPlaying?: boolean;
}`;

const target3 = `  onDownloadHtml
}) => {`;
const repl3 = `  onDownloadHtml,
  onToggleAudio,
  isAudioPlaying
}) => {`;

const target4 = `      <div className="flex items-center space-x-1 px-2">
        <button 
          onClick={onToggleTOC}`;
const repl4 = `      <div className="flex items-center space-x-1 px-2">
        {onToggleAudio && (
          <button 
            onClick={onToggleAudio} 
            className={\`p-2 rounded-xl transition-colors cursor-pointer active:scale-95 \${isAudioPlaying ? 'text-blue-400 bg-slate-800' : 'text-slate-300 hover:text-white hover:bg-slate-700'}\`}
            title={isAudioPlaying ? "Arrêter la lecture audio" : "Écouter en audio"}
          >
            {isAudioPlaying ? <Square size={18} fill="currentColor" /> : <Volume2 size={18} />}
          </button>
        )}
        <button 
          onClick={onToggleTOC}`;

content = content.replace(target1, repl1).replace(target2, repl2).replace(target3, repl3).replace(target4, repl4);
fs.writeFileSync(file, content);
console.log("Controls updated.");
