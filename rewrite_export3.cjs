const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/ExportMenu.tsx', 'utf8');

// Add class to portal wrapper
content = content.replace(
  'className="fixed z-[99999]"',
  'className="fixed z-[99999] export-menu-dropdown"'
);

// Modify outside click handler
content = content.replace(
  /if \(menuRef\.current && !menuRef\.current\.contains\(event\.target as Node\)\) \{/,
  `const target = event.target as Element;
      if (menuRef.current && !menuRef.current.contains(target) && !target.closest('.export-menu-dropdown')) {`
);

fs.writeFileSync('/app/applet/src/components/ExportMenu.tsx', content);
console.log("Updated outside click handler");
