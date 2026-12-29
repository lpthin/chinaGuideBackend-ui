<template>
  <div class="prompt-page admin-page">
    <!-- 标题只认路由 meta.title 那一份：从前卡片写着「平台提示词」、菜单写着「建站提示词」，
         同一条链路两个名字（Spec-M UIB-3）。 -->
    <!-- 2026-12-14 合并入口 + 单表：原「建站 → 建站提示词」与「系统与告警 → 提示词」读写的是
         同一张 `prompt_template` 表，现在只剩这一页、一张清单——顶部切域（建站那一族 / 其它用途），
         切的是同一张表的两批行，不再并排摆两张表。 -->
    <!-- 首屏只留一行屏名：口径说明在机器人页面卡（page.prompt-templates.intro）里，
         不在标题下摆一大段（SPEC-UI-11 R-9 硬门）。 -->
    <PageTitle />

    <a-alert v-if="denied" type="warning" show-icon class="prompt-page__notice">
      <template #message>{{ denied }}</template>
    </a-alert>

    <template v-else>
      <!-- 一张表：上面切域，下面只有一份清单。建站那一族与其它用途是同一张 `prompt_template`
           表的两批行，切域只换列与行内动作，不再并排摆两张表。 -->
      <div class="prompt-page__scope">
        <div class="prompt-page__scope-tabs" role="tablist" aria-label="提示词用途域">
          <button
            v-for="tab in scopeTabs"
            :key="tab.key"
            type="button"
            role="tab"
            :aria-selected="scope === tab.key"
            class="prompt-page__scope-tab"
            :class="{ 'is-active': scope === tab.key }"
            @click="scope = tab.key"
          >
            <span class="prompt-page__scope-label">{{ tab.label }}</span>
            <span class="prompt-page__scope-count">{{ tab.count }}</span>
          </button>
        </div>
        <div class="prompt-page__toolbar-actions">
          <a-button v-if="scope === 'other'" type="primary" :disabled="!canWrite" @click="openOther()">
            新建模板
          </a-button>
          <a-button :loading="currentLoading" :disabled="currentLoading" @click="reloadCurrent">重新读取</a-button>
        </div>
      </div>

      <p class="scope-hint">{{ scopeHint }}</p>

      <div class="prompt-page__list-wrap">
        <DataTable
          :key="scope"
          :data-source="currentRows"
          :columns="currentColumns"
          :loading="currentLoading"
          :error="currentError"
          :retry="reloadCurrent"
          :row-key="currentRowKey"
          :pagination="false"
          size="middle"
          :scroll="{ x: 960 }"
          :empty-line="currentEmptyLine"
        >
          <template #bodyCell="{ column, record }">
            <!-- 同一张表、两套列：只有行内动作按域分叉，其余各列在两个域里不重名 -->
            <template v-if="column.key === 'title'">
              <div class="prompt-page__title">{{ record.title }}</div>
              <code class="prompt-page__purpose">{{ record.purpose }}</code>
            </template>
            <template v-else-if="column.key === 'stage'">{{ record.stage }}</template>
            <template v-else-if="column.key === 'status'">
              <a-tag v-if="record.id === null" color="orange">库里没有这一行</a-tag>
              <a-tag v-else-if="!record.enabled" color="red">停用</a-tag>
              <a-tag v-else color="green">生效中</a-tag>
              <a-tag v-if="record.unknownPlaceholders.length" color="red" class="prompt-page__badge">
                {{ record.unknownPlaceholders.length }} 个位填不上
              </a-tag>
            </template>
            <template v-else-if="column.key === 'charCount'">{{ record.charCount }}</template>
            <template v-else-if="column.key === 'name'">
              <div class="prompt-page__title">{{ record.name || '（没起名）' }}</div>
            </template>
            <template v-else-if="column.key === 'purpose'">
              <a-tag color="purple">{{ purposeName(record.purpose) }}</a-tag>
            </template>
            <template v-else-if="column.key === 'version'">{{ record.version || '—' }}</template>
            <template v-else-if="column.key === 'enabled'">
              <a-tag :color="record.enabled ? 'green' : 'red'">{{ record.enabled ? '启用' : '停用' }}</a-tag>
            </template>
            <template v-else-if="column.key === 'updatedAt'">{{ formatDateTime(record.updatedAt) }}</template>
            <template v-else-if="column.key === 'action'">
              <a-button v-if="scope === 'build'" type="link" size="small" @click="openDetail(record)">查看 / 编辑</a-button>
              <a-space v-else>
                <a-button type="link" size="small" :disabled="!canWrite" @click="openOther(record)">编辑</a-button>
                <a-button type="link" size="small" danger :disabled="!canWrite" @click="askDeleteOther(record)">
                  删除
                </a-button>
              </a-space>
            </template>
          </template>
        </DataTable>
      </div>

      <a-modal
        :open="detailOpen"
        :width="1080"
        :title="detailTitle"
        :body-style="{ maxHeight: '68vh', overflowY: 'auto', paddingRight: '4px' }"
        :mask-closable="false"
        centered
        destroy-on-close
        @cancel="handleClose"
      >
        <a-spin :spinning="detailLoading">
          <a-alert v-if="detailError" type="error" show-icon>
            <template #message>
              正文没读到（后端原话：{{ detailError }}）
              <a-button type="link" size="small" @click="retryDetail">重试</a-button>
            </template>
          </a-alert>

          <template v-else-if="detail">
            <div class="prompt-page__meta">
              <a-tag :color="detail.summary.enabled ? 'green' : 'red'">
                {{ detail.summary.enabled ? '生效中' : '停用' }}
              </a-tag>
              <code>{{ detail.summary.purpose }}</code>
              <span>{{ detail.summary.stage }}</span>
              <span class="prompt-page__muted">上次更新 {{ detail.summary.updatedAt || '—' }}</span>
              <a-tag v-if="detail.summary.unknownPlaceholders.length" color="red">
                {{ detail.summary.unknownPlaceholders.length }} 个位填不上
              </a-tag>
            </div>

            <a-alert
              v-for="notice in detail.notices"
              :key="notice"
              type="warning"
              show-icon
              class="prompt-page__notice"
            >
              <template #message>{{ notice }}</template>
            </a-alert>

            <div class="prompt-page__fields">
              <div class="prompt-page__field">
                <label>名称</label>
                <a-input v-model:value="form.name" :disabled="!canWrite" />
              </div>
              <div class="prompt-page__field">
                <label>版本</label>
                <a-input v-model:value="form.version" :disabled="!canWrite" />
              </div>
              <div class="prompt-page__field">
                <label>状态</label>
                <a-select
                  v-model:value="form.enabled"
                  :disabled="!canWrite || saving"
                  style="width: 100%"
                  :options="[{ value: true, label: '启用' }, { value: false, label: '停用' }]"
                />
              </div>
            </div>

            <div class="prompt-page__textarea-label">
              <b>正文</b>
              <span class="prompt-page__count">{{ (form.templateText || '').length }} 字</span>
            </div>
            <a-textarea
              v-model:value="form.templateText"
              :rows="16"
              :disabled="!canWrite"
              placeholder="这份提示词的正文"
            />

            <p class="prompt-page__note">{{ detail.note }}</p>
            <p v-if="!canWrite" class="prompt-page__muted">{{ writeHint }}</p>

            <!-- 区块题统一走 .admin-sec（SPEC 批3）：蓝竖条 + 加粗，模板的三个区各领一个 -->
            <h4 class="admin-sec">这份能占的位（后端回的那一份，不是前端抄的）</h4>
            <div class="prompt-page__variables">
              <DataTable
                :data-source="variableRows"
                :columns="variableColumns"
                size="small"
                row-key="name"
                :pagination="false"
                empty-line="这一份模板还没有可占的位。"
              >
                <template #bodyCell="{ column, record }">
                  <code v-if="column.key === 'name'">{{ placeholderText(record.name) }}</code>
                  <span v-else>{{ record.note }}</span>
                </template>
              </DataTable>
            </div>

            <h4 class="admin-sec">这一份里现在占着的位</h4>
            <p v-if="!detail.summary.placeholders.length" class="prompt-page__muted">
              一个都没占：这一份是纯措辞，模型看不到任何现场变量。
            </p>
            <p v-else class="prompt-page__placeholders">
              <a-tag
                v-for="name in detail.summary.placeholders"
                :key="name"
                :color="isUnknown(name) ? 'red' : 'blue'"
              >
                {{ name }}
              </a-tag>
            </p>

            <h4 class="admin-sec">各站盖着这一份的行（只读）</h4>
            <a-spin :spinning="overridesLoading">
              <p v-if="overrideError" class="prompt-page__muted">
                覆盖行没读到（后端原话：{{ overrideError }}）
                <a-button type="link" size="small" @click="retryOverrides">重试</a-button>
              </p>
              <p v-else-if="!overrides.length" class="prompt-page__muted">
                还没有任何站点覆盖这一份：现在每一家读的都是这一份全局正文。
              </p>
              <div v-else class="prompt-page__overrides">
                <DataTable
                  :data-source="overrides"
                  :columns="overrideColumns"
                  size="small"
                  row-key="id"
                  :pagination="false"
                >
                  <template #bodyCell="{ column, record }">
                    <span v-if="column.key === 'site'">
                      {{ record.siteName || `站点 #${record.siteId}（站点行读不到）` }}
                    </span>
                    <span v-else-if="column.key === 'name'">{{ record.name || '（没起名）' }}</span>
                    <span v-else-if="column.key === 'version'">{{ record.version || '—' }}</span>
                    <span v-else-if="column.key === 'charCount'">{{ record.charCount }}</span>
                    <template v-else-if="column.key === 'unknown'">
                      <a-tag v-if="record.unknownPlaceholders.length" color="red">
                        {{ record.unknownPlaceholders.join('、') }}
                      </a-tag>
                      <span v-else>—</span>
                    </template>
                  </template>
                </DataTable>
              </div>
              <p v-if="overrides.length" class="prompt-page__muted">
                一站一行，摆的是生成真会拿的那一条。这一期站级覆盖只给平台侧（那一口要
                <code>portal:build:manage</code>，客户管理员连读都是 403），界面上也还没有摆那一页；这里只给看。
              </p>
            </a-spin>
          </template>
        </a-spin>

        <template #footer>
          <div class="prompt-page__footer">
            <span class="prompt-page__muted">
              {{ detail
                ? '保存改的是所有客户的全局默认；站点覆盖不受影响。'
                : detailError
                  ? '这一份没读到；按上面的重试或直接关闭。'
                  : '正在读这一份…' }}
            </span>
            <div class="prompt-page__footer-actions">
              <a-button v-if="detail" :disabled="saving || !dirty" @click="resetForm">还原改动</a-button>
              <a-button
                v-if="detail"
                type="primary"
                :disabled="!canWrite || !dirty || saving"
                :loading="saving"
                @click="askSave"
              >
                保存这一份
              </a-button>
              <a-button :disabled="saving" @click="handleClose">关闭</a-button>
            </div>
          </div>
        </template>
      </a-modal>

      <a-modal
        :open="otherOpen"
        :width="820"
        :title="otherEditingId ? '编辑提示词模板' : '新建提示词模板'"
        :body-style="{ maxHeight: '68vh', overflowY: 'auto', paddingRight: '4px' }"
        :mask-closable="false"
        centered
        destroy-on-close
        @cancel="closeOther"
      >
        <a-spin :spinning="otherSaving">
          <div class="prompt-page__fields">
            <div class="prompt-page__field">
              <label>名称</label>
              <a-input v-model:value="otherForm.name" :disabled="!canWrite" placeholder="请输入模板名称" />
            </div>
            <div class="prompt-page__field">
              <label>用途</label>
              <a-select
                v-model:value="otherForm.purpose"
                :disabled="!canWrite"
                :options="otherPurposeOptions"
                show-search
                placeholder="请选择用途"
              />
            </div>
            <div class="prompt-page__field">
              <label>版本</label>
              <a-input v-model:value="otherForm.version" :disabled="!canWrite" placeholder="例如 v1" />
            </div>
            <div class="prompt-page__field">
              <label>状态</label>
              <a-select
                v-model:value="otherForm.enabled"
                :disabled="!canWrite || otherSaving"
                style="width: 100%"
                :options="[{ value: true, label: '启用' }, { value: false, label: '停用' }]"
              />
            </div>
          </div>

          <div class="prompt-page__textarea-label">
            <b>正文</b>
            <span class="prompt-page__count">{{ (otherForm.templateText || '').length }} 字</span>
          </div>
          <a-textarea
            v-model:value="otherForm.templateText"
            :rows="14"
            :disabled="!canWrite"
            placeholder="请输入提示词内容，可使用花括号变量占位符"
          />

          <p class="prompt-page__note">
            这一份也是全局默认：保存改的是所有客户后面每一单 / 每一篇读到的措辞。
          </p>
          <p v-if="!canWrite" class="prompt-page__muted">{{ writeHint }}</p>
        </a-spin>

        <template #footer>
          <div class="prompt-page__footer-actions">
            <a-button :disabled="otherSaving" @click="closeOther">取消</a-button>
            <a-button
              type="primary"
              :disabled="!canWrite || otherSaving"
              :loading="otherSaving"
              @click="saveOther"
            >
              保存
            </a-button>
          </div>
        </template>
      </a-modal>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import Modal from 'ant-design-vue/es/modal'
