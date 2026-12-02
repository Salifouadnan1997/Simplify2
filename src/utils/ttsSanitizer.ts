import { SmartDocument } from '../types';
import { detectDocumentLanguageLocally } from './languageDetector';
import { sanitizeRichHtml } from '../lib/sanitizeHtml';

export type SpeechBlockRole = 'title' | 'subtitle' | 'body' | 'list';

export interface StructuredSpeechBlock {
  role: SpeechBlockRole;
  text: string;
  startOffset?: number;
}

/**
 * Sanitizes and cleans text specifically for Text-to-Speech (TTS) engines:
 * - Preserves natural sentence/clause punctuation (., !, ?, ؟, ,, ;, :, ،, ؛)
 * - Eliminates ALL asterisks (*, **, ***) so voices never say "astérisque"
 * - Eliminates decorative dashes, lines, dividers while preserving intra-word hyphens (e.g. "peut-être")
 * - Eliminates standalone pagination markers ("- 2 -", "--- Page 1 ---", "Page 2/10")
 * - Strips all bullet and decorative symbols (•, ·, ▪, #, ~, |, <>, etc.)
 * - Normalizes multi-part dotted numbering ("1.1.2.") into clean spoken digits ("1 1 2,")
 */
export function cleanTextForTts(raw: string): string {
  if (!raw) return "";

  // 1. Preserve sentence breaks at heading & paragraph boundaries so titles don't collide with body text
  let t = raw
    .replace(/<br\s*\/?>/gi, ". ")
    .replace(/<\/(h[1-6])>/gi, ". ")
    .replace(/<\/(p|div|tr|li|section|article)>/gi, ". ")
    .replace(/<[^>]+>/g, " ");

  // 2. Decode common HTML entities
  t = t
    .replace(/&middot;|&bull;|&sdot;|&ast;/gi, " ")
    .replace(/&hellip;/gi, ", ")
    .replace(/&mdash;|&ndash;/gi, ", ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, " et ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");

  // 3. Remove markdown links [label](url) -> label
  t = t.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

  // 4. Remove explicit page headers/footers (e.g. "--- Page 1 ---", "- 2 -", "— 14 —")
  t = t
    .replace(/^[-–—=\s*]*Page\s+\d+(?:\s*\/\s*\d+)?[-–—=\s*]*$/gim, " ")
    .replace(/[-–—=*]{2,}\s*Page\s*\d+\s*[-–—=*]{2,}/gi, " ")
    .replace(/(?:^|[\s\n]|[-–—=*])(?:[-–—]{1,3}\s+\d{1,4}\s+[-–—]{1,3}|[-–—]{2,}\s*\d{1,4}\s*[-–—]{2,})(?=$|[\s\n]|[^\d])/gm, " ");

  // 5. Remove ALL asterisks, hashes, backticks, tildes, pipes, carets, and decorative symbols
  t = t.replace(/[*#`_~|\\^¤§†‡¶]/g, " ");

  // 6. Remove horizontal ellipsis (… / U+2026) and bullet characters
  t = t.replace(/…/g, ", ");
  t = t.replace(/[•·▪▫◦●○◆◇■□★☆►▶✓✔✕✖❖➤➔→←↑↓※\u2022\u00B7\u25E6\u2043\u2219\u2024\u2025\u2027\u22C5]/g, " ");

  // 7. Remove repeated dashes, underscores, equals, slashes, angle brackets
  t = t.replace(/[-_—–=<>\/]{2,}/g, " ");

  // 8. Remove dashes/hyphens not strictly inside a single word (preserve "peut-être", "Jean-Luc")
  t = t
    .replace(/[—–]/g, ", ")
    .replace(/(^|[\s,.;:!?()\[\]«»"'])-+/g, "$1 ")
    .replace(/-+(?=[\s,.;:!?()\[\]«»"']|$)/g, " ")
    .replace(/\s+\/\s+/g, ", ");

  // 9. Normalize multi-dot numbering (e.g. "1.1.2." -> "1 1 2,")
  t = t.replace(/(^|[^\d])(\d+(?:\.\d+){2,})\.?/g, (_m, prefix: string, numGroup: string) => {
    return `${prefix}${numGroup.replace(/\./g, " ")}, `;
  });

  // 10. Replace multiple dots (with or without spaces: "...", "....", ". . . .")
  t = t.replace(/(?:\s*\.){2,}\s*/g, ", ");
  t = t.replace(/\.{2,}/g, ", ");

  // 11. Remove isolated punctuation surrounded by whitespace
  t = t.replace(/\s+\.\s+/g, ". ");
  t = t.replace(/\s+[,;:،؛]\s+/g, ", ");
  t = t.replace(/([!?؟])\s*\./g, "$1");
  t = t.replace(/([,:;،؛])\s*\./g, "$1");

  // 12. Replace repetitive punctuation
  t = t.replace(/[,;،؛]{2,}/g, ", ");
  t = t.replace(/([.!?؟])\s*\1+/g, "$1");

  // 13. Collapse whitespace
  t = t.replace(/\s+/g, " ").trim();

  // 14. Clean any trailing/leading decorative symbols (keep terminal .!?؟)
  t = t.replace(/^[,.;:\-–—*_\s]+|[,;\-–—*_\s]+$/g, "").trim();

  // Ensure at least one speakable letter or digit exists
  if (!/[\p{L}\p{N}]/u.test(t)) return "";

  return t;
}

/**
 * Removes embedded foreign-script passages (especially Quranic/Arabic script or other non-Latin scripts)
 * when the document's primary reading language is a different language (e.g. French or English),
 * leaving a clean brief pause so the reader never mispronounces Quranic verses or foreign quotes.
 */
export function stripEmbeddedForeignScripts(text: string, primaryLang: string): string {
  if (!text) return "";
  const base = (primaryLang || "fr").toLowerCase().trim().split(/[-_]/)[0] || "fr";
  let out = text;

  // When primary language is NOT Arabic, remove all Arabic & Quranic Unicode blocks (letters, diacritics, tajwid signs, presentation forms)
  if (base !== "ar") {
    out = out.replace(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+/g, ", ");
  }

  // When primary language is a Latin language, remove other non-Latin scripts (Hebrew, Cyrillic, CJK, Kana, Hangul, Devanagari, Greek)
  const latinCodes = new Set([
    "fr", "en", "es", "pt", "de", "it", "nl", "tr", "pl", "sv",
    "ha", "yo", "ak", "wo", "ee", "fon", "rw", "rn", "om", "mg", "af", "sw",
  ]);
  if (latinCodes.has(base)) {
    out = out.replace(
      /[\u0590-\u05FF\u0400-\u04FF\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u30FF\uAC00-\uD7AF\u1100-\u11FF\u0900-\u097F\u0370-\u03FF]+/g,
      ", "
    );
  }

  // Clean empty brackets/quotes and duplicated commas left by removed passages
  out = out
    .replace(/\(\s*[,;:\s]*\)/g, " ")
    .replace(/\[\s*[,;:\s]*\]/g, " ")
    .replace(/«\s*[,;:\s]*»/g, " ")
    .replace(/"\s*[,;:\s]*"/g, " ")
    .replace(/(?:,\s*){2,}/g, ", ")
    .replace(/([.!?])\s*,+/g, "$1 ")
    .replace(/\s+/g, " ")
    .replace(/^[,;\s]+|[,;\s]+$/g, "")
    .trim();

  return /[\p{L}\p{N}]/u.test(out) ? out : "";
}

/**
 * Classifies plain text lines/blocks into title, subtitle, list, or body when HTML tags are absent.
 */
export function classifyPlainTextBlockRole(line: string): SpeechBlockRole {
  const trimmed = line.trim();
  if (!trimmed) return 'body';
  if (/^(?:chapitre|chapter|partie|part|titre|section|introduction|conclusion|sommaire|table des matières|préface|avant-propos|annexe|الفصل|الباب|مقدمة|خاتمة)\b/i.test(trimmed) && trimmed.length <= 100) {
    return 'title';
  }
  if (/^(?:[•\-–—*]|\d+[.)]|[a-z]\))\s+/i.test(trimmed)) {
    return 'list';
  }
  const hasEndSentencePunct = /[.!?؟]$/.test(trimmed);
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (!hasEndSentencePunct && words.length >= 1 && words.length <= 12 && trimmed.length <= 85) {
    if (trimmed === trimmed.toUpperCase() && /[A-ZÀ-Ÿ]/.test(trimmed)) {
      return 'title';
    }
    return 'subtitle';
  }
  return 'body';
}

/**
 * Extracts structured blocks (title, subtitle, list, body) from an HTML string or DOM element
 * so TTS engines read titles, subtitles, and paragraphs with distinct intonation and pauses.
 */
export function extractStructuredSpeechBlocksFromHtml(htmlOrElement: string | HTMLElement): StructuredSpeechBlock[] {
  const blocks: StructuredSpeechBlock[] = [];
  if (!htmlOrElement) return blocks;

  const pushBlock = (role: SpeechBlockRole, rawText: string) => {
    const cleaned = cleanTextForTts(rawText);
    if (!cleaned || cleaned.includes("Nouvelle page... Écrivez ou dictez")) return;
    blocks.push({ role, text: cleaned });
  };

  if (typeof document !== 'undefined') {
    let root: HTMLElement;
    if (typeof htmlOrElement === 'string') {
      root = document.createElement('div');
      root.innerHTML = sanitizeRichHtml(htmlOrElement);
    } else {
      root = htmlOrElement;
    }

    const blockTags = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'LI', 'BLOCKQUOTE', 'DIV', 'SECTION', 'ARTICLE', 'TR']);
    const walk = (node: Node) => {
      if (node.nodeType === 3) {
        const txt = (node.textContent || '').trim();
        if (txt) {
          pushBlock(classifyPlainTextBlockRole(txt), txt);
        }
        return;
      }
      if (node.nodeType !== 1) return;
      const el = node as HTMLElement;
      const tag = el.tagName.toUpperCase();
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || el.classList.contains('pagination-num')) {
        return;
      }

      if (tag === 'H1') {
        pushBlock('title', el.textContent || '');
        return;
      }
      if (/^H[2-6]$/.test(tag)) {
        pushBlock('subtitle', el.textContent || '');
        return;
      }
      if (tag === 'LI') {
        pushBlock('list', el.textContent || '');
        return;
      }

      // Check if this container directly holds child block elements
      const hasNestedBlock = Array.from(el.children).some((child) =>
        blockTags.has(child.tagName.toUpperCase())
      );

      if (hasNestedBlock) {
        for (let i = 0; i < el.childNodes.length; i++) {
          walk(el.childNodes[i]);
        }
        return;
      }

      // Leaf block element (<p>, <div>, etc.): check if it's purely bold/large heading text
      const rawText = (el.textContent || '').trim();
      if (!rawText) return;

      const boldChild = el.querySelector('strong, b');
      const isPurelyBoldShort =
        boldChild &&
        (boldChild.textContent || '').trim().length >= rawText.length * 0.85 &&
        rawText.length <= 95 &&
        !/[.!?؟]$/.test(rawText);

      const fontSizePx = parseFloat(el.style?.fontSize || '0');
      let role: SpeechBlockRole = 'body';
      if (fontSizePx >= 24 && rawText.length <= 110) {
        role = 'title';
      } else if ((fontSizePx >= 18 || isPurelyBoldShort) && rawText.length <= 110) {
        role = 'subtitle';
      } else {
        const lines = rawText.split(/\n+/).map((l) => l.trim()).filter(Boolean);
        if (lines.length > 1) {
          for (const line of lines) {
            pushBlock(classifyPlainTextBlockRole(line), line);
          }
          return;
        }
        role = classifyPlainTextBlockRole(rawText);
      }
      pushBlock(role, rawText);
    };

    for (let i = 0; i < root.childNodes.length; i++) {
      walk(root.childNodes[i]);
    }
    return blocks;
  }

  // Fallback for non-DOM environments
  if (typeof htmlOrElement === 'string') {
    const lines = htmlOrElement
      .replace(/<(h1)[^>]*>([\s\S]*?)<\/\1>/gi, '\n[[TITLE]]$2\n')
      .replace(/<(h[2-6])[^>]*>([\s\S]*?)<\/\1>/gi, '\n[[SUBTITLE]]$2\n')
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n[[LIST]]$1\n')
      .replace(/<\/(p|div|tr)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .split(/\n+/);

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('[[TITLE]]')) {
        pushBlock('title', trimmed.slice(9));
      } else if (trimmed.startsWith('[[SUBTITLE]]')) {
        pushBlock('subtitle', trimmed.slice(12));
      } else if (trimmed.startsWith('[[LIST]]')) {
        pushBlock('list', trimmed.slice(8));
      } else {
        pushBlock(classifyPlainTextBlockRole(trimmed), trimmed);
      }
    }
  }
  return blocks;
}

/**
 * Extracts structured speech blocks from a SmartDocument page (HTML + PDF text layer + elements).
 */
export function extractStructuredPageBlocksForTts(doc: SmartDocument, pageIndex: number): StructuredSpeechBlock[] {
  const blocks: StructuredSpeechBlock[] = [];

  try {
    let pages: string[] = [];
    if (doc.content) {
      if (typeof doc.content === "string" && doc.content.trim().startsWith("[")) {
        const parsed = JSON.parse(doc.content);
        pages = Array.isArray(parsed) ? parsed : [doc.content];
      } else {
        pages = [doc.content];
      }
    }
    const html = pages[pageIndex] || "";
    if (html && html.trim()) {
      blocks.push(...extractStructuredSpeechBlocksFromHtml(html));
    }
  } catch {}

  if (blocks.length === 0 && doc.pageTextLayers && doc.pageTextLayers[pageIndex]) {
    const textLayer = doc.pageTextLayers[pageIndex];
    if (Array.isArray(textLayer) && textLayer.length > 0) {
      const joined = textLayer
        .map((item: any) => item.text || item.str || "")
        .filter((s: string) => s && s.trim().length > 0)
        .join(" ");
      const cleaned = cleanTextForTts(joined);
      if (cleaned) {
        blocks.push({ role: 'body', text: cleaned });
      }
    }
  }

  if (doc.elements && doc.elements.length > 0) {
    const pageEls = doc.elements.filter((el) => el.pageIndex === pageIndex && el.type === "text" && el.content);
    for (const el of pageEls) {
      const elBlocks = extractStructuredSpeechBlocksFromHtml(el.content || "");
      for (const b of elBlocks) {
        const role: SpeechBlockRole =
          el.headingLevel === 1 || (el.fontSize || 0) >= 24
            ? 'title'
            : el.headingLevel === 2 || (el.fontSize || 0) >= 18
              ? 'subtitle'
              : b.role;
        blocks.push({ role, text: b.text });
      }
    }
  }

  return blocks;
}

const ALL_DETECTABLE_READING_LANGS = new Set([
  'fr', 'en', 'es', 'pt', 'de', 'it', 'nl', 'tr', 'pl', 'sv',
  'ar', 'he', 'ru', 'zh', 'ja', 'ko', 'hi',
  'sw', 'ha', 'yo', 'ak', 'wo', 'ee', 'fon', 'am', 'rw', 'rn', 'om', 'ti', 'mg', 'af',
]);

/**
 * Detects the primary reading language across the entire document — supporting ALL 30 languages
 * (European, Arabic/RTL, Asian, and all 13 African languages including Twi, Fon, Yoruba, Hausa,
 * Wolof, Éwé, Amharic, Swahili, etc.) so Flybook ALWAYS reads with the right language engine.
 */
export function detectDocumentPrimaryLatinLanguage(doc: SmartDocument): string {
  const samples: string[] = [];
  if (doc.title) samples.push(doc.title);

  try {
    let pages: string[] = [];
    if (typeof doc.content === 'string' && doc.content.trim().startsWith('[')) {
      const parsed = JSON.parse(doc.content);
      if (Array.isArray(parsed)) pages = parsed;
    } else if (typeof doc.content === 'string') {
      pages = [doc.content];
    }
    const maxSamplePages = Math.min(pages.length, 12);
    for (let i = 0; i < maxSamplePages; i++) {
      const plain = String(pages[i] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (plain && !plain.includes('Nouvelle page...')) {
        samples.push(plain.slice(0, 900));
      }
      if (samples.join(' ').length > 6500) break;
    }
  } catch {}

  if (samples.join(' ').length < 200 && Array.isArray(doc.pageTextLayers)) {
    for (let i = 0; i < Math.min(doc.pageTextLayers.length, 6); i++) {
      const layer = doc.pageTextLayers[i];
      if (Array.isArray(layer)) {
        samples.push(layer.map((it: any) => it.text || it.str || '').join(' ').slice(0, 900));
      }
    }
  }

  // Also check explicit language metadata if present on the document object
  const explicitLang = String((doc as any)?.language || (doc as any)?.targetLang || '').toLowerCase().trim().split(/[-_]/)[0];
  if (explicitLang && ALL_DETECTABLE_READING_LANGS.has(explicitLang)) {
    return explicitLang;
  }

  const combined = samples.join(' ').trim();
  if (!combined) return 'fr';

  // Detect on FULL text (preserving Arabic, Ethiopic, CJK, Cyrillic, and African extended Latin letters!)
  const det = detectDocumentLanguageLocally(combined.slice(0, 9000));
  if (det?.code && ALL_DETECTABLE_READING_LANGS.has(det.code)) {
    return det.code;
  }
  return 'fr';
}

/**
 * Detects the best reading language for a specific Flybook page, falling back to the
 * document-wide detected language when the page is too short (e.g. a cover or short heading).
 */
export function detectPageReadingLanguage(pageText: string, docFallbackLang: string): string {
  const clean = (pageText || '').trim();
  if (clean.length < 30) {
    return docFallbackLang || 'fr';
  }
  const det = detectDocumentLanguageLocally(clean.slice(0, 4000));
  if (
    det?.code &&
    ALL_DETECTABLE_READING_LANGS.has(det.code) &&
    det.confidence >= 45
  ) {
    return det.code;
  }
  return docFallbackLang || 'fr';
}

/**
 * Extracts all readable text from a page of SmartDocument:
 * - Checks HTML content
 * - Checks PDF text layer (pageTextLayers) if HTML content is empty (for imported PDF documents!)
 * - Checks Document elements (text elements)
 */
export function extractPageTextForTts(doc: SmartDocument, pageIndex: number): string {
  const blocks = extractStructuredPageBlocksForTts(doc, pageIndex);
  if (blocks.length > 0) {
    return blocks
      .map((b) => (/[.!?؟]$/.test(b.text) ? b.text : `${b.text}.`))
      .join(' ');
  }
  return '';
}
