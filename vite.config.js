import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: { host: true, port: 5173 },
  preview: { port: 4173, strictPort: true, allowedHosts: true },
  // 根目录是新版，classic/ 是最初的版本（留给玩家对比），next/ 只负责把旧链接转到根目录
  build: { target: 'esnext', rollupOptions: { input: { main: 'index.html', classic: 'classic/index.html', next: 'next/index.html' } } },
})
