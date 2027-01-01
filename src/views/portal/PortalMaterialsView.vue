<script setup lang="ts">
/**
 * 站点资料（2026-12 导航收口，方案 B）。
 *
 * 展示内容、门店、企业信息、法务文本这四页维护的都是「访客在站点上读到的资料」，
 * 原先各占一条菜单；现在收进这一页顶部的分段控件，业务页本身一行没重写（各自带 `embedded`）。
 * 四条旧地址仍然保留（`workspaceMenu.ts` 的 `MENU_EXCLUDED`），深链与守卫不变。
 */
import { onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import PageTitle from '../../components/PageTitle.vue'
import { UiSegmented } from '../../components/ui'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import ShowcaseManageView from './ShowcaseManageView.vue'
import StoreManageView from './StoreManageView.vue'
import CompanyInfoView from './CompanyInfoView.vue'
import LegalPageView from './LegalPageView.vue'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

type MaterialsTab = 'showcase' | 'stores' | 'company' | 'legal'
const TABS: MaterialsTab[] = ['showcase', 'stores', 'company', 'legal']
const TAB_OPTIONS: Array<{ label: string; value: MaterialsTab }> = [
  { label: '展示内容', value: 'showcase' },
  { label: '门店', value: 'stores' },
  { label: '企业信息', value: 'company' },
  { label: '法务文本', value: 'legal' }
]

/** 内容工作台的「去维护」带了 `?tab=company` 来，落点直接开到企业信息那一页 */
const route = useRoute()
const fromQuery = TABS.includes(route.query.tab as MaterialsTab) ? route.query.tab as MaterialsTab : null
const activeTab = ref<MaterialsTab>(fromQuery ?? 'showcase')

/** 访问过的 tab 留在 DOM 里（v-show 切换）：半填的表单跨 tab 不丢，页面回来也不重新请求 */
const visited = reactive(new Set<MaterialsTab>([activeTab.value]))
watch(activeTab, key => {
  visited.add(key)
})

function onTabChange(value: string | number) {
  activeTab.value = value as MaterialsTab
}

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['portal.materials.intro']
  robot.announce(
    { key: 'portal.materials.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
})
</script>

<template>
  <div class="portal-materials-page admin-page">
    <!-- 「这一页收哪几类资料」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle />

    <div class="materials-switch">
      <UiSegmented
        :model-value="activeTab"
        :options="TAB_OPTIONS"
        size="md"
        aria-label="站点资料分类"
        @update:model-value="onTabChange"
      />
    </div>

    <div class="materials-panes">
      <div
        v-if="visited.has('showcase')"
        v-show="activeTab === 'showcase'"
        class="materials-pane"
        :class="{ 'is-active': activeTab === 'showcase' }"
      >
        <ShowcaseManageView embedded />
      </div>
      <div
        v-if="visited.has('stores')"
        v-show="activeTab === 'stores'"
        class="materials-pane"
        :class="{ 'is-active': activeTab === 'stores' }"
      >
        <StoreManageView embedded />
      </div>
      <div
        v-if="visited.has('company')"
        v-show="activeTab === 'company'"
        class="materials-pane"
        :class="{ 'is-active': activeTab === 'company' }"
      >
        <CompanyInfoView embedded />
      </div>
      <div
        v-if="visited.has('legal')"
        v-show="activeTab === 'legal'"
        class="materials-pane"
        :class="{ 'is-active': activeTab === 'legal' }"
      >
        <LegalPageView embedded />
      </div>
    </div>
  </div>
</template>

<style scoped lang="less">
.portal-materials-page {
  width: 100%;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
}

.materials-switch {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: var(--ui-gap);
}

.materials-pane {
  min-width: 0;

  &.is-active {
    animation: materials-fade-in var(--ui-dur-fast) ease;
  }
}

@keyframes materials-fade-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .materials-pane.is-active {
    animation: none;
  }
}
</style>
