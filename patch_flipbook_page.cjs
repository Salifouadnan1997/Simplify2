const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/flipbook/FlipbookPage.tsx', 'utf8');

// Replace the container rendering to treat the cover similarly with absolute scaling, 
// OR just apply the same scale transform.
// Since the cover HTML is designed for 100% width/height, scaling an 800x1131 div will make it look consistent.

content = content.replace(
  /className=\{isCover \? 'flex flex-col items-center justify-center bg-slate-50 w-full h-full' : 'bg-white origin-top-left'\}/g,
  "className='bg-white origin-top-left flex flex-col items-center justify-center'"
);

content = content.replace(
  /style=\{isCover \? \{\} : \{/g,
  "style={"
);

// Remove the `isCover ? ... : ...` ternary for content rendering, just render it inside the 800x1131 box.
// The cover content in parsedPages is just HTML string anyway.
content = content.replace(
  /\{isCover \? \([\s\S]*?\) : \(\s*<div[\s\S]*?paddingTop: pad\.paddingTop,[\s\S]*?>\s*<div style=\{\{ width: "100%", height: "100%", overflow: "hidden" \}\}>\s*<div[\s\S]*?ref=\{contentWrapperRef\}[\s\S]*?\/>\s*<\/div>\s*<\/div>\s*\)\}/,
  `{isCover ? (
            <div 
              dangerouslySetInnerHTML={{ __html: content as string }} 
              className="w-full h-full"
            />
          ) : (
            <div 
              style={{
                width: "100%",
                height: "100%",
                paddingTop: pad.paddingTop,
                paddingBottom: pad.paddingBottom,
                paddingLeft: pad.paddingLeft,
                paddingRight: pad.paddingRight,
                boxSizing: "border-box",
              }}
            >
              <div style={{ width: "100%", height: "100%", overflow: "hidden" }}>
                <div
                  ref={contentWrapperRef}
                 dangerouslySetInnerHTML={{ __html: content as string }} 
                 className="document-page-content break-words text-slate-800" 
                 style={{
                   boxSizing: "border-box",
                   margin: 0,
                   padding: 0,
                   display: "block",
                   whiteSpace: "pre-wrap",
                   wordBreak: "break-word",
                   overflowWrap: "break-word",
                   textOverflow: "ellipsis",
                   fontFamily,
                   fontSize: styleSettings?.fontSize ? \`\${styleSettings.fontSize}px\` : "inherit",
                   lineHeight,
                   ...(styleSettings ? getDocumentInlineStyles(styleSettings) : {})
                 }}
                />
              </div>
            </div>
          )}`
);

fs.writeFileSync('/app/applet/src/components/flipbook/FlipbookPage.tsx', content);
console.log('Fixed FlipbookPage scaling for cover');
