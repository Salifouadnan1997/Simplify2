import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
        react: path.resolve(__dirname, 'node_modules/react'),
        'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
      },
      dedupe: ['react', 'react-dom', 'react-i18next', 'i18next', '@dnd-kit/core', '@dnd-kit/utilities', '@dnd-kit/modifiers'],
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-i18next',
        'i18next',
        'react/jsx-runtime',
        '@dnd-kit/core',
        '@dnd-kit/utilities',
        '@dnd-kit/modifiers'
      ],
    },
    build: {
      outDir: 'dist',
      chunkSizeWarningLimit: 2000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/pdfjs-dist')) {
              return 'vendor-pdfjs';
            }
            if (id.includes('node_modules/jspdf') || id.includes('node_modules/html2pdf') || id.includes('node_modules/html2canvas') || id.includes('node_modules/pdf-lib')) {
              return 'vendor-pdf-tools';
            }
            if (id.includes('node_modules/docx') || id.includes('node_modules/xlsx') || id.includes('node_modules/mammoth') || id.includes('node_modules/papaparse')) {
              return 'vendor-doc-tools';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'vendor-icons';
            }
          },
        },
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
