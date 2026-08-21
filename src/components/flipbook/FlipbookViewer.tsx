import React, { useRef, useState, useEffect, useMemo } from 'react';
import HTMLFlipBook from 'react-pageflip';
import { jsPDF } from 'jspdf';
import { FlipbookControls } from './FlipbookControls';
import { FlipbookPage } from './FlipbookPage';
import { FlipbookActionModal } from './FlipbookActionModal';
import { SmartDocument } from '../../types';
import { getDocumentInlineStyles, getPagePadding } from '../../utils';
import { safeHtml2Canvas } from '../../utils/pdfSanitizer';
import { getCoverPageHtml } from '../CoverRenderer';
import { renderElementsForPDF } from '../DocumentEditor';

interface FlipbookViewerProps {
  document: SmartDocument;
  onClose: () => void;
  onExportHTML?: () => void;
}

export const FlipbookViewer: React.FC<FlipbookViewerProps> = ({ document: doc, onClose, onExportHTML }) => {
  const bookRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  
  const [currentPage, setCurrentPage] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  
  const [dimensions, setDimensions] = useState({ width: 450, height: 600 });
  const [zoom, setZoom] = useState(1);
  const [autoFit, setAutoFit] = useState(true);
  const [showTOC, setShowTOC] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [modalState, setModalState] = useState<{ isOpen: boolean; mode: 'share' | 'open-flipbook' }>({
    isOpen: false,
    mode: 'share'
  });

  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const isPlayingRef = useRef(false);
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
    isPlayingRef.current = false;
    if (audioAdvanceTimeout.current) {
      clearTimeout(audioAdvanceTimeout.current);
      audioAdvanceTimeout.current = null;
    }
    cancelSpeaking();
  };

  const getPageText = (pageIndex: number): { text: string, activeEls: any[] } => {
    let text = '';
    const activeEls: any[] = [];
    const extract = (idx: number) => {
        const pageContentEl = document.getElementById(`flipbook-page-content-${idx}`);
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
                    if (isPlayingRef.current) {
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
        isPlayingRef.current = true;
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
  }, []);

  // Parse pages from the active document
  const parsedPages = useMemo(() => {
    let pages: string[] = [];
    try {
      if (typeof doc.content === "string" && doc.content.trim().startsWith("[")) {
        const parsed = JSON.parse(doc.content);
        if (Array.isArray(parsed) && parsed.length > 0) {
          pages = parsed.map(p => typeof p === "string" ? p : JSON.stringify(p));
        }
      }
    } catch (e) {
      console.warn("Failed to parse document content as paginated array", e);
    }
    if (pages.length === 0) {
      pages = [doc.content];
    }
    
    // Check if we need to synthesize a cover
    if (doc.coverImage && pages.length > 0 && !pages[0].includes("data-cover")) {
       const coverMarkup = getCoverPageHtml(doc);
       const coverHtml = `<div data-cover="true" style="width:100%; height:100%;">${coverMarkup}</div>`;
       pages = [coverHtml, ...pages];
    }
    
    // Ensure even number of pages so back cover is rendered properly
    if (pages.length % 2 !== 0 && pages.length > 1) {
      pages.push("<div style=\"display:flex; height:100%; justify-content:center; align-items:center; color:#94a3b8;\">Fin du document</div>");
    }

    return pages;
  }, [doc.content, doc.coverImage, doc.title]);

    // Extract TOC (Sommaire) using proper DOM parsing
  const tocItems = useMemo(() => {
    const items = [];
    parsedPages.forEach((pageContent, idx) => {
       if (idx === 0) return; // Skip cover
       try {
         const parser = new DOMParser();
         const htmlDoc = parser.parseFromString(pageContent, 'text/html');
         const headings = htmlDoc.querySelectorAll('h1, h2');
         headings.forEach(h => {
            const text = h.textContent?.trim();
            if (text && text.length > 2 && text.length < 70) {
               const lastItem = items[items.length - 1];
               if (!lastItem || lastItem.title !== text) {
                 const tag = h.tagName.toLowerCase();
                 const level = tag === 'h1' ? 1 : 2;
                 items.push({ level, title: text, page: idx });
               }
            }
         });
       } catch (e) {
         // Fallback if parsing fails
       }
    });
    // Deduplicate identical sequential titles (can happen if split across pages)
    return items.filter((item, index, self) => 
       index === 0 || item.title !== self[index - 1].title
    );
  }, [parsedPages]);


  const handleShare = async () => {
    try {
      const payload = {
        id: doc.id,
        title: doc.title,
        content: doc.content,
        coverImage: doc.coverImage,
        elements: doc.elements
      };
      
      const url = new URL(window.location.origin + window.location.pathname);
      url.searchParams.set("flipbook", "true");

      try {
        const response = await fetch('/api/flipbooks/share', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload)
        });
        const result = await response.json();
        
        if (result.success && result.id) {
          url.searchParams.set("flipbookId", result.id);
        } else {
          throw new Error("Failed to create short link");
        }
      } catch (err) {
        console.error("Short link generation failed, falling back to base64", err);
        const jsonStr = JSON.stringify(payload);
        const base64 = btoa(unescape(encodeURIComponent(jsonStr)));
        url.searchParams.set("docData", base64);
      }
      
      // If Web Share API is available, try it directly
      if (navigator.share) {
        try {
          await navigator.share({
            title: doc.title || 'Flipbook',
            text: `Découvrez mon Flipbook interactif : ${doc.title || 'Document'}`,
            url: url.toString()
          });
          return;
        } catch (e: any) {
          if (e?.name === 'AbortError') return;
        }
      }
      
      // If native share is not supported or was not used, open the full apps modal
      setModalState({ isOpen: true, mode: 'share' });
    } catch (e) {
      console.error("Erreur lors de la préparation du partage", e);
      setModalState({ isOpen: true, mode: 'share' });
    }
  };

  const handleOpenFlipbookModal = () => {
    setModalState({ isOpen: true, mode: 'open-flipbook' });
  };

  const generatePdfBlob = async (): Promise<Blob> => {
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'px',
      format: [800, 1131]
    });

    const tempContainer = document.createElement('div');
    tempContainer.style.width = '800px';
    tempContainer.style.position = 'fixed';
    tempContainer.style.top = '0';
    tempContainer.style.left = '0';
    tempContainer.style.zIndex = '-99999';
    tempContainer.style.background = 'white';
    tempContainer.style.pointerEvents = 'none';
    tempContainer.style.overflow = 'hidden';
    document.body.appendChild(tempContainer);
    
    try {
      for (let idx = 0; idx < parsedPages.length; idx++) {
        const pageContent = parsedPages[idx];
        const pageDiv = document.createElement('div');
        pageDiv.style.width = '800px';
        pageDiv.style.height = '1122px';
        pageDiv.style.position = 'relative';
        pageDiv.style.overflow = 'hidden';
        pageDiv.style.background = 'white';
        pageDiv.style.boxSizing = 'border-box';
        
        const isCover = idx === 0 || idx === parsedPages.length - 1;
        const actualIdx = doc.coverImage ? idx - 1 : idx;

        // Render custom overlay elements and signatures
        const elementsHtml = renderElementsForPDF(doc.elements, actualIdx);
        const pageSigs = (doc.signatures || []).filter(s => s.pageIndex === actualIdx);
        const sigsHtml = pageSigs.map(sig => {
          const rotation = sig.rotation || 0;
          return `<div class="signature-stamp" style="position: absolute; left: ${sig.x}%; top: ${sig.y}%; width: ${sig.width}px; height: ${sig.height}px; z-index: 20; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none;">
            <img src="${sig.image}" style="max-width:100%; max-height:100%; width: auto; height: auto; object-fit: contain; transform: rotate(${rotation}deg);" />
            ${sig.ownerName ? `<div style="margin-top: -2px; font-family: 'Caveat', cursive; font-size: ${sig.ownerNameFontSize || 24}px; font-weight: ${sig.ownerNameFontWeight || 700}; color: #1e3a8a; text-align: center; line-height: 1;">${sig.ownerName}</div>` : ''}
          </div>`;
        }).join("");

        if (isCover) {
          pageDiv.style.display = 'flex';
          pageDiv.style.flexDirection = 'column';
          pageDiv.style.alignItems = 'center';
          pageDiv.style.justifyContent = 'center';
          pageDiv.innerHTML = pageContent;
          if (elementsHtml || sigsHtml) {
            const overlayDiv = document.createElement('div');
            overlayDiv.style.position = 'absolute';
            overlayDiv.style.inset = '0';
            overlayDiv.style.pointerEvents = 'none';
            overlayDiv.style.zIndex = '30';
            overlayDiv.innerHTML = `${elementsHtml}${sigsHtml}`;
            pageDiv.appendChild(overlayDiv);
          }
        } else {
          const rawPad = doc.styleSettings ? getPagePadding(doc.styleSettings, false) : {
            paddingLeft: '42px', paddingRight: '42px', paddingTop: '32px', paddingBottom: '64px'
          };
          pageDiv.style.paddingTop = rawPad.paddingTop;
          pageDiv.style.paddingBottom = rawPad.paddingBottom;
          pageDiv.style.paddingLeft = rawPad.paddingLeft;
          pageDiv.style.paddingRight = rawPad.paddingRight;
          
          const contentDiv = document.createElement('div');
          contentDiv.className = 'document-page-content text-slate-800';
          contentDiv.style.width = '100%';
          contentDiv.style.height = '100%';
          contentDiv.style.overflow = 'hidden';
          contentDiv.style.wordBreak = 'break-word';
          contentDiv.style.boxSizing = 'border-box';
          contentDiv.style.textAlign = doc.styleSettings?.alignment || 'justify';
          contentDiv.style.position = 'relative';
          contentDiv.style.zIndex = '1';
          
          // Apply document inline styles so PDF matches the UI precisely
          if (doc.styleSettings) {
             const inlineStyles = getDocumentInlineStyles(doc.styleSettings);
             Object.assign(contentDiv.style, inlineStyles);
          }

          contentDiv.innerHTML = pageContent;
          pageDiv.appendChild(contentDiv);

          const footerDiv = document.createElement('div');
          footerDiv.style.position = 'absolute';
          footerDiv.style.bottom = '16px';
          footerDiv.style.left = '0';
          footerDiv.style.right = '0';
          footerDiv.style.textAlign = 'center';
          footerDiv.style.color = '#94a3b8';
          footerDiv.style.fontFamily = 'monospace';
          footerDiv.style.fontSize = '13px';
          footerDiv.style.zIndex = '2';
          footerDiv.innerText = `- ${idx + 1} -`;
          pageDiv.appendChild(footerDiv);

          if (elementsHtml || sigsHtml) {
            const overlayDiv = document.createElement('div');
            overlayDiv.style.position = 'absolute';
            overlayDiv.style.inset = '0';
            overlayDiv.style.pointerEvents = 'none';
            overlayDiv.style.zIndex = '30';
            overlayDiv.innerHTML = `${elementsHtml}${sigsHtml}`;
            pageDiv.appendChild(overlayDiv);
          }
        }

        tempContainer.appendChild(pageDiv);

        // Render page with color sanitization against oklab/oklch
        const canvas = await safeHtml2Canvas(pageDiv, {
          scale: 2,
          useCORS: true,
          logging: false,
          backgroundColor: '#ffffff',
          width: 800,
          height: 1122
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.98);
        if (idx > 0) {
          pdf.addPage([800, 1122], 'portrait');
        }
        pdf.addImage(imgData, 'JPEG', 0, 0, 800, 1122, undefined, 'FAST');

        // Free memory immediately
        canvas.width = 0;
        canvas.height = 0;
        tempContainer.removeChild(pageDiv);
      }

      return pdf.output('blob');
    } finally {
      if (document.body.contains(tempContainer)) {
        document.body.removeChild(tempContainer);
      }
    }
  };

  const handleDownload = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const blob = await generatePdfBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${doc.title || "flipbook"}.pdf`;
      link.target = '_blank';
      document.body.appendChild(link);
      link.click();
      setTimeout(() => { document.body.removeChild(link); URL.revokeObjectURL(url); }, 5000);
    } catch (e) {
      console.error("Erreur lors du téléchargement:", e);
      alert("Une erreur est survenue lors du téléchargement du PDF.");
    } finally {
      setIsDownloading(false);
    }
  };

  const handlePrint = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const blob = await generatePdfBlob();
      const url = URL.createObjectURL(blob);
      const iframe = document.createElement('iframe');
      iframe.style.display = 'none';
      iframe.src = url;
      document.body.appendChild(iframe);
      iframe.onload = () => {
        iframe.contentWindow?.print();
        setTimeout(() => { document.body.removeChild(iframe); URL.revokeObjectURL(url); }, 15000);
      };
    } catch (e) {
      console.error("Erreur lors de l'impression:", e);
      alert("Une erreur est survenue lors de la préparation de l'impression.");
    } finally {
      setIsDownloading(false);
    }
  };

  const onPage = (e: any) => {
    setCurrentPage(e.data);
  };

  const handlePrev = () => bookRef.current?.pageFlip()?.flipPrev();
  const handleNext = () => bookRef.current?.pageFlip()?.flipNext();
  
  const handleZoomIn = () => setZoom(prev => Math.min(prev + 0.25, 2.5));
  const handleZoomOut = () => setZoom(prev => Math.max(prev - 0.25, 0.5));
  
  const toggleFullscreen = () => {
    if (!window.document.fullscreenElement) {
      containerRef.current?.requestFullscreen();
    } else {
      window.document.exitFullscreen();
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!window.document.fullscreenElement);
    };
    window.document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => window.document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  // ResizeObserver to calculate mathematical page dimensions based on container space
  useEffect(() => {
    if (!containerRef.current) return;
    
    resizeObserverRef.current = new ResizeObserver((entries) => {
      for (let entry of entries) {
        const { width, height } = entry.contentRect;
        
        // We leave padding for controls and safe area
        const paddingY = 160; 
        const paddingX = width < 640 ? 40 : 100;
        
        const availableWidth = width - paddingX;
        const availableHeight = height - paddingY;
        
        // A standard A4 aspect ratio 800/1122 matching the DocumentEditor precisely
        const targetRatio = 800 / 1122;
        
        // The book displays TWO pages side by side when open (unless mobile)
        const isMobile = width < 640;
        
        let pageHeight = availableHeight;
        let pageWidth = pageHeight * targetRatio;
        
        // If two pages side-by-side exceed available width, constrain by width instead
        const totalRequiredWidth = isMobile ? pageWidth : pageWidth * 2;
        
        if (totalRequiredWidth > availableWidth) {
          pageWidth = isMobile ? availableWidth : availableWidth / 2;
          pageHeight = pageWidth / targetRatio;
        }
        
        setDimensions({
          width: Math.max(280, Math.floor(pageWidth)),
          height: Math.max(392, Math.floor(pageHeight))
        });
      }
    });
    
    resizeObserverRef.current.observe(containerRef.current);
    
    return () => {
      if (resizeObserverRef.current) {
        resizeObserverRef.current.disconnect();
      }
    };
  }, []);

  return (
    <div 
      ref={containerRef} 
      className="fixed inset-0 z-[9999] bg-slate-900 flex flex-col items-center justify-center overflow-hidden font-sans"
    >
      <div 
        className="relative flex items-center justify-center transition-transform duration-300 ease-out w-full h-full p-4 sm:p-12"
        style={{ transform: `scale(${zoom})` }}
      >
        {/* @ts-expect-error - react-pageflip types don't match its implementation perfectly */}
        <HTMLFlipBook 
          width={dimensions.width} 
          height={dimensions.height} 
          size="stretch"
          minWidth={280}
          maxWidth={1200}
          minHeight={392}
          maxHeight={1683}
          maxShadowOpacity={0.3}
          showCover={true}
          mobileScrollSupport={true}
          swipeDistance={30}
          flippingTime={750}
          useMouseEvents={true}
          onFlip={onPage}
          className="shadow-2xl"
          ref={bookRef}
        >
          {parsedPages.map((content, idx) => (
            <FlipbookPage 
              key={idx} 
              content={content} 
              pageNumber={idx + 1} 
              pageIndex={doc.coverImage ? idx - 1 : idx}
              isCover={idx === 0 || idx === parsedPages.length - 1}
              styleSettings={doc.styleSettings}
              elements={doc.elements}
              signatures={doc.signatures}
              autoFit={autoFit}
              pageScale={dimensions.width > 0 ? dimensions.width / 800 : 1}
              scaleX={dimensions.width > 0 ? dimensions.width / 800 : 1}
              scaleY={dimensions.height > 0 ? dimensions.height / 1122 : 1}
            />
          ))}
        </HTMLFlipBook>
      </div>

      
      
      {isDownloading && (
        <div className="absolute inset-0 z-[10000] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl p-8 flex flex-col items-center">
            <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4"></div>
            <p className="text-slate-800 font-bold text-lg">Préparation du PDF...</p>
            <p className="text-slate-500 text-sm mt-2">Veuillez patienter quelques instants.</p>
          </div>
        </div>
      )}

      {showTOC && (
        <div className="absolute inset-0 z-[10000] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 sm:p-8" onClick={() => setShowTOC(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-slate-100">
              <h2 className="text-xl font-bold text-slate-800">Sommaire</h2>
              <button onClick={() => setShowTOC(false)} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">
              {tocItems.length > 0 ? (
                <div className="space-y-3">
                  {tocItems.map((item, i) => (
                    <div 
                      key={i} 
                      className="flex items-baseline cursor-pointer group"
                      onClick={() => {
                        bookRef.current?.pageFlip()?.flip(item.page);
                        setShowTOC(false);
                      }}
                    >
                      <span className={`text-sm ${item.level === 1 ? 'font-bold text-slate-800' : item.level === 2 ? 'font-medium text-slate-600 pl-4' : 'text-slate-500 pl-8'} group-hover:text-blue-600 transition-colors`}>
                        {item.title}
                      </span>
                      <div className="flex-1 border-b border-dotted border-slate-300 mx-2 relative -top-1 opacity-50 group-hover:border-blue-300"></div>
                      <span className="text-xs font-mono text-slate-400 group-hover:text-blue-500">
                        {item.page + 1}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-slate-500 text-center py-8">Aucun titre trouvé dans le document.</p>
              )}
            </div>
          </div>
        </div>
      )}

      <FlipbookControls 
        onPrevPage={handlePrev}
        onNextPage={handleNext}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onToggleFullscreen={toggleFullscreen}
        onClose={onClose}
        isFullscreen={isFullscreen}
        currentPage={currentPage + 1}
        totalPages={parsedPages.length}
        autoFit={autoFit}
        onToggleTOC={() => setShowTOC(!showTOC)}
        onShare={handleShare}
        onDownload={handleDownload}
        onDownloadHtml={handleOpenFlipbookModal}
        onPrint={handlePrint}
        onToggleAudio={handleToggleAudio}
        isAudioPlaying={isAudioPlaying}
        showCreateCta={true}
        onCreateCta={() => window.location.href = "/"}
      />

      <FlipbookActionModal
        isOpen={modalState.isOpen}
        onClose={() => setModalState(prev => ({ ...prev, isOpen: false }))}
        mode={modalState.mode}
        document={doc}
        parsedPages={parsedPages}
      />
    </div>
  );
};
