const fs = require('fs');

let content = fs.readFileSync('/app/applet/src/components/flipbook/FlipbookPage.tsx', 'utf8');

// Update autoFit logic
content = content.replace(
  `// We need to wait a tick for browser layout
      const timer = setTimeout(() => {
        const parent = el.parentElement;
        if (!parent) return;
        
        const availableHeight = parent.clientHeight;
        
        let currentScale = 1;
        let attempts = 0;
        
        // If content overflows, we scale it down and widen the logical width to re-wrap
        while (el.scrollHeight > availableHeight && currentScale > 0.3 && attempts < 20) {
          currentScale -= 0.05;
          el.style.width = \`\${100 / currentScale}%\`;
          el.style.transform = \`scale(\${currentScale})\`;
          el.style.transformOrigin = "top left";
          attempts++;
        }
      }, 10);
      
      return () => clearTimeout(timer);`,
  `// Wait for fonts to load and browser layout
      let isMounted = true;
      document.fonts.ready.then(() => {
        if (!isMounted) return;
        setTimeout(() => {
          if (!isMounted) return;
          const parent = el.parentElement;
          if (!parent) return;
          
          const availableHeight = parent.clientHeight;
          
          let currentScale = 1;
          let attempts = 0;
          
          // If content overflows, slightly scale it down (min 0.9) to fit
          while (el.scrollHeight > availableHeight && currentScale > 0.9 && attempts < 5) {
            currentScale -= 0.02;
            el.style.width = \`\${100 / currentScale}%\`;
            el.style.transform = \`scale(\${currentScale})\`;
            el.style.transformOrigin = "top left";
            attempts++;
          }
        }, 50);
      });
      
      return () => { isMounted = false; };`
);

fs.writeFileSync('/app/applet/src/components/flipbook/FlipbookPage.tsx', content);
