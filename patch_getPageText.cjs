const fs = require('fs');
const file = 'src/components/flipbook/FlipbookActionModal.tsx';
let content = fs.readFileSync(file, 'utf8');

const targetStr = `                function getPageText(pageIndex) {
                    const pages = document.querySelectorAll('.page');
                    if (pageIndex < 0 || pageIndex >= pages.length) return '';
                    
                    function extractText(idx) {
                        if (idx < 0 || idx >= pages.length) return '';
                        const pageEl = pages[idx];
                        const content = pageEl.querySelector('.document-page-content') || pageEl.querySelector('.text-wrapper') || pageEl.querySelector('.page-content') || pageEl;
                        let text = content.innerText || content.textContent || '';
                        text = text.replace(/-\\s*\\d+\\s*-/g, '').replace(/Fin du document/gi, '').trim();
                        return text;
                    }

                    let text = extractText(pageIndex);
                    const isDouble = window.innerWidth > 640;
                    if (isDouble && pageIndex > 0 && pageIndex + 1 < pages.length) {
                        const rightText = extractText(pageIndex + 1);
                        if (rightText) text += ' . ' + rightText;
                    }
                    return text;
                }`;

const replacementStr = `                let activePageElsForTTS = [];
                function getPageText(pageIndex) {
                    activePageElsForTTS = [];
                    const pages = document.querySelectorAll('.page');
                    if (pageIndex < 0 || pageIndex >= pages.length) return '';
                    
                    let text = '';
                    function extract(idx) {
                        if (idx < 0 || idx >= pages.length) return;
                        const pageEl = pages[idx];
                        const content = pageEl.querySelector('.document-page-content') || pageEl.querySelector('.text-wrapper') || pageEl.querySelector('.page-content') || pageEl;
                        text += content.textContent;
                        activePageElsForTTS.push(content);
                    }

                    extract(pageIndex);
                    const isDouble = window.innerWidth > 640;
                    if (isDouble && pageIndex > 0 && pageIndex + 1 < pages.length) {
                        text += ' '; // Small separation
                        extract(pageIndex + 1);
                    }
                    return text.trim() ? text : '';
                }

                function highlightWord(charIndex, charLength) {
                    if (!window.CSS || !CSS.highlights) return;
                    let current = 0;
                    let startNode = null;
                    let startOffset = 0;
                    
                    function traverse(node) {
                        if (startNode) return;
                        if (node.nodeType === 3) {
                            let len = node.textContent.length;
                            if (current + len > charIndex) {
                                startNode = node;
                                startOffset = charIndex - current;
                            } else {
                                current += len;
                            }
                        } else if (node.nodeType === 1) {
                            for (let i = 0; i < node.childNodes.length; i++) {
                                traverse(node.childNodes[i]);
                            }
                        }
                    }
                    
                    for (let i = 0; i < activePageElsForTTS.length; i++) {
                        traverse(activePageElsForTTS[i]);
                    }
                    
                    if (startNode) {
                        try {
                            const range = new Range();
                            let endNode = startNode;
                            let endOffset = startOffset + charLength;
                            if (endOffset > endNode.textContent.length) endOffset = endNode.textContent.length;
                            range.setStart(startNode, startOffset);
                            range.setEnd(endNode, endOffset);
                            const highlight = new Highlight(range);
                            CSS.highlights.set('tts-word', highlight);
                        } catch(e) {}
                    }
                }
                
                function clearHighlight() {
                    if (window.CSS && CSS.highlights) {
                        CSS.highlights.delete('tts-word');
                    }
                }`;

if(content.includes(targetStr)) {
    content = content.replace(targetStr, replacementStr);
    fs.writeFileSync(file, content);
    console.log("Successfully replaced getPageText");
} else {
    console.log("Could not find getPageText to replace");
}