import message from 'ant-design-vue/es/message'
import PageTitle from '../../components/PageTitle.vue'
import DataTable from '../../components/DataTable.vue'
import {
  platformPromptApi,
  type PlatformPromptDetail,
  type PlatformPromptOverride,
  type PlatformPromptSummary
} from '../../api/platformPrompts'
import { useAuthStore } from '../../stores/auth'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import { formatDateTime } from '../../utils/format'
import { describeHttpError } from '../../api/http'
import { systemPromptApi } from '../../api'
import { createSubmitGuard } from '../../utils/submitGuard'
import type { PromptTemplate } from '../../types'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

/**
 * 提示词模板页（Spec-M D2 / §7，P1；2026-12-14 合并入口 + 单表）。
 *
 * 同一张 `prompt_template` 表以前有两个入口——「建站 → 建站提示词」只管建站那一族
 * （10 个 purpose，带变量清单与闸），「系统与告警 → 提示词」管 article / keyword 这些链路的
 * 全局默认行；两页读同一批行，用户也说不清哪一份该去哪一页改。现在只剩这一页、一张清单：
 * - 顶部切域「建站那一族 / 其它用途」：切的是同一张表的两批行，只换列与行内动作；
 * - 建站那一族：沿用原列表 + 详情弹窗（正文、变量、站点覆盖都在弹窗里），变量白名单与四道闸照旧；
 * - 其它用途：非建站 purpose 的全局行，正文四格 + 新建 / 编辑 / 删除（与旧面板等价）；
 *   建站那一族在这里不出现，后端也对它们的裸 CRUD 一律拒绝。
 * 两份清单仍然一起读：切域不额外发请求，某一域的空 / 错状态也不许顶到另一域头上。
 */

