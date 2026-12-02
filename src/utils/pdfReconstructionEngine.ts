import * as pdfjsLib from 'pdfjs-dist';
import { DocumentElement, PageDimension, PdfTextItem, PdfImageItem, PdfTextRun } from '../types';
import { extractPageLinksFromPdfPage, attachLinksToReconstructedElements } from './pdfLinkManager';


export interface ReconstructedPageResult {
  pageIndex: number;
  backgroundDataUrl: string;
  dimension: PageDimension;
  elements: DocumentElement[];
  wordHtml: string;
  textLayer: PdfTextItem[];
  imageLayer: PdfImageItem[];
  isScannedPage: boolean;
}

interface RawTextToken {
  id: string;
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontName: string;
  fontFamily: string;
  isBold: boolean;
  isItalic: boolean;
  color: string;
  bgColor: string;
}

interface ReconstructedLine {
  tokens: RawTextToken[];
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
  fontSize: number;
  fontFamily: string;
  isBold: boolean;
  isItalic: boolean;
  color: string;
  bgColor: string;
  textRuns?: PdfTextRun[];
}

interface CapturedCanvasImage {
  id: string;
  dataUrl: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

/**
 * Maps internal PDF font names (e.g. "BCDFGH+TimesNewRomanPS-BoldMT", "ArialMT", "Calibri")
 * to clean web-safe / Google Fonts available in Simplify.
 */
export function mapPdfFontToEditorFont(rawFontName: string, styleFamily?: string): {
  fontFamily: string;
  isBold: boolean;
  isItalic: boolean;
} {
  const combined = `${rawFontName || ''} ${styleFamily || ''}`.toLowerCase();
  const isBold = /bold|black|heavy|demi|semibold|extrabold|ultrabold|700|800|900/i.test(combined);
  const isItalic = /italic|oblique|slanted|inclined/i.test(combined);

  let fontFamily = 'Inter';
  if (/times|minion|garamond|baskerville|caslon|cambria|georgia|palatino|serif|roman|bodoni|didot/i.test(combined) && !/sans/i.test(combined)) {
    if (/georgia/i.test(combined)) fontFamily = 'Georgia';
    else if (/playfair/i.test(combined)) fontFamily = 'Playfair Display';
    else if (/lora/i.test(combined)) fontFamily = 'Lora';
    else if (/merriweather/i.test(combined)) fontFamily = 'Merriweather';
    else fontFamily = 'Times New Roman';
  } else if (/courier|consolas|mono|menlo|monaco|code|typewriter/i.test(combined)) {
    fontFamily = 'Courier New';
  } else if (/montserrat/i.test(combined)) {
    fontFamily = 'Montserrat';
  } else if (/poppins/i.test(combined)) {
    fontFamily = 'Poppins';
  } else if (/roboto|arial|helvetica|calibri|verdana|tahoma|trebuchet|segoe|futura|avenir|gillsans|lato|opensans|nunito/i.test(combined)) {
    if (/arial|helvetica/i.test(combined)) fontFamily = 'Arial';
    else fontFamily = 'Inter';
  }

  return { fontFamily, isBold, isItalic };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function colorDistanceSq(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
}

/**
 * Samples the dominant background RGB around the perimeter of a rectangle on a canvas,
 * and the highest-contrast foreground (glyph ink) RGB inside the rectangle.
 */
function sampleColorsInRect(
  refCtx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  xPx: number,
  yPx: number,
  wPx: number,
  hPx: number,
  scaleX: number,
  scaleY: number
): { fgHex: string; bgHex: string; bgRgb: [number, number, number]; isBoldVisual: boolean } {
  const rx = Math.max(0, Math.floor(xPx * scaleX));
  const ry = Math.max(0, Math.floor(yPx * scaleY));
  const rw = Math.min(canvasW - rx, Math.max(2, Math.ceil(wPx * scaleX)));
  const rh = Math.min(canvasH - ry, Math.max(2, Math.ceil(hPx * scaleY)));

  if (rw <= 0 || rh <= 0) {
    return { fgHex: '#0f172a', bgHex: '#ffffff', bgRgb: [255, 255, 255], isBoldVisual: false };
  }

  const pad = 3;
  const sx = Math.max(0, rx - pad);
  const sy = Math.max(0, ry - pad);
  const sw = Math.min(canvasW - sx, rw + pad * 2);
  const sh = Math.min(canvasH - sy, rh + pad * 2);

  try {
    const imgData = refCtx.getImageData(sx, sy, sw, sh).data;

    // 1. Collect perimeter pixels to estimate local background color accurately
    const rVals: number[] = [];
    const gVals: number[] = [];
    const bVals: number[] = [];

    const addPixel = (px: number, py: number) => {
      const idx = (py * sw + px) * 4;
      if (imgData[idx + 3] > 180) {
        rVals.push(imgData[idx]);
        gVals.push(imgData[idx + 1]);
        bVals.push(imgData[idx + 2]);
      }
    };

    for (let x = 0; x < sw; x += 2) {
      addPixel(x, 0);
      if (sh > 1) addPixel(x, sh - 1);
    }
    for (let y = 1; y < sh - 1; y += 2) {
      addPixel(0, y);
      if (sw > 1) addPixel(sw - 1, y);
    }

    let bgR = 255;
    let bgG = 255;
    let bgB = 255;

    if (rVals.length > 0) {
      // Use 75th percentile for light paper backgrounds so border strokes on the perimeter never darken bgRgb
      const sortedR = [...rVals].sort((a, b) => a - b);
      const sortedG = [...gVals].sort((a, b) => a - b);
      const sortedB = [...bVals].sort((a, b) => a - b);
      const mid = Math.floor(rVals.length * 0.7);
      bgR = sortedR[mid];
      bgG = sortedG[mid];
      bgB = sortedB[mid];
    }

    // 2. Find interior pixels with strong contrast against bgRgb (glyph ink pixels)
    // Inset vertically by 12% when box is tall enough to avoid sampling top/bottom frame borders
    const insetY = rh >= 12 ? Math.max(1, Math.floor(rh * 0.12)) : 0;
    const insetX = rw >= 16 ? Math.max(1, Math.floor(rw * 0.04)) : 0;
    const innerStartX = Math.max(0, rx - sx + insetX);
    const innerStartY = Math.max(0, ry - sy + insetY);
    const innerEndX = Math.min(sw, rx - sx + rw - insetX);
    const innerEndY = Math.min(sh, ry - sy + rh - insetY);

    const inkPixels: { r: number; g: number; b: number; dist: number; sat: number }[] = [];
    let totalCorePixels = 0;
    let totalHorizRuns = 0;
    let totalHorizRunPixels = 0;

    for (let y = innerStartY; y < innerEndY; y++) {
      let currentRun = 0;
      for (let x = innerStartX; x < innerEndX; x++) {
        totalCorePixels++;
        const idx = (y * sw + x) * 4;
        if (imgData[idx + 3] < 128) {
          if (currentRun > 0) {
            totalHorizRuns++;
            totalHorizRunPixels += currentRun;
            currentRun = 0;
          }
          continue;
        }
        const r = imgData[idx];
        const g = imgData[idx + 1];
        const b = imgData[idx + 2];
        const dist = colorDistanceSq(r, g, b, bgR, bgG, bgB);
        if (dist > 750) {
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          inkPixels.push({ r, g, b, dist, sat });
          currentRun++;
        } else if (currentRun > 0) {
          totalHorizRuns++;
          totalHorizRunPixels += currentRun;
          currentRun = 0;
        }
      }
      if (currentRun > 0) {
        totalHorizRuns++;
        totalHorizRunPixels += currentRun;
      }
    }

    let fgR = bgR > 128 ? 15 : 255;
    let fgG = bgG > 128 ? 23 : 255;
    let fgB = bgB > 128 ? 42 : 255;

    if (inkPixels.length > 0) {
      // Check if the text is chromatic (blue, red, orange, green, brown, gold, etc.)
      const chromaticPixels = inkPixels.filter((p) => p.sat >= 24 && p.dist > 900);
      if (chromaticPixels.length >= Math.max(3, inkPixels.length * 0.18)) {
        // Sort by saturation + contrast to recover pure, vivid text color without anti-alias graying
        chromaticPixels.sort((a, b) => b.sat * 20 + b.dist - (a.sat * 20 + a.dist));
        const topCount = Math.max(1, Math.ceil(chromaticPixels.length * 0.45));
        let sumR = 0,
          sumG = 0,
          sumB = 0;
        for (let i = 0; i < topCount; i++) {
          sumR += chromaticPixels[i].r;
          sumG += chromaticPixels[i].g;
          sumB += chromaticPixels[i].b;
        }
        fgR = Math.round(sumR / topCount);
        fgG = Math.round(sumG / topCount);
        fgB = Math.round(sumB / topCount);
      } else {
        // Achromatic (black, dark slate, gray): take top 35% highest-contrast glyph core pixels
        inkPixels.sort((a, b) => b.dist - a.dist);
        const topCount = Math.max(1, Math.ceil(inkPixels.length * 0.35));
        let sumR = 0,
          sumG = 0,
          sumB = 0;
        for (let i = 0; i < topCount; i++) {
          sumR += inkPixels[i].r;
          sumG += inkPixels[i].g;
          sumB += inkPixels[i].b;
        }
        fgR = Math.round(sumR / topCount);
        fgG = Math.round(sumG / topCount);
        fgB = Math.round(sumB / topCount);
      }
    }

    const avgStemWidth = totalHorizRuns > 0 ? totalHorizRunPixels / totalHorizRuns : 1;
    const coreDensity = totalCorePixels > 0 ? inkPixels.length / totalCorePixels : 0;
    const isBoldVisual =
      (avgStemWidth >= Math.max(2.35, rh * 0.135) && coreDensity >= 0.22) || coreDensity >= 0.34;

    return {
      fgHex: rgbToHex(fgR, fgG, fgB),
      bgHex: rgbToHex(bgR, bgG, bgB),
      bgRgb: [bgR, bgG, bgB],
      isBoldVisual
    };
  } catch {
    return { fgHex: '#0f172a', bgHex: '#ffffff', bgRgb: [255, 255, 255], isBoldVisual: false };
  }
}

/**
 * Inpaints any residual glyph ink inside a text token's bounding box on the clean background canvas
 * using the local peripheral background color, while strictly preserving any rectangular frame borders,
 * underlines, or decorative bands.
 */
function smartInpaintResidualGlyphs(
  cleanCtx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  xPx: number,
  yPx: number,
  wPx: number,
  hPx: number,
  scaleX: number,
  scaleY: number,
  bgRgb: [number, number, number]
): void {
  const padX = Math.ceil(3 * scaleX);
  const padY = Math.ceil(3 * scaleY);
  const rx = Math.max(0, Math.floor(xPx * scaleX) - padX);
  const ry = Math.max(0, Math.floor(yPx * scaleY) - padY);
  const rw = Math.min(canvasW - rx, Math.ceil(wPx * scaleX) + padX * 2);
  const rh = Math.min(canvasH - ry, Math.ceil(hPx * scaleY) + padY * 2);

  if (rw <= 2 || rh <= 2) return;

  try {
    const imgData = cleanCtx.getImageData(rx, ry, rw, rh);
    const data = imgData.data;
    const [bgR, bgG, bgB] = bgRgb;

    // Only protect thin ruling lines that lie on the outer 3px perimeter and span >= 85% of the box
    const protectedRows = new Uint8Array(rh);
    const protectedCols = new Uint8Array(rw);

    for (let y = 0; y < rh; y++) {
      if (y > 3 && y < rh - 4) continue;
      let rowInk = 0;
      for (let x = 0; x < rw; x++) {
        const idx = (y * rw + x) * 4;
        if (colorDistanceSq(data[idx], data[idx + 1], data[idx + 2], bgR, bgG, bgB) > 450) {
          rowInk++;
        }
      }
      if (rowInk >= rw * 0.85) {
        protectedRows[y] = 1;
      }
    }

    for (let x = 0; x < rw; x++) {
      if (x > 3 && x < rw - 4) continue;
      let colInk = 0;
      for (let y = 0; y < rh; y++) {
        const idx = (y * rw + x) * 4;
        if (colorDistanceSq(data[idx], data[idx + 1], data[idx + 2], bgR, bgG, bgB) > 450) {
          colInk++;
        }
      }
      if (colInk >= rh * 0.85) {
        protectedCols[x] = 1;
      }
    }

    let modified = false;
    for (let y = 0; y < rh; y++) {
      if (protectedRows[y]) continue;
      for (let x = 0; x < rw; x++) {
        if (protectedCols[x]) continue;
        const i = (y * rw + x) * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const dist = colorDistanceSq(r, g, b, bgR, bgG, bgB);
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        if (dist > 350 || sat > 24) {
          data[i] = bgR;
          data[i + 1] = bgG;
          data[i + 2] = bgB;
          data[i + 3] = 255;
          modified = true;
        }
      }
    }

    if (modified) {
      cleanCtx.putImageData(imgData, rx, ry);
    }
  } catch {
    // Do not blindly fillRect so borders are never destroyed
  }
}

/**
 * Renders a PDF page while intercepting text drawing (`fillText`, `strokeText`) and standalone
 * raster images (`drawImage`) so the resulting canvas is a pure, text-free & movable-image-free
 * vector/graphic background, while capturing standalone images as independent PNG layers.
 */
async function renderCleanBackgroundAndCaptureImages(
  page: any,
  viewport: any,
  targetW: number,
  targetH: number,
  pageIndex: number,
  hasVectorText: boolean
): Promise<{
  cleanCanvas: HTMLCanvasElement;
  capturedImages: CapturedCanvasImage[];
}> {
  const cleanCanvas = document.createElement('canvas');
  cleanCanvas.width = viewport.width;
  cleanCanvas.height = viewport.height;
  const ctx = cleanCanvas.getContext('2d', { willReadFrequently: true })!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cleanCanvas.width, cleanCanvas.height);

  const scaleX = targetW / viewport.width;
  const scaleY = targetH / viewport.height;
  const pageArea = targetW * targetH;

  const capturedImages: CapturedCanvasImage[] = [];

  // Save original Canvas2D methods
  const origFillText = ctx.fillText.bind(ctx);
  const origStrokeText = ctx.strokeText.bind(ctx);
  const origDrawImage = ctx.drawImage.bind(ctx);

  // 1. Suppress all native canvas text drawing on the clean background!
  ctx.fillText = () => {};
  ctx.strokeText = () => {};

  // 2. Intercept drawImage to extract standalone photos, logos, stamps, decorative bands, and illustrations
  (ctx as any).drawImage = function (image: any, ...args: any[]) {
    try {
      if (image) {
        const transform = ctx.getTransform();
        let sx = 0,
          sy = 0,
          sw = image.width || image.naturalWidth || image.videoWidth || 0,
          sh = image.height || image.naturalHeight || image.videoHeight || 0;
        let dx = 0,
          dy = 0,
          dw = sw,
          dh = sh;

        if (args.length === 2) {
          dx = args[0];
          dy = args[1];
        } else if (args.length === 4) {
          dx = args[0];
          dy = args[1];
          dw = args[2];
          dh = args[3];
        } else if (args.length >= 8) {
          sx = args[0];
          sy = args[1];
          sw = args[2];
          sh = args[3];
          dx = args[4];
          dy = args[5];
          dw = args[6];
          dh = args[7];
        }

        // Map the 4 corners of the drawn image rectangle through the current Canvas 2D transform matrix
        const corners = [
          { x: dx, y: dy },
          { x: dx + dw, y: dy },
          { x: dx + dw, y: dy + dh },
          { x: dx, y: dy + dh }
        ].map((pt) => ({
          x: transform.a * pt.x + transform.c * pt.y + transform.e,
          y: transform.b * pt.x + transform.d * pt.y + transform.f
        }));

        const xs = corners.map((c) => c.x);
        const ys = corners.map((c) => c.y);
        const minX = Math.min(...xs) * scaleX;
        const maxX = Math.max(...xs) * scaleX;
        const minY = Math.min(...ys) * scaleY;
        const maxY = Math.max(...ys) * scaleY;

        const boxW = Math.round(maxX - minX);
        const boxH = Math.round(maxY - minY);
        const boxArea = boxW * boxH;

        // Check if this is a standalone visual image/logo/photo OR a decorative band (e.g. tricolor flag band >= 4px tall)
        const isDecorativeBandSize = boxW >= 26 && boxH >= 4 && sw >= 12 && sh >= 2;
        const isStandardImageSize = boxW >= 18 && boxH >= 18 && sw >= 12 && sh >= 12;
        const isReasonableSize =
          (isStandardImageSize || isDecorativeBandSize) &&
          boxArea < pageArea * 0.78 &&
          minX >= -20 &&
          minY >= -20 &&
          maxX <= targetW + 20 &&
          maxY <= targetH + 20;

        if (isReasonableSize && capturedImages.length < 40) {
          // Extract image into its own canvas
          const imgCanvas = document.createElement('canvas');
          const outW = Math.min(1200, Math.max(boxW * 2, Math.abs(Math.round(sw))));
          const outH = Math.min(1200, Math.max(boxH * 2, Math.abs(Math.round(sh))));
          imgCanvas.width = Math.max(1, outW);
          imgCanvas.height = Math.max(1, outH);
          const imgCtx = imgCanvas.getContext('2d');

          if (imgCtx) {
            const flipY = transform.d * dh < 0;
            const flipX = transform.a * dw < 0;
            imgCtx.save();
            if (flipX || flipY) {
              imgCtx.translate(flipX ? imgCanvas.width : 0, flipY ? imgCanvas.height : 0);
              imgCtx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
            }
            if (args.length >= 8) {
              imgCtx.drawImage(image, sx, sy, sw, sh, 0, 0, imgCanvas.width, imgCanvas.height);
            } else {
              imgCtx.drawImage(image, 0, 0, imgCanvas.width, imgCanvas.height);
            }
            imgCtx.restore();

            // Verify the extracted image is not a solid single-color or empty mask
            const sampleData = imgCtx.getImageData(
              0,
              0,
              Math.min(32, imgCanvas.width),
              Math.min(32, imgCanvas.height)
            ).data;
            let nonTransparent = 0;
            for (let i = 3; i < sampleData.length; i += 4) {
              if (sampleData[i] > 25) nonTransparent++;
            }

            if (nonTransparent > 4) {
              const dataUrl = imgCanvas.toDataURL('image/png');
              const clampX = Math.max(0, Math.round(minX));
              const clampY = Math.max(0, Math.round(minY));
              const clampW = Math.min(targetW - clampX, boxW);
              const clampH = Math.min(targetH - clampY, boxH);

              const isDup = capturedImages.some(
                (existing) =>
                  Math.abs(existing.x - clampX) < 6 &&
                  Math.abs(existing.y - clampY) < 6 &&
                  Math.abs(existing.width - clampW) < 8 &&
                  Math.abs(existing.height - clampH) < 8
              );

              if (!isDup && clampW >= 18 && clampH >= 4) {
                capturedImages.push({
                  id: `el_pdf_img_p${pageIndex}_${capturedImages.length}_${Date.now()}`,
                  dataUrl,
                  x: clampX,
                  y: clampY,
                  width: clampW,
                  height: clampH,
                  rotation: 0
                });
                return;
              }
            }
          }
        }
      }
    } catch {
      // Fall through to standard drawImage if inspection fails
    }
    return origDrawImage(image, ...(args as [any, any]));
  };

  try {
    await page.render({ canvasContext: ctx, viewport }).promise;
  } finally {
    ctx.fillText = origFillText;
    ctx.strokeText = origStrokeText;
    ctx.drawImage = origDrawImage;
  }

  return { cleanCanvas, capturedImages };
}

/**
 * Groups raw text tokens into visual lines, respecting horizontal column gutters.
 */
function buildVisualLines(tokens: RawTextToken[]): ReconstructedLine[] {
  if (tokens.length === 0) return [];

  // Sort top-to-bottom, then left-to-right
  const sorted = [...tokens].sort((a, b) => {
    if (Math.abs(a.y - b.y) <= Math.min(a.fontSize, b.fontSize) * 0.45) {
      return a.x - b.x;
    }
    return a.y - b.y;
  });

  const rawRows: RawTextToken[][] = [];

  for (const token of sorted) {
    let placed = false;
    for (let i = rawRows.length - 1; i >= Math.max(0, rawRows.length - 4); i--) {
      const row = rawRows[i];
      const ref = row[0];
      const avgFs = (ref.fontSize + token.fontSize) / 2;
      const yDiff = Math.abs(token.y - ref.y);
      const fsDiff = Math.abs(token.fontSize - ref.fontSize);

      if (yDiff <= Math.max(4, avgFs * 0.48) && fsDiff <= Math.max(4, avgFs * 0.35)) {
        row.push(token);
        placed = true;
        break;
      }
    }
    if (!placed) {
      rawRows.push([token]);
    }
  }

  const ARABIC_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

  const lines: ReconstructedLine[] = [];

  for (const row of rawRows) {
    const isPureArabicRow = row.length > 0 && row.every((t) => ARABIC_REGEX.test(t.str) || /^[\s0-9.,;:!?()«»"'\-]+$/.test(t.str));
    if (isPureArabicRow) {
      // In Arabic PDFs, tokens flow right-to-left: first token is rightmost (highest X)
      row.sort((a, b) => b.x - a.x);
    } else {
      row.sort((a, b) => a.x - b.x);
    }

    // Split row into separate column segments only if there is a true wide horizontal gap
    let currentSegment: RawTextToken[] = [row[0]];

    for (let i = 1; i < row.length; i++) {
      const prev = currentSegment[currentSegment.length - 1];
      const curr = row[i];
      const gap = Math.abs(curr.x - (prev.x + prev.width));
      const avgFs = (prev.fontSize + curr.fontSize) / 2;
      // Never split on color alone so multi-color words stay in the same segment!
      if (gap > Math.max(28, avgFs * 2.2)) {
        lines.push(finalizeLineSegment(currentSegment));
        currentSegment = [curr];
      } else {
        currentSegment.push(curr);
      }
    }

    if (currentSegment.length > 0) {
      lines.push(finalizeLineSegment(currentSegment));
    }
  }

  return lines.sort((a, b) => (Math.abs(a.y - b.y) <= 3 ? a.x - b.x : a.y - b.y));
}

function finalizeLineSegment(segment: RawTextToken[]): ReconstructedLine {
  let text = segment[0].str;
  const runs: PdfTextRun[] = [];

  runs.push({
    text: segment[0].str,
    color: segment[0].color,
    fontSize: segment[0].fontSize,
    fontWeight: segment[0].isBold ? 'bold' : 'normal',
    fontStyle: segment[0].isItalic ? 'italic' : 'normal',
    fontFamily: segment[0].fontFamily
  });

  for (let i = 1; i < segment.length; i++) {
    const prev = segment[i - 1];
    const curr = segment[i];
    const gap = curr.x - (prev.x + prev.width);
    const spaceThreshold = Math.max(1.5, prev.fontSize * 0.16);
    const needSpace = gap > spaceThreshold && !text.endsWith(' ') && !curr.str.startsWith(' ');
    if (needSpace) {
      text += ' ';
    }
    text += curr.str;

    const lastRun = runs[runs.length - 1];
    if (
      lastRun &&
      lastRun.color === curr.color &&
      lastRun.fontSize === curr.fontSize &&
      lastRun.fontWeight === (curr.isBold ? 'bold' : 'normal') &&
      lastRun.fontStyle === (curr.isItalic ? 'italic' : 'normal')
    ) {
      lastRun.text += (needSpace ? ' ' : '') + curr.str;
    } else {
      runs.push({
        text: (needSpace ? ' ' : '') + curr.str,
        color: curr.color,
        fontSize: curr.fontSize,
        fontWeight: curr.isBold ? 'bold' : 'normal',
        fontStyle: curr.isItalic ? 'italic' : 'normal',
        fontFamily: curr.fontFamily
      });
    }
  }

  const minX = Math.min(...segment.map((t) => t.x));
  const minY = Math.min(...segment.map((t) => t.y));
  const maxRight = Math.max(...segment.map((t) => t.x + t.width));
  const maxBottom = Math.max(...segment.map((t) => t.y + t.height));

  // Dominant color weighted by characters
  const colorCounts: Record<string, number> = {};
  for (const t of segment) {
    if (t.color) {
      colorCounts[t.color] = (colorCounts[t.color] || 0) + t.str.length;
    }
  }
  let dominantColor = segment[0].color || '#0f172a';
  let maxCharCount = 0;
  for (const [col, count] of Object.entries(colorCounts)) {
    if (count > maxCharCount) {
      maxCharCount = count;
      dominantColor = col;
    }
  }

  // Strict majority check for Bold and Italic: prevents normal text from falsely activating B or I buttons
  const totalChars = segment.reduce((acc, t) => acc + t.str.trim().length, 0);
  const boldChars = segment.filter((t) => t.isBold).reduce((acc, t) => acc + t.str.trim().length, 0);
  const italicChars = segment.filter((t) => t.isItalic).reduce((acc, t) => acc + t.str.trim().length, 0);
  const isLineBold = totalChars > 0 && boldChars / totalChars >= 0.6;
  const isLineItalic = totalChars > 0 && italicChars / totalChars >= 0.6;

  let longest = segment[0];
  for (const t of segment) {
    if (t.str.length > longest.str.length) longest = t;
  }

  return {
    tokens: segment,
    text: text.trim(),
    x: minX,
    y: minY,
    width: Math.max(12, maxRight - minX),
    height: Math.max(longest.fontSize, maxBottom - minY),
    right: maxRight,
    bottom: maxBottom,
    fontSize: longest.fontSize,
    fontFamily: longest.fontFamily,
    isBold: isLineBold,
    isItalic: isLineItalic,
    color: dominantColor,
    bgColor: longest.bgColor,
    textRuns: runs
  };
}

/**
 * Groups reconstructed visual lines into complete paragraph and table cell blocks.
 * Ensures that clicking text selects the entire paragraph/cell in one operation,
 * completely eliminating line-by-line fragments and residual background traces.
 */
function groupVisualLinesIntoParagraphBlocks(lines: ReconstructedLine[], pageW: number): ReconstructedLine[][] {
  if (lines.length === 0) return [];
  const sorted = [...lines].sort((a, b) => a.y - b.y);
  const blocks: ReconstructedLine[][] = [];

  for (const line of sorted) {
    let merged = false;
    for (let bIdx = blocks.length - 1; bIdx >= 0; bIdx--) {
      const blk = blocks[bIdx];
      const lastLine = blk[blk.length - 1];
      const vertGap = line.y - lastLine.bottom;

      // Allow lines that are close vertically (same paragraph, list, or table cell)
      if (vertGap > Math.max(24, Math.max(lastLine.fontSize, line.fontSize) * 1.75)) {
        if (line.y - blk[0].y > 180) break;
        continue;
      }
      if (vertGap < -lastLine.height * 0.45) continue;

      // Horizontal check: check if in the same column, cell, or margin
      const blkLeft = Math.min(...blk.map((l) => l.x));
      const blkRight = Math.max(...blk.map((l) => l.right));
      const horizOverlap = Math.min(line.right, blkRight) - Math.max(line.x, blkLeft);
      const centerDiff = Math.abs((line.x + line.right) / 2 - (blkLeft + blkRight) / 2);
      const leftDiff = Math.abs(line.x - blkLeft);

      const inSameColumn =
        (horizOverlap > 4 || centerDiff <= 35 || leftDiff <= 25) &&
        Math.max(line.right, blkRight) - Math.min(line.x, blkLeft) <= pageW * 0.94;

      if (inSameColumn) {
        blk.push(line);
        merged = true;
        break;
      }
    }

    if (!merged) {
      blocks.push([line]);
    }
  }

  return blocks;
}

/**
 * Detects if a subset of visual lines forms a structured multi-row, multi-column Table
 * (e.g., invoice items, schedule, financial grid) and extracts them as table DocumentElements.
 */
function detectTablesFromLines(
  lines: ReconstructedLine[],
  pageIndex: number,
  pageW: number,
  pageH: number
): {
  tableElements: DocumentElement[];
  remainingLines: ReconstructedLine[];
} {
  if (lines.length < 6) {
    return { tableElements: [], remainingLines: lines };
  }

  // Group lines by vertical row (y proximity <= 6px)
  const rowBands: ReconstructedLine[][] = [];
  const sortedByY = [...lines].sort((a, b) => a.y - b.y);

  for (const line of sortedByY) {
    const lastBand = rowBands[rowBands.length - 1];
    if (
      lastBand &&
      Math.abs(line.y - lastBand[0].y) <= Math.max(6, Math.min(line.fontSize, lastBand[0].fontSize) * 0.55)
    ) {
      lastBand.push(line);
    } else {
      rowBands.push([line]);
    }
  }

  // Find contiguous runs of rows that have >= 3 columns (or >= 2 columns with consistent X alignment across >= 3 rows)
  const tableElements: DocumentElement[] = [];
  const usedLineSet = new Set<ReconstructedLine>();

  let runStart = -1;
  for (let i = 0; i <= rowBands.length; i++) {
    const band = rowBands[i];
    const isMultiCellRow =
      band &&
      band.length >= 3 &&
      band.every((cell) => cell.text.length <= 65) &&
      band[band.length - 1].right - band[0].x > pageW * 0.35;

    if (isMultiCellRow) {
      if (runStart === -1) runStart = i;
    } else {
      if (runStart !== -1 && i - runStart >= 3) {
        // Candidate table from runStart to i - 1
        const tableBands = rowBands.slice(runStart, i);
        const colCounts = tableBands.map((b) => b.length);
        const maxCols = Math.max(...colCounts);

        if (maxCols >= 3 && maxCols <= 10) {
          // Determine column X centers/anchors
          const colAnchors: number[] = [];
          for (const b of tableBands) {
            for (const cell of b) {
              const existingAnchor = colAnchors.find((ax) => Math.abs(ax - cell.x) < 38);
              if (existingAnchor === undefined) {
                colAnchors.push(cell.x);
              }
            }
          }
          colAnchors.sort((a, b) => a - b);

          if (colAnchors.length >= 3 && colAnchors.length <= 10) {
            const matrix: string[][] = tableBands.map((b) => {
              const rowArr = new Array(colAnchors.length).fill('');
              for (const cell of b) {
                let bestCol = 0;
                let bestDist = Infinity;
                colAnchors.forEach((ax, cIdx) => {
                  const d = Math.abs(cell.x - ax);
                  if (d < bestDist) {
                    bestDist = d;
                    bestCol = cIdx;
                  }
                });
                rowArr[bestCol] = rowArr[bestCol] ? `${rowArr[bestCol]} ${cell.text}` : cell.text;
              }
              return rowArr;
            });

            const allTableLines = tableBands.flat();
            const minX = Math.max(0, Math.min(...allTableLines.map((l) => l.x)) - 6);
            const minY = Math.max(0, Math.min(...allTableLines.map((l) => l.y)) - 6);
            const maxR = Math.min(pageW, Math.max(...allTableLines.map((l) => l.right)) + 8);
            const maxB = Math.min(pageH, Math.max(...allTableLines.map((l) => l.bottom)) + 8);
            const tblW = Math.max(180, Math.round(maxR - minX));
            const tblH = Math.max(70, Math.round(maxB - minY));

            const headers = matrix[0];
            const rows = matrix.slice(1);
            const colWidths = new Array(colAnchors.length).fill(Math.floor(tblW / colAnchors.length));

            const firstLine = tableBands[0][0];
            const tableContent = JSON.stringify({
              headers,
              rows,
              colWidths,
              styles: {
                themeColor: '#3b82f6',
                headerBg: firstLine.bgColor !== '#ffffff' ? firstLine.bgColor : '#f1f5f9',
                textColor: '#1e293b',
                borderColor: '#cbd5e1'
              }
            });

            tableElements.push({
              id: `el_pdf_tbl_p${pageIndex}_${tableElements.length}_${Date.now()}`,
              type: 'table',
              content: tableContent,
              pageIndex,
              x: Number(((minX / pageW) * 100).toFixed(2)),
              y: Number(((minY / pageH) * 100).toFixed(2)),
              width: tblW,
              height: tblH,
              zIndex: 45,
              rotation: 0
            });

            allTableLines.forEach((l) => usedLineSet.add(l));
          }
        }
      }
      runStart = -1;
    }
  }

  const remainingLines = lines.filter((l) => !usedLineSet.has(l));
  return { tableElements, remainingLines };
}

/**
 * Merges visual lines within the same column and typographic style into structured
 * paragraph and heading DocumentElements, computing alignment and line spacing.
 */
function reconstructParagraphElements(
  lines: ReconstructedLine[],
  pageIndex: number,
  pageW: number,
  pageH: number
): DocumentElement[] {
  if (lines.length === 0) return [];

  interface ParagraphGroup {
    lines: ReconstructedLine[];
    x: number;
    y: number;
    right: number;
    bottom: number;
    fontSize: number;
    fontFamily: string;
    isBold: boolean;
    isItalic: boolean;
    color: string;
    bgColor: string;
  }

  const groups: ParagraphGroup[] = [];

  for (const line of lines) {
    let merged = false;

    // Look for an existing group directly above this line in the same column
    for (let i = groups.length - 1; i >= 0; i--) {
      const grp = groups[i];
      const lastLine = grp.lines[grp.lines.length - 1];

      const verticalGap = line.y - lastLine.bottom;
      if (verticalGap > Math.max(16, grp.fontSize * 1.45)) {
        // Since lines are sorted by Y, groups much higher up won't match
        if (line.y - grp.bottom > 80) break;
        continue;
      }
      if (verticalGap < -lastLine.height * 0.45) continue;

      // Font size & color compatibility check (never merge a heading with body text or different colors)
      const fsDiff = Math.abs(line.fontSize - grp.fontSize);
      const sameStyle =
        fsDiff <= 1.6 &&
        line.isBold === grp.isBold &&
        line.color.toLowerCase() === grp.color.toLowerCase();

      if (!sameStyle) continue;

      // Column alignment check: either left-aligned, center-aligned, or right-aligned within the same column
      const leftDiff = Math.abs(line.x - grp.x);
      const centerDiff = Math.abs((line.x + line.right) / 2 - (grp.x + grp.right) / 2);
      const rightDiff = Math.abs(line.right - grp.right);
      const horizOverlap = Math.min(line.right, grp.right) - Math.max(line.x, grp.x);

      const isAlignedInColumn =
        (leftDiff <= 18 || (centerDiff <= 16 && horizOverlap > 0) || (rightDiff <= 16 && horizOverlap > 0)) &&
        Math.max(line.right, grp.right) - Math.min(line.x, grp.x) <= pageW * 0.92;

      // Do not merge short standalone form labels side-by-side
      if (isAlignedInColumn) {
        grp.lines.push(line);
        grp.x = Math.min(grp.x, line.x);
        grp.y = Math.min(grp.y, line.y);
        grp.right = Math.max(grp.right, line.right);
        grp.bottom = Math.max(grp.bottom, line.bottom);
        merged = true;
        break;
      }
    }

    if (!merged) {
      groups.push({
        lines: [line],
        x: line.x,
        y: line.y,
        right: line.right,
        bottom: line.bottom,
        fontSize: line.fontSize,
        fontFamily: line.fontFamily,
        isBold: line.isBold,
        isItalic: line.isItalic,
        color: line.color,
        bgColor: line.bgColor
      });
    }
  }

  return groups.map((grp, idx) => {
    const rawW = Math.max(24, grp.right - grp.x);
    const rawH = Math.max(grp.fontSize + 4, grp.bottom - grp.y);

    // Detect paragraph alignment (left, center, right, justify)
    let textAlign: 'left' | 'center' | 'right' | 'justify' = 'left';
    if (grp.lines.length >= 2) {
      const leftMargins = grp.lines.map((l) => l.x - grp.x);
      const rightMargins = grp.lines.map((l) => grp.right - l.right);
      const centers = grp.lines.map((l) => (l.x + l.right) / 2 - (grp.x + grp.right) / 2);

      const maxCenterOffset = Math.max(...centers.map(Math.abs));
      const maxLeftOffset = Math.max(...leftMargins);
      const nonLastRightOffsets = rightMargins.slice(0, -1);
      const maxNonLastRight = nonLastRightOffsets.length > 0 ? Math.max(...nonLastRightOffsets) : 0;

      if (maxLeftOffset <= 6 && maxNonLastRight <= 8 && grp.lines.length >= 3 && rawW > 180) {
        textAlign = 'justify';
      } else if (maxCenterOffset <= 8 && maxLeftOffset > 10) {
        textAlign = 'center';
      } else if (Math.max(...rightMargins) <= 4 && maxLeftOffset > 20 && grp.x > pageW * 0.45) {
        textAlign = 'right';
      }
    } else if (grp.lines.length === 1) {
      // Single line centered on page
      const pageCenter = pageW / 2;
      const lineCenter = (grp.x + grp.right) / 2;
      if (Math.abs(lineCenter - pageCenter) <= 14 && grp.x > pageW * 0.15) {
        textAlign = 'center';
      }
    }

    // Calculate line-height ratio from multi-line vertical rhythm
    let lineHeight = 1.24;
    if (grp.lines.length >= 2) {
      let totalBaselineStep = 0;
      for (let i = 1; i < grp.lines.length; i++) {
        totalBaselineStep += grp.lines[i].y - grp.lines[i - 1].y;
      }
      const avgStep = totalBaselineStep / (grp.lines.length - 1);
      lineHeight = Number(Math.max(1.05, Math.min(2.0, avgStep / Math.max(8, grp.fontSize))).toFixed(2));
    }

    // Build paragraph text: preserve explicit line breaks for lists/short lines, or join flowing lines
    const contentText = grp.lines.map((l) => l.text).join('\n');

    // Add slight breathing room to width so identical font metrics never wrap prematurely
    const safetyWidth = Math.min(pageW - grp.x, Math.ceil(rawW + Math.max(10, grp.fontSize * 0.65)));
    const safetyHeight = Math.ceil(rawH + 4);

    return {
      id: `el_pdf_txt_p${pageIndex}_${idx}_${Date.now()}`,
      type: 'text',
      content: contentText,
      pageIndex,
      x: Number(Math.max(0, Math.min(98, (grp.x / pageW) * 100)).toFixed(2)),
      y: Number(Math.max(0, Math.min(98, (grp.y / pageH) * 100)).toFixed(2)),
      width: safetyWidth,
      height: safetyHeight,
      fontFamily: grp.fontFamily,
      fontSize: Math.max(8, Math.round(grp.fontSize)),
      fontWeight: grp.isBold ? 'bold' : 'normal',
      fontStyle: grp.isItalic ? 'italic' : 'normal',
      textDecoration: 'none',
      color: grp.color || '#0f172a',
      backgroundColor: 'transparent',
      borderColor: 'transparent',
      borderWidth: 0,
      borderRadius: 0,
      textAlign,
      lineHeight,
      zIndex: 35 + idx,
      rotation: 0
    };
  });
}

/**
 * Generates clean, structured semantic HTML for Microsoft Word Mode (`doc.content`)
 * from the reconstructed page elements (headings, paragraphs, lists, tables, images).
 */
export function buildStructuredWordHtmlFromElements(
  elements: DocumentElement[],
  pageW: number,
  pageH: number
): string {
  if (!elements || elements.length === 0) return '<p><br/></p>';

  const sorted = [...elements].sort((a, b) => {
    const ay = (a.y / 100) * pageH;
    const by = (b.y / 100) * pageH;
    if (Math.abs(ay - by) <= 14) {
      return a.x - b.x;
    }
    return ay - by;
  });

  const htmlBlocks: string[] = [];

  for (const el of sorted) {
    if (el.type === 'image' && el.content) {
      const alignStyle =
        el.x > 30 && el.x < 70
          ? 'display: block; margin: 12px auto;'
          : 'display: inline-block; margin: 8px 12px 8px 0;';
      htmlBlocks.push(
        `<div style="text-align: ${el.x > 30 && el.x < 70 ? 'center' : 'left'}; margin: 8px 0;"><img src="${el.content}" alt="Image" style="max-width: ${Math.min(100, Math.round((el.width / pageW) * 100))}%; width: ${Math.round(el.width)}px; height: auto; ${alignStyle} border-radius: 4px;" /></div>`
      );
    } else if (el.type === 'table' && el.content) {
      try {
        const tData = JSON.parse(el.content);
        const headers: string[] = tData.headers || [];
        const rows: string[][] = tData.rows || [];
        const styles = tData.styles || { headerBg: '#f1f5f9', borderColor: '#cbd5e1', textColor: '#1e293b' };

        const thHtml = headers
          .map(
            (h) =>
              `<th style="border: 1px solid ${styles.borderColor}; background-color: ${styles.headerBg}; padding: 6px 10px; font-weight: bold; text-align: left;">${escapeHtml(h)}</th>`
          )
          .join('');
        const trHtml = rows
          .map(
            (r) =>
              `<tr>${r
                .map(
                  (c) =>
                    `<td style="border: 1px solid ${styles.borderColor}; padding: 6px 10px; color: ${styles.textColor};">${escapeHtml(c)}</td>`
                )
                .join('')}</tr>`
          )
          .join('');

        htmlBlocks.push(
          `<table style="width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13px;"><thead><tr>${thHtml}</tr></thead><tbody>${trHtml}</tbody></table>`
        );
      } catch {
        // Ignore malformed table JSON
      }
    } else if (el.type === 'text' && el.content) {
      const fs = el.fontSize || 14;
      const isBold = el.fontWeight === 'bold' || Number(el.fontWeight) >= 600;
      const isItalic = el.fontStyle === 'italic';
      const align = el.textAlign || 'left';
      // Ensure white text (from dark CV banners) remains readable on white Word page
      const textColor =
        el.color && el.color.toLowerCase() !== '#ffffff' && el.color.toLowerCase() !== '#fff'
          ? el.color
          : '#0f172a';

      const lines = el.content.split('\n').map((l) => l.trim()).filter(Boolean);
      const isBulletList = lines.length >= 2 && lines.every((l) => /^[•·▪▫◦●\-*]\s*/.test(l));

      if (isBulletList) {
        const itemsHtml = lines
          .map((l) => `<li>${escapeHtml(l.replace(/^[•·▪▫◦●\-*]\s*/, ''))}</li>`)
          .join('');
        htmlBlocks.push(
          `<ul style="margin: 6px 0 10px 20px; font-family: '${el.fontFamily || 'Inter'}', sans-serif; font-size: ${fs}px; color: ${textColor}; line-height: ${el.lineHeight || 1.35};">${itemsHtml}</ul>`
        );
      } else {
        const escapedText = lines.map(escapeHtml).join('<br/>');
        const wrappedContent =
          el.linkData?.type === 'internal' && typeof el.linkData.targetPageIndex === 'number'
            ? `<a href="#page-${el.linkData.targetPageIndex + 1}" data-internal-page="${el.linkData.targetPageIndex}" data-link-y="${el.linkData.targetY || 0}" style="color: #2563eb; text-decoration: underline;">${escapedText}</a>`
            : el.linkData?.type === 'external' && el.linkData.url
              ? `<a href="${escapeHtml(el.linkData.url)}" target="_blank" rel="noopener noreferrer" style="color: #2563eb; text-decoration: underline;">${escapedText}</a>`
              : escapedText;
        const styleAttr = `font-family: '${el.fontFamily || 'Inter'}', sans-serif; font-size: ${fs}px; font-weight: ${isBold ? 'bold' : 'normal'}; font-style: ${isItalic ? 'italic' : 'normal'}; color: ${textColor}; text-align: ${align}; line-height: ${el.lineHeight || 1.35}; margin: 0 0 8px 0;`;

        if (fs >= 22) {
          htmlBlocks.push(`<h1 style="${styleAttr}">${wrappedContent}</h1>`);
        } else if (fs >= 17 && isBold) {
          htmlBlocks.push(`<h2 style="${styleAttr}">${wrappedContent}</h2>`);
        } else if (fs >= 14 && isBold && lines.length === 1) {
          htmlBlocks.push(`<h3 style="${styleAttr}">${wrappedContent}</h3>`);
        } else {
          htmlBlocks.push(`<p style="${styleAttr}">${wrappedContent}</p>`);
        }
      }
    }
  }

  return htmlBlocks.length > 0 ? htmlBlocks.join('\n') : '<p><br/></p>';
}

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Reconstructs a single PDF page into:
 * 1. A text-free & movable-image-free vector background (`backgroundDataUrl`)
 * 2. Independent editable `DocumentElement[]` (`text`, `image`, `table`)
 * 3. Structured Word HTML (`wordHtml`) for Word editing mode
 */
export async function reconstructSinglePdfPage(
  page: any,
  pageIndex: number,
  pdf?: any,
  pageIds?: string[]
): Promise<ReconstructedPageResult> {
  const unscaledViewport = page.getViewport({ scale: 1 });
  const rawW = unscaledViewport.width || 595;
  const rawH = unscaledViewport.height || 842;
  const isLandscape = rawW > rawH * 1.05;

  const targetW = isLandscape ? 1132 : 800;
  const rawRatio = rawH / rawW;
  const isNearA4Portrait = !isLandscape && Math.abs(rawRatio - 1.4142) < 0.06;
  const targetH = isNearA4Portrait ? 1132 : Math.max(500, Math.round(rawRatio * targetW));

  // Render at high-DPI (scale ~ 2.0) for crisp vector graphics and accurate color sampling
  const renderScale = (targetW / rawW) * 2.0;
  const viewport = page.getViewport({ scale: renderScale });

  // 1. Reference Pass: Full page render for accurate glyph & background color sampling
  const refCanvas = document.createElement('canvas');
  refCanvas.width = viewport.width;
  refCanvas.height = viewport.height;
  const refCtx = refCanvas.getContext('2d', { willReadFrequently: true })!;
  refCtx.fillStyle = '#ffffff';
  refCtx.fillRect(0, 0, refCanvas.width, refCanvas.height);

  const [_, textContent] = await Promise.all([
    page.render({ canvasContext: refCtx, viewport }).promise,
    page.getTextContent().catch(() => ({ items: [], styles: {} }))
  ]);

  const rawItems: any[] = textContent?.items || [];
  const textStyles: Record<string, any> = textContent?.styles || {};
  const hasVectorText = rawItems.some((item) => item.str && item.str.trim().length > 0);

  // 2. Clean Background Pass + Standalone Image Capture
  const { cleanCanvas, capturedImages } = await renderCleanBackgroundAndCaptureImages(
    page,
    viewport,
    targetW,
    targetH,
    pageIndex,
    hasVectorText
  );
  const cleanCtx = cleanCanvas.getContext('2d', { willReadFrequently: true })!;

  const scaleToTargetX = targetW / viewport.width;
  const scaleToTargetY = targetH / viewport.height;
  const scaleToCanvasX = viewport.width / targetW;
  const scaleToCanvasY = viewport.height / targetH;

  // 3. Extract and sample every text token
  const rawTokens: RawTextToken[] = [];

  rawItems.forEach((item: any, idx: number) => {
    if (!item.str || !item.str.trim()) return;

    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
    const fontHeightCanvas = Math.hypot(tx[2], tx[3]);
    const fontSize = Math.max(8, Math.round(fontHeightCanvas * scaleToTargetY));

    const x = Math.max(0, Math.round(tx[4] * scaleToTargetX) - 1);
    const y = Math.max(0, Math.round((tx[5] - fontHeightCanvas * 0.95) * scaleToTargetY));
    const width = Math.max(
      8,
      Math.round((item.width ? item.width * viewport.scale : item.str.length * fontHeightCanvas * 0.55) * scaleToTargetX) + 3
    );
    const height = Math.max(12, Math.round(fontHeightCanvas * 1.28 * scaleToTargetY));

    const styleObj = textStyles[item.fontName] || {};
    let realFontName = item.fontName || '';
    let commonObjBold = false;
    let commonObjItalic = false;
    try {
      if (page?.commonObjs && item.fontName && page.commonObjs.has(item.fontName)) {
        const fontObj = page.commonObjs.get(item.fontName);
        if (fontObj) {
          if (typeof fontObj.name === 'string' && fontObj.name.trim()) {
            realFontName = fontObj.name;
          }
          if (fontObj.bold || fontObj.black) commonObjBold = true;
          if (fontObj.italic) commonObjItalic = true;
        }
      }
    } catch {
      // Ignore commonObjs lookup failure
    }

    const mappedFont = mapPdfFontToEditorFont(realFontName, styleObj.fontFamily || '');

    // Sample true foreground text color & underlying background color from the reference render
    const { fgHex, bgHex, bgRgb, isBoldVisual } = sampleColorsInRect(
      refCtx,
      refCanvas.width,
      refCanvas.height,
      x,
      y,
      width,
      height,
      scaleToCanvasX,
      scaleToCanvasY
    );

    const fontFamily = mappedFont.fontFamily;
    const isBold = mappedFont.isBold || commonObjBold || (isBoldVisual && fontSize >= 11);
    const isItalic = mappedFont.isItalic || commonObjItalic;

    // Ensure any residual path-drawn glyphs are cleanly inpainted on cleanCanvas using the local background color
    smartInpaintResidualGlyphs(
      cleanCtx,
      cleanCanvas.width,
      cleanCanvas.height,
      x,
      y,
      width,
      height,
      scaleToCanvasX,
      scaleToCanvasY,
      bgRgb
    );

    rawTokens.push({
      id: `tok_p${pageIndex}_${idx}`,
      str: item.str,
      x,
      y,
      width,
      height,
      fontSize,
      fontName: realFontName,
      fontFamily,
      isBold,
      isItalic,
      color: fgHex,
      bgColor: bgHex
    });
  });

  // 4. Build visual lines -> Detect tables -> Reconstruct paragraphs
  const visualLines = buildVisualLines(rawTokens);
  const { tableElements, remainingLines } = detectTablesFromLines(visualLines, pageIndex, targetW, targetH);
  const paragraphElements = reconstructParagraphElements(remainingLines, pageIndex, targetW, targetH);

  // 5. Convert captured standalone images into independent DocumentElements
  const imageElements: DocumentElement[] = capturedImages.map((img, idx) => ({
    id: img.id,
    type: 'image',
    content: img.dataUrl,
    pageIndex,
    x: Number(Math.max(0, Math.min(98, (img.x / targetW) * 100)).toFixed(2)),
    y: Number(Math.max(0, Math.min(98, (img.y / targetH) * 100)).toFixed(2)),
    width: img.width,
    height: img.height,
    zIndex: 22 + idx,
    rotation: img.rotation || 0
  }));

  // Combine all independent elements for this page
  const rawPageElements: DocumentElement[] = [...imageElements, ...tableElements, ...paragraphElements];

  // Extract internal & external PDF link annotations and attach them to elements (or create interactive hotspots)
  const rawLinks = pdf
    ? await extractPageLinksFromPdfPage(pdf, page, viewport, targetW, targetH, pageIndex, pageIds)
    : [];
  const pageElements = attachLinksToReconstructedElements(rawPageElements, rawLinks, targetW, targetH);

  // Build structured Word HTML for this page
  const wordHtml = buildStructuredWordHtmlFromElements(pageElements, targetW, targetH);

  // Build high-fidelity interactive text layer with complete color, frame, and decorative band analysis
  let scannedTextLayer: PdfTextItem[] = [];
  let scannedImageLayer: PdfImageItem[] = [];
  if (!hasVectorText) {
    const detected = detectScannedPageRegions(refCtx, refCanvas.width, refCanvas.height, targetW, targetH, pageIndex);
    scannedTextLayer = detected.textRegions;
    scannedImageLayer = detected.imageRegions;
  } else {
    // Also inspect cleanCanvas for vector rectangular frames ("ACTE DE NAISSANCE" box), decorative bands (tricolor flag bar), and outlined vector text
    const residualDetected = detectScannedPageRegions(
      cleanCtx,
      cleanCanvas.width,
      cleanCanvas.height,
      targetW,
      targetH,
      pageIndex
    );
    scannedImageLayer = residualDetected.imageRegions;

    const detectedFrames = scannedImageLayer.filter((img) => img.kind === 'frame');

    // For native vector text, group lines into paragraph and table cell blocks
    // so clicking text selects the entire paragraph/cell in one operation!
    const paragraphBlocks = groupVisualLinesIntoParagraphBlocks(visualLines, targetW);

    scannedTextLayer = paragraphBlocks.map((blk, pIdx) => {
      const minX = Math.min(...blk.map((l) => l.x));
      const minY = Math.min(...blk.map((l) => l.y));
      const maxR = Math.max(...blk.map((l) => l.right));
      const maxB = Math.max(...blk.map((l) => l.bottom));
      const fullText = blk.map((l) => l.text).join('\n');
      const allTokens = blk.flatMap((l) => l.tokens);
      const allRuns = blk.flatMap((l) => l.textRuns || []);

      const totalChars = allTokens.reduce((acc, t) => acc + t.str.trim().length, 0);
      const boldChars = allTokens.filter((t) => t.isBold).reduce((acc, t) => acc + t.str.trim().length, 0);
      const italicChars = allTokens.filter((t) => t.isItalic).reduce((acc, t) => acc + t.str.trim().length, 0);
      const isBold = totalChars > 0 && boldChars / totalChars >= 0.6;
      const isItalic = totalChars > 0 && italicChars / totalChars >= 0.6;

      const colorCounts: Record<string, number> = {};
      for (const t of allTokens) {
        if (t.color) colorCounts[t.color] = (colorCounts[t.color] || 0) + t.str.length;
      }
      let dominantColor = blk[0].color || '#0f172a';
      let maxCnt = 0;
      for (const [c, cnt] of Object.entries(colorCounts)) {
        if (cnt > maxCnt) {
          maxCnt = cnt;
          dominantColor = c;
        }
      }

      const cx = (minX + maxR) / 2;
      const cy = (minY + maxB) / 2;
      const enclosingFrame = detectedFrames.find(
        (f) => cx >= f.x + 2 && cx <= f.x + f.width - 2 && cy >= f.y + 2 && cy <= f.y + f.height - 2
      );

      return {
        id: `nat_txt_p${pageIndex}_${pIdx}`,
        text: fullText,
        x: minX,
        y: minY,
        width: Math.max(16, maxR - minX),
        height: Math.max(16, maxB - minY),
        fontSize: Math.round(blk[0].fontSize),
        fontFamily: blk[0].fontFamily,
        fontWeight: isBold ? 'bold' : 'normal',
        fontStyle: isItalic ? 'italic' : 'normal',
        textDecoration: 'none',
        color: dominantColor,
        bgColor: blk[0].bgColor,
        textRuns: allRuns.length > 0 ? allRuns : undefined,
        pageIndex,
        confidence: 'exact_native' as const,
        groupId: enclosingFrame?.groupId,
        parentFrameBox: enclosingFrame
          ? { x: enclosingFrame.x, y: enclosingFrame.y, width: enclosingFrame.width, height: enclosingFrame.height }
          : undefined
      };
    });

    // Include captured standalone raster images in scannedImageLayer so logos/stamps are 1-click selectable
    for (const capImg of capturedImages) {
      const overlapsExisting = scannedImageLayer.some((rImg) => {
        const ox = Math.max(0, Math.min(rImg.x + rImg.width, capImg.x + capImg.width) - Math.max(rImg.x, capImg.x));
        const oy = Math.max(0, Math.min(rImg.y + rImg.height, capImg.y + capImg.height) - Math.max(rImg.y, capImg.y));
        return ox * oy > capImg.width * capImg.height * 0.35;
      });
      if (!overlapsExisting) {
        scannedImageLayer.push({
          id: capImg.id,
          x: capImg.x,
          y: capImg.y,
          width: capImg.width,
          height: capImg.height,
          pageIndex,
          kind: 'image'
        });
      }
    }

    // Include any vector-outlined text regions found on cleanCanvas that don't overlap native text lines
    for (const rTxt of residualDetected.textRegions) {
      const overlapsNative = scannedTextLayer.some((nTxt) => {
        const ox = Math.max(0, Math.min(nTxt.x + nTxt.width, rTxt.x + rTxt.width) - Math.max(nTxt.x, rTxt.x));
        const oy = Math.max(0, Math.min(nTxt.y + nTxt.height, rTxt.y + rTxt.height) - Math.max(nTxt.y, rTxt.y));
        return ox * oy > rTxt.width * rTxt.height * 0.25;
      });
      if (!overlapsNative) {
        scannedTextLayer.push(rTxt);
      }
    }
  }

  // Export 100% faithful original PDF render as background so the document looks 100% identical to the original PDF at import,
  // with zero altered words, zero missing table lines, and zero duplicate text overlays!
  // Any text or image clicked by the user is cleanly extracted and erased in-place on demand.
  const backgroundDataUrl = refCanvas.toDataURL('image/jpeg', 0.92);

  // Only pre-materialize invisible PDF link hotspots in `elements` so native PDF links work immediately without duplicating visible text
  const initialHotspotElements = pageElements.filter((el) => Boolean(el.isLinkHotspot));

  // Release temporary canvas memory
  refCanvas.width = 0;
  refCanvas.height = 0;
  cleanCanvas.width = 0;
  cleanCanvas.height = 0;

  return {
    pageIndex,
    backgroundDataUrl,
    dimension: { width: targetW, height: targetH },
    elements: initialHotspotElements,
    wordHtml,
    textLayer: scannedTextLayer,
    imageLayer: scannedImageLayer,
    isScannedPage: !hasVectorText
  };
}

/**
 * Fast morphological segmentation for scanned/bitmap/hybrid PDF pages (including tables, logos,
 * tricolor decorative bands, and bordered rectangular frames around titles like "ACTE DE NAISSANCE").
 *
 * 1. Detects hollow rectangular frames (`kind: 'frame'`) and strips their 4 borders from `cleanInk`
 *    so inner text is segmented independently without touching or deleting the frame.
 * 2. Detects thin horizontal colorful/decorative bands (`kind: 'decorative_band'`, e.g. Benin tricolor bar)
 *    and strips them from `cleanInk` so nearby text never swallows the decorative band.
 * 3. Strips table ruling lines and segments all remaining ink into accurate `textRegions` and `imageRegions`,
 *    associating inner text with its enclosing frame via a shared `groupId` and `parentFrameBox`.
 */
export function detectScannedPageRegions(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  targetW: number,
  targetH: number,
  pageIndex: number
): { textRegions: PdfTextItem[]; imageRegions: PdfImageItem[] } {
  const textRegions: PdfTextItem[] = [];
  const imageRegions: PdfImageItem[] = [];

  try {
    // High-precision analysis grid (360 x ~510)
    const gridW = 360;
    const gridH = Math.max(240, Math.round((canvasH / Math.max(1, canvasW)) * gridW));
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = gridW;
    smallCanvas.height = gridH;
    const sCtx = smallCanvas.getContext('2d', { willReadFrequently: true });
    if (!sCtx) return { textRegions, imageRegions };

    sCtx.drawImage(ctx.canvas, 0, 0, gridW, gridH);
    const data = sCtx.getImageData(0, 0, gridW, gridH).data;

    // Estimate median paper brightness
    const lumSamples: number[] = [];
    for (let i = 0; i < data.length; i += 64) {
      lumSamples.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    }
    lumSamples.sort((a, b) => a - b);
    const paperLum = lumSamples[Math.floor(lumSamples.length * 0.75)] || 240;
    const inkThreshold = Math.max(65, paperLum - 32);

    // 1. Raw binary ink grid + saturation map
    const rawInk = new Uint8Array(gridW * gridH);
    const satMap = new Uint8Array(gridW * gridH);
    for (let y = 1; y < gridH - 1; y++) {
      for (let x = 1; x < gridW - 1; x++) {
        const idx = (y * gridW + x) * 4;
        const r = data[idx], g = data[idx + 1], b = data[idx + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const maxCh = Math.max(r, g, b);
        const minCh = Math.min(r, g, b);
        const sat = maxCh - minCh;
        satMap[y * gridW + x] = sat;
        const isColoredInk = sat > 26 && lum < paperLum - 12;
        if (lum < inkThreshold || isColoredInk) {
          rawInk[y * gridW + x] = 1;
        }
      }
    }

    const cleanInk = new Uint8Array(rawInk);
    const scaleX = targetW / gridW;
    const scaleY = targetH / gridH;
    let regionIdx = 0;

    // 2A. Detect hollow rectangular frames (e.g., box around "ACTE DE NAISSANCE")
    // Find horizontal line segments and check if they form a closed rectangle with vertical left/right borders
    interface HorizSeg {
      y: number;
      x1: number;
      x2: number;
    }
    const horizSegs: HorizSeg[] = [];
    const minFrameW = Math.round(gridW * 0.12);
    const maxFrameW = Math.round(gridW * 0.88);
    for (let y = 2; y < gridH - 2; y++) {
      let runStart = -1;
      for (let x = 2; x < gridW - 1; x++) {
        const isInk = x < gridW - 2 && rawInk[y * gridW + x] === 1;
        if (isInk && runStart === -1) {
          runStart = x;
        } else if (!isInk && runStart !== -1) {
          const len = x - runStart;
          if (len >= minFrameW && len <= maxFrameW) {
            horizSegs.push({ y, x1: runStart, x2: x - 1 });
          }
          runStart = -1;
        }
      }
    }

    const detectedFrames: Array<{
      x: number;
      y: number;
      width: number;
      height: number;
      gx1: number;
      gy1: number;
      gx2: number;
      gy2: number;
      groupId: string;
    }> = [];

    for (let i = 0; i < horizSegs.length; i++) {
      const top = horizSegs[i];
      for (let j = i + 1; j < horizSegs.length; j++) {
        const bot = horizSegs[j];
        const dy = bot.y - top.y;
        if (dy < 6) continue;
        if (dy > Math.round(gridH * 0.22)) break;

        if (Math.abs(top.x1 - bot.x1) <= 5 && Math.abs(top.x2 - bot.x2) <= 5) {
          const gx1 = Math.min(top.x1, bot.x1);
          const gx2 = Math.max(top.x2, bot.x2);
          const gy1 = top.y;
          const gy2 = bot.y;

          // Verify left and right vertical borders exist along [gy1..gy2]
          let leftHits = 0;
          let rightHits = 0;
          for (let vy = gy1; vy <= gy2; vy++) {
            if (
              rawInk[vy * gridW + gx1] ||
              rawInk[vy * gridW + Math.max(0, gx1 - 1)] ||
              rawInk[vy * gridW + Math.min(gridW - 1, gx1 + 1)]
            ) {
              leftHits++;
            }
            if (
              rawInk[vy * gridW + gx2] ||
              rawInk[vy * gridW + Math.max(0, gx2 - 1)] ||
              rawInk[vy * gridW + Math.min(gridW - 1, gx2 + 1)]
            ) {
              rightHits++;
            }
          }

          const vSpan = Math.max(1, gy2 - gy1 + 1);
          if (leftHits >= vSpan * 0.7 && rightHits >= vSpan * 0.7) {
            // Ensure it's not already duplicate of a detected frame
            const isDup = detectedFrames.some(
              (f) => Math.abs(f.gx1 - gx1) <= 4 && Math.abs(f.gy1 - gy1) <= 4 && Math.abs(f.gy2 - gy2) <= 4
            );
            if (!isDup) {
              const fx = Math.round(gx1 * scaleX);
              const fy = Math.round(gy1 * scaleY);
              const fw = Math.round((gx2 - gx1 + 1) * scaleX);
              const fh = Math.round((gy2 - gy1 + 1) * scaleY);
              const groupId = `grp_frame_p${pageIndex}_${detectedFrames.length}`;
              detectedFrames.push({ x: fx, y: fy, width: fw, height: fh, gx1, gy1, gx2, gy2, groupId });

              imageRegions.push({
                id: `frame_p${pageIndex}_${regionIdx++}`,
                x: fx,
                y: fy,
                width: fw,
                height: fh,
                pageIndex,
                kind: 'frame',
                borderThickness: 2,
                borderColor: '#0f172a',
                groupId
              });

              // Strip ONLY the 4 border strokes of this frame from cleanInk so the inner text is segmented cleanly!
              for (let rx = Math.max(0, gx1 - 1); rx <= Math.min(gridW - 1, gx2 + 1); rx++) {
                for (let t = -1; t <= 1; t++) {
                  const ty1 = Math.max(0, Math.min(gridH - 1, gy1 + t));
                  const ty2 = Math.max(0, Math.min(gridH - 1, gy2 + t));
                  cleanInk[ty1 * gridW + rx] = 0;
                  cleanInk[ty2 * gridW + rx] = 0;
                }
              }
              for (let ry = Math.max(0, gy1 - 1); ry <= Math.min(gridH - 1, gy2 + 1); ry++) {
                for (let t = -1; t <= 1; t++) {
                  const tx1 = Math.max(0, Math.min(gridW - 1, gx1 + t));
                  const tx2 = Math.max(0, Math.min(gridW - 1, gx2 + t));
                  cleanInk[ry * gridW + tx1] = 0;
                  cleanInk[ry * gridW + tx2] = 0;
                }
              }
              break;
            }
          }
        }
      }
    }

    // 2B. Detect thin horizontal colorful/decorative bands (e.g., Benin tricolor green-yellow-red band)
    // A decorative band has high color saturation across a wide horizontal span and compact height (3..22px in target space)
    for (let y = 2; y < gridH - 2; y++) {
      let satRunStart = -1;
      for (let x = 2; x < gridW - 1; x++) {
        const hasColorBand =
          x < gridW - 2 &&
          (satMap[y * gridW + x] >= 36 ||
            satMap[(y - 1) * gridW + x] >= 36 ||
            satMap[(y + 1) * gridW + x] >= 36);
        if (hasColorBand && satRunStart === -1) {
          satRunStart = x;
        } else if (!hasColorBand && satRunStart !== -1) {
          const runLen = x - satRunStart;
          if (runLen >= Math.round(gridW * 0.14)) {
            // Measure vertical thickness of this colored band
            let topY = y;
            let botY = y;
            while (topY > 1) {
              let rowColor = 0;
              for (let cx = satRunStart; cx < x; cx++) {
                if (satMap[(topY - 1) * gridW + cx] >= 32) rowColor++;
              }
              if (rowColor >= runLen * 0.35) topY--;
              else break;
            }
            while (botY < gridH - 2) {
              let rowColor = 0;
              for (let cx = satRunStart; cx < x; cx++) {
                if (satMap[(botY + 1) * gridW + cx] >= 32) rowColor++;
              }
              if (rowColor >= runLen * 0.35) botY++;
              else break;
            }

            const bandH = botY - topY + 1;
            const targetBandH = Math.round(bandH * scaleY);
            const targetBandW = Math.round(runLen * scaleX);
            // If it's a compact horizontal band (aspect >= 3.5 and height <= 28px) and has solid fill
            let solidPixels = 0;
            for (let by = topY; by <= botY; by++) {
              for (let bx = satRunStart; bx < x; bx++) {
                if (satMap[by * gridW + bx] >= 28 || rawInk[by * gridW + bx] === 1) solidPixels++;
              }
            }
            const bandFill = solidPixels / Math.max(1, runLen * bandH);
            if (targetBandH >= 3 && targetBandH <= 26 && targetBandW >= 55 && bandFill >= 0.78) {
              const bx = Math.round(satRunStart * scaleX);
              const by = Math.round(topY * scaleY);
              const alreadyBand = imageRegions.some(
                (r) =>
                  r.kind === 'decorative_band' &&
                  Math.abs(r.y - by) <= 10 &&
                  Math.abs(r.x - bx) <= 20
              );
              if (!alreadyBand) {
                imageRegions.push({
                  id: `band_p${pageIndex}_${regionIdx++}`,
                  x: bx,
                  y: by,
                  width: targetBandW,
                  height: Math.max(6, targetBandH),
                  pageIndex,
                  kind: 'decorative_band'
                });
                // Clear decorative band from cleanInk so nearby text (above or below) never merges with it!
                for (let cy = Math.max(0, topY - 1); cy <= Math.min(gridH - 1, botY + 1); cy++) {
                  for (let cx = Math.max(0, satRunStart - 1); cx <= Math.min(gridW - 1, x + 1); cx++) {
                    cleanInk[cy * gridW + cx] = 0;
                  }
                }
              }
            }
          }
          satRunStart = -1;
        }
      }
    }

    // 2C. Remove thin horizontal & vertical table ruling lines so text inside bordered table cells is never merged with the table frame!
    const minHorizLineLen = Math.round(gridW * 0.14);
    for (let y = 2; y < gridH - 2; y++) {
      let runStart = -1;
      for (let x = 1; x < gridW; x++) {
        const isInk = x < gridW - 1 && rawInk[y * gridW + x] === 1;
        if (isInk && runStart === -1) {
          runStart = x;
        } else if (!isInk && runStart !== -1) {
          const runLen = x - runStart;
          if (runLen >= minHorizLineLen) {
            for (let rx = runStart; rx < x; rx++) {
              let vThick = 1;
              if (rawInk[(y - 1) * gridW + rx]) vThick++;
              if (rawInk[(y + 1) * gridW + rx]) vThick++;
              if (y >= 2 && rawInk[(y - 2) * gridW + rx]) vThick++;
              if (y < gridH - 2 && rawInk[(y + 2) * gridW + rx]) vThick++;
              if (vThick <= 3) {
                cleanInk[y * gridW + rx] = 0;
                cleanInk[(y - 1) * gridW + rx] = 0;
                cleanInk[(y + 1) * gridW + rx] = 0;
              }
            }
          }
          runStart = -1;
        }
      }
    }

    const minVertLineLen = Math.round(gridH * 0.025);
    for (let x = 2; x < gridW - 2; x++) {
      let runStart = -1;
      for (let y = 1; y < gridH; y++) {
        const isInk = y < gridH - 1 && rawInk[y * gridW + x] === 1;
        if (isInk && runStart === -1) {
          runStart = y;
        } else if (!isInk && runStart !== -1) {
          const runLen = y - runStart;
          if (runLen >= minVertLineLen) {
            for (let ry = runStart; ry < y; ry++) {
              let hThick = 1;
              if (rawInk[ry * gridW + (x - 1)]) hThick++;
              if (rawInk[ry * gridW + (x + 1)]) hThick++;
              if (x >= 2 && rawInk[ry * gridW + (x - 2)]) hThick++;
              if (x < gridW - 2 && rawInk[ry * gridW + (x + 2)]) hThick++;
              if (hThick <= 3) {
                cleanInk[ry * gridW + x] = 0;
                cleanInk[ry * gridW + (x - 1)] = 0;
                cleanInk[ry * gridW + (x + 1)] = 0;
              }
            }
          }
          runStart = -1;
        }
      }
    }

    // 3. Horizontal dilate on cleaned ink to group characters into words/lines without crossing columns or frames
    const mask = new Uint8Array(gridW * gridH);
    for (let y = 2; y < gridH - 2; y++) {
      for (let x = 2; x < gridW - 2; x++) {
        if (cleanInk[y * gridW + x] === 1) {
          for (let dx = -4; dx <= 4; dx++) {
            const nx = Math.max(0, Math.min(gridW - 1, x + dx));
            mask[y * gridW + nx] = 1;
          }
        }
      }
    }

    const visited = new Uint8Array(gridW * gridH);

    for (let y = 2; y < gridH - 2; y++) {
      for (let x = 2; x < gridW - 2; x++) {
        const startPos = y * gridW + x;
        if (mask[startPos] === 1 && visited[startPos] === 0) {
          let minX = x,
            maxX = x,
            minY = y,
            maxY = y,
            count = 0,
            rawCount = 0;
          const queue = [startPos];
          visited[startPos] = 1;

          while (queue.length > 0) {
            const curr = queue.pop()!;
            const cy = Math.floor(curr / gridW);
            const cx = curr % gridW;
            count++;
            if (cleanInk[curr] === 1) rawCount++;
            if (cx < minX) minX = cx;
            if (cx > maxX) maxX = cx;
            if (cy < minY) minY = cy;
            if (cy > maxY) maxY = cy;

            const neighbors = [
              cy * gridW + Math.min(gridW - 1, cx + 1),
              cy * gridW + Math.max(0, cx - 1),
              Math.min(gridH - 1, cy + 1) * gridW + cx,
              Math.max(0, cy - 1) * gridW + cx
            ];
            for (const nPos of neighbors) {
              if (mask[nPos] === 1 && visited[nPos] === 0) {
                visited[nPos] = 1;
                queue.push(nPos);
              }
            }
          }

          const rx = Math.max(0, Math.round(minX * scaleX) - 2);
          const ry = Math.max(0, Math.round(minY * scaleY) - 2);
          const rw = Math.min(targetW - rx, Math.round((maxX - minX + 1) * scaleX) + 4);
          const rh = Math.min(targetH - ry, Math.round((maxY - minY + 1) * scaleY) + 4);
          const boxArea = Math.max(1, (maxX - minX + 1) * (maxY - minY + 1));
          const fillRatio = rawCount / boxArea;

          if (rw >= 14 && rh >= 6 && rw < targetW * 0.96 && rh < targetH * 0.88 && count >= 3) {
            const aspect = rw / Math.max(1, rh);
            // Logos/stamps/emblems have compact aspect ratio (0.5..1.85) and higher 2D height without horizontal line structure
            const isLikelyLogoOrImage =
              rh >= 42 && aspect >= 0.5 && aspect <= 1.85 && rw <= 240 && fillRatio >= 0.24;

            if (isLikelyLogoOrImage) {
              imageRegions.push({
                id: `scan_img_p${pageIndex}_${regionIdx++}`,
                x: rx,
                y: ry,
                width: rw,
                height: rh,
                pageIndex,
                kind: 'image'
              });
            } else {
              let detectedFgColor = '#0f172a';
              let detectedBgColor = '#ffffff';
              let isBoldVisual = false;
              try {
                const sampleRes = sampleColorsInRect(
                  ctx,
                  canvasW,
                  canvasH,
                  rx,
                  ry,
                  rw,
                  rh,
                  canvasW / targetW,
                  canvasH / targetH
                );
                detectedFgColor = sampleRes.fgHex;
                detectedBgColor = sampleRes.bgHex;
                isBoldVisual = sampleRes.isBoldVisual;
              } catch {}

              const isBoldByThickness = isBoldVisual || fillRatio >= 0.32 || (rh >= 22 && rh <= 38 && fillRatio >= 0.26);
              const safeFs = Math.max(9, Math.min(34, Math.round(rh * 0.72)));

              const cx = rx + rw / 2;
              const cy = ry + rh / 2;
              const enclosingFrame = detectedFrames.find(
                (f) => cx >= f.x + 2 && cx <= f.x + f.width - 2 && cy >= f.y + 2 && cy <= f.y + f.height - 2
              );

              textRegions.push({
                id: `scan_txt_p${pageIndex}_${regionIdx++}`,
                text: '',
                x: rx,
                y: ry,
                width: rw,
                height: rh,
                fontSize: safeFs,
                fontFamily: 'Inter',
                fontWeight: isBoldByThickness ? 'bold' : 'normal',
                fontStyle: 'normal',
                textDecoration: 'none',
                color: detectedFgColor,
                bgColor: detectedBgColor,
                pageIndex,
                confidence: 'sampled_color',
                groupId: enclosingFrame?.groupId,
                parentFrameBox: enclosingFrame
                  ? {
                      x: enclosingFrame.x,
                      y: enclosingFrame.y,
                      width: enclosingFrame.width,
                      height: enclosingFrame.height
                    }
                  : undefined
              });
            }
          }
        }
      }
    }
    smallCanvas.width = 0;
    smallCanvas.height = 0;
  } catch {
    // Ignore segmentation errors on scanned page
  }

  return { textRegions, imageRegions };
}

/**
 * Hydrates interactive textRegions and imageRegions directly from a page background dataURL/URL.
 */
export async function detectRegionsFromPageDataUrl(
  backgroundDataUrl: string,
  targetW: number,
  targetH: number,
  pageIndex: number
): Promise<{ textRegions: PdfTextItem[]; imageRegions: PdfImageItem[] }> {
  if (!backgroundDataUrl || backgroundDataUrl === '#ffffff') {
    return { textRegions: [], imageRegions: [] };
  }
  try {
    const img = new Image();
    if (!backgroundDataUrl.startsWith('data:') && !backgroundDataUrl.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to load background'));
      img.src = backgroundDataUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || targetW;
    canvas.height = img.naturalHeight || targetH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { textRegions: [], imageRegions: [] };
    ctx.drawImage(img, 0, 0);
    const regions = detectScannedPageRegions(ctx, canvas.width, canvas.height, targetW, targetH, pageIndex);
    canvas.width = 0;
    canvas.height = 0;
    return regions;
  } catch {
    return { textRegions: [], imageRegions: [] };
  }
}

/**
 * On-demand local visual detector when a user clicks directly at `(clickX, clickY)` on a PDF page
 * where no pre-indexed element matched. Finds the exact text line or graphic under the click
 * without absorbing neighboring frames or decorative bands.
 */
export async function detectElementAtPointOnBackground(
  backgroundDataUrl: string,
  clickX: number,
  clickY: number,
  targetW: number,
  targetH: number,
  pageIndex: number
): Promise<{ textItem?: PdfTextItem; imageItem?: PdfImageItem } | null> {
  const { textRegions, imageRegions } = await detectRegionsFromPageDataUrl(
    backgroundDataUrl,
    targetW,
    targetH,
    pageIndex
  );

  // 1. Check if click is directly on a frame border (within 7px of any of the 4 sides)
  for (const img of imageRegions) {
    if (img.kind === 'frame') {
      const onHoriz =
        clickX >= img.x - 6 &&
        clickX <= img.x + img.width + 6 &&
        (Math.abs(clickY - img.y) <= 7 || Math.abs(clickY - (img.y + img.height)) <= 7);
      const onVert =
        clickY >= img.y - 6 &&
        clickY <= img.y + img.height + 6 &&
        (Math.abs(clickX - img.x) <= 7 || Math.abs(clickX - (img.x + img.width)) <= 7);
      if (onHoriz || onVert) {
        return { imageItem: img };
      }
    }
  }

  // 2. Check if click hits a text region (with 8px tolerance)
  let bestText: PdfTextItem | undefined;
  let bestDist = Infinity;
  for (const txt of textRegions) {
    if (
      clickX >= txt.x - 8 &&
      clickX <= txt.x + txt.width + 8 &&
      clickY >= txt.y - 6 &&
      clickY <= txt.y + txt.height + 6
    ) {
      const cx = txt.x + txt.width / 2;
      const cy = txt.y + txt.height / 2;
      const d = Math.hypot(clickX - cx, clickY - cy);
      if (d < bestDist) {
        bestDist = d;
        bestText = txt;
      }
    }
  }
  if (bestText) return { textItem: bestText };

  // 3. Check if click hits a decorative band or standalone image
  for (const img of imageRegions) {
    if (img.kind !== 'frame') {
      if (
        clickX >= img.x - 6 &&
        clickX <= img.x + img.width + 6 &&
        clickY >= img.y - 6 &&
        clickY <= img.y + img.height + 6
      ) {
        return { imageItem: img };
      }
    }
  }

  return null;
}

/**
 * Runs OCR on a scanned page background image, inpaints the scanned ink with the local paper color,
 * and returns reconstructed editable paragraph DocumentElements + cleaned background dataURL.
 */
export async function reconstructScannedPageWithOcr(
  backgroundDataUrl: string,
  pageIndex: number,
  pageW: number,
  pageH: number,
  onProgress?: (msg: string) => void
): Promise<{
  cleanBackgroundDataUrl: string;
  elements: DocumentElement[];
  wordHtml: string;
}> {
  const img = new Image();
  if (!backgroundDataUrl.startsWith('data:') && !backgroundDataUrl.startsWith('blob:')) {
    img.crossOrigin = 'anonymous';
  }
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Impossible de charger le fond de page pour OCR.'));
    img.src = backgroundDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || pageW;
  canvas.height = img.naturalHeight || pageH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);

  const refCanvas = document.createElement('canvas');
  refCanvas.width = canvas.width;
  refCanvas.height = canvas.height;
  const refCtx = refCanvas.getContext('2d', { willReadFrequently: true })!;
  refCtx.drawImage(img, 0, 0);

  if (onProgress) onProgress(`Reconnaissance optique (OCR) de la page ${pageIndex + 1}...`);

  const Tesseract = await import('tesseract.js');
  const result = await Tesseract.recognize(canvas, 'fra+eng');
  const linesData: any[] = (result?.data as any)?.lines || [];

  const scaleToTargetX = pageW / canvas.width;
  const scaleToTargetY = pageH / canvas.height;
  const scaleToCanvasX = canvas.width / pageW;
  const scaleToCanvasY = canvas.height / pageH;

  const reconstructedLines: ReconstructedLine[] = [];

  linesData.forEach((lineObj: any, idx: number) => {
    const text = (lineObj.text || '').trim();
    if (!text || (lineObj.confidence !== undefined && lineObj.confidence < 28)) return;

    const bbox = lineObj.bbox;
    if (!bbox) return;

    const x = Math.max(0, Math.round(bbox.x0 * scaleToTargetX));
    const y = Math.max(0, Math.round(bbox.y0 * scaleToTargetY));
    const width = Math.max(12, Math.round((bbox.x1 - bbox.x0) * scaleToTargetX));
    const height = Math.max(10, Math.round((bbox.y1 - bbox.y0) * scaleToTargetY));
    const fontSize = Math.max(9, Math.min(28, Math.round(height * 0.78)));

    const { fgHex, bgHex, bgRgb } = sampleColorsInRect(
      refCtx,
      refCanvas.width,
      refCanvas.height,
      x,
      y,
      width,
      height,
      scaleToCanvasX,
      scaleToCanvasY
    );

    // Erase the scanned text from the paper using the exact sampled paper tone
    smartInpaintResidualGlyphs(
      ctx,
      canvas.width,
      canvas.height,
      x,
      y,
      width,
      height,
      scaleToCanvasX,
      scaleToCanvasY,
      bgRgb
    );

    const token: RawTextToken = {
      id: `ocr_tok_p${pageIndex}_${idx}`,
      str: text,
      x,
      y,
      width,
      height,
      fontSize,
      fontName: 'Inter',
      fontFamily: 'Inter',
      isBold: fontSize >= 15,
      isItalic: false,
      color: fgHex,
      bgColor: bgHex
    };

    reconstructedLines.push({
      tokens: [token],
      text,
      x,
      y,
      width,
      height,
      right: x + width,
      bottom: y + height,
      fontSize,
      fontFamily: 'Inter',
      isBold: fontSize >= 15,
      isItalic: false,
      color: fgHex,
      bgColor: bgHex
    });
  });

  const elements = reconstructParagraphElements(reconstructedLines, pageIndex, pageW, pageH);
  const wordHtml = buildStructuredWordHtmlFromElements(elements, pageW, pageH);
  const cleanBackgroundDataUrl = canvas.toDataURL('image/jpeg', 0.9);

  canvas.width = 0;
  canvas.height = 0;
  refCanvas.width = 0;
  refCanvas.height = 0;

  return {
    cleanBackgroundDataUrl,
    elements,
    wordHtml
  };
}

