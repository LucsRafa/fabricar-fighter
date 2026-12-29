import { defineConfig } from 'vite';

// base './': o GitHub Pages serve o jogo em /fabricar-fighter/, então os caminhos são relativos.
// publicDir 'assets': assets/skins/*.glb são servidos em skins/*.glb, como o jogo já pede.
export default defineConfig({
  base: './',
  publicDir: 'assets',
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2020', chunkSizeWarningLimit: 1200 },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 3000 },
});
