/**
 * Simplify Studio Documentaire — Pure Node Chart Renderer for DOCX (PNG) & PDF (pdf-lib Vector)
 *
 * Zero native C++ dependencies (no canvas/sharp). Generates:
 * 1. Crisp RGBA PNG buffers via Node `zlib.deflateSync` for embedding real charts in Word (.docx)
 * 2. Native vector charts directly onto pdf-lib pages for sharp print-grade PDF (.pdf)
 */

import zlib from 'zlib';
import type { StudioCalculationBundle } from '../studioTypes.ts';

// ---------------------------------------------------------------------------
// Minimal Pure-TS RGBA Rasterizer & PNG Encoder (for DOCX ImageRun)
// ---------------------------------------------------------------------------

class PixelCanvas {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;

  constructor(width: number, height: number, bg: [number, number, number] = [255, 255, 255]) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      this.data[i * 4] = bg[0];
      this.data[i * 4 + 1] = bg[1];
      this.data[i * 4 + 2] = bg[2];
      this.data[i * 4 + 3] = 255;
    }
  }

  setPixel(x: number, y: number, rgb: [number, number, number], alpha = 1): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return;
    const idx = (iy * this.width + ix) * 4;
    if (alpha >= 1) {
      this.data[idx] = rgb[0];
      this.data[idx + 1] = rgb[1];
      this.data[idx + 2] = rgb[2];
      this.data[idx + 3] = 255;
    } else {
      const inv = 1 - alpha;
      this.data[idx] = Math.round(rgb[0] * alpha + this.data[idx] * inv);
      this.data[idx + 1] = Math.round(rgb[1] * alpha + this.data[idx + 1] * inv);
      this.data[idx + 2] = Math.round(rgb[2] * alpha + this.data[idx + 2] * inv);
      this.data[idx + 3] = 255;
    }
  }

  fillRect(x: number, y: number, w: number, h: number, rgb: [number, number, number], alpha = 1): void {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.width, Math.round(x + w));
    const y1 = Math.min(this.height, Math.round(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        this.setPixel(px, py, rgb, alpha);
      }
    }
  }

  strokeRect(x: number, y: number, w: number, h: number, rgb: [number, number, number], thickness = 1): void {
    this.fillRect(x, y, w, thickness, rgb);
    this.fillRect(x, y + h - thickness, w, thickness, rgb);
    this.fillRect(x, y, thickness, h, rgb);
    this.fillRect(x + w - thickness, y, thickness, h, rgb);
  }

  drawLine(x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number], thickness = 2): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy)));
    const half = Math.floor(thickness / 2);
    for (let i = 0; i <= steps; i++) {
      const cx = x0 + (dx * i) / steps;
      const cy = y0 + (dy * i) / steps;
      for (let oy = -half; oy <= half; oy++) {
        for (let ox = -half; ox <= half; ox++) {
          this.setPixel(cx + ox, cy + oy, rgb);
        }
      }
    }
  }

  fillCircle(cx: number, cy: number, r: number, rgb: [number, number, number]): void {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r * r) {
          this.setPixel(cx + dx, cy + dy, rgb);
        }
      }
    }
  }

  toPngBuffer(): Buffer {
    const stride = this.width * 4;
    const raw = Buffer.alloc((stride + 1) * this.height);
    for (let y = 0; y < this.height; y++) {
      raw[y * (stride + 1)] = 0; // filter type None
      raw.set(this.data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
    }

    const compressed = zlib.deflateSync(raw, { level: 6 });

    const makeChunk = (type: string, payload: Buffer): Buffer => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(payload.length, 0);
      const typeBuf = Buffer.from(type, 'ascii');
      const crcBuf = Buffer.alloc(4);
      crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, payload])) >>> 0, 0);
      return Buffer.concat([len, typeBuf, payload, crcBuf]);
    };

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.width, 0);
    ihdr.writeUInt32BE(this.height, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    return Buffer.concat([
      sig,
      makeChunk('IHDR', ihdr),
      makeChunk('IDAT', compressed),
      makeChunk('IEND', Buffer.alloc(0)),
    ]);
  }
}

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export interface GeneratedDocxChartAsset {
  title: string;
  caption: string;
  pngBuffer: Buffer;
  widthPx: number;
  heightPx: number;
}

