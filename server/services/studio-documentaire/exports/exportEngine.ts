/**
 * Simplify Studio Documentaire — Independent Multi-Format Export Engine
 *
 * Exports complete, structured, professionally styled documents in:
 * - DOCX (Word) via `docx` package: Cover page, TOC, numbered hierarchical sections,
 *   styled Markdown tables, headers & footers with page numbers, bibliography, annexes.
 * - PDF via `jspdf`: Cover page, TOC, clean typography, multi-page auto-pagination,
 *   tables, headers/footers/page numbers, bibliography, annexes.
 * - XLSX via `xlsx` package: Financial scenarios (Prudent/Central/Optimiste), Assumptions,
 *   Budget/Gantt/RACI/Risks/KPIs when available.
 * - CSV: Tabular financial or project dataset.
 *
 * Supports 4 visual styles: `academique`, `professionnel`, `institutionnel`, `minimaliste`.
 * Performs real binary verification (non-empty + magic bytes) before returning any export!
 */

import { createRequire } from 'module';
import { buildXlsxBuffer } from '../../../../src/lib/excelWorkbook.ts';
import type {
  StudioCalculationBundle,
  StudioProjectRecord,
  StudioSectionRecord,
  StudioVisualStyle,
} from '../studioTypes.ts';
import {
  buildDocxChartAssets,
  drawStudioPdfChartsPage,
} from './chartImageRenderer.ts';

const require = createRequire(import.meta.url);
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib/cjs/index.js') as typeof import('pdf-lib');

interface StylePalette {
  primaryHex: string;
  accentHex: string;
  mutedHex: string;
  surfaceHex: string;
  fontName: string;
  pdfFont: 'helvetica' | 'times';
}

const STYLE_PALETTES: Record<StudioVisualStyle, StylePalette> = {
  academique: {
    primaryHex: '1E293B',
    accentHex: '1D4ED8',
    mutedHex: '475569',
    surfaceHex: 'F1F5F9',
    fontName: 'Georgia',
    pdfFont: 'times',
  },
  professionnel: {
    primaryHex: '0F172A',
    accentHex: '0F766E',
    mutedHex: '475569',
    surfaceHex: 'F0FDFA',
    fontName: 'Calibri',
    pdfFont: 'helvetica',
  },
  institutionnel: {
    primaryHex: '1E3A5F',
    accentHex: 'B45309',
    mutedHex: '475569',
    surfaceHex: 'F8FAFC',
    fontName: 'Cambria',
    pdfFont: 'times',
  },
  minimaliste: {
    primaryHex: '111827',
    accentHex: '374151',
    mutedHex: '6B7280',
    surfaceHex: 'F9FAFB',
    fontName: 'Arial',
    pdfFont: 'helvetica',
  },
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16) || 15,
    parseInt(clean.slice(2, 4), 16) || 23,
    parseInt(clean.slice(4, 6), 16) || 42,
  ];
}

function sanitizePdfText(input: string): string {
  // Normalize typographic symbols unsupported by standard PDF WinAnsi fonts
  return String(input || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2022/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF\n]/g, ' ');
}

interface ParsedBlock {
  type: 'heading' | 'paragraph' | 'bullet' | 'quote' | 'table';
  level?: number;
  text?: string;
  headers?: string[];
  rows?: string[][];
}

