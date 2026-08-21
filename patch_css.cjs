const fs = require('fs');
const file = 'src/components/flipbook/FlipbookActionModal.tsx';
let content = fs.readFileSync(file, 'utf8');

const targetStr = `        /* End Animations */`;
const replacementStr = `        /* End Animations */
        ::highlight(tts-word) {
            background-color: rgba(253, 224, 71, 0.4);
            color: inherit;
        }`;

if (content.includes(targetStr)) {
    content = content.replace(targetStr, replacementStr);
    fs.writeFileSync(file, content);
    console.log("CSS patched.");
} else {
    console.log("Could not find CSS target.");
}
