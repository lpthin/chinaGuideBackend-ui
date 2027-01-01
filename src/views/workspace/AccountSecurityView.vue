<template>
  <div class="admin-page account-security">
    <PageTitle summary="登录留痕、超管进客户视角的留痕与登录风控都在这一屏；两张留痕表只读，风控可手动解锁。" />

    <!-- 一张纯白分组卡（Spec v1.1 §4「账号安全」E 配置表单）：登录密码（修改按钮 → 居中 Sheet）、
         最近登录会话（前 3 条 + 查看全部 → 右侧抽屉）、两步验证（如有）、风险项用橙色文字点标出。
         内容卡纯白不透明、不做毛玻璃 -->
    <UiCard class="security-card" padding="none">
      <section class="security-row">
        <div class="security-row__main">
          <h4 class="security-row__title">
            <LockOutlined />
            登录密码
          </h4>
          <p class="security-row__desc">
            改的是当前登录账号本人的密码；改密成功后旧令牌作废，需要重新登录。
          </p>
        </div>
        <a-button class="security-row__action" @click="openPasswordSheet">修改密码</a-button>
      </section>

      <section class="security-row security-row--top">
        <div class="security-row__main">
          <h4 class="security-row__title">
            <DesktopOutlined />
            最近登录会话
          </h4>
          <p class="security-row__desc">
            取「登录记录」这一档已经读到的最近 3 条；完整登录历史与设备信息收在右侧抽屉里。
          </p>
          <ul v-if="recentSessions.length" class="session-list">
            <li
              v-for="item in recentSessions"
              :key="item.id"
              class="session-item"
              :class="{ 'is-risk': item.status !== 'success' }"
            >
              <span class="session-item__dot" aria-hidden="true"></span>
              <span class="session-item__time">{{ formatDateTime(item.createTime) }}</span>
              <span class="session-item__account">{{ item.username }}</span>
              <span class="session-item__tenant">{{ item.tenantLabel || '-' }}</span>
              <span class="session-item__ip">{{ item.loginIp || '-' }}</span>
              <span class="session-item__result">{{ item.status === 'success' ? '成功' : '失败' }}</span>
            </li>
          </ul>
          <p v-else class="session-blank">{{ sessionBlankText }}</p>
        </div>
        <a-button type="link" class="security-row__action" @click="openHistoryDrawer">查看全部</a-button>
      </section>

      <section class="security-row">
        <div class="security-row__main">
          <h4 class="security-row__title">
            <SafetyCertificateOutlined />
            两步验证
          </h4>
          <p class="security-row__desc">
            后端目前没有两步验证的开关注销接口与状态字段，这一项按规格书的「如有」处理：有则在这里配置，没有就只说明现状。
          </p>
        </div>
        <span class="security-row__state">当前未提供</span>
      </section>

      <!-- 风险项：只用橙色文字点标出（不加色块、不加图标噪音） -->
      <section v-if="riskItems.length" class="security-row">
        <div class="security-row__main">
          <h4 class="security-row__title">风险点</h4>
          <ul class="risk-list">
            <li v-for="risk in riskItems" :key="risk.key" class="risk-item">
              <span class="risk-item__dot" aria-hidden="true"></span>
              <span class="risk-item__text">{{ risk.text }}</span>
            </li>
          </ul>
        </div>
      </section>
    </UiCard>

    <!-- 纯白内容卡：三个标签（登录记录 / 超管进客户视角 / 登录风控）与各自的只读留痕表都在这一张卡里 -->
    <UiCard class="security-panel-card" padding="none">
      <template #header>
        <div class="panel-head">
          <div class="panel-head__text">
            <h3 class="panel-title">登录留痕与登录风控</h3>
            <p class="panel-sub">两张留痕表全只读，没有新建 / 编辑 / 导出入口；登录风控可以手动解锁。</p>
          </div>
        </div>
      </template>

      <div class="security-panel">
        <a-tabs :active-key="activeTab" @update:active-key="onTabChange">
          <a-tab-pane key="login">
            <template #tab>
              <span><SafetyOutlined /> 登录记录</span>
            </template>
          </a-tab-pane>
          <a-tab-pane key="switch">
            <template #tab>
              <span><SwapOutlined /> 超管进客户视角</span>
            </template>
          </a-tab-pane>
          <a-tab-pane key="guards">
            <template #tab>
              <span><SafetyCertificateOutlined /> 登录风控</span>
            </template>
          </a-tab-pane>
        </a-tabs>

        <!--
          这一屏的客户范围只认下面这个下拉（拍板 Q-2）。右上角那个全局切换器在这里不生效：
          后端那两口把「全部客户」当一档真值发（`tenantScope=all`），要是让请求头替它收窄，
          选「全部客户」却只回一家，就是 M-P101／M-P105 那一族「没选客户仍查第一家」的形状。
        -->
        <!-- 筛选口径只占两行灰字，不占色块（SPEC-UI-11 B 类） -->
        <p class="scope-hint">
          这一屏按下面这个客户下拉筛，和右上角切换当前客户无关。
          「全部客户」是所有客户混着看；「归属未知」是那些没挂上任何一家的留痕
          （已注销或库里认不出的客户号也只能在这种档里看见）。
          「登录风控」记录按账号与 IP 计，不受客户档位影响。
        </p>

        <filter-bar>
          <template v-if="activeTab === 'guards'">
            <a-select
              v-model:value="filterForm.guardType"
              placeholder="风控类型"
              style="width: 140px"
              allowClear
            >
              <a-select-option value="ACCOUNT">账号</a-select-option>
              <a-select-option value="IP">IP 锁定</a-select-option>
              <a-select-option value="IP_RATE">IP 限流</a-select-option>
            </a-select>
            <a-input
              v-model:value="filterForm.username"
              placeholder="账号名 / IP"
              style="width: 180px"
              allowClear
            />
          </template>
          <template v-else>
            <a-select
              v-model:value="filterForm.tenantOption"
              style="width: 220px"
              :loading="tenantsLoading"
            >
              <a-select-option :value="ALL_TENANTS">全部客户</a-select-option>
              <a-select-option v-for="tenant in tenantOptions" :key="tenant.id" :value="tenant.id">
                {{ tenant.name }}
              </a-select-option>
              <a-select-option :value="UNKNOWN_TENANTS">归属未知</a-select-option>
            </a-select>
            <a-range-picker
              v-model:value="filterForm.dateRange"
              style="width: 260px"
              value-format="YYYY-MM-DD"
            />
            <a-input
              v-model:value="filterForm.username"
              placeholder="账号名"
              style="width: 150px"
              allowClear
            />
            <template v-if="activeTab === 'login'">
              <a-input
                v-model:value="filterForm.ip"
                placeholder="IP 地址"
                style="width: 150px"
                allowClear
              />
              <a-select
                v-model:value="filterForm.status"
                placeholder="结果"
                style="width: 120px"
                allowClear
              >
                <a-select-option value="success">成功</a-select-option>
                <a-select-option value="failed">失败</a-select-option>
              </a-select>
            </template>
          </template>
          <span v-if="tenantsReadFailed && activeTab !== 'guards'" class="tenant-list-failed">
            客户名单读失败：只认「全部客户」和「归属未知」两档
            <a-button type="link" size="small" @click="fetchTenants">重试</a-button>
          </span>

          <template #actions>
            <a-space>
              <a-button type="primary" :loading="currentTable.loading" :disabled="currentTable.loading" @click="handleSearch">
                <template #icon><SearchOutlined /></template>
                查询
              </a-button>
              <a-button @click="handleReset">
                <template #icon><ReloadOutlined /></template>
                重置
              </a-button>
            </a-space>
          </template>
        </filter-bar>

        <div v-if="activeTab === 'login'" class="security-table">
          <DataTable
            :scroll="{ x: 'max-content' }"
            :columns="loginColumns"
            :data-source="loginTable.records"
            :pagination="loginPagination"
            :loading="loginTable.loading"
            row-key="id"
            @change="onLoginTableChange"
          >
            <!--
              这一格没行的那一句只认后端（M-P110 判据 5）：这一屏是按客户筛的，空表最容易读成
              「这一家没登录过」，而它同时可能是点了一个认不出来的客户号，或者是那一页翻过了头。
              这一屏两口全只读，没有新建动作，所以不给空态摆新建按钮。
            -->
            <template #emptyText>
              <empty-list-hint
                :loading="loginTable.loading"
                :read-failed="loginTable.readFailed"
                :retry="() => fetchTab('login')"
                :empty-line="loginTable.emptyLine"
                :empty-reason="loginTable.emptyReason"
              />
            </template>
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'status'">
                <a-tag :color="record.status === 'success' ? 'success' : 'error'">
                  {{ record.status === 'success' ? '成功' : '失败' }}
                </a-tag>
              </template>
              <template v-if="column.key === 'failReason'">
                {{ record.failReason || '-' }}
              </template>
              <template v-if="column.key === 'createTime'">
                {{ formatDateTime(record.createTime) }}
              </template>
              <template v-if="column.key === 'userAgent'">
                <a-tooltip :title="record.userAgent">
                  <span class="user-agent">{{ record.userAgent || '-' }}</span>
                </a-tooltip>
              </template>
            </template>
          </DataTable>
        </div>

        <div v-else-if="activeTab === 'switch'" class="security-table">
          <DataTable
            :scroll="{ x: 'max-content' }"
            :columns="switchColumns"
            :data-source="switchTable.records"
            :pagination="switchPagination"
            :loading="switchTable.loading"
            row-key="id"
            @change="onSwitchTableChange"
          >
            <template #emptyText>
              <empty-list-hint
                :loading="switchTable.loading"
                :read-failed="switchTable.readFailed"
                :retry="() => fetchTab('switch')"
                :empty-line="switchTable.emptyLine"
                :empty-reason="switchTable.emptyReason"
              />
            </template>
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'createdAt'">
                {{ formatDateTime(record.createdAt) }}
              </template>
              <template v-if="column.key === 'userAgent'">
                <a-tooltip :title="record.userAgent">
                  <span class="user-agent">{{ record.userAgent || '-' }}</span>
                </a-tooltip>
              </template>
            </template>
          </DataTable>
        </div>

        <div v-else class="security-table">
          <DataTable
            :scroll="{ x: 'max-content' }"
            :columns="guardColumns"
            :data-source="guardsTable.records"
            :pagination="guardsPagination"
            :loading="guardsTable.loading"
            row-key="id"
            @change="onGuardsTableChange"
          >
            <template #emptyText>
              <empty-list-hint
                :loading="guardsTable.loading"
                :read-failed="guardsTable.readFailed"
                :retry="() => fetchTab('guards')"
                :empty-line="guardsTable.emptyLine"
                :empty-reason="guardsTable.emptyReason"
              />
            </template>
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'guardType'">
                <a-tag>{{ guardTypeLabel(record.guardType) }}</a-tag>
              </template>
              <template v-if="column.key === 'lastFailAt'">
                {{ record.lastFailAt ? formatDateTime(record.lastFailAt) : '-' }}
              </template>
              <template v-if="column.key === 'lockedUntil'">
                <template v-if="isLocked(record)">
                  <a-tag color="error">锁定中</a-tag>
                  {{ formatDateTime(record.lockedUntil) }}
                </template>
                <span v-else>-</span>
              </template>
              <template v-if="column.key === 'actions'">
                <a-popconfirm
                  title="确认手动解锁？该账号 / IP 的失败计数与锁定会立即清除。"
                  ok-text="解锁"
                  @confirm="handleUnlock(record)"
                >
                  <a-button type="link" size="small">解锁</a-button>
                </a-popconfirm>
              </template>
            </template>
          </DataTable>
        </div>
      </div>
    </UiCard>

    <!-- 完整登录历史与设备信息：右侧玻璃抽屉（玻璃只在这一层），内容来自「登录记录」当前已读到的那一页 -->
    <UiDrawer
      v-model:open="historyOpen"
      title="登录历史与设备信息"
      :subtitle="historySubtitle"
      :width="460"
    >
      <div class="history">
        <p class="history__note">
          这一层只列「登录记录」当前已经读到的 {{ loginTable.records.length }} 条（第 {{ loginTable.current }} 页，每页
          {{ loginTable.pageSize }} 条）；更早的登录留痕用筛选与翻页查看。
        </p>
        <ul v-if="loginTable.records.length" class="history__list">
          <li v-for="item in loginTable.records" :key="item.id" class="history-item">
            <div class="history-item__head">
              <span
                class="session-item__dot"
                :class="{ 'is-risk': item.status !== 'success' }"
                aria-hidden="true"
              ></span>
              <strong class="history-item__time">{{ formatDateTime(item.createTime) }}</strong>
              <span
                class="history-item__result"
                :class="{ 'is-risk': item.status !== 'success' }"
              >{{ item.status === 'success' ? '成功' : '失败' }}</span>
            </div>
            <dl class="history-item__list">
              <div class="history-item__row">
                <dt>账号</dt>
                <dd>{{ item.username || '-' }}</dd>
              </div>
              <div class="history-item__row">
                <dt>归属</dt>
                <dd>{{ item.tenantLabel || '-' }}</dd>
              </div>
              <div class="history-item__row">
                <dt>IP 地址</dt>
                <dd>{{ item.loginIp || '-' }}</dd>
              </div>
              <div class="history-item__row">
                <dt>失败原因</dt>
                <dd>{{ item.failReason || '-' }}</dd>
              </div>
              <div class="history-item__row">
                <dt>浏览器/设备</dt>
                <dd>{{ item.userAgent || '-' }}</dd>
              </div>
            </dl>
          </li>
        </ul>
        <p v-else class="history__blank">这一档还没有读到登录留痕；先在「登录记录」标签里点一次查询。</p>
      </div>
      <template #footer>
        <a-button @click="historyOpen = false">关闭</a-button>
      </template>
    </UiDrawer>

    <!-- 改密用居中 Sheet：弹入 + 提交按钮加载态 + 校验失败文字淡入 -->
    <UiSheet
      v-model:open="passwordSheetOpen"
      title="修改登录密码"
      :width="440"
      confirm-text="确认修改"
      cancel-text="取消"
      :loading="changingPassword"
      @confirm="submitPasswordChange"
      @cancel="onPasswordSheetCancel"
    >
      <div class="pwd-form">
        <p class="pwd-form__hint">
          改的是当前登录账号本人的密码；改密成功后旧令牌作废，需要重新登录。
        </p>
        <label class="pwd-field">
          <span class="pwd-field__label">当前密码</span>
          <a-input-password
            v-model:value="passwordForm.oldPassword"
            placeholder="请输入当前密码"
            autocomplete="current-password"
          />
        </label>
        <label class="pwd-field">
          <span class="pwd-field__label">新密码</span>
          <a-input-password
            v-model:value="passwordForm.newPassword"
            placeholder="请输入新密码"
            autocomplete="new-password"
          />
          <span class="pwd-field__extra">{{ PASSWORD_RULE_HINT }}</span>
        </label>
        <label class="pwd-field">
          <span class="pwd-field__label">确认新密码</span>
          <a-input-password
            v-model:value="passwordForm.confirmPassword"
            placeholder="请再次输入新密码"
            autocomplete="new-password"
          />
        </label>
      </div>
      <transition name="pwd-err" appear>
        <p v-if="pwdError" class="pwd-error" role="alert">{{ pwdError }}</p>
      </transition>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import type { TablePaginationConfig } from 'ant-design-vue'
