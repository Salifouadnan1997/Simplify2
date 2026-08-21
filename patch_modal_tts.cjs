const fs = require('fs');
const file = 'src/components/flipbook/FlipbookActionModal.tsx';
let content = fs.readFileSync(file, 'utf8');

const target1 = `                function getPageText(pageIndex) {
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
                }`;

const repl1 = `                function getPageText(pageIndex) {
                    activePageElsForTTS = [];
                    const pages = document.querySelectorAll('.page');
                    if (pageIndex < 0 || pageIndex >= pages.length) return '';
                    
                    let text = '';
                    function extract(idx) {
                        if (idx < 0 || idx >= pages.length) return;
                        const pageEl = pages[idx];
                        const content = pageEl.querySelector('.document-page-content') || pageEl.querySelector('.text-wrapper') || pageEl.querySelector('.page-content') || pageEl;
                        const contentText = content.textContent || '';
                        const startOff = text.length;
                        text += contentText;
                        activePageElsForTTS.push({ el: content, startOffset: startOff, length: contentText.length });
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
                    
                    let targetElInfo = activePageElsForTTS.find(info => charIndex >= info.startOffset && charIndex < info.startOffset + info.length);
                    if (!targetElInfo) {
                        targetElInfo = activePageElsForTTS[0];
                        if (!targetElInfo) return;
                    }
                    
                    let localCharIndex = charIndex - targetElInfo.startOffset;
                    if (localCharIndex < 0) localCharIndex = 0;
                    
                    let current = 0;
                    let startNode = null;
                    let startOffset = 0;
                    
                    function traverse(node) {
                        if (startNode) return;
                        if (node.nodeType === 3) {
                            let len = node.textContent.length;
                            if (current + len > localCharIndex) {
                                startNode = node;
                                startOffset = localCharIndex - current;
                            } else {
                                current += len;
                            }
                        } else if (node.nodeType === 1) {
                            for (let i = 0; i < node.childNodes.length; i++) {
                                traverse(node.childNodes[i]);
                            }
                        }
                    }
                    
                    traverse(targetElInfo.el);
                    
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
                }`;

if (content.includes(target1)) {
    content = content.replace(target1, repl1);
    fs.writeFileSync(file, content);
    console.log("Modal HTML TTS patched.");
} else {
    console.log("Could not find Modal HTML TTS target.");
}