const auth = useAuthStore()

const rows = ref<PlatformPromptSummary[]>([])
const listLoading = ref(false)
const listError = ref('')
const detailLoading = ref(false)
const overridesLoading = ref(false)
const saving = ref(false)
const denied = ref('')
const detailError = ref<string | null>(null)
const overrideError = ref<string | null>(null)
const detailOpen = ref(false)
/** 列表那一行：弹窗标题先用它，正文回来之前不摆一个编出来的名字 */
const activeSummary = ref<PlatformPromptSummary | null>(null)
const activePurpose = ref('')
const detail = ref<PlatformPromptDetail | null>(null)
const overrides = ref<PlatformPromptOverride[]>([])
/** 读回来的那一份快照：dirty 与「还原改动」都只跟它比，不跟上一个草稿比 */
const snapshot = reactive<{ name: string; version: string; templateText: string; enabled: boolean }>({
  name: '',
  version: '',
  templateText: '',
  enabled: true
})

const form = reactive<{ name: string; version: string; templateText: string; enabled: boolean }>({
  name: '',
  version: '',
  templateText: '',
  enabled: true
})

const canRead = computed(() => auth.hasPermission('prompt:template:manage'))
// 写比读多一道：全局行影响所有租户，service 里那道角色码兜底在这儿同步摆，不让人点了才知道
const canWrite = computed(() => canRead.value && auth.isSuperAdmin)
const writeHint = computed(() =>
  canRead.value
    ? '这个账号能读，但不是超级管理员：全局正文一改就改到所有客户后面每一单，写口只认超级管理员。'
    : ''
)
const detailTitle = computed(() =>
  detail.value?.summary.title || activeSummary.value?.title || '提示词详情'
)

