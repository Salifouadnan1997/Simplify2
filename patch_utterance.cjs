const fs = require('fs');
const file = 'src/components/flipbook/FlipbookActionModal.tsx';
let content = fs.readFileSync(file, 'utf8');

const targetStr2 = `                        const utterance = new SpeechSynthesisUtterance(textToSpeak);
                        currentUtterance = utterance;
                        utterance.lang = 'fr-FR';
                        utterance.rate = 0.95;
                        utterance.pitch = 1.0;`;

const replacementStr2 = `                        const utterance = new SpeechSynthesisUtterance(textToSpeak);
                        currentUtterance = utterance;
                        utterance.lang = 'fr-FR';
                        utterance.rate = 0.95;
                        utterance.pitch = 1.0;
                        
                        utterance.onboundary = function(event) {
                            if (event.name === 'word') {
                                highlightWord(event.charIndex, event.charLength);
                            }
                        };`;

const targetStr3 = `                function cancelSpeaking() {
                    if (currentUtterance) {
                        currentUtterance.onend = null;
                        currentUtterance.onerror = null;
                        currentUtterance = null;
                    }
                    if (window.speechSynthesis) {
                        try { window.speechSynthesis.cancel(); } catch(e) {}
                    }
                }`;

const replacementStr3 = `                function cancelSpeaking() {
                    clearHighlight();
                    if (currentUtterance) {
                        currentUtterance.onend = null;
                        currentUtterance.onerror = null;
                        currentUtterance = null;
                    }
                    if (window.speechSynthesis) {
                        try { window.speechSynthesis.cancel(); } catch(e) {}
                    }
                }`;

content = content.replace(targetStr2, replacementStr2).replace(targetStr3, replacementStr3);
fs.writeFileSync(file, content);
console.log("Replaced utterance bindings.");
