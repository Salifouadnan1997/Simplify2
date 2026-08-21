import { parse, formatRgb } from 'culori';
import html2canvas from "html2canvas";

let colorCtx: CanvasRenderingContext2D | null = null;

function getColorCtx() {
  if (!colorCtx && typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      colorCtx = canvas.getContext('2d', { willReadFrequently: true });
    } catch (e) {
      colorCtx = null;
    }
  }
  return colorCtx;
}

export function sanitizeColorString(val: string): string {
  if (!val || typeof val !== 'string') return val;
  if (!val.includes('oklab') && !val.includes('oklch') && !val.includes('color(')) {
    return val;
  }
  
  const regex = /(oklab|oklch|color)\((?:[^)(]+|\([^)(]*\))*\)/gi;
  return val.replace(regex, (match) => {
    try {
      // culori can parse oklch, oklab, color()
      const parsed = parse(match);
      if (parsed) {
        const rgb = formatRgb(parsed);
        if (rgb) return rgb;
      }
    } catch (e) {}
    
    // Fallback if parsing fails
    const ctx = getColorCtx();
    if (!ctx) return 'rgb(0, 0, 0)';
    try {
      ctx.fillStyle = '#000000';
      ctx.fillStyle = match;
      const computed = ctx.fillStyle;
      if (computed && computed !== '#000000' && !computed.includes('oklab') && !computed.includes('oklch') && !computed.includes('color(')) {
        return computed;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillStyle = match;
      if (ctx.fillStyle === '#ffffff') {
        return 'rgba(0,0,0,0)';
      }
      return 'rgb(0, 0, 0)';
    } catch (e) {
      return 'rgba(0, 0, 0)';
    }
  });
}

export function createSafeGetComputedStyle(originalGetComputedStyle: typeof window.getComputedStyle) {
  return function safeGetComputedStyle(el: Element, pseudoElt?: string | null): CSSStyleDeclaration {
    const style = originalGetComputedStyle(el, pseudoElt);
    if (!style) return style;

    return new Proxy(style, {
      get(target, prop) {
        if (prop === 'getPropertyValue') {
          return function(propertyName: string) {
            const raw = target.getPropertyValue(propertyName);
            return sanitizeColorString(raw);
          };
        }

        // Use target as receiver instead of proxy object to avoid "TypeError: Illegal invocation" on native DOM getters
        let val: any;
        try {
          val = Reflect.get(target, prop, target);
        } catch (e) {
          val = (target as any)[prop];
        }

        if (typeof val === 'string') {
          return sanitizeColorString(val);
        }

        if (typeof val === 'function') {
          return val.bind(target);
        }

        return val;
      }
    });
  };
}

export function getSafeHtml2CanvasOptions(userOptions: any = {}) {
  const userOnClone = userOptions.onclone;
  return {
    ...userOptions,
    onclone: (clonedDoc: Document, clonedEl: HTMLElement) => {
      try {
        const styles = clonedDoc.querySelectorAll('style');
        styles.forEach((s) => {
          if (s.textContent && (s.textContent.includes('oklab') || s.textContent.includes('oklch') || s.textContent.includes('color('))) {
            s.textContent = sanitizeColorString(s.textContent);
          }
        });

        const allElements = clonedDoc.querySelectorAll<HTMLElement>('*');
        allElements.forEach((el) => {
          const styleAttr = el.getAttribute('style');
          if (styleAttr && (styleAttr.includes('oklab') || styleAttr.includes('oklch') || styleAttr.includes('color('))) {
            el.setAttribute('style', sanitizeColorString(styleAttr));
          }
        });

        if (clonedDoc.defaultView) {
          const origGetCS = clonedDoc.defaultView.getComputedStyle.bind(clonedDoc.defaultView);
          clonedDoc.defaultView.getComputedStyle = createSafeGetComputedStyle(origGetCS) as any;
        }
      } catch (e) {
        console.warn('Error during html2canvas cloned doc sanitization:', e);
      }

      if (userOnClone) {
        userOnClone(clonedDoc, clonedEl);
      }
    }
  };
}

export async function safeHtml2Canvas(element: HTMLElement, options: any = {}) {
  const safeOptions = getSafeHtml2CanvasOptions(options);
  const origWinGetCS = window.getComputedStyle.bind(window);
  window.getComputedStyle = createSafeGetComputedStyle(origWinGetCS) as any;
  try {
    return await html2canvas(element, safeOptions);
  } finally {
    window.getComputedStyle = origWinGetCS;
  }
}

/**
 * Safely triggers a file download for a Blob or URL in browser & iframe environments.
 * Sets link.target = '_blank' to ensure that if iframe sandbox restricts direct downloads,
 * the browser will open the file/blob in a new window/tab instead of navigating _self.
 */
export function safeDownloadBlob(blobOrUrl: Blob | string, filename: string) {
  try {
    let url: string;
    let isCreatedUrl = false;

    if (typeof blobOrUrl === 'string') {
      url = blobOrUrl;
    } else {
      url = URL.createObjectURL(blobOrUrl);
      isCreatedUrl = true;
    }

    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.target = '_blank'; // CRITICAL: Prevents current iframe (_self) from navigating!
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';

    document.body.appendChild(link);
    link.click();

    setTimeout(() => {
      try {
        if (document.body.contains(link)) {
          document.body.removeChild(link);
        }
        if (isCreatedUrl) {
          URL.revokeObjectURL(url);
        }
      } catch (e) {
        // ignore cleanup error
      }
    }, 15000);
  } catch (err) {
    console.error("[safeDownloadBlob] Download error:", err);
  }
}

/**
 * Safely saves a jsPDF instance as a file using Blob and target="_blank" download link.
 * Prevents iframe navigation/reload issues when clicking download.
 */
export function safeSavePdf(pdf: any, filename: string) {
  try {
    const blob = pdf.output('blob');
    safeDownloadBlob(blob, filename);
  } catch (err) {
    console.warn("[safeSavePdf] Output blob failed, attempting datauristring fallback", err);
    try {
      const dataUrl = pdf.output('datauristring');
      safeDownloadBlob(dataUrl, filename);
    } catch (e) {
      console.warn("[safeSavePdf] Data URL fallback failed, using pdf.save", e);
      try {
        pdf.save(filename);
      } catch (e2) {
        console.error("[safeSavePdf] All PDF download methods failed:", e2);
      }
    }
  }
}