const dirty = computed(() =>
  form.name !== snapshot.name ||
  form.version !== snapshot.version ||
  form.templateText !== snapshot.templateText ||
  form.enabled !== snapshot.enabled
)

const listColumns = [
  { title: '提示词', key: 'title', width: 360 },
  { title: '活在哪一步', dataIndex: 'stage', key: 'stage', width: 160 },
  { title: '状态', key: 'status', width: 240 },
  { title: '字数', dataIndex: 'charCount', key: 'charCount', width: 80 },
  { title: '操作', key: 'action', width: 110 }
]
const variableColumns = [
  { title: '变量', key: 'name', dataIndex: 'name', width: 190 },
  { title: '系统会往里填什么', key: 'note', dataIndex: 'note' }
]
const overrideColumns = [
  { title: '站点', key: 'site', dataIndex: 'siteId' },
  { title: '名称', key: 'name', dataIndex: 'name' },
  { title: '版本', key: 'version', dataIndex: 'version' },
  { title: '字数', key: 'charCount', dataIndex: 'charCount', width: 70 },
  { title: '填不上的位', key: 'unknown', dataIndex: 'unknownPlaceholders' }
]
const variableRows = computed(() =>
  Object.entries(detail.value?.variables ?? {}).map(([name, note]) => ({ name, note }))
)