import {
  ReloadOutlined,
  SearchOutlined,
  SafetyOutlined,
  SafetyCertificateOutlined,
  SwapOutlined,
  LockOutlined,
  DesktopOutlined
} from '@ant-design/icons-vue'
import { adminApi, tenantApi } from '../../api/workspace'
import { authApi } from '../../api/auth'
import { describeHttpError } from '../../api/http'
import { formatDateTime } from '../../utils/format'
import EmptyListHint from '../../components/EmptyListHint.vue'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiDrawer, UiSheet } from '../../components/ui'
import { useAuthStore } from '../../stores/auth'
import { useTenantReadGuard } from '../../utils/latestRead'
import {
  PASSWORD_RULE_HINT,
  PASSWORD_SAME_AS_OLD_MESSAGE,
  validatePasswordPolicy
} from '../../utils/passwordPolicy'
import {
  JUMP_BACK_NOTICE,
  asEmptyReason,
  shouldJumpBackToFirstPage,
  type EmptyReason
} from '../../utils/emptyPage'
import type {
  AccountSecurityTenantScope,
  LoginGuard,
  LoginLog,
  Tenant,
  TenantSwitchLog
} from '../../types/workspace'

/**
 * 超管专用的「账号安全」（M-P110 拍板 Q-1：一个菜单项，页内多标签）。
 *
 * 「登录记录」与「超管进客户视角」两张表只读留痕；「登录风控」列出账号 / IP 维度的失败计数与锁定，
 * 允许超管手工解锁。强制下线入口放在用户管理 / 平台账号列表的操作列。
 * 「超管进客户视角」那一格的话术钉死成「超级管理员进过哪一家」——库里写这一张表的只有超管一个账号。
 */

