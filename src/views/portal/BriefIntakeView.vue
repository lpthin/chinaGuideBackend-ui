<script setup lang="ts">
/**
 * 前采录入的独立路由页（`/portal/brief/new`、`/portal/brief/:id/edit`）。
 *
 * Spec-M P4 起录入本体只剩一份实现：`BriefIntakeForm.vue`（一屏一段的分步表单）。
 * 新建网站向导的第一步嵌的是同一份，这一页只把地址里的单号与租户号交给它 ——
 * 两条入口共用一个提交形状，不存在「向导里那套字段少两栏」的可能。
 * 因此带 `?tenantId=` 的老交棒链接（租户管理、站点清单）一个字都不必改。
 */
import PageTitle from '../../components/PageTitle.vue'
import BriefIntakeForm from './BriefIntakeForm.vue'
</script>

<template>
  <div class="brief-intake-view admin-page">
    <PageTitle />
    <BriefIntakeForm />
  </div>
</template>

<style scoped>
/* 留白归外壳（.workspace-area 给一次 32px）：admin-page 在这里只负责页底色，不再叠第二层 padding
   （同 components/PageShell.vue 的做法）；卡片化表达全部复用 BriefIntakeForm 自己的那套 */
.brief-intake-view.admin-page {
  padding: 0;
}
</style>
