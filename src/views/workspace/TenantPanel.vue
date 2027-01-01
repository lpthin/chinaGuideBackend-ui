<template>
  <div class="tenant-panel">
    <!-- 「这一页做什么」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle>
      <template #extra>
        <a-button type="primary" class="tenant-create-btn" @click="showCreateModal">
          <template #icon><PlusOutlined /></template>
          开通客户
        </a-button>
      </template>
    </PageTitle>

    <!-- 三张纯白指标卡 -->
    <div class="tenant-stats">
      <UiStatTile label="客户总数" :value="stats.totalTenants" tone="indigo">
        <template #icon><ApartmentOutlined /></template>
      </UiStatTile>
      <UiStatTile label="活跃客户" :value="stats.activeTenants" tone="green">
        <template #icon><CheckCircleOutlined /></template>
      </UiStatTile>
      <UiStatTile label="今日新增" :value="stats.newToday" tone="orange">
        <template #icon><RiseOutlined /></template>
      </UiStatTile>
    </div>

    <!-- 玻璃工具栏：搜索 + 状态分段 -->
    <div class="tenant-toolbar">
      <div class="tenant-toolbar__filters">
        <a-input-search
          v-model:value="searchText"
          class="tenant-search"
          placeholder="搜索客户名称"
          @search="handleSearch"
        />
        <UiSegmented
          v-model="statusFilter"
          :options="statusOptions"
          size="md"
          aria-label="客户状态"
          @change="loadData"
        />
      </div>
    </div>

    <!-- 客户列表：纯白内容卡，点击行打开右侧抽屉 -->
    <UiCard class="tenant-card" padding="none">
      <template #header>
        <div class="tenant-card__head">
          <div class="panel-title-group">
            <h3 class="panel-title">客户列表</h3>
            <p class="panel-sub">点击任意一行查看客户信息与快捷操作</p>
          </div>
          <span class="tenant-card__count">共 {{ pagination.total }} 条</span>
        </div>
      </template>

      <div class="tenant-table-wrap">
        <DataTable
          :scroll="{ x: 'max-content' }"
          :columns="columns"
          :data-source="tenantList"
          :loading="loading"
          :error="tenantsError"
          :retry="loadData"
          empty-line="还没有客户记录。"
          :pagination="pagination"
          row-key="id"
          :custom-row="tenantRow"
          @change="handleTableChange"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'name'">
              <div class="tenant-cell">
                <span class="tenant-avatar" aria-hidden="true">{{ tenantInitial(record.name) }}</span>
                <span class="tenant-cell__name">{{ record.name }}</span>
              </div>
            </template>
            <template v-if="column.key === 'status'">
              <a-tag :color="getStatusColor(record.status)">
                {{ getStatusText(record.status) }}
              </a-tag>
            </template>
            <template v-if="column.key === 'deliveryState'">
              <!-- 这一栏的中文只念后端那份词表（后端实体上派生的 deliveryStateLabel），界面不再抄一遍 -->
              <a-tag :color="record.deliveryState === 'delivered' ? 'green' : 'orange'">
                {{ record.deliveryStateLabel || record.deliveryState || '后端没回这一栏' }}
              </a-tag>
            </template>
            <template v-if="column.key === 'action'">
              <a-space>
                <a-button type="link" size="small" @click.stop="viewDetail(record)">
                  详情
                </a-button>
                <a-button type="link" size="small" @click.stop="editTenant(record)">
                  编辑
                </a-button>
                <!-- 交棒出口：带着这一家的租户号去前采录入页（租户由地址预填，不用到那边再挑） -->
                <a-button type="link" size="small" @click.stop="goIntake(record.id)">
                  去录前采
                </a-button>
                <!--
                  M-P53 拍板：交付态（含退回未交付）只有超管能点。平台自己那家（id=1）后端冻着，
                  这里连把手都不摆——摆一个必定被拒的按钮等于让人白打一发。
                -->
                <a-button
                  v-if="authStore.isSuperAdmin && record.id !== PLATFORM_TENANT_ID"
                  type="link"
                  size="small"
                  @click.stop="openDeliveryModal(record)"
                >
                  改交付态
                </a-button>
                <a-button type="link" size="small" danger @click.stop="askDelete(record)">删除</a-button>
              </a-space>
            </template>
          </template>
        </DataTable>
      </div>
    </UiCard>

    <!-- 开通/编辑客户：右侧玻璃抽屉承载表单 -->
    <UiDrawer
      v-model:open="modalVisible"
      :title="isEdit ? '编辑客户' : '新建客户'"
      :width="440"
    >
      <a-form ref="formRef" :model="formData" :rules="formRules" layout="vertical" class="tenant-form">
        <a-form-item label="客户名称" name="name">
          <a-input v-model:value="formData.name" placeholder="请输入客户名称" @blur="suggestCodeFromName" />
        </a-form-item>
        <a-form-item
          label="客户代码"
          name="code"
          extra="小写字母、数字、连字符，2~50 位；它会同时作为交付站域名的前缀，建成之后改不了"
          :validate-status="codeCheck.validateStatus"
          :help="codeCheck.help"
        >
          <a-input
            v-model:value="formData.code"
            placeholder="留空则按名称自动建议，可改"
            :disabled="isEdit"
            @blur="checkTenantCode"
          />
        </a-form-item>
        <a-form-item label="联系邮箱" name="contactEmail">
          <a-input v-model:value="formData.contactEmail" placeholder="请输入联系邮箱" />
        </a-form-item>
        <a-form-item label="联系电话" name="contactPhone">
          <a-input v-model:value="formData.contactPhone" placeholder="请输入联系电话" />
        </a-form-item>
        <a-form-item label="官网" name="website">
          <a-input v-model:value="formData.website" placeholder="请输入官网地址" />
        </a-form-item>
        <a-form-item label="描述" name="description">
          <a-textarea
            v-model:value="formData.description"
            :rows="3"
            placeholder="请输入客户描述"
          />
        </a-form-item>
        <a-form-item
          v-if="!isEdit"
          label="站点语言方案"
          name="languagePlan"
          extra="决定开通时自动创建的那套默认站：默认语言不带语言前缀；启用第二种语言后会多一条 /en（或 /zh）路径。文章生成时自动翻译，页面需逐页点「翻译此页」。建好后也能在「站点清单」里改。"
        >
          <a-radio-group v-model:value="formData.languagePlan" button-style="solid" class="language-plan-group">
            <a-radio-button value="zh">中文站</a-radio-button>
            <a-radio-button value="en">英文站</a-radio-button>
            <a-radio-button value="zh-en">中英双语（中文为主）</a-radio-button>
            <a-radio-button value="en-zh">中英双语（英文为主）</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <template v-if="!isEdit">
          <a-form-item label="管理员账号" name="adminUsername" extra="留空则自动使用 客户代码_admin">
            <a-input v-model:value="formData.adminUsername" placeholder="例如 jingtian_admin" />
          </a-form-item>
          <a-form-item label="初始密码" name="adminPassword" :extra="PASSWORD_RULE_HINT + '；交付后请让客户尽快修改'">
            <a-input-password v-model:value="formData.adminPassword" placeholder="8-32 位，含字母和数字" autocomplete="new-password" />
          </a-form-item>
        </template>
      </a-form>
      <template #footer>
        <div class="tenant-drawer-foot">
          <a-button @click="modalVisible = false">取消</a-button>
          <a-button type="primary" @click="submitTenant">确定</a-button>
        </div>
      </template>
    </UiDrawer>

    <!-- 租户详情抽屉 -->
    <UiDrawer v-model:open="detailVisible" title="客户详情" :width="440">
      <div v-if="currentTenant" class="tenant-detail">
        <div class="detail-hero">
          <span class="detail-avatar" aria-hidden="true">{{ tenantInitial(currentTenant.name) }}</span>
          <div class="detail-hero__info">
            <strong class="detail-hero__name">{{ currentTenant.name }}</strong>
            <div class="detail-hero__tags">
              <a-tag :color="getStatusColor(currentTenant.status)">
                {{ getStatusText(currentTenant.status) }}
              </a-tag>
              <a-tag :color="currentTenant.deliveryState === 'delivered' ? 'green' : 'orange'">
                {{ currentTenant.deliveryStateLabel || currentTenant.deliveryState || '后端没回这一栏' }}
              </a-tag>
            </div>
          </div>
        </div>

        <dl class="detail-list">
          <div class="detail-item">
            <dt>客户名称</dt>
            <dd>{{ currentTenant.name }}</dd>
          </div>
          <div class="detail-item">
            <dt>客户编号</dt>
            <dd>{{ currentTenant.id }}</dd>
          </div>
          <div class="detail-item">
            <dt>客户代码</dt>
            <dd>{{ currentTenant.code }}</dd>
          </div>
          <div class="detail-item">
            <dt>联系邮箱</dt>
            <dd>{{ currentTenant.contactEmail }}</dd>
          </div>
          <div class="detail-item">
            <dt>联系电话</dt>
            <dd>{{ currentTenant.contactPhone }}</dd>
          </div>
          <div class="detail-item">
            <dt>官网</dt>
            <dd>{{ currentTenant.website || '-' }}</dd>
          </div>
          <div class="detail-item">
            <dt>创建时间</dt>
            <dd>{{ formatDateTime(currentTenant.createdAt) }}</dd>
          </div>
          <div class="detail-item">
            <dt>更新时间</dt>
            <dd>{{ formatDateTime(currentTenant.updatedAt) }}</dd>
          </div>
          <div class="detail-item detail-item--full">
            <dt>描述</dt>
            <dd>{{ currentTenant.description || '-' }}</dd>
          </div>
        </dl>
      </div>
      <UiEmpty v-else size="sm" title="还没有选中客户" description="在列表里点一行查看客户详情" />
      <template #footer>
        <template v-if="currentTenant">
          <a-button @click="editTenant(currentTenant)">编辑</a-button>
          <a-button @click="goIntake(currentTenant.id)">去录前采</a-button>
          <a-button
            v-if="authStore.isSuperAdmin && currentTenant.id !== PLATFORM_TENANT_ID"
            @click="openDeliveryModal(currentTenant)"
          >
            改交付态
          </a-button>
          <a-button danger @click="askDelete(currentTenant)">删除</a-button>
        </template>
      </template>
    </UiDrawer>

    <!-- 删除确认：居中玻璃 Sheet -->
    <UiSheet
      v-model:open="deleteSheetOpen"
      title="删除客户"
      confirm-text="删除"
      :loading="deletePending"
      @confirm="confirmDelete"
    >
      <p class="sheet-text">确定要删除该客户吗？</p>
      <p v-if="pendingDelete" class="sheet-note">
        即将删除：{{ pendingDelete.name }}（{{ pendingDelete.code }} · #{{ pendingDelete.id }}）
      </p>
      <p class="sheet-text">删除后该客户及其数据将无法恢复。</p>
    </UiSheet>

    <!--
      改交付态（M-P53 拍板「加一条只有超管能点的退回」）。
      四道闸后端才是出处，这一屏先把提交按钮按住：让人在点之前看见缺哪一格，而不是打一发吃一发红字。
      目标档位那一份名单读后端的 GET /admin/tenants/delivery-states，界面不自己列词表。
    -->
    <UiSheet
      v-model:open="deliveryVisible"
      title="改这一家的交付态"
      :width="520"
      confirm-text="确认改"
      :confirm-disabled="!deliveryFormReady"
      :loading="deliverySubmitting"
      @confirm="submitDeliveryState"
    >
      <template v-if="deliveryTarget">
        <a-alert type="warning" show-icon class="delivery-alert">
          <template #message>
            交付态只回答一个问题：这一家自己发起的 AI 消耗算不算在它头上。改它还会连带改掉每日自动产出跳过谁。
          </template>
        </a-alert>

        <p class="delivery-summary">
          这一家：<b>{{ deliveryTarget.name }}</b>（#{{ deliveryTarget.id }} · {{ deliveryTarget.code }}）·
          现在是 <b>{{ deliveryTarget.deliveryStateLabel || deliveryTarget.deliveryState || '后端没回这一栏' }}</b>
        </p>

        <a-form layout="vertical">
          <a-form-item label="改到哪一档">
            <a-select
              v-model:value="deliveryForm.state"
              :options="deliveryStateOptions"
              :loading="deliveryOptionsLoading"
              placeholder="选一档"
            />
            <p v-if="deliveryStateUnchanged" class="delivery-hint">
              这一家本来就是这一档：提交也不会写库，后端会回一句「没改」。
            </p>
          </a-form-item>

          <a-form-item label="逐字输入这一家的客户代码">
            <a-input
              v-model:value="deliveryForm.expectedCode"
              :placeholder="`最后一道闸：把 ${deliveryTarget.code} 逐字打进来`"
            />
            <p class="delivery-modal__hint delivery-hint">
              这一格拦的是「从一张过期的列表上点错行」：只有你打的这一串与库里那一行逐字相等，后端才动数据。
            </p>
          </a-form-item>

          <a-form-item label="为什么改（必填，这一句会落进审计）">
            <a-textarea
              v-model:value="deliveryForm.reason"
              :rows="2"
              :maxlength="500"
              show-count
              placeholder="写清是谁要求、为哪件事改；事后只有这一句能分出误点与有意"
            />
          </a-form-item>

          <a-form-item label="确认词">
            <a-input
              v-model:value="deliveryForm.confirm"
              :placeholder="`打 ${DELIVERY_STATE_CONFIRM_TOKEN}`"
            />
            <p class="delivery-modal__hint delivery-hint">这一串要逐字打对，少一个字后端就当没收到确认。</p>
          </a-form-item>
        </a-form>
      </template>
    </UiSheet>

  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, h, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import {
  ApartmentOutlined,
  CheckCircleOutlined,
  RiseOutlined,
  PlusOutlined,
} from '@ant-design/icons-vue'
import DataTable from '../../components/DataTable.vue'
import type { TableProps, FormInstance } from 'ant-design-vue'
import http, { describeHttpError } from '@/api/http'
import { formatDateTime } from '@/utils/format'
import { PASSWORD_RULE_HINT, validatePasswordPolicy } from '@/utils/passwordPolicy'
import { createSubmitGuard } from '@/utils/submitGuard'
import { useAuthStore } from '@/stores/auth'
import {
  CODE_FORMAT_PATTERN,
  describeTenantCodeCheck,
  type TenantCodeCheckState,
} from './tenantCodeCheck'
import { suggestTenantCodeFromName } from './tenantCodeSuggest'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiStatTile, UiSegmented, UiSheet, UiDrawer, UiEmpty } from '../../components/ui'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