const route = useRoute()
const router = useRouter()

const VALID_TABS = ['login', 'switch', 'guards'] as const
type TabKey = (typeof VALID_TABS)[number]

const tabFromQuery = (value: unknown): TabKey =>
  VALID_TABS.includes(value as TabKey) ? (value as TabKey) : 'login'
const activeTab = ref<TabKey>(tabFromQuery(route.query.tab))

/** 屏内下拉的三档（拍板 Q-2）用两个不可能撞车的号当档位值，剩下真号就是「某一家」 */
const ALL_TENANTS = -1
const UNKNOWN_TENANTS = -2

const filterForm = reactive({
  tenantOption: ALL_TENANTS as number,
  dateRange: [] as string[],
  username: '',
  ip: '',
  status: undefined as string | undefined,
  guardType: undefined as string | undefined
})

const tenantOptions = ref<Tenant[]>([])
const tenantsLoading = ref(false)
const tenantsReadFailed = ref(false)

interface TabState {
  records: Array<LoginLog & TenantSwitchLog & LoginGuard>
  total: number
  current: number
  pageSize: number
  loading: boolean
  emptyLine: string
  emptyReason: EmptyReason
  readFailed: string
}

const newTabState = (): TabState => ({
  records: [],
  total: 0,
  current: 1,
  pageSize: 20,
  loading: false,
  emptyLine: '',
  emptyReason: null,
  readFailed: ''
})

