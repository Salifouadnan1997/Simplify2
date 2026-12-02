import { authService } from "../lib/authService";
import { safeHtml2Canvas, safeSavePdf, safeDownloadBlob } from "./pdfSanitizer";
import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell, WidthType, BorderStyle } from "docx";
import { sanitizeRichHtml } from "../lib/sanitizeHtml";

export type ExportMode = "client" | "server";

export type ExportPaperFormat = "a4-portrait" | "a4-landscape" | "letter-portrait" | "letter-landscape" | "visual-square" | "visual-custom";

export interface ExportEngineOptions {
  mode?: ExportMode;
  format: string;
  quality?: number;
  scale?: number;
  hasWatermark?: boolean;
  documentId?: string;
  docTitle?: string;
  isVisualMode?: boolean;
  pageWidth?: number;
  pageHeight?: number;
  backgroundColor?: string;
  transparentBackground?: boolean;
  onProgress?: (progressText: string) => void;
  isAborted?: () => boolean;
}

export interface ExportAuthResult {
  success: boolean;
  hasWatermark: boolean;
  token?: string;
  plan?: string;
  code?: string;
  rawRes?: any;
  error?: string;
  upgradeRequired?: boolean;
  quota?: any;
}

/**
 * Request cryptographically signed export authorization from the server.
 * The server is the SOLE AUTHORITY on whether a watermark must be applied (PostgreSQL database validation).
 */
export async function requestExportAuthorization(
  documentId?: string,
  exportType: string = 'pdf'
): Promise<ExportAuthResult> {
  const isDev = process.env.NODE_ENV !== 'production';

  try {
    const token = await authService.getFreshToken();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    } else {
      return { success: false, hasWatermark: true, code: "AUTHENTICATION_REQUIRED", error: "Veuillez vous connecter pour exporter." };
    }
    if (token && token !== 'null' && token !== 'undefined' && token.trim() !== '') {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const requestBody = {
      documentId: documentId || undefined,
      exportType
    };

    if (isDev) {
      console.log("[ExportEngine DEV] REQUEST:", {
        method: "POST",
        url: "/api/exports/authorize",
        headers: {
          "Content-Type": headers["Content-Type"],
          
          "Authorization": headers["Authorization"] ? "Bearer [EXISTS]" : "[NONE]"
        },
        body: requestBody
      });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60000);

    const response = await fetch('/api/exports/authorize', {
      method: 'POST',
      headers,
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    let data: any = {};
    const rawText = await response.text();
    try {
      data = JSON.parse(rawText);
    } catch {
      data = { error: rawText || `Erreur serveur (${response.status})` };
    }

    if (isDev) {
      console.log("[ExportEngine DEV] RESPONSE:", {
        status: response.status,
        statusText: response.statusText,
        data
      });
    }

    if (response.ok && data.success) {
      return {
        success: true,
        hasWatermark: data.hasWatermark !== false,
        token: data.token,
        plan: data.plan || 'free',
        code: data.code || 'SUCCESS',
        quota: data.quota
      };
    } else {
      let code = data.code;
      if (!code) {
        if (response.status === 401) code = 'AUTHENTICATION_REQUIRED';
        else if (response.status === 402) code = 'QUOTA_EXCEEDED';
        else if (response.status === 404) code = 'NOT_FOUND';
        else if (response.status === 429) code = 'RATE_LIMITED';
        else if (response.status >= 500) code = 'INTERNAL_SERVER_ERROR';
        else code = 'EXPORT_ERROR';
      }

      return {
        success: false,
        hasWatermark: true,
        plan: data.plan || 'free',
        code,
        error: data.error || (response.status === 402 ? "Limite d'exportations atteinte pour votre abonnement." : `Erreur d'exportation (${response.status})`),
        upgradeRequired: data.upgradeRequired || response.status === 402,
        rawRes: data
      };
    }
  } catch (err: any) {
    if (isDev) {
      console.warn("[ExportEngine DEV] Fetch network error:", err);
    }
    
    if (err?.name === 'AbortError') {
      return {
        success: false,
        hasWatermark: true,
        plan: 'free',
        code: 'TIMEOUT',
        error: "Le serveur d'exportation met trop de temps à répondre. Veuillez réessayer."
      };
    }

    return {
      success: false,
      hasWatermark: true,
      plan: 'free',
      code: 'NETWORK_ERROR',
      error: `Erreur de connexion au serveur d'exportation: ${err?.message || 'Réseau inaccessible'}`
    };
  }
}

/**
 * Determines the optimal canvas rendering scale to balance crisp print quality (300 DPI)
 * with mobile device memory limits and preventing canvas OOM crashes.
 */
export function getOptimalExportScale(pageCount: number = 1): number {
  if (typeof window === 'undefined') return 1.75;

  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth < 768;
  const nav = navigator as any;
  const memory = nav.deviceMemory || 4; // in GB
  const cores = nav.hardwareConcurrency || 4;

  // Large multi-page documents (10+ pages): balanced crisp 150-180 DPI without 16-20MB bloat
  if (pageCount >= 10) {
    return 1.5;
  }

  // Mobile or low-memory devices (< 4GB RAM)
  if (isMobile || memory < 4 || cores <= 2) {
    return pageCount >= 5 ? 1.5 : 1.75;
  }

  // Documents between 4 and 9 pages
  if (pageCount >= 4) {
    return 1.75;
  }

  // Single page or small visual cards (1-3 pages): crisp 2x print quality
  return 2;
}

/**
 * Force garbage collection of canvas memory to prevent memory leaks during long multi-page exports.
 */
export function cleanupCanvas(canvas: HTMLCanvasElement | null) {
  if (!canvas) return;
  try {
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 1, 1);
    }
    if (canvas.parentNode) {
      canvas.parentNode.removeChild(canvas);
    }
  } catch (e) {
    // Ignore cleanup error
  }
}

