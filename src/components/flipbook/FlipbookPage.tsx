import React, { useRef } from 'react';
import { DocumentStyleSettings, DocumentElement, DocumentSignature } from '../../types';
import { getPagePadding, getDocumentInlineStyles } from '../../utils';
import { renderElementsForPDF } from '../../utils/renderElements';
import { sanitizeRichHtml } from '../../lib/sanitizeHtml';

interface FlipbookPageProps {
  content: string | React.ReactNode;
  pageNumber: number;
  pageIndex?: number;
  isCover?: boolean;
  styleSettings?: DocumentStyleSettings;
  elements?: DocumentElement[];
  signatures?: DocumentSignature[];
  autoFit?: boolean;
  pageScale?: number;
  scaleX?: number;
  scaleY?: number;
  pageBackground?: string;
  isNearActive?: boolean;
  onInternalLinkClick?: (targetPageIndex: number, targetY?: number) => void;
}

export const FlipbookPage = React.forwardRef<HTMLDivElement, FlipbookPageProps>(
  ({ content, pageNumber, pageIndex, isCover, styleSettings, elements, signatures, autoFit, pageScale = 1, scaleX, scaleY, pageBackground, isNearActive = true, onInternalLinkClick }, ref) => {
    
    const fontFamilies: Record<string, string> = {
      "Inter": "Inter, sans-serif",
      "Playfair Display": "'Playfair Display', serif",
      "Space Grotesk": "'Space Grotesk', sans-serif",
      "JetBrains Mono": "'JetBrains Mono', monospace",
      "Montserrat": "Montserrat, sans-serif",
      "Lora": "Lora, serif",
    };
    
    const fontFamily = styleSettings?.font && fontFamilies[styleSettings.font] 
      ? fontFamilies[styleSettings.font] 
      : styleSettings?.font || "inherit";
      
    let lineHeight = "1.5";
    if (styleSettings?.lineSpacing === "tight") lineHeight = "1.2";
    if (styleSettings?.lineSpacing === "relaxed") lineHeight = "1.8";

    const rawPad = styleSettings ? getPagePadding(styleSettings, false) : {
      paddingLeft: "42px", paddingRight: "42px", paddingTop: "32px", paddingBottom: "64px"
    };

    const baseW = (styleSettings?.isVisualMode && styleSettings.visualWidth) ? styleSettings.visualWidth : 800;
    const baseH = (styleSettings?.isVisualMode && styleSettings.visualHeight) ? styleSettings.visualHeight : 1122;

    const effScaleX = (scaleX && scaleX > 0) ? scaleX : (pageScale > 0 ? pageScale : 1);
    const effScaleY = (scaleY && scaleY > 0) ? scaleY : effScaleX;

    const containerRef = useRef<HTMLDivElement>(null);
    let contentStr = typeof content === 'string' ? content : '';
    // Fix existing cover pages in database that have hardcoded 1122px heights
    if (isCover) {
      contentStr = contentStr.replace(/height:\s*1122px;?/g, 'height: 100%;').replace(/min-height:\s*1122px;?/g, 'min-height: 100%;');
    }
    const isActualCover = isCover && (contentStr.includes('data-cover') || contentStr.includes('cover-page-wrapper') || contentStr.includes('light-cover') || contentStr.includes('Fin du document'));
    const plainPageText = contentStr.replace(/<[^>]+>/g, ' ');
    const rtlCharsCount = (plainPageText.match(/[\u0590-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;
    const latinCharsCount = (plainPageText.match(/[A-Za-z\u00C0-\u024F]/g) || []).length;
    const isPageDominantRtl = rtlCharsCount > 0 && rtlCharsCount > latinCharsCount;
    const pageDir: 'rtl' | 'ltr' = isPageDominantRtl ? 'rtl' : 'ltr';
    const defaultTextAlign = isPageDominantRtl ? 'right' : 'left';

    // Combine forwarded ref
    const setRefs = (element: HTMLDivElement) => {
      containerRef.current = element;
      if (typeof ref === 'function') {
        ref(element);
      } else if (ref) {
        (ref as React.MutableRefObject<HTMLDivElement | null>).current = element;
      }
    };

    const rawIdx = pageIndex !== undefined ? pageIndex : pageNumber - 1;

    // Render custom elements and signatures strictly for this page when near active page
    const elementsHtml = (isNearActive && elements) ? renderElementsForPDF(elements, rawIdx) : "";
    const pageSigs = (isNearActive && signatures) ? signatures.filter(s => Number(s.pageIndex) === Number(rawIdx)) : [];
    const sigsHtml = pageSigs.map(sig => {
      const rotation = sig.rotation || 0;
      return `<div class="signature-stamp" style="position: absolute; left: ${sig.x}%; top: ${sig.y}%; width: ${sig.width}px; height: ${sig.height}px; z-index: 25; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; background: transparent;">
        <img src="${sig.image}" style="max-width:100%; max-height:100%; width: auto; height: auto; object-fit: contain; transform: rotate(${rotation}deg); background: transparent;" />
        ${sig.ownerName ? `<div style="margin-top: -2px; font-family: 'Caveat', cursive; font-size: ${sig.ownerNameFontSize || 24}px; font-weight: ${sig.ownerNameFontWeight || 700}; color: #1e3a8a; text-align: center; line-height: 1;">${sig.ownerName}</div>` : ''}
      </div>`;
    }).join("");

    const isBgImg = !!pageBackground && (pageBackground.startsWith('data:') || pageBackground.startsWith('http') || pageBackground.startsWith('blob:') || pageBackground.startsWith('/'));

    const handlePageLinkCapture = (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const linkNode = target.closest('[data-internal-page], [data-external-url], a[href]') as HTMLElement | null;
      if (!linkNode) return;

      const internalPageAttr = linkNode.getAttribute('data-internal-page');
      const internalYAttr = linkNode.getAttribute('data-internal-y');
      const externalUrlAttr = linkNode.getAttribute('data-external-url');
      const hrefAttr = linkNode.getAttribute('href');

      if (internalPageAttr !== null && internalPageAttr !== '') {
        e.preventDefault();
        e.stopPropagation();
        const targetIdx = parseInt(internalPageAttr, 10);
        const targetY = internalYAttr ? parseFloat(internalYAttr) : 0;
        if (!isNaN(targetIdx) && onInternalLinkClick) {
          onInternalLinkClick(targetIdx, targetY);
        }
        return;
      }

      if (hrefAttr && hrefAttr.startsWith('#page-')) {
        e.preventDefault();
        e.stopPropagation();
        const pageNum = parseInt(hrefAttr.replace('#page-', ''), 10);
        if (!isNaN(pageNum) && onInternalLinkClick) {
          onInternalLinkClick(Math.max(0, pageNum - 1), 0);
        }
        return;
      }

      const extUrl = externalUrlAttr || (hrefAttr && !hrefAttr.startsWith('#') ? hrefAttr : '');
      if (extUrl) {
        e.preventDefault();
        e.stopPropagation();
        const a = document.createElement('a');
        a.href = extUrl.startsWith('http') || extUrl.startsWith('mailto:') || extUrl.startsWith('tel:') ? extUrl : `https://${extUrl}`;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    };

    return (
      <div 
        ref={setRefs} 
        onClickCapture={handlePageLinkCapture}
        onMouseDownCapture={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest('[data-internal-page], [data-external-url], a[href]')) {
            e.stopPropagation();
          }
        }}
        onTouchStartCapture={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest('[data-internal-page], [data-external-url], a[href]')) {
            e.stopPropagation();
          }
        }}
        className="shadow-[0_0_15px_rgba(0,0,0,0.1)] overflow-hidden relative w-full h-full" 
        style={{ backfaceVisibility: 'hidden', backgroundColor: isActualCover ? 'transparent' : '#ffffff', opacity: 1 }}
      >
        <div 
          className='origin-top-left flex flex-col items-center justify-center relative'
          style={{
            width: `${baseW}px`,
            height: `${baseH}px`,
            transform: `scale(${effScaleX}, ${effScaleY})`,
            transformOrigin: "top left",
            position: "absolute",
            top: 0,
            left: 0,
            overflow: "hidden",
            backgroundColor: isBgImg ? '#ffffff' : (pageBackground || (isActualCover ? 'transparent' : '#ffffff')),
            backgroundImage: (isBgImg && isNearActive) ? `url("${pageBackground}")` : 'none',
            backgroundSize: '100% 100%',
            backgroundPosition: 'center',
            backgroundRepeat: 'no-repeat',
            opacity: 1
          }}
        >
          {isActualCover ? (
            <div 
              dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(contentStr) }} 
              className="w-full h-full relative z-[1]"
              style={{ width: '100%', height: '100%' }}
            />
          ) : isBgImg ? (
            /* Visual PDF page: pristine background image + overlay elements only (prevents broken text duplication) */
            <div 
              id={`flipbook-page-content-${rawIdx}`}
              className="w-full h-full relative z-[1]"
              style={{ width: '100%', height: '100%', pointerEvents: 'none' }}
            />
          ) : (
            <div 
              style={{
                width: "100%",
                height: "100%",
                paddingTop: rawPad.paddingTop,
                paddingBottom: rawPad.paddingBottom,
                paddingLeft: rawPad.paddingLeft,
                paddingRight: rawPad.paddingRight,
                boxSizing: "border-box",
                display: "flex",
                flexDirection: "column",
                backgroundColor: 'transparent',
                position: "relative",
                zIndex: 1
              }}
            >
              <div style={{ width: "100%", height: "100%", flex: 1, minHeight: 0, overflow: "hidden", position: "relative", backgroundColor: 'transparent' }}>
                <div
                  dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(contentStr) }} 
                  id={`flipbook-page-content-${rawIdx}`}
                  dir={pageDir}
                  className="document-page-content break-words text-slate-800" 
                  style={{
                    boxSizing: "border-box",
                    margin: 0,
                    padding: 0,
                    width: "100%",
                    display: "block",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    overflowWrap: "break-word",
                    textOverflow: "ellipsis",
                    textAlign: styleSettings?.alignment || defaultTextAlign,
                    direction: pageDir,
                    fontFamily,
                    fontSize: styleSettings?.fontSize ? `${styleSettings.fontSize}px` : "inherit",
                    lineHeight,
                    backgroundColor: 'transparent',
                    ...(styleSettings ? getDocumentInlineStyles(styleSettings) : {})
                  }}
                />
              </div>
            </div>
          )}

          {/* Pagination at the bottom */}
          {!isActualCover && (
            <div 
              className="absolute w-full text-center text-slate-400 font-medium tracking-widest font-mono pointer-events-none z-[2]" 
              style={{ 
                bottom: '16px',
                fontSize: '13px'
              }}
            >
              - {pageNumber} -
            </div>
          )}

          {/* Render custom overlay elements and signatures on top */}
          {(elementsHtml || sigsHtml) && (
            <div 
              className="absolute inset-0 pointer-events-none z-30 overflow-hidden"
              style={{ width: `${baseW}px`, height: `${baseH}px` }}
              dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(`${elementsHtml}${sigsHtml}`) }}
            />
          )}
        </div>
      </div>
    );
  }
);
FlipbookPage.displayName = 'FlipbookPage';
