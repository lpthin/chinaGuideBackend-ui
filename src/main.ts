// 应用入口 - 挂载到 #app
import { computed, createApp, h } from 'vue'
import { createPinia } from 'pinia'
import { createHead } from '@unhead/vue/client'
import ConfigProvider from 'ant-design-vue/es/config-provider'
import antdTheme from 'ant-design-vue/es/theme'
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import 'ant-design-vue/dist/reset.css'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import './styles/admin-tokens.less'
import './styles/global.less'
import App from './App.vue'
import { router } from './router'
import { useAdminSkinStore } from './stores/adminSkin'
import { setupPortalTracking } from './portal/usePortalTrack'
import { ADMIN_SKIN_THEME_TOKENS, ADMIN_THEME_TOKEN, type AdminSkinThemeToken } from './styles/theme'
import type { AdminSkin } from './stores/adminSkin'
import { logError } from './utils/errorLog'
import { notifyChunkLoadFailure, setupChunkLoadGuard } from './utils/chunkLoad'
import { getErrorMetrics, getErrorMetricsByPage } from './utils/errorMetrics'
import { getPerfSummary, markNavigationFailed, resetPerfMetrics } from './utils/perfMetrics'
import { getLastTraceId, getRecentTraces } from './utils/trace'

declare global {
  interface Window {
    /** 现场取值（SPEC-UI-9 H4-2）：控制台可直接读四个数与分页明细，不必开看板 */
    __uiErrorMetrics?: {
      getErrorMetrics: typeof getErrorMetrics
      getErrorMetricsByPage: typeof getErrorMetricsByPage
    }
  }
}

// 一次性迁移：v2_ 前缀 localStorage key → 无前缀
const keyMigration: [string, string][] = [
  ['v2_access_token', 'access_token'],
  ['v2_refresh_token', 'refresh_token'],
  ['v2_user_info', 'user_info'],
  ['v2_selected_tenant_id', 'selected_tenant_id'],
  ['v2_selected_tenant_code', 'selected_tenant_code'],
]
keyMigration.forEach(([oldK, newK]) => {
  const val = localStorage.getItem(oldK)
  if (val && !localStorage.getItem(newK)) localStorage.setItem(newK, val)
  if (val) localStorage.removeItem(oldK)
})

// 日期选择器的星期/月份跟随中文界面
dayjs.locale('zh-cn')

const head = createHead()
// P0 底座：后台第一次有主题出处（styles/theme.ts），控件外观统一由 a-config-provider 下发（Spec-F §9.2-1）
// 同一处再下发语言：验收现场量到 GEO 那 7 页里，表格空态念的是「No data」、分页念「20 / page」，
// 整屏中文界面夹着英文——组件自带的文案与主题同属「底座该管的事」，所以跟 theme 一起在这里发，
// 不在每个页面各抄一份 locale（那等于把同一件事交给 20 个视图各记一次）。
const app = createApp({
  name: 'Root',
  setup() {
    // 2027-01-02 换肤重写：七套皮肤各自给出 antd 令牌覆盖（主色 / 文字 / 纸面 / 圆角），
    // 深色皮肤（墨蓝 / Linear）按 dark 标记切深色算法；less 侧 --ui-* 同值，两边一起换。
    const skinStore = useAdminSkinStore()
    const themeConfig = computed(() => {
      const skin = skinStore.skin
      const override = (ADMIN_SKIN_THEME_TOKENS as Partial<Record<AdminSkin, AdminSkinThemeToken>>)[skin]
      const { dark, ...token } = override || {}
      return {
        algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        token: { ...ADMIN_THEME_TOKEN, ...token },
      }
    })
    return () => h(ConfigProvider, { theme: themeConfig.value, locale: zhCN }, () => h(App))
  },
})
// 渲染异常的最后一道留痕（SPEC-UI-9 H1-1）：被 RouteErrorBoundary 接住的不会再走到这里，
// 走到这里说明兜底本身也失败了——控制台之外至少还有一条带页面代号的记录。
app.config.errorHandler = (error, _instance, info) => {
  logError('app/render-error', info, error)
}

// 分包加载失败（SPEC-UI-9 H1-2）：`vite:preloadError` 与 `router.onError` 两个口都接，
// 任一命中即给一次全屏提示；判定收口在 isChunkLoadFailure。
setupChunkLoadGuard()
router.onError((error) => {
  markNavigationFailed()
  notifyChunkLoadFailure(error)
})

// 现场排障（SPEC-UI-9 H4-2）：浏览器控制台 `__uiErrorMetrics.getErrorMetrics()` 即可取数
window.__uiErrorMetrics = { getErrorMetrics, getErrorMetricsByPage }
// 性能排障：控制台 `__uiPerfMetrics.getSummary()` 可取路由切换 P50/P95 与慢接口 Top；
// getLastTraceId()/getRecentTraces() 取前端生成的 trace_id，拿去后端日志检索
window.__uiPerfMetrics = {
  getSummary: getPerfSummary,
  reset: resetPerfMetrics,
  getLastTraceId,
  getRecentTraces
}

// 皮肤（2026-11-26）：pinia 装好、挂载之前先把 data-admin-skin 落到 html 上，
// 首屏直接是记住的那套肤（默认霜白），不会先闪一下墨蓝再切
const pinia = createPinia()
app.use(pinia)
useAdminSkinStore(pinia).init()
app.use(router)
// 门户访客埋点：注册在挂载之前，首屏那一次 afterEach 才不会漏
setupPortalTracking(router)
// ant-design-vue 组件已由 unplugin-vue-components 按需引入，不再全量 app.use(Antd)
app.use(head)
app.mount('#app')
