import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Le frontend appelle /api/tts en relatif : Vite relaie vers le proxy local
// (127.0.0.1:8787), ce qui évite tout problème CORS en développement.
const apiProxy = {
  '/api': {
    target: 'http://127.0.0.1:8787',
    changeOrigin: true,
  },
};

export default defineConfig({
  plugins: [react()],
  base: './',
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
});
