import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Serves pdfjs-dist cmaps & standard_fonts in dev and copies them into dist/pdfjs/ on build
 * so CID-keyed Arabic/Identity-H and Standard 14 PDF fonts render with 100% fidelity.
 */
function pdfjsAssetsPlugin(): Plugin {
  const pdfjsDistDir = path.resolve(__dirname, 'node_modules/pdfjs-dist');

  return {
    name: 'pdfjs-assets-plugin',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const cleanUrl = (req.url || '').split('?')[0].replace(/^\/+/, '');
        if (!cleanUrl.startsWith('cmaps/') && !cleanUrl.startsWith('standard_fonts/')) {
          next();
          return;
        }
        const filePath = path.join(pdfjsDistDir, cleanUrl);
        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          if (filePath.endsWith('.bcmap')) {
            res.setHeader('Content-Type', 'application/octet-stream');
          } else if (filePath.endsWith('.ttf') || filePath.endsWith('.otf')) {
            res.setHeader('Content-Type', 'font/ttf');
          }
          fs.createReadStream(filePath).pipe(res);
          return;
        }
        next();
      });
    },
    closeBundle() {
      const outPdfjsDir = path.resolve(__dirname, 'dist/pdfjs');
      for (const folder of ['cmaps', 'standard_fonts']) {
        const src = path.join(pdfjsDistDir, folder);
        const dest = path.join(outPdfjsDir, folder);
        if (fs.existsSync(src)) {
          fs.mkdirSync(dest, { recursive: true });
          fs.cpSync(src, dest, { recursive: true });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), pdfjsAssetsPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
  },
  optimizeDeps: {
    include: ['pdf-lib', 'perfect-freehand', 'katex', 'idb', 'lucide-react'],
  },
  build: {
    target: 'esnext',
    chunkSizeWarningLimit: 2500,
  },
});
