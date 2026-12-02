import { DocumentElement } from "../types";
import { getSvgPathFromPoints } from "./shapeEditor";
import { renderTextRunsStaticInnerHtml } from "../components/RichTextRunsEditor";

export function formatFontFamily(font?: string): string {
  if (!font) return "Inter, system-ui, -apple-system, sans-serif";
  const trimmed = font.trim();
  if (
    trimmed.includes(",") ||
    trimmed.includes("'") ||
    trimmed.includes('"') ||
    trimmed.includes("cursive") ||
    trimmed.includes("serif") ||
    trimmed.includes("sans-serif") ||
    trimmed.includes("monospace")
  ) {
    return trimmed;
  }
  return `'${trimmed}', system-ui, -apple-system, sans-serif`;
}

export function evaluateTableCellDisplay(
  cell: string,
  rIdx: number,
  cIdx: number,
  allRows: string[][]
): string {
  if (!cell || !cell.startsWith('=')) return cell;
  try {
    const expr = cell.substring(1).toUpperCase().trim();
    if (expr.startsWith('SUM(') && expr.endsWith(')')) {
      const inner = expr.slice(4, -1).trim();
      const parts = inner.split(':');
      if (parts.length === 2) {
        let sum = 0;
        allRows.forEach(row => {
          const val = parseFloat(row[cIdx]);
          if (!isNaN(val)) sum += val;
        });
        return String(sum);
      }
    }
  } catch (e) {}
  return cell;
}