function isUnknown(name: string) {
  return (detail.value?.summary.unknownPlaceholders ?? []).includes(name)
}

/** 成对花括号在这里拼出来：写在模板文本里会被 Vue 的插值语法吃掉（这一族的正文本来就全是 {{x}}） */
function placeholderText(name: string) {
  return '{' + '{' + name + '}' + '}'
}

// ===== 「其它用途」这一域：非建站 purpose 的全局行（原「系统 → 提示词」那一页） =====

const purposeNames: Record<string, string> = {
  keyword_distill: '关键词蒸馏',
  article_draft: '文章草稿',
  article_review: '文章审核'
}

/** 后端回的是 purpose 码：认识的那三个给中文名，其余原样摆（不编名字） */
function purposeName(purpose?: string) {
  if (!purpose) return '—'
  return purposeNames[purpose] || purpose
}

const otherColumns = [
  { title: '名称', key: 'name', dataIndex: 'name', width: 220 },
  { title: '用途', key: 'purpose', dataIndex: 'purpose', width: 200 },
  { title: '版本', key: 'version', dataIndex: 'version', width: 100 },
  { title: '状态', key: 'enabled', width: 100 },
  { title: '上次更新', key: 'updatedAt', width: 180 },
  { title: '操作', key: 'action', width: 150 }
]

/** 后端全量读回来的那一批：建站那一族要等他们回来后再从「其它用途」里剔掉 */
const otherRaw = ref<PromptTemplate[]>([])
const otherRows = ref<PromptTemplate[]>([])
const otherLoading = ref(false)
const otherError = ref('')
const otherOpen = ref(false)
const otherSaving = ref(false)
const otherEditingId = ref<number | null>(null)
const otherForm = reactive<PromptTemplate>({
  name: '',
  purpose: '',
  version: 'v1',
  templateText: '',
  enabled: true
})

/** 建站那一族的 purpose 以列表回来的那份为准，不在前端抄一份白名单（抄一份就会与后端漂） */
const governedPurposes = computed(() => new Set(rows.value.map((row) => row.purpose)))

const otherPurposeOptions = computed(() => {
  const values = new Set<string>(Object.keys(purposeNames))
  otherRaw.value.forEach((row) => {
    if (row.purpose) values.add(row.purpose)
  })
  if (otherForm.purpose) values.add(otherForm.purpose)
  return [...values].map((value) => ({ value, label: purposeName(value) }))
})

