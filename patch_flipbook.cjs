const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/flipbook/FlipbookPage.tsx', 'utf8');

content = content.replace(
  `dangerouslySetInnerHTML={{ __html: content as string }}`,
  `dangerouslySetInnerHTML={{ __html: contentStr }}`
);
content = content.replace(
  `dangerouslySetInnerHTML={{ __html: content as string }}`,
  `dangerouslySetInnerHTML={{ __html: contentStr }}`
); // run twice if there are two occurrences

fs.writeFileSync('/app/applet/src/components/flipbook/FlipbookPage.tsx', content);