const loginTable = reactive<TabState>(newTabState())
const switchTable = reactive<TabState>(newTabState())
const guardsTable = reactive<TabState>(newTabState())

const currentTable = computed(() => {
  if (activeTab.value === 'login') return loginTable
  if (activeTab.value === 'switch') return switchTable
  return guardsTable
})

const loginPagination = computed(() => toPagination(loginTable))
const switchPagination = computed(() => toPagination(switchTable))
const guardsPagination = computed(() => toPagination(guardsTable))

function toPagination(table: TabState): TablePaginationConfig {
  return {
    current: table.current,
    pageSize: table.pageSize,
    total: table.total,
    showSizeChanger: true,
    showQuickJumper: true,
    showTotal: (total: number) => `共 ${total} 条`
  }
}

const loginColumns = [
  { title: '时间', dataIndex: 'createTime', key: 'createTime', width: 180 },
  { title: '账号', dataIndex: 'username', key: 'username', width: 140 },
  { title: '归属', dataIndex: 'tenantLabel', key: 'tenantLabel', width: 180 },
  { title: '结果', key: 'status', dataIndex: 'status', width: 90 },
  { title: '失败原因', key: 'failReason', dataIndex: 'failReason', width: 200 },
  { title: 'IP 地址', dataIndex: 'loginIp', key: 'loginIp', width: 140 },
  { title: '浏览器/设备', key: 'userAgent', dataIndex: 'userAgent', width: 240 }
]

