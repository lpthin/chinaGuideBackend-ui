<script setup lang="ts">
/**
 * 报警中心（Spec-H P3 / H-5；2026-12-30 待办通知并入报警记录）：
 * 页内三 tab：报警记录 / 报警规则 / 通知渠道，默认落在「报警记录」。
 * 待办通知已物理并入统一事件表与报警记录列表（`?tab=records&kind=TODO`），
 * 不再单独占一个页签；旧待办页地址 `/workspace/notifications` 保留给租户直达与外部链接。
 *
 * 容器只负责：
 * 1. 读 `route.query.tab`，落到顶部分段控件（UiSegmented）的当前项（Spec v1.1 第 17 节：原 `<a-tabs>` 换成顶部分段，滑块动效由组件自带）；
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
  ExclamationCircleOutlined,
  HistoryOutlined,
  SettingOutlined
} from '@ant-design/icons-vue'
import AlertRuleManageView from './AlertRuleManageView.vue'
import AlertRecordView from './AlertRecordView.vue'
import AlertChannelView from './AlertChannelView.vue'
import PageTitle from '../../components/PageTitle.vue'
import { UiSegmented } from '../../components/ui'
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

/** 分段控件的选项仍从 TABS 那一份派生，文案与顺序不另抄第二份 */
const tabOptions = TABS.map(tab => ({ label: tab.label, value: tab.key }))

/** 分段每一项前面那颗图标：与原来页签上的图标同一个出处 */
function tabIcon(value: string | number) {
  return TABS.find(tab => tab.key === value)?.icon ?? HistoryOutlined
}

/**
 * 子视图还是「首次切到才挂载、之后保活」：与原来 `<a-tabs>` 的懒挂载一致，
 * 首屏只发当前 tab 那一发请求，来回切也不丢子视图里的筛选与表单。
 */
const visitedTabs = ref<AlertTab[]>([activeTab.value])
watch(activeTab, (tab) => {
  if (!visitedTabs.value.includes(tab)) visitedTabs.value.push(tab)
})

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
    <div v-if="channelNotice" class="alert-center__channel-notice" role="status">
      <ExclamationCircleOutlined class="alert-center__channel-notice-icon" aria-hidden="true" />
      <span class="alert-center__channel-notice-text">{{ channelNotice }}</span>
    </div>
    <!-- 顶部分段控件三 tab：选中滑块与面板切换动效都由 UiSegmented 自带 -->
    <div class="alert-center__tabs">
      <UiSegmented
        :model-value="activeTab"
        :options="tabOptions"
        size="md"
        aria-label="报警中心分区"
        @change="onTabChange"
      >
        <template #option="{ option }">
          <span class="alert-center__tab-label">
            <component :is="tabIcon(option.value)" class="alert-center__tab-icon" aria-hidden="true" />
            {{ option.label }}
          </span>
        </template>
      </UiSegmented>
    </div>
    <div class="alert-center__panes">
      <template v-for="tab in TABS" :key="tab.key">
        <div
          v-if="visitedTabs.includes(tab.key)"
          v-show="activeTab === tab.key"
          class="alert-center__pane"
          :class="{ 'is-active': activeTab === tab.key }"
        >
          <component :is="tab.component" v-bind="tab.key === 'records' ? recordsProps : tab.props" />
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped lang="less">
.alert-center {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  padding: 0;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);

  :deep(.page-title) {
    margin-bottom: 0;
  }

  /* 顶部通道状态：接口那句原话摆成一条内联提示，不再用常驻重条；纯白不透明、字用提醒橙 */
  &__channel-notice {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 9px 12px;
    color: var(--ui-orange-text);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__channel-notice-icon {
    flex: none;
    margin-top: 2px;
    font-size: 13px;
  }

  &__channel-notice-text {
    min-width: 0;
    word-break: break-word;
  }

  /* 顶部分段工具条：玻璃只在这一条工具栏上，内容卡片仍由子视图的纯白承担 */
  &__tabs {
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

  &__tab-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  &__tab-icon {
    font-size: 13px;
    color: var(--ui-label-2);
  }

  &__panes {
    min-width: 0;
  }

  /* 面板切换：6px 上移淡入，与分段滑块同一拍 */
  &__pane.is-active {
    animation: alert-center-pane-in var(--ui-dur-popover) var(--ui-ease-spring);
  }
}

@keyframes alert-center-pane-in {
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
  .alert-center__pane.is-active {
    animation: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .alert-center__tabs {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