interface Tenant {
  id: number
  name: string
  code: string
  status: number
  planId: number
  contactEmail: string
  contactPhone: string
  website: string
  description: string
  createdAt: string
  updatedAt: string
  /**
   * 交付态原码（`presale` / `delivered`）。老后端不回这一格时它是 undefined，
   * 界面那句「后端没回这一栏」就是给这种情况摆的，不替它猜一档。
   */
  deliveryState?: string | null
  /** 交付态的中文：后端实体上从唯一词表派生出来的那一句，界面不许自己再抄一份 */
  deliveryStateLabel?: string | null
}

const loading = ref(false)
const router = useRouter()
const authStore = useAuthStore()

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()
const searchText = ref('')
const statusFilter = ref('all')
const modalVisible = ref(false)
// UiDrawer 关闭即卸载内容：上一次打开时红掉的那一栏会跟着下一次开抽屉一起来，
// 而表单值已被换成别一家的数据，红字念的内容与格子里的值不再相干
const formRef = ref<FormInstance>()
const detailVisible = ref(false)
const isEdit = ref(false)
const currentTenant = ref<Tenant | null>(null)
const editingId = ref<number | null>(null)

/** 平台自己那家：后端把它的交付态冻住了（改它会连带改掉平台那批外呼的计费归属），界面连把手都不摆 */
const PLATFORM_TENANT_ID = 1

