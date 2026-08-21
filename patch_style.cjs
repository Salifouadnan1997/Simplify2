const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/flipbook/FlipbookPage.tsx', 'utf8');

content = content.replace(
  /style=\{\n            width: "800px",/g,
  "style={{\n            width: \"800px\","
);

fs.writeFileSync('/app/applet/src/components/flipbook/FlipbookPage.tsx', content);
console.log('Fixed syntax error');
