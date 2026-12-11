import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { APP_NAME } from './src/copy/brand'

/**
 * 浏览器标题的产品名只有一个出处（src/copy/brand.ts）。index.html 读不到 TS，
 * 所以这里在构建期把占位符换掉——别在 html 里再写一遍字面量，否则又是「两处要人工对齐」。
 */
const injectAppName = () => ({
  name: 'inject-app-name',
  transformIndexHtml: (html: string) => html.replaceAll('%APP_NAME%', APP_NAME)
})

export default defineConfig({
  plugins: [vue(), injectAppName()],
  resolve: {
    alias: {
      '@': '/src'
    }
  },
  build: {
    rollupOptions: {
      output: {
        // 打包产物启动即抛 `es is not a function`（2026-12-11 W-02 验收现场）：
        // auth chunk 与 index chunk 互相 import，auth 里 createWebHistory() 在 index chunk
        // 的模块体执行前就被调用，vue-router 的 normalizeBase 依赖的 es（去尾斜杠）还是 undefined。
        // 显式要求按 ESM 语义严格求值，由打包器把循环依赖里的模块包成延迟初始化。
        strictExecutionOrder: true
      }
    }
  },
  server: {
    port: 5190,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true
      },
      '/uploads': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true
      }
    }
  }
})