function applyOtherFilter() {
  otherRows.value = otherRaw.value.filter((row) => !governedPurposes.value.has(row.purpose))
}

// ===== 顶部切域：一张清单，两批行 =====

/** 页面上永远只有一张表；这个 ref 决定的是「现在看哪一批行」，不是「看哪一张表」 */
const scope = ref<'build' | 'other'>('build')

/** 切域条上的份数：读失败时给「—」，不拿 0 冒充事实 */
function scopeCount(loading: boolean, error: string, size: number) {
  if (error) return '—'
  if (loading && size === 0) return '…'
  return `${size} 份`
}

const scopeTabs = computed(() => [
  {
    key: 'build' as const,
    label: '建站那一族',
    count: scopeCount(listLoading.value, listError.value, rows.value.length)
  },
  {
    key: 'other' as const,
    label: '其它用途',
    count: scopeCount(otherLoading.value, otherError.value, otherRows.value.length)
  }
])

const scopeHint = computed(() =>
  scope.value === 'build'
    ? '点「查看 / 编辑」才读正文；正文、变量清单与各站覆盖都在弹窗里。能填的位由后端清单给，四道闸照旧。'
    : '文章、关键词这些用途的全局默认行：只有名称、用途、版本、状态与正文，可新建 / 编辑 / 删除；'
      + '不带建站那一族的变量清单与闸。'
)

const currentRows = computed(() => (scope.value === 'build' ? rows.value : otherRows.value))
const currentColumns = computed(() => (scope.value === 'build' ? listColumns : otherColumns))
const currentLoading = computed(() => (scope.value === 'build' ? listLoading.value : otherLoading.value))
const currentError = computed(() => (scope.value === 'build' ? listError.value : otherError.value))
const currentRowKey = computed(() => (scope.value === 'build' ? 'purpose' : 'id'))
const currentEmptyLine = computed(() =>
  scope.value === 'build' ? '这一族还没有平台默认提示词。' : '还没有其它用途的模板；点「新建模板」补一份。'
)

/** 切域不额外读：两批行挂载时已一起读回来，这颗按钮只重读当前那一域 */
function reloadCurrent() {
  return scope.value === 'build' ? loadList() : loadOtherList()
}

async function loadOtherList() {
  if (!canRead.value) {
    otherRaw.value = []
    otherRows.value = []
    otherError.value = ''
    return
  }
  otherLoading.value = true
  otherError.value = ''
  try {
    // 一次拿全（十几份）：这十几行里还要在前端剔掉建站那一族，分页总数会对不上
    const res = await systemPromptApi.list({ page: 1, size: 200 })
    otherRaw.value = res?.records ?? []
    applyOtherFilter()
  } catch (error: any) {
    otherRaw.value = []
    otherRows.value = []
    otherError.value = `其它用途没读到（后端原话：${describeHttpError(error)}）`
  } finally {
    otherLoading.value = false
  }
}

function openOther(row?: PromptTemplate) {
  if (!canWrite.value) return
  if (row) {
    otherEditingId.value = row.id ?? null
    Object.assign(otherForm, {
      name: row.name ?? '',
      purpose: row.purpose ?? '',
      version: row.version ?? '',
      templateText: row.templateText ?? '',
      enabled: row.enabled !== false
    })
  } else {
    otherEditingId.value = null
    Object.assign(otherForm, { name: '', purpose: '', version: 'v1', templateText: '', enabled: true })
  }
  otherOpen.value = true
}

function closeOther() {
  if (otherSaving.value) return
  otherOpen.value = false
  otherEditingId.value = null
}

