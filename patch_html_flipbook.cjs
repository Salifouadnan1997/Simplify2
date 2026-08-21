const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/DocumentEditor.tsx', 'utf8');

const oldFlipbookLogic = `      if (format === 'html-flipbook') {
         setExportProgress("Création Flipbook...");
         const zip = new JSZip();
         const indexHtml = \`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>\${docTitle}</title>
<style>
  body { background: #f1f5f9; display: flex; justify-content: center; padding: 20px; margin: 0; }
  .flipbook { background: white; box-shadow: 0 10px 25px rgba(0,0,0,0.1); }
</style>
</head>
<body>
  \${htmlString}
</body>
</html>\`;
         zip.file("index.html", indexHtml);
         const blob = await zip.generateAsync({ type: "blob" });
         saveAs(blob, \`\${docTitle}-Flipbook.zip\`);
         return;
      }`;

const newFlipbookLogic = `      if (format === 'html-flipbook') {
         setExportProgress("Création Flipbook Interactive...");
         await new Promise(r => setTimeout(r, 100)); // Allow UI to update
         
         const zip = new JSZip();
         
         // Extract style blocks from htmlString if any
         const styleMatch = htmlString.match(/<style[^>]*>([\\s\\S]*?)<\\/style>/gi);
         const customStyles = styleMatch ? styleMatch.join("\\n") : "";
         
         // Clean up pages for PageFlip
         let flipbookPagesHtml = "";
         pagesList.forEach((pageContent, index) => {
            const pad = getPagePadding(doc.styleSettings, index === 0);
            const isCover = index === 0 || index === pagesList.length - 1;
            flipbookPagesHtml += \`
            <div class="page">
              <div class="page-content" style="position: relative; width: 100%; height: 100%; box-sizing: border-box; background: white; padding: \${isCover ? '0' : pad.paddingTop} \${isCover ? '0' : pad.paddingRight} \${isCover ? '0' : pad.paddingBottom} \${isCover ? '0' : pad.paddingLeft};">
                <div style="font-family: \${fontFamily}; font-size: \${fontSize}; line-height: \${lineSpacing}; text-align: \${style.alignment || 'justify'}; color: \${style.textColor || '#334155'};">
                  \${pageContent}
                </div>
                \${!isCover ? \`<div style="position: absolute; bottom: 25px; left: 0; right: 0; text-align: center; color: #94a3b8; font-family: monospace; font-size: 16px;">- \${index + 1} -</div>\` : ''}
              </div>
            </div>\`;
         });

         const indexHtml = \`<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>\${docTitle}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,400;0,700;1,400&family=Space+Grotesk:wght@500;700&display=swap" rel="stylesheet">
    \${customStyles}
    <script src="https://cdn.jsdelivr.net/npm/page-flip/dist/js/page-flip.browser.js"><\\/script>
    <style>
        body {
            background-color: #f1f5f9;
            margin: 0;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100vh;
            font-family: sans-serif;
            overflow: hidden;
        }
        #flipbook {
            box-shadow: 0 10px 30px rgba(0,0,0,0.2);
            background: transparent;
        }
        .page {
            background-color: white;
            overflow: hidden;
            box-sizing: border-box;
            box-shadow: inset 0 0 10px rgba(0,0,0,0.05);
        }
        .page-content {
            width: 100%;
            height: 100%;
        }
        /* Mobile scale handling */
        @media (max-width: 900px) {
            #flipbook {
                transform: scale(0.5);
                transform-origin: center center;
            }
        }
    </style>
</head>
<body>
    <div id="flipbook">
        \${flipbookPagesHtml}
    </div>
    <script>
        document.addEventListener('DOMContentLoaded', function() {
            const pageFlip = new St.PageFlip(document.getElementById('flipbook'), {
                width: 800,
                height: 1131,
                size: "fit",
                minWidth: 315,
                maxWidth: 1000,
                minHeight: 420,
                maxHeight: 1350,
                maxShadowOpacity: 0.5,
                showCover: true,
                mobileScrollSupport: true
            });
            pageFlip.loadFromHTML(document.querySelectorAll('.page'));
        });
    </script>
</body>
</html>\`;
         
         zip.file("index.html", indexHtml);
         const blob = await zip.generateAsync({ type: "blob" });
         saveAs(blob, \`\${docTitle}-Flipbook.zip\`);
         setIsExporting(false);
         return;
      }`;

content = content.replace(oldFlipbookLogic, newFlipbookLogic);

fs.writeFileSync('/app/applet/src/components/DocumentEditor.tsx', content);
console.log('Patched HTML Flipbook export logic');
