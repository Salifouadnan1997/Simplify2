import { PDFDocument, PDFName, PDFString, PDFHexString, PDFArray, PDFDict, PDFNumber, PDFNull, PDFRef } from 'pdf-lib';
import { DocumentBookmark, DocumentElement, DocumentLink, SmartDocument } from '../types';

export interface ExtractedRawPdfLink {
  id: string;
  pageIndex: number;
  x: number; // in targetW px (e.g. 0..800)
  y: number; // in targetH px (e.g. 0..1122)
  width: number;
  height: number;
  linkData: DocumentLink;
}

/**
 * Resolves a PDF.js destination (string name or explicit array) into a 0-based pageIndex and percentage offsets.
 */
export async function resolvePdfDestination(
  pdf: any,
  dest: any,
  pageIds?: string[]
): Promise<{ targetPageIndex: number; targetX: number; targetY: number; targetZoom: number | null; targetPageId?: string } | null> {
  try {
    let explicitDest = dest;
    if (typeof dest === 'string') {
      explicitDest = await pdf.getDestination(dest);
    }
    if (!Array.isArray(explicitDest) || explicitDest.length === 0) {
      return null;
    }

    const pageRef = explicitDest[0];
    let targetPageIndex = -1;

    if (typeof pageRef === 'number') {
      targetPageIndex = pageRef;
    } else if (pageRef && typeof pageRef === 'object') {
      try {
        targetPageIndex = await pdf.getPageIndex(pageRef);
      } catch {
        if (typeof pageRef.num === 'number') {
          // Fallback search through pages if getPageIndex fails on custom ref
          for (let i = 1; i <= pdf.numPages; i++) {
            const p = await pdf.getPage(i);
            if (p.ref && p.ref.num === pageRef.num) {
              targetPageIndex = i - 1;
              break;
            }
          }
        }
      }
    }

    if (targetPageIndex < 0 || targetPageIndex >= pdf.numPages) {
      return null;
    }

    let targetX = 0;
    let targetY = 0;
    let targetZoom: number | null = null;

    // Determine target page dimensions in PDF points to convert (left, top) -> (0..100%)
    try {
      const targetPage = await pdf.getPage(targetPageIndex + 1);
      const vp = targetPage.getViewport({ scale: 1 });
      const pageW = vp.width || 595.28;
      const pageH = vp.height || 841.89;

      const destType = explicitDest[1]?.name || explicitDest[1];
      if (destType === 'XYZ') {
        const leftPt = typeof explicitDest[2] === 'number' ? explicitDest[2] : 0;
        const topPt = typeof explicitDest[3] === 'number' ? explicitDest[3] : pageH;
        const zoomVal = typeof explicitDest[4] === 'number' && explicitDest[4] > 0 ? explicitDest[4] : null;
        targetX = Math.max(0, Math.min(100, Math.round((leftPt / pageW) * 1000) / 10));
        // In PDF coordinates, y=0 is bottom and y=pageH is top
        targetY = Math.max(0, Math.min(100, Math.round(((pageH - topPt) / pageH) * 1000) / 10));
        targetZoom = zoomVal;
      } else if (destType === 'FitH' || destType === 'FitBH') {
        const topPt = typeof explicitDest[2] === 'number' ? explicitDest[2] : pageH;
        targetY = Math.max(0, Math.min(100, Math.round(((pageH - topPt) / pageH) * 1000) / 10));
      } else if (destType === 'FitR') {
        const leftPt = typeof explicitDest[2] === 'number' ? explicitDest[2] : 0;
        const topPt = typeof explicitDest[5] === 'number' ? explicitDest[5] : pageH;
        targetX = Math.max(0, Math.min(100, Math.round((leftPt / pageW) * 1000) / 10));
        targetY = Math.max(0, Math.min(100, Math.round(((pageH - topPt) / pageH) * 1000) / 10));
      }
    } catch {
      targetX = 0;
      targetY = 0;
    }

    return {
      targetPageIndex,
      targetX,
      targetY,
      targetZoom,
      targetPageId: pageIds?.[targetPageIndex],
    };
  } catch (err) {
    console.warn('Erreur lors de la résolution de la destination PDF:', err);
    return null;
  }
}

/**
 * Extracts all internal and external link annotations from a PDF.js page.
 */
