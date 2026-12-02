import DOMPurify from 'dompurify';

const RICH_HTML_ALLOWED_TAGS = [
  'p', 'br', 'b', 'i', 'u', 'em', 'strong', 's', 'strike', 'del', 'ins',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'colgroup', 'col', 'caption',
  'span', 'div', 'blockquote', 'pre', 'code', 'hr', 'a', 'img', 'sub', 'sup', 'mark',
  'font', 'center', 'section', 'article', 'header', 'footer', 'figure', 'figcaption',
  'svg', 'g', 'defs', 'lineargradient', 'radialgradient', 'stop', 'path', 'rect',
  'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'marker',
  'clippath', 'mask', 'pattern', 'title', 'desc'
];

const RICH_HTML_ALLOWED_ATTR = [
  'href', 'src', 'alt', 'title', 'class', 'style', 'width', 'height', 'target',
  'rel', 'data-*', 'colspan', 'rowspan', 'align', 'valign', 'dir', 'draggable',
  'color', 'face', 'size', 'border', 'cellpadding', 'cellspacing',
  'viewbox', 'preserveaspectratio', 'xmlns', 'id', 'd', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
  'cx', 'cy', 'r', 'rx', 'ry', 'dx', 'dy', 'points', 'fill', 'stroke', 'stroke-width',
  'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity',
  'stroke-opacity', 'offset', 'stop-color', 'stop-opacity', 'transform', 'text-anchor',
  'dominant-baseline', 'font-size', 'font-weight', 'font-family', 'font-style',
  'letter-spacing', 'marker-end', 'marker-start', 'clip-path', 'gradientunits',
  'gradienttransform', 'spreadmethod', 'markerwidth', 'markerheight', 'refx', 'refy',
  'orient'
];

const SVG_ONLY_ALLOWED_TAGS = [
  'svg', 'g', 'defs', 'lineargradient', 'radialgradient', 'stop', 'path', 'rect',
  'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'marker',
  'clippath', 'mask', 'pattern', 'title', 'desc'
];

const SVG_ONLY_ALLOWED_ATTR = [
  'class', 'style', 'width', 'height', 'viewbox', 'preserveaspectratio', 'xmlns',
  'id', 'd', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
  'dx', 'dy', 'points', 'fill', 'stroke', 'stroke-width', 'stroke-dasharray',
  'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity',
  'offset', 'stop-color', 'stop-opacity', 'transform', 'text-anchor',
  'dominant-baseline', 'font-size', 'font-weight', 'font-family', 'font-style',
  'letter-spacing', 'marker-end', 'marker-start', 'clip-path', 'gradientunits',
  'gradienttransform', 'spreadmethod', 'markerwidth', 'markerheight', 'refx', 'refy',
  'orient', 'data-*'
];

// Allow safe URLs and raster image data URIs; explicitly disallow javascript:, vbscript:, data:text/html, data:image/svg+xml
const SAFE_URI_REGEX =
  /^(?:(?:https?|mailto|tel|blob):|data:image\/(?:png|jpeg|jpg|gif|webp|bmp);base64,|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i;

let hooksInstalled = false;
function ensureDomPurifyHooks() {
  if (hooksInstalled || typeof window === 'undefined') return;
  hooksInstalled = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A' && node.hasAttribute('href')) {
      const href = (node.getAttribute('href') || '').trim();
      if (/^(javascript|vbscript|data):/i.test(href)) {
        node.removeAttribute('href');
      }
      if (node.getAttribute('target') === '_blank') {
        node.setAttribute('rel', 'noopener noreferrer');
      }
    }
    if (node.hasAttribute('style')) {
      const styleVal = node.getAttribute('style') || '';
      if (/expression\s*\(|javascript\s*:|vbscript\s*:|@import/i.test(styleVal)) {
        node.setAttribute(
          'style',
          styleVal.replace(/expression\s*\([^)]*\)|javascript\s*:|vbscript\s*:|@import[^;]*;?/gi, '')
        );
      }
    }
  });
}

function fallbackStripUnsafeHtml(input: string): string {
  return input
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/<foreignobject[\s\S]*?>[\s\S]*?<\/foreignobject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|src|xlink:href)\s*=\s*(?:"\s*(?:javascript|vbscript|data:text\/html)[^"]*"|'\s*(?:javascript|vbscript|data:text\/html)[^']*')/gi, '');
}

const richCache = new Map<string, string>();
const svgCache = new Map<string, string>();

function setBoundedCache(cache: Map<string, string>, key: string, value: string) {
  if (cache.size >= 250) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  cache.set(key, value);
}

/**
 * Sanitizes rich HTML document / template / flipbook fragments against XSS while preserving
 * editor inline styles, tables, formatting tags, images, and safe inline SVG graphics.
 */
export function sanitizeRichHtml(html: string): string {
  if (!html || typeof html !== 'string') return '';
  if (typeof window === 'undefined') {
    return fallbackStripUnsafeHtml(html);
  }

  const cached = richCache.get(html);
  if (cached !== undefined) return cached;

  ensureDomPurifyHooks();
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: RICH_HTML_ALLOWED_TAGS,
    ALLOWED_ATTR: RICH_HTML_ALLOWED_ATTR,
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'foreignobject', 'form', 'base', 'meta'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur', 'xlink:href'],
    ALLOW_UNKNOWN_PROTOCOLS: false,
    ALLOWED_URI_REGEXP: SAFE_URI_REGEX,
  });

  setBoundedCache(richCache, html, clean);
  return clean;
}

/**
 * Sanitizes inline SVG markup (shapes, stamps, diagrams, QR codes) while blocking scripts,
 * event handlers, foreignObject, and dangerous URIs.
 */
export function sanitizeSvgMarkup(svg: string): string {
  if (!svg || typeof svg !== 'string') return '';
  if (typeof window === 'undefined') {
    return fallbackStripUnsafeHtml(svg);
  }

  const cached = svgCache.get(svg);
  if (cached !== undefined) return cached;

  ensureDomPurifyHooks();
  const clean = DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ALLOWED_TAGS: SVG_ONLY_ALLOWED_TAGS,
    ALLOWED_ATTR: SVG_ONLY_ALLOWED_ATTR,
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'foreignobject', 'animate', 'set', 'a'],
    FORBID_ATTR: ['href', 'xlink:href'],
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });

  setBoundedCache(svgCache, svg, clean);
  return clean;
}

/**
 * Escapes untrusted plain text before interpolating into HTML templates.
 */
export function escapeHtmlText(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
