import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { readFileSync } from 'node:fs';

const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;

// Tauri sirve la carpeta dist; en desarrollo usa el puerto fijo 1420.
export default defineConfig({
  plugins: [preact()],
  clearScreen: false,
  define: { __VERSION__: JSON.stringify(version) },
  server: { port: 1420, strictPort: true },
  // Lo que entienden las ventanas de Windows (WebView2) y de Mac (Safari del sistema, también en Macs antiguos)
  build: { target: process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'safari13', chunkSizeWarningLimit: 1500 },
});
