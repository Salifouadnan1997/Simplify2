const fs = require('fs');
const file = 'src/components/flipbook/FlipbookViewer.tsx';
let content = fs.readFileSync(file, 'utf8');

const target1 = `  const [modalState, setModalState] = useState<{ isOpen: boolean; mode: 'share' | 'open-flipbook' }>({
    isOpen: false,
    mode: 'share'
  });`;
const repl1 = `  const [modalState, setModalState] = useState<{ isOpen: boolean; mode: 'share' | 'open-flipbook' }>({
    isOpen: false,
    mode: 'share'
  });

  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const audioAdvanceTimeout = useRef<NodeJS.Timeout | null>(null);
  const currentUtterance = useRef<SpeechSynthesisUtterance | null>(null);

  const clearHighlight = () => {
    if ((window as any).CSS && (CSS as any).highlights) {
      (CSS as any).highlights.delete('tts-word');
    }
  };

  const cancelSpeaking = () => {
    clearHighlight();
    if (currentUtterance.current) {
      currentUtterance.current.onend = null;
      currentUtterance.current.onerror = null;
      currentUtterance.current = null;
    }
    if (window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch(e) {}
    }
  };

  const stopAudio = () => {
    setIsAudioPlaying(false);
    if (audioAdvanceTimeout.current) {
      clearTimeout(audioAdvanceTimeout.current);
      audioAdvanceTimeout.current = null;
    }
    cancelSpeaking();
  };

  const getPageText = (pageIndex: number): { text: string, activeEls: HTMLElement[] } => {
    let text = '';
    const activeEls: HTMLElement[] = [];
    const extract = (idx: number) => {
        const pageContentEl = document.getElementById(\`flipbook-page-content-\${idx}\`);
        if (pageContentEl) {
            text += pageContentEl.textContent;
            activeEls.push(pageContentEl);
        }
    };
    
    // Convert Flipbook relative page index to raw document index
    const isCover = doc.coverImage ? true : false;
    const rawIdx1 = isCover ? pageIndex - 1 : pageIndex;
    
    if (rawIdx1 >= 0) {
        extract(rawIdx1);
    }
    
    const isDouble = window.innerWidth > 640;
    if (isDouble && pageIndex > 0) {
        text += ' ';
        const rawIdx2 = isCover ? pageIndex : pageIndex + 1;
        extract(rawIdx2);
    }
    
    return { text: text.trim() ? text : '', activeEls };
  };

  const highlightWord = (activeEls: HTMLElement[], charIndex: number, charLength: number) => {
    if (!(window as any).CSS || !(CSS as any).highlights) return;
    let current = 0;
    let startNode: Node | null = null;
    let startOffset = 0;
    
    const traverse = (node: Node) => {
        if (startNode) return;
        if (node.nodeType === 3) { // text node
            let len = node.textContent?.length || 0;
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
    };
    
    for (let i = 0; i < activeEls.length; i++) {
        traverse(activeEls[i]);
    }
    
    if (startNode && startNode.textContent) {
        try {
            const range = new Range();
            let endNode = startNode;
            let endOffset = startOffset + charLength;
            if (endOffset > endNode.textContent.length) endOffset = endNode.textContent.length;
            range.setStart(startNode, startOffset);
            range.setEnd(endNode, endOffset);
            const highlight = new (window as any).Highlight(range);
            (CSS as any).highlights.set('tts-word', highlight);
        } catch(e) {}
    }
  };

  const speakCurrentPage = () => {
    if (!bookRef.current) return;
    const pageFlip = bookRef.current.pageFlip();
    if (!pageFlip) return;

    const currentIndex = pageFlip.getCurrentPageIndex();
    let { text, activeEls } = getPageText(currentIndex);
    
    if (!text || !text.trim()) {
        text = "Page " + (currentIndex + 1);
    }
    
    try {
        const utterance = new SpeechSynthesisUtterance(text);
        currentUtterance.current = utterance;
        utterance.lang = 'fr-FR';
        utterance.rate = 0.95;
        
        let availableVoices = window.speechSynthesis.getVoices() || [];
        const frVoice = availableVoices.find(v => (v.lang && (v.lang.startsWith('fr') || v.lang.includes('FR'))));
        if (frVoice) {
            utterance.voice = frVoice;
        }
        
        utterance.onboundary = (event) => {
            if (event.name === 'word') {
                highlightWord(activeEls, event.charIndex, event.charLength);
            }
        };
        
        utterance.onend = () => {
            if (currentUtterance.current !== utterance) return;
            currentUtterance.current = null;
            
            const currentIdx = pageFlip.getCurrentPageIndex();
            const totalPages = pageFlip.getPageCount();
            const isDouble = window.innerWidth > 640;
            const step = (isDouble && currentIdx > 0) ? 2 : 1;
            const nextIdx = currentIdx + step;
            
            if (nextIdx < totalPages) {
                pageFlip.flip(nextIdx);
                if (audioAdvanceTimeout.current) clearTimeout(audioAdvanceTimeout.current);
                audioAdvanceTimeout.current = setTimeout(() => {
                    if (isAudioPlaying) {
                        speakCurrentPage();
                    }
                }, 1000);
            } else {
                stopAudio();
            }
        };
        
        utterance.onerror = (err) => {
            if (currentUtterance.current !== utterance) return;
            if (err && (err.error === 'interrupted' || err.error === 'canceled')) return;
            stopAudio();
        };
        
        window.speechSynthesis.speak(utterance);
    } catch (e) {
        stopAudio();
    }
  };

  const handleToggleAudio = () => {
    if (isAudioPlaying) {
        stopAudio();
    } else {
        setIsAudioPlaying(true);
        if (window.speechSynthesis && window.speechSynthesis.paused) {
            try { window.speechSynthesis.resume(); } catch(e) {}
        }
        setTimeout(() => {
            speakCurrentPage();
        }, 100);
    }
  };

  useEffect(() => {
    return () => {
        cancelSpeaking();
    };
  }, []);`;

content = content.replace(target1, repl1);

const target2 = `        onDownload={handleDownload}
        onDownloadHtml={handleOpenFlipbookModal}
        onPrint={handlePrint}
      />`;
const repl2 = `        onDownload={handleDownload}
        onDownloadHtml={handleOpenFlipbookModal}
        onPrint={handlePrint}
        onToggleAudio={handleToggleAudio}
        isAudioPlaying={isAudioPlaying}
      />`;

content = content.replace(target2, repl2);

fs.writeFileSync(file, content);
console.log("Viewer patched.");