// 库里那张表还有一列 `login_type`，现测恒为 `web`（写入口只落这一个值），念出来只会占一格
const switchColumns = [
  { title: '时间', dataIndex: 'createdAt', key: 'createdAt', width: 180 },
  { title: '账号', dataIndex: 'username', key: 'username', width: 140 },
  { title: '出发的那一家', dataIndex: 'fromTenantLabel', key: 'fromTenantLabel', width: 200 },
  { title: '进的那一家', dataIndex: 'toTenantLabel', key: 'toTenantLabel', width: 200 },
  { title: 'IP 地址', dataIndex: 'ipAddress', key: 'ipAddress', width: 140 },
  { title: '浏览器/设备', key: 'userAgent', dataIndex: 'userAgent', width: 240 }
]

const guardColumns = [
  { title: '类型', dataIndex: 'guardType', key: 'guardType', width: 110 },
  { title: '对象（账号 / IP）', dataIndex: 'guardKey', key: 'guardKey', width: 220 },
  { title: '失败次数', dataIndex: 'failCount', key: 'failCount', width: 100 },
  { title: '最近失败', dataIndex: 'lastFailAt', key: 'lastFailAt', width: 180 },
  { title: '锁定至', dataIndex: 'lockedUntil', key: 'lockedUntil', width: 220 },
  { title: '操作', key: 'actions', width: 100 }
]

const GUARD_TYPE_LABELS: Record<string, string> = {
  ACCOUNT: '账号',
  IP: 'IP 锁定',
  IP_RATE: 'IP 限流'
}

function guardTypeLabel(type?: string) {
  return type ? GUARD_TYPE_LABELS[type] || type : '-'
}

function isLocked(record: any) {
  if (!record?.lockedUntil) return false
  return new Date(record.lockedUntil).getTime() > Date.now()
}

async function handleUnlock(record: any) {
  try {
    await adminApi.accountSecurity.unlockLoginGuard({
      guardType: record.guardType,
      guardKey: record.guardKey
    })
    message.success('已解锁')
    await fetchTab('guards')
  } catch (error) {
    message.error(`解锁失败：${describeHttpError(error)}`)
  }
}

// ── 以下是分组卡 / 抽屉 / 改密 Sheet 的展示层状态：不改变任何请求口径与业务动作 ──

/** 分组卡里的「最近登录会话」：只拿「登录记录」这一档已经读到的前 3 条，不另发接口 */
const recentSessions = computed(() => loginTable.records.slice(0, 3))

/** 最近会话为空时的说明：按当前实际状态说，不留一句会撒谎的固定话术 */
const sessionBlankText = computed(() => {
  if (activeTab.value !== 'login') return '切到「登录记录」这一档后，这里显示最近 3 条登录留痕。'
  if (loginTable.loading) return '正在读最近登录留痕…'
  if (loginTable.readFailed) return `这一发读失败：${loginTable.readFailed}`
  return '这一档还没有读到登录留痕；换个客户档位或放宽筛选再查。'
})

/** 风险点只从已经读到的数据里算：锁定的风控对象 + 失败的登录留痕，没有就整行不摆 */
const riskItems = computed<Array<{ key: string; text: string }>>(() => {
  const items: Array<{ key: string; text: string }> = []
  const lockedCount = guardsTable.records.filter((record) => isLocked(record)).length
  if (lockedCount > 0) {
    items.push({
      key: 'guards',
      text: `登录风控里还有 ${lockedCount} 个账号 / IP 处于锁定中，到「登录风控」标签可以手动解锁。`
    })
  }
  const failedCount = loginTable.records.filter((record) => record.status && record.status !== 'success').length
  if (failedCount > 0) {
    items.push({
      key: 'login',
      text: `已读到的登录留痕里有 ${failedCount} 条失败，到「登录记录」按结果筛「失败」逐条看。`
    })
  }
  return items
})

