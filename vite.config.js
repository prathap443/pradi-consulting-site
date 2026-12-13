import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url)); // works on older Node too

// host/allowedHosts are set so the dev server works inside Replit's preview pane.
export default defineConfig({
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true },
  build: {
    target: 'es2020',
    // Every page that must be built, not just the home page.
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        privacySocialPublisher: resolve(root, 'privacy/social-publisher/index.html'),
        termsSocialPublisher: resolve(root, 'terms/social-publisher/index.html'),
      },
    },
  },
});
