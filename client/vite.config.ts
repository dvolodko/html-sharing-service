import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Same as the Vercel rewrite in production: the session cookie stays first-party.
    proxy: { '/api': 'http://localhost:4000' },
  },
});
