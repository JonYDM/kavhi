import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// VITE_BASE: prefijo bajo el que el proxy inverso publica la app (p. ej. /kahvi/ o /kahvi-test/).
export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
  build: { sourcemap: false, chunkSizeWarningLimit: 300 },
  test: { environment: 'node' },
});