/**
 * 写口要求的确认词。出处是后端 `TenantDeliveryStateService.CONFIRM_TOKEN`——它是协议常量、不是中文话术，
 * 所以这里照抄一份；打错时那一发会被后端原样念回该带哪一串。
 */
const DELIVERY_STATE_CONFIRM_TOKEN = 'SET-TENANT-DELIVERY-STATE'

interface DeliveryStateReceipt {
  tenantId: number
  code: string
  fromState?: string | null
  toState?: string | null
  fromLabel?: string | null
  toLabel?: string | null
  changed: boolean
  consequences?: string[] | null
  reason?: string | null
}

const deliveryVisible = ref(false)
const deliverySubmitting = ref(false)
const deliveryOptionsLoading = ref(false)
const deliveryTarget = ref<Tenant | null>(null)
/** 下拉那一份名单读后端的 `/admin/tenants/delivery-states`，界面不自己列词表 */
const deliveryStateOptions = ref<{ value: string; label: string }[]>([])
const deliveryForm = reactive({
  state: undefined as string | undefined,
  expectedCode: '',
  reason: '',
  confirm: '',
})

const deliveryStateUnchanged = computed(
  () => !!deliveryTarget.value && deliveryForm.state === deliveryTarget.value.deliveryState,
)

const deliveryFormReady = computed(() =>
  !!deliveryTarget.value
  && !!deliveryForm.state
  // 代码这一格按「逐字相等」才放行：后端还会拿库里那一行再比一次，这里只是先把明显不对的按住
  && deliveryForm.expectedCode.trim() === deliveryTarget.value.code
  && deliveryForm.reason.trim().length > 0
  && deliveryForm.confirm === DELIVERY_STATE_CONFIRM_TOKEN,
)

