import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  // 相对路径：GitHub Pages 子路径、itch.io 随机子路径都能正常加载资源。
  // 写死 '/christmas-hat/' 的话换平台就全是 404。
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        cutout: fileURLToPath(new URL('./cutout.html', import.meta.url)),
        tree: fileURLToPath(new URL('./tree.html', import.meta.url)),
      },
    },
  },
})
