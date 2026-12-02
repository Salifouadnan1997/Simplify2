import '../polyfills';
import * as pdfjsDistModule from 'pdfjs-dist';
import { SmartDocument, DocumentElement, DocumentBookmark } from '../types';
import { reconstructSinglePdfPage, reconstructScannedPageWithOcr } from './pdfReconstructionEngine';
import { extractPdfBookmarks, ensureDocumentPageIds } from './pdfLinkManager';
import { compressAnyFilesBatchInBackground } from './documentCompressionEngine';

export { reconstructSinglePdfPage, reconstructScannedPageWithOcr };


const pdfjsDistAny: any = pdfjsDistModule;
let pdfjsLib: any = (pdfjsDistAny && pdfjsDistAny.getDocument)
  ? pdfjsDistAny
  : (pdfjsDistAny?.['default']?.getDocument ? pdfjsDistAny['default'] : pdfjsDistAny);

export async function initPdfJs() {
  if (!pdfjsLib || !pdfjsLib.getDocument) {
    try {
      const imported: any = await import('pdfjs-dist');
      pdfjsLib = imported.getDocument ? imported : (imported.default || imported);
    } catch (err) {
      console.error("Failed to dynamically import pdfjs-dist:", err);
    }
  }
  
  if (pdfjsLib && pdfjsLib.GlobalWorkerOptions) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }
  return pdfjsLib;
}

export function isPdfFile(file: File): boolean {
  return (
    file.type === 'application/pdf' ||
    file.name.toLowerCase().endsWith('.pdf')
  );
}

export function isImageFile(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(jpg|jpeg|png|webp|gif|svg|bmp|heic|heif)$/i.test(file.name)
  );
}

export function resolveFontFamily(pdfFontName: string, styleFontFamily?: string): { fontFamily: string; isBold: boolean; isItalic: boolean } {
  const combined = `${pdfFontName || ''} ${styleFontFamily || ''}`.toLowerCase();
  const isBold = combined.includes('bold') || combined.includes('black') || combined.includes('heavy') || combined.includes('700') || combined.includes('800');
  const isItalic = combined.includes('italic') || combined.includes('oblique');

  if (combined.includes('serif') || combined.includes('times') || combined.includes('georgia')) {
    return { fontFamily: "'Times New Roman', Georgia, serif", isBold, isItalic };
  }
  if (combined.includes('courier') || combined.includes('mono')) {
    return { fontFamily: "'JetBrains Mono', Courier, monospace", isBold, isItalic };
  }
  return { fontFamily: "Inter, Arial, sans-serif", isBold, isItalic };
}

/**
 * Imports an image file directly as a high-fidelity visual document ready for personalization
 */
export async function importImageAsVisualDocument(
  file: File,
  docId?: string,
  onProgress?: (msg: string) => void
): Promise<SmartDocument> {
  if (onProgress) onProgress("Chargement fidèle de l'image...");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      const img = new Image();
      img.onload = () => {
        const pageW = 800;
        const STANDARD_A4_HEIGHT = 1132;
        const imgRatio = (img.naturalHeight || 600) / Math.max(1, img.naturalWidth || 800);
        const naturalTargetH = Math.round(720 * imgRatio);
        const pageH = Math.max(STANDARD_A4_HEIGHT, naturalTargetH + 80);
        const drawW = Math.min(720, pageW - 40);
        const drawH = Math.round(drawW * imgRatio);
        const offsetXPercent = Number((((pageW - drawW) / 2 / pageW) * 100).toFixed(2));
        const offsetYPercent = Number(((40 / pageH) * 100).toFixed(2));

        const id = docId || ("doc_" + Date.now() + "_" + Math.random().toString(36).substring(2, 9));
        const docTitle = file.name.replace(/\.[^/.]+$/, "") || "Document Image";
        const pageIds = ensureDocumentPageIds(1);

        const imageElement: DocumentElement = {
          id: `el_img_import_${Date.now()}`,
          type: 'image',
          content: dataUrl,
          pageIndex: 0,
          x: offsetXPercent,
          y: offsetYPercent,
          width: drawW,
          height: drawH,
          zIndex: 30,
          rotation: 0,
          aspectRatio: (img.naturalWidth || 800) / Math.max(1, img.naturalHeight || 600),
          lockAspectRatio: true,
        };

        resolve({
          id,
          title: docTitle,
          content: JSON.stringify([`<div style="text-align:center;"><img src="${dataUrl}" style="max-width:100%;height:auto;" /></div>`]),
          type: "Visuel",
          coverImage: dataUrl,
          pageIds,
          styleSettings: {
            font: "Inter",
            fontSize: "14px",
            lineSpacing: "normal",
            margins: "standard",
            themeId: "classic-navy",
            charsPerPage: 1500,
            isVisualMode: true,
            visualWidth: pageW,
            visualHeight: pageH,
            visualBackgroundColor: "#ffffff",
            visualBackgroundImage: "",
            alignment: "left"
          },
          pageBackgrounds: ["#ffffff"],
          pageDimensions: [{ width: pageW, height: pageH }],
          elements: [imageElement],
          signatures: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        });
      };
      img.onerror = () => reject(new Error("Impossible de charger l'image sélectionnée."));
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error("Erreur lors de la lecture du fichier image."));
    reader.readAsDataURL(file);
  });
}

