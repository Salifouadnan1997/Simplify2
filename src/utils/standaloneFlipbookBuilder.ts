import { SmartDocument } from '../types';
import {
  getDocumentInlineStylesCssString,
  getPagePadding,
  cleanAndEnforceHtmlStyles,
  GLOBAL_DOCUMENT_TYPOGRAPHY_CSS,
} from '../utils';
import { renderElementsForPDF } from './renderElements';
import {
  cleanTextForTts,
  detectDocumentPrimaryLatinLanguage,
  detectPageReadingLanguage,
  extractPageTextForTts,
  extractStructuredPageBlocksForTts,
} from './ttsSanitizer';
import {
  getSavedVoicePreference,
  synthesizeWithVoice,
  type ProfessionalReadingStyleId,
} from '../services/voiceLibraryClient';
import pageFlipBrowserRaw from 'page-flip/dist/js/page-flip.browser.js?raw';

export interface EmbeddedPageAudioEntry {
  audioBase64: string;
  mimeType: string;
}

export interface StandaloneFlipbookOptions {
  doc: SmartDocument;
  parsedPages: string[];
  hasWatermark?: boolean;
  shareFlipbookId?: string;
  customStyles?: string;
  /** Optional explicit cover HTML to prepend if parsedPages does not already include it */
  prependCoverHtml?: string;
  /** Optional pre-synthesized audio per page index (0-based in effectivePages) for 100% offline exact-voice playback */
  embeddedPageAudio?: Record<number, EmbeddedPageAudioEntry>;
  /** Voice ID selected in the app (preserved inside downloaded Flipbook) */
  selectedVoiceId?: string;
  /** Reading style selected in the app (preserved inside downloaded Flipbook) */
  selectedReadingStyle?: ProfessionalReadingStyleId;
  /** Reading speed selected in the app */
  readingSpeed?: number;
  /** Explicit target language code of the document */
  targetLangCode?: string;
}

