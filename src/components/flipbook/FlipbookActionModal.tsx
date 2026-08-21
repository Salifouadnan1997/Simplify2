import React, { useState, useEffect } from 'react';
import { 
  Share2, 
  ExternalLink, 
  Copy, 
  Check, 
  Globe, 
  Download, 
  BookOpen, 
  Send, 
  Mail, 
  MessageCircle, 
  Smartphone, 
  X, 
  FileCode,
  Sparkles,
  Laptop
} from 'lucide-react';
import { SmartDocument } from '../../types';
import { getDocumentInlineStyles, getDocumentInlineStylesCssString, getPagePadding, cleanAndEnforceHtmlStyles, GLOBAL_DOCUMENT_TYPOGRAPHY_CSS } from '../../utils';
import { renderElementsForPDF } from '../DocumentEditor';
import saveAs from 'file-saver';

interface FlipbookActionModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'share' | 'open-flipbook';
  document: SmartDocument;
  parsedPages: string[];
}

export const FlipbookActionModal: React.FC<FlipbookActionModalProps> = ({
  isOpen,
  onClose,
  mode,
  document: doc,
  parsedPages
}) => {
  const [copied, setCopied] = useState(false);
  const [isSharingNative, setIsSharingNative] = useState(false);
  const [shareUrl, setShareUrl] = useState(window.location.href);
  const [isGeneratingUrl, setIsGeneratingUrl] = useState(false);

  useEffect(() => {
    if (isOpen && mode === 'share') {
      const generateUrl = async () => {
        setIsGeneratingUrl(true);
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
          
          setShareUrl(url.toString());
        } catch (e) {
          console.error(e);
        } finally {
          setIsGeneratingUrl(false);
        }
      };
      generateUrl();
    }
  }, [isOpen, mode, doc]);

  if (!isOpen) return null;

  const docTitle = doc.title || 'Mon Flipbook';
  const shareText = `Découvrez et lisez le document interactif : ${docTitle}`;

  // Generate standalone HTML Flipbook string
  const generateStandaloneHtml = () => {
    let flipbookPagesHtml = "";
    
    const tocItems: { level: number; title: string; page: number }[] = [];
    parsedPages.forEach((pageContent, idx) => {
      let title = "";
      let level = 1;
      const displayNum = idx + 1;
      const isCover = idx === 0 && (pageContent.includes('data-cover') || pageContent.includes('cover-page-wrapper') || pageContent.includes('light-cover') || doc.coverImage);

      if (isCover) {
        title = `Page ${displayNum} - Couverture`;
      } else {
        try {
          const parser = new DOMParser();
          const htmlDoc = parser.parseFromString(pageContent, 'text/html');
          const heading = htmlDoc.querySelector('h1, h2, h3, h4, b, strong');
          if (heading) {
            const text = heading.textContent?.trim();
            if (text && text.length > 1 && text.length < 80) {
              const tag = heading.tagName.toLowerCase();
              level = tag === 'h1' ? 1 : 2;
              title = `Page ${displayNum} : ${text}`;
            }
          }
        } catch (e) {}

        if (!title) {
          title = `Page ${displayNum}`;
        }
      }

      tocItems.push({
        level,
        title,
        page: idx
      });
    });
    
    let tocHtml = '';
    if (tocItems.length > 0) {
        tocHtml = tocItems.map(item => `
            <div class="toc-item" onclick="pageFlip.flip(${item.page}); document.getElementById('toc-modal').style.display='none';">
                <span class="toc-title ${item.level === 1 ? 'level-1' : 'level-2'}">${item.title}</span>
                <div class="toc-dots"></div>
                <span class="toc-page">${item.page + 1}</span>
            </div>
        `).join('');
    } else {
        tocHtml = '<p style="text-align:center; color:#64748b; padding: 20px;">Aucun titre trouvé dans le document.</p>';
    }

    let printPagesHtml = "";
    parsedPages.forEach((pageContent, index) => {
      const rawPad = doc.styleSettings ? getPagePadding(doc.styleSettings, false) : {
        paddingLeft: "42px", paddingRight: "42px", paddingTop: "32px", paddingBottom: "64px"
      };
      const shiftUpPixels = 32;
      const padTopPx = Math.max(8, (parseInt(rawPad.paddingTop) || 32) - shiftUpPixels);
      const padBottomPx = parseInt(rawPad.paddingBottom) || 64;
      const padLeftPx = parseInt(rawPad.paddingLeft) || 42;
      const padRightPx = parseInt(rawPad.paddingRight) || 42;
      const inlineStylesStr = getDocumentInlineStylesCssString(doc.styleSettings);
      let contentStr = cleanAndEnforceHtmlStyles(pageContent);
      const isActualCover = contentStr.includes('data-cover') || contentStr.includes('cover-page-wrapper') || contentStr.includes('light-cover') || contentStr.includes('Fin du document');
      
      if (isActualCover) {
        contentStr = contentStr.replace(/height:\s*1122px;?/g, 'height: 100%;').replace(/min-height:\s*1122px;?/g, 'min-height: 100%;');
      }

      const rawIdx = index;
      const elementsHtml = doc.elements 
        ? renderElementsForPDF(doc.elements, rawIdx)
        : "";
      const pageSigs = doc.signatures 
        ? doc.signatures.filter(s => Number(s.pageIndex) === Number(rawIdx)) 
        : [];
      const sigsHtml = pageSigs.map(sig => {
        const rotation = sig.rotation || 0;
        return `<div class="signature-stamp" style="position: absolute; left: ${sig.x}%; top: ${sig.y}%; width: ${sig.width}px; height: ${sig.height}px; z-index: 25; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; background: transparent;">
          <img src="${sig.image}" style="max-width:100%; max-height:100%; width: auto; height: auto; object-fit: contain; transform: rotate(${rotation}deg); background: transparent;" />
          ${sig.ownerName ? `<div style="margin-top: -2px; font-family: 'Caveat', cursive; font-size: ${sig.ownerNameFontSize || 24}px; font-weight: ${sig.ownerNameFontWeight || 700}; color: #1e3a8a; text-align: center; line-height: 1;">${sig.ownerName}</div>` : ''}
        </div>`;
      }).join("");
      
      flipbookPagesHtml += `
      <div class="page shadow-[0_0_15px_rgba(0,0,0,0.1)] overflow-hidden relative" data-density="soft" style="background-color: ${isActualCover ? 'transparent' : '#ffffff'} !important; opacity: 1 !important; -webkit-backface-visibility: hidden !important; backface-visibility: hidden !important;">
        <div class="origin-top-left flex flex-col items-center justify-center page-scaler relative" style="width: 800px; height: 1122px; position: absolute; top: 0; left: 0; overflow: hidden; transform-origin: top left; background-color: ${isActualCover ? 'transparent' : '#ffffff'} !important; opacity: 1 !important;">
          ${isActualCover ? `
          <div class="w-full h-full" style="position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%;">
            ${contentStr}
          </div>
          ` : `
          <div style="width: 100%; height: 100%; padding-top: ${padTopPx}px; padding-bottom: ${padBottomPx}px; padding-left: ${padLeftPx}px; padding-right: ${padRightPx}px; box-sizing: border-box; display: flex; flex-direction: column; background-color: #ffffff !important; position: absolute; inset: 0; z-index: 1;" class="page-content">
            <div style="width: 100%; height: 100%; flex: 1; min-height: 0; overflow: hidden; position: relative; background-color: #ffffff !important;">
              <div class="document-page-content break-words text-slate-800 text-wrapper" style="box-sizing: border-box; margin: 0; padding: 0; display: block; white-space: pre-wrap; word-break: break-word; overflow-wrap: break-word; text-overflow: ellipsis; text-align: ${doc.styleSettings?.alignment || 'justify'}; text-justify: inter-word; width: 100%; background-color: #ffffff !important; ${inlineStylesStr}">
                ${contentStr}
              </div>
            </div>
          </div>
          <div class="absolute w-full text-center text-slate-400 font-medium tracking-widest font-mono pointer-events-none pagination-num" style="bottom: 16px; font-size: 13px; z-index: 2;">
            - ${index + 1} -
          </div>
          `}
          ${(elementsHtml || sigsHtml) ? `
          <div style="position: absolute; top: 0; left: 0; width: 800px; height: 1122px; pointer-events: none; z-index: 30; overflow: hidden;">
            ${elementsHtml}
            ${sigsHtml}
          </div>
          ` : ''}
        </div>
      </div>`;

      if (!contentStr.includes('Fin du document')) {
        printPagesHtml += `
        <div class="print-page-item" style="position: relative; width: 800px; height: 1122px; overflow: hidden; background-color: #ffffff;">
          ${isActualCover ? `
            <div style="width: 100%; height: 100%; position: relative; overflow: hidden; background-color: #ffffff; z-index: 1;">
              ${contentStr}
            </div>
          ` : `
            <div style="width: 100%; height: 100%; padding-top: ${padTopPx}px; padding-bottom: ${padBottomPx}px; padding-left: ${padLeftPx}px; padding-right: ${padRightPx}px; box-sizing: border-box; display: flex; flex-direction: column; position: relative; background-color: #ffffff; z-index: 1;">
              <div style="width: 100%; flex: 1; min-height: 0; overflow: hidden; position: relative;">
                <div class="document-page-content break-words text-slate-800" style="box-sizing: border-box; margin: 0; padding: 0; display: block; white-space: pre-wrap; word-break: break-word; overflow-wrap: break-word; text-overflow: ellipsis; text-align: ${doc.styleSettings?.alignment || 'justify'}; text-justify: inter-word; width: 100%; ${inlineStylesStr}">
                  ${contentStr}
                </div>
              </div>
              <div style="position: absolute; bottom: 16px; left: 0; right: 0; text-align: center; color: #94a3b8; font-size: 13px; font-family: monospace; font-weight: 500; letter-spacing: 0.1em; z-index: 2;">
                - ${index + 1} -
              </div>
            </div>
          `}
          ${(elementsHtml || sigsHtml) ? `
          <div style="position: absolute; top: 0; left: 0; width: 800px; height: 1122px; pointer-events: none; z-index: 30; overflow: hidden;">
            ${elementsHtml}
            ${sigsHtml}
          </div>
          ` : ''}
        </div>`;
      }
    });

    const appSiteUrl = (typeof window !== 'undefined' && window.location && window.location.origin && !window.location.origin.includes('blob') && !window.location.origin.includes('null') && window.location.protocol.startsWith('http'))
      ? window.location.origin
      : 'https://ais-pre-eepycirswf4cyqa2742d5w-559040588642.europe-west2.run.app';

    return `<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="utf-8">
    <title>${docTitle}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;700&family=Montserrat:wght@400;600;800&family=Space+Grotesk:wght@400;700&family=JetBrains+Mono:wght@400;700&family=Playfair+Display:ital,wght@0,400;0,700;1,400&family=Lora:ital,wght@0,400;0,700&family=Caveat:wght@400;700&family=Dancing+Script:wght@400;700&family=Pacifico&family=Great+Vibes&family=Sacramento&family=Satisfy&family=Alex+Brush&family=Allura&family=Marck+Script&family=Reenie+Beanie&family=Kaushan+Script&family=Yellowtail&family=Parisienne&family=Cinzel:wght@400;700;800&family=Poppins:wght@400;600;800&family=Oswald:wght@400;700&family=Raleway:wght@400;700&family=Nunito:wght@400;700&family=Quicksand:wght@400;700&family=Syne:wght@700;800&family=Merriweather:wght@400;700&family=Cormorant+Garamond:ital,wght@0,400;0,700;1,400&family=EB+Garamond:ital,wght@0,400;0,700&family=Libre+Baskerville:wght@400;700&family=PT+Serif:wght@400;700&family=DM+Serif+Display&family=Righteous&family=Playball&family=Lobster&family=Fredoka:wght@400;700&family=Comfortaa:wght@400;700&family=Ultra&family=Abril+Fatface&family=Bebas+Neue&family=Cinzel+Decorative:wght@700&display=swap" rel="stylesheet">
    <script src="https://cdn.tailwindcss.com"></script>
    <script src="https://cdn.jsdelivr.net/npm/page-flip/dist/js/page-flip.browser.js"></script>
    <style>
        ::highlight(tts-word) {
            background-color: rgba(34, 197, 94, 0.4);
            border-bottom: 2px solid #22c55e;
            color: inherit;
        }
        ${GLOBAL_DOCUMENT_TYPOGRAPHY_CSS}
        * { box-sizing: border-box; margin: 0; padding: 0; }
        html, body {
            margin: 0;
            padding: 0;
            width: 100%;
            height: 100%;
            height: 100dvh;
            overflow: hidden;
            background: radial-gradient(circle at 50% 40%, #1e293b 0%, #0f172a 65%, #020617 100%);
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            color: #f8fafc;
            position: fixed;
            inset: 0;
            -webkit-tap-highlight-color: transparent;
            user-select: none;
            -webkit-user-select: none;
        }

        /* Top Reader Header */
        .reader-header {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            height: 48px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0 16px;
            background: linear-gradient(to bottom, rgba(15, 23, 42, 0.85) 0%, rgba(15, 23, 42, 0) 100%);
            z-index: 950;
            pointer-events: none;
        }
        .header-left {
            display: flex;
            align-items: center;
            gap: 10px;
            pointer-events: auto;
            max-width: 70%;
        }
        .doc-badge {
            background: rgba(37, 99, 235, 0.25);
            border: 1px solid rgba(59, 130, 246, 0.4);
            color: #93c5fd;
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            padding: 3px 8px;
            border-radius: 6px;
            white-space: nowrap;
        }
        .doc-title {
            font-size: 14px;
            font-weight: 600;
            color: #f8fafc;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            text-shadow: 0 1px 3px rgba(0,0,0,0.5);
        }
        .header-right {
            display: flex;
            align-items: center;
            gap: 8px;
            pointer-events: auto;
        }
        .header-action-btn {
            background: rgba(15, 23, 42, 0.6);
            backdrop-filter: blur(8px);
            -webkit-backdrop-filter: blur(8px);
            border: 1px solid rgba(255, 255, 255, 0.12);
            color: #e2e8f0;
            padding: 6px 12px;
            border-radius: 8px;
            cursor: pointer;
            font-size: 13px;
            font-weight: 500;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            transition: all 0.2s;
        }
        .header-action-btn:hover {
            background: rgba(30, 41, 59, 0.85);
            color: #ffffff;
            border-color: rgba(255, 255, 255, 0.25);
        }

        /* Flipbook Canvas Area - Centered in viewport with balanced breathing room around */
        #flipbook-container {
            position: absolute;
            top: 48px;
            bottom: 84px;
            left: 0;
            right: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 16px;
            overflow: hidden;
            box-sizing: border-box;
        }
        #flipbook {
            width: 100%;
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
            background: transparent;
            position: relative;
        }
        .stf__parent {
            margin: 0 auto !important;
        }

        /* Floating Bottom Dock (Positioned cleanly under the flipbook) */
        .reader-dock-wrapper {
            position: fixed;
            bottom: 24px;
            left: 0;
            right: 0;
            display: flex;
            justify-content: center;
            align-items: center;
            z-index: 1000;
            pointer-events: none;
            padding: 0 12px;
            padding-bottom: max(8px, env(safe-area-inset-bottom));
        }
        .reader-dock {
            pointer-events: auto;
            background: rgba(15, 23, 42, 0.94);
            backdrop-filter: blur(16px);
            -webkit-backdrop-filter: blur(16px);
            border: 1px solid rgba(255, 255, 255, 0.16);
            box-shadow: 0 14px 40px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(0, 0, 0, 0.3);
            border-radius: 9999px;
            padding: 6px 10px;
            display: flex;
            align-items: center;
            gap: 4px;
            max-width: 100%;
            overflow-x: auto;
            overflow-y: hidden;
            -webkit-overflow-scrolling: touch;
            scrollbar-width: none;
            -ms-overflow-style: none;
        }
        .reader-dock::-webkit-scrollbar {
            display: none;
        }
        .dock-btn {
            background: rgba(255, 255, 255, 0.07);
            border: 1px solid rgba(255, 255, 255, 0.08);
            color: #e2e8f0;
            padding: 6px 12px;
            border-radius: 9999px;
            cursor: pointer;
            font-weight: 500;
            font-size: 13px;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            transition: all 0.18s cubic-bezier(0.4, 0, 0.2, 1);
            text-decoration: none;
            white-space: nowrap;
            user-select: none;
            flex-shrink: 0;
        }
        .dock-btn:hover {
            background: rgba(255, 255, 255, 0.18);
            color: #ffffff;
            border-color: rgba(255, 255, 255, 0.24);
        }
        .dock-btn:active {
            transform: scale(0.95);
        }
        .dock-btn.icon-only {
            padding: 6px 10px;
        }
        .dock-btn.audio-active {
            background: rgba(16, 185, 129, 0.25) !important;
            border-color: rgba(52, 211, 153, 0.6) !important;
            color: #34d399 !important;
            animation: audio-glow 1.6s infinite ease-in-out;
        }
        @keyframes audio-glow {
            0%, 100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.5); }
            50% { box-shadow: 0 0 0 6px rgba(16, 185, 129, 0); }
        }
        .dock-divider {
            width: 1px;
            height: 16px;
            background: rgba(255, 255, 255, 0.14);
            margin: 0 3px;
            flex-shrink: 0;
        }
        .dock-page-badge {
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            font-size: 12px;
            font-weight: 600;
            color: #94a3b8;
            padding: 0 6px;
            white-space: nowrap;
            user-select: none;
            flex-shrink: 0;
        }
        .cta-btn {
            background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%) !important;
            color: white !important;
            border: 1px solid rgba(255, 255, 255, 0.25) !important;
            font-weight: 600 !important;
            padding: 6px 14px !important;
            box-shadow: 0 2px 10px rgba(37, 99, 235, 0.45);
        }
        .cta-btn:hover {
            background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%) !important;
            box-shadow: 0 4px 14px rgba(37, 99, 235, 0.65);
        }

        /* Responsive adaptations */
        @media (max-width: 640px) {
            .doc-badge { display: none; }
            .dock-btn-text { display: none; }
            .reader-dock-wrapper {
                bottom: 20px;
                padding-bottom: max(6px, env(safe-area-inset-bottom));
            }
            #flipbook-container {
                top: 44px;
                bottom: 74px;
                padding: 4px;
            }
        }
        
        /* TOC Modal Styles */
        #toc-modal {
            display: none;
            position: fixed;
            inset: 0;
            background: rgba(15, 23, 42, 0.7);
            backdrop-filter: blur(6px);
            -webkit-backdrop-filter: blur(6px);
            z-index: 1500;
            align-items: center;
            justify-content: center;
            padding: 20px;
        }
        .toc-content {
            background: white;
            color: #1e293b;
            width: 100%;
            max-width: 500px;
            max-height: 80vh;
            border-radius: 16px;
            box-shadow: 0 25px 50px -12px rgba(0,0,0,0.35);
            display: flex;
            flex-direction: column;
            overflow: hidden;
        }
        .toc-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 16px 20px;
            border-bottom: 1px solid #f1f5f9;
        }
        .toc-header h2 {
            font-size: 20px;
            font-weight: 700;
        }
        .toc-close {
            background: none;
            border: none;
            cursor: pointer;
            color: #94a3b8;
            padding: 4px;
        }
        .toc-close:hover { color: #475569; }
        .toc-body {
            padding: 20px;
            overflow-y: auto;
            flex: 1;
        }
        .toc-item {
            display: flex;
            align-items: baseline;
            cursor: pointer;
            padding: 8px 0;
        }
        .toc-item:hover .toc-title { color: #2563eb; }
        .toc-item:hover .toc-dots { border-color: #93c5fd; }
        .toc-title { font-size: 14px; transition: color 0.2s; }
        .toc-title.level-1 { font-weight: 700; color: #1e293b; }
        .toc-title.level-2 { font-weight: 500; color: #475569; padding-left: 16px; }
        .toc-dots {
            flex: 1;
            border-bottom: 1px dotted #cbd5e1;
            margin: 0 12px;
            position: relative;
            top: -4px;
            transition: border-color 0.2s;
        }
        #print-container {
            display: none;
        }

        .document-page-content {
            text-align: justify !important;
            text-justify: inter-word !important;
            text-align-last: left;
            white-space: pre-wrap !important;
            word-spacing: normal !important;
            letter-spacing: normal !important;
        }
        .document-page-content p {
            text-align: justify !important;
            text-justify: inter-word !important;
            text-align-last: left;
            white-space: pre-wrap !important;
        }
        .document-page-content h1,
        .document-page-content h2,
        .document-page-content h3,
        .document-page-content h4 {
            text-align: left;
            text-align-last: left;
            white-space: pre-wrap !important;
        }

        /* PRINT / PDF EXPORT STYLES (A4 full page, clean output) */
        @media print {
            @page {
                size: A4 portrait;
                margin: 0;
            }
            *, *:before, *:after {
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
            }
            html, body {
                position: static !important;
                inset: auto !important;
                width: 100% !important;
                height: auto !important;
                min-height: 100% !important;
                overflow: visible !important;
                background: #ffffff !important;
                color: #000000 !important;
                margin: 0 !important;
                padding: 0 !important;
            }
            #flipbook-container,
            .reader-header,
            .reader-dock-wrapper,
            #toc-modal,
            .side-nav-btn {
                display: none !important;
                visibility: hidden !important;
            }
            #print-container {
                display: block !important;
                visibility: visible !important;
                position: static !important;
                width: 100% !important;
                height: auto !important;
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
            }
            .print-page-item {
                display: block !important;
                visibility: visible !important;
                position: relative !important;
                width: 210mm !important;
                height: 297mm !important;
                min-height: 297mm !important;
                max-height: 297mm !important;
                page-break-before: auto !important;
                page-break-after: always !important;
                break-after: page !important;
                box-sizing: border-box !important;
                margin: 0 auto !important;
                padding: 0 !important;
                background: #ffffff !important;
                overflow: hidden !important;
            }
            .print-page-item:last-child {
                page-break-after: avoid !important;
                break-after: avoid !important;
            }
        }
    </style>
</head>
<body>
    <!-- Container strictly rendered for A4 Print / PDF export -->
    <div id="print-container">
        ${printPagesHtml}
    </div>

    <!-- Top Reader Header -->
    <header class="reader-header">
        <div class="header-left">
            <span class="doc-badge">Flipbook</span>
            <span class="doc-title">${docTitle}</span>
        </div>
        <div class="header-right">
            <button class="header-action-btn" id="header-toc-btn" title="Sommaire">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
                <span>Sommaire</span>
            </button>
        </div>
    </header>

    <!-- Sommaire (TOC) Modal -->
    <div id="toc-modal" onclick="this.style.display='none'">
        <div class="toc-content" onclick="event.stopPropagation()">
            <div class="toc-header">
                <h2>Sommaire</h2>
                <button class="toc-close" onclick="document.getElementById('toc-modal').style.display='none'">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                </button>
            </div>
            <div class="toc-body">
                ${tocHtml}
            </div>
        </div>
    </div>

    <!-- Flipbook Stage Container -->
    <div id="flipbook-container">
        <div id="flipbook">
            ${flipbookPagesHtml}
        </div>
    </div>

    <!-- Pinned Floating Dock Under Flipbook -->
    <nav class="reader-dock-wrapper">
        <div class="reader-dock">
            <button class="dock-btn" id="toc-btn" title="Sommaire">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
                <span class="dock-btn-text">Sommaire</span>
            </button>

            <div class="dock-divider"></div>

            <button class="dock-btn icon-only" id="prev-btn" title="Page précédente" aria-label="Précédent">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
            </button>

            <span class="dock-page-badge" id="page-num">1 / ${parsedPages.length}</span>

            <button class="dock-btn icon-only" id="next-btn" title="Page suivante" aria-label="Suivant">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
            </button>

            <div class="dock-divider"></div>

            <!-- Audio TTS Button -->
            <button class="dock-btn" id="audio-btn" title="Écouter le texte en audio">
                <svg id="audio-icon-play" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
                </svg>
                <svg id="audio-icon-stop" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="none" style="display:none;">
                    <rect x="6" y="6" width="12" height="12" rx="2"></rect>
                </svg>
                <span class="dock-btn-text" id="audio-btn-text">Audio</span>
            </button>

            <button class="dock-btn" id="fs-btn" title="Plein écran">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>
                <span class="dock-btn-text">Plein écran</span>
            </button>

            <button class="dock-btn" id="pdf-btn" title="Télécharger / Imprimer en PDF">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                <span class="dock-btn-text">PDF</span>
            </button>

            <div class="dock-divider"></div>

            <a href="${appSiteUrl}" target="_blank" rel="noopener noreferrer" class="dock-btn cta-btn" title="Créer ton flipbook sur Symplify">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>
                <span>Créer ton flipbook</span>
            </a>
        </div>
    </nav>

    <script>
        window.addEventListener('load', function() {
            setTimeout(function() {
                function computeFlipbookDimensions() {
                    const stage = document.getElementById('flipbook-container');
                    const w = stage ? stage.clientWidth : window.innerWidth;
                    const h = stage ? stage.clientHeight : window.innerHeight;
                    const isMobile = window.innerWidth < 640;
                    
                    const padX = isMobile ? 32 : 64;
                    const padY = isMobile ? 24 : 40;
                    const availW = Math.max(280, w - padX);
                    const availH = Math.max(392, h - padY);
                    const targetRatio = 800 / 1122;
                    
                    let pageHeight = availH;
                    let pageWidth = pageHeight * targetRatio;
                    const totalSpreadWidth = isMobile ? pageWidth : (pageWidth * 2);
                    
                    if (totalSpreadWidth > availW) {
                        pageWidth = isMobile ? availW : (availW / 2);
                        pageHeight = pageWidth / targetRatio;
                    }
                    
                    return {
                        width: Math.max(280, Math.floor(pageWidth)),
                        height: Math.max(392, Math.floor(pageHeight))
                    };
                }

                const initialDims = computeFlipbookDimensions();
                const container = document.getElementById('flipbook');
                window.pageFlip = new St.PageFlip(container, {
                    width: initialDims.width,
                    height: initialDims.height,
                    size: "stretch",
                    minWidth: 280,
                    maxWidth: 1200,
                    minHeight: 392,
                    maxHeight: 1683,
                    maxShadowOpacity: 0.3,
                    showCover: true,
                    mobileScrollSupport: true,
                    swipeDistance: 30,
                    flippingTime: 750,
                    useMouseEvents: true,
                    clickEventForward: true,
                    showPageCorners: true,
                    usePortrait: true
                });
                pageFlip.loadFromHTML(document.querySelectorAll('.page'));

                const pageNum = document.getElementById('page-num');
                pageFlip.on('flip', (e) => {
                    pageNum.textContent = (e.data + 1) + ' / ' + pageFlip.getPageCount();
                    if (isAudioPlaying) {
                        if (audioAdvanceTimeout) clearTimeout(audioAdvanceTimeout);
                        audioAdvanceTimeout = setTimeout(function() {
                            if (isAudioPlaying) {
                                speakCurrentPage();
                            }
                        }, 600);
                    }
                });

                function openTOC() {
                    document.getElementById('toc-modal').style.display = 'flex';
                }

                document.getElementById('toc-btn').addEventListener('click', openTOC);
                document.getElementById('header-toc-btn').addEventListener('click', openTOC);

                const flipPrev = () => {
                    if (isAudioPlaying) stopAudio();
                    pageFlip.flipPrev();
                };
                const flipNext = () => {
                    if (isAudioPlaying) stopAudio();
                    pageFlip.flipNext();
                };

                document.getElementById('prev-btn').addEventListener('click', flipPrev);
                document.getElementById('next-btn').addEventListener('click', flipNext);
                
                // Keyboard arrow support
                window.addEventListener('keydown', (e) => {
                    if (e.key === 'ArrowLeft') flipPrev();
                    if (e.key === 'ArrowRight') flipNext();
                    if (e.key === 'Escape') {
                        document.getElementById('toc-modal').style.display = 'none';
                        stopAudio();
                    }
                });

                document.getElementById('fs-btn').addEventListener('click', () => {
                    if (!document.fullscreenElement) {
                        document.documentElement.requestFullscreen().catch(() => {});
                    } else {
                        document.exitFullscreen().catch(() => {});
                    }
                });

                document.getElementById('pdf-btn').addEventListener('click', () => {
                    window.print();
                });

                // SEQUENTIAL AUDIO / TEXT-TO-SPEECH (TTS) Engine
                let isAudioPlaying = false;
                let audioAdvanceTimeout = null;
                let keepAliveInterval = null;
                let currentUtterance = null;
                let availableVoices = [];

                function loadVoices() {
                    if (window.speechSynthesis) {
                        availableVoices = window.speechSynthesis.getVoices() || [];
                    }
                }
                loadVoices();
                if (window.speechSynthesis && window.speechSynthesis.onvoiceschanged !== undefined) {
                    window.speechSynthesis.onvoiceschanged = loadVoices;
                }

                let activePageElsForTTS = [];
                function getPageText(pageIndex) {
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
                }
                
                function clearHighlight() {
                    if (window.CSS && CSS.highlights) {
                        CSS.highlights.delete('tts-word');
                    }
                }

                function cancelSpeaking() {
                    clearHighlight();
                    if (currentUtterance) {
                        currentUtterance.onend = null;
                        currentUtterance.onerror = null;
                        currentUtterance = null;
                    }
                    if (window.speechSynthesis) {
                        try { window.speechSynthesis.cancel(); } catch(e) {}
                    }
                }

                function speakCurrentPage() {
                    if (!window.speechSynthesis) {
                        alert("La synthèse vocale n'est pas supportée par ce navigateur.");
                        stopAudio();
                        return;
                    }
                    if (!isAudioPlaying) return;

                    if (audioAdvanceTimeout) {
                        clearTimeout(audioAdvanceTimeout);
                        audioAdvanceTimeout = null;
                    }

                    cancelSpeaking();

                    const currentIndex = pageFlip.getCurrentPageIndex();
                    let textToSpeak = getPageText(currentIndex);

                    if (!textToSpeak || !textToSpeak.trim()) {
                        textToSpeak = "Page " + (currentIndex + 1);
                    }

                    try {
                        const utterance = new SpeechSynthesisUtterance(textToSpeak);
                        currentUtterance = utterance;
                        utterance.lang = 'fr-FR';
                        utterance.rate = 0.95;
                        utterance.pitch = 1.0;
                        
                        utterance.onboundary = function(event) {
                            if (event.name === 'word') {
                                highlightWord(event.charIndex, event.charLength);
                            }
                        };

                        if (availableVoices.length === 0 && window.speechSynthesis.getVoices) {
                            availableVoices = window.speechSynthesis.getVoices() || [];
                        }

                        const frVoice = availableVoices.find(v => (v.lang && (v.lang.startsWith('fr') || v.lang.includes('FR'))));
                        if (frVoice) {
                            utterance.voice = frVoice;
                        }

                        utterance.onend = function() {
                            if (!isAudioPlaying || currentUtterance !== utterance) return;
                            currentUtterance = null;
                            const currentIdx = pageFlip.getCurrentPageIndex();
                            const totalPages = pageFlip.getPageCount();
                            const isDouble = window.innerWidth > 640;
                            const step = (isDouble && currentIdx > 0) ? 2 : 1;
                            const nextIdx = currentIdx + step;

                            if (nextIdx < totalPages) {
                                pageFlip.flip(nextIdx);
                                if (audioAdvanceTimeout) clearTimeout(audioAdvanceTimeout);
                                audioAdvanceTimeout = setTimeout(function() {
                                    if (isAudioPlaying) {
                                        speakCurrentPage();
                                    }
                                }, 1000);
                            } else {
                                stopAudio();
                            }
                        };

                        utterance.onerror = function(err) {
                            if (currentUtterance !== utterance) return;
                            if (err && (err.error === 'interrupted' || err.error === 'canceled')) {
                                return;
                            }
                            console.warn('TTS error on page:', err);
                            stopAudio();
                        };

                        if (keepAliveInterval) clearInterval(keepAliveInterval);
                        keepAliveInterval = setInterval(function() {
                            if (window.speechSynthesis && window.speechSynthesis.speaking && window.speechSynthesis.paused) {
                                window.speechSynthesis.resume();
                            }
                        }, 4000);

                        window.speechSynthesis.speak(utterance);
                    } catch (err) {
                        console.error("Speech Synthesis exception:", err);
                        stopAudio();
                    }
                }

                function startAudio() {
                    isAudioPlaying = true;
                    const btn = document.getElementById('audio-btn');
                    if (btn) {
                        btn.classList.add('audio-active');
                        document.getElementById('audio-icon-play').style.display = 'none';
                        document.getElementById('audio-icon-stop').style.display = 'block';
                        const txt = document.getElementById('audio-btn-text');
                        if (txt) txt.textContent = 'Arrêter';
                    }
                    if (window.speechSynthesis && window.speechSynthesis.paused) {
                        try { window.speechSynthesis.resume(); } catch(e) {}
                    }
                    speakCurrentPage();
                }

                function stopAudio() {
                    isAudioPlaying = false;
                    if (audioAdvanceTimeout) {
                        clearTimeout(audioAdvanceTimeout);
                        audioAdvanceTimeout = null;
                    }
                    if (keepAliveInterval) {
                        clearInterval(keepAliveInterval);
                        keepAliveInterval = null;
                    }
                    cancelSpeaking();
                    const btn = document.getElementById('audio-btn');
                    if (btn) {
                        btn.classList.remove('audio-active');
                        document.getElementById('audio-icon-play').style.display = 'block';
                        document.getElementById('audio-icon-stop').style.display = 'none';
                        const txt = document.getElementById('audio-btn-text');
                        if (txt) txt.textContent = 'Audio';
                    }
                }

                function toggleAudio() {
                    if (isAudioPlaying) {
                        stopAudio();
                    } else {
                        startAudio();
                    }
                }

                document.getElementById('audio-btn').addEventListener('click', toggleAudio);

                window.addEventListener('beforeunload', () => {
                    cancelSpeaking();
                });

                function updatePageScale() {
                    document.querySelectorAll('.page').forEach(function(pageEl) {
                        const scaler = pageEl.querySelector('.page-scaler');
                        if (scaler) {
                            const rect = pageEl.getBoundingClientRect();
                            if (rect.width > 0 && rect.height > 0) {
                                const scaleX = rect.width / 800;
                                const scaleY = rect.height / 1122;
                                scaler.style.transform = 'scale(' + scaleX + ',' + scaleY + ')';
                                scaler.style.transformOrigin = 'top left';
                                const pageNumEl = scaler.querySelector('.pagination-num');
                                if (pageNumEl) {
                                    pageNumEl.style.fontSize = Math.max(14, Math.min(20, 13 / Math.min(scaleX, scaleY))) + 'px';
                                }
                            }
                        }
                    });
                }

                function autoFitContent() {
                    document.querySelectorAll('.page-scaler').forEach(function(scaler) {
                        const textWrapper = scaler.querySelector('.text-wrapper');
                        const pageContent = scaler.querySelector('.page-content');
                        if (textWrapper && pageContent) {
                            textWrapper.style.transform = 'none';
                            textWrapper.style.width = '100%';
                            
                            // Measure available height from padding boundaries
                            const padTop = parseInt(pageContent.style.paddingTop) || 0;
                            const padBottom = parseInt(pageContent.style.paddingBottom) || 0;
                            const availableH = 1122 - padTop - padBottom - 10;
                            
                            const naturalHeight = textWrapper.scrollHeight;
                            
                            if (naturalHeight > availableH && availableH > 0) {
                                const targetScale = Math.max(0.4, availableH / naturalHeight);
                                textWrapper.style.transform = 'scale(' + targetScale + ')';
                                textWrapper.style.transformOrigin = 'top center';
                            }
                        }
                    });
                }

                function runFit() {
                    updatePageScale();
                    autoFitContent();
                }

                pageFlip.on('changeState', function(e) {
                    if (e.data === 'read') {
                        setTimeout(runFit, 50);
                    }
                });

                window.addEventListener('resize', runFit);
                
                if (document.fonts) {
                    document.fonts.ready.then(runFit);
                }
                
                window.addEventListener('load', runFit);
                
                document.querySelectorAll('.page-scaler img').forEach(function(img) {
                    if (img.complete) {
                        runFit();
                    } else {
                        img.addEventListener('load', runFit);
                    }
                });
                
                setTimeout(runFit, 100);
                setTimeout(runFit, 500);
                setTimeout(runFit, 1500);
                setTimeout(runFit, 3000);
            }, 300);
        });
    </script>
</body>
</html>`;
  };

  // 1. Native share of link (WhatsApp, Gmail, Messages, Telegram, etc.)
  const handleNativeShareLink = async () => {
    setIsSharingNative(true);
    if (navigator.share) {
      try {
        await navigator.share({
          title: docTitle,
          text: shareText,
          url: shareUrl
        });
        onClose();
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.warn('Native share error, link copied fallback:', err);
          handleCopyLink();
        }
      } finally {
        setIsSharingNative(false);
      }
    } else {
      setIsSharingNative(false);
      handleCopyLink();
    }
  };

  // 2. Native share of standalone HTML file to open in Chrome, Firefox, Edge, WPS Office, Files, etc.
  const handleNativeOpenWithApps = async () => {
    setIsSharingNative(true);
    try {
      const htmlContent = generateStandaloneHtml();
      const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
      const file = new File([blob], `${docTitle}.html`, { type: "text/html" });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: docTitle,
            text: `Ouvrir le Flipbook avec vos applications : ${docTitle}`,
            files: [file]
          });
          onClose();
          return;
        } catch (err: any) {
          if (err?.name === 'AbortError') return;
        }
      }
      // Fallback: download the HTML file directly so user can open with any browser/WPS
      saveAs(blob, `${docTitle}.html`);
      onClose();
    } catch (e) {
      console.error('Error sharing HTML file:', e);
      handleDownloadHtmlFile();
    } finally {
      setIsSharingNative(false);
    }
  };

  // 3. Direct open in browser new tab
  const handleOpenDirectlyInTab = () => {
    const htmlContent = generateStandaloneHtml();
    const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    onClose();
  };

  // 4. Download standalone HTML
  const handleDownloadHtmlFile = () => {
    const htmlContent = generateStandaloneHtml();
    const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
    saveAs(blob, `${docTitle}.html`);
    onClose();
  };

  // Copy link
  const handleCopyLink = () => {
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative text-white overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center">
              {mode === 'share' ? <Share2 size={20} /> : <BookOpen size={20} />}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100">
                {mode === 'share' ? "Partager le Flipbook" : "Ouvrir & Consulter le Flipbook"}
              </h2>
              <p className="text-xs text-slate-400">
                {mode === 'share' 
                  ? "Envoyez le document vers vos applications installées" 
                  : "Affichez le livre interactif dans vos navigateurs ou applications"}
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="py-4 space-y-4">
          
          {mode === 'share' ? (
            <>
              {/* Native System Share Trigger */}
              <button
                onClick={handleNativeShareLink}
                className="w-full flex items-center justify-between p-3.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 rounded-xl font-semibold text-sm shadow-lg shadow-blue-500/20 transition-all cursor-pointer active:scale-[0.98]"
              >
                <div className="flex items-center gap-3">
                  <Smartphone size={20} className="text-blue-200" />
                  <div className="text-left">
                    <div>Partager avec mes applications installées</div>
                    <div className="text-[11px] font-normal text-blue-100/80">WhatsApp, Gmail, Messages, Telegram, Drive...</div>
                  </div>
                </div>
                <Share2 size={18} className="text-blue-200" />
              </button>

              {/* Direct Quick Apps Grid */}
              <div className="grid grid-cols-3 gap-2">
                {/* WhatsApp */}
                <a
                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent(shareText + ' ' + shareUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center justify-center p-3 bg-slate-800/80 hover:bg-emerald-950/40 border border-slate-700/60 hover:border-emerald-500/50 rounded-xl text-center transition-all group"
                >
                  <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
                    <MessageCircle size={18} />
                  </div>
                  <span className="text-xs font-medium text-slate-200 group-hover:text-emerald-300">WhatsApp</span>
                </a>

                {/* Telegram */}
                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center justify-center p-3 bg-slate-800/80 hover:bg-sky-950/40 border border-slate-700/60 hover:border-sky-500/50 rounded-xl text-center transition-all group"
                >
                  <div className="w-8 h-8 rounded-full bg-sky-500/20 text-sky-400 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
                    <Send size={18} />
                  </div>
                  <span className="text-xs font-medium text-slate-200 group-hover:text-sky-300">Telegram</span>
                </a>

                {/* Email / Gmail */}
                <a
                  href={`mailto:?subject=${encodeURIComponent(docTitle)}&body=${encodeURIComponent(shareText + '\n\n' + shareUrl)}`}
                  className="flex flex-col items-center justify-center p-3 bg-slate-800/80 hover:bg-rose-950/40 border border-slate-700/60 hover:border-rose-500/50 rounded-xl text-center transition-all group"
                >
                  <div className="w-8 h-8 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
                    <Mail size={18} />
                  </div>
                  <span className="text-xs font-medium text-slate-200 group-hover:text-rose-300">Gmail / Email</span>
                </a>

                {/* Facebook */}
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center justify-center p-3 bg-slate-800/80 hover:bg-blue-950/40 border border-slate-700/60 hover:border-blue-500/50 rounded-xl text-center transition-all group"
                >
                  <div className="w-8 h-8 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
                    <Globe size={18} />
                  </div>
                  <span className="text-xs font-medium text-slate-200 group-hover:text-blue-300">Facebook</span>
                </a>

                {/* Twitter / X */}
                <a
                  href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center justify-center p-3 bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/60 hover:border-slate-500 rounded-xl text-center transition-all group"
                >
                  <div className="w-8 h-8 rounded-full bg-slate-700 text-slate-200 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform font-bold text-xs">
                    𝕏
                  </div>
                  <span className="text-xs font-medium text-slate-200">X (Twitter)</span>
                </a>

                {/* Direct Link */}
                <button
                  onClick={handleCopyLink}
                  className="flex flex-col items-center justify-center p-3 bg-slate-800/80 hover:bg-purple-950/40 border border-slate-700/60 hover:border-purple-500/50 rounded-xl text-center transition-all group cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
                    {copied ? <Check size={18} className="text-emerald-400" /> : <Copy size={18} />}
                  </div>
                  <span className="text-xs font-medium text-slate-200 group-hover:text-purple-300">
                    {copied ? "Copié !" : "Copier le lien"}
                  </span>
                </button>
              </div>

              {/* Direct Link Input Box */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 flex items-center justify-between gap-2">
                <input 
                  type="text" 
                  readOnly 
                  value={shareUrl} 
                  className="bg-transparent text-xs text-slate-300 flex-1 outline-none truncate font-mono select-all" 
                />
                <button 
                  onClick={handleCopyLink}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? "Lien copié !" : "Copier"}
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Open With Apps / Native Chooser */}
              <button
                onClick={handleNativeOpenWithApps}
                className="w-full flex items-center justify-between p-3.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 rounded-xl font-semibold text-sm shadow-lg shadow-blue-500/20 transition-all cursor-pointer active:scale-[0.98]"
              >
                <div className="flex items-center gap-3">
                  <Sparkles size={20} className="text-blue-200" />
                  <div className="text-left">
                    <div>Ouvrir avec vos applications installées</div>
                    <div className="text-[11px] font-normal text-blue-100/80">Chrome, WPS Office, Fichiers, Firefox, Edge, Safari...</div>
                  </div>
                </div>
                <ExternalLink size={18} className="text-blue-200" />
              </button>

              {/* Action Buttons */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={handleOpenDirectlyInTab}
                  className="flex items-center justify-center gap-2 p-3 bg-slate-800 hover:bg-slate-750 border border-slate-700/80 hover:border-slate-600 rounded-xl text-left transition-colors cursor-pointer"
                >
                  <Laptop size={18} className="text-sky-400 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-slate-200">Ouvrir dans le navigateur</div>
                    <div className="text-[10px] text-slate-400">Nouvel onglet plein écran</div>
                  </div>
                </button>

                <button
                  onClick={handleDownloadHtmlFile}
                  className="flex items-center justify-center gap-2 p-3 bg-slate-800 hover:bg-slate-750 border border-slate-700/80 hover:border-slate-600 rounded-xl text-left transition-colors cursor-pointer"
                >
                  <Download size={18} className="text-emerald-400 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-slate-200">Télécharger le fichier</div>
                    <div className="text-[10px] text-slate-400">Format .html autonome</div>
                  </div>
                </button>
              </div>

              {/* Supported apps info badges */}
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="text-[11px] font-semibold text-slate-400 mb-2 uppercase tracking-wider">
                  Logiciels & Applications compatibles
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <span className="px-2 py-0.5 bg-blue-500/10 border border-blue-500/20 text-blue-300 text-[11px] rounded-md">Google Chrome</span>
                  <span className="px-2 py-0.5 bg-orange-500/10 border border-orange-500/20 text-orange-300 text-[11px] rounded-md">Firefox</span>
                  <span className="px-2 py-0.5 bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 text-[11px] rounded-md">Microsoft Edge</span>
                  <span className="px-2 py-0.5 bg-sky-500/10 border border-sky-500/20 text-sky-300 text-[11px] rounded-md">Safari</span>
                  <span className="px-2 py-0.5 bg-rose-500/10 border border-rose-500/20 text-rose-300 text-[11px] rounded-md">WPS Office</span>
                  <span className="px-2 py-0.5 bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-[11px] rounded-md">Gestionnaire de fichiers</span>
                </div>
              </div>
            </>
          )}

        </div>

      </div>
    </div>
  );
};