export function groupTextItemsIntoBlocks(rawItems: any[], naturalW: number, naturalH: number, pageW: number, pageH: number, pageNum: number): Array<{ id: string; text: string; x: number; y: number; width: number; height: number; fontSize: number; fontFamily?: string }> {
  if (!rawItems || rawItems.length === 0) return [];

  const converted: Array<{ str: string; x: number; y: number; width: number; height: number; fontSize: number; fontName: string }> = [];
  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i];
    if (!item || !item.str || !item.str.trim()) continue;
    const tx = item.transform ? item.transform[4] : 0;
    const ty = item.transform ? item.transform[5] : 0;
    const itemNaturalH = item.height || (item.transform ? Math.abs(item.transform[3]) : 12) || 12;
    const naturalY = naturalH - ty - itemNaturalH;

    const x = Math.round((tx / naturalW) * pageW);
    const y = Math.max(0, Math.round((naturalY / naturalH) * pageH));
    const w = Math.max(8, Math.round(((item.width || (item.str.length * 7)) / naturalW) * pageW));
    const h = Math.max(12, Math.round((itemNaturalH / naturalH) * pageH));
    const fontSize = Math.max(10, Math.round((itemNaturalH / naturalH) * pageH));

    const rawFont = item.fontName || 'Inter';
    const cleanFont = /^(g_d\d+_f\d+|f\d+|internal|pdf)/i.test(rawFont) || rawFont.includes('+')
      ? 'Inter'
      : rawFont;

    converted.push({
      str: item.str,
      x,
      y,
      width: w,
      height: h,
      fontSize,
      fontName: cleanFont
    });
  }

  // Sort vertically then horizontally
  converted.sort((a, b) => {
    if (Math.abs(a.y - b.y) > 4) return a.y - b.y;
    return a.x - b.x;
  });

  const lines: any[] = [];
  let currentLine: any = null;

  for (const item of converted) {
    if (!currentLine) {
      currentLine = {
        items: [item],
        text: item.str,
        x: item.x,
        y: item.y,
        maxX: item.x + item.width,
        maxY: item.y + item.height,
        fontSize: item.fontSize,
        fontFamily: item.fontName
      };
      lines.push(currentLine);
      continue;
    }

    const sameY = Math.abs(item.y - currentLine.y) <= Math.max(6, currentLine.fontSize * 0.45);
    const closeX = item.x <= currentLine.maxX + Math.max(25, currentLine.fontSize * 1.6);

    if (sameY && closeX) {
      const needsSpace = !currentLine.text.endsWith(' ') && !item.str.startsWith(' ') && (item.x - currentLine.maxX > 1);
      currentLine.text += (needsSpace ? ' ' : '') + item.str;
      currentLine.items.push(item);
      currentLine.x = Math.min(currentLine.x, item.x);
      currentLine.y = Math.min(currentLine.y, item.y);
      currentLine.maxX = Math.max(currentLine.maxX, item.x + item.width);
      currentLine.maxY = Math.max(currentLine.maxY, item.y + item.height);
      currentLine.fontSize = Math.max(currentLine.fontSize, item.fontSize);
    } else {
      currentLine = {
        items: [item],
        text: item.str,
        x: item.x,
        y: item.y,
        maxX: item.x + item.width,
        maxY: item.y + item.height,
        fontSize: item.fontSize,
        fontFamily: item.fontName
      };
      lines.push(currentLine);
    }
  }

  // Group lines into multi-line blocks / paragraphs
  const blocks: any[] = [];
  let currentBlock: any = null;

  for (const line of lines) {
    if (!currentBlock) {
      currentBlock = {
        lines: [line],
        text: line.text,
        x: line.x,
        y: line.y,
        maxX: line.maxX,
        maxY: line.maxY,
        fontSize: line.fontSize,
        fontFamily: line.fontFamily
      };
      blocks.push(currentBlock);
      continue;
    }

    // Check if line belongs to the current paragraph block:
    // 1. Vertical gap between bottom of previous line and top of this line is small (standard line-height, <= 1.35 * fontSize)
    const lineGap = line.y - currentBlock.maxY;
    const isNormalLineGap = lineGap >= -6 && lineGap <= Math.max(12, currentBlock.fontSize * 1.35);

    // 2. Similar font size
    const isSimilarFontSize = Math.abs(line.fontSize - currentBlock.fontSize) <= 3;

    // 3. Similar font family
    const isSimilarFont = !line.fontFamily || !currentBlock.fontFamily || line.fontFamily === currentBlock.fontFamily;

    // 4. Horizontal alignment: left margins are close (within 30px) or horizontal spans overlap
    const horizontalOverlap = Math.min(currentBlock.maxX, line.maxX) - Math.max(currentBlock.x, line.x);
    const hasHorizontalRelation = horizontalOverlap > 0 || Math.abs(currentBlock.x - line.x) <= 30;

    const canMerge = isNormalLineGap && isSimilarFontSize && isSimilarFont && hasHorizontalRelation;

    if (canMerge) {
      currentBlock.text += '\n' + line.text;
      currentBlock.lines.push(line);
      currentBlock.x = Math.min(currentBlock.x, line.x);
      currentBlock.maxX = Math.max(currentBlock.maxX, line.maxX);
      currentBlock.maxY = Math.max(currentBlock.maxY, line.maxY);
    } else {
      currentBlock = {
        lines: [line],
        text: line.text,
        x: line.x,
        y: line.y,
        maxX: line.maxX,
        maxY: line.maxY,
        fontSize: line.fontSize,
        fontFamily: line.fontFamily
      };
      blocks.push(currentBlock);
    }
  }

  return blocks.map((b, idx) => ({
    id: `txt_${pageNum}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
    text: b.text.trim(),
    x: b.x,
    y: b.y,
    width: Math.max(20, b.maxX - b.x),
    height: Math.max(14, b.maxY - b.y),
    fontSize: b.fontSize,
    fontFamily: b.fontFamily
  })).filter(l => l.text.length > 0);
}

export interface ExtractedPageData {
  background: string;
  dimension: { width: number; height: number };
  textLayer: Array<{ id: string; text: string; x: number; y: number; width: number; height: number; fontSize: number; fontFamily?: string; pageIndex?: number }>;
  imageLayer: Array<{ id: string; x: number; y: number; width: number; height: number; pageIndex?: number }>;
  elements?: DocumentElement[];
  wordHtml?: string;
  isScannedPage?: boolean;
  bookmarks?: DocumentBookmark[];
  coverImage?: string;
}

/**
 * Extracts and reconstructs all pages from a single PDF or image file into
 * independent editable elements (texts, images, logos, tables), clean backgrounds, and Word HTML.
 */
export async function extractPagesFromPdf(
  file: File,
  onProgress?: (msg: string) => void
): Promise<ExtractedPageData[]> {
  if (isImageFile(file)) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = e.target?.result as string;
        const img = new Image();
        img.onload = () => {
          const pageW = 800;
          const STANDARD_A4_HEIGHT = 1132;
          const imgRatio = (img.naturalHeight || 600) / Math.max(1, img.naturalWidth || 800);
          const drawW = Math.min(720, pageW - 40);
          const drawH = Math.round(drawW * imgRatio);
          const pageH = Math.max(STANDARD_A4_HEIGHT, drawH + 80);

          const offsetXPercent = Number((((pageW - drawW) / 2 / pageW) * 100).toFixed(2));
          const offsetYPercent = Number(((40 / pageH) * 100).toFixed(2));

          const imageElement: DocumentElement = {
            id: `el_img_page_0_${Date.now()}`,
            type: 'image',
            content: dataUrl,
            pageIndex: 0,
            x: offsetXPercent,
            y: offsetYPercent,
            width: drawW,
            height: drawH,
            zIndex: 30,
            rotation: 0,
            aspectRatio: (img.naturalWidth || 800) / Math.max(1, img.naturalHeight || 600),
            lockAspectRatio: true,
          };

          resolve([{
            background: '#ffffff',
            dimension: { width: pageW, height: pageH },
            textLayer: [],
            imageLayer: [],
            elements: [imageElement],
            wordHtml: `<div style="text-align:center;"><img src="${dataUrl}" style="max-width:100%;height:auto;" /></div>`,
            isScannedPage: true,
            coverImage: dataUrl,
          }]);
        };
        img.onerror = () => reject(new Error("Impossible de charger l'image."));
        img.src = dataUrl;
      };
      reader.onerror = () => reject(new Error("Erreur lors de la lecture du fichier image."));
      reader.readAsDataURL(file);
    });
  }

  const pdfjs = await initPdfJs();
  const arrayBuffer = await file.arrayBuffer();

  if (onProgress) onProgress(`Lecture et analyse structurelle de ${file.name}...`);
  
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(arrayBuffer),
    cMapUrl: '/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/standard_fonts/',
    useSystemFonts: true,
    isEvalSupported: false
  });

  const pdf = await loadingTask.promise;
  const numPages = pdf.numPages;
  const pageIds = ensureDocumentPageIds(numPages);
  const pdfBookmarks = await extractPdfBookmarks(pdf, pageIds);
  const pagesData: ExtractedPageData[] = new Array(numPages);

  const processPage = async (pageNum: number) => {
    if (onProgress) {
      onProgress(`Reconstruction de ${file.name} — Page ${pageNum}/${numPages}...`);
    }

    const page = await pdf.getPage(pageNum);
    const reconstructed = await reconstructSinglePdfPage(page, pageNum - 1, pdf, pageIds);

    if (typeof page.cleanup === 'function') page.cleanup();

    pagesData[pageNum - 1] = {
      background: reconstructed.backgroundDataUrl,
      dimension: reconstructed.dimension,
      textLayer: reconstructed.textLayer || [],
      imageLayer: reconstructed.imageLayer || [],
      elements: reconstructed.elements || [],
      wordHtml: reconstructed.wordHtml || '<p><br/></p>',
      isScannedPage: reconstructed.isScannedPage,
      bookmarks: pageNum === 1 ? pdfBookmarks : undefined,
    };
  };

  // Process up to 3 pages concurrently for optimal balance between speed and memory
  const maxConcurrency = Math.min(3, numPages);
  for (let i = 1; i <= numPages; i += maxConcurrency) {
    const tasks = [];
    for (let c = 0; c < maxConcurrency && (i + c) <= numPages; c++) {
      tasks.push(processPage(i + c));
    }
    await Promise.all(tasks);
    await new Promise(r => setTimeout(r, 0));
  }

  if (typeof pdf.cleanup === 'function') pdf.cleanup();
  if (typeof pdf.destroy === 'function') pdf.destroy();

  return pagesData.filter(Boolean);
}

/**
 * Imports multiple PDF / Image files, reconstructs all pages into independent editable elements
 * (Canva mode) + structured HTML flow (Word mode), and returns a unified SmartDocument.
 */
export async function importMultiplePdfsAsDocument(
  files: File[],
  docId?: string,
  onProgress?: (msg: string) => void,
  customTitle?: string
): Promise<SmartDocument> {
  if (!files || files.length === 0) {
    throw new Error("Veuillez sélectionner au moins un fichier PDF.");
  }

  const processedFiles = await compressAnyFilesBatchInBackground(files, 'pdf_visual_importer');
  const allPagesData: ExtractedPageData[] = [];

  for (let i = 0; i < processedFiles.length; i++) {
    const file = processedFiles[i];
    if (onProgress) {
      onProgress(`Reconstruction du document ${i + 1}/${processedFiles.length} (${file.name})...`);
    }
    const pages = await extractPagesFromPdf(file, onProgress);
    allPagesData.push(...pages);
  }

  if (allPagesData.length === 0) {
    throw new Error("Aucune page n'a pu être extraite des fichiers sélectionnés.");
  }

  const id = docId || ("doc_" + Date.now() + "_" + Math.random().toString(36).substring(2, 9));
  const docTitle = customTitle || (files.length === 1 
    ? files[0].name.replace(/\.[^/.]+$/, "") 
    : `Dossier Multi-Pages (${files.length} documents)`);

  const pageBackgrounds = allPagesData.map(p => p.background);
  const pageDimensions = allPagesData.map(p => p.dimension);
  const pageTextLayers = allPagesData.map((p, idx) =>
    (p.textLayer || []).map(item => ({ ...item, pageIndex: idx }))
  );
  const pageImageLayers = allPagesData.map((p, idx) =>
    (p.imageLayer || []).map(item => ({ ...item, pageIndex: idx }))
  );
  const contentPages = allPagesData.map(p => p.wordHtml || "<p><br/></p>");

  // Re-index all reconstructed elements to their global page index across multi-file imports
  const pageIds = ensureDocumentPageIds(allPagesData.length);
  const allReconstructedElements: DocumentElement[] = [];
  const allBookmarks: DocumentBookmark[] = [];

  allPagesData.forEach((p, globalPageIdx) => {
    if (p.bookmarks && p.bookmarks.length > 0) {
      allBookmarks.push(...p.bookmarks);
    }
    if (p.elements && p.elements.length > 0) {
      p.elements.forEach((el, elIdx) => {
        const nextLinkData = el.linkData
          ? {
              ...el.linkData,
              targetPageId:
                typeof el.linkData.targetPageIndex === 'number'
                  ? pageIds[el.linkData.targetPageIndex]
                  : el.linkData.targetPageId,
            }
          : undefined;
        allReconstructedElements.push({
          ...el,
          id: `el_pdf_p${globalPageIdx}_${elIdx}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          pageIndex: globalPageIdx,
          linkData: nextLinkData,
        });
      });
    }
  });

  const primaryDim = pageDimensions[0] || { width: 800, height: 1132 };
  const firstCoverImage = allPagesData.find((p) => p.coverImage)?.coverImage;

  return {
    id,
    title: docTitle,
    content: JSON.stringify(contentPages),
    type: "Visuel",
    coverImage: firstCoverImage,
    pageIds,
    bookmarks: allBookmarks.length > 0 ? allBookmarks : undefined,
    styleSettings: {
      font: "Inter",
      fontSize: "14px",
      lineSpacing: "normal",
      margins: "standard",
      themeId: "classic-navy",
      charsPerPage: 1500,
      isVisualMode: true,
      visualWidth: primaryDim.width,
      visualHeight: primaryDim.height,
      visualBackgroundColor: "#ffffff",
      visualBackgroundImage: pageBackgrounds[0] && pageBackgrounds[0] !== '#ffffff' ? pageBackgrounds[0] : "",
      alignment: "left"
    },
    pageBackgrounds,
    pageDimensions,
    pageTextLayers,
    pageImageLayers,
    elements: allReconstructedElements,
    signatures: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

/**
 * Appends multiple PDF files to an existing SmartDocument seamlessly without losing
 * any existing content, reconstructed elements, annotations or signatures.
 */
export async function appendPdfsToExistingDocument(
  existingDoc: SmartDocument,
  files: File[],
  onProgress?: (msg: string) => void
): Promise<SmartDocument> {
  if (!files || files.length === 0) {
    throw new Error("Veuillez sélectionner au moins un fichier PDF à ajouter.");
  }

  const processedFiles = await compressAnyFilesBatchInBackground(files, 'pdf_visual_append');
  const newPagesData: ExtractedPageData[] = [];

  for (let i = 0; i < processedFiles.length; i++) {
    const file = processedFiles[i];
    if (onProgress) {
      onProgress(`Ajout et reconstruction du document ${i + 1}/${processedFiles.length} (${file.name})...`);
    }
    const pages = await extractPagesFromPdf(file, onProgress);
    newPagesData.push(...pages);
  }

  if (newPagesData.length === 0) {
    throw new Error("Aucune page n'a pu être extraite des fichiers ajoutés.");
  }

  let existingContentArray: string[] = [];
  try {
    existingContentArray = JSON.parse(existingDoc.content || "[]");
    if (!Array.isArray(existingContentArray)) {
      existingContentArray = [existingDoc.content || "<p></p>"];
    }
  } catch {
    existingContentArray = [existingDoc.content || "<p></p>"];
  }

  const existingBackgrounds = [...(existingDoc.pageBackgrounds || [])];
  const existingDimensions = [...(existingDoc.pageDimensions || [])];
  const existingTextLayers = [...(existingDoc.pageTextLayers || [])];
  const existingImageLayers = [...(existingDoc.pageImageLayers || [])];

  const basePageCount = Math.max(existingContentArray.length, existingBackgrounds.length, 1);
  while (existingBackgrounds.length < basePageCount) {
    existingBackgrounds.push("#ffffff");
    existingDimensions.push({ width: 800, height: 1132 });
    existingTextLayers.push([]);
    existingImageLayers.push([]);
  }
  while (existingContentArray.length < basePageCount) {
    existingContentArray.push("<p><br/></p>");
  }

  const addedBackgrounds = newPagesData.map(p => p.background);
  const addedDimensions = newPagesData.map(p => p.dimension);
  const addedTextLayers = newPagesData.map((p, idx) =>
    (p.textLayer || []).map(item => ({ ...item, pageIndex: basePageCount + idx }))
  );
  const addedImageLayers = newPagesData.map((p, idx) =>
    (p.imageLayer || []).map(item => ({ ...item, pageIndex: basePageCount + idx }))
  );
  const addedContent = newPagesData.map(p => p.wordHtml || "<p><br/></p>");

  const addedElements: DocumentElement[] = [];
  newPagesData.forEach((p, idx) => {
    const targetPageIdx = basePageCount + idx;
    if (p.elements && p.elements.length > 0) {
      p.elements.forEach((el, elIdx) => {
        addedElements.push({
          ...el,
          id: `el_pdf_p${targetPageIdx}_${elIdx}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          pageIndex: targetPageIdx
        });
      });
    }
  });

  const updatedBackgrounds = [...existingBackgrounds, ...addedBackgrounds];
  const updatedDimensions = [...existingDimensions, ...addedDimensions];
  const updatedTextLayers = [...existingTextLayers, ...addedTextLayers];
  const updatedImageLayers = [...existingImageLayers, ...addedImageLayers];
  const updatedContent = [...existingContentArray, ...addedContent];
  const updatedElements = [...(existingDoc.elements || []), ...addedElements];
  const updatedPageIds = ensureDocumentPageIds(existingDoc, updatedBackgrounds.length);

  return {
    ...existingDoc,
    type: "Visuel",
    content: JSON.stringify(updatedContent),
    pageIds: updatedPageIds,
    pageBackgrounds: updatedBackgrounds,
    pageDimensions: updatedDimensions,
    pageTextLayers: updatedTextLayers,
    pageImageLayers: updatedImageLayers,
    elements: updatedElements,
    styleSettings: {
      ...existingDoc.styleSettings,
      isVisualMode: true,
      visualBackgroundImage: updatedBackgrounds[0] || existingDoc.styleSettings?.visualBackgroundImage || ""
    },
    updatedAt: new Date().toISOString()
  };
}

export async function importPdfAsVisualDocument(
  file: File,
  docId?: string,
  onProgress?: (msg: string) => void
): Promise<SmartDocument> {
  return importMultiplePdfsAsDocument([file], docId, onProgress);
}

export async function importPdfAsEditableDocument(
  file: File,
  docId?: string,
  onProgress?: (msg: string) => void
): Promise<SmartDocument> {
  return importMultiplePdfsAsDocument([file], docId, onProgress);
}


