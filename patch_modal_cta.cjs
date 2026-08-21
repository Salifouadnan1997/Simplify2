const fs = require('fs');
const file = 'src/components/flipbook/FlipbookActionModal.tsx';
let content = fs.readFileSync(file, 'utf8');

const targetStr = `    <!-- Pinned Floating Dock Under Flipbook -->`;
const replacementStr = `    <!-- CTA Button -->
    <a href="\${window.location.origin}/" class="cta-create-btn" style="position: absolute; top: 16px; right: 16px; z-index: 10000; background-color: #2563eb; color: #ffffff; font-weight: bold; padding: 8px 16px; border-radius: 12px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06); text-decoration: none; display: flex; align-items: center; gap: 8px; font-family: sans-serif; font-size: 14px; transition: transform 0.2s;">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08"/><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.35 2.53 2.02 4.02 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/></svg>
        Créer ton Flipbook
    </a>

    <!-- Pinned Floating Dock Under Flipbook -->`;

if (content.includes(targetStr)) {
    content = content.replace(targetStr, replacementStr);
    fs.writeFileSync(file, content);
    console.log("Modal patched.");
} else {
    console.log("Could not find target in modal.");
}
