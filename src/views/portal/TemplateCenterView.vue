<template>
  <PageShell
    title="模板中心"
    subtitle="模板库、风格主题、行业配置和参考站导入收在一处：结构、风格、行业配置都从这一页进入。"
  >
    <a-alert
      v-if="visibleTabs.length === 0"
      type="warning"
      show-icon
      message="当前账号没有建站资产的读权限，模板中心没有可展示的内容。"
    />
    <a-tabs v-else v-model:activeKey="activeTab" class="template-center__tabs" @change="onTabChange">
      <a-tab-pane v-if="canPreset" key="skeletons" tab="模板库">
        <SkeletonLibraryView v-if="activeTab === 'skeletons'" embedded />
      </a-tab-pane>
      <a-tab-pane v-if="canPreset" key="presets" tab="风格主题">
        <ThemePresetView v-if="activeTab === 'presets'" embedded />
      </a-tab-pane>
      <a-tab-pane v-if="canRecipe" key="recipes" tab="行业配置">
        <RecipeLibraryView v-if="activeTab === 'recipes'" embedded />
      </a-tab-pane>
      <a-tab-pane v-if="canReference" key="reference" tab="参考站导入（实验）">
        <a-alert
          type="warning"
          show-icon
          class="template-center__experiment"
          message="实验功能：参考站导入依赖抓取开关、AI 摄取开关、截图 sidecar 与视觉模型，未就绪时不会允许创建任务。"
        />
        <ReferenceSiteView v-if="activeTab === 'reference'" embedded />
      </a-tab-pane>
    </a-tabs>
  </PageShell>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageShell from '../../components/PageShell.vue'
import SkeletonLibraryView from './SkeletonLibraryView.vue'
import ThemePresetView from './ThemePresetView.vue'
import RecipeLibraryView from './RecipeLibraryView.vue'
import ReferenceSiteView from './ReferenceSiteView.vue'
import { useAuthStore } from '../../stores/auth'

/**
 * 建站资产收敛入口（2026-12-25）：原「骨架库 / 样式库 / 配方库 / 参考站摄取」四个一级菜单
 * 合并为这一页的四个 tab；旧路由全部 redirect 过来并带 tab 参数，地址与收藏夹不断。
 */

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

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

const activeTab = computed({
  get: () => {
    const raw = typeof route.query.tab === 'string' ? route.query.tab : ''
    if (visibleTabs.value.includes(raw)) return raw
    return visibleTabs.value[0] || 'skeletons'
  },
  set: (key: string) => {
    if (key !== route.query.tab) {
      router.replace({ query: { ...route.query, tab: key } })
    }
  }
})

function onTabChange(key: string | number) {
  const next = String(key)
  if (next !== route.query.tab) {
    router.replace({ query: { ...route.query, tab: next } })
  }
}
</script>

<style scoped lang="less">
.template-center__tabs {
  :deep(.ant-tabs-nav) {
    margin-bottom: 16px;
  }
}

.template-center__experiment {
  margin-bottom: 12px;
}
</style>
