const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/utils.ts', 'utf8');

content = content.replace(
  "tempDiv.style.display = \"block\";",
  "tempDiv.style.display = \"flow-root\"; // Prevent margin collapse"
);

fs.writeFileSync('/app/applet/src/utils.ts', content);
console.log('Fixed margin collapse in paginateHtml');
