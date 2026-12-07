import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// Tauri sirve la carpeta dist; en desarrollo usa el puerto fijo 1420.
export default defineConfig({
  plugins: [preact()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