const stats = reactive({
  totalTenants: 0,
  activeTenants: 0,
  newToday: 0
})

const pagination = reactive({
  current: 1,
  pageSize: 10,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total: number) => `共 ${total} 条`
})

const statusOptions = [
  { label: '全部', value: 'all' },
  { label: '活跃', value: 'active' },
  { label: '暂停', value: 'paused' },
  { label: '注销', value: 'cancelled' },
]

const columns = [
  { title: '客户编号', dataIndex: 'id', key: 'id', width: 80 },
  { title: '客户名称', dataIndex: 'name', key: 'name', width: 150 },
  { title: '客户代码', dataIndex: 'code', key: 'code', width: 120 },
  { title: '联系邮箱', dataIndex: 'contactEmail', key: 'contactEmail', width: 180 },
  { title: '联系电话', dataIndex: 'contactPhone', key: 'contactPhone', width: 130 },
  { title: '状态', key: 'status', width: 80 },
  { title: '交付态', key: 'deliveryState', width: 260 },
  {
    title: '创建时间',
    dataIndex: 'createdAt',
    key: 'createdAt',
    width: 180,
    customRender: ({ text }: { text: string }) => formatDateTime(text)
  },
  // 多摆一格「改交付态」（只有超管看得见），250 会把它挤到换行
  { title: '操作', key: 'action', width: 330, fixed: 'right' }
]

const tenantList = ref<Tenant[]>([])
const tenantsError = ref<string | null>(null)

const formData = reactive({
  name: '',
  code: '',
  contactEmail: '',
  contactPhone: '',
  website: '',
  description: '',
  status: 1,
  adminUsername: '',
  adminPassword: '',
  /** 站点语言方案：只在新客户开通时生效，落到自动创建的默认站 */
  languagePlan: 'zh' as LanguagePlan,
})

type LanguagePlan = 'zh' | 'en' | 'zh-en' | 'en-zh'

/**
 * 语言方案 = （默认语言，启用语言）这一对站点字段。
 * 默认语言不带 URL 前缀，其余语言多一条 /<语言> 路径；判定与后端 PortalLocales 同一口径。
 */
const LANGUAGE_PLANS: Record<LanguagePlan, { defaultLocale: string; enabledLocales: string }> = {
  zh: { defaultLocale: 'zh-CN', enabledLocales: 'zh-CN' },
  en: { defaultLocale: 'en', enabledLocales: 'en' },
  'zh-en': { defaultLocale: 'zh-CN', enabledLocales: 'zh-CN,en' },
  'en-zh': { defaultLocale: 'en', enabledLocales: 'en,zh-CN' },
}

interface ProvisionedTenant {
  id: number
  name: string
  code: string
  planId: number
  adminUsername: string
  contactEmail: string
}