export interface PrepareStandaloneFlipbookWithAudioOptions extends StandaloneFlipbookOptions {
  signal?: AbortSignal;
  onAudioProgress?: (completed: number, total: number) => void;
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function extractHeadingFromPageHtml(pageHtml: string): { text: string; level: number } | null {
  try {
    if (typeof DOMParser !== 'undefined') {
      const parser = new DOMParser();
      const htmlDoc = parser.parseFromString(pageHtml, 'text/html');
      const heading = htmlDoc.querySelector('h1, h2, h3, h4, b, strong');
      if (heading) {
        const text = heading.textContent?.trim();
        if (text && text.length > 1 && text.length < 80) {
          const tag = heading.tagName.toLowerCase();
          return { text, level: tag === 'h1' ? 1 : 2 };
        }
      }
    }
  } catch {
    // Fallback regex below
  }
  const match = pageHtml.match(/<(h1|h2|h3|h4|b|strong)[^>]*>([\s\S]*?)<\/\1>/i);
  if (match) {
    const cleaned = match[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (cleaned.length > 1 && cleaned.length < 80) {
      return { text: cleaned, level: match[1].toLowerCase() === 'h1' ? 1 : 2 };
    }
  }
  return null;
}

function computeEffectivePagesAndCoverOffset(
  doc: SmartDocument,
  inputPages: string[],
  prependCoverHtml?: string
): { effectivePages: string[]; hasCoverOffset: boolean } {
  const effectivePages: string[] = prependCoverHtml
    ? [prependCoverHtml, ...inputPages]
    : [...inputPages];

  const hasCoverOffset =
    Boolean(prependCoverHtml) ||
    (Boolean(doc.coverImage) &&
      effectivePages.length > 0 &&
      (effectivePages[0].includes('data-cover') ||
        effectivePages[0].includes('cover-page-wrapper') ||
        effectivePages[0].includes('light-cover')));

  return { effectivePages, hasCoverOffset };
}

function resolvePageSpeakableText(
  doc: SmartDocument,
  pageHtml: string,
  index: number,
  hasCoverOffset: boolean
): string {
  if (pageHtml && pageHtml.includes('Fin du document')) return '';
  const rawIdx = hasCoverOffset ? index - 1 : index;
  let pageTtsText =
    rawIdx >= 0
      ? cleanTextForTts(extractPageTextForTts(doc, rawIdx))
      : cleanTextForTts([doc.title, doc.coverSubtitle].filter(Boolean).join('. '));
  if (!pageTtsText && pageHtml) {
    pageTtsText = cleanTextForTts(
      String(pageHtml)
        .replace(/<br\s*\/?>/gi, '. ')
        .replace(/<\/(h[1-6]|p|div|li|tr)>/gi, '. ')
        .replace(/<[^>]+>/g, ' ')
    );
  }
  return pageTtsText.trim();
}

/**
 * Builds a 100% self-contained standalone Flipbook HTML with pre-synthesized audio embedded
 * for every page using the EXACT voice, reading style, and translated language chosen in the app.
 * Works offline, in Android Downloads, Chrome, Firefox, Edge, Safari, and WPS Office — with
 * zero wrong-language browser TTS fallback and full word-by-word highlighting preserved!
 */
export async function prepareStandaloneFlipbookWithAudio(
  options: PrepareStandaloneFlipbookWithAudioOptions
): Promise<string> {
  const { doc, parsedPages, prependCoverHtml, signal, onAudioProgress } = options;
  const savedPref = getSavedVoicePreference();
  const resolvedVoiceId = (options.selectedVoiceId || savedPref.voiceId || 'basic-female-1').trim();
  const resolvedReadingStyle: ProfessionalReadingStyleId =
    options.selectedReadingStyle || savedPref.readingStyle || 'narration';

  const { effectivePages, hasCoverOffset } = computeEffectivePagesAndCoverOffset(
    doc,
    parsedPages,
    prependCoverHtml
  );

  const allDocPlainText = effectivePages
    .map((p) => String(p || '').replace(/<[^>]+>/g, ' '))
    .join(' ');
  const docPrimaryLatinLang = detectDocumentPrimaryLatinLanguage(doc);
  const resolvedDocLang = (
    options.targetLangCode ||
    detectPageReadingLanguage(allDocPlainText, docPrimaryLatinLang) ||
    docPrimaryLatinLang ||
    'fr'
  )
    .toLowerCase()
    .split(/[-_]/)[0];

  const MAX_EMBEDDED_PAGES = 60;
  const jobs: Array<{ pageIndex: number; text: string; langCode: string }> = [];

  for (let idx = 0; idx < Math.min(effectivePages.length, MAX_EMBEDDED_PAGES); idx++) {
    const text = resolvePageSpeakableText(doc, effectivePages[idx], idx, hasCoverOffset);
    if (!text) continue;
    // On cover page or short headings, lock to resolvedDocLang so cover never switches language
    const pageLang =
      options.targetLangCode ||
      (idx === 0 && hasCoverOffset
        ? resolvedDocLang
        : detectPageReadingLanguage(text, resolvedDocLang) || resolvedDocLang);
    jobs.push({
      pageIndex: idx,
      text: text.slice(0, 6000),
      langCode: pageLang.toLowerCase().split(/[-_]/)[0],
    });
  }

  const embeddedPageAudio: Record<number, EmbeddedPageAudioEntry> = {
    ...(options.embeddedPageAudio || {}),
  };

  let completed = 0;
  const total = jobs.length;
  onAudioProgress?.(0, total);

  if (total > 0 && !signal?.aborted) {
    let cursor = 0;
    let stopDueToBillingOrAuth = false;
    const CONCURRENCY = 3;

    const worker = async () => {
      while (!signal?.aborted && !stopDueToBillingOrAuth) {
        const jobIdx = cursor++;
        if (jobIdx >= jobs.length) return;
        const job = jobs[jobIdx];

        if (embeddedPageAudio[job.pageIndex]?.audioBase64) {
          completed++;
          onAudioProgress?.(completed, total);
          continue;
        }

        try {
          const res = await synthesizeWithVoice({
            voiceId: resolvedVoiceId,
            text: job.text,
            langCode: job.langCode,
            readingStyle: resolvedReadingStyle,
            speed: 1.0,
            compactAudio: true,
            userConfirmedPaid: !resolvedVoiceId.startsWith('basic-'),
            useSegmentCache: true,
            documentId: doc.id || doc.title || 'flipbook',
            segmentIndex: job.pageIndex,
            signal,
          });

          if (res.success && res.audioBase64) {
            embeddedPageAudio[job.pageIndex] = {
              audioBase64: res.audioBase64,
              mimeType: res.mimeType || 'audio/mpeg',
            };
          } else if (
            res.code === 'INSUFFICIENT_CREDITS' ||
            res.code === 'AUTH_REQUIRED_FOR_PRO_VOICE' ||
            res.code === 'VOICE_BASIC_LANG_UNSUPPORTED'
          ) {
            stopDueToBillingOrAuth = true;
          }
        } catch (err: any) {
          if (err?.name === 'AbortError' || signal?.aborted) return;
        }

        completed++;
        onAudioProgress?.(completed, total);
      }
    };

    const workers = Array.from({ length: Math.min(CONCURRENCY, total) }, () => worker());
    await Promise.all(workers);
  }

  return buildStandaloneFlipbookHtml({
    ...options,
    embeddedPageAudio,
    selectedVoiceId: resolvedVoiceId,
    selectedReadingStyle: resolvedReadingStyle,
    targetLangCode: resolvedDocLang,
  });
}

export function buildStandaloneFlipbookHtml(options: StandaloneFlipbookOptions): string {
  const {
    doc,
    parsedPages: inputPages,
    hasWatermark = false,
    shareFlipbookId,
    customStyles = '',
    prependCoverHtml,
    embeddedPageAudio,
    selectedVoiceId,
    selectedReadingStyle,
    readingSpeed,
    targetLangCode,
  } = options;

  const docTitleRaw = doc.title || 'Mon Flipbook';
  const safeDocTitle = escapeHtml(docTitleRaw);
  const alignment = doc.styleSettings?.alignment || 'left';
  const reactionTargetId = String(shareFlipbookId || doc.id || '').trim();

  const effectivePages: string[] = prependCoverHtml
    ? [prependCoverHtml, ...inputPages]
    : [...inputPages];

  const hasCoverOffset =
    Boolean(prependCoverHtml) ||
    (Boolean(doc.coverImage) &&
      effectivePages.length > 0 &&
      (effectivePages[0].includes('data-cover') ||
        effectivePages[0].includes('cover-page-wrapper') ||
        effectivePages[0].includes('light-cover')));

  // Build Table of Contents
  const tocItems: { level: number; title: string; page: number }[] = [];
  effectivePages.forEach((pageContent, idx) => {
    const displayNum = idx + 1;
    const isCover =
      idx === 0 &&
      (pageContent.includes('data-cover') ||
        pageContent.includes('cover-page-wrapper') ||
        pageContent.includes('light-cover') ||
        Boolean(doc.coverImage));

    let title = '';
    let level = 1;
    if (isCover) {
      title = `Page ${displayNum} - Couverture`;
    } else {
      const heading = extractHeadingFromPageHtml(pageContent);
      if (heading) {
        level = heading.level;
        title = `Page ${displayNum} : ${heading.text}`;
      } else {
        title = `Page ${displayNum}`;
      }
    }
    tocItems.push({ level, title, page: idx });
  });

  const tocHtml =
    tocItems.length > 0
      ? tocItems
          .map(
            (item) => `
            <div class="toc-item" data-toc-page="${item.page}">
              <span class="toc-title ${item.level === 1 ? 'level-1' : 'level-2'}">${escapeHtml(item.title)}</span>
              <div class="toc-dots"></div>
              <span class="toc-page">${item.page + 1}</span>
            </div>`
          )
          .join('')
      : '<p style="text-align:center; color:#64748b; padding: 20px;">Aucun titre trouvé dans le document.</p>';

  let flipbookPagesHtml = '';
  let printPagesHtml = '';

  effectivePages.forEach((pageContent, index) => {
    const rawPad = doc.styleSettings
      ? getPagePadding(doc.styleSettings, false)
      : {
          paddingLeft: '42px',
          paddingRight: '42px',
          paddingTop: '32px',
          paddingBottom: '64px',
        };
    const shiftUpPixels = 32;
    const padTopPx = Math.max(8, (parseInt(rawPad.paddingTop, 10) || 32) - shiftUpPixels);
    const padBottomPx = parseInt(rawPad.paddingBottom, 10) || 64;
    const padLeftPx = parseInt(rawPad.paddingLeft, 10) || 42;
    const padRightPx = parseInt(rawPad.paddingRight, 10) || 42;
    const inlineStylesStr = getDocumentInlineStylesCssString(doc.styleSettings);

    let contentStr = cleanAndEnforceHtmlStyles(pageContent);
    const isActualCover =
      contentStr.includes('data-cover') ||
      contentStr.includes('cover-page-wrapper') ||
      contentStr.includes('light-cover') ||
      contentStr.includes('Fin du document');

    if (isActualCover) {
      contentStr = contentStr
        .replace(/height:\s*1122px;?/g, 'height: 100%;')
        .replace(/min-height:\s*1122px;?/g, 'min-height: 100%;');
    }

    const rawIdx = hasCoverOffset ? index - 1 : index;
    const elementsHtml =
      doc.elements && rawIdx >= 0 ? renderElementsForPDF(doc.elements, rawIdx) : '';
    const pageSigs =
      doc.signatures && rawIdx >= 0
        ? doc.signatures.filter((s) => Number(s.pageIndex) === Number(rawIdx))
        : [];
    const sigsHtml = pageSigs
      .map((sig) => {
        const rotation = sig.rotation || 0;
        const safeOwner = sig.ownerName ? escapeHtml(sig.ownerName) : '';
        return `<div class="signature-stamp" style="position: absolute; left: ${sig.x}%; top: ${sig.y}%; width: ${sig.width}px; height: ${sig.height}px; z-index: 25; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; background: transparent;">
          <img src="${sig.image}" style="max-width:100%; max-height:100%; width: auto; height: auto; object-fit: contain; transform: rotate(${rotation}deg); background: transparent;" />
          ${safeOwner ? `<div style="margin-top: -2px; font-family: 'Caveat', cursive; font-size: ${sig.ownerNameFontSize || 24}px; font-weight: ${sig.ownerNameFontWeight || 700}; color: #1e3a8a; text-align: center; line-height: 1;">${safeOwner}</div>` : ''}
        </div>`;
      })
      .join('');

    const pageTtsBlocks =
      rawIdx >= 0
        ? extractStructuredPageBlocksForTts(doc, rawIdx)
        : [
            ...(doc.title ? [{ role: 'title' as const, text: cleanTextForTts(doc.title) }] : []),
            ...(doc.coverSubtitle ? [{ role: 'subtitle' as const, text: cleanTextForTts(doc.coverSubtitle) }] : []),
          ].filter((b) => Boolean(b.text));

    const pageTtsText =
      rawIdx >= 0
        ? cleanTextForTts(extractPageTextForTts(doc, rawIdx))
        : cleanTextForTts([doc.title, doc.coverSubtitle].filter(Boolean).join('. '));

    const watermarkMarkup = hasWatermark
      ? `<div style="position: absolute; inset: 0; pointer-events: none; z-index: 50; display: flex; align-items: center; justify-content: center; overflow: hidden; opacity: 0.05; transform: rotate(-45deg);">
          <div style="font-size: 150px; font-weight: 800; color: #000; white-space: nowrap;">SIMPLIFY</div>
        </div>`
      : '';

    flipbookPagesHtml += `
      <div class="page${index === 0 ? ' is-active' : ''}" data-page-index="${index}" data-density="soft" data-tts-text="${encodeURIComponent(pageTtsText)}" data-tts-blocks="${encodeURIComponent(JSON.stringify(pageTtsBlocks))}" style="background-color: ${isActualCover ? '#ffffff' : '#ffffff'};">
        <div class="page-scaler" style="width: 800px; height: 1122px; position: absolute; top: 0; left: 0; overflow: hidden; transform-origin: top left; background-color: #ffffff;">
          ${
            isActualCover
              ? `<div style="position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; background-color: #ffffff;">
                  ${contentStr}
                </div>`
              : `<div class="page-content" style="width: 100%; height: 100%; padding-top: ${padTopPx}px; padding-bottom: ${padBottomPx}px; padding-left: ${padLeftPx}px; padding-right: ${padRightPx}px; box-sizing: border-box; display: flex; flex-direction: column; background-color: #ffffff; position: absolute; inset: 0; z-index: 1;">
                  <div style="width: 100%; height: 100%; flex: 1; min-height: 0; overflow: hidden; position: relative; background-color: #ffffff;">
                    <div class="document-page-content text-wrapper" style="box-sizing: border-box; margin: 0; padding: 0; display: block; white-space: pre-wrap; word-break: break-word; overflow-wrap: break-word; text-align: ${alignment}; width: 100%; color: #1e293b; background-color: #ffffff; ${inlineStylesStr}">
                      ${contentStr}
                    </div>
                  </div>
                </div>
                <div class="pagination-num" style="position: absolute; left: 0; right: 0; bottom: 16px; text-align: center; color: #94a3b8; font-weight: 500; letter-spacing: 0.1em; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; pointer-events: none; font-size: 13px; z-index: 2;">
                  - ${index + 1} -
                </div>`
          }
          ${
            elementsHtml || sigsHtml
              ? `<div style="position: absolute; top: 0; left: 0; width: 800px; height: 1122px; pointer-events: none; z-index: 30; overflow: hidden;">
                  ${elementsHtml}
                  ${sigsHtml}
                </div>`
              : ''
          }
          ${watermarkMarkup}
        </div>
      </div>`;

    if (!contentStr.includes('Fin du document')) {
      printPagesHtml += `
        <div class="print-page-item" style="position: relative; width: 800px; height: 1122px; overflow: hidden; background-color: #ffffff;">
          ${
            isActualCover
              ? `<div style="width: 100%; height: 100%; position: relative; overflow: hidden; background-color: #ffffff; z-index: 1;">
                  ${contentStr}
                </div>`
              : `<div style="width: 100%; height: 100%; padding-top: ${padTopPx}px; padding-bottom: ${padBottomPx}px; padding-left: ${padLeftPx}px; padding-right: ${padRightPx}px; box-sizing: border-box; display: flex; flex-direction: column; position: relative; background-color: #ffffff; z-index: 1;">
                  <div style="width: 100%; flex: 1; min-height: 0; overflow: hidden; position: relative;">
                    <div class="document-page-content" style="box-sizing: border-box; margin: 0; padding: 0; display: block; white-space: pre-wrap; word-break: break-word; overflow-wrap: break-word; text-align: ${alignment}; width: 100%; color: #1e293b; ${inlineStylesStr}">
                      ${contentStr}
                    </div>
                  </div>
                  <div style="position: absolute; bottom: 16px; left: 0; right: 0; text-align: center; color: #94a3b8; font-size: 13px; font-family: monospace; font-weight: 500; letter-spacing: 0.1em; z-index: 2;">
                    - ${index + 1} -
                  </div>
                </div>`
          }
          ${
            elementsHtml || sigsHtml
              ? `<div style="position: absolute; top: 0; left: 0; width: 800px; height: 1122px; pointer-events: none; z-index: 30; overflow: hidden;">
                  ${elementsHtml}
                  ${sigsHtml}
                </div>`
              : ''
          }
          ${watermarkMarkup}
        </div>`;
    }
  });

  const appSiteUrl =
    typeof window !== 'undefined' &&
    window.location &&
    window.location.origin &&
    !window.location.origin.includes('blob') &&
    !window.location.origin.includes('null') &&
    window.location.protocol.startsWith('http')
      ? window.location.origin
      : 'https://ais-pre-eepycirswf4cyqa2742d5w-559040588642.europe-west2.run.app';

  const safeAppSiteUrl = escapeHtml(appSiteUrl);
  const safeReactionTargetIdJson = JSON.stringify(reactionTargetId);
  const safeAppSiteUrlJson = JSON.stringify(appSiteUrl);
  const allDocPlainText = effectivePages
    .map((p) => String(p || '').replace(/<[^>]+>/g, ' '))
    .join(' ');
  const docArabicCharCount = (allDocPlainText.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) || []).length;
  const docLatinCharCount = (allDocPlainText.match(/[A-Za-z\u00C0-\u024F]/g) || []).length;
  const docPrimaryIsArabic = docArabicCharCount > docLatinCharCount && docArabicCharCount >= 12;
  const detectedLatinLang = detectDocumentPrimaryLatinLanguage(doc);
  const docPrimaryLatinLang = (
    targetLangCode ||
    (docPrimaryIsArabic ? 'ar' : detectPageReadingLanguage(allDocPlainText, detectedLatinLang)) ||
    detectedLatinLang ||
    'fr'
  )
    .toLowerCase()
    .split(/[-_]/)[0];
  const safeDocPrimaryLatinLangJson = JSON.stringify(docPrimaryLatinLang);
  const safeSelectedVoiceIdJson = JSON.stringify((selectedVoiceId || 'basic-female-1').trim());
  const safeSelectedReadingStyleJson = JSON.stringify((selectedReadingStyle || 'narration').trim());
  const normalizedInitialSpeed =
    typeof readingSpeed === 'number' && Number.isFinite(readingSpeed) && readingSpeed >= 0.5 && readingSpeed <= 2.5
      ? readingSpeed
      : 1;
  const safeInitialSpeedJson = JSON.stringify(normalizedInitialSpeed);
  const compactEmbeddedMap: Record<string, { a: string; m: string }> = {};
  if (embeddedPageAudio && typeof embeddedPageAudio === 'object') {
    Object.keys(embeddedPageAudio).forEach((k) => {
      const entry = embeddedPageAudio[Number(k)];
      if (entry && entry.audioBase64) {
        compactEmbeddedMap[String(k)] = {
          a: entry.audioBase64,
          m: entry.mimeType || 'audio/mpeg',
        };
      }
    });
  }
  const safeEmbeddedPageAudioJson = JSON.stringify(compactEmbeddedMap).replace(/<\/script/gi, '<\\/script');
  const safeStorageKeyJson = JSON.stringify(
    (reactionTargetId || docTitleRaw || 'flipbook')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .slice(0, 64)
  );
  const safeInlinePageFlipJs = String(pageFlipBrowserRaw || '').replace(/<\/script/gi, '<\\/script');

  return `<!DOCTYPE html>
<html lang="${escapeHtml(docPrimaryLatinLang)}" dir="ltr">
<head>
    <meta charset="utf-8">
    <title>${safeDocTitle}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;700&family=Montserrat:wght@400;600;800&family=Space+Grotesk:wght@400;700&family=JetBrains+Mono:wght@400;700&family=Playfair+Display:ital,wght@0,400;0,700;1,400&family=Lora:ital,wght@0,400;0,700&family=Caveat:wght@400;700&display=swap" rel="stylesheet">
    ${customStyles}
    <style>
        ::highlight(tts-word) {
            background-color: rgba(34, 197, 94, 0.4);
            border-bottom: 2px solid #22c55e;
            color: inherit;
        }
        mark.reader-user-highlight {
            background-color: rgba(250, 204, 21, 0.58);
            color: inherit;
            border-radius: 3px;
            padding: 0 2px;
            cursor: pointer;
        }
        body.highlight-mode .document-page-content,
        body.highlight-mode .document-page-content * {
            user-select: text !important;
            -webkit-user-select: text !important;
            cursor: text !important;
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
            padding: 0 14px;
            background: linear-gradient(to bottom, rgba(15, 23, 42, 0.9) 0%, rgba(15, 23, 42, 0) 100%);
            z-index: 950;
            pointer-events: none;
        }
        .header-left {
            display: flex;
            align-items: center;
            gap: 8px;
            pointer-events: auto;
            max-width: 68%;
            min-width: 0;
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
            flex-shrink: 0;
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
            flex-shrink: 0;
        }
        .header-action-btn {
            background: rgba(15, 23, 42, 0.72);
            border: 1px solid rgba(255, 255, 255, 0.14);
            color: #e2e8f0;
            padding: 6px 12px;
            border-radius: 8px;
            cursor: pointer;
            font-size: 13px;
            font-weight: 500;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            transition: background 0.2s, border-color 0.2s;
        }
        .header-action-btn:hover {
            background: rgba(30, 41, 59, 0.92);
            color: #ffffff;
            border-color: rgba(255, 255, 255, 0.28);
        }

        /* Flipbook Stage (isolated above slim detached dock with clear gap) */
        #flipbook-container {
            position: absolute;
            top: 44px;
            bottom: 58px;
            left: 0;
            right: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 6px;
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
        #flipbook.stf-ready {
            display: block;
            width: auto;
            height: auto;
        }
        .stf__parent {
            margin: 0 auto !important;
        }

        /* Self-contained Native Reader Mode (WPS Office / Offline / Fallback) */
        #flipbook.native-reader {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 2px;
            width: 100%;
            height: 100%;
            touch-action: pan-y;
        }
        #flipbook.native-reader .page {
            display: none !important;
            position: relative !important;
            overflow: hidden !important;
            background: #ffffff !important;
            border-radius: 4px;
            box-shadow: 0 14px 38px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(15, 23, 42, 0.15);
            flex-shrink: 0;
            opacity: 1 !important;
        }
        #flipbook.native-reader .page.is-active {
            display: block !important;
        }
        #flipbook.native-reader.anim-next .page.is-active {
            animation: pageSlideNext 0.26s cubic-bezier(0.22, 1, 0.36, 1);
        }
        #flipbook.native-reader.anim-prev .page.is-active {
            animation: pageSlidePrev 0.26s cubic-bezier(0.22, 1, 0.36, 1);
        }
        @keyframes pageSlideNext {
            from { opacity: 0.35; transform: translateX(26px) scale(0.985); }
            to { opacity: 1; transform: translateX(0) scale(1); }
        }
        @keyframes pageSlidePrev {
            from { opacity: 0.35; transform: translateX(-26px) scale(0.985); }
            to { opacity: 1; transform: translateX(0) scale(1); }
        }

        /* Pure-CSS Responsive Multi-Page Fallback (when WPS Office / restricted viewer blocks JavaScript) */
        #flipbook:not(.stf-ready):not(.native-reader) {
            display: block !important;
            width: 100% !important;
            height: 100% !important;
            overflow-y: auto !important;
            overflow-x: hidden !important;
            -webkit-overflow-scrolling: touch;
            padding: 6px 6px 24px 6px;
        }
        #flipbook:not(.stf-ready):not(.native-reader) .page {
            display: block !important;
            position: relative !important;
            width: 100% !important;
            max-width: 720px;
            height: auto !important;
            min-height: 220px;
            margin: 0 auto 14px auto;
            overflow: hidden;
            background: #ffffff !important;
            border-radius: 8px;
            box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
        }
        #flipbook:not(.stf-ready):not(.native-reader) .page-scaler {
            position: relative !important;
            top: auto !important;
            left: auto !important;
            width: 100% !important;
            height: auto !important;
            transform: none !important;
            overflow: visible !important;
        }
        #flipbook:not(.stf-ready):not(.native-reader) .page-content {
            position: relative !important;
            inset: auto !important;
            width: 100% !important;
            height: auto !important;
            padding: 20px 18px 36px 18px !important;
        }
        #flipbook:not(.stf-ready):not(.native-reader) .document-page-content {
            width: 100% !important;
            max-width: 100% !important;
            font-size: 15px !important;
            line-height: 1.65 !important;
            word-break: break-word !important;
            overflow-wrap: anywhere !important;
        }
        .nojs-notice {
            background: rgba(30, 58, 138, 0.92);
            color: #e0f2fe;
            border: 1px solid rgba(147, 197, 253, 0.4);
            border-radius: 10px;
            padding: 8px 12px;
            margin: 0 auto 12px auto;
            max-width: 720px;
            font-size: 12px;
            line-height: 1.45;
            text-align: center;
        }
        #flipbook.stf-ready .nojs-notice,
        #flipbook.native-reader .nojs-notice {
            display: none !important;
        }

        /* Live TTS Word & Sentence Highlighting */
        ::highlight(tts-sentence) {
            background-color: rgba(254, 240, 138, 0.58);
            color: inherit;
        }
        ::highlight(tts-word) {
            background-color: #facc15;
            color: #0f172a;
        }
        mark.tts-active-word {
            background-color: #facc15;
            color: #0f172a;
            border-radius: 3px;
            padding: 0 2px;
            box-shadow: 0 1px 0 rgba(202, 138, 4, 0.8);
        }

        /* Slim Detached Bottom Dock (separated below page with clean gap) */
        .reader-dock-wrapper {
            position: fixed;
            bottom: 6px;
            left: 0;
            right: 0;
            display: flex;
            justify-content: center;
            align-items: center;
            z-index: 1000;
            pointer-events: none;
            padding: 0 10px;
            padding-bottom: max(2px, env(safe-area-inset-bottom));
        }
        .reader-dock {
            pointer-events: auto;
            background: rgba(15, 23, 42, 0.95);
            border: 1px solid rgba(255, 255, 255, 0.16);
            box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(0, 0, 0, 0.3);
            border-radius: 14px;
            padding: 4px 8px;
            display: flex;
            align-items: center;
            gap: 3px;
            max-width: 100%;
            overflow-x: auto;
            overflow-y: hidden;
            -webkit-overflow-scrolling: touch;
            scrollbar-width: none;
            -ms-overflow-style: none;
        }
        .reader-dock::-webkit-scrollbar { display: none; }
        .dock-btn {
            background: rgba(255, 255, 255, 0.08);
            border: 1px solid rgba(255, 255, 255, 0.1);
            color: #e2e8f0;
            padding: 4px 8px;
            min-height: 28px;
            border-radius: 9px;
            cursor: pointer;
            font-weight: 500;
            font-size: 12px;
            display: inline-flex;
            align-items: center;
            gap: 4px;
            transition: background 0.18s, border-color 0.18s, transform 0.12s;
            text-decoration: none;
            white-space: nowrap;
            user-select: none;
            flex-shrink: 0;
        }
        .dock-btn:hover {
            background: rgba(255, 255, 255, 0.18);
            color: #ffffff;
            border-color: rgba(255, 255, 255, 0.25);
        }
        .dock-btn:active { transform: scale(0.95); }
        .dock-btn.icon-only { padding: 4px 7px; }
        .dock-btn.audio-active {
            background: rgba(16, 185, 129, 0.26) !important;
            border-color: rgba(52, 211, 153, 0.65) !important;
            color: #34d399 !important;
        }
        .dock-btn.bookmark-active {
            background: rgba(245, 158, 11, 0.28) !important;
            border-color: rgba(251, 191, 36, 0.72) !important;
            color: #fcd34d !important;
        }
        .dock-btn.highlight-active {
            background: rgba(250, 204, 21, 0.34) !important;
            border-color: rgba(250, 204, 21, 0.85) !important;
            color: #fef08a !important;
        }
        .dock-btn.react-like-active {
            background: rgba(16, 185, 129, 0.25) !important;
            border-color: rgba(52, 211, 153, 0.6) !important;
            color: #6ee7b7 !important;
        }
        .dock-btn.react-dislike-active {
            background: rgba(244, 63, 94, 0.25) !important;
            border-color: rgba(251, 113, 133, 0.6) !important;
            color: #fda4af !important;
        }
        .dock-divider {
            width: 1px;
            height: 16px;
            background: rgba(255, 255, 255, 0.15);
            margin: 0 3px;
            flex-shrink: 0;
        }
        .dock-page-badge {
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            font-size: 12px;
            font-weight: 600;
            color: #cbd5e1;
            padding: 0 6px;
            white-space: nowrap;
            user-select: none;
            flex-shrink: 0;
        }
        .cta-btn {
            background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%) !important;
            color: #ffffff !important;
            border: 1px solid rgba(255, 255, 255, 0.25) !important;
            font-weight: 600 !important;
            padding: 6px 13px !important;
        }

        /* Reader Toast */
        #reader-toast {
            position: fixed;
            bottom: 84px;
            left: 50%;
            transform: translateX(-50%);
            background: rgba(15, 23, 42, 0.94);
            color: #f8fafc;
            border: 1px solid rgba(255,255,255,0.18);
            border-radius: 12px;
            padding: 8px 14px;
            font-size: 12px;
            font-weight: 500;
            z-index: 1200;
            display: none;
            max-width: 90vw;
            text-align: center;
            box-shadow: 0 10px 30px rgba(0,0,0,0.45);
        }

        @media (max-width: 640px) {
            .dock-btn-text { display: none; }
            .reader-dock-wrapper {
                bottom: 5px;
                padding-bottom: max(2px, env(safe-area-inset-bottom));
            }
            #flipbook-container {
                top: 42px;
                bottom: 54px;
                padding: 4px;
            }
        }

        /* TOC Modal */
        #toc-modal {
            display: none;
            position: fixed;
            inset: 0;
            background: rgba(15, 23, 42, 0.72);
            z-index: 1500;
            align-items: center;
            justify-content: center;
            padding: 20px;
        }
        .toc-content {
            background: #ffffff;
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
        .toc-header h2 { font-size: 18px; font-weight: 700; }
        .toc-close {
            background: none;
            border: none;
            cursor: pointer;
            color: #64748b;
            font-size: 18px;
            padding: 4px 8px;
        }
        .toc-body {
            padding: 16px 20px;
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
        .toc-title { font-size: 14px; }
        .toc-title.level-1 { font-weight: 700; color: #1e293b; }
        .toc-title.level-2 { font-weight: 500; color: #475569; padding-left: 14px; }
        .toc-dots {
            flex: 1;
            border-bottom: 1px dotted #cbd5e1;
            margin: 0 10px;
            position: relative;
            top: -4px;
        }
        .toc-page {
            font-size: 12px;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            color: #64748b;
        }
        #print-container { display: none; }

        .document-page-content {
            text-align: ${alignment};
            white-space: pre-wrap !important;
            word-spacing: normal !important;
            letter-spacing: normal !important;
        }
        .document-page-content p {
            text-align: ${alignment};
            white-space: pre-wrap !important;
        }
        .document-page-content h1,
        .document-page-content h2,
        .document-page-content h3,
        .document-page-content h4 {
            text-align: left;
            white-space: pre-wrap !important;
        }

        .shift-closed, .shift-cover-front, .shift-cover-back, .shift-open {
            transform: translateX(0);
            transition: transform 0.45s ease-out;
        }
        @media (min-width: 768px) {
            #flipbook.stf-ready.shift-cover-front { transform: translateX(-25%); }
            #flipbook.stf-ready.shift-cover-back { transform: translateX(25%); }
            #flipbook.stf-ready.shift-open { transform: translateX(0); }
        }

        @media print {
            @page { size: A4 portrait; margin: 0; }
            *, *:before, *:after {
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
            }
            html, body {
                position: static !important;
                inset: auto !important;
                width: 100% !important;
                height: auto !important;
                overflow: visible !important;
                background: #ffffff !important;
                color: #000000 !important;
            }
            #flipbook-container,
            .reader-header,
            .reader-dock-wrapper,
            #toc-modal,
            #reader-toast {
                display: none !important;
            }
            #print-container {
                display: block !important;
                position: static !important;
                width: 100% !important;
                background: #ffffff !important;
            }
            .print-page-item {
                display: block !important;
                position: relative !important;
                width: 210mm !important;
                height: 297mm !important;
                page-break-after: always !important;
                break-after: page !important;
                margin: 0 auto !important;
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
    <div id="print-container">
        ${printPagesHtml}
    </div>

    <header class="reader-header">
        <div class="header-left">
            <span class="doc-badge">Flipbook</span>
            <span class="doc-title">${safeDocTitle}</span>
        </div>
        <div class="header-right">
            <button class="header-action-btn" id="header-toc-btn" type="button" title="Sommaire">
                <span>📑</span>
                <span>Sommaire</span>
            </button>
        </div>
    </header>

    <div id="toc-modal">
        <div class="toc-content" id="toc-content-box">
            <div class="toc-header">
                <h2>Sommaire</h2>
                <button class="toc-close" id="toc-close-btn" type="button" aria-label="Fermer">✕</button>
            </div>
            <div class="toc-body">
                ${tocHtml}
            </div>
        </div>
    </div>

    <div id="flipbook-container" dir="ltr">
        <div id="flipbook" dir="ltr">
            <noscript>
                <div class="nojs-notice">
                    Mode lecture défilant actif (cette visionneuse bloque JavaScript). Ouvrez ce fichier dans Chrome ou Safari pour utiliser les flèches, l’audio et l’effet livre 3D.
                </div>
            </noscript>
            ${flipbookPagesHtml}
        </div>
    </div>

    <div id="reader-toast" role="status" aria-live="polite"></div>

    <nav class="reader-dock-wrapper" dir="ltr">
        <div class="reader-dock" dir="ltr">
            <button class="dock-btn" id="toc-btn" type="button" title="Sommaire">
                <span>📑</span>
                <span class="dock-btn-text">Sommaire</span>
            </button>

            <div class="dock-divider"></div>

            <button class="dock-btn icon-only" id="prev-btn" type="button" title="Page précédente" aria-label="Précédent">
                <span>◀</span>
            </button>

            <span class="dock-page-badge" id="page-num">1 / ${effectivePages.length}</span>

            <button class="dock-btn icon-only" id="next-btn" type="button" title="Page suivante" aria-label="Suivant">
                <span>▶</span>
            </button>

            <div class="dock-divider"></div>

            <button class="dock-btn" id="audio-btn" type="button" title="Écouter la page en audio">
                <span id="audio-icon">🔊</span>
                <span class="dock-btn-text" id="audio-btn-text">Audio</span>
            </button>

            <button class="dock-btn" id="speed-btn" type="button" title="Vitesse de lecture (0.75x à 2x)">
                <span>⚡</span>
                <span id="speed-label">1x</span>
            </button>

            <button class="dock-btn" id="bookmark-btn" type="button" title="Marquer cette page pour reprendre plus tard">
                <span>🔖</span>
                <span class="dock-btn-text">Marquer</span>
            </button>

            <button class="dock-btn" id="bookmark-jump-btn" type="button" style="display:none;" title="Reprendre la lecture à la page marquée">
                <span>📌</span>
                <span id="bookmark-jump-label">p.1</span>
            </button>

            <button class="dock-btn" id="highlight-btn" type="button" title="Surligner un passage du texte">
                <span>🖍️</span>
                <span class="dock-btn-text">Surligner</span>
            </button>

            <button class="dock-btn" id="like-btn" type="button" title="J'aime" aria-label="J'aime">
                <span>👍</span>
                <span id="like-count">0</span>
            </button>

            <button class="dock-btn" id="dislike-btn" type="button" title="Je n'aime pas" aria-label="Je n'aime pas">
                <span>👎</span>
                <span id="dislike-count">0</span>
            </button>

            <button class="dock-btn" id="fs-btn" type="button" title="Plein écran">
                <span>⛶</span>
                <span class="dock-btn-text">Plein écran</span>
            </button>

            <button class="dock-btn" id="pdf-btn" type="button" title="Imprimer / PDF">
                <span>📄</span>
                <span class="dock-btn-text">PDF</span>
            </button>

            <div class="dock-divider"></div>

            <a href="${safeAppSiteUrl}" target="_blank" rel="noopener noreferrer" class="dock-btn cta-btn" title="Créer ton flipbook">
                <span>➕</span>
                <span>Créer ton flipbook</span>
            </a>
        </div>
    </nav>

    <script>${safeInlinePageFlipJs}</script>
    <script>
    (function() {
        var APP_SITE_URL = ${safeAppSiteUrlJson};
        var REACTION_TARGET_ID = ${safeReactionTargetIdJson};
        var DOC_PRIMARY_LATIN_LANG = ${safeDocPrimaryLatinLangJson};
        var DOC_PRIMARY_IS_ARABIC = ${docPrimaryIsArabic ? 'true' : 'false'};
        var DOC_STORAGE_SLUG = ${safeStorageKeyJson};
        var SELECTED_VOICE_ID = ${safeSelectedVoiceIdJson};
        var SELECTED_READING_STYLE = ${safeSelectedReadingStyleJson};
        var INITIAL_READING_SPEED = ${safeInitialSpeedJson};
        var EMBEDDED_PAGE_AUDIO = ${safeEmbeddedPageAudioJson};
        var booted = false;

        function showToast(msg, durationMs) {
            var el = document.getElementById('reader-toast');
            if (!el) return;
            el.textContent = msg;
            el.style.display = 'block';
            if (window._readerToastTimer) clearTimeout(window._readerToastTimer);
            window._readerToastTimer = setTimeout(function() {
                el.style.display = 'none';
            }, durationMs || 3200);
        }

        function bootFlipbook() {
            if (booted) return;
            booted = true;

            var stage = document.getElementById('flipbook-container');
            var container = document.getElementById('flipbook');
            var pageNodes = Array.prototype.slice.call(container.querySelectorAll('.page'));
            var totalPages = pageNodes.length;
            var pageNumEl = document.getElementById('page-num');
            var tocModal = document.getElementById('toc-modal');

            function isCompactViewport() {
                return window.innerWidth < 768 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
            }

            function computePageSize(singleMode) {
                var w = (stage && stage.clientWidth > 100) ? stage.clientWidth : window.innerWidth;
                var h = (stage && stage.clientHeight > 150) ? stage.clientHeight : (window.innerHeight - 132);
                var padX = singleMode ? 8 : 32;
                var padY = singleMode ? 8 : 20;
                var availW = Math.max(220, w - padX);
                var availH = Math.max(300, h - padY);
                var ratio = 800 / 1122;

                var pageH = availH;
                var pageW = pageH * ratio;
                var spreadW = singleMode ? pageW : (pageW * 2 + 4);
                if (spreadW > availW) {
                    pageW = singleMode ? availW : ((availW - 4) / 2);
                    pageH = pageW / ratio;
                }
                return {
                    width: Math.max(220, Math.floor(pageW)),
                    height: Math.max(308, Math.floor(pageH))
                };
            }

            function updatePageScale() {
                pageNodes.forEach(function(pageEl) {
                    var scaler = pageEl.querySelector('.page-scaler');
                    if (!scaler) return;
                    var rect = pageEl.getBoundingClientRect();
                    if (rect.width > 10 && rect.height > 10) {
                        var scaleX = rect.width / 800;
                        var scaleY = rect.height / 1122;
                        scaler.style.transform = 'scale(' + scaleX + ',' + scaleY + ')';
                        scaler.style.transformOrigin = 'top left';
                        var num = scaler.querySelector('.pagination-num');
                        if (num) {
                            num.style.fontSize = Math.max(13, Math.min(20, 13 / Math.min(scaleX, scaleY))) + 'px';
                        }
                    }
                });
            }

            function autoFitContent() {
                pageNodes.forEach(function(pageEl) {
                    var scaler = pageEl.querySelector('.page-scaler');
                    if (!scaler) return;
                    var textWrapper = scaler.querySelector('.text-wrapper');
                    var pageContent = scaler.querySelector('.page-content');
                    if (textWrapper && pageContent) {
                        textWrapper.style.transform = 'none';
                        textWrapper.style.width = '100%';
                        var padTop = parseInt(pageContent.style.paddingTop, 10) || 0;
                        var padBottom = parseInt(pageContent.style.paddingBottom, 10) || 0;
                        var availableH = 1122 - padTop - padBottom - 10;
                        var naturalHeight = textWrapper.scrollHeight;
                        if (naturalHeight > availableH && availableH > 0) {
                            var targetScale = Math.max(0.45, availableH / naturalHeight);
                            textWrapper.style.transform = 'scale(' + targetScale + ')';
                            textWrapper.style.transformOrigin = 'top left';
                        }
                    }
                });
            }

            function runFit() {
                updatePageScale();
                autoFitContent();
            }

            // Event bus for page changes
            var flipListeners = [];
            function emitFlip(pageIdx) {
                if (pageNumEl) {
                    pageNumEl.textContent = (pageIdx + 1) + ' / ' + totalPages;
                }
                flipListeners.forEach(function(cb) {
                    try { cb({ data: pageIdx }); } catch (e) {}
                });
            }

            // Dual-mode bookApi: uses St.PageFlip if available, otherwise native zero-CDN reader (WPS Office safe!)
            var bookApi = null;
            var useStf = false;

            if (typeof window.St !== 'undefined' && window.St && typeof window.St.PageFlip === 'function') {
                try {
                    var compact = isCompactViewport();
                    var dims = computePageSize(compact);
                    container.classList.add('stf-ready');
                    if (!compact) container.classList.add('shift-cover-front');

                    var stf = new window.St.PageFlip(container, {
                        width: dims.width,
                        height: dims.height,
                        size: 'fixed',
                        usePortrait: compact,
                        minWidth: compact ? dims.width : 180,
                        maxWidth: 1200,
                        minHeight: compact ? dims.height : 252,
                        maxHeight: 1683,
                        maxShadowOpacity: 0.3,
                        showCover: !compact,
                        mobileScrollSupport: true,
                        swipeDistance: 35,
                        flippingTime: 650,
                        useMouseEvents: true,
                        clickEventForward: false,
                        disableFlipByClick: false,
                        showPageCorners: false
                    });
                    stf.loadFromHTML(pageNodes);

                    // Strictly disable click-to-flip in StPageFlip while keeping drag-swipe & prev/next/TOC buttons working
                    try {
                        if (typeof stf.userStop === 'function') {
                            stf.userStop = function(_pos, isSwipe) {
                                if (this.isUserTouch) {
                                    this.isUserTouch = false;
                                    if (!isSwipe && this.isUserMove && this.flipController) {
                                        this.flipController.stopMove();
                                    }
                                }
                            };
                        }
                    } catch (e) {}

                    // Block touches/clicks starting in empty margin outside visible pages (and allow text selection in highlight mode)
                    var blockEmptySpaceStart = function(ev) {
                        if (!stage) return;
                        if (document.body.classList.contains('highlight-mode')) {
                            ev.stopPropagation();
                            return;
                        }
                        var pt = ev.touches && ev.touches.length ? ev.touches[0] : ev;
                        if (typeof pt.clientX !== 'number' || typeof pt.clientY !== 'number') return;
                        var items = stage.querySelectorAll('.stf__item, .page');
                        var inside = false;
                        for (var i = 0; i < items.length; i++) {
                            var st = window.getComputedStyle(items[i]);
                            if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) continue;
                            var r = items[i].getBoundingClientRect();
                            if (r.width > 10 && r.height > 10 && pt.clientX >= r.left && pt.clientX <= r.right && pt.clientY >= r.top && pt.clientY <= r.bottom) {
                                inside = true;
                                break;
                            }
                        }
                        if (!inside) {
                            ev.stopPropagation();
                        }
                    };
                    if (stage) {
                        stage.addEventListener('mousedown', blockEmptySpaceStart, true);
                        stage.addEventListener('touchstart', blockEmptySpaceStart, true);
                    }

                    stf.on('flip', function(e) {
                        var idx = e.data;
                        if (!isCompactViewport()) {
                            container.classList.remove('shift-cover-front', 'shift-cover-back', 'shift-open');
                            if (idx === 0) {
                                container.classList.add('shift-cover-front');
                            } else if (idx >= stf.getPageCount() - 1) {
                                container.classList.add('shift-cover-back');
                            } else {
                                container.classList.add('shift-open');
                            }
                        }
                        emitFlip(idx);
                        setTimeout(runFit, 60);
                    });

                    stf.on('changeState', function(e) {
                        if (e.data === 'read') setTimeout(runFit, 50);
                    });

                    bookApi = {
                        mode: 'stf',
                        getCurrentPageIndex: function() { return stf.getCurrentPageIndex(); },
                        getPageCount: function() { return stf.getPageCount(); },
                        flipNext: function() {
                            var before = stf.getCurrentPageIndex();
                            if (before >= totalPages - 1) return;
                            try { stf.flipNext(); } catch (e) {}
                            setTimeout(function() {
                                try {
                                    if (stf.getCurrentPageIndex() === before && stf.getState && stf.getState() === 'read') {
                                        if (typeof stf.turnToNextPage === 'function') stf.turnToNextPage();
                                    }
                                } catch (e) {}
                            }, 90);
                        },
                        flipPrev: function() {
                            var before = stf.getCurrentPageIndex();
                            if (before <= 0) return;
                            try { stf.flipPrev(); } catch (e) {}
                            setTimeout(function() {
                                try {
                                    if (stf.getCurrentPageIndex() === before && stf.getState && stf.getState() === 'read') {
                                        if (typeof stf.turnToPrevPage === 'function') stf.turnToPrevPage();
                                    }
                                } catch (e) {}
                            }, 90);
                        },
                        flip: function(idx) {
                            var clamped = Math.max(0, Math.min(totalPages - 1, Number(idx) || 0));
                            try { stf.flip(clamped); } catch (e) {
                                try { if (typeof stf.turnToPage === 'function') stf.turnToPage(clamped); } catch (e2) {}
                            }
                        },
                        turnToPage: function(idx) {
                            var clamped = Math.max(0, Math.min(totalPages - 1, Number(idx) || 0));
                            if (typeof stf.turnToPage === 'function') {
                                try { stf.turnToPage(clamped); } catch (e) {
                                    try { stf.flip(clamped); } catch (e2) {}
                                }
                            } else {
                                try { stf.flip(clamped); } catch (e) {}
                            }
                            try {
                                emitFlip(typeof stf.getCurrentPageIndex === 'function' ? stf.getCurrentPageIndex() : clamped);
                            } catch (e) {
                                emitFlip(clamped);
                            }
                            setTimeout(runFit, 60);
                        },
                        isDoublePage: function() { return !isCompactViewport(); },
                        refreshLayout: function() { runFit(); }
                    };
                    useStf = true;
                } catch (err) {
                    useStf = false;
                    container.classList.remove('stf-ready');
                }
            }

            if (!useStf) {
                // Native Zero-CDN Responsive Swipe-Only Reader (works 100% in WPS Office & offline WebViews)
                container.classList.add('native-reader');
                var currentIdx = 0;

                function isNativeDouble() {
                    return !isCompactViewport() && totalPages > 1;
                }

                function renderNative(animDir) {
                    var doubleMode = isNativeDouble();
                    var showPair = doubleMode && currentIdx > 0 && currentIdx < totalPages - 1;
                    var dims = computePageSize(!showPair);

                    container.classList.remove('anim-next', 'anim-prev');
                    if (animDir === 'next') {
                        void container.offsetWidth;
                        container.classList.add('anim-next');
                    } else if (animDir === 'prev') {
                        void container.offsetWidth;
                        container.classList.add('anim-prev');
                    }

                    pageNodes.forEach(function(pageEl, idx) {
                        var active = idx === currentIdx || (showPair && idx === currentIdx + 1);
                        if (active) {
                            pageEl.classList.add('is-active');
                            pageEl.style.width = dims.width + 'px';
                            pageEl.style.height = dims.height + 'px';
                        } else {
                            pageEl.classList.remove('is-active');
                        }
                    });

                    runFit();
                    emitFlip(currentIdx);
                }

                // Strict Swipe-Only Gesture Handler (only active when gesture starts ON a visible page)
                var swipeStartX = null;
                var swipeStartY = null;
                var swipeActive = false;

                function handleGestureStart(x, y, target) {
                    if (document.body.classList.contains('highlight-mode')) {
                        swipeActive = false;
                        return;
                    }
                    if (!target || !target.closest) return;
                    var pageHit = target.closest('.page.is-active');
                    if (!pageHit) {
                        swipeActive = false;
                        return;
                    }
                    swipeStartX = x;
                    swipeStartY = y;
                    swipeActive = true;
                }

                function handleGestureEnd(x, y) {
                    if (!swipeActive || swipeStartX === null || swipeStartY === null) return;
                    var dx = x - swipeStartX;
                    var dy = y - swipeStartY;
                    swipeActive = false;
                    swipeStartX = null;
                    swipeStartY = null;

                    // Require genuine horizontal swipe (>= 40px and mostly horizontal); ignore taps/clicks
                    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.25) {
                        if (dx < 0) {
                            bookApi.flipNext();
                        } else {
                            bookApi.flipPrev();
                        }
                    }
                }

                container.addEventListener('touchstart', function(ev) {
                    if (!ev.touches || ev.touches.length !== 1) return;
                    handleGestureStart(ev.touches[0].clientX, ev.touches[0].clientY, ev.target);
                }, { passive: true });

                container.addEventListener('touchend', function(ev) {
                    if (!ev.changedTouches || !ev.changedTouches.length) return;
                    handleGestureEnd(ev.changedTouches[0].clientX, ev.changedTouches[0].clientY);
                }, { passive: true });

                container.addEventListener('mousedown', function(ev) {
                    if (ev.button !== 0) return;
                    handleGestureStart(ev.clientX, ev.clientY, ev.target);
                });

                window.addEventListener('mouseup', function(ev) {
                    if (!swipeActive) return;
                    handleGestureEnd(ev.clientX, ev.clientY);
                });

                bookApi = {
                    mode: 'native',
                    getCurrentPageIndex: function() { return currentIdx; },
                    getPageCount: function() { return totalPages; },
                    flipNext: function() {
                        var step = (isNativeDouble() && currentIdx > 0) ? 2 : 1;
                        if (currentIdx + step < totalPages) {
                            currentIdx = Math.min(totalPages - 1, currentIdx + step);
                            renderNative('next');
                        } else if (currentIdx < totalPages - 1) {
                            currentIdx = totalPages - 1;
                            renderNative('next');
                        }
                    },
                    flipPrev: function() {
                        if (currentIdx <= 0) return;
                        var step = (isNativeDouble() && currentIdx > 1) ? 2 : 1;
                        currentIdx = Math.max(0, currentIdx - step);
                        renderNative('prev');
                    },
                    flip: function(idx) {
                        var target = Math.max(0, Math.min(totalPages - 1, Number(idx) || 0));
                        var dir = target > currentIdx ? 'next' : (target < currentIdx ? 'prev' : null);
                        currentIdx = target;
                        renderNative(dir);
                    },
                    turnToPage: function(idx) {
                        var target = Math.max(0, Math.min(totalPages - 1, Number(idx) || 0));
                        currentIdx = target;
                        renderNative(null);
                    },
                    isDoublePage: function() { return isNativeDouble(); },
                    refreshLayout: function() { renderNative(null); }
                };

                renderNative(null);
            }

            window.pageFlip = bookApi;

            // TOC wiring
            function openTOC() {
                if (tocModal) tocModal.style.display = 'flex';
            }
            function closeTOC() {
                if (tocModal) tocModal.style.display = 'none';
            }

            var tocBtn = document.getElementById('toc-btn');
            var headerTocBtn = document.getElementById('header-toc-btn');
            var tocCloseBtn = document.getElementById('toc-close-btn');
            var tocBox = document.getElementById('toc-content-box');
            if (tocBtn) tocBtn.addEventListener('click', openTOC);
            if (headerTocBtn) headerTocBtn.addEventListener('click', openTOC);
            if (tocCloseBtn) tocCloseBtn.addEventListener('click', closeTOC);
            if (tocModal) tocModal.addEventListener('click', closeTOC);
            if (tocBox) tocBox.addEventListener('click', function(e) { e.stopPropagation(); });

            var tocItemList = document.querySelectorAll('.toc-item[data-toc-page]');
            for (var ti = 0; ti < tocItemList.length; ti++) {
                (function(item) {
                    item.addEventListener('click', function() {
                        var targetIdx = parseInt(item.getAttribute('data-toc-page') || '0', 10);
                        if (typeof bookApi.turnToPage === 'function') bookApi.turnToPage(targetIdx);
                        else bookApi.flip(targetIdx);
                        closeTOC();
                    });
                })(tocItemList[ti]);
            }

            // Dual-Engine Multilingual Audio + Cadence + Live Word Highlight + Bookmark + Speed + Passage Highlighter
            var SPEED_STEPS = [0.75, 1, 1.25, 1.5, 2];
            var readingSpeed = SPEED_STEPS.indexOf(INITIAL_READING_SPEED) !== -1 ? INITIAL_READING_SPEED : 1;
            try {
                var savedSpdRaw = localStorage.getItem('simplify_standalone_speed');
                if (savedSpdRaw) {
                    var savedSpd = parseFloat(savedSpdRaw);
                    if (SPEED_STEPS.indexOf(savedSpd) !== -1) readingSpeed = savedSpd;
                }
            } catch (e) {}

            var BOOKMARK_KEY = 'simplify_standalone_bookmark_' + DOC_STORAGE_SLUG;
            var HIGHLIGHTS_KEY = 'simplify_standalone_highlights_' + DOC_STORAGE_SLUG;
            var bookmarkedPageNum = null;
            try {
                var savedBm = parseInt(localStorage.getItem(BOOKMARK_KEY) || '', 10);
                if (savedBm >= 1 && savedBm <= totalPages) bookmarkedPageNum = savedBm;
            } catch (e) {}

            var speedBtn = document.getElementById('speed-btn');
            var speedLabel = document.getElementById('speed-label');
            var bookmarkBtn = document.getElementById('bookmark-btn');
            var bookmarkJumpBtn = document.getElementById('bookmark-jump-btn');
            var bookmarkJumpLabel = document.getElementById('bookmark-jump-label');
            var highlightBtn = document.getElementById('highlight-btn');
            var isHighlightMode = false;

            function syncSpeedUi() {
                if (speedLabel) speedLabel.textContent = readingSpeed + 'x';
            }
            function syncBookmarkUi() {
                var curDisplay = bookApi.getCurrentPageIndex() + 1;
                var isCurMarked = bookmarkedPageNum !== null && bookmarkedPageNum === curDisplay;
                if (bookmarkBtn) bookmarkBtn.classList.toggle('bookmark-active', isCurMarked);
                if (bookmarkJumpBtn && bookmarkJumpLabel) {
                    if (bookmarkedPageNum !== null && !isCurMarked) {
                        bookmarkJumpLabel.textContent = 'p.' + bookmarkedPageNum;
                        bookmarkJumpBtn.style.display = 'inline-flex';
                    } else {
                        bookmarkJumpBtn.style.display = 'none';
                    }
                }
            }
            syncSpeedUi();
            syncBookmarkUi();
            flipListeners.push(function() { syncBookmarkUi(); });

            function loadStandaloneHighlights() {
                try {
                    var raw = localStorage.getItem(HIGHLIGHTS_KEY);
                    var parsed = raw ? JSON.parse(raw) : {};
                    return parsed && typeof parsed === 'object' ? parsed : {};
                } catch (e) { return {}; }
            }
            function saveStandaloneHighlights(map) {
                try { localStorage.setItem(HIGHLIGHTS_KEY, JSON.stringify(map)); } catch (e) {}
            }
            function restoreStandaloneHighlights() {
                var map = loadStandaloneHighlights();
                Object.keys(map).forEach(function(pageIdxStr) {
                    var idx = parseInt(pageIdxStr, 10);
                    var pageEl = pageNodes[idx];
                    if (!pageEl) return;
                    var contentEl = pageEl.querySelector('.document-page-content');
                    if (!contentEl) return;
                    var snippets = map[pageIdxStr];
                    if (!Array.isArray(snippets)) return;
                    snippets.forEach(function(snippet) {
                        if (!snippet || snippet.length < 2) return;
                        var exists = Array.prototype.some.call(contentEl.querySelectorAll('mark.reader-user-highlight'), function(m) {
                            return (m.textContent || '').trim() === snippet;
                        });
                        if (exists) return;
                        var walker = document.createTreeWalker(contentEl, NodeFilter.SHOW_TEXT);
                        var node;
                        while ((node = walker.nextNode())) {
                            if (node.parentElement && node.parentElement.closest('mark.reader-user-highlight')) continue;
                            var val = node.nodeValue || '';
                            var pos = val.indexOf(snippet);
                            if (pos !== -1) {
                                try {
                                    var rng = document.createRange();
                                    rng.setStart(node, pos);
                                    rng.setEnd(node, pos + snippet.length);
                                    var mk = document.createElement('mark');
                                    mk.className = 'reader-user-highlight';
                                    mk.title = 'Cliquer en mode surligneur pour retirer';
                                    rng.surroundContents(mk);
                                    break;
                                } catch (e) {}
                            }
                        }
                    });
                });
            }
            restoreStandaloneHighlights();

            function handleStandaloneHighlightSelection() {
                if (!isHighlightMode) return;
                var sel = window.getSelection ? window.getSelection() : null;
                if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
                var selectedText = String(sel.toString() || '').trim();
                if (selectedText.length < 2) return;
                var rng = sel.getRangeAt(0);
                var anc = rng.commonAncestorContainer.nodeType === 1 ? rng.commonAncestorContainer : rng.commonAncestorContainer.parentElement;
                var pageEl = anc && anc.closest ? anc.closest('.page') : null;
                var contentEl = anc && anc.closest ? anc.closest('.document-page-content') : null;
                if (!pageEl || !contentEl) return;
                try {
                    var mk = document.createElement('mark');
                    mk.className = 'reader-user-highlight';
                    mk.title = 'Cliquer en mode surligneur pour retirer';
                    var frag = rng.extractContents();
                    mk.appendChild(frag);
                    rng.insertNode(mk);
                    sel.removeAllRanges();
                    var pKey = String(pageEl.getAttribute('data-page-index') || bookApi.getCurrentPageIndex());
                    var map = loadStandaloneHighlights();
                    var arr = Array.isArray(map[pKey]) ? map[pKey] : [];
                    if (arr.indexOf(selectedText) === -1) {
                        arr.push(selectedText);
                        map[pKey] = arr.slice(-40);
                        saveStandaloneHighlights(map);
                    }
                    showToast('🖍️ Passage surligné', 1800);
                } catch (e) {
                    try { sel.removeAllRanges(); } catch (e2) {}
                }
            }

            if (stage) {
                stage.addEventListener('mouseup', handleStandaloneHighlightSelection);
                stage.addEventListener('touchend', handleStandaloneHighlightSelection);
                stage.addEventListener('click', function(ev) {
                    if (!isHighlightMode) return;
                    var mk = ev.target && ev.target.closest ? ev.target.closest('mark.reader-user-highlight') : null;
                    if (!mk) return;
                    var sel = window.getSelection ? window.getSelection() : null;
                    if (sel && !sel.isCollapsed) return;
                    var pageEl = mk.closest('.page');
                    var txt = (mk.textContent || '').trim();
                    var parent = mk.parentNode;
                    if (parent) {
                        while (mk.firstChild) parent.insertBefore(mk.firstChild, mk);
                        parent.removeChild(mk);
                        parent.normalize();
                    }
                    if (pageEl && txt) {
                        var pKey = String(pageEl.getAttribute('data-page-index') || '0');
                        var map = loadStandaloneHighlights();
                        if (Array.isArray(map[pKey])) {
                            map[pKey] = map[pKey].filter(function(s) { return s !== txt; });
                            saveStandaloneHighlights(map);
                        }
                    }
                    showToast('Marquage retiré', 1600);
                });
            }

            if (speedBtn) {
                speedBtn.addEventListener('click', function() {
                    var idx = SPEED_STEPS.indexOf(readingSpeed);
                    readingSpeed = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
                    syncSpeedUi();
                    try { localStorage.setItem('simplify_standalone_speed', String(readingSpeed)); } catch (e) {}
                    if (currentHtmlAudio) {
                        try { currentHtmlAudio.playbackRate = readingSpeed; } catch (e) {}
                    }
                    showToast('⚡ Vitesse de lecture : ' + readingSpeed + 'x', 1800);
                });
            }

            if (bookmarkBtn) {
                bookmarkBtn.addEventListener('click', function() {
                    var curDisplay = bookApi.getCurrentPageIndex() + 1;
                    if (bookmarkedPageNum === curDisplay) {
                        bookmarkedPageNum = null;
                        try { localStorage.removeItem(BOOKMARK_KEY); } catch (e) {}
                        showToast('Marque-page retiré (page ' + curDisplay + ')', 2000);
                    } else {
                        bookmarkedPageNum = curDisplay;
                        try { localStorage.setItem(BOOKMARK_KEY, String(curDisplay)); } catch (e) {}
                        showToast('🔖 Page ' + curDisplay + ' marquée', 2200);
                    }
                    syncBookmarkUi();
                });
            }

            if (bookmarkJumpBtn) {
                bookmarkJumpBtn.addEventListener('click', function() {
                    if (bookmarkedPageNum !== null) {
                        if (isAudioPlaying) stopAudio();
                        var targetIdx = Math.max(0, Math.min(totalPages - 1, bookmarkedPageNum - 1));
                        if (typeof bookApi.turnToPage === 'function') bookApi.turnToPage(targetIdx);
                        else bookApi.flip(targetIdx);
                        showToast('📌 Reprise directe à la page ' + bookmarkedPageNum, 2000);
                    }
                });
            }

            if (highlightBtn) {
                highlightBtn.addEventListener('click', function() {
                    isHighlightMode = !isHighlightMode;
                    document.body.classList.toggle('highlight-mode', isHighlightMode);
                    highlightBtn.classList.toggle('highlight-active', isHighlightMode);
                    showToast(
                        isHighlightMode
                            ? '🖍️ Surligneur activé : sélectionnez un texte'
                            : 'Surligneur désactivé',
                        2200
                    );
                });
            }

            var isAudioPlaying = false;
            var audioAdvanceTimeout = null;
            var keepAliveInterval = null;
            var currentUtterance = null;
            var currentHtmlAudio = null;
            var currentHtmlAudioUrl = null;
            var speechStartWatchdog = null;
            var pauseBetweenTimer = null;
            var highlightProgressTimer = null;
            var availableVoices = [];
            var activePageElsForTTS = [];
            var ttsSessionId = 0;
            var lockedVoicesStandalone = {};

            function loadVoices() {
                if (window.speechSynthesis && typeof window.speechSynthesis.getVoices === 'function') {
                    try { availableVoices = window.speechSynthesis.getVoices() || []; } catch (e) {}
                }
            }
            loadVoices();
            if (window.speechSynthesis && window.speechSynthesis.onvoiceschanged !== undefined) {
                window.speechSynthesis.onvoiceschanged = loadVoices;
            }

            function clearStandaloneTtsHighlight() {
                if (window.CSS && window.CSS.highlights) {
                    try { window.CSS.highlights.delete('tts-word'); } catch (e) {}
                    try { window.CSS.highlights.delete('tts-sentence'); } catch (e) {}
                }
                var mk = window._standaloneTtsMark;
                if (mk && mk.parentNode) {
                    var parent = mk.parentNode;
                    while (mk.firstChild) parent.insertBefore(mk.firstChild, mk);
                    parent.removeChild(mk);
                    parent.normalize();
                    window._standaloneTtsMark = null;
                }
            }

            function clearHighlightProgressTimer() {
                if (highlightProgressTimer) {
                    clearInterval(highlightProgressTimer);
                    highlightProgressTimer = null;
                }
            }

            var WORD_CHAR_RE_STR = 'A-Za-z0-9\\u00C0-\\u02AF\\u0300-\\u036F\\u1E00-\\u1EFF\\u0600-\\u06FF\\u1200-\\u137F\\u4E00-\\u9FFF';
            var WORD_TOKEN_RE = new RegExp('[' + WORD_CHAR_RE_STR + "\\\\'’-]+", 'g');
            var WORD_START_RE = new RegExp('^[' + WORD_CHAR_RE_STR + "\\\\'’-]+");
            var WORD_CHAR_SINGLE_RE = new RegExp('[' + WORD_CHAR_RE_STR + "\\\\'’-]");
            var WORD_TRIM_EDGE_RE = new RegExp('^[^' + WORD_CHAR_RE_STR + ']+|[^' + WORD_CHAR_RE_STR + ']+$', 'g');

            function highlightStandaloneWord(charIndex, charLength, spokenText, wordText) {
                if (!activePageElsForTTS || activePageElsForTTS.length === 0) return;
                var info = null;
                for (var k = 0; k < activePageElsForTTS.length; k++) {
                    var cand = activePageElsForTTS[k];
                    if (charIndex >= cand.startOffset && charIndex < cand.startOffset + cand.length) {
                        info = cand;
                        break;
                    }
                }
                if (!info) info = activePageElsForTTS[activePageElsForTTS.length - 1] || activePageElsForTTS[0];
                if (!info) return;

                // Always re-resolve live content node from pageNodes in case StPageFlip re-attached DOM on page turn
                var targetEl = info.el;
                if (typeof info.pageIdx === 'number' && pageNodes[info.pageIdx]) {
                    var livePage = pageNodes[info.pageIdx];
                    var liveContent = livePage.querySelector('.document-page-content') || livePage.querySelector('.text-wrapper') || livePage.querySelector('.page-content') || livePage;
                    if (liveContent) {
                        targetEl = liveContent;
                        info.el = liveContent;
                    }
                }
                if (!targetEl) return;

                var entries = [];
                var fullDomText = '';
                var walker = document.createTreeWalker(targetEl, NodeFilter.SHOW_TEXT);
                var n;
                while ((n = walker.nextNode())) {
                    if (n.parentElement && n.parentElement.closest && n.parentElement.closest('script, style, noscript')) continue;
                    var v = n.nodeValue || '';
                    if (!v) continue;
                    var st = fullDomText.length;
                    fullDomText += v;
                    entries.push({ node: n, start: st, end: fullDomText.length });
                }
                if (!fullDomText || entries.length === 0) return;

                var spokenLen = Math.max(1, info.length || (spokenText ? spokenText.length : 1));
                var localSpoken = Math.max(0, charIndex - info.startOffset);
                var approxIdx = Math.min(fullDomText.length - 1, Math.max(0, Math.floor((localSpoken / spokenLen) * fullDomText.length)));

                var cleanWord = String(wordText || '').trim();
                if (!cleanWord && spokenText) {
                    var sl = spokenText.slice(charIndex, charIndex + (charLength || 32));
                    var wm = sl.match(WORD_START_RE);
                    if (wm) cleanWord = wm[0];
                }
                cleanWord = cleanWord.replace(WORD_TRIM_EDGE_RE, '');

                var matchStart = -1;
                var matchEnd = -1;
                if (cleanWord.length >= 1) {
                    var esc = cleanWord.replace(/[-/\\\\^$*+?.()|[\\]{}]/g, '\\\\$&');
                    try {
                        var re = new RegExp(esc, 'gi');
                        var bestDist = Infinity;
                        var m;
                        while ((m = re.exec(fullDomText)) !== null) {
                            var dist = Math.abs(m.index - approxIdx);
                            if (dist < bestDist) {
                                bestDist = dist;
                                matchStart = m.index;
                                matchEnd = m.index + m[0].length;
                            }
                        }
                        if (bestDist > Math.max(180, fullDomText.length * 0.45)) matchStart = -1;
                    } catch (rxErr) {
                        matchStart = -1;
                    }
                }
                if (matchStart < 0) {
                    var s = approxIdx;
                    while (s > 0 && WORD_CHAR_SINGLE_RE.test(fullDomText[s - 1])) s--;
                    var e = s;
                    while (e < fullDomText.length && WORD_CHAR_SINGLE_RE.test(fullDomText[e])) e++;
                    if (e <= s) {
                        var restMatch = fullDomText.slice(approxIdx).match(WORD_START_RE);
                        if (restMatch) {
                            s = approxIdx;
                            e = approxIdx + restMatch[0].length;
                        } else {
                            return;
                        }
                    }
                    matchStart = s;
                    matchEnd = e;
                }

                var sentStart = matchStart;
                while (sentStart > 0 && !/[.!?\\n]/.test(fullDomText[sentStart - 1])) sentStart--;
                while (sentStart < matchStart && /\\s/.test(fullDomText[sentStart])) sentStart++;
                var sentEnd = matchEnd;
                while (sentEnd < fullDomText.length && !/[.!?\\n]/.test(fullDomText[sentEnd])) sentEnd++;
                if (sentEnd < fullDomText.length && /[.!?]/.test(fullDomText[sentEnd])) sentEnd++;

                function resolvePos(off) {
                    for (var i = 0; i < entries.length; i++) {
                        var en = entries[i];
                        if (off >= en.start && off <= en.end) {
                            return { node: en.node, offset: Math.min(en.node.length, Math.max(0, off - en.start)) };
                        }
                    }
                    var last = entries[entries.length - 1];
                    return last ? { node: last.node, offset: last.node.length } : null;
                }

                var wS = resolvePos(matchStart);
                var wE = resolvePos(matchEnd);
                if (!wS || !wE) return;

                try {
                    var wRange = document.createRange();
                    wRange.setStart(wS.node, wS.offset);
                    wRange.setEnd(wE.node, wE.offset);
                    if (window.CSS && window.CSS.highlights && typeof window.Highlight === 'function') {
                        clearStandaloneTtsHighlight();
                        var sS = resolvePos(sentStart);
                        var sE = resolvePos(sentEnd);
                        if (sS && sE) {
                            try {
                                var sRange = document.createRange();
                                sRange.setStart(sS.node, sS.offset);
                                sRange.setEnd(sE.node, sE.offset);
                                window.CSS.highlights.set('tts-sentence', new window.Highlight(sRange));
                            } catch (e) {}
                        }
                        window.CSS.highlights.set('tts-word', new window.Highlight(wRange));
                    } else if (wS.node === wE.node) {
                        clearStandaloneTtsHighlight();
                        var txt = wS.node.nodeValue || '';
                        var mk = document.createElement('mark');
                        mk.className = 'tts-active-word';
                        mk.textContent = txt.substring(wS.offset, wE.offset);
                        var p = wS.node.parentNode;
                        if (p) {
                            if (wS.offset > 0) p.insertBefore(document.createTextNode(txt.substring(0, wS.offset)), wS.node);
                            p.insertBefore(mk, wS.node);
                            if (wE.offset < txt.length) p.insertBefore(document.createTextNode(txt.substring(wE.offset)), wS.node);
                            p.removeChild(wS.node);
                            window._standaloneTtsMark = mk;
                        }
                    }
                } catch (e) {}
            }

            function cleanStandaloneTtsText(raw) {
                if (!raw) return '';
                return String(raw)
                    .replace(/<br\\s*\\/?>/gi, '. ')
                    .replace(/<\\/(h[1-6]|p|div|li|tr)>/gi, '. ')
                    .replace(/<[^>]+>/g, ' ')
                    .replace(/&middot;|&bull;|&sdot;|&ast;/gi, ' ')
                    .replace(/&hellip;|&mdash;|&ndash;/gi, ', ')
                    .replace(/&nbsp;/gi, ' ')
                    .replace(/&amp;/gi, ' et ')
                    .replace(/^[-–—=\\s*]*Page\\s+\\d+(?:\\s*\\/\\s*\\d+)?[-–—=\\s*]*$/gim, ' ')
                    .replace(/(?:^|[\\s\\n]|[-–—=*])(?:[-–—]{1,3}\\s+\\d{1,4}\\s+[-–—]{1,3}|[-–—]{2,}\\s*\\d{1,4}\\s*[-–—]{2,})(?=$|[\\s\\n]|[^\\d])/gm, ' ')
                    .replace(/[*#\`_~|\\\\^¤§†‡¶]/g, ' ')
                    .replace(/…/g, ', ')
                    .replace(/[•·▪▫◦●○◆◇■□★☆►▶✓✔✕✖❖➤➔→←↑↓※\\u2022\\u00B7]/g, ' ')
                    .replace(/[-_—–=<>\\/]{2,}/g, ' ')
                    .replace(/[—–]/g, ', ')
                    .replace(/([!?؟])\\s*\\./g, '$1')
                    .replace(/\\s+/g, ' ')
                    .replace(/^[,.;:\\-–—*_\\s]+|[,;\\-–—*_\\s]+$/g, '')
                    .trim();
            }

            var AFRICAN_LANG_SET = { ak: 1, fon: 1, wo: 1, ee: 1, yo: 1, ha: 1, sw: 1, rw: 1, rn: 1, om: 1, mg: 1, am: 1, ti: 1, af: 1 };

            function classifyTtsChar(ch) {
                var code = ch.charCodeAt(0);
                if ((code >= 0x0600 && code <= 0x06FF) || (code >= 0x0750 && code <= 0x077F) || (code >= 0x08A0 && code <= 0x08FF) || (code >= 0xFB50 && code <= 0xFDFF) || (code >= 0xFE70 && code <= 0xFEFF)) return 'ar';
                if (code >= 0x1200 && code <= 0x137F) return DOC_PRIMARY_LATIN_LANG === 'ti' ? 'ti' : 'am';
                if (code >= 0x0590 && code <= 0x05FF) return 'he';
                if (code >= 0x0400 && code <= 0x04FF) return 'ru';
                if ((code >= 0x4E00 && code <= 0x9FFF) || (code >= 0x3400 && code <= 0x4DBF)) return 'zh';
                if ((code >= 0x3040 && code <= 0x309F) || (code >= 0x30A0 && code <= 0x30FF)) return 'ja';
                if ((code >= 0xAC00 && code <= 0xD7AF) || (code >= 0x1100 && code <= 0x11FF)) return 'ko';
                if (code >= 0x0900 && code <= 0x097F) return 'hi';
                if (code >= 0x0370 && code <= 0x03FF) return 'el';
                if (code >= 48 && code <= 57) return 'num';
                if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122) || (code >= 0x00C0 && code <= 0x02AF) || (code >= 0x0300 && code <= 0x036F) || (code >= 0x1E00 && code <= 0x1EFF)) return 'latin';
                return 'sep';
            }

            function detectLatinLangStandalone(text, fallbackLang) {
                var baseFallback = String(fallbackLang || DOC_PRIMARY_LATIN_LANG || 'fr').toLowerCase().split(/[-_]/)[0];
                // Never let European word-scoring hijack African languages back to French/English!
                if (AFRICAN_LANG_SET[baseFallback]) {
                    return baseFallback;
                }
                var low = ' ' + text.toLowerCase() + ' ';
                var score = { fr: 0, en: 0, es: 0, de: 0, pt: 0, it: 0 };
                var count = function(re) { var m = low.match(re); return m ? m.length : 0; };
                if (/[éèêàâçôùûœîï]/i.test(text)) score.fr += 3;
                score.fr += count(/\\b(le|la|les|des|du|une|et|dans|pour|avec|est|sont|nous|vous|mais|pas|qui|que|sur|cette|chez|tout|très|être|avoir|fait|faire|aussi|comme|donc|alors)\\b/gi) * 2;
                if (/[ñ¿¡]/i.test(text)) score.es += 4;
                score.es += count(/\\b(el|los|las|del|para|con|por|una|pero|está|están|son|como|muy|más|todo|esta|este|desde|hasta|sobre|entre|también)\\b/gi) * 2;
                if (/[ãõ]/i.test(text)) score.pt += 4;
                score.pt += count(/\\b(não|são|para|com|uma|dos|das|mais|está|como|muito|tudo|esta|este|também|onde|quando|pode|você)\\b/gi) * 2;
                if (/[äöüß]/i.test(text)) score.de += 4;
                score.de += count(/\\b(der|die|das|und|mit|für|ist|nicht|ein|eine|den|dem|des|von|auf|aus|auch|aber|oder|wenn|sind)\\b/gi) * 2;
                score.it += count(/\\b(il|gli|della|delle|degli|che|non|sono|come|anche|questo|questa|tutto|molto|dopo|sempre|dove|quando)\\b/gi) * 2;
                score.en += count(/\\b(the|and|of|to|in|is|for|with|that|this|are|from|have|has|was|were|been|will|would|could|should|not|but|they|their|there|which|about|into|your|you|we|our|can|all|one|more|when|what|how|who|than|then|also|only|some|very|most|each|every|between|through|where|while|after|before|because)\\b/gi) * 2;

                var best = baseFallback;
                var bestScore = score[baseFallback] || 0;
                Object.keys(score).forEach(function(k) {
                    if (score[k] > bestScore) { bestScore = score[k]; best = k; }
                });
                if (best === baseFallback) return baseFallback;
                // Require clear evidence to switch away from the document's primary Latin language (prevents FR/EN voice mixing!)
                if ((score[baseFallback] || 0) === 0 && bestScore >= 4) return best;
                if (bestScore >= (score[baseFallback] || 0) + 6) return best;
                return baseFallback;
            }

            function toBcp47Standalone(code) {
                var c = String(code || 'fr').toLowerCase().split(/[-_]/)[0];
                var map = {
                    fr: 'fr-FR', en: 'en-US', ar: 'ar-SA', es: 'es-ES', de: 'de-DE', pt: 'pt-PT', it: 'it-IT',
                    ru: 'ru-RU', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR', he: 'he-IL', hi: 'hi-IN', el: 'el-GR',
                    ak: 'ak-GH', fon: 'fon-BJ', wo: 'wo-SN', ee: 'ee-GH', yo: 'yo-NG', ha: 'ha-NG',
                    sw: 'sw-KE', am: 'am-ET', rw: 'rw-RW', rn: 'rn-BI', om: 'om-ET', ti: 'ti-ET', mg: 'mg-MG', af: 'af-ZA'
                };
                return map[c] || 'fr-FR';
            }

            function segmentMultilingualStandalone(clean, role) {
                var tokens = [];
                var i = 0;
                while (i < clean.length) {
                    if (clean[i] >= '0' && clean[i] <= '9') {
                        var s = i;
                        while (i < clean.length && clean[i] >= '0' && clean[i] <= '9') i++;
                        if (i + 1 < clean.length && (clean[i] === '.' || clean[i] === ',') && clean[i + 1] >= '0' && clean[i + 1] <= '9') {
                            i++;
                            while (i < clean.length && clean[i] >= '0' && clean[i] <= '9') i++;
                        }
                        tokens.push({ kind: 'num', value: clean.slice(s, i), start: s, end: i });
                        continue;
                    }
                    var k = classifyTtsChar(clean[i]);
                    var st = i;
                    i++;
                    while (i < clean.length && classifyTtsChar(clean[i]) === k) i++;
                    tokens.push({ kind: k, value: clean.slice(st, i), start: st, end: i });
                }
                // Lock Latin primary language to document-level DOC_PRIMARY_LATIN_LANG so pages NEVER flip FR <-> EN
                var defaultLatin = DOC_PRIMARY_LATIN_LANG || 'fr';
                var langs = tokens.map(function(t, idx) {
                    if (t.kind === 'sep') return null;
                    if (t.kind === 'latin') {
                        var wc = t.value.trim().split(/\\s+/).filter(Boolean).length;
                        if (wc < 3) return defaultLatin;
                        return detectLatinLangStandalone(t.value, defaultLatin) || defaultLatin;
                    }
                    if (t.kind === 'num') {
                        var prev = null, next = null;
                        for (var p = idx - 1; p >= 0; p--) { if (tokens[p].kind !== 'sep') { prev = tokens[p].kind; break; } }
                        for (var n = idx + 1; n < tokens.length; n++) { if (tokens[n].kind !== 'sep') { next = tokens[n].kind; break; } }
                        if (prev && prev !== 'num') return prev === 'latin' ? defaultLatin : prev;
                        if (next && next !== 'num') return next === 'latin' ? defaultLatin : next;
                        return defaultLatin;
                    }
                    return t.kind;
                });
                var segments = [];
                var curLang = '', segS = 0, segE = 0;
                for (var idx = 0; idx < tokens.length; idx++) {
                    if (tokens[idx].kind === 'sep') continue;
                    var l = langs[idx] || defaultLatin;
                    if (!curLang) { curLang = l; segS = tokens[idx].start; segE = tokens[idx].end; }
                    else if (l === curLang) { segE = tokens[idx].end; }
                    else {
                        var txt = clean.slice(segS, segE).trim();
                        if (txt) segments.push({ text: txt, langCode: curLang, lang: curLang, role: role || 'body', bcp47: toBcp47Standalone(curLang), startOffset: segS });
                        curLang = l; segS = tokens[idx].start; segE = tokens[idx].end;
                    }
                }
                if (curLang) {
                    var lastTxt = clean.slice(segS, segE).trim();
                    if (lastTxt) segments.push({ text: lastTxt, langCode: curLang, lang: curLang, role: role || 'body', bcp47: toBcp47Standalone(curLang), startOffset: segS });
                }
                // Respectful language filter: read ONLY the document's primary language and skip embedded Quranic Arabic or foreign passages
                var primaryTarget = DOC_PRIMARY_IS_ARABIC ? 'ar' : (defaultLatin || 'fr');
                var filteredSegs = [];
                for (var fi = 0; fi < segments.length; fi++) {
                    if (segments[fi].langCode === primaryTarget) {
                        filteredSegs.push(segments[fi]);
                    } else if (filteredSegs.length > 0) {
                        filteredSegs[filteredSegs.length - 1].pauseAfterMs = Math.max(filteredSegs[filteredSegs.length - 1].pauseAfterMs || 0, 260);
                    }
                }
                return filteredSegs;
            }

            function getPageSpeechPayload(pageIndex) {
                activePageElsForTTS = [];
                var blocks = [];
                var fullText = '';
                if (pageIndex < 0 || pageIndex >= totalPages) return { text: '', blocks: [] };

                function extract(idx) {
                    if (idx < 0 || idx >= totalPages) return;
                    var pageEl = pageNodes[idx];
                    var pageBlocks = [];
                    var rawBlocks = pageEl.getAttribute('data-tts-blocks');
                    if (rawBlocks) {
                        try {
                            var parsed = JSON.parse(decodeURIComponent(rawBlocks));
                            if (Array.isArray(parsed) && parsed.length > 0) pageBlocks = parsed;
                        } catch (e) {}
                    }
                    if (pageBlocks.length === 0) {
                        var contentText = '';
                        var rawTts = pageEl.getAttribute('data-tts-text');
                        if (rawTts) {
                            try { contentText = decodeURIComponent(rawTts); } catch (e) { contentText = rawTts; }
                        }
                        if (!contentText || !contentText.trim()) {
                            var c = pageEl.querySelector('.document-page-content') || pageEl.querySelector('.text-wrapper') || pageEl.querySelector('.page-content') || pageEl;
                            contentText = c.textContent || '';
                        }
                        contentText = cleanStandaloneTtsText(contentText);
                        if (contentText) pageBlocks.push({ role: 'body', text: contentText });
                    }

                    var pageJoined = pageBlocks.map(function(b) {
                        return /[.!?؟]$/.test(b.text) ? b.text : (b.text + '.');
                    }).join(' ').trim();
                    if (!pageJoined) return;

                    var startOff = fullText.length + (fullText ? 2 : 0);
                    var localOff = startOff;
                    pageBlocks.forEach(function(b) {
                        blocks.push({ role: b.role || 'body', text: b.text, startOffset: localOff });
                        localOff += b.text.length + 2;
                    });
                    fullText += (fullText ? '. ' : '') + pageJoined;
                    var content = pageEl.querySelector('.document-page-content') || pageEl.querySelector('.text-wrapper') || pageEl.querySelector('.page-content') || pageEl;
                    if (content) activePageElsForTTS.push({ el: content, pageIdx: idx, startOffset: startOff, length: pageJoined.length });
                }

                extract(pageIndex);
                if (bookApi.isDoublePage() && pageIndex > 0 && pageIndex + 1 < totalPages) {
                    extract(pageIndex + 1);
                }
                return { text: fullText.trim(), blocks: blocks };
            }

            function findBestVoiceStandalone(langCode) {
                var base = langCode.toLowerCase().trim().split(/[-_]/)[0] || 'fr';
                if (lockedVoicesStandalone[base]) return lockedVoicesStandalone[base];
                loadVoices();
                var bcp = toBcp47Standalone(langCode).toLowerCase();
                var candidates = availableVoices.filter(function(v) {
                    if (!v.lang) return false;
                    var vl = v.lang.toLowerCase().replace('_', '-');
                    return vl === bcp || vl.indexOf(base + '-') === 0 || vl === base;
                });
                if (candidates.length === 0) return null;
                candidates.sort(function(a, b) {
                    var score = function(v) {
                        var s = 0;
                        var vl = (v.lang || '').toLowerCase().replace('_', '-');
                        var n = (v.name || '').toLowerCase();
                        if (vl === bcp) s += 40;
                        if (/natural|neural|online|premium|enhanced/i.test(n)) s += 50;
                        if (/google|microsoft|apple|samantha|thomas|maged|tarik|naayf|hamed|shakir/i.test(n)) s += 25;
                        if (base === 'ar') {
                            if (/hamed|maged|tarik|naayf|shakir|ali|ismael|male|homme/i.test(n)) s += 65;
                            if (/hoda|zariyah|salma|amina|female|femme/i.test(n)) s -= 25;
                        }
                        if (/espeak|compact|novelty/i.test(n)) s -= 40;
                        return s;
                    };
                    return score(b) - score(a);
                });
                lockedVoicesStandalone[base] = candidates[0];
                return candidates[0];
            }

            function clearSpeechWatchdog() {
                if (speechStartWatchdog) {
                    clearTimeout(speechStartWatchdog);
                    speechStartWatchdog = null;
                }
                if (pauseBetweenTimer) {
                    clearTimeout(pauseBetweenTimer);
                    pauseBetweenTimer = null;
                }
            }

            function cancelSpeaking() {
                ttsSessionId++;
                clearSpeechWatchdog();
                clearHighlightProgressTimer();
                clearStandaloneTtsHighlight();
                if (currentUtterance) {
                    currentUtterance.onend = null;
                    currentUtterance.onerror = null;
                    currentUtterance.onstart = null;
                    currentUtterance.onboundary = null;
                    currentUtterance = null;
                }
                if (window.speechSynthesis) {
                    try { window.speechSynthesis.cancel(); } catch (e) {}
                }
                if (currentHtmlAudio) {
                    try {
                        currentHtmlAudio.onended = null;
                        currentHtmlAudio.onerror = null;
                        currentHtmlAudio.ontimeupdate = null;
                        currentHtmlAudio.pause();
                        currentHtmlAudio.src = '';
                    } catch (e) {}
                    currentHtmlAudio = null;
                }
                if (currentHtmlAudioUrl) {
                    try { URL.revokeObjectURL(currentHtmlAudioUrl); } catch (e) {}
                    currentHtmlAudioUrl = null;
                }
            }

            function advanceAudioToNextPage(sessionId, fromPageIdx) {
                if (!isAudioPlaying || sessionId !== ttsSessionId) return;
                clearHighlightProgressTimer();
                clearStandaloneTtsHighlight();
                var currentIdx = typeof fromPageIdx === 'number' ? fromPageIdx : bookApi.getCurrentPageIndex();
                var step = (bookApi.isDoublePage() && currentIdx > 0) ? 2 : 1;
                var nextIdx = currentIdx + step;
                if (nextIdx < totalPages) {
                    bookApi.flip(nextIdx);
                    if (audioAdvanceTimeout) clearTimeout(audioAdvanceTimeout);
                    audioAdvanceTimeout = setTimeout(function() {
                        if (isAudioPlaying && sessionId === ttsSessionId) {
                            speakCurrentPage(nextIdx);
                        }
                    }, 520);
                } else {
                    stopAudio();
                }
            }

            function playViaLocalSpeechSynthesis(textToSpeak, segments, primaryLang, sessionId, allowRemoteFallback, activePageIdx) {
                var basePrimary = String(primaryLang || DOC_PRIMARY_LATIN_LANG || 'fr').toLowerCase().split(/[-_]/)[0];
                var canUseSpeechSynth = Boolean(window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function');
                if (!canUseSpeechSynth) {
                    if (allowRemoteFallback) {
                        playViaRemoteTts(textToSpeak, segments, primaryLang, sessionId, 0, activePageIdx);
                    } else {
                        showToast("Audio indisponible hors-ligne dans cette application. Ouvrez le fichier dans Chrome ou connectez-vous à Internet.", 4200);
                        stopAudio();
                    }
                    return;
                }

                loadVoices();
                // NEVER fall back to a wrong-language French/English device voice when the document language
                // has no genuine installed system voice (prevents literal mispronunciation of translated docs!)
                var matchedPrimaryVoice = findBestVoiceStandalone(basePrimary);
                if (AFRICAN_LANG_SET[basePrimary] || !matchedPrimaryVoice) {
                    if (allowRemoteFallback) {
                        playViaRemoteTts(textToSpeak, segments, primaryLang, sessionId, 0, activePageIdx);
                    } else {
                        showToast("Voix système indisponible pour cette langue (" + basePrimary.toUpperCase() + "). Téléchargez ce Flybook depuis Simplify pour embarquer l'audio.", 4500);
                        stopAudio();
                    }
                    return;
                }

                if (keepAliveInterval) clearInterval(keepAliveInterval);
                keepAliveInterval = setInterval(function() {
                    if (window.speechSynthesis && window.speechSynthesis.speaking && window.speechSynthesis.paused) {
                        try { window.speechSynthesis.resume(); } catch (e) {}
                    }
                }, 4000);

                function playSeg(segIndex) {
                    clearHighlightProgressTimer();
                    if (!isAudioPlaying || sessionId !== ttsSessionId) return;
                    if (segIndex >= segments.length) {
                        currentUtterance = null;
                        advanceAudioToNextPage(sessionId, activePageIdx);
                        return;
                    }

                    var seg = segments[segIndex];
                    var roleRate = seg.role === 'title' ? 0.9 : seg.role === 'subtitle' ? 0.95 : 1.0;
                    var effectiveRate = Math.max(0.5, Math.min(2.0, readingSpeed * roleRate));

                    var segWords = [];
                    var segWeightTotal = 0;
                    WORD_TOKEN_RE.lastIndex = 0;
                    var swm;
                    while ((swm = WORD_TOKEN_RE.exec(seg.text)) !== null) {
                        segWeightTotal += Math.max(2, swm[0].length + 1);
                        segWords.push({
                            offset: (seg.startOffset || 0) + swm.index,
                            length: swm[0].length,
                            word: swm[0],
                            weightEnd: segWeightTotal
                        });
                    }

                    try {
                        var utterance = new window.SpeechSynthesisUtterance(seg.text);
                        currentUtterance = utterance;
                        utterance.lang = seg.bcp47;
                        utterance.rate = effectiveRate;
                        utterance.pitch = seg.role === 'title' ? 0.94 : 1.0;

                        var bestVoice = findBestVoiceStandalone(seg.langCode) || matchedPrimaryVoice;
                        if (bestVoice) utterance.voice = bestVoice;

                        var started = false;
                        var sawRealBoundary = false;
                        clearSpeechWatchdog();
                        if (segIndex === 0) {
                            speechStartWatchdog = setTimeout(function() {
                                if (!started && isAudioPlaying && sessionId === ttsSessionId) {
                                    try { window.speechSynthesis.cancel(); } catch (e) {}
                                    currentUtterance = null;
                                    if (allowRemoteFallback) {
                                        playViaRemoteTts(textToSpeak, segments, primaryLang, sessionId, 0, activePageIdx);
                                    } else {
                                        showToast("Audio indisponible sur cette visionneuse. Ouvrez dans Chrome.", 3800);
                                        stopAudio();
                                    }
                                }
                            }, 2000);
                        }

                        utterance.onstart = function() {
                            started = true;
                            clearSpeechWatchdog();
                            if (segWords.length > 0) {
                                highlightStandaloneWord(segWords[0].offset, segWords[0].length, textToSpeak, segWords[0].word);
                            }
                            var segStartMs = Date.now();
                            var estDurMs = Math.max(550, (seg.text.length / (14.2 * effectiveRate)) * 1000);
                            var lastFallbackWi = 0;
                            clearHighlightProgressTimer();
                            highlightProgressTimer = setInterval(function() {
                                if (!isAudioPlaying || sessionId !== ttsSessionId || sawRealBoundary || segWords.length <= 1) {
                                    if (sawRealBoundary) clearHighlightProgressTimer();
                                    return;
                                }
                                var elapsedMs = Date.now() - segStartMs;
                                if (elapsedMs < 240) return;
                                var ratio = Math.min(0.999, Math.max(0, elapsedMs / estDurMs));
                                var targetW = ratio * segWeightTotal;
                                var wi = segWords.length - 1;
                                for (var k = 0; k < segWords.length; k++) {
                                    if (targetW <= segWords[k].weightEnd) { wi = k; break; }
                                }
                                if (wi !== lastFallbackWi) {
                                    lastFallbackWi = wi;
                                    highlightStandaloneWord(segWords[wi].offset, segWords[wi].length, textToSpeak, segWords[wi].word);
                                }
                            }, 85);
                        };

                        utterance.onboundary = function(ev) {
                            if (!isAudioPlaying || sessionId !== ttsSessionId) return;
                            sawRealBoundary = true;
                            clearHighlightProgressTimer();
                            var localIdx = typeof ev.charIndex === 'number' ? ev.charIndex : 0;
                            var localLen = typeof ev.charLength === 'number' ? ev.charLength : undefined;
                            var sl = seg.text.slice(localIdx, localIdx + (localLen || 32));
                            var wm = sl.match(WORD_START_RE);
                            highlightStandaloneWord((seg.startOffset || 0) + localIdx, localLen || (wm ? wm[0].length : 1), textToSpeak, wm ? wm[0] : '');
                        };

                        utterance.onend = function() {
                            clearSpeechWatchdog();
                            clearHighlightProgressTimer();
                            if (!isAudioPlaying || sessionId !== ttsSessionId || currentUtterance !== utterance) return;
                            var pauseMs = seg.pauseAfterMs || (/[.!?؟]$/.test(seg.text) ? 140 : 60);
                            pauseBetweenTimer = setTimeout(function() {
                                playSeg(segIndex + 1);
                            }, Math.max(30, Math.round(pauseMs / Math.max(0.75, readingSpeed))));
                        };

                        utterance.onerror = function(err) {
                            clearSpeechWatchdog();
                            clearHighlightProgressTimer();
                            if (sessionId !== ttsSessionId || currentUtterance !== utterance) return;
                            if (err && (err.error === 'interrupted' || err.error === 'canceled')) return;
                            if (!started && segIndex === 0 && allowRemoteFallback) {
                                playViaRemoteTts(textToSpeak, segments, primaryLang, sessionId, 0, activePageIdx);
                                return;
                            }
                            playSeg(segIndex + 1);
                        };

                        window.speechSynthesis.speak(utterance);
                    } catch (err) {
                        clearHighlightProgressTimer();
                        if (allowRemoteFallback) {
                            playViaRemoteTts(textToSpeak, segments, primaryLang, sessionId, 0, activePageIdx);
                        } else {
                            showToast("Lecture audio impossible sur cette visionneuse.", 3500);
                            stopAudio();
                        }
                    }
                }

                playSeg(0);
            }

            function playBase64AudioWithHighlight(audioBase64, mimeType, spokenJoined, sessionId, onEndedCb, onErrorCb) {
                if (!isAudioPlaying || sessionId !== ttsSessionId) return;
                try {
                    if (currentHtmlAudio) {
                        try {
                            currentHtmlAudio.onended = null;
                            currentHtmlAudio.onerror = null;
                            currentHtmlAudio.ontimeupdate = null;
                            currentHtmlAudio.pause();
                            currentHtmlAudio.src = '';
                        } catch (e) {}
                        currentHtmlAudio = null;
                    }
                    if (currentHtmlAudioUrl) {
                        try { URL.revokeObjectURL(currentHtmlAudioUrl); } catch (e) {}
                        currentHtmlAudioUrl = null;
                    }
                    var binStr = atob(audioBase64);
                    var bytes = new Uint8Array(binStr.length);
                    for (var i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
                    var blob = new Blob([bytes], { type: mimeType || 'audio/mpeg' });
                    var url = URL.createObjectURL(blob);
                    currentHtmlAudioUrl = url;
                    var audio = new Audio(url);
                    audio.playbackRate = readingSpeed;
                    currentHtmlAudio = audio;

                    var wordOffsets = [];
                    var totalWeight = 0;
                    WORD_TOKEN_RE.lastIndex = 0;
                    var wm;
                    while ((wm = WORD_TOKEN_RE.exec(spokenJoined)) !== null) {
                        totalWeight += Math.max(2, wm[0].length + 1);
                        wordOffsets.push({ offset: wm.index, length: wm[0].length, word: wm[0], weightEnd: totalWeight });
                    }
                    var lastWordIdx = -1;
                    var playStartedAtMs = Date.now();
                    var estDurSec = Math.max(1.0, spokenJoined.length / (14.5 * Math.max(0.65, readingSpeed)));

                    function syncRemoteWordHighlight() {
                        if (!isAudioPlaying || sessionId !== ttsSessionId || wordOffsets.length === 0) return;
                        var dur = (audio.duration && isFinite(audio.duration) && audio.duration > 0.1) ? audio.duration : estDurSec;
                        var curTime = audio.currentTime > 0 ? audio.currentTime : ((Date.now() - playStartedAtMs) / 1000);
                        var ratio = Math.min(0.999, Math.max(0, curTime / dur));
                        var targetW = ratio * totalWeight;
                        var wi = wordOffsets.length - 1;
                        for (var k = 0; k < wordOffsets.length; k++) {
                            if (targetW <= wordOffsets[k].weightEnd) { wi = k; break; }
                        }
                        if (wi !== lastWordIdx) {
                            lastWordIdx = wi;
                            highlightStandaloneWord(wordOffsets[wi].offset, wordOffsets[wi].length, spokenJoined, wordOffsets[wi].word);
                        }
                    }

                    audio.ontimeupdate = syncRemoteWordHighlight;
                    audio.onended = function() {
                        clearHighlightProgressTimer();
                        if (sessionId !== ttsSessionId) return;
                        onEndedCb();
                    };
                    audio.onerror = function() {
                        clearHighlightProgressTimer();
                        if (sessionId !== ttsSessionId) return;
                        onErrorCb();
                    };
                    var p = audio.play();
                    if (p && typeof p.then === 'function') {
                        p.then(function() {
                            if (isAudioPlaying && sessionId === ttsSessionId) {
                                playStartedAtMs = Date.now();
                                if (wordOffsets.length > 0) {
                                    lastWordIdx = 0;
                                    highlightStandaloneWord(wordOffsets[0].offset, wordOffsets[0].length, spokenJoined, wordOffsets[0].word);
                                }
                                clearHighlightProgressTimer();
                                highlightProgressTimer = setInterval(syncRemoteWordHighlight, 85);
                            }
                        }).catch(function() {
                            clearHighlightProgressTimer();
                            if (sessionId !== ttsSessionId) return;
                            onErrorCb();
                        });
                    }
                } catch (err) {
                    clearHighlightProgressTimer();
                    if (sessionId === ttsSessionId) onErrorCb();
                }
            }

            function getSinglePageTextAndEl(idx) {
                if (idx < 0 || idx >= totalPages) return null;
                var pageEl = pageNodes[idx];
                if (!pageEl) return null;
                var pageBlocks = [];
                var rawBlocks = pageEl.getAttribute('data-tts-blocks');
                if (rawBlocks) {
                    try {
                        var parsed = JSON.parse(decodeURIComponent(rawBlocks));
                        if (Array.isArray(parsed) && parsed.length > 0) pageBlocks = parsed;
                    } catch (e) {}
                }
                if (pageBlocks.length === 0) {
                    var contentText = '';
                    var rawTts = pageEl.getAttribute('data-tts-text');
                    if (rawTts) {
                        try { contentText = decodeURIComponent(rawTts); } catch (e) { contentText = rawTts; }
                    }
                    if (!contentText || !contentText.trim()) {
                        var c = pageEl.querySelector('.document-page-content') || pageEl.querySelector('.text-wrapper') || pageEl.querySelector('.page-content') || pageEl;
                        contentText = c.textContent || '';
                    }
                    contentText = cleanStandaloneTtsText(contentText);
                    if (contentText) pageBlocks.push({ role: 'body', text: contentText });
                }
                var joined = pageBlocks.map(function(b) {
                    return /[.!?؟]$/.test(b.text) ? b.text : (b.text + '.');
                }).join(' ').trim();
                var content = pageEl.querySelector('.document-page-content') || pageEl.querySelector('.text-wrapper') || pageEl.querySelector('.page-content') || pageEl;
                return {
                    pageIdx: idx,
                    text: joined,
                    elInfo: content ? { el: content, pageIdx: idx, startOffset: 0, length: Math.max(1, joined.length) } : null
                };
            }

            function playEmbeddedPagesSequence(pageQueue, queuePos, sessionId, activePageIdx, fallbackFn) {
                if (!isAudioPlaying || sessionId !== ttsSessionId) return;
                if (queuePos >= pageQueue.length) {
                    advanceAudioToNextPage(sessionId, activePageIdx);
                    return;
                }
                var item = pageQueue[queuePos];
                activePageElsForTTS = item.elInfo ? [item.elInfo] : [];
                playBase64AudioWithHighlight(
                    item.audio.a,
                    item.audio.m,
                    item.text,
                    sessionId,
                    function() {
                        playEmbeddedPagesSequence(pageQueue, queuePos + 1, sessionId, activePageIdx, fallbackFn);
                    },
                    function() {
                        if (typeof fallbackFn === 'function') fallbackFn();
                        else stopAudio();
                    }
                );
            }

            function playViaRemoteTts(textToSpeak, structuredSegments, primaryLang, sessionId, attempt, activePageIdx) {
                if (!isAudioPlaying || sessionId !== ttsSessionId) return;
                var tryNum = typeof attempt === 'number' ? attempt : 0;
                var resolvedLang = String(primaryLang || DOC_PRIMARY_LATIN_LANG || 'fr').toLowerCase().split(/[-_]/)[0];
                var isAfricanDoc = Boolean(AFRICAN_LANG_SET[resolvedLang]);
                var controller = typeof AbortController === 'function' ? new AbortController() : null;
                var timeoutId = setTimeout(function() {
                    if (controller) { try { controller.abort(); } catch (e) {} }
                }, isAfricanDoc ? 45000 : 25000);

                var spokenJoined = structuredSegments.map(function(s) { return s.text; }).join(' ');

                // Try exact selected Voice Library voice first, then /api/translation/tts fallback
                var tryVoiceLibrary = tryNum === 0 && Boolean(SELECTED_VOICE_ID);
                var endpointUrl = tryVoiceLibrary
                    ? (APP_SITE_URL + '/api/voices/synthesize')
                    : (APP_SITE_URL + '/api/translation/tts');
                var requestBody = tryVoiceLibrary
                    ? JSON.stringify({
                        voiceId: SELECTED_VOICE_ID,
                        readingStyle: SELECTED_READING_STYLE || 'narration',
                        langCode: resolvedLang,
                        text: textToSpeak.slice(0, 6000),
                        speed: 1.0,
                        compactAudio: true
                    })
                    : JSON.stringify({
                        text: textToSpeak.slice(0, 6000),
                        targetLang: resolvedLang,
                        voiceGender: 'male',
                        segments: structuredSegments.map(function(s) {
                            return {
                                text: s.text,
                                lang: s.langCode || resolvedLang,
                                role: s.role || 'body',
                                pauseBeforeMs: s.pauseBeforeMs || 0,
                                pauseAfterMs: s.pauseAfterMs || 0
                            };
                        }),
                        preferLinguistic: true
                    });

                // Use CORS-simple Content-Type (text/plain) so downloaded files bypass OPTIONS preflight blocks
                fetch(endpointUrl, {
                    method: 'POST',
                    mode: 'cors',
                    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
                    signal: controller ? controller.signal : undefined,
                    body: requestBody
                })
                .then(function(res) {
                    clearTimeout(timeoutId);
                    if (!res.ok) throw new Error('HTTP ' + res.status);
                    return res.json();
                })
                .then(function(data) {
                    if (!isAudioPlaying || sessionId !== ttsSessionId) return;
                    if (!data || !data.audioBase64) throw new Error('Audio vide');
                    playBase64AudioWithHighlight(
                        data.audioBase64,
                        data.mimeType || 'audio/mpeg',
                        spokenJoined,
                        sessionId,
                        function() { advanceAudioToNextPage(sessionId, activePageIdx); },
                        function() {
                            playViaLocalSpeechSynthesis(textToSpeak, structuredSegments, primaryLang, sessionId, false, activePageIdx);
                        }
                    );
                })
                .catch(function() {
                    clearTimeout(timeoutId);
                    if (!isAudioPlaying || sessionId !== ttsSessionId) return;
                    if (tryNum < 2 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
                        setTimeout(function() {
                            if (isAudioPlaying && sessionId === ttsSessionId) {
                                playViaRemoteTts(textToSpeak, structuredSegments, primaryLang, sessionId, tryNum + 1, activePageIdx);
                            }
                        }, 450 * (tryNum + 1));
                        return;
                    }
                    playViaLocalSpeechSynthesis(textToSpeak, structuredSegments, primaryLang, sessionId, false, activePageIdx);
                });
            }

            function speakCurrentPage(expectedPageIdx) {
                if (!isAudioPlaying) return;
                if (audioAdvanceTimeout) {
                    clearTimeout(audioAdvanceTimeout);
                    audioAdvanceTimeout = null;
                }
                cancelSpeaking();
                var sessionId = ttsSessionId;

                var currentIndex = (typeof expectedPageIdx === 'number' && expectedPageIdx >= 0 && expectedPageIdx < totalPages)
                    ? expectedPageIdx
                    : bookApi.getCurrentPageIndex();

                // PRIORITY 1: 100% Offline Embedded Page Audio (exact selected voice, reading style & translated language!)
                var pageIndicesInSpread = [currentIndex];
                if (bookApi.isDoublePage() && currentIndex > 0 && currentIndex + 1 < totalPages) {
                    pageIndicesInSpread.push(currentIndex + 1);
                }
                var embeddedQueue = [];
                var hasAllEmbedded = true;
                for (var pi = 0; pi < pageIndicesInSpread.length; pi++) {
                    var pIdx = pageIndicesInSpread[pi];
                    var singleInfo = getSinglePageTextAndEl(pIdx);
                    if (!singleInfo || !singleInfo.text) continue;
                    var emb = EMBEDDED_PAGE_AUDIO && EMBEDDED_PAGE_AUDIO[String(pIdx)];
                    if (emb && emb.a) {
                        embeddedQueue.push({
                            pageIdx: pIdx,
                            text: singleInfo.text,
                            elInfo: singleInfo.elInfo,
                            audio: emb
                        });
                    } else {
                        hasAllEmbedded = false;
                        break;
                    }
                }
                if (hasAllEmbedded && embeddedQueue.length > 0) {
                    playEmbeddedPagesSequence(embeddedQueue, 0, sessionId, currentIndex, function() {
                        // Rare decode failure fallback: retry remote/local
                        var fallbackPayload = getPageSpeechPayload(currentIndex);
                        var fallbackSegs = [{ text: fallbackPayload.text, langCode: DOC_PRIMARY_LATIN_LANG || 'fr', lang: DOC_PRIMARY_LATIN_LANG || 'fr', role: 'body', bcp47: toBcp47Standalone(DOC_PRIMARY_LATIN_LANG || 'fr'), startOffset: 0 }];
                        playViaRemoteTts(fallbackPayload.text, fallbackSegs, DOC_PRIMARY_LATIN_LANG || 'fr', sessionId, 0, currentIndex);
                    });
                    return;
                }

                // PRIORITY 2 & 3: Remote Voice Library / TTS or strict language-matched system voice
                var payload = getPageSpeechPayload(currentIndex);
                var textToSpeak = payload.text;
                var blocks = payload.blocks;
                if (!textToSpeak) {
                    textToSpeak = 'Page ' + (currentIndex + 1);
                    blocks = [{ role: 'body', text: textToSpeak, startOffset: 0 }];
                }

                var segments = [];
                blocks.forEach(function(blk) {
                    var blkSegs = segmentMultilingualStandalone(blk.text, blk.role);
                    blkSegs.forEach(function(s, sIdx) {
                        s.startOffset = (blk.startOffset || 0) + (s.startOffset || 0);
                        s.pauseBeforeMs = sIdx === 0 ? (blk.role === 'title' ? 120 : blk.role === 'subtitle' ? 80 : 0) : 0;
                        s.pauseAfterMs = sIdx === blkSegs.length - 1 ? (blk.role === 'title' ? 200 : blk.role === 'subtitle' ? 140 : 60) : 0;
                        segments.push(s);
                    });
                });

                if (segments.length === 0) {
                    advanceAudioToNextPage(sessionId, currentIndex);
                    return;
                }

                var primaryLang = DOC_PRIMARY_LATIN_LANG || segments[0].langCode || 'fr';
                var isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;

                if (isOnline) {
                    playViaRemoteTts(textToSpeak, segments, primaryLang, sessionId, 0, currentIndex);
                    return;
                }

                playViaLocalSpeechSynthesis(textToSpeak, segments, primaryLang, sessionId, false, currentIndex);
            }

            function startAudio() {
                isAudioPlaying = true;
                var btn = document.getElementById('audio-btn');
                var icon = document.getElementById('audio-icon');
                var txt = document.getElementById('audio-btn-text');
                if (btn) btn.classList.add('audio-active');
                if (icon) icon.textContent = '⏹️';
                if (txt) txt.textContent = 'Arrêter';
                if (window.speechSynthesis && window.speechSynthesis.paused) {
                    try { window.speechSynthesis.resume(); } catch (e) {}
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
                var btn = document.getElementById('audio-btn');
                var icon = document.getElementById('audio-icon');
                var txt = document.getElementById('audio-btn-text');
                if (btn) btn.classList.remove('audio-active');
                if (icon) icon.textContent = '🔊';
                if (txt) txt.textContent = 'Audio';
            }

            // Wire Navigation & Actions
            var prevBtn = document.getElementById('prev-btn');
            var nextBtn = document.getElementById('next-btn');
            var audioBtn = document.getElementById('audio-btn');
            var fsBtn = document.getElementById('fs-btn');
            var pdfBtn = document.getElementById('pdf-btn');

            if (prevBtn) prevBtn.addEventListener('click', function() {
                if (isAudioPlaying) stopAudio();
                bookApi.flipPrev();
            });
            if (nextBtn) nextBtn.addEventListener('click', function() {
                if (isAudioPlaying) stopAudio();
                bookApi.flipNext();
            });
            if (audioBtn) audioBtn.addEventListener('click', function() {
                if (isAudioPlaying) stopAudio(); else startAudio();
            });
            if (fsBtn) fsBtn.addEventListener('click', function() {
                if (!document.fullscreenElement) {
                    if (document.documentElement.requestFullscreen) {
                        document.documentElement.requestFullscreen().catch(function() {});
                    }
                } else if (document.exitFullscreen) {
                    document.exitFullscreen().catch(function() {});
                }
            });
            if (pdfBtn) pdfBtn.addEventListener('click', function() {
                window.print();
            });

            window.addEventListener('keydown', function(e) {
                if (e.key === 'ArrowLeft') { if (isAudioPlaying) stopAudio(); bookApi.flipPrev(); }
                if (e.key === 'ArrowRight') { if (isAudioPlaying) stopAudio(); bookApi.flipNext(); }
                if (e.key === 'Escape') { closeTOC(); stopAudio(); }
            });

            window.addEventListener('beforeunload', cancelSpeaking);

            // Like & Dislike Reactions (Synced with API + offline localStorage fallback)
            var likeBtn = document.getElementById('like-btn');
            var dislikeBtn = document.getElementById('dislike-btn');
            var likeCountEl = document.getElementById('like-count');
            var dislikeCountEl = document.getElementById('dislike-count');
            var reactionState = { likes: 0, dislikes: 0, userReaction: null };

            function getOrCreateVoterKey() {
                try {
                    var k = localStorage.getItem('simplify_flipbook_voter_key');
                    if (k && k.length >= 8) return k;
                    k = 'v_' + Math.random().toString(36).slice(2) + '_' + Date.now().toString(36);
                    localStorage.setItem('simplify_flipbook_voter_key', k);
                    return k;
                } catch (e) {
                    return 'v_local_' + Date.now().toString(36);
                }
            }

            function renderReactions() {
                if (likeCountEl) likeCountEl.textContent = String(reactionState.likes);
                if (dislikeCountEl) dislikeCountEl.textContent = String(reactionState.dislikes);
                if (likeBtn) {
                    likeBtn.classList.toggle('react-like-active', reactionState.userReaction === 'like');
                }
                if (dislikeBtn) {
                    dislikeBtn.classList.toggle('react-dislike-active', reactionState.userReaction === 'dislike');
                }
            }

            function loadReactions() {
                if (!REACTION_TARGET_ID) return;
                try {
                    var cached = localStorage.getItem('simplify_flipbook_react_' + REACTION_TARGET_ID);
                    if (cached) {
                        var parsed = JSON.parse(cached);
                        if (parsed && typeof parsed.likes === 'number') {
                            reactionState = parsed;
                            renderReactions();
                        }
                    }
                } catch (e) {}

                var voterKey = getOrCreateVoterKey();
                fetch(APP_SITE_URL + '/api/flipbooks/reactions/' + encodeURIComponent(REACTION_TARGET_ID) + '?voterKey=' + encodeURIComponent(voterKey))
                    .then(function(r) { return r.ok ? r.json() : null; })
                    .then(function(data) {
                        if (!data || !data.success) return;
                        reactionState = {
                            likes: Number(data.likes) || 0,
                            dislikes: Number(data.dislikes) || 0,
                            userReaction: data.userReaction === 'like' || data.userReaction === 'dislike' ? data.userReaction : null
                        };
                        renderReactions();
                        try { localStorage.setItem('simplify_flipbook_react_' + REACTION_TARGET_ID, JSON.stringify(reactionState)); } catch (e) {}
                    })
                    .catch(function() {});
            }

            function submitReaction(type) {
                var prev = reactionState.userReaction;
                var nextReaction = prev === type ? null : type;
                if (prev === 'like') reactionState.likes = Math.max(0, reactionState.likes - 1);
                if (prev === 'dislike') reactionState.dislikes = Math.max(0, reactionState.dislikes - 1);
                if (nextReaction === 'like') reactionState.likes += 1;
                if (nextReaction === 'dislike') reactionState.dislikes += 1;
                reactionState.userReaction = nextReaction;
                renderReactions();
                try {
                    if (REACTION_TARGET_ID) {
                        localStorage.setItem('simplify_flipbook_react_' + REACTION_TARGET_ID, JSON.stringify(reactionState));
                    }
                } catch (e) {}

                if (!REACTION_TARGET_ID) return;
                var voterKey = getOrCreateVoterKey();
                fetch(APP_SITE_URL + '/api/flipbooks/reactions/vote', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        documentId: REACTION_TARGET_ID,
                        targetId: REACTION_TARGET_ID,
                        reaction: nextReaction || 'none',
                        voterKey: voterKey
                    })
                })
                .then(function(r) { return r.ok ? r.json() : null; })
                .then(function(data) {
                    if (!data || !data.success) return;
                    reactionState = {
                        likes: Number(data.likes) || 0,
                        dislikes: Number(data.dislikes) || 0,
                        userReaction: data.userReaction === 'like' || data.userReaction === 'dislike' ? data.userReaction : null
                    };
                    renderReactions();
                    try { localStorage.setItem('simplify_flipbook_react_' + REACTION_TARGET_ID, JSON.stringify(reactionState)); } catch (e) {}
                })
                .catch(function() {});
            }

            if (likeBtn) likeBtn.addEventListener('click', function() { submitReaction('like'); });
            if (dislikeBtn) dislikeBtn.addEventListener('click', function() { submitReaction('dislike'); });
            try { loadReactions(); } catch (e) {}

            // Responsive Resize & Image Load Re-Fit
            var resizeTimer = null;
            window.addEventListener('resize', function() {
                if (resizeTimer) clearTimeout(resizeTimer);
                resizeTimer = setTimeout(function() {
                    bookApi.refreshLayout();
                }, 80);
            });

            try {
                if (document.fonts && document.fonts.ready) {
                    document.fonts.ready.then(runFit).catch(function() {});
                }
            } catch (e) {}
            var scalerImgs = document.querySelectorAll('.page-scaler img');
            for (var ii = 0; ii < scalerImgs.length; ii++) {
                if (scalerImgs[ii].complete) runFit();
                else scalerImgs[ii].addEventListener('load', runFit);
            }

            setTimeout(runFit, 80);
            setTimeout(runFit, 350);
            setTimeout(runFit, 1000);
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', bootFlipbook);
        } else {
            bootFlipbook();
        }
    })();
    </script>
</body>
</html>`;
}