export function buildDocxChartAssets(
  calculations: StudioCalculationBundle | null,
  primaryRgb: [number, number, number],
  accentRgb: [number, number, number]
): GeneratedDocxChartAsset[] {
  if (!calculations) return [];
  const assets: GeneratedDocxChartAsset[] = [];

  // 1. Financial Trajectory Chart (Revenue Bars + Cumulative Cashflow Line)
  const fm = calculations.financialModel;
  if (fm && fm.scenarios.length >= 2) {
    const central = fm.scenarios[1];
    const rows = central.yearlyRows;
    if (rows.length > 0) {
      const W = 720;
      const H = 300;
      const canvas = new PixelCanvas(W, H, [252, 253, 255]);
      canvas.strokeRect(0, 0, W, H, [226, 232, 240], 2);

      const padL = 48;
      const padR = 32;
      const padT = 28;
      const padB = 42;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;

      // Gridlines
      for (let g = 0; g <= 4; g++) {
        const gy = padT + (plotH * g) / 4;
        canvas.fillRect(padL, gy, plotW, 1, [226, 232, 240]);
      }

      const maxVal = Math.max(
        1,
        ...rows.map((r) => Math.max(r.revenue, Math.abs(r.netResult), Math.abs(r.cumulativeCashFlow)))
      );

      const groupW = plotW / rows.length;
      const barW = Math.min(46, groupW * 0.28);
      const cashPoints: Array<{ x: number; y: number }> = [];

      rows.forEach((r, idx) => {
        const cx = padL + idx * groupW + groupW / 2;
        const revH = Math.max(3, (Math.max(0, r.revenue) / maxVal) * plotH);
        const netH = Math.max(3, (Math.max(0, r.netResult) / maxVal) * plotH);

        // Revenue bar (primary)
        canvas.fillRect(cx - barW - 4, padT + plotH - revH, barW, revH, primaryRgb);
        // Net result bar (accent)
        canvas.fillRect(cx + 4, padT + plotH - netH, barW, netH, accentRgb);

        // Cumulative cashflow point
        const cfNorm = Math.max(0, Math.min(1, r.cumulativeCashFlow / maxVal));
        cashPoints.push({ x: cx, y: padT + plotH - cfNorm * plotH });
      });

      // Cashflow trend line (amber/gold)
      const lineRgb: [number, number, number] = [217, 119, 6];
      for (let i = 0; i < cashPoints.length - 1; i++) {
        canvas.drawLine(cashPoints[i].x, cashPoints[i].y, cashPoints[i + 1].x, cashPoints[i + 1].y, lineRgb, 3);
      }
      for (const pt of cashPoints) {
        canvas.fillCircle(pt.x, pt.y, 5, lineRgb);
      }

      // Bottom legend swatches
      canvas.fillRect(padL, H - 22, 14, 10, primaryRgb);
      canvas.fillRect(padL + 160, H - 22, 14, 10, accentRgb);
      canvas.fillRect(padL + 320, H - 22, 14, 10, lineRgb);

      assets.push({
        title: `Graphique 1 — Trajectoire financière (${central.name}, ${calculations.currency})`,
        caption: `Barres principales : Chiffre d’affaires annuel (An 1 : ${Math.round(rows[0].revenue).toLocaleString('fr-FR')} -> An ${rows.length} : ${Math.round(rows[rows.length - 1].revenue).toLocaleString('fr-FR')} ${calculations.currency}) | Barres accent : Résultat net | Courbe ambre : Trésorerie cumulée.`,
        pngBuffer: canvas.toPngBuffer(),
        widthPx: 540,
        heightPx: 225,
      });
    }

    // 2. Scenario Comparison Horizontal Bar Chart
    const W2 = 720;
    const H2 = 220;
    const c2 = new PixelCanvas(W2, H2, [252, 253, 255]);
    c2.strokeRect(0, 0, W2, H2, [226, 232, 240], 2);
    const maxRev = Math.max(1, ...fm.scenarios.map((s) => s.totalRevenue));
    const paletteBars: [number, number, number][] = [
      [100, 116, 139],
      primaryRgb,
      accentRgb,
    ];
    fm.scenarios.forEach((s, idx) => {
      const y = 32 + idx * 58;
      const revW = Math.max(12, (Math.max(0, s.totalRevenue) / maxRev) * 560);
      const netW = Math.max(6, (Math.max(0, s.totalNetResult) / maxRev) * 560);
      c2.fillRect(48, y, revW, 20, paletteBars[idx % paletteBars.length]);
      c2.fillRect(48, y + 24, netW, 12, [15, 23, 42], 0.55);
    });

    assets.push({
      title: `Graphique 2 — Comparaison des 3 scénarios (${calculations.currency})`,
      caption: fm.scenarios
        .map(
          (s) =>
            `${s.name} : CA ${Math.round(s.totalRevenue).toLocaleString('fr-FR')} / Net ${Math.round(s.totalNetResult).toLocaleString('fr-FR')} / ROI ${s.roiPercent}%`
        )
        .join('  •  '),
      pngBuffer: c2.toPngBuffer(),
      widthPx: 540,
      heightPx: 165,
    });
  }

  // 3. Project Gantt Chart
  const pm = calculations.projectManagement;
  if (pm && pm.milestones.length > 0) {
    const W3 = 720;
    const H3 = Math.max(200, 56 + pm.milestones.length * 42);
    const c3 = new PixelCanvas(W3, H3, [252, 253, 255]);
    c3.strokeRect(0, 0, W3, H3, [226, 232, 240], 2);
    const maxMonth = Math.max(12, ...pm.milestones.map((m) => m.endMonth));
    const padL = 40;
    const trackW = W3 - padL - 32;

    // Month vertical gridlines
    for (let m = 0; m <= maxMonth; m += Math.max(1, Math.floor(maxMonth / 6))) {
      const gx = padL + (m / maxMonth) * trackW;
      c3.fillRect(gx, 24, 1, H3 - 48, [226, 232, 240]);
    }

    pm.milestones.forEach((ms, idx) => {
      const y = 32 + idx * 40;
      const startX = padL + ((Math.max(1, ms.startMonth) - 1) / maxMonth) * trackW;
      const span = Math.max(1, ms.endMonth - ms.startMonth + 1);
      const barW = Math.max(18, (span / maxMonth) * trackW);
      c3.fillRect(padL, y + 6, trackW, 18, [241, 245, 249]);
      c3.fillRect(startX, y + 6, barW, 18, idx % 2 === 0 ? primaryRgb : accentRgb);
    });

    assets.push({
      title: 'Graphique 3 — Diagramme de Gantt des jalons du projet',
      caption: pm.milestones
        .map((m) => `${m.phase} (M${m.startMonth}–M${m.endMonth} : ${m.deliverable})`)
        .join('  •  '),
      pngBuffer: c3.toPngBuffer(),
      widthPx: 540,
      heightPx: Math.round((540 * H3) / W3),
    });
  }

  return assets;
}