export function renderElementsForPDF(elements: DocumentElement[] | undefined, pageIndex: number): string {
  if (!elements || !Array.isArray(elements)) return "";
  const pageElements = elements
    .filter((el) => Number(el.pageIndex !== undefined ? el.pageIndex : 0) === Number(pageIndex))
    .sort((a, b) => (a.zIndex || 20) - (b.zIndex || 20));
  if (pageElements.length === 0) return "";

  return pageElements
    .map((el) => {
      const rotation = el.rotation || 0;
      const isShapeElement = el.type === "shape" || (typeof el.content === "string" && el.content.trim().startsWith("<svg"));
      const bgStyle = (!isShapeElement && el.backgroundColor && el.backgroundColor !== 'transparent')
        ? (el.backgroundColor.includes('gradient')
            ? `background-image: ${el.backgroundColor}; background-color: transparent;`
            : `background-color: ${el.backgroundColor};`)
        : "background: transparent; background-color: transparent;";

      const borderStyle = (!isShapeElement && el.borderWidth !== undefined && el.borderWidth > 0 && el.borderColor)
        ? `border: ${el.borderWidth}px solid ${el.borderColor};`
        : "border: none;";
      
      const tl = el.borderRadiusTopLeft !== undefined ? el.borderRadiusTopLeft : (el.borderRadius || 0);
      const tr = el.borderRadiusTopRight !== undefined ? el.borderRadiusTopRight : (el.borderRadius || 0);
      const br = el.borderRadiusBottomRight !== undefined ? el.borderRadiusBottomRight : (el.borderRadius || 0);
      const bl = el.borderRadiusBottomLeft !== undefined ? el.borderRadiusBottomLeft : (el.borderRadius || 0);
      const hasAnyRadius = tl > 0 || tr > 0 || br > 0 || bl > 0;
      const borderRadiusStyle = hasAnyRadius
        ? `border-radius: ${tl}px ${tr}px ${br}px ${bl}px;`
        : "border-radius: 0px;";
      const overflowStyle = hasAnyRadius ? "overflow: hidden;" : "overflow: visible;";
      const opacityVal = el.opacity !== undefined ? el.opacity / 100 : 1;
      const opacityStyle = `opacity: ${opacityVal};`;
      const zIndex = el.zIndex || 25;
      
      let contentHtml = "";
      if (el.type === "image" || (el.content && (el.content.startsWith('data:image') || el.content.startsWith('http') || el.content.startsWith('blob:')))) {
        contentHtml = `<img src="${el.content}" style="width: 100%; height: 100%; object-fit: contain; display: block; background: transparent; border: none;" />`;
      } else if (el.type === "shape" || (typeof el.content === 'string' && el.content.trim().startsWith('<svg'))) {
        let svgContent = el.content || "";
        const rawBorderW = el.borderWidth !== undefined ? Number(el.borderWidth) : 0;
        const isStrokeOnlyLine = !svgContent.includes('fill="#') && !svgContent.includes('fill="url(') && svgContent.includes('fill="none"') && el.elementKind !== 'frame';
        if (el.pathPoints && el.pathPoints.length > 0) {
          const d = getSvgPathFromPoints(el.pathPoints, el.pathSmooth);
          const fill = (el.backgroundColor && el.backgroundColor !== 'transparent') ? el.backgroundColor : 'transparent';
          const stroke = rawBorderW > 0 ? (el.borderColor && el.borderColor !== 'transparent' ? el.borderColor : '#0f172a') : 'none';
          const scaleX = (el.width || 100) / 100;
          const scaleY = (el.height || 100) / 100;
          const strokeScale = Math.max(scaleX, scaleY) || 1;
          const strokeWidth = rawBorderW > 0 ? rawBorderW / strokeScale : 0;
          svgContent = `<svg viewBox="0 0 ${el.width || 100} ${el.height || 100}" style="width: 100%; height: 100%; font-family: inherit; background: transparent; display: block;"><g transform="scale(${scaleX}, ${scaleY})"><path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" /></g></svg>`;
        } else {
          if (rawBorderW <= 0 && el.elementKind !== 'frame' && !isStrokeOnlyLine) {
            svgContent = svgContent
              .replace(/\sstroke="[^"]*"/gi, ' stroke="none"')
              .replace(/\sstroke-width="[^"]*"/gi, ' stroke-width="0"');
          }
          svgContent = svgContent.replace("<svg", '<svg preserveAspectRatio="none" style="width: 100%; height: 100%; font-family: inherit; background: transparent; display: block;"');
        }
        
        let textOverlay = "";
        if (el.textContent) {
          const isTextGradient = typeof el.color === 'string' && el.color.includes("gradient");
          let overlayFontColor = el.color || '#1e293b';
          if (isTextGradient) {
              const colorMatches = el.color.match(/(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\))/g);
              if (colorMatches && colorMatches.length > 0) {
                  overlayFontColor = colorMatches[0];
              } else {
                  overlayFontColor = '#bf953f';
              }
          }
          textOverlay = `
            <div style="position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 10; width: 100%; height: 100%; background: transparent; border: none; outline: none; text-align: ${el.textAlign || 'left'}; color: ${overlayFontColor}; font-family: '${el.fontFamily || 'Inter'}', system-ui, -apple-system, sans-serif; font-size: ${el.fontSize || 16}px; font-weight: ${el.fontWeight || 'normal'}; font-style: ${el.fontStyle || 'normal'}; text-decoration: ${el.textDecoration || 'none'}; padding: 8px; white-space: pre-wrap; word-break: break-word; overflow: hidden; box-sizing: border-box; line-height: ${el.lineHeight || 1.625}; letter-spacing: ${el.letterSpacing || 0}px;">
              ${el.textContent}
            </div>
          `;
        }

        contentHtml = `
          <div style="position: relative; width: 100%; height: 100%; overflow: visible; font-family: '${el.fontFamily || 'Inter'}', system-ui, -apple-system, sans-serif;">
            <div style="position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none;">${svgContent}</div>
            ${textOverlay}
          </div>
        `;
      } else if (el.type === "table") {
        let tData: any;
        try {
          tData = typeof el.content === 'object' ? el.content : JSON.parse(el.content);
        } catch (e) {
          tData = { headers: ["A", "B", "C"], rows: [["", "", ""]], colWidths: [100, 100, 100] };
        }
        const styles = tData?.styles || { themeColor: "#4f46e5", headerBg: "#f1f5f9", textColor: "#1e293b", borderColor: "#e2e8f0" };
        const headers = Array.isArray(tData?.headers) ? tData.headers : [];
        const rows = Array.isArray(tData?.rows) ? tData.rows : [];

        const headersHtml = headers.map((hdr: string, cIdx: number) => {
          const colWidth = tData?.colWidths?.[cIdx] ? `width: ${tData.colWidths[cIdx]}px;` : "";
          return `<th style="border: 1px solid ${styles.borderColor || '#e2e8f0'}; background-color: ${styles.headerBg || '#f1f5f9'}; color: ${styles.textColor || '#1e293b'}; font-weight: bold; font-size: 11px; padding: 6px 8px; text-align: center; ${colWidth}">${hdr || ''}</th>`;
        }).join("");
        
        const rowsHtml = rows.map((row: string[], rIdx: number) => {
          const cellsHtml = (Array.isArray(row) ? row : []).map((cell: string, cIdx: number) => {
            let cellVal = cell || "";
            try {
              cellVal = evaluateTableCellDisplay(cell, rIdx, cIdx, rows);
            } catch (e) {}
            return `<td style="border: 1px solid ${styles.borderColor || '#e2e8f0'}; color: ${styles.textColor || '#1e293b'}; font-size: 11px; padding: 6px 8px; text-align: left; vertical-align: middle; background-color: #ffffff;">${cellVal || ""}</td>`;
          }).join("");
          return `<tr>${cellsHtml}</tr>`;
        }).join("");

        const tblBg = el.backgroundColor || 'transparent';
        contentHtml = `
          <div style="width: 100%; height: 100%; overflow: hidden; background: ${tblBg}; background-color: ${tblBg}; border-radius: 8px; border: 1px solid ${styles.borderColor || '#e2e8f0'}; box-sizing: border-box;">
            <table style="width: 100%; height: 100%; border-collapse: collapse; border: none; font-family: system-ui, -apple-system, sans-serif; background: transparent;">
              ${headers.length > 0 ? `
              <thead>
                <tr style="background-color: ${styles.headerBg || '#f1f5f9'};">${headersHtml}</tr>
              </thead>` : ''}
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>
        `;
      } else {
        // Text or rich element
        const isGradient = typeof el.color === 'string' && el.color.includes("gradient");
        
        let fontColorStyle = `color: ${el.color || '#1e293b'};`;
        if (isGradient) {
            const colorMatches = el.color.match(/(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\))/g);
            let fallbackColor = '#bf953f';
            if (colorMatches && colorMatches.length > 0) {
                fallbackColor = colorMatches[0];
            }
            fontColorStyle = `color: ${fallbackColor};`;
        }
        
        let textEffectStyle = "";
        if (el.textEffect === "shadow") {
          textEffectStyle = "text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.4);";
        } else if (el.textEffect === "lift") {
          textEffectStyle = "text-shadow: 0 5px 12px rgba(0, 0, 0, 0.35);";
        } else if (el.textEffect === "hollow") {
          textEffectStyle = `-webkit-text-stroke: 1.5px ${el.color || '#1e293b'}; color: transparent; -webkit-text-fill-color: transparent;`;
        } else if (el.textEffect === "neon") {
          textEffectStyle = `text-shadow: 0 0 5px ${el.color || '#3b82f6'}, 0 0 10px ${el.color || '#3b82f6'}, 0 0 20px ${el.color || '#3b82f6'};`;
        }

        const shadowStyle = ((el as any).shadow && !el.textEffect) ? `filter: drop-shadow(0 4px 6px rgba(0,0,0,0.15));` : "";
        const isPdfText = Boolean(el.id?.startsWith('el_pdf_') || el.sourceType === 'pdf_native');
        const innerRunsHtml = (el.textRuns && el.textRuns.length > 0)
          ? renderTextRunsStaticInnerHtml(el, el.color || '#0f172a')
          : (el.content || '');
        contentHtml = `
          <div style="width: 100%; min-height: 100%; height: auto; display: block; font-size: ${el.fontSize || 14}px; font-family: ${formatFontFamily(el.fontFamily)}; font-weight: ${el.fontWeight || 'normal'}; font-style: ${el.fontStyle || 'normal'}; text-decoration: ${el.textDecoration || 'none'}; line-height: ${el.lineHeight || (isPdfText ? 1.16 : 1.35)}; letter-spacing: ${el.letterSpacing || 0}px; ${fontColorStyle} ${textEffectStyle} ${shadowStyle} padding: ${isPdfText ? '0px' : '4px 6px'}; box-sizing: border-box; word-break: break-word; white-space: pre-wrap; text-align: ${el.textAlign || 'left'}; overflow: visible;">
            ${innerRunsHtml}
          </div>
        `;
      }

      const internalPageAttr = (el.linkData?.type === 'internal' && el.linkData.targetPageIndex !== undefined)
        ? `data-internal-page="${el.linkData.targetPageIndex}" data-internal-y="${el.linkData.targetY ?? 0}"`
        : (el.link && el.link.startsWith('#page-') ? `data-internal-page="${Math.max(0, parseInt(el.link.replace('#page-', ''), 10) - 1)}"` : '');
      const externalUrlAttr = (el.linkData?.type === 'external' && el.linkData.url)
        ? `data-external-url="${el.linkData.url.replace(/"/g, '&quot;')}"`
        : (el.link && !el.link.startsWith('#page-') ? `data-external-url="${el.link.replace(/"/g, '&quot;')}"` : '');
      const hasAnyLink = !!(internalPageAttr || externalUrlAttr);
      const linkCursorStyle = hasAnyLink ? 'cursor: pointer; pointer-events: auto;' : '';

      return `
        <div ${internalPageAttr} ${externalUrlAttr} style="position: absolute; left: ${el.x}%; top: ${el.y}%; width: ${el.width}px; min-height: ${el.height}px; height: ${el.type === 'text' ? 'auto' : `${el.height}px`}; transform: rotate(${rotation}deg); transform-origin: center center; z-index: ${zIndex}; ${bgStyle} ${borderStyle} ${borderRadiusStyle} ${opacityStyle} ${overflowStyle} ${linkCursorStyle} box-sizing: border-box;">
          ${contentHtml}
        </div>
      `;
    })
    .join("");
}
