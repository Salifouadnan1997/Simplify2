const fs = require('fs');
const file = 'src/components/flipbook/FlipbookActionModal.tsx';
let content = fs.readFileSync(file, 'utf8');

const target = `<style>`;
const repl = `<style>
        ::highlight(tts-word) {
            background-color: rgba(253, 224, 71, 0.4);
            border-bottom: 2px solid #eab308;
            color: inherit;
        }`;

content = content.replace(target, repl);
fs.writeFileSync(file, content);
console.log("CSS injected.");
