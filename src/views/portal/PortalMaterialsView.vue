<script setup lang="ts">
/**
 * 站点资料（2026-12 导航收口，方案 B）。
 *
 * 展示内容、门店、企业信息、法务文本这四页维护的都是「访客在站点上读到的资料」，
 * 原先各占一条菜单；现在收进这一页的四个 tab，业务页本身一行没重写（各自带 `embedded`）。
 * 四条旧地址仍然保留（`workspaceMenu.ts` 的 `MENU_EXCLUDED`），深链与守卫不变。
 */
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import PageTitle from '../../components/PageTitle.vue'
import ShowcaseManageView from './ShowcaseManageView.vue'
import StoreManageView from './StoreManageView.vue'
import CompanyInfoView from './CompanyInfoView.vue'
import LegalPageView from './LegalPageView.vue'

type MaterialsTab = 'showcase' | 'stores' | 'company' | 'legal'
const TABS: MaterialsTab[] = ['showcase', 'stores', 'company', 'legal']

/** 内容工作台的「去维护」带了 `?tab=company` 来，落点直接开到企业信息那一页 */
const route = useRoute()
const fromQuery = TABS.includes(route.query.tab as MaterialsTab) ? route.query.tab as MaterialsTab : null
const activeTab = ref<MaterialsTab>(fromQuery ?? 'showcase')
</script>

<template>
  <div class="portal-materials-page admin-page">
    <PageTitle description="展示内容、门店、企业信息与法务文本：站点各页面取用的资料都在这里" />

    <a-tabs v-model:activeKey="activeTab">
      <a-tab-pane key="showcase" tab="展示内容">
        <ShowcaseManageView embedded />
      </a-tab-pane>
      <a-tab-pane key="stores" tab="门店">
        <StoreManageView embedded />
      </a-tab-pane>
      <a-tab-pane key="company" tab="企业信息">
        <CompanyInfoView embedded />
      </a-tab-pane>
      <a-tab-pane key="legal" tab="法务文本">
        <LegalPageView embedded />
      </a-tab-pane>
    </a-tabs>
  </div>
</template>

<style scoped lang="less">
.portal-materials-page {
  width: 100%;

  :deep(.ant-tabs-nav) {
    margin-bottom: var(--admin-space-3);
  }
}
</style>
