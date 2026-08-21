const fs = require('fs');
const file = 'src/App.tsx';
let content = fs.readFileSync(file, 'utf8');

const targetStr = `const isShared = urlParams.get("flipbook") === "true" || urlParams.get("view") === "flipbook" || window.location.pathname.includes("/flipbook");`;
const replacementStr = `const isShared = urlParams.get("flipbook") === "true" || urlParams.has("flipbookId") || urlParams.get("view") === "flipbook" || window.location.pathname.includes("/flipbook");`;

if (content.includes(targetStr)) {
    content = content.replace(targetStr, replacementStr);
    fs.writeFileSync(file, content);
    console.log("App.tsx onClose patched.");
} else {
    console.log("Could not find onClose target.");
}