export async function extractPageLinksFromPdfPage(
  pdf: any,
  page: any,
  viewport: any,
  targetW: number,
  targetH: number,
  pageIndex: number,
  pageIds?: string[]
): Promise<ExtractedRawPdfLink[]> {
  const results: ExtractedRawPdfLink[] = [];
  try {
    const annotations = await page.getAnnotations({ intent: 'display' });
    if (!Array.isArray(annotations) || annotations.length === 0) return results;

    const scaleX = targetW / viewport.width;
    const scaleY = targetH / viewport.height;

    for (let i = 0; i < annotations.length; i++) {
      const annot = annotations[i];
      if (!annot || annot.subtype !== 'Link' || !Array.isArray(annot.rect) || annot.rect.length < 4) {
        continue;
      }

      const vpRect = viewport.convertToViewportRectangle(annot.rect);
      const minX = Math.min(vpRect[0], vpRect[2]) * scaleX;
      const maxX = Math.max(vpRect[0], vpRect[2]) * scaleX;
      const minY = Math.min(vpRect[1], vpRect[3]) * scaleY;
      const maxY = Math.max(vpRect[1], vpRect[3]) * scaleY;

      const x = Math.max(0, Math.round(minX));
      const y = Math.max(0, Math.round(minY));
      const width = Math.max(16, Math.round(maxX - minX));
      const height = Math.max(12, Math.round(maxY - minY));

      // 1. Check external URL
      const externalUrl = annot.url || annot.unsafeUrl;
      if (externalUrl && typeof externalUrl === 'string') {
        // Check if it's actually a #page=N internal hash
        const pageHashMatch = externalUrl.match(/^#page=(\d+)/i);
        if (pageHashMatch) {
          const targetIdx = Math.max(0, parseInt(pageHashMatch[1], 10) - 1);
          results.push({
            id: `pdf-link-p${pageIndex}-${i}`,
            pageIndex,
            x,
            y,
            width,
            height,
            linkData: {
              type: 'internal',
              targetPageIndex: targetIdx,
              targetPageId: pageIds?.[targetIdx],
              targetX: 0,
              targetY: 0,
              label: `Aller à la page ${targetIdx + 1}`,
            },
          });
        } else {
          results.push({
            id: `pdf-link-p${pageIndex}-${i}`,
            pageIndex,
            x,
            y,
            width,
            height,
            linkData: {
              type: 'external',
              url: externalUrl,
              label: externalUrl,
            },
          });
        }
        continue;
      }

      // 2. Check internal destination (annot.dest)
      if (annot.dest) {
        const resolved = await resolvePdfDestination(pdf, annot.dest, pageIds);
        if (resolved) {
          results.push({
            id: `pdf-link-p${pageIndex}-${i}`,
            pageIndex,
            x,
            y,
            width,
            height,
            linkData: {
              type: 'internal',
              targetPageIndex: resolved.targetPageIndex,
              targetPageId: resolved.targetPageId,
              targetX: resolved.targetX,
              targetY: resolved.targetY,
              targetZoom: resolved.targetZoom,
              label: `Page ${resolved.targetPageIndex + 1}${resolved.targetY > 5 ? ` (${Math.round(resolved.targetY)}%)` : ''}`,
            },
          });
        }
      }
    }
  } catch (err) {
    console.warn(`Erreur d'extraction des liens à la page ${pageIndex + 1}:`, err);
  }
  return results;
}

/**
 * Attaches extracted PDF links to matching reconstructed elements on the same page,
 * or creates interactive hotspot elements if a link area has no matching element.
 */
export function attachLinksToReconstructedElements(
  elements: DocumentElement[],
  rawLinks: ExtractedRawPdfLink[],
  pageW: number = 800,
  pageH: number = 1132
): DocumentElement[] {
  if (!rawLinks || rawLinks.length === 0) return elements;

  const updated = elements.map((el) => ({ ...el }));
  const hotspotElements: DocumentElement[] = [];

  for (const rawLink of rawLinks) {
    let bestElIdx = -1;
    let bestScore = 0;

    for (let i = 0; i < updated.length; i++) {
      const el = updated[i];
      if (el.pageIndex !== rawLink.pageIndex) continue;

      const elPxX = (el.x / 100) * pageW;
      const elPxY = (el.y / 100) * pageH;

      const overlapX = Math.max(0, Math.min(elPxX + el.width, rawLink.x + rawLink.width) - Math.max(elPxX, rawLink.x));
      const overlapY = Math.max(0, Math.min(elPxY + el.height, rawLink.y + rawLink.height) - Math.max(elPxY, rawLink.y));
      const overlapArea = overlapX * overlapY;
      if (overlapArea <= 0) continue;

      const elArea = Math.max(1, el.width * el.height);
      const linkArea = Math.max(1, rawLink.width * rawLink.height);
      const score = overlapArea / Math.min(elArea, linkArea);

      if (score > bestScore) {
        bestScore = score;
        bestElIdx = i;
      }
    }

    const linkHref =
      rawLink.linkData.type === 'external'
        ? rawLink.linkData.url || ''
        : `#page-${(rawLink.linkData.targetPageIndex ?? 0) + 1}`;

    if (bestElIdx >= 0 && bestScore >= 0.28) {
      const targetEl = updated[bestElIdx];
      targetEl.linkData = { ...rawLink.linkData };
      targetEl.link = linkHref;
      // Detect if it looks like a Table of Contents line (e.g. "Chapitre 1 ....... 3")
      const plain = (targetEl.textContent || targetEl.content || '').replace(/<[^>]+>/g, '').trim();
      if (rawLink.linkData.type === 'internal' && /(\.{2,}|\s+\d{1,4})$/.test(plain)) {
        targetEl.isTocEntry = true;
      }
    } else {
      // Create an interactive clickable hotspot element so the link works on visual/scanned regions too
      hotspotElements.push({
        id: rawLink.id,
        type: 'shape',
        content: 'rectangle',
        pageIndex: rawLink.pageIndex,
        x: Number(Math.max(0, Math.min(98, (rawLink.x / pageW) * 100)).toFixed(2)),
        y: Number(Math.max(0, Math.min(98, (rawLink.y / pageH) * 100)).toFixed(2)),
        width: rawLink.width,
        height: rawLink.height,
        backgroundColor: 'rgba(37, 99, 235, 0.04)',
        borderColor: 'rgba(37, 99, 235, 0.25)',
        borderWidth: 1,
        borderRadius: 4,
        opacity: 100,
        zIndex: 45,
        link: linkHref,
        linkData: { ...rawLink.linkData },
        isLinkHotspot: true,
        isImportedPdfElement: true,
      });
    }
  }

  return [...updated, ...hotspotElements];
}

/**
 * Extracts hierarchical PDF bookmarks (Outlines) from a PDF.js document.
 */
export async function extractPdfBookmarks(
  pdf: any,
  pageIds?: string[]
): Promise<DocumentBookmark[]> {
  try {
    const outline = await pdf.getOutline();
    if (!Array.isArray(outline) || outline.length === 0) return [];

    const convertNodes = async (items: any[], prefix: string): Promise<DocumentBookmark[]> => {
      const list: DocumentBookmark[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!item) continue;
        let pageIndex = 0;
        let targetY = 0;
        let targetX = 0;

        if (item.dest) {
          const resolved = await resolvePdfDestination(pdf, item.dest, pageIds);
          if (resolved) {
            pageIndex = resolved.targetPageIndex;
            targetY = resolved.targetY;
            targetX = resolved.targetX;
          }
        }

        const id = `bm-${prefix}-${i}-${Date.now().toString(36)}`;
        const children =
          Array.isArray(item.items) && item.items.length > 0
            ? await convertNodes(item.items, `${prefix}-${i}`)
            : [];

        list.push({
          id,
          title: (item.title || `Section ${i + 1}`).trim(),
          pageIndex,
          pageId: pageIds?.[pageIndex],
          targetY,
          targetX,
          children: children.length > 0 ? children : undefined,
          isExpanded: true,
        });
      }
      return list;
    };

    return await convertNodes(outline, 'root');
  } catch (err) {
    console.warn('Erreur lors de la lecture des signets PDF:', err);
    return [];
  }
}

/**
 * Ensures a document has a valid array of stable pageIds matching its page count.
 */
export function ensureDocumentPageIds(
  docOrCount: number | { pageIds?: string[] },
  pageCountOrExisting?: number | string[]
): string[] {
  let count = 0;
  let existing: string[] | undefined;
  if (typeof docOrCount === 'number') {
    count = docOrCount;
    existing = Array.isArray(pageCountOrExisting) ? pageCountOrExisting : undefined;
  } else {
    count = typeof pageCountOrExisting === 'number' ? pageCountOrExisting : 1;
    existing = docOrCount?.pageIds;
  }

  const result: string[] = [];
  for (let i = 0; i < count; i++) {
    if (existing && existing[i]) {
      result.push(existing[i]);
    } else {
      result.push(`page-id-${i}-${Math.random().toString(36).substring(2, 8)}`);
    }
  }
  return result;
}

/**
 * Updates trailing page numbers in a Table of Contents text/HTML string when the target page changes.
 */
