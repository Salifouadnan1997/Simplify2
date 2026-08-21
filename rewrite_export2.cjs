const fs = require('fs');

let content = fs.readFileSync('/app/applet/src/components/ExportMenu.tsx', 'utf8');

const startIdx = content.indexOf("{isOpen && !showOptions && (");
const endMatch = content.match(/<\/div>\s*\{\/\* Global Exporting Overlay \*\/\}/);

if (startIdx !== -1 && endMatch) {
  const endIdx = endMatch.index;
  const portalBlocks = content.substring(startIdx, endIdx);
  
  const portalWrapper = `
      {isOpen && rect && createPortal(
        <div 
          className="fixed z-[99999]"
          style={{ 
            top: rect.bottom + 8,
            right: window.innerWidth - rect.right,
          }}
        >
          <div className="relative">
            ${portalBlocks.replace(/absolute right-0 mt-2/g, "absolute right-0 top-0 mt-0")}
          </div>
        </div>,
        document.body
      )}
  `;
  
  content = content.substring(0, startIdx) + portalWrapper + content.substring(endIdx);
  fs.writeFileSync('/app/applet/src/components/ExportMenu.tsx', content);
  console.log("Successfully rewrote ExportMenu.tsx");
} else {
  console.log("Still failing", startIdx, endMatch);
}
