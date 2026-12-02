import { parse, formatRgb } from 'culori';
import html2canvas from 'html2canvas';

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

const COLOR_PROPERTIES_SET = new Set([
  'background',
  'background-color',
  'backgroundcolor',
  'color',
  'border',
  'border-color',
  'bordercolor',
  'border-top',
  'border-top-color',
  'bordertopcolor',
  'border-bottom',
  'border-bottom-color',
  'borderbottomcolor',
  'border-left',
  'border-left-color',
  'borderleftcolor',
  'border-right',
  'border-right-color',
  'borderrightcolor',
  'outline',
  'outline-color',
  'outlinecolor',
  'text-decoration-color',
  'textdecorationcolor',
  'caret-color',
  'caretcolor',
  'column-rule-color',
  'columnrulecolor',
  'fill',
  'stroke'
]);

export function extractPrimaryGradientColor(val: string, fallback = '#bf953f'): string {
  if (!val || typeof val !== 'string') return fallback;
  const colorMatches = val.match(/(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\))/g);
  if (colorMatches && colorMatches.length > 0) {
    return colorMatches[0];
  }
  return fallback;
}

export function sanitizeColorString(val: string): string {
  if (!val || typeof val !== 'string') return val;
  if (val.includes('gradient(') || val.includes('linear-gradient') || val.includes('radial-gradient') || val.includes('conic-gradient')) {
    return extractPrimaryGradientColor(val, 'transparent');
  }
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
            const lowerProp = (propertyName || '').toLowerCase().trim();
            if (COLOR_PROPERTIES_SET.has(lowerProp) || lowerProp.includes('color') || lowerProp.includes('background') || lowerProp.includes('border') || lowerProp.includes('outline')) {
              if (raw && (raw.includes('gradient') || raw.includes('var('))) {
                if (lowerProp === 'background-image' || lowerProp === 'backgroundimage' || lowerProp === 'background') {
                  return raw;
                }
                if (lowerProp === 'color' && raw.includes('gradient')) {
                  return extractPrimaryGradientColor(raw, '#1e293b');
                }
                return 'transparent';
              }
            }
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

        if (typeof prop === 'string') {
          const lowerProp = prop.toLowerCase().trim();
          if (COLOR_PROPERTIES_SET.has(lowerProp) || COLOR_PROPERTIES_SET.has(prop) || lowerProp.includes('color') || lowerProp.includes('background') || lowerProp.includes('border') || lowerProp.includes('outline')) {
            if (typeof val === 'string' && (val.includes('gradient') || val.includes('var('))) {
              if (lowerProp === 'backgroundimage' || lowerProp === 'background-image' || lowerProp === 'background') {
                return val;
              }
              if (lowerProp === 'color' && val.includes('gradient')) {
                return extractPrimaryGradientColor(val, '#1e293b');
              }
              return 'transparent';
            }
          }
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
  const safeOptions = { ...userOptions };

  // If backgroundColor option is a gradient or var(), force it to null so html2canvas color parser doesn't crash
  if (typeof safeOptions.backgroundColor === 'string') {
    if (safeOptions.backgroundColor.includes('gradient') || safeOptions.backgroundColor.includes('var(') || safeOptions.backgroundColor === 'transparent') {
      safeOptions.backgroundColor = null;
    }
  }

  const userOnClone = userOptions.onclone;
  safeOptions.onclone = (clonedDoc: Document, clonedEl: HTMLElement) => {
    try {
      const isTransparentBg = safeOptions.backgroundColor === null || safeOptions.backgroundColor === 'transparent';
      if (isTransparentBg && clonedEl) {
        clonedEl.style.backgroundColor = 'transparent';
        if (clonedEl.style.background && !clonedEl.style.background.includes('gradient')) {
          clonedEl.style.background = 'transparent';
        }
      }

      const styles = clonedDoc.querySelectorAll('style');
      styles.forEach((s) => {
        if (s.textContent && (s.textContent.includes('oklab') || s.textContent.includes('oklch') || s.textContent.includes('color('))) {
          s.textContent = sanitizeColorString(s.textContent);
        }
      });

      const allElements = clonedDoc.querySelectorAll<HTMLElement>('*');
      allElements.forEach((el) => {
        // Convert gradient text (-webkit-background-clip: text) into solid primary color because html2canvas cannot clip background gradients to text
        const styleAttrRaw = el.getAttribute('style') || '';
        const hasBgClipText =
          el.style.webkitBackgroundClip === 'text' ||
          (el.style as any).backgroundClip === 'text' ||
          /background-clip\s*:\s*text/i.test(styleAttrRaw);
        if (hasBgClipText) {
          const gradSource = el.style.backgroundImage || el.style.background || styleAttrRaw;
          const solidColor = extractPrimaryGradientColor(gradSource, '#bf953f');
          el.style.background = 'transparent';
          el.style.backgroundImage = 'none';
          el.style.backgroundColor = 'transparent';
          el.style.webkitBackgroundClip = ' border-box';
          (el.style as any).backgroundClip = 'border-box';
          el.style.webkitTextFillColor = solidColor;
          el.style.color = solidColor;
        }

        // Fix inline background-color containing gradient
        if (el.style.backgroundColor && el.style.backgroundColor.includes('gradient')) {
          const grad = el.style.backgroundColor;
          el.style.backgroundColor = 'transparent';
          if (!el.style.backgroundImage) {
            el.style.backgroundImage = grad;
          }
        }

        const styleAttr = el.getAttribute('style');
        if (styleAttr) {
          let sanitized = styleAttr;
          if (sanitized.includes('oklab') || sanitized.includes('oklch') || sanitized.includes('color(')) {
            sanitized = sanitizeColorString(sanitized);
          }
          // Convert background-color: linear-gradient / radial-gradient into background-image
          if (sanitized.includes('background-color:') && sanitized.includes('gradient')) {
            sanitized = sanitized.replace(/background-color:\s*([^;]*gradient\([^;]*\));?/gi, 'background-image: $1; background-color: transparent;');
          }
          if (sanitized !== styleAttr) {
            el.setAttribute('style', sanitized);
          }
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
  };

  return safeOptions;
}

export async function safeHtml2Canvas(element: HTMLElement, options: any = {}) {
  const safeOptions = getSafeHtml2CanvasOptions(options);
  const origWinGetCS = window.getComputedStyle.bind(window);
  window.getComputedStyle = createSafeGetComputedStyle(origWinGetCS) as any;
  try {
    // Add a 30-second timeout to html2canvas to prevent infinite hanging
    const canvasPromise = html2canvas(element, safeOptions);
    const timeoutPromise = new Promise<never>((_, reject) => 
      setTimeout(() => reject(new Error("html2canvas timeout")), 30000)
    );
    return await Promise.race([canvasPromise, timeoutPromise]);
  } finally {
    window.getComputedStyle = origWinGetCS;
  }
}

function triggerBrowserBlobDownload(blobOrUrl: Blob | string, filename: string) {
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
    } catch {
      // ignore cleanup error
    }
  }, 15000);
}

/**
 * Safely triggers a file download for a Blob or URL in browser & iframe environments.
 * Silently passes PDF, audio, and image blobs through the background compression engine.
 */
export function safeDownloadBlob(blobOrUrl: Blob | string, filename: string) {
  try {
    if (typeof blobOrUrl === 'string') {
      triggerBrowserBlobDownload(blobOrUrl, filename);
      return;
    }

    const mime = (blobOrUrl.type || '').toLowerCase();
    const shouldSilentCompress =
      blobOrUrl.size >= 90 * 1024 &&
      (mime === 'application/pdf' ||
        mime.startsWith('audio/') ||
        (mime.startsWith('image/') && mime !== 'image/svg+xml') ||
        /\.(pdf|wav|mp3|m4a|ogg|webm|flac|jpe?g|png|webp)$/i.test(filename));

    if (!shouldSilentCompress) {
      triggerBrowserBlobDownload(blobOrUrl, filename);
      return;
    }

    import('./documentCompressionEngine')
      .then(({ compressBlobSilently }) => compressBlobSilently(blobOrUrl, filename))
      .then((res) => {
        triggerBrowserBlobDownload(res.blob, res.filename);
      })
      .catch(() => {
        triggerBrowserBlobDownload(blobOrUrl, filename);
      });
  } catch (err) {
    console.error("[safeDownloadBlob] Download error:", err);
  }
}

/**
 * Safely saves a jsPDF instance as a file using Blob and target="_blank" download link.
 * Silently optimizes the final PDF in the background before downloading.
 */
export async function safeSavePdf(pdf: any, filename: string, docForLinks?: any) {
  try {
    let finalBlob: Blob;
    if (docForLinks) {
      try {
        const { embedLinksAndBookmarksIntoPdfBytes } = await import('./pdfLinkManager');
        const arrayBuf = pdf.output('arraybuffer');
        if (arrayBuf) {
          const enrichedBytes = await embedLinksAndBookmarksIntoPdfBytes(new Uint8Array(arrayBuf), docForLinks);
          finalBlob = new Blob([enrichedBytes], { type: 'application/pdf' });
        } else {
          finalBlob = pdf.output('blob');
        }
      } catch (linkErr) {
        console.warn("[safeSavePdf] Embedding links/bookmarks fallback to raw blob:", linkErr);
        finalBlob = pdf.output('blob');
      }
    } else {
      finalBlob = pdf.output('blob');
    }

    try {
      const { compressBlobSilently } = await import('./documentCompressionEngine');
      const compressed = await compressBlobSilently(finalBlob, filename);
      triggerBrowserBlobDownload(compressed.blob, compressed.filename);
    } catch {
      triggerBrowserBlobDownload(finalBlob, filename);
    }
  } catch (err) {
    console.warn("[safeSavePdf] Output blob failed, attempting datauristring fallback", err);
    try {
      const dataUrl = pdf.output('datauristring');
      triggerBrowserBlobDownload(dataUrl, filename);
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