// 完整登录历史与设备信息抽屉
const historyOpen = ref(false)
const historySubtitle = computed(
  () => `「登录记录」第 ${loginTable.current} 页 · 已读到 ${loginTable.records.length} 条`
)

function openHistoryDrawer() {
  historyOpen.value = true
}

// 改密居中 Sheet
const passwordSheetOpen = ref(false)
const changingPassword = ref(false)
const pwdError = ref('')
const passwordForm = reactive({
  oldPassword: '',
  newPassword: '',
  confirmPassword: ''
})

function resetPasswordForm() {
  passwordForm.oldPassword = ''
  passwordForm.newPassword = ''
  passwordForm.confirmPassword = ''
}

function openPasswordSheet() {
  pwdError.value = ''
  resetPasswordForm()
  passwordSheetOpen.value = true
}

function onPasswordSheetCancel() {
  pwdError.value = ''
}

// 登录态只在真点提交那一刻才读，不在 setup 里依赖 pinia
function currentUsername() {
  try {
    return useAuthStore().user?.username || ''
  } catch {
    return ''
  }
}

async function submitPasswordChange() {
  if (changingPassword.value) return
  pwdError.value = ''
  if (!passwordForm.oldPassword || !passwordForm.newPassword || !passwordForm.confirmPassword) {
    pwdError.value = '请填写完整密码信息'
    return
  }
  if (passwordForm.newPassword !== passwordForm.confirmPassword) {
    pwdError.value = '两次输入的新密码不一致'
    return
  }
  const policyError = validatePasswordPolicy(passwordForm.newPassword, currentUsername())
  if (policyError) {
    pwdError.value = policyError
    return
  }
  if (passwordForm.newPassword === passwordForm.oldPassword) {
    pwdError.value = PASSWORD_SAME_AS_OLD_MESSAGE
    return
  }
  changingPassword.value = true
  try {
    await authApi.changePassword({
      oldPassword: passwordForm.oldPassword,
      newPassword: passwordForm.newPassword,
      confirmPassword: passwordForm.confirmPassword
    })
    resetPasswordForm()
    passwordSheetOpen.value = false
    // 改密后后端已吊销旧令牌：清理本地登录态并回到登录页重新登录（与个人中心同一口径）
    message.success('密码修改成功，请重新登录')
    try {
      useAuthStore().clearSession()
    } catch {
      // 没有装 pinia 的环境（单测）没有登录态可清，忽略
    }
    router.replace('/login')
  } catch (error: any) {
    pwdError.value = error?.message || '密码修改失败'
  } finally {
    changingPassword.value = false
  }
}

/**
 * 「只认最后一发」闸用的那一格：客户档位换成可比较的号（全部 -1、未知 -2、某一家用它的号）。
 * 切 tab 不进这里——两个 tab 各有各的通道，各自的翻页互不打断。
 */
const scopeToken = computed(() => filterForm.tenantOption)
const latestRead = useTenantReadGuard(scopeToken)

const scopeOf = (option: number): { tenantScope: AccountSecurityTenantScope; tenantId?: number } => {
  if (option === ALL_TENANTS) {
    return { tenantScope: 'all' }
  }
  if (option === UNKNOWN_TENANTS) {
    return { tenantScope: 'unknown' }
  }
  return { tenantScope: 'known', tenantId: option }
}

const tableOf = (kind: TabKey) => {
  if (kind === 'login') return loginTable
  if (kind === 'switch') return switchTable
  return guardsTable
}

/**
 * 读某一个 tab 的第一页起的那一发。
 *
 * 返回「这一发有没有真落到界面」：翻过头那一档要原地再读一发，读完由那一句决定要不要提示，
 * 中途被更新的档位作废掉的那一发不能算数——否则旧档位的「已翻回第一页」会在新档位上冒出来。
 */