const formRules = {
  name: [
    { required: true, message: '请输入客户名称' },
    // 与 tenant.name VARCHAR(100) 同一把尺：超长在库里会炸 500，界面上先拦住
    { max: 100, message: '客户名称最多 100 个字符' },
  ],
  // whitespace: true 与后端 `!code.trim()` 那把空闸同一把尺：只敲空格的代码不许在界面显成「这栏过了」
  code: [{ required: true, whitespace: true, message: '请输入客户代码' }],
  contactEmail: [
    { required: true, message: '请输入联系邮箱' },
    { type: 'email', message: '邮箱格式不对，请填形如 name@example.com 的邮箱' },
    { max: 100, message: '联系邮箱最多 100 个字符' },
  ],
  contactPhone: [
    { pattern: /^[0-9+()\-\s]{6,20}$/, message: '电话请填 6~20 位号码，可带 +、括号、连字符与空格' },
  ],
  // 校验顺序按表单从上到下走：名称 → 代码 → 邮箱 → 密码；密码规则也在字段下说，
  // 不能像改前那样先弹一句「请设置管理员初始密码」，把上面的空栏全盖过去
  adminPassword: [
    { required: true, message: '请设置管理员初始密码' },
    {
      validator: (_rule: unknown, value: string) => {
        const username = (formData.adminUsername || '').trim() || `${(formData.code || '').trim()}_admin`
        const error = validatePasswordPolicy(value, username)
        return error ? Promise.reject(new Error(error)) : Promise.resolve()
      },
    },
  ],
}

/**
 * 代码查重那一格（M-P44 拍板①「加失焦就地查重」）。
 *
 * 说什么、不说什么全在 `tenantCodeCheck.ts` 那一份纯函数里，这里只管三件事：
 * 何时发问、把答案换成形状、以及<em>改一个字就把上一发的结论撤掉</em>——
 * 挂着「已被占用」念一个已经改过的代码，是最容易让人以为自己没打错的那种误导。
 */
const codeCheckState = ref<TenantCodeCheckState>('idle')
const codeCheckMessage = ref('')
let codeCheckSeq = 0

const codeCheck = computed(() => describeTenantCodeCheck(codeCheckState.value, codeCheckMessage.value))

watch(() => formData.code, () => {
  codeCheckSeq++
  codeCheckState.value = 'idle'
  codeCheckMessage.value = ''
})

const checkTenantCode = async () => {
  // 编辑态这一栏禁用、代码也改不动（建的时候就定死了），失焦再问一发是白打
  if (isEdit.value) return
  // 查的正是待会儿要提交的那一串字（不 trim）：判据要与后端那一发同一把尺，差一个空格就是两把尺
  const code = formData.code
  if (!code.trim()) {
    codeCheckState.value = 'idle'
    codeCheckMessage.value = ''
    return
  }
  if (!CODE_FORMAT_PATTERN.test(code)) {
    // 形状就不对的代码不必去问占用：那一发答的是「有没有被用过」，而这一串压根当不了域名
    codeCheckSeq++
    codeCheckState.value = 'invalid'
    codeCheckMessage.value = ''
    return
  }
  const seq = ++codeCheckSeq
  codeCheckState.value = 'checking'
  try {
    const reading = await http.get<{ available?: boolean; message?: string }>(
      '/admin/tenants/code-available', { params: { code } })
    if (seq !== codeCheckSeq) return
    if (typeof reading?.available !== 'boolean') {
      // 没回 available 不等于「可用」：这一档宁可念「没查到答复」，不替后端担保
      codeCheckState.value = 'unreachable'
      codeCheckMessage.value = '后端没有给出可用与否'
      return
    }
    codeCheckState.value = reading.available ? 'available' : 'taken'
    codeCheckMessage.value = reading.message ?? ''
  } catch (e) {
    if (seq !== codeCheckSeq) return
    codeCheckState.value = 'unreachable'
    codeCheckMessage.value = (e as Error)?.message ?? ''
  }
}

/**
 * 名称失焦时从名字里推一个<em>建议</em>代码（M-P45 拍板①「只加本地拼音库，不外呼」+ 拍板②「名称失焦、
 * 且代码格为空时才打」）。
 *
 * 四条纪律都在这里，一条都不在别处：
 * - 代码格里有<em>任何</em>字符就住手（比的是 `!== ''`，不是 trim 后非空）——一个空格也是人打的字，
 *   覆盖它等于替超管改了他已经写下的东西；
 * - 一次开弹窗最多打一发（`codeSuggestedOnce` 在真正动词典之前置位，推不出合格代码也不重试）；
 * - 全程本地：没有任何外呼、没有任何流水行，这一发在记账上和敲键盘同价；
 * - 填完之后照旧走查重那一发，建议值不享有「界面默认它可用」的待遇。
 */
const codeSuggestedOnce = ref(false)

const suggestCodeFromName = async () => {
  if (isEdit.value) return
  if (codeSuggestedOnce.value) return
  if (formData.code !== '') return
  if (!formData.name.trim()) return
  codeSuggestedOnce.value = true
  const suggested = await suggestTenantCodeFromName(formData.name)
  // 推不出合格代码（名字全是符号、或只剩一个字母）就留空，不往格子里填一个注定被格式闸拒掉的串
  if (!suggested) return
  formData.code = suggested
  // 改代码那条 watch 会把 seq 往前推一格并撤掉结论；不等它落地就去查，刚填的值会被自己的作废判据抹平
  await nextTick()
  await checkTenantCode()
}

