import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./src/tests/setup.ts'],
    // 系统测试（Spec-K）走 @playwright/test：它要 E2E_RUN_ID、打真后端真库，
    // 被 vitest 的默认 include 捡到就是「两个 runner 抢同一批文件」—— 实测 2 档在 vitest 里直接收集失败。
    exclude: ['**/node_modules/**', '**/dist/**', 'systemtest/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // 生产代码改用 antd 深路径导入；测试仍普遍 vi.mock('ant-design-vue')，
      // 这几个命令式 API 通过垫片绕回桶入口，保证既有 mock 继续生效
      'ant-design-vue/es/message': fileURLToPath(new URL('./src/tests/shims/antd-message.ts', import.meta.url)),
      'ant-design-vue/es/modal': fileURLToPath(new URL('./src/tests/shims/antd-modal.ts', import.meta.url)),
      'ant-design-vue/es/notification': fileURLToPath(new URL('./src/tests/shims/antd-notification.ts', import.meta.url)),
      'ant-design-vue/es/theme': fileURLToPath(new URL('./src/tests/shims/antd-theme.ts', import.meta.url)),
      'ant-design-vue/es/config-provider': fileURLToPath(new URL('./src/tests/shims/antd-config-provider.ts', import.meta.url)),
    },
  },
})