export function updateTocEntryPageNumberText(content: string, newPageNumber: number): string {
  if (!content) return content;
  // Replace trailing "... 4" or "— Page 4" or trailing number at the end of a TOC line
  return content.replace(
    /((?:\.{2,}\s*|[—–-]\s*Page\s+|Page\s+|\s{2,}))(\d+)(\s*(?:<\/[^>]+>)*\s*)$/i,
    `$1${newPageNumber}$3`
  );
}

/**
 * Synchronizes all internal links, TOC entries, HTML anchors, and PDF bookmarks
 * when pages are reordered, inserted, duplicated, or deleted.
 */
export function syncInternalLinksAndBookmarks(
  docOrElements: any,
  bookmarksOrNewPageIds?: any,
  htmlContentOrOldPageIds?: any,
  oldToNewPageMapParam?: Map<number, number>,
  newPageIdsParam?: string[]
): {
  elements: DocumentElement[];
  bookmarks: DocumentBookmark[];
  content: string;
  pageIds?: string[];
} {
  let elements: DocumentElement[] | undefined;
  let bookmarks: DocumentBookmark[] | undefined;
  let htmlContent = '';
  let oldToNewPageMap = new Map<number, number>();
  let newPageIds: string[] = [];

  if (docOrElements && typeof docOrElements === 'object' && !Array.isArray(docOrElements)) {
    // Called as: syncInternalLinksAndBookmarks(doc, newPageIds, oldPageIds)
    const docObj = docOrElements as any;
    elements = docObj.elements;
    bookmarks = docObj.bookmarks;
    htmlContent = docObj.content || '';
    newPageIds = Array.isArray(bookmarksOrNewPageIds) ? bookmarksOrNewPageIds : [];
    const oldPageIds: string[] = Array.isArray(htmlContentOrOldPageIds) ? htmlContentOrOldPageIds : [];

    oldPageIds.forEach((oldId, oldIdx) => {
      const newIdx = newPageIds.indexOf(oldId);
      oldToNewPageMap.set(oldIdx, newIdx >= 0 ? newIdx : -1);
    });
  } else {
    // Called as: syncInternalLinksAndBookmarks(elements, bookmarks, htmlContent, oldToNewPageMap, newPageIds)
    elements = docOrElements;
    bookmarks = bookmarksOrNewPageIds;
    htmlContent = htmlContentOrOldPageIds || '';
    oldToNewPageMap = oldToNewPageMapParam || new Map();
    newPageIds = newPageIdsParam || [];
  }

  const pageIdToNewIndex = new Map<string, number>();
  newPageIds.forEach((id, idx) => {
    if (id) pageIdToNewIndex.set(id, idx);
  });

  const resolveNewTargetPage = (targetPageIndex?: number, targetPageId?: string): number | undefined => {
    if (targetPageId && pageIdToNewIndex.has(targetPageId)) {
      return pageIdToNewIndex.get(targetPageId)!;
    }
    if (typeof targetPageIndex === 'number' && oldToNewPageMap.has(targetPageIndex)) {
      const mapped = oldToNewPageMap.get(targetPageIndex)!;
      return mapped >= 0 ? mapped : undefined;
    }
    return targetPageIndex;
  };

  // 1. Update elements and their internal links / TOC numbers
  const updatedElements = (elements || []).map((el) => {
    if (!el.linkData || el.linkData.type !== 'internal') return el;
    const newTargetIdx = resolveNewTargetPage(el.linkData.targetPageIndex, el.linkData.targetPageId);
    if (newTargetIdx === undefined) {
      return {
        ...el,
        linkData: {
          ...el.linkData,
          label: 'Page supprimée (lien à reconfigurer)',
        },
      };
    }

    const newPageNum = newTargetIdx + 1;
    const nextLinkData: DocumentLink = {
      ...el.linkData,
      targetPageIndex: newTargetIdx,
      targetPageId: newPageIds[newTargetIdx] || el.linkData.targetPageId,
      label: `Page ${newPageNum}${el.linkData.targetY && el.linkData.targetY > 5 ? ` (${Math.round(el.linkData.targetY)}%)` : ''}`,
    };

    let nextContent = el.content;
    let nextTextContent = el.textContent;
    if (el.isTocEntry) {
      nextContent = updateTocEntryPageNumberText(el.content, newPageNum);
      if (el.textContent) {
        nextTextContent = updateTocEntryPageNumberText(el.textContent, newPageNum);
      }
    }

    return {
      ...el,
      content: nextContent,
      textContent: nextTextContent,
      link: `#page-${newPageNum}`,
      linkData: nextLinkData,
    };
  });

  // 2. Update bookmarks recursively
  const updateBookmarkList = (list: DocumentBookmark[]): DocumentBookmark[] => {
    return list
      .map((bm) => {
        const newIdx = resolveNewTargetPage(bm.pageIndex, bm.pageId);
        if (newIdx === undefined) return null;
        return {
          ...bm,
          pageIndex: newIdx,
          pageId: newPageIds[newIdx] || bm.pageId,
          children: bm.children ? updateBookmarkList(bm.children) : undefined,
        };
      })
      .filter(Boolean) as DocumentBookmark[];
  };

  const updatedBookmarks = updateBookmarkList(bookmarks || []);

  // 3. Update HTML <a data-internal-page="X" href="#page-Y"> in Word content
  const updatedHtml = (htmlContent || '').replace(
    /<a\b([^>]*?\bdata-internal-page=["'](\d+)["'][^>]*)>([\s\S]*?)<\/a>/gi,
    (fullMatch, attrs, oldIdxStr, innerHtml) => {
      const oldIdx = parseInt(oldIdxStr, 10);
      const pageIdMatch = attrs.match(/\bdata-target-page-id=["']([^"']+)["']/i);
      const targetPageId = pageIdMatch ? pageIdMatch[1] : undefined;
      const newIdx = resolveNewTargetPage(oldIdx, targetPageId);
      if (newIdx === undefined) return fullMatch;
      const newPageNum = newIdx + 1;
      const updatedAttrs = attrs
        .replace(/\bdata-internal-page=["']\d+["']/i, `data-internal-page="${newIdx}"`)
        .replace(/\bhref=["']#page-\d+["']/i, `href="#page-${newPageNum}"`);
      const updatedInner = updateTocEntryPageNumberText(innerHtml, newPageNum);
      return `<a${updatedAttrs}>${updatedInner}</a>`;
    }
  );

  return {
    elements: updatedElements,
    bookmarks: updatedBookmarks,
    content: updatedHtml,
    pageIds: newPageIds,
  };
}

/**
 * Generates an interactive Table of Contents (Sommaire) on the specified page
 * from either existing PDF bookmarks, document headings, or page titles.
 */
export function generateInteractiveTocElements(
  doc: SmartDocument,
  tocPageIndex: number = 0
): { tocElements: DocumentElement[]; bookmarks: DocumentBookmark[] } {
  const pageIds = doc.pageIds || [];
  let entries: Array<{ title: string; pageIndex: number; targetY: number; level: number; targetElementId?: string }> = [];

  // 1. Collect from bookmarks if present
  if (doc.bookmarks && doc.bookmarks.length > 0) {
    const flatten = (items: DocumentBookmark[], level: number) => {
      for (const bm of items) {
        entries.push({
          title: bm.title,
          pageIndex: bm.pageIndex,
          targetY: bm.targetY || 0,
          level,
          targetElementId: bm.targetElementId,
        });
        if (bm.children && bm.children.length > 0) {
          flatten(bm.children, Math.min(3, level + 1));
        }
      }
    };
    flatten(doc.bookmarks, 1);
  }

  // 2. Otherwise collect from large text elements / headings across pages
  if (entries.length === 0 && doc.elements && doc.elements.length > 0) {
    const sorted = [...doc.elements]
      .filter((el) => el.type === 'text' && el.isVisible !== false && !el.isTocEntry)
      .sort((a, b) => (a.pageIndex !== b.pageIndex ? a.pageIndex - b.pageIndex : a.y - b.y));

    for (const el of sorted) {
      const plain = (el.textContent || el.content || '').replace(/<[^>]+>/g, '').trim();
      if (!plain || plain.length < 3 || plain.length > 110) continue;
      const fSize = el.fontSize || 14;
      const isBold = el.fontWeight === 'bold' || Number(el.fontWeight) >= 600;
      if (fSize >= 18 || (fSize >= 15 && isBold) || el.headingLevel) {
        const level = el.headingLevel || (fSize >= 22 ? 1 : fSize >= 17 ? 2 : 3);
        entries.push({
          title: plain,
          pageIndex: el.pageIndex,
          targetY: Math.max(0, Math.min(95, Math.round(el.y))),
          level,
          targetElementId: el.id,
        });
      }
    }
  }

  // 3. Fallback: create one entry per page
  if (entries.length === 0) {
    const rawPages = (doc.content || '').split(/(?:<div[^>]*page-break[^>]*><\/div>|\f)/i);
    const totalPages = Math.max(
      rawPages.length,
      doc.pageBackgrounds?.length || 0,
      (doc.elements?.reduce((m, e) => Math.max(m, e.pageIndex), 0) ?? 0) + 1
    );
    for (let p = 0; p < totalPages; p++) {
      const snippet = (rawPages[p] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 55);
      entries.push({
        title: snippet ? `Section ${p + 1} — ${snippet}` : `Chapitre / Page ${p + 1}`,
        pageIndex: p,
        targetY: 0,
        level: 1,
      });
    }
  }

  const nowId = Date.now().toString(36);
  const tocElements: DocumentElement[] = [];

  // Title element
  tocElements.push({
    id: `toc-header-${nowId}`,
    type: 'text',
    content: 'SOMMAIRE INTERACTIF',
    textContent: 'SOMMAIRE INTERACTIF',
    pageIndex: tocPageIndex,
    x: 7.5,
    y: 6.5,
    width: 680,
    height: 44,
    fontFamily: 'Inter',
    fontSize: 24,
    fontWeight: 'bold',
    color: '#0f172a',
    textAlign: 'left',
    zIndex: 35,
    headingLevel: 1,
  });

  let currentYPercent = 12.5;
  const generatedBookmarks: DocumentBookmark[] = [];

  entries.slice(0, 18).forEach((entry, idx) => {
    const indentPercent = (entry.level - 1) * 3;
    const indentPx = (entry.level - 1) * 24;
    const pageNum = entry.pageIndex + 1;
    const dotsCount = Math.max(6, 54 - Math.min(44, entry.title.length) - indentPx / 6);
    const dots = '.'.repeat(Math.floor(dotsCount));
    const displayLine = `${entry.title} ${dots} Page ${pageNum}`;

    tocElements.push({
      id: `toc-item-${nowId}-${idx}`,
      type: 'text',
      content: displayLine,
      textContent: displayLine,
      pageIndex: tocPageIndex,
      x: Number((7.5 + indentPercent).toFixed(2)),
      y: Number(currentYPercent.toFixed(2)),
      width: 680 - indentPx,
      height: 34,
      fontFamily: 'Inter',
      fontSize: entry.level === 1 ? 15 : 13.5,
      fontWeight: entry.level === 1 ? 'bold' : 'normal',
      color: '#1d4ed8',
      backgroundColor: '#eff6ff',
      borderColor: '#bfdbfe',
      borderWidth: 1,
      borderRadius: 6,
      textAlign: 'left',
      zIndex: 35,
      isTocEntry: true,
      link: `#page-${pageNum}`,
      linkData: {
        type: 'internal',
        targetPageIndex: entry.pageIndex,
        targetPageId: pageIds[entry.pageIndex],
        targetX: 0,
        targetY: entry.targetY,
        targetElementId: entry.targetElementId,
        label: `${entry.title} (Page ${pageNum})`,
      },
    });

    generatedBookmarks.push({
      id: `bm-auto-${nowId}-${idx}`,
      title: entry.title,
      pageIndex: entry.pageIndex,
      pageId: pageIds[entry.pageIndex],
      targetY: entry.targetY,
      targetElementId: entry.targetElementId,
    });

    currentYPercent += 4.2;
  });

  return {
    tocElements,
    bookmarks: doc.bookmarks && doc.bookmarks.length > 0 ? doc.bookmarks : generatedBookmarks,
  };
}

/**
 * Embeds native PDF `/Subtype /Link` annotations (both internal `/GoTo` and external `/URI`)
 * and hierarchical `/Outlines` (PDF Bookmarks) into an exported PDF buffer using `pdf-lib`.
 */
export async function embedLinksAndBookmarksIntoPdfBytes(
  pdfBytes: Uint8Array | ArrayBuffer,
  doc: SmartDocument,
  pageContainersDom?: HTMLElement[]
): Promise<Uint8Array> {
  try {
    const pdfDoc = await PDFDocument.load(pdfBytes);
    const pdfPages = pdfDoc.getPages();
    const numPages = pdfPages.length;
    if (numPages === 0) return new Uint8Array(pdfBytes);

    const context = pdfDoc.context;

    // Helper to add a Link annotation to a specific pdf-lib page
    const addLinkAnnotationToPage = (
      sourcePageIndex: number,
      rectCanvas: { x: number; y: number; width: number; height: number; canvasW: number; canvasH: number },
      linkData: DocumentLink
    ) => {
      if (sourcePageIndex < 0 || sourcePageIndex >= numPages) return;
      const pdfPage = pdfPages[sourcePageIndex];
      const { width: pagePtW, height: pagePtH } = pdfPage.getSize();

      const scaleX = pagePtW / (rectCanvas.canvasW || 800);
      const scaleY = pagePtH / (rectCanvas.canvasH || 1122);

      const x1 = Math.max(0, rectCanvas.x * scaleX);
      const x2 = Math.min(pagePtW, (rectCanvas.x + rectCanvas.width) * scaleX);
      const yTop = rectCanvas.y * scaleY;
      const yBottom = (rectCanvas.y + rectCanvas.height) * scaleY;
      // Convert from top-left origin to PDF bottom-left origin
      const pdfY1 = Math.max(0, pagePtH - yBottom);
      const pdfY2 = Math.min(pagePtH, pagePtH - yTop);

      let actionDict: PDFDict | null = null;

      if (linkData.type === 'external' && linkData.url) {
        actionDict = context.obj({
          Type: 'Action',
          S: 'URI',
          URI: PDFString.of(linkData.url),
        });
      } else if (linkData.type === 'internal' && typeof linkData.targetPageIndex === 'number') {
        const targetIdx = Math.max(0, Math.min(numPages - 1, linkData.targetPageIndex));
        const targetPage = pdfPages[targetIdx];
        const { width: targetPtW, height: targetPtH } = targetPage.getSize();

        const leftPt = ((linkData.targetX || 0) / 100) * targetPtW;
        const topPt = targetPtH - ((linkData.targetY || 0) / 100) * targetPtH;

        const destArray = PDFArray.withContext(context);
        destArray.push(targetPage.ref);
        destArray.push(PDFName.of('XYZ'));
        destArray.push(PDFNumber.of(Math.round(leftPt * 100) / 100));
        destArray.push(PDFNumber.of(Math.round(topPt * 100) / 100));
        destArray.push(linkData.targetZoom ? PDFNumber.of(linkData.targetZoom) : PDFNull);

        actionDict = context.obj({
          Type: 'Action',
          S: 'GoTo',
          D: destArray,
        });
      }

      if (!actionDict) return;

      const annotDict = context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [x1, pdfY1, x2, pdfY2],
        Border: [0, 0, 0],
        A: actionDict,
      });

      const annotRef = context.register(annotDict);
      const existingAnnots = pdfPage.node.lookup(PDFName.of('Annots'), PDFArray);
      if (existingAnnots) {
        existingAnnots.push(annotRef);
      } else {
        const newAnnots = PDFArray.withContext(context);
        newAnnots.push(annotRef);
        pdfPage.node.set(PDFName.of('Annots'), newAnnots);
      }
    };

    // 1. Embed links from all DocumentElements
    for (const el of doc.elements || []) {
      if (el.isVisible === false) continue;
      let linkData = el.linkData;
      if (!linkData && el.link) {
        const internalMatch = el.link.match(/^#page-(\d+)/i);
        if (internalMatch) {
          linkData = {
            type: 'internal',
            targetPageIndex: Math.max(0, parseInt(internalMatch[1], 10) - 1),
            targetX: 0,
            targetY: 0,
          };
        } else {
          linkData = {
            type: 'external',
            url: el.link,
          };
        }
      }
      if (!linkData) continue;

      const pageDim = doc.pageDimensions?.[el.pageIndex] || { width: 800, height: 1122 };
      const elPxX = (el.x / 100) * pageDim.width;
      const elPxY = (el.y / 100) * pageDim.height;
      addLinkAnnotationToPage(
        el.pageIndex,
        {
          x: elPxX,
          y: elPxY,
          width: el.width,
          height: el.height,
          canvasW: pageDim.width,
          canvasH: pageDim.height,
        },
        linkData
      );
    }

    // 2. Embed inline HTML <a> links measured from live DOM containers if provided
    if (pageContainersDom && pageContainersDom.length > 0) {
      pageContainersDom.forEach((pageEl, pageIdx) => {
        if (!pageEl || pageIdx >= numPages) return;
        const pageRect = pageEl.getBoundingClientRect();
        if (pageRect.width <= 0 || pageRect.height <= 0) return;

        const anchors = pageEl.querySelectorAll('a[data-internal-page], a[href]');
        anchors.forEach((anchor) => {
          const aRect = anchor.getBoundingClientRect();
          if (aRect.width <= 0 || aRect.height <= 0) return;

          const relX = ((aRect.left - pageRect.left) / pageRect.width) * 800;
          const relY = ((aRect.top - pageRect.top) / pageRect.height) * 1122;
          const relW = (aRect.width / pageRect.width) * 800;
          const relH = (aRect.height / pageRect.height) * 1122;

          const internalPageAttr = anchor.getAttribute('data-internal-page');
          const hrefAttr = anchor.getAttribute('href') || '';
          const targetYAttr = parseFloat(anchor.getAttribute('data-link-y') || '0');

          if (internalPageAttr !== null) {
            addLinkAnnotationToPage(
              pageIdx,
              { x: relX, y: relY, width: relW, height: relH, canvasW: 800, canvasH: 1122 },
              {
                type: 'internal',
                targetPageIndex: parseInt(internalPageAttr, 10),
                targetX: 0,
                targetY: isNaN(targetYAttr) ? 0 : targetYAttr,
              }
            );
          } else if (hrefAttr.startsWith('#page-')) {
            const pNum = parseInt(hrefAttr.replace('#page-', ''), 10);
            if (!isNaN(pNum)) {
              addLinkAnnotationToPage(
                pageIdx,
                { x: relX, y: relY, width: relW, height: relH, canvasW: 800, canvasH: 1122 },
                {
                  type: 'internal',
                  targetPageIndex: Math.max(0, pNum - 1),
                  targetX: 0,
                  targetY: isNaN(targetYAttr) ? 0 : targetYAttr,
                }
              );
            }
          } else if (hrefAttr.startsWith('http') || hrefAttr.startsWith('mailto:') || hrefAttr.startsWith('tel:')) {
            addLinkAnnotationToPage(
              pageIdx,
              { x: relX, y: relY, width: relW, height: relH, canvasW: 800, canvasH: 1122 },
              {
                type: 'external',
                url: hrefAttr,
              }
            );
          }
        });
      });
    }

    // 3. Embed PDF Bookmarks (/Outlines) in the PDF Catalog
    const bookmarks = doc.bookmarks || [];
    if (bookmarks.length > 0) {
      const outlinesDict = context.obj({
        Type: 'Outlines',
      });
      const outlinesRef = context.register(outlinesDict);

      const buildOutlineLevel = (
        items: DocumentBookmark[],
        parentRef: PDFRef
      ): { firstRef: PDFRef; lastRef: PDFRef; totalCount: number } | null => {
        if (!items || items.length === 0) return null;

        const itemRefs: PDFRef[] = [];
        const itemDicts: PDFDict[] = [];

        for (const bm of items) {
          const dict = context.obj({
            Title: PDFHexString.fromText(bm.title || 'Signet'),
            Parent: parentRef,
          });
          const ref = context.register(dict);
          itemDicts.push(dict);
          itemRefs.push(ref);
        }

        let count = items.length;

        for (let i = 0; i < items.length; i++) {
          const bm = items[i];
          const dict = itemDicts[i];
          const ref = itemRefs[i];

          if (i > 0) dict.set(PDFName.of('Prev'), itemRefs[i - 1]);
          if (i < items.length - 1) dict.set(PDFName.of('Next'), itemRefs[i + 1]);

          const targetIdx = Math.max(0, Math.min(numPages - 1, bm.pageIndex || 0));
          const targetPage = pdfPages[targetIdx];
          const { height: targetPtH } = targetPage.getSize();
          const topPt = targetPtH - ((bm.targetY || 0) / 100) * targetPtH;

          const destArray = PDFArray.withContext(context);
          destArray.push(targetPage.ref);
          destArray.push(PDFName.of('XYZ'));
          destArray.push(PDFNumber.of(0));
          destArray.push(PDFNumber.of(Math.round(topPt * 100) / 100));
          destArray.push(PDFNull);

          dict.set(PDFName.of('Dest'), destArray);

          if (bm.children && bm.children.length > 0) {
            const childRes = buildOutlineLevel(bm.children, ref);
            if (childRes) {
              dict.set(PDFName.of('First'), childRes.firstRef);
              dict.set(PDFName.of('Last'), childRes.lastRef);
              dict.set(PDFName.of('Count'), PDFNumber.of(childRes.totalCount));
              count += childRes.totalCount;
            }
          }
        }

        return {
          firstRef: itemRefs[0],
          lastRef: itemRefs[itemRefs.length - 1],
          totalCount: count,
        };
      };

      const rootRes = buildOutlineLevel(bookmarks, outlinesRef);
      if (rootRes) {
        outlinesDict.set(PDFName.of('First'), rootRes.firstRef);
        outlinesDict.set(PDFName.of('Last'), rootRes.lastRef);
        outlinesDict.set(PDFName.of('Count'), PDFNumber.of(rootRes.totalCount));
        pdfDoc.catalog.set(PDFName.of('Outlines'), outlinesRef);
      }
    }

    return await pdfDoc.save();
  } catch (err) {
    console.warn('Erreur lors de l\'intégration des liens/signets dans le PDF:', err);
    return new Uint8Array(pdfBytes);
  }
}

/**
 * Generates a complete 4-page interactive test document with:
 * - Clickable Table of Contents (Sommaire) on Page 1
 * - Clickable image on Page 1 linking to Page 4 (Chapitre 3)
 * - Cross-reference paragraph links across Pages 2, 3, 4
 * - "Retour au sommaire" buttons on Pages 2, 3, 4
 * - Hierarchical PDF Bookmarks (Signets)
 */
export function createInteractiveTestLinkDocument(): SmartDocument {
  const now = new Date().toISOString();
  const pageIds = ['page-test-1', 'page-test-2', 'page-test-3', 'page-test-4'];

  // Clean SVG data URI illustration for the clickable diagram on Page 1
  const svgDiagram = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="200" viewBox="0 0 520 200">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#1e3a8a"/>
        <stop offset="100%" stop-color="#2563eb"/>
      </linearGradient>
    </defs>
    <rect width="520" height="200" rx="16" fill="url(#bg)"/>
    <circle cx="85" cy="100" r="46" fill="rgba(255,255,255,0.15)" stroke="#93c5fd" stroke-width="2"/>
    <text x="85" y="106" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="22" font-weight="bold">PDF</text>
    <text x="165" y="75" fill="#ffffff" font-family="sans-serif" font-size="18" font-weight="bold">SCHÉMA INTERACTIF CLIQUABLE</text>
    <text x="165" y="105" fill="#dbeafe" font-family="sans-serif" font-size="13">Cliquez sur cette image pour accéder directement</text>
    <text x="165" y="126" fill="#dbeafe" font-family="sans-serif" font-size="13">au Chapitre 3 — Annexes &amp; Validation (Page 4)</text>
    <rect x="165" y="142" width="210" height="32" rx="8" fill="#ffffff"/>
    <text x="270" y="163" text-anchor="middle" fill="#1e3a8a" font-family="sans-serif" font-size="12" font-weight="bold">🔗 Ouvrir le Chapitre 3 (Page 4) →</text>
  </svg>`;
  const svgBase64 = `data:image/svg+xml;utf8,${encodeURIComponent(svgDiagram)}`;

  const elements: DocumentElement[] = [
    // PAGE 1 (pageIndex: 0) — SOMMAIRE INTERACTIF
    {
      id: 'test-title-p1',
      type: 'text',
      content: 'RAPPORT EXÉCUTIF INTERACTIF — SIMPLIFY PRO',
      textContent: 'RAPPORT EXÉCUTIF INTERACTIF — SIMPLIFY PRO',
      pageIndex: 0,
      x: 7.5,
      y: 5,
      width: 680,
      height: 46,
      fontFamily: 'Inter',
      fontSize: 22,
      fontWeight: 'bold',
      color: '#0f172a',
      zIndex: 30,
      headingLevel: 1,
    },
    {
      id: 'test-subtitle-p1',
      type: 'text',
      content: 'Document de démonstration avec Sommaire cliquable, liens internes multi-pages, boutons de retour et Signets PDF.',
      textContent: 'Document de démonstration avec Sommaire cliquable, liens internes multi-pages, boutons de retour et Signets PDF.',
      pageIndex: 0,
      x: 7.5,
      y: 9.5,
      width: 680,
      height: 36,
      fontFamily: 'Inter',
      fontSize: 13.5,
      color: '#475569',
      zIndex: 30,
    },
    {
      id: 'test-toc-header',
      type: 'text',
      content: '📑 SOMMAIRE DU DOCUMENT (CLIQUEZ POUR NAVIGUER)',
      textContent: '📑 SOMMAIRE DU DOCUMENT (CLIQUEZ POUR NAVIGUER)',
      pageIndex: 0,
      x: 7.5,
      y: 14.5,
      width: 680,
      height: 34,
      fontFamily: 'Inter',
      fontSize: 16,
      fontWeight: 'bold',
      color: '#1e3a8a',
      zIndex: 30,
    },
    {
      id: 'test-toc-1',
      type: 'text',
      content: '1. Chapitre 1 : Architecture & Gouvernance ......................... Page 2',
      textContent: '1. Chapitre 1 : Architecture & Gouvernance ......................... Page 2',
      pageIndex: 0,
      x: 7.5,
      y: 19,
      width: 680,
      height: 38,
      fontFamily: 'Inter',
      fontSize: 15,
      fontWeight: 'bold',
      color: '#1d4ed8',
      backgroundColor: '#eff6ff',
      borderColor: '#bfdbfe',
      borderWidth: 1,
      borderRadius: 8,
      zIndex: 35,
      isTocEntry: true,
      link: '#page-2',
      linkData: {
        type: 'internal',
        targetPageIndex: 1,
        targetPageId: pageIds[1],
        targetX: 0,
        targetY: 6,
        targetElementId: 'chap1-heading',
        label: 'Chapitre 1 (Page 2)',
      },
    },
    {
      id: 'test-toc-2',
      type: 'text',
      content: '2. Chapitre 2 : Analyse Financière & Budget ........................ Page 3',
      textContent: '2. Chapitre 2 : Analyse Financière & Budget ........................ Page 3',
      pageIndex: 0,
      x: 7.5,
      y: 23.5,
      width: 680,
      height: 38,
      fontFamily: 'Inter',
      fontSize: 15,
      fontWeight: 'bold',
      color: '#1d4ed8',
      backgroundColor: '#eff6ff',
      borderColor: '#bfdbfe',
      borderWidth: 1,
      borderRadius: 8,
      zIndex: 35,
      isTocEntry: true,
      link: '#page-3',
      linkData: {
        type: 'internal',
        targetPageIndex: 2,
        targetPageId: pageIds[2],
        targetX: 0,
        targetY: 6,
        targetElementId: 'chap2-heading',
        label: 'Chapitre 2 (Page 3)',
      },
    },
    {
      id: 'test-toc-3',
      type: 'text',
      content: '3. Chapitre 3 : Annexes Techniques & Validation .................... Page 4',
      textContent: '3. Chapitre 3 : Annexes Techniques & Validation .................... Page 4',
      pageIndex: 0,
      x: 7.5,
      y: 28,
      width: 680,
      height: 38,
      fontFamily: 'Inter',
      fontSize: 15,
      fontWeight: 'bold',
      color: '#1d4ed8',
      backgroundColor: '#eff6ff',
      borderColor: '#bfdbfe',
      borderWidth: 1,
      borderRadius: 8,
      zIndex: 35,
      isTocEntry: true,
      link: '#page-4',
      linkData: {
        type: 'internal',
        targetPageIndex: 3,
        targetPageId: pageIds[3],
        targetX: 0,
        targetY: 6,
        targetElementId: 'chap3-heading',
        label: 'Chapitre 3 (Page 4)',
      },
    },
    {
      id: 'test-linked-image-p1',
      type: 'image',
      content: svgBase64,
      pageIndex: 0,
      x: 7.5,
      y: 35,
      width: 520,
      height: 200,
      zIndex: 35,
      link: '#page-4',
      linkData: {
        type: 'internal',
        targetPageIndex: 3,
        targetPageId: pageIds[3],
        targetX: 0,
        targetY: 6,
        targetElementId: 'chap3-heading',
        label: 'Image liée → Chapitre 3 (Page 4)',
      },
    },

    // PAGE 2 (pageIndex: 1) — CHAPITRE 1
    {
      id: 'chap1-heading',
      type: 'text',
      content: 'CHAPITRE 1 — ARCHITECTURE & GOUVERNANCE',
      textContent: 'CHAPITRE 1 — ARCHITECTURE & GOUVERNANCE',
      pageIndex: 1,
      x: 7.5,
      y: 6,
      width: 680,
      height: 45,
      fontFamily: 'Inter',
      fontSize: 22,
      fontWeight: 'bold',
      color: '#0f172a',
      zIndex: 30,
      headingLevel: 1,
    },
    {
      id: 'chap1-body',
      type: 'text',
      content:
        'Ce premier chapitre présente la structure opérationnelle du projet. Tous les éléments de cette page (titres, paragraphes, encadrés et boutons) sont totalement modifiables, déplaçables et exportables en PDF avec conservation native des liens.',
      textContent:
        'Ce premier chapitre présente la structure opérationnelle du projet. Tous les éléments de cette page (titres, paragraphes, encadrés et boutons) sont totalement modifiables, déplaçables et exportables en PDF avec conservation native des liens.',
      pageIndex: 1,
      x: 7.5,
      y: 12,
      width: 680,
      height: 90,
      fontFamily: 'Inter',
      fontSize: 15,
      color: '#334155',
      zIndex: 30,
    },
    {
      id: 'chap1-crossref',
      type: 'text',
      content: '👉 Consulter directement les projections budgétaires au Chapitre 2 (Page 3) →',
      textContent: '👉 Consulter directement les projections budgétaires au Chapitre 2 (Page 3) →',
      pageIndex: 1,
      x: 7.5,
      y: 23,
      width: 560,
      height: 40,
      fontFamily: 'Inter',
      fontSize: 14,
      fontWeight: 'bold',
      color: '#2563eb',
      backgroundColor: '#eff6ff',
      borderColor: '#93c5fd',
      borderWidth: 1,
      borderRadius: 8,
      zIndex: 35,
      link: '#page-3',
      linkData: {
        type: 'internal',
        targetPageIndex: 2,
        targetPageId: pageIds[2],
        targetX: 0,
        targetY: 6,
        targetElementId: 'chap2-heading',
        label: 'Aller au Chapitre 2 (Page 3)',
      },
    },
    {
      id: 'chap1-back-toc',
      type: 'text',
      content: '↩ Retour au Sommaire (Page 1)',
      textContent: '↩ Retour au Sommaire (Page 1)',
      pageIndex: 1,
      x: 7.5,
      y: 86,
      width: 260,
      height: 40,
      fontFamily: 'Inter',
      fontSize: 14,
      fontWeight: 'bold',
      color: '#ffffff',
      backgroundColor: '#0f172a',
      borderRadius: 8,
      textAlign: 'center',
      zIndex: 35,
      link: '#page-1',
      linkData: {
        type: 'internal',
        targetPageIndex: 0,
        targetPageId: pageIds[0],
        targetX: 0,
        targetY: 14,
        targetElementId: 'test-toc-header',
        label: 'Retour au Sommaire (Page 1)',
      },
    },

    // PAGE 3 (pageIndex: 2) — CHAPITRE 2
    {
      id: 'chap2-heading',
      type: 'text',
      content: 'CHAPITRE 2 — ANALYSE FINANCIÈRE & BUDGET',
      textContent: 'CHAPITRE 2 — ANALYSE FINANCIÈRE & BUDGET',
      pageIndex: 2,
      x: 7.5,
      y: 6,
      width: 680,
      height: 45,
      fontFamily: 'Inter',
      fontSize: 22,
      fontWeight: 'bold',
      color: '#0f172a',
      zIndex: 30,
      headingLevel: 1,
    },
    {
      id: 'chap2-body',
      type: 'text',
      content:
        'L\'analyse financière démontre une réduction des coûts de traitement documentaire de 68% grâce à la reconstruction intelligente des fichiers PDF et la synchronisation automatique des renvois de pages.',
      textContent:
        'L\'analyse financière démontre une réduction des coûts de traitement documentaire de 68% grâce à la reconstruction intelligente des fichiers PDF et la synchronisation automatique des renvois de pages.',
      pageIndex: 2,
      x: 7.5,
      y: 12,
      width: 680,
      height: 90,
      fontFamily: 'Inter',
      fontSize: 15,
      color: '#334155',
      zIndex: 30,
    },
    {
      id: 'chap2-crossref',
      type: 'text',
      content: '👉 Accéder aux certificats et annexes techniques au Chapitre 3 (Page 4) →',
      textContent: '👉 Accéder aux certificats et annexes techniques au Chapitre 3 (Page 4) →',
      pageIndex: 2,
      x: 7.5,
      y: 23,
      width: 560,
      height: 40,
      fontFamily: 'Inter',
      fontSize: 14,
      fontWeight: 'bold',
      color: '#2563eb',
      backgroundColor: '#eff6ff',
      borderColor: '#93c5fd',
      borderWidth: 1,
      borderRadius: 8,
      zIndex: 35,
      link: '#page-4',
      linkData: {
        type: 'internal',
        targetPageIndex: 3,
        targetPageId: pageIds[3],
        targetX: 0,
        targetY: 6,
        targetElementId: 'chap3-heading',
        label: 'Aller au Chapitre 3 (Page 4)',
      },
    },
    {
      id: 'chap2-back-toc',
      type: 'text',
      content: '↩ Retour au Sommaire (Page 1)',
      textContent: '↩ Retour au Sommaire (Page 1)',
      pageIndex: 2,
      x: 7.5,
      y: 86,
      width: 260,
      height: 40,
      fontFamily: 'Inter',
      fontSize: 14,
      fontWeight: 'bold',
      color: '#ffffff',
      backgroundColor: '#0f172a',
      borderRadius: 8,
      textAlign: 'center',
      zIndex: 35,
      link: '#page-1',
      linkData: {
        type: 'internal',
        targetPageIndex: 0,
        targetPageId: pageIds[0],
        targetX: 0,
        targetY: 14,
        targetElementId: 'test-toc-header',
        label: 'Retour au Sommaire (Page 1)',
      },
    },

    // PAGE 4 (pageIndex: 3) — CHAPITRE 3
    {
      id: 'chap3-heading',
      type: 'text',
      content: 'CHAPITRE 3 — ANNEXES TECHNIQUES & VALIDATION',
      textContent: 'CHAPITRE 3 — ANNEXES TECHNIQUES & VALIDATION',
      pageIndex: 3,
      x: 7.5,
      y: 6,
      width: 680,
      height: 45,
      fontFamily: 'Inter',
      fontSize: 22,
      fontWeight: 'bold',
      color: '#0f172a',
      zIndex: 30,
      headingLevel: 1,
    },
    {
      id: 'chap3-body',
      type: 'text',
      content:
        'Cette section regroupe les validations finales. Lorsque vous exportez ce document en PDF, tous les liens internes et les signets PDF (/Outlines) restent 100% actifs dans Adobe Acrobat, Chrome, Edge et lors d\'une réimportation dans Simplify.',
      textContent:
        'Cette section regroupe les validations finales. Lorsque vous exportez ce document en PDF, tous les liens internes et les signets PDF (/Outlines) restent 100% actifs dans Adobe Acrobat, Chrome, Edge et lors d\'une réimportation dans Simplify.',
      pageIndex: 3,
      x: 7.5,
      y: 12,
      width: 680,
      height: 90,
      fontFamily: 'Inter',
      fontSize: 15,
      color: '#334155',
      zIndex: 30,
    },
    {
      id: 'chap3-back-toc',
      type: 'text',
      content: '↩ Retour au Sommaire (Page 1)',
      textContent: '↩ Retour au Sommaire (Page 1)',
      pageIndex: 3,
      x: 7.5,
      y: 86,
      width: 260,
      height: 40,
      fontFamily: 'Inter',
      fontSize: 14,
      fontWeight: 'bold',
      color: '#ffffff',
      backgroundColor: '#0f172a',
      borderRadius: 8,
      textAlign: 'center',
      zIndex: 35,
      link: '#page-1',
      linkData: {
        type: 'internal',
        targetPageIndex: 0,
        targetPageId: pageIds[0],
        targetX: 0,
        targetY: 14,
        targetElementId: 'test-toc-header',
        label: 'Retour au Sommaire (Page 1)',
      },
    },
  ];

  const bookmarks: DocumentBookmark[] = [
    {
      id: 'bm-test-toc',
      title: 'Sommaire Interactif',
      pageIndex: 0,
      pageId: pageIds[0],
      targetY: 14,
      targetElementId: 'test-toc-header',
    },
    {
      id: 'bm-test-ch1',
      title: 'Chapitre 1 : Architecture & Gouvernance',
      pageIndex: 1,
      pageId: pageIds[1],
      targetY: 6,
      targetElementId: 'chap1-heading',
    },
    {
      id: 'bm-test-ch2',
      title: 'Chapitre 2 : Analyse Financière & Budget',
      pageIndex: 2,
      pageId: pageIds[2],
      targetY: 6,
      targetElementId: 'chap2-heading',
    },
    {
      id: 'bm-test-ch3',
      title: 'Chapitre 3 : Annexes Techniques & Validation',
      pageIndex: 3,
      pageId: pageIds[3],
      targetY: 6,
      targetElementId: 'chap3-heading',
    },
  ];

  const pageBreak = '<div class="page-break" style="page-break-after: always; break-after: page; height: 0; margin: 0; border: none;"></div>';
  const content = [
    `<p></p>`,
    `<p></p>`,
    `<p></p>`,
    `<p></p>`,
  ].join(pageBreak);

  return {
    id: `doc-test-links-${Date.now()}`,
    title: 'Rapport Interactif — Test Liens & Sommaire',
    content,
    createdAt: now,
    updatedAt: now,
    type: 'Rapport',
    styleSettings: {
      font: 'Inter',
      fontSize: 'md',
      lineSpacing: 'normal',
      margins: 'standard',
      themeId: 'classic-navy',
      isVisualMode: false,
    },
    signatures: [],
    elements,
    pageDimensions: [
      { width: 800, height: 1122 },
      { width: 800, height: 1122 },
      { width: 800, height: 1122 },
      { width: 800, height: 1122 },
    ],
    bookmarks,
    pageIds,
    syncStatus: 'draft',
  };
}