const fetchTab = async (kind: TabKey): Promise<boolean> => {
  const table = tableOf(kind)
  const ticket = latestRead.begin(kind)
  table.loading = true
  table.emptyLine = ''
  table.emptyReason = null
  table.readFailed = ''
  try {
    let result: any
    if (kind === 'guards') {
      const params: Record<string, unknown> = {
        page: table.current,
        size: table.pageSize
      }
      if (filterForm.guardType) {
        params.guardType = filterForm.guardType
      }
      if (filterForm.username) {
        params.keyword = filterForm.username
      }
      result = await adminApi.accountSecurity.loginGuards(params as any)
    } else {
      const params: Record<string, unknown> = {
        page: table.current,
        size: table.pageSize,
        ...scopeOf(filterForm.tenantOption)
      }
      if (filterForm.username) {
        params.username = filterForm.username
      }
      if (filterForm.dateRange && filterForm.dateRange.length === 2) {
        params.startDate = filterForm.dateRange[0]
        params.endDate = filterForm.dateRange[1]
      }
      if (kind === 'login' && filterForm.status) {
        params.status = filterForm.status
      }
      if (kind === 'login' && filterForm.ip.trim()) {
        params.ip = filterForm.ip.trim()
      }
      result = (kind === 'login'
        ? await adminApi.accountSecurity.loginLogs(params as any)
        : await adminApi.accountSecurity.tenantSwitchLogs(params as any)) as any
    }

    if (!latestRead.isCurrent(ticket)) {
      return false
    }
    table.records = result.records || []
    table.total = result.total || 0
    table.emptyLine = result.emptyLine || ''
    table.emptyReason = asEmptyReason(result.emptyReason)
    if (shouldJumpBackToFirstPage(table.emptyReason, table.current)) {
      table.current = 1
      const jumped = await fetchTab(kind)
      if (jumped) {
        message.info(JUMP_BACK_NOTICE)
      }
      return jumped
    }
    return true
  } catch (error: any) {
    if (!latestRead.isCurrent(ticket)) {
      return false
    }
    table.readFailed = describeHttpError(error)
    return true
  } finally {
    if (latestRead.isCurrent(ticket)) {
      table.loading = false
    }
  }
}

const fetchTenants = async () => {
  tenantsLoading.value = true
  tenantsReadFailed.value = false
  try {
    const result = await tenantApi.list() as any
    tenantOptions.value = Array.isArray(result) ? result : []
  } catch (error: any) {
    // 名单读不到时不许把「某一家的号」当成已选中的档位继续发；退回只有两档可选，界面明说
    tenantsReadFailed.value = true
    tenantOptions.value = []
    if (filterForm.tenantOption !== ALL_TENANTS && filterForm.tenantOption !== UNKNOWN_TENANTS) {
      filterForm.tenantOption = ALL_TENANTS
    }
  } finally {
    tenantsLoading.value = false
  }
}

const handleSearch = () => {
  currentTable.value.current = 1
  fetchTab(activeTab.value)
}

const handleReset = () => {
  filterForm.tenantOption = ALL_TENANTS
  filterForm.dateRange = []
  filterForm.username = ''
  filterForm.ip = ''
  filterForm.status = undefined
  filterForm.guardType = undefined
  currentTable.value.current = 1
  fetchTab(activeTab.value)
}

const handleTableChange = (kind: TabKey, pag: TablePaginationConfig) => {
  const table = tableOf(kind)
  table.current = pag.current ?? 1
  table.pageSize = pag.pageSize ?? table.pageSize
  fetchTab(kind)
}

// 模板里的内联箭头函数参数会被 vue-tsc 判成隐式 any，所以两个标签各挂一个具名处理器
const onLoginTableChange = (pag: TablePaginationConfig) => handleTableChange('login', pag)
const onSwitchTableChange = (pag: TablePaginationConfig) => handleTableChange('switch', pag)
const onGuardsTableChange = (pag: TablePaginationConfig) => handleTableChange('guards', pag)

const onTabChange = (key: string | number) => {
  const next = tabFromQuery(key)
  activeTab.value = next
  router.replace({ query: { ...route.query, tab: next } })
  fetchTab(next)
}

// 换客户档位：两张客户维度的读数都不作数了，各回到第一页重读（登录风控不受客户档位影响）
watch(
  () => filterForm.tenantOption,
  () => {
    loginTable.current = 1
    switchTable.current = 1
    if (activeTab.value !== 'guards') {
      fetchTab(activeTab.value)
    }
  }
)

onMounted(() => {
  fetchTenants()
  fetchTab(activeTab.value)
})
</script>

<style scoped lang="less">
.account-security {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);

  :deep(.page-title) {
    margin-bottom: 0;
  }

  .user-agent {
    display: inline-block;
    max-width: 220px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: bottom;
  }

  .tenant-list-failed {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

/* ── 分组卡（纯白不透明）：登录密码 / 最近登录会话 / 两步验证 / 风险点 ── */
.security-card {
  min-width: 0;
  padding: 2px 18px;
}

.security-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px 16px;
  padding: 14px 0;

  & + & {
    border-top: 1px solid var(--ui-hairline);
  }

  &--top {
    align-items: flex-start;
  }

  &__main {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  &__title {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
  }

  &__desc {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__action {
    flex: none;
    border-radius: var(--ui-radius-btn);
  }

  &__state {
    flex: none;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    white-space: nowrap;
  }
}

/* 最近登录会话（前 3 条）：行内一行字，不占块 */
.session-list {
  display: flex;
  flex-direction: column;
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
}

.session-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  font-variant-numeric: tabular-nums;
  border-top: 1px solid var(--ui-hairline);

  &:first-child {
    border-top: 0;
  }

  &__dot {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--ui-green-text);
  }

  &__time {
    flex: none;
    color: var(--ui-label);
  }

  &__account {
    flex: none;
    color: var(--ui-label);
    font-weight: 500;
  }

  &__tenant {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__ip {
    flex: none;
  }

  &__result {
    flex: none;
    color: var(--ui-green-text);
  }
}

/* 风险项：橙色文字点（失败 / 锁定），不做色块 */
.session-item.is-risk .session-item__dot,
.session-item__dot.is-risk {
  background: var(--ui-orange-text);
}

.session-item.is-risk .session-item__result {
  color: var(--ui-orange-text);
}

.session-blank {
  margin: 4px 0 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.risk-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin: 2px 0 0;
  padding: 0;
  list-style: none;
}

.risk-item {
  display: flex;
  align-items: baseline;
  gap: 7px;
  color: var(--ui-orange-text);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);

  &__dot {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--ui-orange-text);
    transform: translateY(-1px);
  }

  &__text {
    word-break: break-word;
  }
}

