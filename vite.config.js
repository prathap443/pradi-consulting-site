import { defineConfig } from 'vite';

// host/allowedHosts are set so the dev server works inside Replit's preview pane.
export default defineConfig({
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true },
  build: { target: 'es2020' },
});