// ---------------------------------------------------------------------------
// Native Vector Chart Drawing for PDF (pdf-lib)
// ---------------------------------------------------------------------------

export function drawStudioPdfChartsPage(params: {
  pdfDoc: any;
  calculations: StudioCalculationBundle;
  fontRegular: any;
  fontBold: any;
  primaryColor: any;
  accentColor: any;
  mutedColor: any;
  bodyColor: any;
  rgbFn: (r: number, g: number, b: number) => any;
  sanitize: (t: string) => string;
  pageWidth: number;
  pageHeight: number;
  marginX: number;
}): number {
  const {
    pdfDoc,
    calculations,
    fontRegular,
    fontBold,
    primaryColor,
    accentColor,
    mutedColor,
    bodyColor,
    rgbFn,
    sanitize,
    pageWidth,
    pageHeight,
    marginX,
  } = params;

  const hasFinancial = Boolean(calculations.financialModel?.scenarios?.length);
  const hasGantt = Boolean(calculations.projectManagement?.milestones?.length);
  if (!hasFinancial && !hasGantt) return 0;

  const contentW = pageWidth - marginX * 2;
  const page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 72;

  page.drawText('Synthese graphique & visualisations', {
    x: marginX,
    y,
    size: 16,
    font: fontBold,
    color: primaryColor,
  });
  y -= 24;

  const borderGray = rgbFn(0.88, 0.91, 0.94);
  const bgSoft = rgbFn(0.98, 0.99, 1);
  const amberColor = rgbFn(0.85, 0.47, 0.02);

  // 1. Financial Trajectory Vector Chart
  if (hasFinancial && calculations.financialModel) {
    const central = calculations.financialModel.scenarios[1] || calculations.financialModel.scenarios[0];
    const rows = central.yearlyRows;
    const boxH = 190;
    page.drawRectangle({
      x: marginX,
      y: y - boxH,
      width: contentW,
      height: boxH,
      color: bgSoft,
      borderColor: borderGray,
      borderWidth: 1,
    });

    page.drawText(
      sanitize(`Trajectoire financiere (${central.name}) - ${calculations.currency}`),
      { x: marginX + 12, y: y - 18, size: 10.5, font: fontBold, color: primaryColor }
    );

    const chartLeft = marginX + 36;
    const chartBottom = y - boxH + 34;
    const chartW = contentW - 56;
    const chartH = boxH - 72;
    const maxVal = Math.max(
      1,
      ...rows.map((r) => Math.max(r.revenue, Math.abs(r.netResult), Math.abs(r.cumulativeCashFlow)))
    );

    // Gridlines
    for (let g = 0; g <= 3; g++) {
      const gy = chartBottom + (chartH * g) / 3;
      page.drawLine({
        start: { x: chartLeft, y: gy },
        end: { x: chartLeft + chartW, y: gy },
        thickness: 0.5,
        color: borderGray,
      });
    }

    const groupW = chartW / Math.max(1, rows.length);
    const barW = Math.min(28, groupW * 0.28);
    const pts: Array<{ x: number; y: number }> = [];

    rows.forEach((r, idx) => {
      const cx = chartLeft + idx * groupW + groupW / 2;
      const revH = Math.max(2, (Math.max(0, r.revenue) / maxVal) * chartH);
      const netH = Math.max(2, (Math.max(0, r.netResult) / maxVal) * chartH);

      page.drawRectangle({ x: cx - barW - 2, y: chartBottom, width: barW, height: revH, color: primaryColor });
      page.drawRectangle({ x: cx + 2, y: chartBottom, width: barW, height: netH, color: accentColor });

      const cfNorm = Math.max(0, Math.min(1, r.cumulativeCashFlow / maxVal));
      pts.push({ x: cx, y: chartBottom + cfNorm * chartH });

      const lbl = `An ${r.year}`;
      page.drawText(lbl, { x: cx - 10, y: chartBottom - 13, size: 8, font: fontRegular, color: mutedColor });
    });

    for (let i = 0; i < pts.length - 1; i++) {
      page.drawLine({
        start: pts[i],
        end: pts[i + 1],
        thickness: 1.8,
        color: amberColor,
      });
    }
    for (const pt of pts) {
      page.drawCircle({ x: pt.x, y: pt.y, size: 3.2, color: amberColor });
    }

    // Legend
    const legY = y - boxH + 10;
    page.drawRectangle({ x: marginX + 14, y: legY, width: 8, height: 8, color: primaryColor });
    page.drawText('Chiffre d affaires', { x: marginX + 26, y: legY + 1, size: 8, font: fontRegular, color: bodyColor });
    page.drawRectangle({ x: marginX + 126, y: legY, width: 8, height: 8, color: accentColor });
    page.drawText('Resultat net', { x: marginX + 138, y: legY + 1, size: 8, font: fontRegular, color: bodyColor });
    page.drawRectangle({ x: marginX + 216, y: legY, width: 8, height: 8, color: amberColor });
    page.drawText('Tresorerie cumulee', { x: marginX + 228, y: legY + 1, size: 8, font: fontRegular, color: bodyColor });

    y -= boxH + 18;

    // 2. Scenarios Comparison Bars
    const scenBoxH = 148;
    page.drawRectangle({
      x: marginX,
      y: y - scenBoxH,
      width: contentW,
      height: scenBoxH,
      color: bgSoft,
      borderColor: borderGray,
      borderWidth: 1,
    });
    page.drawText('Comparaison des 3 scenarios (CA cumule & ROI)', {
      x: marginX + 12,
      y: y - 18,
      size: 10.5,
      font: fontBold,
      color: primaryColor,
    });

    const maxScenRev = Math.max(1, ...calculations.financialModel.scenarios.map((s) => s.totalRevenue));
    const barColors = [mutedColor, primaryColor, accentColor];
    calculations.financialModel.scenarios.forEach((s, idx) => {
      const rowY = y - 48 - idx * 34;
      page.drawText(sanitize(s.name), { x: marginX + 14, y: rowY + 6, size: 9, font: fontBold, color: bodyColor });
      const barMaxW = contentW - 210;
      const bw = Math.max(8, (Math.max(0, s.totalRevenue) / maxScenRev) * barMaxW);
      page.drawRectangle({ x: marginX + 95, y: rowY + 2, width: bw, height: 14, color: barColors[idx % barColors.length] });
      const valText = sanitize(`${Math.round(s.totalRevenue).toLocaleString('fr-FR')} (ROI ${s.roiPercent}%)`);
      page.drawText(valText, { x: marginX + 95 + bw + 6, y: rowY + 5, size: 7.5, font: fontRegular, color: mutedColor });
    });

    y -= scenBoxH + 18;
  }

  // 3. Project Gantt Vector Chart
  if (hasGantt && calculations.projectManagement && y > 180) {
    const ms = calculations.projectManagement.milestones.slice(0, 6);
    const ganttH = Math.min(y - 70, 44 + ms.length * 26);
    page.drawRectangle({
      x: marginX,
      y: y - ganttH,
      width: contentW,
      height: ganttH,
      color: bgSoft,
      borderColor: borderGray,
      borderWidth: 1,
    });
    page.drawText('Diagramme de Gantt des jalons cles', {
      x: marginX + 12,
      y: y - 18,
      size: 10.5,
      font: fontBold,
      color: primaryColor,
    });

    const maxM = Math.max(12, ...ms.map((m) => m.endMonth));
    const labelW = 155;
    const trackX = marginX + labelW;
    const trackW = contentW - labelW - 20;

    ms.forEach((m, idx) => {
      const rowY = y - 42 - idx * 24;
      page.drawText(sanitize(m.phase.slice(0, 28)), {
        x: marginX + 12,
        y: rowY + 3,
        size: 8,
        font: fontRegular,
        color: bodyColor,
      });
      page.drawRectangle({ x: trackX, y: rowY, width: trackW, height: 11, color: rgbFn(0.94, 0.96, 0.98) });
      const sx = trackX + ((Math.max(1, m.startMonth) - 1) / maxM) * trackW;
      const sw = Math.max(10, ((Math.max(1, m.endMonth - m.startMonth + 1)) / maxM) * trackW);
      page.drawRectangle({ x: sx, y: rowY, width: sw, height: 11, color: idx % 2 === 0 ? primaryColor : accentColor });
      page.drawText(`M${m.startMonth}-M${m.endMonth}`, {
        x: Math.min(trackX + trackW - 28, sx + sw + 3),
        y: rowY + 2,
        size: 7,
        font: fontRegular,
        color: mutedColor,
      });
    });
  }

  return 1;
}
