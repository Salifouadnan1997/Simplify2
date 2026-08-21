const fs = require('fs');

let content = fs.readFileSync('/app/applet/src/components/ExportMenu.tsx', 'utf8');

if (!content.includes("createPortal")) {
  content = content.replace(
    "import React, { useState, useRef, useEffect } from 'react';",
    "import React, { useState, useRef, useEffect } from 'react';\nimport { createPortal } from 'react-dom';"
  );
}

content = content.replace(
  "const [isOpen, setIsOpen] = useState(false);",
  "const [isOpen, setIsOpen] = useState(false);\n  const [rect, setRect] = useState<DOMRect | null>(null);\n  const buttonRef = useRef<HTMLButtonElement>(null);"
);

content = content.replace(
  /onClick=\{\(\) => setIsOpen\(!isOpen\)\}/,
  `ref={buttonRef} onClick={(e) => {
          if (!isOpen && buttonRef.current) {
            setRect(buttonRef.current.getBoundingClientRect());
          }
          setIsOpen(!isOpen);
        }}`
);

// We need to wrap the three dropdown conditions in a createPortal call
// Let's find the start of the first dropdown block
const startIdx = content.indexOf("{isOpen && !showOptions && (");
const endIdx = content.indexOf("</div>\n      {/* Global Exporting Overlay */}");

if (startIdx !== -1 && endIdx !== -1) {
  const portalBlocks = content.substring(startIdx, endIdx);
  
  const portalWrapper = `
      {isOpen && rect && createPortal(
        <div 
          className="fixed z-[9999]"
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
} else {
  console.log("Could not find start/end indices", startIdx, endIdx);
}

fs.writeFileSync('/app/applet/src/components/ExportMenu.tsx', content);
console.log("Rewrote ExportMenu.tsx");
