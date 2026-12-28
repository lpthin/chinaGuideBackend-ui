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
 */
import { computed } from 'vue'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'
import { BarChartOutlined, SearchOutlined } from '@ant-design/icons-vue'
import GeoBrandProfileView from '../geobrand/GeoBrandProfileView.vue'
import GeoBrandDiagnosisWizardView from '../geobrand/GeoBrandDiagnosisWizardView.vue'
import GeoCampaignWorkbenchView from './GeoCampaignWorkbenchView.vue'
import GeoV2WorkbenchView from '../geoV2/GeoV2WorkbenchView.vue'
import SeoDiagnosticView from '../seo/SeoDiagnosticView.vue'
import PageTitle from '../../components/PageTitle.vue'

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

function onSectionChange(e: { target?: { value?: unknown } }) {
  const next = String(e?.target?.value ?? '')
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
</script>

<template>
  <div class="geo-diagnostic-workbench">
    <PageTitle />
    <a-tabs :active-key="activeTab" @change="onTabChange" class="geo-diagnostic-workbench__tabs">
      <a-tab-pane v-for="tab in TABS" :key="tab.key">
        <template #tab>
          <span class="geo-diagnostic-workbench__tab-label">
            <component :is="tab.icon" class="geo-diagnostic-workbench__tab-icon" />
            {{ tab.label }}
          </span>
        </template>
        <SeoDiagnosticView v-if="tab.key === 'seo'" />
        <div v-else class="geo-hub">
          <div class="geo-hub__switch">
            <a-radio-group :value="activeSection" button-style="solid" @change="onSectionChange">
              <a-radio-button v-for="section in SECTIONS" :key="section.key" :value="section.key">
                {{ section.label }}
              </a-radio-button>
            </a-radio-group>
          </div>
          <component :is="activeSectionView" :key="activeSection" embedded />
        </div>
      </a-tab-pane>
    </a-tabs>
  </div>
</template>

<style scoped lang="less">
.geo-diagnostic-workbench {
  padding: 0;

  &__tabs {
    :deep(.ant-tabs-nav) {
      margin-bottom: 16px;
    }
  }

  &__tab-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  &__tab-icon {
    font-size: 14px;
  }
}

.geo-hub {
  &__switch {
    margin-bottom: 14px;
  }
}
</style>
