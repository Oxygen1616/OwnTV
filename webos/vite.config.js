import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2018',
    assetsInlineLimit: 4096,
    rollupOptions: {
      output: {
        manualChunks: {
          hls: ['hls.js'],
          mpegts: ['mpegts.js']
        }
      }
    }
  },
  server: {
    host: true,
    port: 5173
  }
});
