import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { fileURLToPath } from 'node:url'
import { APP_NAME } from './src/copy/brand'

/**
 * 浏览器标题的产品名只有一个出处（src/copy/brand.ts）。index.html 读不到 TS，
 * 所以这里在构建期把占位符换掉——别在 html 里再写一遍字面量，否则又是「两处要人工对齐」。
 */
const injectAppName = () => ({
  name: 'inject-app-name',
  transformIndexHtml: (html: string) => html.replaceAll('%APP_NAME%', APP_NAME)
})

/**
 * ant-design-vue 按需引入（深路径版）。
 *
 * 官方 AntDesignVueResolver 生成的是 `import { X } from 'ant-design-vue/es'`（桶入口），
 * es/index.js 会把全部组件带进依赖图，实测产物仍是 1.37MB。这里改为按组件直接引到
 * `ant-design-vue/es/<组件目录>`，并用 `name: undefined` 走默认导出、显式 name 走具名导出。
 * antd 4 走 CSS-in-JS，样式由运行时注入，不需要额外引入组件样式文件。
 */
const ANTD_MODULES: Record<string, [folder: string, namedExport: string | null]> = {
  Alert: ['alert', null],
  AutoComplete: ['auto-complete', null],
  Avatar: ['avatar', null],
  Badge: ['badge', null],
  Button: ['button', null],
  ButtonGroup: ['button', 'ButtonGroup'],
  Card: ['card', null],
  CardMeta: ['card', 'CardMeta'],
  Cascader: ['cascader', null],
  Checkbox: ['checkbox', null],
  CheckboxGroup: ['checkbox', 'CheckboxGroup'],
  Col: ['col', null],
  Collapse: ['collapse', null],
  CollapsePanel: ['collapse', 'CollapsePanel'],
  DatePicker: ['date-picker', null],
  RangePicker: ['date-picker', 'RangePicker'],
  Descriptions: ['descriptions', null],
  DescriptionsItem: ['descriptions', 'DescriptionsItem'],
  Divider: ['divider', null],
  Drawer: ['drawer', null],
  Dropdown: ['dropdown', null],
  Empty: ['empty', null],
  Form: ['form', null],
  FormItem: ['form', 'FormItem'],
  Image: ['image', null],
  Input: ['input', null],
  InputNumber: ['input-number', null],
  InputPassword: ['input', 'InputPassword'],
  InputSearch: ['input', 'InputSearch'],
  Layout: ['layout', null],
  LayoutContent: ['layout', 'LayoutContent'],
  LayoutHeader: ['layout', 'LayoutHeader'],
  LayoutSider: ['layout', 'LayoutSider'],
  List: ['list', null],
  ListItem: ['list', 'ListItem'],
  ListItemMeta: ['list', 'ListItemMeta'],
  Menu: ['menu', null],
  MenuDivider: ['menu', 'MenuDivider'],
  MenuItem: ['menu', 'MenuItem'],
  MenuItemGroup: ['menu', 'MenuItemGroup'],
  Modal: ['modal', null],
  PageHeader: ['page-header', null],
  Pagination: ['pagination', null],
  Popconfirm: ['popconfirm', null],
  Progress: ['progress', null],
  Radio: ['radio', null],
  RadioButton: ['radio', 'RadioButton'],
  RadioGroup: ['radio', 'RadioGroup'],
  Rate: ['rate', null],
  Row: ['row', null],
  Segmented: ['segmented', null],
  Select: ['select', null],
  SelectOption: ['select', 'SelectOption'],
  Slider: ['slider', null],
  Space: ['space', null],
  Spin: ['spin', null],
  Statistic: ['statistic', null],
  Step: ['steps', 'Step'],
  Steps: ['steps', null],
  SubMenu: ['menu', 'SubMenu'],
  Switch: ['switch', null],
  Table: ['table', null],
  TableColumn: ['table', 'TableColumn'],
  TabPane: ['tabs', 'TabPane'],
  Tabs: ['tabs', null],
  Tag: ['tag', null],
  Textarea: ['input', 'Textarea'],
  Timeline: ['timeline', null],
  TimelineItem: ['timeline', 'TimelineItem'],
  Tooltip: ['tooltip', null],
  Tree: ['tree', null],
  TreeSelect: ['tree-select', null],
  TypographyParagraph: ['typography', 'TypographyParagraph'],
  TypographyText: ['typography', 'TypographyText'],
  Upload: ['upload', null],
  UploadDragger: ['upload', 'UploadDragger']
}

