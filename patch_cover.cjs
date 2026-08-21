const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/DocumentEditor.tsx', 'utf8');
content = content.replace(
  `return \`<div class="cover-page-wrapper" data-cover-page="true" style="width: 800px; height: 1122px; min-height: 1122px; position: absolute; top: 0; left: 0; right: 0; bottom: 0; overflow: hidden; margin: 0; padding: 0; box-sizing: border-box; z-index: 1;">\${coverMarkup}</div>\`;`,
  `return \`<div class="cover-page-wrapper" data-cover-page="true" style="width: 100%; height: 100%; min-height: 100%; position: absolute; top: 0; left: 0; right: 0; bottom: 0; overflow: hidden; margin: 0; padding: 0; box-sizing: border-box; z-index: 1;">\${coverMarkup}</div>\`;`
);
fs.writeFileSync('/app/applet/src/components/DocumentEditor.tsx', content);
