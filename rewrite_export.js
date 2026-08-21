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
// They are enclosed in:
// {isOpen && !showOptions && (
//   <div className="absolute right-0 mt-2 ...">
// ...
// {isOpen && showOptions && showOptions.startsWith('png') && (
// ...
// {isOpen && showOptions && showOptions.startsWith('jpg') && (
// ...

let modifiedContent = content;

// Replace the {isOpen && ... } blocks with a single portal
// Let's find the start of the first dropdown block
const startIdx = modifiedContent.indexOf("{isOpen && !showOptions && (");
const endIdx = modifiedContent.indexOf("</div>\n      {/* Global Exporting Overlay */}");

if (startIdx !== -1 && endIdx !== -1) {
  const portalBlocks = modifiedContent.substring(startIdx, endIdx);
  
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
  
  modifiedContent = modifiedContent.substring(0, startIdx) + portalWrapper + modifiedContent.substring(endIdx);
}

fs.writeFileSync('/app/applet/src/components/ExportMenu.tsx', modifiedContent);
console.log("Rewrote ExportMenu.tsx");