/**
 * 开发模式（dev server）下不走深路径：把 antd 统一回桶入口 + optimizeDeps 预构建。
 * 深路径在生产构建能精准按需拆包，但在 Vite 开发模式下会让浏览器逐个模块请求
 * （实测 230+ 个脚本请求、个别依赖请求挂起，页面 20s 才转完）。
 * 测试环境单独走 vitest 的 alias，不受这里影响。
 */
const devAntdShim = (name: string) => fileURLToPath(new URL(`./src/tests/shims/${name}`, import.meta.url))

export default defineConfig(({ command }) => {
  const isBuild = command === 'build'
  const antdResolver = {
    type: 'component' as const,
    resolve(name: string) {
      if (!name.startsWith('A')) return undefined
      const comp = name.slice(1)
      if (!isBuild) {
        return ANTD_MODULES[comp] ? { from: 'ant-design-vue', name: comp } : undefined
      }
      const entry = ANTD_MODULES[comp]
      if (!entry) return undefined
      const [folder, namedExport] = entry
      return {
        from: `ant-design-vue/es/${folder}`,
        ...(namedExport ? { name: namedExport } : {})
      }
    }
  }

  return {
    plugins: [
      vue(),
      Components({
        resolvers: [antdResolver],
        dts: false
      }),
      injectAppName()
    ],
    resolve: {
      alias: isBuild
        ? [{ find: '@', replacement: '/src' }]
        : [
            { find: '@', replacement: '/src' },
            // 生产代码里的 antd 深路径导入在 dev 下映射回桶入口（由 Vite 预构建成单个依赖）
            { find: /^ant-design-vue\/es\/message$/, replacement: devAntdShim('antd-message.ts') },
            { find: /^ant-design-vue\/es\/modal$/, replacement: devAntdShim('antd-modal.ts') },
            { find: /^ant-design-vue\/es\/notification$/, replacement: devAntdShim('antd-notification.ts') },
            { find: /^ant-design-vue\/es\/config-provider$/, replacement: devAntdShim('antd-config-provider.ts') },
            { find: /^ant-design-vue\/es\/theme$/, replacement: devAntdShim('antd-theme.ts') },
            { find: /^ant-design-vue\/es\/empty$/, replacement: devAntdShim('antd-empty.ts') },
            { find: /^ant-design-vue\/es\/form$/, replacement: devAntdShim('antd-form.ts') },
            { find: /^ant-design-vue\/es\/tree-select$/, replacement: devAntdShim('antd-tree-select.ts') },
            { find: /^ant-design-vue\/es\/select$/, replacement: devAntdShim('antd-select.ts') },
            { find: /^ant-design-vue\/es\/space$/, replacement: devAntdShim('antd-space.ts') },
            { find: /^ant-design-vue\/es\/button$/, replacement: devAntdShim('antd-button.ts') }
          ]
    },
    optimizeDeps: {
      // 预先构建，避免开发时运行中才发现新依赖而整页重新优化
      include: ['ant-design-vue', 'echarts']
    },
  build: {
    rollupOptions: {
      output: {
        // 打包产物启动即抛 `es is not a function`（2026-12-11 W-02 验收现场）：
        // auth chunk 与 index chunk 互相 import，auth 里 createWebHistory() 在 index chunk
        // 的模块体执行前就被调用，vue-router 的 normalizeBase 依赖的 es（去尾斜杠）还是 undefined。
        // 显式要求按 ESM 语义严格求值，由打包器把循环依赖里的模块包成延迟初始化。
        strictExecutionOrder: true,
        // 只把重型且低频的 echarts 与框架核心单独拆出；antd 组件按路由自然拆分，
        // 首屏只加载布局壳与当前页真正用到的那些组件（按需引入后每个组件已是独立深路径模块）
        manualChunks(id: string) {
          const nid = id.replace(/\\/g, '/')
          if (!nid.includes('node_modules')) return undefined
          if (nid.includes('/echarts/') || nid.includes('/zrender/')) return 'vendor-echarts'
          if (nid.includes('/@vue/') || nid.includes('/vue/') || nid.includes('/vue-router/') || nid.includes('/pinia/') || nid.includes('/@unhead/')) return 'vendor-vue'
          return undefined
        }
      }
    }
  },
  server: {
    // 预编译首屏入口与常用页，避开 dev 首次点菜单才现编译的等待（P2-1）
    warmup: {
      clientFiles: [
        './src/main.ts',
        './src/App.vue',
        './src/router/index.ts',
        './src/views/workspace/WorkspaceView.vue',
        './src/views/workspace/DashboardView.vue'
      ]
    },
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
  }
})
