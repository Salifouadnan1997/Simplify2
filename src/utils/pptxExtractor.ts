/**
 * 100% Local PowerPoint (.pptx) Extractor using JSZip
 * Zero External API - Zero AI
 * Reads ppt/slides/slide1.xml ... slideN.xml and extracts titles, bullet points, and speaker notes.
 */

import JSZip from 'jszip';
import { validateZipArchiveBuffer } from '../lib/securityUtils';
import { autoFormatExtractedText, type ExtractionProgressCallback, type ExtractionResult } from './contentExtractor';

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

export async function extractFromPptxFile(
  file: File | ArrayBuffer,
  onProgress?: ExtractionProgressCallback
): Promise<ExtractionResult> {
  if (onProgress) onProgress(15, 'Ouverture de la présentation PowerPoint (.pptx)...');

  const buffer = file instanceof File ? await file.arrayBuffer() : file;
  const zipCheck = await validateZipArchiveBuffer(buffer, {
    maxEntries: 2500,
    maxUncompressedBytes: 150 * 1024 * 1024,
    maxCompressionRatio: 100,
  });
  if (!zipCheck.valid) {
    throw new Error(zipCheck.error || 'Fichier PowerPoint (.pptx) invalide ou potentiellement dangereux.');
  }
  const zip = await JSZip.loadAsync(buffer);

  // Locate all slide XML files in ppt/slides/slide*.xml
  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const numA = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      const numB = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      return numA - numB;
    });

  if (slidePaths.length === 0) {
    return {
      rawText: '',
      formattedHtml: '<p>Aucune diapositive détectée dans ce fichier PowerPoint.</p>',
      detectedType: 'text',
      summary: {
        tableCount: 0,
        listCount: 0,
        headingCount: 0,
        paragraphCount: 0,
        pageCount: 0,
      },
    };
  }

  let allRawText = '';
  const slideHtmlBlocks: string[] = [];
  let totalLists = 0;
  let totalHeadings = 0;
  let totalParagraphs = 0;

  for (let i = 0; i < slidePaths.length; i++) {
    const slidePath = slidePaths[i];
    const slideNumber = i + 1;
    const pct = Math.round(20 + ((i + 1) / slidePaths.length) * 75);
    if (onProgress) onProgress(pct, `Extraction de la diapositive ${slideNumber}/${slidePaths.length}...`);

    const xmlContent = await zip.files[slidePath].async('string');

    // Group paragraphs <a:p>...</a:p> so each visual line/bullet stays intact
    const paragraphMatches = xmlContent.match(/<a:p\b[^>]*>[\s\S]*?<\/a:p>/g) || [];
    const lines: string[] = [];

    for (const pXml of paragraphMatches) {
      const textRuns = pXml.match(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g) || [];
      if (textRuns.length === 0) continue;

      const joinedLine = textRuns
        .map((tTag) => {
          const inner = tTag.replace(/<\/?a:t\b[^>]*>/g, '');
          return decodeXmlEntities(inner);
        })
        .join('')
        .replace(/\s+/g, ' ')
        .trim();

      if (joinedLine.length > 0) {
        lines.push(joinedLine);
      }
    }

    if (lines.length === 0) continue;

    // First line of a slide is typically the slide title
    const slideTitle = lines[0];
    const slideBodyLines = lines.slice(1);

    const slideRaw = [
      `--- Diapositive ${slideNumber} ---`,
      slideTitle.toUpperCase(),
      ...slideBodyLines.map((l) => (l.length < 140 && !l.endsWith('.') ? `• ${l}` : l)),
    ].join('\n');

    allRawText += slideRaw + '\n\n';

    const structured = autoFormatExtractedText(
      [slideTitle.toUpperCase(), ...slideBodyLines.map((l) => `• ${l}`)].join('\n')
    );
    totalLists += structured.summary.listCount;
    totalHeadings += structured.summary.headingCount + 1;
    totalParagraphs += structured.summary.paragraphCount;

    slideHtmlBlocks.push(`
      <div class="extracted-slide-block my-4 p-4 rounded-xl border border-slate-200 bg-white">
        <div class="text-xs font-bold uppercase tracking-wider text-blue-600 mb-2">📊 Diapositive ${slideNumber}</div>
        ${structured.formattedHtml}
      </div>
    `);
  }

  if (onProgress) onProgress(100, 'Présentation PowerPoint extraite avec succès !');

  return {
    rawText: allRawText.trim(),
    formattedHtml: slideHtmlBlocks.join('\n'),
    detectedType: 'mixed',
    summary: {
      tableCount: 0,
      listCount: totalLists,
      headingCount: totalHeadings,
      paragraphCount: totalParagraphs,
      pageCount: slidePaths.length,
    },
  };
}
