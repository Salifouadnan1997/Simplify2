const fs = require('fs');
const indexHtml = `<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Test</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <script src="https://cdn.jsdelivr.net/npm/page-flip/dist/js/page-flip.browser.js"></script>
    <style>
        body { background-color: #f1f5f9; margin: 0; display: flex; justify-content: center; align-items: center; min-height: 100vh; overflow: hidden; }
        .page { background-color: white; overflow: hidden; box-sizing: border-box; }
        .page-content { width: 100%; height: 100%; padding: 50px; box-sizing: border-box; }
    </style>
</head>
<body>
    <div id="flipbook">
        <div class="page"><div class="page-content">Page 1</div></div>
        <div class="page"><div class="page-content">Page 2</div></div>
        <div class="page"><div class="page-content">Page 3</div></div>
        <div class="page"><div class="page-content">Page 4</div></div>
    </div>
    <script>
        document.addEventListener('DOMContentLoaded', function() {
            const pageFlip = new St.PageFlip(document.getElementById('flipbook'), {
                width: 800, height: 1131, size: "stretch", minWidth: 315, maxWidth: 1000,
                minHeight: 420, maxHeight: 1350, maxShadowOpacity: 0.5, showCover: true, mobileScrollSupport: true
            });
            pageFlip.loadFromHTML(document.querySelectorAll('.page'));
        });
    </script>
</body>
</html>`;

const jsdom = require('jsdom');
const { JSDOM } = jsdom;
const dom = new JSDOM(indexHtml, { runScripts: "dangerously", resources: "usable" });
dom.window.document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        console.log("HTML inside flipbook:", dom.window.document.getElementById('flipbook').innerHTML.substring(0, 200));
        console.log("Any errors?", dom.window.errors);
    }, 2000);
});