async function saveOther() {
  if (!canWrite.value) return
  if (!otherForm.name || !otherForm.purpose || !otherForm.templateText) {
    message.warning('请把名称、用途与正文都填上')
    return
  }
  otherSaving.value = true
  try {
    if (otherEditingId.value) {
      await systemPromptApi.update(otherEditingId.value, { ...otherForm })
      message.success('已存下')
    } else {
      await systemPromptApi.create({ ...otherForm })
      message.success('已新建')
    }
    otherOpen.value = false
    otherEditingId.value = null
    await loadOtherList()
  } catch (error: any) {
    message.error(`没存进去（后端原话：${describeHttpError(error)}）`, 8)
  } finally {
    otherSaving.value = false
  }
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求
const deleteGuard = createSubmitGuard()

function askDeleteOther(row: PromptTemplate) {
  if (!canWrite.value || !row.id) return
  Modal.confirm({
    title: `删除「${row.name || purposeName(row.purpose)}」？`,
    content: '删掉之后，这一用途就回落到系统内置的措辞；这一发不可逆。',
    okText: '删除',
    okButtonProps: { danger: true },
    cancelText: '先不删',
    onOk: () =>
      deleteGuard.run(async () => {
        try {
          await systemPromptApi.delete(row.id!)
          message.success('已删除')
          await loadOtherList()
        } catch (error: any) {
          message.error(`没删掉（后端原话：${describeHttpError(error)}）`, 8)
        }
      })
  })
}

/**
 * 读页面：两份清单一起读。建站那一族先回来、再筛「其它用途」——
 * 同一行不能在两个域各出现一次（那正是这次要收掉的重复）。
 */
async function loadList() {
  if (!canRead.value) {
    rows.value = []
    otherRaw.value = []
    otherRows.value = []
    listError.value = ''
    otherError.value = ''
    denied.value = '这个账号没有 prompt:template:manage：平台默认提示词连读都不给读，'
      + '这里不演任何内容，既不是「读失败」也不是「一份都没有」。'
    return
  }
  denied.value = ''
  await Promise.all([loadBuildList(), loadOtherList()])
  applyOtherFilter()
}

async function loadBuildList() {
  listLoading.value = true
  listError.value = ''
  try {
    rows.value = await platformPromptApi.list()
  } catch (error: any) {
    rows.value = []
    // 不弹 toast：DataTable 的错误块会把这句原话摆在列表原位，重试也在那里
    listError.value = `清单没读到（后端原话：${error?.message || '未知原因'}）`
  } finally {
    listLoading.value = false
  }
}

async function openDetail(row: PlatformPromptSummary) {
  activeSummary.value = row
  activePurpose.value = row.purpose
  detailOpen.value = true
  detail.value = null
  overrides.value = []
  detailError.value = null
  overrideError.value = null
  Object.assign(form, { name: '', version: '', templateText: '', enabled: true })
  Object.assign(snapshot, form)
  await Promise.all([loadDetail(row.purpose), loadOverrides(row.purpose)])
}

async function loadDetail(purpose: string) {
  detailLoading.value = true
  detailError.value = null
  try {
    applyDetail(await platformPromptApi.detail(purpose))
  } catch (error: any) {
    // 库里缺这一行（那一支迁移还没跑）时后端就是这么说的：原文摆出来，不换成「暂无数据」
    detailError.value = (error as { message?: string })?.message || '未知原因'
  } finally {
    detailLoading.value = false
  }
}

function applyDetail(next: PlatformPromptDetail) {
  detail.value = next
  form.name = next.summary.name ?? ''
  form.version = next.summary.version ?? ''
  form.templateText = next.templateText ?? ''
  form.enabled = next.summary.enabled !== false
  Object.assign(snapshot, form)
}

async function loadOverrides(purpose: string) {
  overridesLoading.value = true
  overrideError.value = null
  try {
    overrides.value = await platformPromptApi.overrides(purpose)
  } catch (error: any) {
    overrides.value = []
    overrideError.value = (error as { message?: string })?.message || '未知原因'
  } finally {
    overridesLoading.value = false
  }
}

function retryDetail() {
  return loadDetail(activePurpose.value)
}

function retryOverrides() {
  return loadOverrides(activePurpose.value)
}

/** 只是把草稿还原成刚读回来的那一份，不重新发请求 */
function resetForm() {
  Object.assign(form, snapshot)
}

/** 关弹窗：有未存改动时先问一句，别让人手滑把一头午的措辞关没了 */
function handleClose() {
  if (saving.value) return
  if (dirty.value && detail.value) {
    Modal.confirm({
      title: '放弃这次改动？',
      content: '关闭后这次改动不会保存，正文仍是后端那一份。',
      okText: '放弃改动',
      cancelText: '继续编辑',
      onOk: () => {
        detailOpen.value = false
      }
    })
    return
  }
  detailOpen.value = false
}

/** 保存前问一次：这一发的代价是所有租户后面的每一单，不是眼前这一页 */
function askSave() {
  const title = detail.value?.summary.title ?? activeSummary.value?.title ?? activePurpose.value
  Modal.confirm({
    title: `改的是全局默认：${title}`,
    content: '保存之后，每一个客户后面每一单的这一步都改读这一份措辞（下一轮生成立即生效，不用重启）。'
      + '已经自己盖过这一份的站点不受影响，名单见弹窗下方「各站盖着这一份的行」。',
    okText: '确认改动全局',
    cancelText: '先不改',
    onOk: runSave
  })
}

async function runSave() {
  saving.value = true
  try {
    applyDetail(await platformPromptApi.save(activePurpose.value, {
      name: form.name,
      version: form.version,
      templateText: form.templateText,
      enabled: form.enabled
    }))
    message.success('已存下：下一轮生成读的就是这一份')
    await loadList()
    await loadOverrides(activePurpose.value)
  } catch (error: any) {
    // 四道闸的原话（空正文 / 填不上的位 / 最后一条启用行 / 不是超管）都带下一步动作，原样念
    message.error(`没存进去（后端原话：${error?.message || '未知原因'}）：正文还在你眼前，没丢`, 8)
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.prompt-templates.intro']
  robot.announce(
    { key: 'page.prompt-templates.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  void loadList()
})
</script>

<style scoped>
/* 顶部切域 + 一张清单：一屏只回答「现在看哪一域、有哪几份、各是什么状态」 */
.prompt-page__scope {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px;
  margin-bottom: 8px;
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);
}
.prompt-page__scope-tabs {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  background: var(--admin-surface-subtle);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-control);
}
.prompt-page__scope-tab {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border: 0;
  border-radius: calc(var(--admin-radius-control) - 2px);
  background: transparent;
  color: var(--admin-text-secondary);
  font-family: inherit;
  font-size: var(--admin-font-size-dense);
  font-weight: 600;
  line-height: 18px;
  cursor: pointer;
  appearance: none;
  transition: color 0.16s ease, background-color 0.16s ease, box-shadow 0.16s ease;
}
.prompt-page__scope-tab:hover {
  color: var(--admin-primary);
  background: var(--admin-surface);
}
.prompt-page__scope-tab.is-active {
  color: var(--admin-primary);
  background: var(--admin-primary-soft);
  box-shadow: var(--admin-shadow-soft);
}
.prompt-page__scope-tab:focus-visible {
  outline: 2px solid var(--admin-primary-line);
  outline-offset: 1px;
}
.prompt-page__scope-count {
  min-width: 38px;
  padding: 1px 7px;
  border: 1px solid var(--admin-border-soft);
  border-radius: 999px;
  background: var(--admin-surface);
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-caption);
  font-weight: 500;
  font-variant-numeric: var(--admin-font-nums);
  text-align: center;
}
.prompt-page__scope-tab.is-active .prompt-page__scope-count {
  border-color: transparent;
  background: var(--admin-surface);
  color: var(--admin-primary);
}
.scope-hint {
  margin: 0 0 12px;
  min-height: 20px;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}
.prompt-page__muted {
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-caption);
}
.prompt-page__list-wrap {
  margin-bottom: 16px;
}
.prompt-page__toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.prompt-page__title {
  font-weight: 600;
}
.prompt-page__purpose {
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-caption);
}
.prompt-page__badge {
  margin-left: 4px;
}
.prompt-page__count {
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-caption);
  font-variant-numeric: var(--admin-font-nums);
}
.prompt-page__notice {
  margin-bottom: 12px;
}

/* 弹窗：顶部一条元信息，表单三格一行，正文独占，证据表在下面 */
.prompt-page__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  margin-bottom: 12px;
  background: var(--admin-surface-subtle);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-card);
}
.prompt-page__fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}
.prompt-page__field label {
  display: block;
  margin-bottom: 4px;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-caption);
}
.prompt-page__textarea-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}
.prompt-page__note {
  margin: 8px 0 0;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
}
.prompt-page__placeholders {
  margin: 0 0 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.prompt-page__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.prompt-page__footer-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