/* ── 纯白内容卡：标签 + 筛选 + 留痕表 ── */
.security-panel-card {
  min-width: 0;
  overflow: hidden;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 12px 16px;
  border-bottom: 1px solid var(--ui-hairline);

  &__text {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }
}

.panel-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  letter-spacing: -0.015em;
}

.panel-sub {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.security-panel {
  min-width: 0;
  padding: 0 16px 16px;

  :deep(.ant-tabs-nav) {
    margin-bottom: 12px;
  }

  :deep(.ant-tabs-tab) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-body);
  }

  :deep(.ant-tabs-tab-active .ant-tabs-tab-btn) {
    color: var(--ui-accent-text);
  }

  :deep(.ant-tabs-ink-bar) {
    background: var(--ui-accent);
  }

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

/* 筛选口径说明：多行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0 0 12px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 换标签时整块淡入重放（只做视觉，不动任何请求口径） */
.security-table {
  min-width: 0;
  animation: security-table-in var(--ui-dur-popover) ease both;

  :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-surface);
    border-radius: 0;
  }

  :deep(.ant-table-thead > tr > th) {
    padding: 9px 12px;
    color: var(--ui-label-2) !important;
    font-size: var(--ui-font-caption);
    font-weight: 600;
    background: var(--ui-surface-subtle) !important;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr > td) {
    height: var(--ui-row-height-compact);
    padding: 6px 12px;
    font-size: var(--ui-font-body);
    vertical-align: middle;
    border-bottom: 1px solid var(--ui-hairline);
    transition: background var(--ui-dur-fast) ease;
  }

  :deep(.ant-table-tbody > tr:hover > td) {
    background: var(--ui-fill-hover) !important;
  }

  :deep(.ant-pagination) {
    padding: 0 12px;
  }
}

@keyframes security-table-in {
  from {
    opacity: 0;
    transform: translateY(3px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

/* ── 抽屉里的登录历史与设备信息（由本页模板渲染，作用域样式照常命中） ── */
.history {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;

  &__note {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__blank {
    margin: 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

.history-item {
  min-width: 0;
  padding: 10px 12px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);

  &__head {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__time {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  &__result {
    margin-left: auto;
    color: var(--ui-green-text);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);

    &.is-risk {
      color: var(--ui-orange-text);
    }
  }

  &__list {
    margin: 8px 0 0;
  }

  &__row {
    display: grid;
    grid-template-columns: 76px minmax(0, 1fr);
    gap: 10px;
    padding: 6px 0;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    border-top: 1px solid var(--ui-hairline);

    dt {
      color: var(--ui-label-3);
    }

    dd {
      margin: 0;
      color: var(--ui-label);
      word-break: break-all;
    }
  }
}

/* ── 改密 Sheet 里的表单：校验失败文字淡入（短暂、不阻塞操作） ── */
.pwd-form {
  display: flex;
  flex-direction: column;
  gap: 11px;
  min-width: 0;

  &__hint {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

.pwd-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;

  &__label {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__extra {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: var(--ui-font-caption-line);
  }
}

.pwd-error {
  margin: 0;
  color: var(--ui-danger-text);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.pwd-err-enter-active,
.pwd-err-leave-active {
  transition:
    opacity var(--ui-dur-fast) ease,
    transform var(--ui-dur-fast) var(--ui-ease-press);
}

.pwd-err-enter-from,
.pwd-err-leave-to {
  opacity: 0;
  transform: translateY(-2px);
}

@media (max-width: 720px) {
  .security-row {
    flex-wrap: wrap;
  }

  .session-item {
    flex-wrap: wrap;
    gap: 6px 10px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .security-table {
    animation: none;

    :deep(.ant-table-tbody > tr > td) {
      transition: none;
    }
  }

  .pwd-err-enter-active,
  .pwd-err-leave-active {
    transition: none;
  }
}
</style>
