const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

// The authentic Simplify Logo inner SVG elements
const SIMPLIFY_LOGO_INNER = `
  <defs>
    <linearGradient id="simplify-blue-grad" x1="0.1" y1="0.1" x2="0.9" y2="0.9">
      <stop offset="0%" stop-color="#1e40af" />
      <stop offset="50%" stop-color="#3b82f6" />
      <stop offset="100%" stop-color="#06b6d4" />
    </linearGradient>
    
    <linearGradient id="simplify-teal-grad" x1="0.1" y1="0.1" x2="0.9" y2="0.9">
      <stop offset="0%" stop-color="#3b82f6" />
      <stop offset="50%" stop-color="#0ea5e9" />
      <stop offset="100%" stop-color="#0d9488" />
    </linearGradient>

    <linearGradient id="simplify-nib-grad" x1="0" y1="1" x2="1" y2="0">
      <stop offset="0%" stop-color="#0d9488" />
      <stop offset="100%" stop-color="#14b8a6" />
    </linearGradient>

    <filter id="logo-drop-shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#1e293b" flood-opacity="0.18" />
    </filter>
  </defs>

  <!-- outer tech orbits -->
  <circle
    cx="120"
    cy="120"
    r="105"
    stroke="url(#simplify-blue-grad)"
    stroke-width="1.8"
    stroke-dasharray="4 12"
    opacity="0.35"
  />
  
  <circle
    cx="120"
    cy="120"
    r="92"
    stroke="url(#simplify-teal-grad)"
    stroke-width="2.2"
    stroke-dasharray="40 100"
    opacity="0.45"
  />

  <g filter="url(#logo-drop-shadow)">
    <!-- Main upper S-curve swoosh (Blue-Teal) -->
    <path
      d="M 175 55 
         C 155 35, 110 30, 95 60 
         C 80 90, 110 115, 140 120
         C 175 125, 195 160, 180 190
         C 165 220, 120 225, 95 205
         C 110 215, 145 215, 160 195
         C 175 175, 160 145, 130 140
         C 100 135, 70 110, 80 80
         C 90 50, 130 45, 155 60
         Z"
      fill="url(#simplify-blue-grad)"
    />

    <!-- Lower overlap swoosh (Vibrant Teal-Green) -->
    <path
      d="M 140 120
         C 175 125, 195 160, 180 190
         C 165 220, 110 220, 85 185
         L 95 165
         C 115 195, 150 195, 160 180
         C 170 165, 155 145, 130 140
         C 105 135, 85 125, 80 110
         Z"
      fill="url(#simplify-teal-grad)"
      opacity="0.95"
    />

    <!-- Arrow elements on top right -->
    <g>
      <path
        d="M 152 72 L 195 29 L 195 54 L 182 54 L 182 41 L 169 54 Z"
        fill="url(#simplify-blue-grad)"
      />
      <path
        d="M 195 29 L 165 29 L 180 44 Z"
        fill="url(#simplify-blue-grad)"
      />
    </g>

    <!-- Stylized Fountain Pen Nib at bottom left -->
    <g>
      <path
        d="M 100 160 
           L 75 185
           L 45 215
           L 75 210
           L 100 185 
           Z"
        fill="url(#simplify-nib-grad)"
      />
      <line x1="45" y1="215" x2="78" y2="182" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" />
      <circle cx="78" cy="182" r="4.5" fill="#ffffff" />
    </g>
  </g>
`;

// Standalone vector SVG (240x240 viewBox)
const ICON_SVG = `<svg viewBox="0 0 240 240" fill="none" xmlns="http://www.w3.org/2000/svg">
${SIMPLIFY_LOGO_INNER}
</svg>`;

// App icon with full-bleed white background and centered safe-zone logo (512x512)
// Safe zone for Android maskable icon is the inner 80% circle (radius ~204 around 256,256).
// Logo fits inside viewBox -60 -60 360 360 or scaled onto a 512x512 canvas:
const APP_ICON_512_SVG = `<svg width="512" height="512" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="512" height="512" fill="#ffffff" />
  <circle cx="256" cy="256" r="230" fill="#f8fafc" />
  <g transform="translate(68, 68) scale(1.5666)">
${SIMPLIFY_LOGO_INNER}
  </g>
</svg>`;

// Maskable icon with extra padding to ensure nothing is clipped on round/squircle devices
const APP_ICON_MASKABLE_SVG = `<svg width="512" height="512" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="512" height="512" fill="#ffffff" />
  <circle cx="256" cy="256" r="195" fill="#f0f9ff" />
  <g transform="translate(86, 86) scale(1.4166)">
${SIMPLIFY_LOGO_INNER}
  </g>
</svg>`;

async function main() {
  const publicDir = path.resolve(__dirname, '../public');

  // 1. Write icon.svg
  fs.writeFileSync(path.join(publicDir, 'icon.svg'), ICON_SVG.trim(), 'utf8');
  console.log('Saved public/icon.svg');

  // 2. Render pwa-512x512.png
  await sharp(Buffer.from(APP_ICON_512_SVG))
    .resize(512, 512)
    .png()
    .toFile(path.join(publicDir, 'pwa-512x512.png'));
  console.log('Saved public/pwa-512x512.png');

  // 3. Render icon.png (512x512 fallback)
  await sharp(Buffer.from(APP_ICON_512_SVG))
    .resize(512, 512)
    .png()
    .toFile(path.join(publicDir, 'icon.png'));
  console.log('Saved public/icon.png');

  // 4. Render pwa-192x192.png
  await sharp(Buffer.from(APP_ICON_512_SVG))
    .resize(192, 192)
    .png()
    .toFile(path.join(publicDir, 'pwa-192x192.png'));
  console.log('Saved public/pwa-192x192.png');

  // 5. Render pwa-maskable-512x512.png
  await sharp(Buffer.from(APP_ICON_MASKABLE_SVG))
    .resize(512, 512)
    .png()
    .toFile(path.join(publicDir, 'pwa-maskable-512x512.png'));
  console.log('Saved public/pwa-maskable-512x512.png');

  // 6. Render apple-touch-icon.png (180x180)
  await sharp(Buffer.from(APP_ICON_512_SVG))
    .resize(180, 180)
    .png()
    .toFile(path.join(publicDir, 'apple-touch-icon.png'));
  console.log('Saved public/apple-touch-icon.png');

  console.log('All Simplify brand icons successfully generated!');
}

main().catch(err => {
  console.error('Error generating icons:', err);
  process.exit(1);
});
