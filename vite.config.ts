import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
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

const antdDeepResolver = {
  type: 'component' as const,
  resolve(name: string) {
    if (!name.startsWith('A')) return undefined
    const entry = ANTD_MODULES[name.slice(1)]
    if (!entry) return undefined
    const [folder, namedExport] = entry
    return {
      from: `ant-design-vue/es/${folder}`,
      ...(namedExport ? { name: namedExport } : {})
    }
  }
}

export default defineConfig({
  plugins: [
    vue(),
    Components({
      resolvers: [antdDeepResolver],
      dts: false
    }),
    injectAppName()
  ],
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