function parseMarkdownToBlocks(md: string): ParsedBlock[] {
  const lines = String(md || '').split(/\r?\n/);
  const blocks: ParsedBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i].trim();
    if (!raw || raw === '---') {
      i++;
      continue;
    }

    // Markdown table
    if (raw.startsWith('|') && raw.endsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      if (tableLines.length >= 2) {
        const splitRow = (line: string) =>
          line
            .slice(1, -1)
            .split('|')
            .map((c) => c.replace(/<br\s*\/?>/gi, ' ; ').replace(/\*\*/g, '').trim());
        const headers = splitRow(tableLines[0]);
        const startIdx = /^[\s|:-]+$/.test(tableLines[1]) ? 2 : 1;
        const rows = tableLines.slice(startIdx).map(splitRow);
        blocks.push({ type: 'table', headers, rows });
      }
      continue;
    }

    // Headings
    const hMatch = raw.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      blocks.push({
        type: 'heading',
        level: hMatch[1].length,
        text: hMatch[2].replace(/\*\*/g, '').trim(),
      });
      i++;
      continue;
    }

    // Blockquote
    if (raw.startsWith('>')) {
      blocks.push({
        type: 'quote',
        text: raw.replace(/^>\s?/, '').replace(/\*\*/g, '').trim(),
      });
      i++;
      continue;
    }

    // Bullet / numbered list
    if (/^([-*•]|\d+\.)\s+/.test(raw)) {
      blocks.push({
        type: 'bullet',
        text: raw.replace(/^([-*•]|\d+\.)\s+/, '').replace(/\*\*/g, '').trim(),
      });
      i++;
      continue;
    }

    // Paragraph (join contiguous plain lines)
    const paraLines: string[] = [raw];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('|') &&
      !lines[i].trim().startsWith('>') &&
      !/^([-*•]|\d+\.)\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push({
      type: 'paragraph',
      text: paraLines.join(' ').replace(/\*\*/g, '').replace(/`/g, '').trim(),
    });
  }

  return blocks;
}

export function verifyBinaryExportIntegrity(
  buffer: Buffer,
  format: 'docx' | 'pdf' | 'xlsx' | 'csv'
): { valid: boolean; reason?: string } {
  if (!buffer || buffer.length < 32) {
    return { valid: false, reason: 'Fichier généré vide ou trop court.' };
  }
  if (format === 'pdf') {
    const header = buffer.subarray(0, 4).toString('ascii');
    if (header !== '%PDF') {
      return { valid: false, reason: 'Signature binaire PDF (%PDF) invalide.' };
    }
  } else if (format === 'docx' || format === 'xlsx') {
    // OpenXML ZIP magic bytes: PK\x03\x04
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      return { valid: false, reason: `Signature archive OpenXML (${format.toUpperCase()}) invalide.` };
    }
  }
  return { valid: true };
}

// ---------------------------------------------------------------------------
// 1. DOCX Export (Word)
// ---------------------------------------------------------------------------

export async function generateStudioDocxBuffer(params: {
  project: StudioProjectRecord;
  sections: StudioSectionRecord[];
  visualStyle?: StudioVisualStyle;
}): Promise<Buffer> {
  const docxMod: any = await import('docx');
  const {
    AlignmentType,
    BorderStyle,
    Document,
    Footer,
    Header,
    HeadingLevel,
    ImageRun,
    Packer,
    PageBreak,
    PageNumber,
    Paragraph,
    ShadingType,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = docxMod;

  const { project, sections } = params;
  const styleKey = params.visualStyle || project.visualStyle || 'professionnel';
  const palette = STYLE_PALETTES[styleKey] || STYLE_PALETTES.professionnel;
  const dateLabel = new Date().toLocaleDateString('fr-FR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const children: any[] = [];

  // Cover page
  children.push(
    new Paragraph({
      spacing: { before: 1400, after: 300 },
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: project.category.toUpperCase(),
          bold: true,
          size: 22,
          color: palette.accentHex,
          font: palette.fontName,
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 200, after: 300 },
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: project.title,
          bold: true,
          size: 52,
          color: palette.primaryHex,
          font: palette.fontName,
        }),
      ],
    })
  );

  if (project.subtitle) {
    children.push(
      new Paragraph({
        spacing: { after: 600 },
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text: project.subtitle,
            italics: true,
            size: 28,
            color: palette.mutedHex,
            font: palette.fontName,
          }),
        ],
      })
    );
  }

  children.push(
    new Paragraph({
      spacing: { before: 2400, after: 120 },
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: `Norme bibliographique : ${project.bibliographyStyle}  •  Style : ${styleKey}`,
          size: 20,
          color: palette.mutedHex,
          font: palette.fontName,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 200 },
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: `Édité le ${dateLabel} — Simplify Studio Documentaire`,
          size: 20,
          color: palette.mutedHex,
          font: palette.fontName,
        }),
      ],
    }),
    new Paragraph({ children: [new PageBreak()] })
  );

  // Table of Contents
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 260 },
      children: [
        new TextRun({
          text: 'Table des matières',
          bold: true,
          size: 34,
          color: palette.primaryHex,
          font: palette.fontName,
        }),
      ],
    })
  );

  // Paginated Table of Contents (2-column borderless table with estimated page numbers)
  let runningPage = 3;
  const tocRows: any[] = [];
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    if (i > 0 && sec.level === 1) runningPage += 1;
    const secPage = runningPage;
    runningPage += Math.max(0, Math.ceil(sec.wordCount / 360) - 1);

    tocRows.push(
      new TableRow({
        children: [
          new TableCell({
            width: { size: 86, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.NONE },
              left: { style: BorderStyle.NONE },
              right: { style: BorderStyle.NONE },
              bottom: { style: BorderStyle.DOTTED, size: 4, color: 'CBD5E1' },
            },
            children: [
              new Paragraph({
                spacing: { before: 40, after: 60 },
                indent: { left: sec.level > 1 ? 360 : 0 },
                children: [
                  new TextRun({
                    text: `${sec.code ? `${sec.code}. ` : ''}${sec.title}`,
                    bold: sec.level === 1,
                    size: sec.level === 1 ? 22 : 20,
                    color: palette.primaryHex,
                    font: palette.fontName,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 14, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.NONE },
              left: { style: BorderStyle.NONE },
              right: { style: BorderStyle.NONE },
              bottom: { style: BorderStyle.DOTTED, size: 4, color: 'CBD5E1' },
            },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { before: 40, after: 60 },
                children: [
                  new TextRun({
                    text: `p. ${secPage}`,
                    bold: sec.level === 1,
                    size: 20,
                    color: palette.mutedHex,
                    font: palette.fontName,
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  if (tocRows.length > 0) {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: tocRows,
      })
    );
  }
  children.push(new Paragraph({ children: [new PageBreak()] }));

  // Sections content
  for (let sIdx = 0; sIdx < sections.length; sIdx++) {
    const sec = sections[sIdx];
    if (sIdx > 0 && sec.level === 1) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    children.push(
      new Paragraph({
        heading: sec.level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 180 },
        children: [
          new TextRun({
            text: `${sec.code ? `${sec.code}. ` : ''}${sec.title}`,
            bold: true,
            size: sec.level === 1 ? 32 : 26,
            color: sec.level === 1 ? palette.primaryHex : palette.accentHex,
            font: palette.fontName,
          }),
        ],
      })
    );

    const blocks = parseMarkdownToBlocks(sec.contentMarkdown);
    for (const b of blocks) {
      if (b.type === 'heading') {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_3,
            spacing: { before: 200, after: 100 },
            children: [
              new TextRun({
                text: b.text || '',
                bold: true,
                size: 24,
                color: palette.accentHex,
                font: palette.fontName,
              }),
            ],
          })
        );
      } else if (b.type === 'bullet') {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 90 },
            children: [
              new TextRun({
                text: b.text || '',
                size: 22,
                color: '1F2937',
                font: palette.fontName,
              }),
            ],
          })
        );
      } else if (b.type === 'quote') {
        children.push(
          new Paragraph({
            spacing: { before: 120, after: 140 },
            indent: { left: 420 },
            shading: { type: ShadingType.CLEAR, fill: palette.surfaceHex },
            children: [
              new TextRun({
                text: b.text || '',
                italics: true,
                size: 21,
                color: palette.mutedHex,
                font: palette.fontName,
              }),
            ],
          })
        );
      } else if (b.type === 'table' && b.headers && b.headers.length > 0) {
        const colCount = b.headers.length;
        const headerRow = new TableRow({
          tableHeader: true,
          children: b.headers.map(
            (h) =>
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: palette.primaryHex },
                children: [
                  new Paragraph({
                    spacing: { before: 80, after: 80 },
                    children: [
                      new TextRun({
                        text: h,
                        bold: true,
                        size: 19,
                        color: 'FFFFFF',
                        font: palette.fontName,
                      }),
                    ],
                  }),
                ],
              })
          ),
        });

        const dataRows = (b.rows || []).map(
          (row, rIdx) =>
            new TableRow({
              children: Array.from({ length: colCount }).map((_, cIdx) => {
                const cellText = row[cIdx] || '';
                return new TableCell({
                  shading:
                    rIdx % 2 === 1
                      ? { type: ShadingType.CLEAR, fill: palette.surfaceHex }
                      : undefined,
                  children: [
                    new Paragraph({
                      spacing: { before: 60, after: 60 },
                      children: [
                        new TextRun({
                          text: cellText,
                          size: 19,
                          color: '1F2937',
                          font: palette.fontName,
                        }),
                      ],
                    }),
                  ],
                });
              }),
            })
        );

        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
              insideVertical: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
            },
            rows: [headerRow, ...dataRows],
          }),
          new Paragraph({ spacing: { after: 140 }, children: [] })
        );
      } else {
        children.push(
          new Paragraph({
            spacing: { after: 150, line: 310 },
            alignment: AlignmentType.JUSTIFIED,
            children: [
              new TextRun({
                text: b.text || '',
                size: 22,
                color: '1F2937',
                font: palette.fontName,
              }),
            ],
          })
        );
      }
    }
  }

  // Inject real PNG chart visuals into DOCX before packing if calculation models exist
  const chartAssets = buildDocxChartAssets(
    project.calculationsJson,
    hexToRgb(palette.primaryHex),
    hexToRgb(palette.accentHex)
  );
  if (chartAssets.length > 0) {
    children.push(new Paragraph({ children: [new PageBreak()] }));
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 120, after: 200 },
        children: [
          new TextRun({
            text: 'Synthèse graphique et visualisations',
            bold: true,
            size: 32,
            color: palette.primaryHex,
            font: palette.fontName,
          }),
        ],
      })
    );
    for (const asset of chartAssets) {
      children.push(
        new Paragraph({
          spacing: { before: 180, after: 80 },
          children: [
            new TextRun({
              text: asset.title,
              bold: true,
              size: 22,
              color: palette.accentHex,
              font: palette.fontName,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 80 },
          children: [
            new ImageRun({
              type: 'png',
              data: asset.pngBuffer,
              transformation: {
                width: asset.widthPx,
                height: asset.heightPx,
              },
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 220 },
          children: [
            new TextRun({
              text: asset.caption,
              italics: true,
              size: 18,
              color: palette.mutedHex,
              font: palette.fontName,
            }),
          ],
        })
      );
    }
  }

  const finalDoc = new Document({
    creator: 'Simplify Studio Documentaire',
    title: project.title,
    description: project.subtitle || project.category,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: project.title,
                    size: 18,
                    color: palette.mutedHex,
                    font: palette.fontName,
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: 'Simplify Studio Documentaire — Page ',
                    size: 18,
                    color: palette.mutedHex,
                    font: palette.fontName,
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    size: 18,
                    color: palette.mutedHex,
                    font: palette.fontName,
                  }),
                  new TextRun({
                    text: ' / ',
                    size: 18,
                    color: palette.mutedHex,
                    font: palette.fontName,
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    size: 18,
                    color: palette.mutedHex,
                    font: palette.fontName,
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const buffer = await Packer.toBuffer(finalDoc);
  const check = verifyBinaryExportIntegrity(buffer, 'docx');
  if (!check.valid) throw new Error(`Échec de vérification DOCX : ${check.reason}`);
  return buffer;
}

// ---------------------------------------------------------------------------
// 2. PDF Export (Clean Multi-Page Typography via pdf-lib)
// ---------------------------------------------------------------------------

function wrapTextForFont(text: string, font: any, fontSize: number, maxWidth: number): string[] {
  const clean = sanitizePdfText(text).replace(/\n+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function generateStudioPdfBuffer(params: {
  project: StudioProjectRecord;
  sections: StudioSectionRecord[];
  visualStyle?: StudioVisualStyle;
}): Promise<Buffer> {
  const { project, sections } = params;
  const styleKey = params.visualStyle || project.visualStyle || 'professionnel';
  const palette = STYLE_PALETTES[styleKey] || STYLE_PALETTES.professionnel;
  const [pr, pg, pb] = hexToRgb(palette.primaryHex).map((v) => v / 255);
  const [ar, ag, ab] = hexToRgb(palette.accentHex).map((v) => v / 255);

  const primaryColor = rgb(pr, pg, pb);
  const accentColor = rgb(ar, ag, ab);
  const bodyColor = rgb(0.12, 0.16, 0.22);
  const mutedColor = rgb(0.39, 0.45, 0.54);
  const whiteColor = rgb(1, 1, 1);

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(sanitizePdfText(project.title));
  pdfDoc.setCreator('Simplify Studio Documentaire');

  const isSerif = palette.pdfFont === 'times';
  const fontRegular = await pdfDoc.embedFont(isSerif ? StandardFonts.TimesRoman : StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(isSerif ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold);
  const fontItalic = await pdfDoc.embedFont(isSerif ? StandardFonts.TimesRomanItalic : StandardFonts.HelveticaOblique);

  const pageWidth = 595.28; // A4 pt
  const pageHeight = 841.89;
  const marginX = 56;
  const contentWidth = pageWidth - marginX * 2;

  // --- Page 1: Cover Page ---
  const cover = pdfDoc.addPage([pageWidth, pageHeight]);
  cover.drawRectangle({ x: 0, y: pageHeight - 40, width: pageWidth, height: 40, color: primaryColor });
  cover.drawRectangle({ x: 0, y: pageHeight - 46, width: pageWidth, height: 6, color: accentColor });

  const catText = sanitizePdfText(project.category.toUpperCase());
  const catW = fontBold.widthOfTextAtSize(catText, 11);
  cover.drawText(catText, {
    x: (pageWidth - catW) / 2,
    y: pageHeight - 210,
    size: 11,
    font: fontBold,
    color: accentColor,
  });

  const titleLines = wrapTextForFont(project.title, fontBold, 24, contentWidth - 20);
  let coverY = pageHeight - 255;
  for (const line of titleLines) {
    const w = fontBold.widthOfTextAtSize(line, 24);
    cover.drawText(line, { x: (pageWidth - w) / 2, y: coverY, size: 24, font: fontBold, color: primaryColor });
    coverY -= 32;
  }

  if (project.subtitle) {
    coverY -= 10;
    const subLines = wrapTextForFont(project.subtitle, fontItalic, 13, contentWidth - 40);
    for (const line of subLines) {
      const w = fontItalic.widthOfTextAtSize(line, 13);
      cover.drawText(line, { x: (pageWidth - w) / 2, y: coverY, size: 13, font: fontItalic, color: mutedColor });
      coverY -= 19;
    }
  }

  cover.drawLine({
    start: { x: 180, y: 170 },
    end: { x: pageWidth - 180, y: 170 },
    thickness: 1.2,
    color: accentColor,
  });

  const metaLine1 = sanitizePdfText(
    `Norme : ${project.bibliographyStyle}  |  Style : ${styleKey}  |  ~${project.estimatedPages || Math.max(1, sections.length)} pages`
  );
  const metaLine2 = sanitizePdfText(
    `Genere le ${new Date().toLocaleDateString('fr-FR')} - Simplify Studio Documentaire`
  );
  cover.drawText(metaLine1, {
    x: (pageWidth - fontRegular.widthOfTextAtSize(metaLine1, 10)) / 2,
    y: 145,
    size: 10,
    font: fontRegular,
    color: mutedColor,
  });
  cover.drawText(metaLine2, {
    x: (pageWidth - fontRegular.widthOfTextAtSize(metaLine2, 10)) / 2,
    y: 126,
    size: 10,
    font: fontRegular,
    color: mutedColor,
  });

  // Helper for flowing body pages
  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - 72;

  const newPage = () => {
    page = pdfDoc.addPage([pageWidth, pageHeight]);
    cursorY = pageHeight - 72;
  };

  const ensureSpace = (neededPt: number) => {
    if (cursorY - neededPt < 64) {
      newPage();
    }
  };

  // --- Page 2: Paginated Table of Contents (exact page numbers stamped after body layout) ---
  page.drawText('Table des matieres', {
    x: marginX,
    y: cursorY,
    size: 17,
    font: fontBold,
    color: primaryColor,
  });
  cursorY -= 28;

  const tocSlots: Array<{
    sectionId: string;
    tocPage: any;
    y: number;
    endTextX: number;
    fontUse: any;
    sizeUse: number;
  }> = [];

  for (const sec of sections) {
    const fontUse = sec.level === 1 ? fontBold : fontRegular;
    const sizeUse = sec.level === 1 ? 10.5 : 9.5;
    const indent = sec.level > 1 ? 18 : 0;
    const labelText = `${sec.code ? `${sec.code}. ` : ''}${sec.title}`;
    const lines = wrapTextForFont(labelText, fontUse, sizeUse, contentWidth - indent - 44);
    ensureSpace(lines.length * 15 + 6);
    let lastLineWidth = 0;
    let lastLineY = cursorY;
    for (const line of lines) {
      page.drawText(line, { x: marginX + indent, y: cursorY, size: sizeUse, font: fontUse, color: bodyColor });
      lastLineWidth = fontUse.widthOfTextAtSize(line, sizeUse);
      lastLineY = cursorY;
      cursorY -= 14.5;
    }
    tocSlots.push({
      sectionId: sec.id,
      tocPage: page,
      y: lastLineY,
      endTextX: marginX + indent + lastLineWidth + 6,
      fontUse,
      sizeUse,
    });
    cursorY -= 4;
  }

  // --- Body Sections (record exact 1-based starting page number for each section) ---
  const sectionStartPages = new Map<string, number>();

  for (const sec of sections) {
    if (sec.level === 1) {
      newPage();
    } else {
      ensureSpace(44);
      cursorY -= 10;
    }
    sectionStartPages.set(sec.id, pdfDoc.getPageCount());

    const hSize = sec.level === 1 ? 15 : 12.5;
    const hColor = sec.level === 1 ? primaryColor : accentColor;
    const hLines = wrapTextForFont(`${sec.code ? `${sec.code}. ` : ''}${sec.title}`, fontBold, hSize, contentWidth);
    for (const line of hLines) {
      ensureSpace(22);
      page.drawText(line, { x: marginX, y: cursorY, size: hSize, font: fontBold, color: hColor });
      cursorY -= hSize + 6;
    }
    cursorY -= 6;

    const blocks = parseMarkdownToBlocks(sec.contentMarkdown);
    for (const b of blocks) {
      if (b.type === 'heading') {
        const lines = wrapTextForFont(b.text || '', fontBold, 11.5, contentWidth);
        ensureSpace(lines.length * 16 + 10);
        for (const line of lines) {
          page.drawText(line, { x: marginX, y: cursorY, size: 11.5, font: fontBold, color: accentColor });
          cursorY -= 16;
        }
        cursorY -= 4;
      } else if (b.type === 'bullet') {
        const lines = wrapTextForFont(`- ${b.text || ''}`, fontRegular, 10.5, contentWidth - 14);
        ensureSpace(lines.length * 15 + 6);
        for (const line of lines) {
          page.drawText(line, { x: marginX + 10, y: cursorY, size: 10.5, font: fontRegular, color: bodyColor });
          cursorY -= 14.5;
        }
        cursorY -= 3;
      } else if (b.type === 'quote') {
        const lines = wrapTextForFont(b.text || '', fontItalic, 10, contentWidth - 22);
        ensureSpace(lines.length * 14 + 10);
        for (const line of lines) {
          page.drawText(line, { x: marginX + 14, y: cursorY, size: 10, font: fontItalic, color: mutedColor });
          cursorY -= 14;
        }
        cursorY -= 6;
      } else if (b.type === 'table' && b.headers && b.headers.length > 0) {
        const colCount = Math.min(6, b.headers.length);
        const colW = contentWidth / colCount;
        ensureSpace(36);
        page.drawRectangle({ x: marginX, y: cursorY - 5, width: contentWidth, height: 18, color: primaryColor });
        for (let c = 0; c < colCount; c++) {
          const cell = sanitizePdfText(b.headers[c] || '').slice(0, 22);
          page.drawText(cell, { x: marginX + c * colW + 4, y: cursorY, size: 8.5, font: fontBold, color: whiteColor });
        }
        cursorY -= 18;

        for (const r of (b.rows || []).slice(0, 25)) {
          ensureSpace(18);
          for (let c = 0; c < colCount; c++) {
            const cell = sanitizePdfText(r[c] || '').slice(0, 24);
            page.drawText(cell, { x: marginX + c * colW + 4, y: cursorY, size: 8.5, font: fontRegular, color: bodyColor });
          }
          page.drawLine({
            start: { x: marginX, y: cursorY - 4 },
            end: { x: marginX + contentWidth, y: cursorY - 4 },
            thickness: 0.5,
            color: rgb(0.88, 0.91, 0.94),
          });
          cursorY -= 16;
        }
        cursorY -= 8;
      } else {
        const lines = wrapTextForFont(b.text || '', fontRegular, 10.5, contentWidth);
        for (const line of lines) {
          ensureSpace(16);
          page.drawText(line, { x: marginX, y: cursorY, size: 10.5, font: fontRegular, color: bodyColor });
          cursorY -= 15;
        }
        cursorY -= 6;
      }
    }
  }

  // --- Append Vector Charts Page when deterministic calculations are present ---
  if (project.calculationsJson) {
    drawStudioPdfChartsPage({
      pdfDoc,
      calculations: project.calculationsJson,
      fontRegular,
      fontBold,
      primaryColor,
      accentColor,
      mutedColor,
      bodyColor,
      rgbFn: rgb,
      sanitize: sanitizePdfText,
      pageWidth,
      pageHeight,
      marginX,
    });
  }

  // --- Stamp exact page numbers + subtle leader lines onto the Table of Contents ---
  for (const slot of tocSlots) {
    const pNum = sectionStartPages.get(slot.sectionId);
    if (!pNum) continue;
    const numStr = String(pNum);
    const numW = slot.fontUse.widthOfTextAtSize(numStr, slot.sizeUse);
    const rightX = pageWidth - marginX - numW;
    if (rightX - slot.endTextX > 14) {
      slot.tocPage.drawLine({
        start: { x: slot.endTextX, y: slot.y + 2 },
        end: { x: rightX - 6, y: slot.y + 2 },
        thickness: 0.4,
        dashArray: [1.5, 2.5],
        color: rgb(0.75, 0.8, 0.86),
      });
    }
    slot.tocPage.drawText(numStr, {
      x: rightX,
      y: slot.y,
      size: slot.sizeUse,
      font: slot.fontUse,
      color: primaryColor,
    });
  }

  // --- Headers & Footers (skip cover page) ---
  const allPages = pdfDoc.getPages();
  const totalPages = allPages.length;
  for (let i = 1; i < totalPages; i++) {
    const p = allPages[i];
    const headerTitle = sanitizePdfText(project.title.slice(0, 68));
    p.drawText(headerTitle, { x: marginX, y: pageHeight - 32, size: 8.5, font: fontRegular, color: mutedColor });
    p.drawText('Simplify Studio Documentaire', { x: marginX, y: 28, size: 8.5, font: fontRegular, color: mutedColor });
    const pageNumText = `Page ${i + 1} / ${totalPages}`;
    const numW = fontRegular.widthOfTextAtSize(pageNumText, 8.5);
    p.drawText(pageNumText, { x: pageWidth - marginX - numW, y: 28, size: 8.5, font: fontRegular, color: mutedColor });
  }

  const pdfBytes = await pdfDoc.save();
  const buffer = Buffer.from(pdfBytes);
  const check = verifyBinaryExportIntegrity(buffer, 'pdf');
  if (!check.valid) throw new Error(`Échec de vérification PDF : ${check.reason}`);
  return buffer;
}

// ---------------------------------------------------------------------------
// 3. XLSX & CSV Export (Financial Models & Project Tables)
// ---------------------------------------------------------------------------

export async function generateStudioXlsxBuffer(params: {
  project: StudioProjectRecord;
  calculations: StudioCalculationBundle | null;
}): Promise<Buffer> {
  const calc = params.calculations;
  const sheets: Array<{ name: string; rows: any[][]; autoColumnWidth?: boolean }> = [];

  // Sheet 1: Project Metadata & Assumptions
  const metaRows: any[][] = [
    ['Projet', params.project.title],
    ['Catégorie', params.project.category],
    ['Devise', calc?.currency || 'N/A'],
    ['Date export', new Date().toISOString().slice(0, 10)],
    [],
    ['Paramètre', 'Valeur', 'Statut de provenance'],
    ...(calc?.assumptions || []).map((a) => [
      a.label,
      a.value,
      a.provenance === 'confirmed' ? 'Donnée confirmée' : 'Hypothèse estimative',
    ]),
  ];
  sheets.push({ name: 'Hypotheses', rows: metaRows, autoColumnWidth: true });

  if (calc?.financialModel) {
    const fin = calc.financialModel;
    const summaryRows: any[][] = [
      ['Scénario', 'CA cumulé', 'Résultat net cumulé', 'Seuil rentabilité annuel', 'ROI (%)', 'Délai récupération (mois)'],
      ...fin.scenarios.map((s) => [
        s.name,
        s.totalRevenue,
        s.totalNetResult,
        s.breakEvenRevenue,
        s.roiPercent,
        s.paybackMonths ?? `> ${fin.horizonYears * 12}`,
      ]),
    ];
    sheets.push({ name: 'Scenarios_Synthese', rows: summaryRows, autoColumnWidth: true });

    for (const s of fin.scenarios) {
      const rows: any[][] = [
        ['Année', 'Chiffre d’affaires', 'Coûts variables', 'Charges fixes', 'Marge brute', 'Résultat net', 'Trésorerie cumulée'],
        ...s.yearlyRows.map((r) => [
          `Année ${r.year}`,
          r.revenue,
          r.variableCosts,
          r.fixedCosts,
          r.grossMargin,
          r.netResult,
          r.cumulativeCashFlow,
        ]),
      ];
      sheets.push({ name: `Plan_${s.name}`, rows, autoColumnWidth: true });
    }
  }

  if (calc?.projectManagement) {
    const pm = calc.projectManagement;
    const budgetRows: any[][] = [
      ['Poste budgétaire', 'Montant', 'Part (%)', 'Statut'],
      ...pm.budgetBreakdown.map((b) => [b.category, b.amount, b.sharePercent, b.provenance]),
    ];
    sheets.push({ name: 'Budget_Projet', rows: budgetRows, autoColumnWidth: true });

    const ganttRows: any[][] = [
      ['Phase', 'Mois début', 'Mois fin', 'Livrable clé', 'Responsable'],
      ...pm.milestones.map((m) => [m.phase, m.startMonth, m.endMonth, m.deliverable, m.owner]),
    ];
    sheets.push({ name: 'Planning_Gantt', rows: ganttRows, autoColumnWidth: true });

    const riskRows: any[][] = [
      ['Risque', 'Probabilité', 'Impact', 'Score (/9)', 'Mitigation'],
      ...pm.riskMatrix.map((r) => [r.risk, r.probability, r.impact, r.score, r.mitigation]),
    ];
    sheets.push({ name: 'Risques', rows: riskRows, autoColumnWidth: true });
  }

  const out = Buffer.from(await buildXlsxBuffer(sheets));
  const check = verifyBinaryExportIntegrity(out, 'xlsx');
  if (!check.valid) throw new Error(`Échec de vérification XLSX : ${check.reason}`);
  return out;
}

export function generateStudioCsvBuffer(params: {
  project: StudioProjectRecord;
  calculations: StudioCalculationBundle | null;
}): Buffer {
  const lines: string[] = [];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

  if (params.calculations?.financialModel) {
    lines.push(['Scenario', 'Annee', 'Chiffre_Affaires', 'Couts_Variables', 'Charges_Fixes', 'Marge_Brute', 'Resultat_Net', 'Tresorerie_Cumulee'].map(esc).join(';'));
    for (const s of params.calculations.financialModel.scenarios) {
      for (const r of s.yearlyRows) {
        lines.push([s.name, r.year, r.revenue, r.variableCosts, r.fixedCosts, r.grossMargin, r.netResult, r.cumulativeCashFlow].map(esc).join(';'));
      }
    }
  } else if (params.calculations?.projectManagement) {
    lines.push(['Poste_Budgetaire', 'Montant', 'Part_Pourcent', 'Statut'].map(esc).join(';'));
    for (const b of params.calculations.projectManagement.budgetBreakdown) {
      lines.push([b.category, b.amount, b.sharePercent, b.provenance].map(esc).join(';'));
    }
  } else {
    lines.push(['Projet', 'Categorie', 'Mots', 'Pages_Estimees', 'Statut'].map(esc).join(';'));
    lines.push([params.project.title, params.project.category, params.project.wordCount, params.project.estimatedPages, params.project.status].map(esc).join(';'));
  }

  return Buffer.from('\uFEFF' + lines.join('\n'), 'utf8');
}
