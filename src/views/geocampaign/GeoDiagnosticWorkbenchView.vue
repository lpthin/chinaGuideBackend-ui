<script setup lang="ts">
/**
 * GEO 诊断工作台容器（Spec-H P3 / H-4）：把「SEO 诊断台 / GEO 诊断台」收成一颗，页内两 tab，
 * SEO 诊断台排第一位并作为默认落点，GEO 诊断台排第二位。
 *
 * 2026-12-26：再收一层——原「品牌档案」「诊断向导」两个并列 tab 与独立的「GEO 单次诊断」入口
 * 全部并进 GEO 诊断台，页面顶部只剩 SEO 诊断台 / GEO 诊断台；GEO 诊断台内用二级分段切换
 * 「诊断计划 / 品牌档案 / 诊断向导 / 单次诊断」四块内容，功能不丢、入口只留一个。
 *
 * 容器只负责：
 * 1. 读 `route.query.tab`（旧链接的 brand/wizard 兼容映射到 campaign）与 `route.query.section`；
 * 2. 各分段延迟加载，子视图传 `embedded` 隐藏自己的页头，避免双层标题；
 * 3. 切 tab / 分段时把 query 写回去（前进/后退能回到同一位置，收藏夹不断）。
 *
 * 老地址（`geo/brand`、`geo/diagnosis`、`geo/campaign`、`geo/v2`）在路由表里 redirect 到
 * 本页对应 `tab=campaign&section=…` —— 收藏夹、文档链接与结果页的「返回」不断。
 *
 * 2026-12-31：按设计 Spec 第 5 节换成「单一页头 + 纯白工具栏里的两层分段（UiSegmented）」，
 * 主区仍是原样子视图；两层面板切换带 6px 平移淡入。
 */
import { computed, type Component } from 'vue'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'
import { BarChartOutlined, SearchOutlined } from '@ant-design/icons-vue'
import GeoBrandProfileView from '../geobrand/GeoBrandProfileView.vue'
import GeoBrandDiagnosisWizardView from '../geobrand/GeoBrandDiagnosisWizardView.vue'
import GeoCampaignWorkbenchView from './GeoCampaignWorkbenchView.vue'
import GeoV2WorkbenchView from '../geoV2/GeoV2WorkbenchView.vue'
import SeoDiagnosticView from '../seo/SeoDiagnosticView.vue'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiSegmented } from '../../components/ui'

const VALID_SECTIONS = ['plans', 'brand', 'wizard', 'v2'] as const
type CampaignSection = typeof VALID_SECTIONS[number]
type DiagnosticTab = 'seo' | 'campaign'

const route = useRoute()
const router = useRouter()

const activeTab = computed<DiagnosticTab>(() => {
  const raw = route.query.tab
  if (raw === 'campaign' || raw === 'brand' || raw === 'wizard') return 'campaign'
  return 'seo'
})

const activeSection = computed<CampaignSection>(() => {
  const raw = route.query.tab
  if (raw === 'brand') return 'brand'
  if (raw === 'wizard') return 'wizard'
  const section = route.query.section
  if (typeof section === 'string' && VALID_SECTIONS.includes(section as CampaignSection)) {
    return section as CampaignSection
  }
  return 'plans'
})

const SECTION_VIEWS = {
  plans: GeoCampaignWorkbenchView,
  brand: GeoBrandProfileView,
  wizard: GeoBrandDiagnosisWizardView,
  v2: GeoV2WorkbenchView,
}

const activeSectionView = computed(() => SECTION_VIEWS[activeSection.value])

function onTabChange(key: string | number) {
  const next = String(key)
  const query: LocationQuery = { ...route.query, tab: next }
  if (next === 'seo') {
    delete query.section
    delete query.step
    delete query.campaignId
  }
  router.replace({ query })
}

function onSectionChange(value: string | number) {
  const next = String(value ?? '')
  if (!VALID_SECTIONS.includes(next as CampaignSection)) return
  const query: LocationQuery = { ...route.query, tab: 'campaign', section: next }
  delete query.step
  delete query.campaignId
  router.replace({ query })
}

const TABS: Array<{ key: DiagnosticTab; label: string; icon: typeof SearchOutlined }> = [
  { key: 'seo', label: 'SEO 诊断台', icon: SearchOutlined },
  { key: 'campaign', label: 'GEO 诊断台', icon: BarChartOutlined },
]

const SECTIONS: Array<{ key: CampaignSection; label: string }> = [
  { key: 'plans', label: '诊断计划' },
  { key: 'brand', label: '品牌档案' },
  { key: 'wizard', label: '诊断向导' },
  { key: 'v2', label: '单次诊断' },
]

const tabOptions = TABS.map((tab) => ({ label: tab.label, value: tab.key }))
const sectionOptions = SECTIONS.map((section) => ({ label: section.label, value: section.key }))

const TAB_ICONS: Record<string, Component> = Object.fromEntries(
  TABS.map((tab) => [tab.key, tab.icon])
)

function tabIcon(value: string | number): Component | undefined {
  return TAB_ICONS[String(value)]
}

/** 页头一句状态摘要：当前落在哪一层、这一层管什么 */
const pageSummary = computed(() => {
  if (activeTab.value === 'seo') return 'SEO 诊断台 · 抓取、索引与可抓取性一屏看清'
  const current = SECTIONS.find((item) => item.key === activeSection.value)
  return `GEO 诊断台 · ${current?.label ?? '诊断计划'}：品牌档案、题池与最近几轮收在同一层`
})
</script>

<template>
  <div class="geo-diagnostic-workbench">
    <PageTitle :summary="pageSummary" />

    <UiCard class="workbench-bar" padding="sm">
      <div class="workbench-bar__row">
        <UiSegmented
          size="md"
          :model-value="activeTab"
          :options="tabOptions"
          aria-label="诊断台切换"
          @change="onTabChange"
        >
          <template #option="{ option }">
            <span class="workbench-tab">
              <component :is="tabIcon(option.value)" v-if="tabIcon(option.value)" class="workbench-tab__icon" />
              {{ option.label }}
            </span>
          </template>
        </UiSegmented>
        <UiSegmented
          v-if="activeTab === 'campaign'"
          size="md"
          :model-value="activeSection"
          :options="sectionOptions"
          aria-label="GEO 诊断台分段"
          @change="onSectionChange"
        />
      </div>
    </UiCard>

    <div class="workbench-stage">
      <div :key="activeTab" class="workbench-pane">
        <SeoDiagnosticView v-if="activeTab === 'seo'" />
        <div v-else class="geo-hub">
          <div :key="activeSection" class="workbench-pane">
            <component :is="activeSectionView" :key="activeSection" embedded />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="less">
.geo-diagnostic-workbench {
  padding: 0;

  :deep(.page-title) {
    margin-bottom: 12px;
  }
}

.workbench-bar {
  margin-bottom: 14px;

  &__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px 14px;
  }
}

.workbench-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;

  &__icon {
    font-size: 13px;
  }
}

.workbench-stage {
  min-width: 0;
}

.workbench-pane {
  animation: geo-pane-in 0.26s cubic-bezier(0.32, 0.72, 0, 1) both;
}

@keyframes geo-pane-in {
  from {
    opacity: 0;
    transform: translateX(6px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .workbench-pane {
    animation: none;
  }
}
</style>
