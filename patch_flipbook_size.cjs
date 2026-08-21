const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/DocumentEditor.tsx', 'utf8');

content = content.replace(
  `size: "fit"`,
  `size: "stretch"`
);

fs.writeFileSync('/app/applet/src/components/DocumentEditor.tsx', content);