const getStatusColor = (status: number) => {
  const colorMap: Record<number, string> = {
    1: 'success',
    2: 'warning',
    3: 'default'
  }
  return colorMap[status] || 'default'
}

const getStatusText = (status: number) => {
  const textMap: Record<number, string> = {
    1: '活跃',
    2: '暂停',
    3: '注销'
  }
  return textMap[status] || String(status)
}

const tenantInitial = (name: string) => {
  const text = String(name || '').trim()
  return text ? text.charAt(0).toUpperCase() : '客'
}

const loadData = async () => {
  loading.value = true
  tenantsError.value = null
  try {
    const data = await http.get<Tenant[]>('/admin/tenants')
    let filtered = data
    if (searchText.value) {
      filtered = filtered.filter(t => 
        t.name.toLowerCase().includes(searchText.value.toLowerCase())
      )
    }
    if (statusFilter.value !== 'all') {
      const statusMap: Record<string, number> = {
        active: 1,
        paused: 2,
        cancelled: 3
      }
      filtered = filtered.filter(t => t.status === statusMap[statusFilter.value])
    }
    const start = (pagination.current - 1) * pagination.pageSize
    const end = start + pagination.pageSize
    tenantList.value = filtered.slice(start, end)
    pagination.total = filtered.length
    
    stats.totalTenants = data.length
    stats.activeTenants = data.filter(t => t.status === 1).length
    stats.newToday = data.filter(t => {
      const created = new Date(t.createdAt)
      const today = new Date()
      return created.toDateString() === today.toDateString()
    }).length
  } catch (e) {
    tenantsError.value = (e as { message?: string })?.message || '加载客户列表失败'
  } finally {
    loading.value = false
  }
}

const handleSearch = () => {
  pagination.current = 1
  loadData()
}

const handleTableChange: TableProps['onChange'] = (pag) => {
  pagination.current = pag.current || 1
  pagination.pageSize = pag.pageSize || 10
  loadData()
}

const showCreateModal = () => {
  isEdit.value = false
  codeSuggestedOnce.value = false
  Object.assign(formData, {
    name: '',
    code: '',
    contactEmail: '',
    contactPhone: '',
    website: '',
    description: '',
    status: 1,
    adminUsername: '',
    adminPassword: '',
    languagePlan: 'zh',
  })
  modalVisible.value = true
  formRef.value?.clearValidate()
}

const editTenant = (record: Tenant) => {
  isEdit.value = true
  Object.assign(formData, {
    name: record.name,
    code: record.code,
    contactEmail: record.contactEmail,
    contactPhone: record.contactPhone,
    website: record.website,
    description: record.description,
    status: record.status,
  })
  editingId.value = record.id
  modalVisible.value = true
  formRef.value?.clearValidate()
}

const showProvisionResult = (created: ProvisionedTenant) => {
  Modal.success({
    title: '客户已开通',
    width: 460,
    content: h('div', {}, [
      h('p', {}, `客户：${created.name}（${created.code}）`),
      h('p', {}, '管理员登录账号：'),
      h('p', { style: 'font-weight:600;font-family:monospace' }, created.adminUsername),
      h('p', { style: 'color:var(--ui-label-2)' }, '初始密码即上面填写的密码，请交付客户后提醒其尽快修改。'),
      h('p', { style: 'color:var(--ui-label-2)' }, '客户侧没有「申请建站」这一说（分配即建站）：要给它建门户，下一步是平台录一份前采需求单。'),
      h('p', { style: 'color:var(--ui-label-2)' }, `开通时会自动带一条同代码的占位站（${created.code}，已停用），它就是以后要交付的那一站，不用再手工建同码站点。`),
      h('a', {
        style: 'font-weight:600',
        onClick: () => {
          Modal.destroyAll()
          goIntake(created.id)
        }
      }, '现在就去录这一家的前采需求单'),
    ]),
  })
}

