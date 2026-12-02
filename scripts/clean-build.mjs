import fs from 'fs';
import path from 'path';

function rmSafe(targetPath) {
  try {
    if (fs.existsSync(targetPath)) {
      fs.rmSync(targetPath, { recursive: true, force: true });
    }
  } catch {
    // ignore
  }
}

function removeFilesMatching(dir, predicate) {
  if (!fs.existsSync(dir)) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      removeFilesMatching(fullPath, predicate);
    } else if (entry.isFile() && predicate(entry.name, fullPath)) {
      rmSafe(fullPath);
    }
  }
}

// 1. Remove chat attachment screenshots and duplicate unminified worker
rmSafe('public/assets/aistudio');
rmSafe('dist/assets/aistudio');
rmSafe('public/models');
rmSafe('dist/models');
rmSafe('model_storage');
rmSafe('public/pdf.worker.mjs');
rmSafe('dist/pdf.worker.mjs');

// 2. Remove Vite pre-bundling cache
rmSafe('node_modules/.vite');
rmSafe('node_modules/.vite-temp');
rmSafe('node_modules/.cache');

// 3. Remove unused optional native binaries, unused packages & duplicate builds
const unusedDirs = [
  'node_modules/onnxruntime-web',
  'node_modules/@huggingface/transformers/node_modules/onnxruntime-web',
  'node_modules/onnxruntime-node/bin/napi-v3/darwin',
  'node_modules/onnxruntime-node/bin/napi-v3/win32',
  'node_modules/onnxruntime-node/bin/napi-v3/linux/arm64',
  'node_modules/onnxruntime-node/bin/napi-v6/darwin',
  'node_modules/onnxruntime-node/bin/napi-v6/win32',
  'node_modules/onnxruntime-node/bin/napi-v6/linux/arm64',
  'node_modules/@huggingface/transformers/node_modules/sharp',
  'node_modules/@xenova',
  'node_modules/onnx-proto',
  'node_modules/@napi-rs',
  'node_modules/@img',
  'node_modules/sharp',
  'node_modules/html2pdf.js',
  'node_modules/@supabase',
  'node_modules/konva',
  'node_modules/react-konva',
  'node_modules/react-konva-utils',
  'node_modules/use-image',
  'node_modules/firebase',
  'node_modules/@firebase/firestore',
  'node_modules/@firebase/firestore-compat',
  'node_modules/@firebase/firestore-types',
  'node_modules/@firebase/database',
  'node_modules/@firebase/database-compat',
  'node_modules/@firebase/database-types',
  'node_modules/@firebase/storage',
  'node_modules/@firebase/storage-compat',
  'node_modules/@firebase/storage-types',
  'node_modules/@firebase/ai',
  'node_modules/@firebase/data-connect',
  'node_modules/@firebase/messaging',
  'node_modules/@firebase/messaging-compat',
  'node_modules/@firebase/functions',
  'node_modules/@firebase/functions-compat',
  'node_modules/@firebase/performance',
  'node_modules/@firebase/performance-compat',
  'node_modules/@firebase/remote-config',
  'node_modules/@firebase/remote-config-compat',
  'node_modules/@firebase/analytics',
  'node_modules/@firebase/analytics-compat',
  'node_modules/@firebase/app-check',
  'node_modules/@firebase/app-check-compat',
  'node_modules/@firebase/auth-compat',
  'node_modules/@firebase/app-compat',
  'node_modules/@firebase/auth/dist/cordova',
  'node_modules/@firebase/auth/dist/rn',
  'node_modules/@firebase/auth/dist/web-extension-esm',
  'node_modules/@firebase/auth/dist/web-extension-cjs',
  'node_modules/@google-cloud/firestore',
  'node_modules/@google-cloud/storage',
  'node_modules/google-gax',
  'node_modules/pdfjs-dist/legacy',
  'node_modules/pdfjs-dist/web',
  'node_modules/pdf-lib/umd',
  'node_modules/pdf-lib/dist',
  'node_modules/pdf-lib/src',
  'node_modules/pdf-lib/ts3.4',
  'node_modules/docx/dist/index.umd.cjs',
  'node_modules/docx/dist/index.iife.js',
  'node_modules/docx/dist/index.cjs',
  'node_modules/lucide-react/dist/cjs',
  'node_modules/lucide-react/dist/umd',
  'node_modules/lucide-react/dist/lucide-react.suffixed.d.ts',
  'node_modules/lucide-react/dist/lucide-react.prefixed.d.ts',
  'node_modules/lucide-react/dynamicIconImports.d.ts',
  'node_modules/lucide-react/dynamicIconImports.d.mts',
  'node_modules/lucide-react/dynamic.d.ts',
  'node_modules/lucide-react/dynamic.d.mts',
  'node_modules/page-flip/video.gif',
  'node_modules/lightningcss-linux-x64-musl',
  'node_modules/typescript/lib/ru',
  'node_modules/typescript/lib/ja',
  'node_modules/typescript/lib/ko',
  'node_modules/typescript/lib/fr',
  'node_modules/typescript/lib/de',
  'node_modules/typescript/lib/pl',
  'node_modules/typescript/lib/es',
  'node_modules/typescript/lib/it',
  'node_modules/typescript/lib/tr',
  'node_modules/typescript/lib/pt-br',
  'node_modules/typescript/lib/cs',
  'node_modules/typescript/lib/zh-cn',
  'node_modules/typescript/lib/zh-tw',
];

for (const d of unusedDirs) {
  rmSafe(d);
}

// Keep only cpexcel.js in node_modules/xlsx/dist (which xlsx.js requires)
removeFilesMatching('node_modules/xlsx/dist', (name) =>
  name !== 'cpexcel.js'
);

// 4. Remove Node-only WASM binaries from tesseract.js-core (browser loads from CDN)
removeFilesMatching('node_modules/tesseract.js-core', (name) =>
  name.endsWith('.wasm') || name.startsWith('tesseract-core')
);

// 5. Remove duplicate UMD/Node bundles from jspdf (Vite uses jspdf.es.min.js)
removeFilesMatching('node_modules/jspdf/dist', (name) =>
  name.includes('.umd.') || name.includes('.node.') || name === 'jspdf.es.js'
);

// 6. Remove individual icon .d.ts files in lucide-react/dist/esm/icons (lucide-react.d.ts has all types)
removeFilesMatching('node_modules/lucide-react/dist/esm/icons', (name) =>
  name.endsWith('.d.ts')
);

// 7. Remove all source maps (*.map) and markdown/docs inside node_modules
removeFilesMatching('node_modules', (name) =>
  name.endsWith('.map') || name.endsWith('.md') || name === 'CHANGELOG' || name === 'AUTHORS'
);

// 8. Ensure pdf-lib package.json "main" stays pointed to cjs/index.js for Node ESM CJS interop
try {
  const pdfLibPkgPath = 'node_modules/pdf-lib/package.json';
  if (fs.existsSync(pdfLibPkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pdfLibPkgPath, 'utf8'));
    if (pkg.main !== 'cjs/index.js') {
      pkg.main = 'cjs/index.js';
      fs.writeFileSync(pdfLibPkgPath, JSON.stringify(pkg, null, 2));
    }
  }
} catch {
  // ignore
}

console.log('[clean-build] Workspace and node_modules size optimized.');
