import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

const STATIC_HTML_PAGES = [
  'index.html',
  'category.html',
  'article.html',
  'submit.html',
  'status.html',
  'author.html',
  'writer.html',
  'admin.html',
];

const STATIC_DIRS = ['css', 'js', 'src/assets'];

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Preserves multi-page HTML, Vanilla ES modules, stylesheets, config,
      // and generated image assets verbatim in dist/ for GitHub Pages and
      // Firebase Hosting compatibility.
      {
        name: 'copy-multipage-portal-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const rootDir = __dirname;
          const distDir = path.resolve(rootDir, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }

          for (const page of STATIC_HTML_PAGES) {
            const src = path.resolve(rootDir, page);
            if (fs.existsSync(src)) {
              fs.copyFileSync(src, path.resolve(distDir, page));
            }
          }

          for (const dir of STATIC_DIRS) {
            const src = path.resolve(rootDir, dir);
            const dest = path.resolve(distDir, dir);
            if (fs.existsSync(src)) {
              fs.cpSync(src, dest, { recursive: true, force: true });
            }
          }

          const fbCfg = path.resolve(rootDir, 'firebase-applet-config.json');
          if (fs.existsSync(fbCfg)) {
            fs.copyFileSync(fbCfg, path.resolve(distDir, 'firebase-applet-config.json'));
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        external: [/^https:\/\//, /^\.\/js\//],
      },
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
