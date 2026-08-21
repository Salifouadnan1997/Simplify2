const fs = require('fs');
const file = 'src/components/flipbook/FlipbookViewer.tsx';
let content = fs.readFileSync(file, 'utf8');

const target1 = `  const getPageText = (pageIndex: number): { text: string, activeEls: HTMLElement[] } => {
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
  };`;

const repl1 = `  const getPageText = (pageIndex: number): { text: string, activeEls: any[] } => {
    let text = '';
    const activeEls: any[] = [];
    const extract = (idx: number) => {
        const pageContentEl = document.getElementById(\`flipbook-page-content-\${idx}\`);
        if (pageContentEl) {
            const contentText = pageContentEl.textContent || '';
            const startOff = text.length;
            text += contentText;
            activeEls.push({ el: pageContentEl, startOffset: startOff, length: contentText.length });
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
        text += ' '; // Espace pour séparer les pages
        const rawIdx2 = isCover ? pageIndex : pageIndex + 1;
        extract(rawIdx2);
    }
    
    return { text: text.trim() ? text : '', activeEls };
  };

  const highlightWord = (activeEls: any[], charIndex: number, charLength: number) => {
    if (!(window as any).CSS || !(CSS as any).highlights) return;
    
    let targetElInfo = activeEls.find(info => charIndex >= info.startOffset && charIndex < info.startOffset + info.length);
    if (!targetElInfo) {
        // On the space between pages, or out of bounds, fallback to first
        targetElInfo = activeEls[0];
        if (!targetElInfo) return;
    }
    
    let localCharIndex = charIndex - targetElInfo.startOffset;
    if (localCharIndex < 0) localCharIndex = 0;

    let current = 0;
    let startNode: Node | null = null;
    let startOffset = 0;
    
    const traverse = (node: Node) => {
        if (startNode) return;
        if (node.nodeType === 3) { // text node
            let len = node.textContent?.length || 0;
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
    };
    
    traverse(targetElInfo.el);
    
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
  };`;

if (content.includes(target1)) {
    content = content.replace(target1, repl1);
    fs.writeFileSync(file, content);
    console.log("Viewer TTS patched.");
} else {
    console.log("Could not find Viewer TTS target.");
}