/**
 * Standardized HTML watermark string for Free plan exports.
 */
export function getStandardWatermarkHtml(isVisual: boolean = false, pageW: number = 800, pageH: number = 1122): string {
  return `
    <div class="simplify-watermark-overlay" style="position: absolute; inset: 0; pointer-events: none; z-index: 9999; overflow: hidden; display: flex; align-items: center; justify-content: center;">
      <!-- Diagonal subtle repeating watermark -->
      <div style="position: absolute; transform: rotate(-35deg); opacity: 0.12; font-family: 'Inter', -apple-system, sans-serif; font-size: ${isVisual ? Math.round(pageW / 12) : 48}px; font-weight: 800; color: #0f172a; letter-spacing: 0.25em; text-transform: uppercase; white-space: nowrap; user-select: none;">
        SIMPLIFY — PLAN GRATUIT
      </div>
      <!-- Bottom discreet badge -->
      <div style="position: absolute; bottom: 12px; right: 16px; font-family: 'Inter', -apple-system, sans-serif; font-size: 11px; font-weight: 600; color: #64748b; background: rgba(255,255,255,0.85); padding: 3px 8px; border-radius: 4px; border: 1px solid #e2e8f0; opacity: 0.85;">
        Créé avec Simplify
      </div>
    </div>
  `;
}

/**
 * High-performance Word DOCX builder with support for titles, paragraphs, tables, images, and formatting.
 */
