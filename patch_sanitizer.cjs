const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/utils/pdfSanitizer.ts', 'utf8');

// Import culori
if (!content.includes('culori')) {
  content = `import { parse, formatRgb } from 'culori';\n` + content;
}

// Update regex and logic
const newSanitize = `export function sanitizeColorString(val: string): string {
  if (!val || typeof val !== 'string') return val;
  if (!val.includes('oklab') && !val.includes('oklch') && !val.includes('color(')) {
    return val;
  }
  
  const regex = /(oklab|oklch|color)\\((?:[^)(]+|\\([^)(]*\\))*\\)/gi;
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
}`;

content = content.replace(/export function sanitizeColorString[\s\S]*?\}\n\nexport function createSafeGetComputedStyle/m, newSanitize + '\n\nexport function createSafeGetComputedStyle');

fs.writeFileSync('/app/applet/src/utils/pdfSanitizer.ts', content);
console.log('Patched pdfSanitizer.ts');