const submitTenant = async () => {
  // 先按表单顺序逐栏校验：名称/代码/邮箱缺哪一栏就在那一栏下面红字说，
  // 校验没过就不发请求（改前只有密码一句 toast，前面全空着也照样往下走）
  try {
    await formRef.value?.validate()
  } catch (e: any) {
    const first = e?.errorFields?.[0]?.errors?.[0]
    if (first) message.warning(first)
    return
  }
  try {
    if (isEdit.value) {
      await http.put(`/admin/tenants/${editingId.value}`, {
        name: formData.name,
        contactEmail: formData.contactEmail,
        contactPhone: formData.contactPhone,
        website: formData.website,
        description: formData.description,
      })
      message.success('客户信息已更新')
    } else {
      const adminUsername = (formData.adminUsername || '').trim() || `${(formData.code || '').trim()}_admin`
      const passwordError = validatePasswordPolicy(formData.adminPassword || '', adminUsername)
      if (passwordError) {
        message.error(passwordError)
        return
      }
      const created = await http.post<ProvisionedTenant>('/admin/tenants', {
        name: formData.name,
        code: formData.code,
        contactEmail: formData.contactEmail,
        contactPhone: formData.contactPhone,
        website: formData.website,
        description: formData.description,
        adminUsername: formData.adminUsername || undefined,
        adminPassword: formData.adminPassword || undefined,
        ...LANGUAGE_PLANS[formData.languagePlan],
      })
      showProvisionResult(created)
    }
    modalVisible.value = false
    loadData()
  } catch (e) {
    message.error(`操作失败：${describeHttpError(e)}`)
  }
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求
const deleteGuard = createSubmitGuard()
const deletePending = deleteGuard.pending
const deleteSheetOpen = ref(false)
const pendingDelete = ref<Tenant | null>(null)

const deleteTenant = async (id: number) => {
  if (deleteGuard.pending.value) return
  void deleteGuard.run(async () => {
    try {
      await http.delete(`/admin/tenants/${id}`)
      message.success('删除成功')
      deleteSheetOpen.value = false
      pendingDelete.value = null
      loadData()
    } catch (e) {
      message.error(`删除失败：${describeHttpError(e)}`)
    }
  })
}

const askDelete = (record: Tenant) => {
  pendingDelete.value = record
  deleteSheetOpen.value = true
}

const confirmDelete = () => {
  const target = pendingDelete.value
  if (!target) return
  void deleteTenant(target.id)
}

const viewDetail = (record: Tenant) => {
  currentTenant.value = record
  detailVisible.value = true
}

/** 点击整行打开右侧客户抽屉 */
const tenantRow = (record: Tenant) => ({
  class: 'tenant-row',
  onClick: () => viewDetail(record),
})

/**
 * 交棒出口（Spec-C §7「租户管理」那一行）：建完租户紧接着就是录前采。
 * 租户号走地址的查询参数带给向导第一步预填，用户到那一页不用再挑一遍租户（N1：分配即建站，
 * 租户侧永远没有「申请建站」这个入口，需求只能由平台录进来）。
 *
 * 落点是五步向导而不是那张独立录入页：独立页的路由留着（老收藏夹与文档链接不断），
 * 但它 `meta.hidden`、不在菜单里——从这一行跳过去等于把人送进一条没有回程的路。
 * 2026-10-26 拍板：这一颗跟着入口改，跳向导第一步。
 */
const goIntake = (tenantId: number) => {
  router.push({ name: 'workspace-portal-wizard', query: { step: 'intake', tenantId: String(tenantId) } })
}

const loadDeliveryStateOptions = async () => {
  if (deliveryStateOptions.value.length) return
  deliveryOptionsLoading.value = true
  try {
    const labels = await http.get<Record<string, string>>('/admin/tenants/delivery-states')
    deliveryStateOptions.value = Object.entries(labels || {}).map(([value, label]) => ({ value, label }))
  } catch (e) {
    // 名单读不到时下拉就是空的：这一屏宁可让人看不见可选档位，也不替他猜一档
    message.error(`交付态的名单没读到：${describeHttpError(e)}`)
  } finally {
    deliveryOptionsLoading.value = false
  }
}

const openDeliveryModal = (record: Tenant) => {
  deliveryTarget.value = record
  deliveryForm.state = undefined
  deliveryForm.expectedCode = ''
  deliveryForm.reason = ''
  deliveryForm.confirm = ''
  deliveryVisible.value = true
  loadDeliveryStateOptions()
}

const showDeliveryReceipt = (receipt: DeliveryStateReceipt) => {
  Modal.success({
    title: receipt.changed ? '交付态已改' : '这一发没写库',
    width: 560,
    content: h('div', {}, [
      h('p', {}, `这一家：${receipt.code}（#${receipt.tenantId}）`),
      h('p', { style: 'font-weight:600' },
        receipt.changed
          ? `${receipt.fromLabel || receipt.fromState || '（没回改前那一档）'} → ${receipt.toLabel || receipt.toState || '（没回改后那一档）'}`
          : `这一家本来就是「${receipt.toLabel || receipt.toState}」，所以后端一行都没写。`),
      ...(receipt.consequences || []).map(line => h('p', { style: 'color:var(--ui-label-2)' }, line)),
      h('p', { style: 'color:var(--ui-label-2)' }, `原因（这一句已落进审计）：${receipt.reason || '（后端没回原因）'}`),
    ]),
  })
}

const submitDeliveryState = async () => {
  const target = deliveryTarget.value
  if (!target) return
  deliverySubmitting.value = true
  try {
    // 这四格走查询参数：审计拦的是 query string，写成请求体的话，事后那一行只剩「谁改的」没有「改成什么、为什么」
    const receipt = await http.put<DeliveryStateReceipt>(`/admin/tenants/${target.id}/delivery-state`, null, {
      params: {
        state: deliveryForm.state,
        expectedCode: deliveryForm.expectedCode.trim(),
        reason: deliveryForm.reason.trim(),
        confirm: deliveryForm.confirm,
      },
    })
    deliveryVisible.value = false
    showDeliveryReceipt(receipt)
    loadData()
  } catch (e) {
    message.error(`改交付态失败：${describeHttpError(e)}`)
  } finally {
    deliverySubmitting.value = false
  }
}

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['workspace.tenants.intro']
  robot.announce(
    { key: 'workspace.tenants.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  loadData()
})
</script>

<style scoped lang="less">
.tenant-panel {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  color: var(--ui-label);
  font-family: var(--ui-font-family);

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

/* 三张纯白指标卡 */
.tenant-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.tenant-create-btn.ant-btn {
  height: var(--ui-control-height-md);
  padding: 0 13px;
  font-size: var(--ui-font-caption);
  border-radius: var(--ui-radius-btn);
}

/* 玻璃工具栏：只用于工具控件，不用于内容卡片 */
.tenant-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
}

.tenant-toolbar__filters {
  display: flex;
  flex: 1;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.tenant-search {
  width: 280px;
  max-width: 100%;
}

.tenant-search :deep(.ant-input) {
  height: var(--ui-control-height-md);
  padding: 0 10px;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  background: var(--ui-control-bg);
  border-color: var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
}

.tenant-search :deep(.ant-input::placeholder) {
  color: var(--ui-placeholder);
}

.tenant-search :deep(.ant-input-group-addon) {
  background: transparent;
}

.tenant-search :deep(.ant-input-group-addon .ant-btn) {
  height: var(--ui-control-height-md);
  font-size: var(--ui-font-caption);
  border-radius: 0 var(--ui-radius-btn) var(--ui-radius-btn) 0;
}

/* 纯白内容卡 */
.tenant-card {
  overflow: hidden;
}

.tenant-card :deep(.ui-card__header) {
  margin-bottom: 0;
  padding: 14px 16px 10px;
  border-bottom: 1px solid var(--ui-hairline);
}

.tenant-card :deep(.ui-card__body) {
  padding: 0;
}

.tenant-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.panel-title-group {
  min-width: 0;
}

.panel-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.panel-sub {
  margin: 2px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.tenant-card__count {
  flex: none;
  padding: 2px 9px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.5;
  background: var(--ui-fill-hover);
  border-radius: var(--ui-radius-pill);
  font-variant-numeric: tabular-nums;
}

.tenant-table-wrap {
  min-width: 0;
}

.tenant-table-wrap :deep(.ant-table) {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  background: var(--ui-surface);
  border-radius: 0;
}

.tenant-table-wrap :deep(.ant-table-thead > tr > th) {
  padding: 10px 12px;
  color: var(--ui-label-2) !important;
  font-size: var(--ui-font-caption);
  font-weight: 600;
  background: var(--ui-surface-subtle) !important;
  border-bottom: 1px solid var(--ui-hairline);
}

.tenant-table-wrap :deep(.ant-table-tbody > tr > td) {
  height: var(--ui-row-height);
  padding: 6px 12px;
  font-size: var(--ui-font-body);
  vertical-align: middle;
  border-bottom: 1px solid var(--ui-hairline);
}

.tenant-table-wrap :deep(.ant-table-tbody > tr.tenant-row) {
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;
}

.tenant-table-wrap :deep(.ant-table-tbody > tr.tenant-row:hover > td) {
  background: var(--ui-fill-hover) !important;
}

.tenant-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.tenant-avatar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-caption);
  font-weight: 600;
  background: var(--ui-accent-soft);
  border-radius: 50%;
}

.tenant-cell__name {
  overflow: hidden;
  color: var(--ui-label);
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 开通/编辑表单抽屉 */
.tenant-form :deep(.ant-form-item) {
  margin-bottom: 14px;
}

.tenant-form :deep(.ant-form-item:last-child) {
  margin-bottom: 0;
}

.tenant-form :deep(.ant-form-item-extra) {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: 1.5;
}

.language-plan-group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tenant-drawer-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  width: 100%;
}

/* 客户详情抽屉 */
.tenant-detail {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.detail-hero {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 13px;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.detail-avatar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-section-title);
  font-weight: 600;
  background: var(--ui-accent-soft);
  border-radius: 50%;
}

.detail-hero__info {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.detail-hero__name {
  overflow: hidden;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail-hero__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.detail-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin: 0;
  overflow: hidden;
  background: var(--ui-fill-hover);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
}

.detail-item {
  min-width: 0;
  padding: 10px 12px;
  border-bottom: 1px solid var(--ui-hairline);

  &:nth-child(odd) {
    border-right: 1px solid var(--ui-hairline);
  }

  dt {
    margin-bottom: 2px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: 1.4;
  }

  dd {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
    word-break: break-word;
  }
}

.detail-item--full {
  grid-column: 1 / -1;
  border-right: 0 !important;
}

/* 删除确认与交付态 Sheet */
.sheet-text {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: 1.6;
}

.sheet-note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.55;
  word-break: break-word;
}

.delivery-alert {
  margin: 0;
  border-radius: var(--ui-radius-field);
}

.delivery-summary {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: 1.6;
}

.delivery-hint {
  margin: 6px 0 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: 1.5;
}

@media (max-width: 1100px) {
  .tenant-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .tenant-stats {
    grid-template-columns: minmax(0, 1fr);
  }

  .tenant-search {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tenant-toolbar,
  .tenant-table-wrap :deep(.ant-table-tbody > tr.tenant-row) {
    transition: none;
  }
}
</style>