export async function buildEnhancedDocx(
  docTitle: string,
  pagesHtml: string[],
  hasWatermark: boolean
): Promise<Blob> {
  const docxChildren: any[] = [];

  // Main Title
  docxChildren.push(
    new Paragraph({
      text: docTitle,
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.CENTER,
      spacing: { after: 300, before: 100 }
    })
  );

  // Optional Watermark Header for Free Plan
  if (hasWatermark) {
    docxChildren.push(
      new Paragraph({
        text: "— Document généré avec Simplify (Plan Gratuit) —",
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 },
        children: [
          new TextRun({
            text: "— Document généré avec Simplify (Plan Gratuit) —",
            italics: true,
            color: "888888",
            size: 20
          })
        ]
      })
    );
  }

  for (let pageIdx = 0; pageIdx < pagesHtml.length; pageIdx++) {
    const rawHtml = pagesHtml[pageIdx];
    
    // Skip the cover page HTML as we already generate a native DOCX title page
    const isCover = rawHtml.includes('data-cover-page="true"') || rawHtml.includes('cover-page-wrapper') || rawHtml.includes('light-cover');
    if (isCover) {
      continue;
    }
    
    if (pageIdx > 0 && docxChildren.length > 0) {
      docxChildren.push(
        new Paragraph({
          text: "",
          pageBreakBefore: true
        })
      );
    }

    const temp = document.createElement('div');
    temp.innerHTML = sanitizeRichHtml(rawHtml);

    // Process nodes recursively
    const processElement = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent?.trim();
        if (text) {
          docxChildren.push(
            new Paragraph({
              children: [new TextRun(text)],
              spacing: { after: 120 }
            })
          );
        }
        return;
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        const tagName = el.tagName.toUpperCase();

        // Headings
        if (tagName === 'H1') {
          docxChildren.push(
            new Paragraph({
              text: el.innerText.trim(),
              heading: HeadingLevel.HEADING_1,
              spacing: { before: 240, after: 120 }
            })
          );
        } else if (tagName === 'H2') {
          docxChildren.push(
            new Paragraph({
              text: el.innerText.trim(),
              heading: HeadingLevel.HEADING_2,
              spacing: { before: 200, after: 100 }
            })
          );
        } else if (tagName === 'H3') {
          docxChildren.push(
            new Paragraph({
              text: el.innerText.trim(),
              heading: HeadingLevel.HEADING_3,
              spacing: { before: 160, after: 80 }
            })
          );
        } else if (tagName === 'P') {
          const text = el.innerText.trim();
          if (text) {
            docxChildren.push(
              new Paragraph({
                text: text,
                spacing: { after: 140, line: 280 }
              })
            );
          }
        } else if (tagName === 'TABLE') {
          // Table parsing
          const rows = Array.from(el.querySelectorAll('tr'));
          if (rows.length > 0) {
            const tableRows: any[] = [];
            rows.forEach((tr, rIdx) => {
              const cells = Array.from(tr.querySelectorAll('td, th'));
              const tableCells: any[] = [];
              cells.forEach(cell => {
                const isHeader = cell.tagName.toUpperCase() === 'TH' || rIdx === 0;
                tableCells.push(
                  new TableCell({
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: cell.textContent?.trim() || '',
                            bold: isHeader
                          })
                        ],
                        alignment: AlignmentType.LEFT
                      })
                    ],
                    borders: {
                      top: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
                      bottom: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
                      left: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
                      right: { style: BorderStyle.SINGLE, size: 1, color: "CCCCCC" },
                    },
                    shading: isHeader ? { fill: "F1F5F9" } : undefined
                  })
                );
              });
              if (tableCells.length > 0) {
                tableRows.push(new TableRow({ children: tableCells }));
              }
            });

            if (tableRows.length > 0) {
              docxChildren.push(
                new Table({
                  rows: tableRows,
                  width: { size: 100, type: WidthType.PERCENTAGE }
                })
              );
              docxChildren.push(new Paragraph({ text: "", spacing: { after: 140 } }));
            }
          }
        } else if (tagName === 'UL' || tagName === 'OL') {
          const lis = Array.from(el.querySelectorAll('li'));
          lis.forEach((li, lIdx) => {
            docxChildren.push(
              new Paragraph({
                text: `${tagName === 'OL' ? `${lIdx + 1}. ` : '• '}${li.innerText.trim()}`,
                indent: { left: 400 },
                spacing: { after: 80 }
              })
            );
          });
        } else {
          // Recurse children
          Array.from(el.childNodes).forEach(processElement);
        }
      }
    };

    Array.from(temp.childNodes).forEach(processElement);
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1440, // 1 inch = 1440 dxa
              right: 1440,
              bottom: 1440,
              left: 1440,
            }
          }
        },
        children: docxChildren.length > 0 ? docxChildren : [new Paragraph({ text: "Document sans contenu texte." })]
      }
    ]
  });

  return await Packer.toBlob(doc);
}
