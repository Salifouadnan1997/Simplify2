const fs = require('fs');
const content = fs.readFileSync('/app/applet/src/components/ExportMenu.tsx', 'utf8');

let newContent = content.replace("import React, { useState, useRef, useEffect } from 'react';", "import React, { useState, useRef, useEffect } from 'react';\nimport { createPortal } from 'react-dom';");

// Add state for rect
newContent = newContent.replace("const [isOpen, setIsOpen] = useState(false);", "const [isOpen, setIsOpen] = useState(false);\n  const [rect, setRect] = useState<DOMRect | null>(null);\n  const buttonRef = useRef<HTMLButtonElement>(null);");

// Update handle click
newContent = newContent.replace("onClick={() => setIsOpen(!isOpen)}", "onClick={(e) => {\n          if (!isOpen && buttonRef.current) {\n            setRect(buttonRef.current.getBoundingClientRect());\n          }\n          setIsOpen(!isOpen);\n        }}");

// Also update button ref
newContent = newContent.replace("className={`flex items-center space-x-1", "ref={buttonRef}\n        className={`flex items-center space-x-1");

// Create the portal wrapper
const portalWrapper = `
  const renderDropdown = () => {
    if (!isOpen || !rect) return null;
    return createPortal(
      <div 
        className="fixed z-[9999]"
        style={{ 
          top: rect.bottom + 8, 
          right: window.innerWidth - rect.right
        }}
      >
        {/* original dropdown content */}
      </div>,
      document.body
    );
  };
`;

// It's probably easier to just rewrite the whole ExportMenu component to use createPortal properly.
