<template>
  <div class="template-center">
    <!-- 「这一页收哪几类建站资产」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle />

    <a-alert
      v-if="visibleTabs.length === 0"
      type="warning"
      show-icon
      message="当前账号没有建站资产的读权限，模板中心没有可展示的内容。"
    />

    <template v-else>
      <div class="template-center__bar">
        <UiSegmented
          v-model:modelValue="activeTab"
          :options="tabOptions"
          size="md"
          aria-label="模板中心分区"
        />
      </div>

      <div class="template-center__panes">
        <div v-if="canPreset && activeTab === 'skeletons'" class="template-center__pane">
          <SkeletonLibraryView embedded />
        </div>
        <div v-else-if="canPreset && activeTab === 'presets'" class="template-center__pane">
          <ThemePresetView embedded />
        </div>
        <div v-else-if="canRecipe && activeTab === 'recipes'" class="template-center__pane">
          <RecipeLibraryView embedded />
        </div>
        <div v-else-if="canReference && activeTab === 'reference'" class="template-center__pane">
          <a-alert
            type="warning"
            show-icon
            class="template-center__experiment"
            message="实验功能：参考站导入依赖抓取开关、AI 摄取开关、截图 sidecar 与视觉模型，未就绪时不会允许创建任务。"
          />
          <ReferenceSiteView embedded />
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageTitle from '../../components/PageTitle.vue'
import { UiSegmented } from '../../components/ui'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import SkeletonLibraryView from './SkeletonLibraryView.vue'
import ThemePresetView from './ThemePresetView.vue'
import RecipeLibraryView from './RecipeLibraryView.vue'
import ReferenceSiteView from './ReferenceSiteView.vue'
import { useAuthStore } from '../../stores/auth'

/**
 * 建站资产收敛入口（2026-12-25）：原「骨架库 / 样式库 / 配方库 / 参考站摄取」四个一级菜单
 * 合并为这一页的四个 tab；旧路由全部 redirect 过来并带 tab 参数，地址与收藏夹不断。
 *
 * 全站 UI 升级 Spec v1.1 §13：顶部由 a-tabs 换成 UiSegmented 分段控件，
 * tab 顺序、权限过滤、子组件「当前 tab 激活时才挂载」的约定与原来一致。
 */

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

const canPreset = computed(() => auth.hasPermission('portal:build:preset'))
const canRecipe = computed(() => auth.isSuperAdmin && auth.hasPermission('portal:recipe:read'))
const canReference = computed(() => auth.hasPermission('portal:build:reference'))

const visibleTabs = computed(() => {
  const tabs: string[] = []
  if (canPreset.value) tabs.push('skeletons', 'presets')
  if (canRecipe.value) tabs.push('recipes')
  if (canReference.value) tabs.push('reference')
  return tabs
})

const TAB_LABELS: Record<string, string> = {
  skeletons: '模板库',
  presets: '风格主题',
  recipes: '行业配置',
  reference: '参考站导入（实验）'
}

const tabOptions = computed(() =>
  visibleTabs.value.map(value => ({ value, label: TAB_LABELS[value] || value }))
)

const activeTab = computed({
  get: () => {
    const raw = typeof route.query.tab === 'string' ? route.query.tab : ''
    if (visibleTabs.value.includes(raw)) return raw
    return visibleTabs.value[0] || 'skeletons'
  },
  set: (key: string | number) => {
    const next = String(key)
    if (next !== route.query.tab) {
      router.replace({ query: { ...route.query, tab: next } })
    }
  }
})

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['portal.template-center.intro']
  robot.announce(
    { key: 'portal.template-center.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
})
</script>

<style scoped lang="less">
.template-center {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
}

.template-center__bar {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: var(--ui-toolbar-height);
  padding: 6px 10px;
  overflow-x: auto;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
}

.template-center__panes {
  min-width: 0;
}

.template-center__pane {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  animation: template-pane-in var(--ui-dur-fast) var(--ui-ease-spring);
}

.template-center__experiment {
  margin: 0;
}

@keyframes template-pane-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .template-center__pane {
    animation: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .template-center__bar {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
