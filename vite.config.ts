import { defineConfig } from 'vite';

// base './' 덕분에 GitHub Pages의 하위 경로(/puzzle-game/)에서도, 로컬에서도 그대로 동작한다.
export default defineConfig({
  base: './',
  server: { host: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
});
