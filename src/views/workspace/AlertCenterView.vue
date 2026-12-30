<script setup lang="ts">
/**
 * 报警中心（Spec-H P3 / H-5；2026-12-30 待办通知并入报警记录）：
 * 页内三 tab：报警记录 / 报警规则 / 通知渠道，默认落在「报警记录」。
 * 待办通知已物理并入统一事件表与报警记录列表（`?tab=records&kind=TODO`），
 * 不再单独占一个页签；旧待办页地址 `/workspace/notifications` 保留给租户直达与外部链接。
 *
 * 容器只负责：
 * 1. 读 `route.query.tab`，落到 `<a-tabs>` 的 activeKey；
 * 2. 三个 tab 各挂一个子视图（延迟加载，与老路由同一个 component）；
 * 3. 切 tab 时把 query 写回去（前进/后退能回到同一个 tab，收藏夹不断）。
 *
 * 老的三个地址（`alert/rules`、`alert/records`、`alert/channels`）在路由表里改成
 * 无名 redirect，带 `?tab=…` 落到这一页对应 tab —— 收藏夹与文档链接不断。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  AlertOutlined,
  HistoryOutlined,
  SettingOutlined
} from '@ant-design/icons-vue'
import AlertRuleManageView from './AlertRuleManageView.vue'
import AlertRecordView from './AlertRecordView.vue'
import AlertChannelView from './AlertChannelView.vue'
import PageTitle from '../../components/PageTitle.vue'
import { alertApi } from '../../api/workspace'
import { useAuthStore } from '../../stores/auth'

const route = useRoute()
const router = useRouter()

const VALID_TABS = ['records', 'rules', 'channels'] as const
type AlertTab = typeof VALID_TABS[number]

interface AlertTabDef {
  key: AlertTab
  label: string
  icon: unknown
  component: unknown
  props?: Record<string, unknown>
}

const activeTab = computed<AlertTab>(() => {
  const raw = route.query.tab
  if (typeof raw === 'string' && VALID_TABS.includes(raw as AlertTab)) return raw as AlertTab
  return 'records'
})

function onTabChange(key: string | number) {
  router.replace({ query: { ...route.query, tab: String(key) } })
}

const TABS: AlertTabDef[] = [
  { key: 'records', label: '报警记录', icon: HistoryOutlined, component: AlertRecordView },
  { key: 'rules', label: '报警规则', icon: AlertOutlined, component: AlertRuleManageView },
  { key: 'channels', label: '通知渠道', icon: SettingOutlined, component: AlertChannelView }
]

/** 顶部铃铛跳待办：`?tab=records&status=unread` 让报警记录页默认只看未读（待办未读） */
const recordsProps = computed(() => {
  const status = route.query.status
  if (typeof status === 'string' && status) return { initialStatus: status }
  // 兼容旧链接：`?kind=TODO` 等价于看待办未读
  if (route.query.kind === 'TODO') return { initialStatus: 'unread' }
  return {}
})

/**
 * PLAT-03：通道状态挂在整个报警中心的顶上，不是只挂在「渠道」tab。
 * 「报警进来了却没人收到」这件事，人在看规则和记录时就该知道，等切到渠道tab才说已经晚了。
 * 后端回的是「未配置 / 配了没启用 + 开启方式」的原话；读不到就 null，不替它猜。
 */
const authStore = useAuthStore()
const channelNotice = ref<string | null>(null)

async function loadChannelNotice() {
  const tenantId = authStore.isSuperAdmin
    ? authStore.selectedTenantId ?? undefined
    : authStore.tenantId ?? undefined
  try {
    const status = await alertApi.channels.status(tenantId)
    channelNotice.value = status?.notice ?? null
  } catch {
    channelNotice.value = null
  }
}

onMounted(loadChannelNotice)
watch(() => authStore.selectedTenantId, loadChannelNotice)
</script>

<template>
  <div class="alert-center">
    <PageTitle />
    <!-- 没配渠道 / 配了但没默认启用：报警只入库不外发，这一句摆在整个中心顶上 -->
    <a-alert
      v-if="channelNotice"
      class="alert-center__channel-notice"
      type="warning"
      show-icon
      :message="channelNotice"
    />
    <a-tabs :active-key="activeTab" @change="onTabChange" class="alert-center__tabs">
      <a-tab-pane v-for="tab in TABS" :key="tab.key">
        <template #tab>
          <span class="alert-center__tab-label">
            <component :is="tab.icon" class="alert-center__tab-icon" />
            {{ tab.label }}
          </span>
        </template>
        <component :is="tab.component" v-bind="tab.key === 'records' ? recordsProps : tab.props" />
      </a-tab-pane>
    </a-tabs>
  </div>
</template>

<style scoped lang="less">
.alert-center {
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
</style>
