const fs = require('fs');
let content = fs.readFileSync('/app/applet/src/components/DocumentEditor.tsx', 'utf8');

content = content.replace(
  `        #flipbook {
            box-shadow: 0 10px 30px rgba(0,0,0,0.2);
            background: transparent;
        }`,
  `        #flipbook {
            box-shadow: 0 10px 30px rgba(0,0,0,0.2);
            background: transparent;
            width: 95vw;
            height: 95vh;
            max-width: 1600px;
            max-height: 100vh;
        }`
);

// Remove the hardcoded manual transform scale since stretch handles responsiveness
content = content.replace(
  `        /* Mobile scale handling */
        @media (max-width: 900px) {
            #flipbook {
                transform: scale(0.5);
                transform-origin: center center;
            }
        }`,
  ``
);

fs.writeFileSync('/app/applet/src/components/DocumentEditor.tsx', content);
