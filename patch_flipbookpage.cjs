const fs = require('fs');
const file = 'src/components/flipbook/FlipbookPage.tsx';
let content = fs.readFileSync(file, 'utf8');

const target = `className="document-page-content break-words text-slate-800"`;
const repl = `id={\`flipbook-page-content-\${rawIdx}\`}
                  className="document-page-content break-words text-slate-800"`;

if (content.includes(target)) {
    content = content.replace(target, repl);
    fs.writeFileSync(file, content);
    console.log("FlipbookPage patched.");
} else {
    console.log("Could not patch FlipbookPage");
}
