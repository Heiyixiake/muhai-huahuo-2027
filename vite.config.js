import { defineConfig } from 'vite';
import { cpSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const stableDir = resolve('site');

// site/ 同时是稳定版和素材库。开发时直接作为静态目录；
// 构建时跳过稳定版 index.html，避免覆盖新工程的入口。
function copyStableAssets() {
  return {
    name: 'copy-stable-assets',
    closeBundle() {
      for (const entry of readdirSync(stableDir, { withFileTypes: true })) {
        if (entry.name === 'index.html') continue;
        cpSync(join(stableDir, entry.name), resolve('dist', entry.name), {
          recursive: true,
        });
      }
    },
  };
}

export default defineConfig({
  publicDir: 'site',
  server: { port: 5173 },
  build: {
    copyPublicDir: false,
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
  plugins: [copyStableAssets()],
});
