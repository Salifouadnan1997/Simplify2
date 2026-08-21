const fs = require('fs');
let content = fs.readFileSync('/app/applet/server.ts', 'utf8');

content = content.replace(
  "const PORT = process.env.PORT || 3000;",
  "const PORT = 3000;"
);

content = content.replace(
  "app.listen(PORT, () => {",
  "app.listen(PORT, '0.0.0.0', () => {"
);

fs.writeFileSync('/app/applet/server.ts', content);
console.log('Fixed server.ts port binding');
