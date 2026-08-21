const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/ExportMenu.tsx', 'utf8');

content = content.replace(
  /<\/div>\s*\)\}\s*<\/>\s*\);\s*\}/,
  `        </div>,
        document.body
      )}
    </>
  );
}`
);

content = content.replace("z-[9999]", "z-[99999]"); // Make sure it's high enough

fs.writeFileSync('/app/applet/src/components/ExportMenu.tsx', content);
console.log('Fixed Exporting overlay portal document.body');
