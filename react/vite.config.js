import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The React frontend of ClearReply, and the page the site opens on. `npm run build` writes index.html into ../dist and
// its script and styles into ../dist/react; the Python backend already serves dist/, so there is no backend change.
// The earlier plain page is kept as dist/classic.html. `npm run dev` (port 5183) passes /api and the shared files on
// to the backend; the backend only accepts same-origin JSON, so the Origin header is set.
const target = 'http://127.0.0.1:8879';
const backend = { target, changeOrigin: true, configure: (proxy) => proxy.on('proxyReq', (req) => { if (req.getHeader('origin')) req.setHeader('origin', target); }) };
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': '/src' } },
  build: { outDir: '../dist', emptyOutDir: false, assetsDir: 'react', rollupOptions: { output: { entryFileNames: 'react/app.js', chunkFileNames: 'react/[name].js', assetFileNames: 'react/[name][extname]' } } },
  server: { proxy: { '/api': backend, '/data.json': backend, '/assets': backend, '/risk-alerts.js': backend, '/promise-check.js': backend, '/profile-card.js': backend } },
});
