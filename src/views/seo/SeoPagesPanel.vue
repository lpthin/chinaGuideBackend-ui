<script setup lang="ts">
/**
 * 页面 SEO 明细：逐 URL 列出 SEO 标题、描述、内容要素与问题，
 * 数据来源为后端 SeoOnSiteScanner（与健康分/漏斗/问题 Top 同一份扫描结果）。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { describeHttpError } from '../../api/http'
import seoDiagnosticApi from '../../api/seoDiagnostic'
import type { SeoIssueRow, SeoPageRow, SeoPagesResponse } from '../../api/seoDiagnostic'
import DataTable from '../../components/DataTable.vue'
import FilterBar from '../../components/FilterBar.vue'
import StateBlock from '../../components/StateBlock.vue'
import { UiCard } from '../../components/ui'
import { PH_NOT_SET } from '../../utils/display'
import {
  dateTimeText,
  descLengthOk,
  kindMeta,
  numText,
  pctText,
  scoreClass,
  severityMeta,
  titleLengthOk
} from './seoModel'

const props = withDefaults(
  defineProps<{
    /** 主页面刷新计数，变化时重拉当前页 */
    refreshTick?: number
    /** 顶部问题榜点击带过来的问题筛选（对象含 tick，同一问题重复点也能触发） */
    issueFilter?: { code: string; tick: number } | null
    /** 顶部问题榜列表，用来填充问题下拉选项 */
    issueOptions?: SeoIssueRow[]
  }>(),
  { refreshTick: 0, issueFilter: null, issueOptions: () => [] }
)

const router = useRouter()
const loading = ref(false)
const error = ref<string | null>(null)
const data = ref<SeoPagesResponse | null>(null)

const page = ref(1)
const size = ref(20)
const kind = ref<string | undefined>('')
const appliedIssue = ref<string | undefined>(props.issueFilter?.code || '')
const keywordInput = ref('')
const keyword = ref('')

let seq = 0

const rows = computed<SeoPageRow[]>(() => data.value?.items || [])
const summary = computed(() => data.value?.summary || null)
const columns = [
  { title: '得分', key: 'score', width: 76 },
  { title: '类型', key: 'kind', width: 76 },
  { title: '页面 / 路径', key: 'page', width: 240 },
  { title: 'SEO 标题', key: 'seoTitle', width: 260 },
  { title: 'SEO 描述', key: 'seoDescription', width: 280 },
  { title: '内容要素', key: 'content', width: 220 },
  { title: '问题', key: 'issues', width: 240 },
  { title: '更新时间', key: 'updatedAt', width: 140 },
  { title: '操作', key: 'actions', width: 96 }
]

/** 按 URL 类型跳去能改它的地方：页面/栏目 → 页面搭建，文章 → 文章编辑，案例 → 客户案例 */
function editRow(row: SeoPageRow) {
  if (row.kind === 'article') {
    void router.push({ name: 'workspace-article-edit', params: { id: row.id } })
    return
  }
  if (row.kind === 'case') {
    void router.push({ name: 'workspace-operation-cases', query: { edit: String(row.id) } })
    return
  }
  void router.push({ name: 'workspace-portal-pages', query: { pageId: String(row.id) } })
}

const kindOptions = [
  { value: '', label: '全部类型' },
  { value: 'page', label: '页面' },
  { value: 'article', label: '文章' },
  { value: 'case', label: '案例' }
]

const issueSelectOptions = computed(() => {
  const list = (props.issueOptions || []).map((item) => ({
    value: item.code,
    label: `${item.title}（${item.count}）`
  }))
  const current = appliedIssue.value
  if (current && !list.some((item) => item.value === current)) {
    list.unshift({ value: current, label: current })
  }
  return list
})

const emptyLine = computed(() => {
  if (kind.value || appliedIssue.value || keyword.value) {
    return '当前筛选条件下没有匹配的 URL，调整筛选或清空后重看。'
  }
  return '站点还没有已发布的页面、文章或案例，发布后这里会逐条列出 SEO 检查结果。'
})

const hasSite = computed(() => data.value?.hasSite !== false)

async function load() {
  const my = ++seq
  loading.value = true
  error.value = null
  try {
    const res = await seoDiagnosticApi.pages({
      kind: kind.value || undefined,
      issue: appliedIssue.value || undefined,
      keyword: keyword.value || undefined,
      page: page.value,
      size: size.value
    })
    if (my !== seq) return
    data.value = res
  } catch (e) {
    if (my !== seq) return
    error.value = describeHttpError(e)
  } finally {
    if (my === seq) loading.value = false
  }
}

function applyFilter() {
  page.value = 1
  void load()
}

function applyKeyword() {
  keyword.value = keywordInput.value.trim()
  page.value = 1
  void load()
}

function resetFilters() {
  kind.value = ''
  appliedIssue.value = ''
  keywordInput.value = ''
  keyword.value = ''
  page.value = 1
  void load()
}

function onTableChange(pager: { current?: number; pageSize?: number }) {
  page.value = pager.current || 1
  if (pager.pageSize) size.value = pager.pageSize
  void load()
}

watch(keywordInput, (v) => {
  if (!v) applyKeyword()
})

watch(
  () => props.issueFilter,
  (next) => {
    appliedIssue.value = next?.code || ''
    page.value = 1
    void load()
  }
)

watch(
  () => props.refreshTick,
  () => {
    page.value = 1
    void load()
  }
)

onMounted(() => {
  void load()
})
</script>

<template>
  <div class="seo-pages">
    <StateBlock
      v-if="data && !hasSite"
      state="empty"
      title="暂无可以诊断的站点"
      :detail="data.message || undefined"
      next="先在右上角选择一个客户，并确认该客户已有对公众开放的站点"
    />
    <template v-else>
      <!-- 玻璃工具条：只承载筛选控件；下面的内容卡仍是纯白不透明 -->
      <div class="seo-pages__toolbar">
        <FilterBar class="seo-pages__filter">
          <a-select
            v-model:value="kind"
            allow-clear
            placeholder="全部类型"
            style="width: 130px"
            :options="kindOptions"
            @change="applyFilter"
          />
          <a-select
            v-model:value="appliedIssue"
            allow-clear
            show-search
            option-filter-prop="label"
            placeholder="全部问题"
            style="width: 240px"
            :options="issueSelectOptions"
            @change="applyFilter"
          />
          <a-input-search
            v-model:value="keywordInput"
            allow-clear
            placeholder="搜索标题 / 路径 / 描述"
            style="width: 260px"
            @search="applyKeyword"
          />
          <template #actions>
            <a-button @click="resetFilters">重置筛选</a-button>
          </template>
        </FilterBar>
      </div>

      <!-- 纯白内容卡：摘要条 + 逐 URL 明细表 -->
      <UiCard class="seo-pages__card" padding="none">
        <template #header>
          <div class="seo-pages__head">
            <h3 class="seo-pages__title">页面 SEO 明细</h3>
            <span class="seo-pages__subtitle">
              逐 URL 列出 SEO 标题、描述、内容要素与问题，与健康分、漏斗、问题榜同一份扫描结果
            </span>
          </div>
        </template>

        <div v-if="summary" class="seo-pages__summary">
          <span class="seo-summary-item">共 <strong>{{ numText(summary.total) }}</strong> 个 URL</span>
          <span class="seo-summary-item">有问题 <strong>{{ numText(summary.withIssues) }}</strong></span>
          <span class="seo-summary-item">缺 SEO 标题 <strong>{{ numText(summary.missingTitle) }}</strong></span>
          <span class="seo-summary-item">缺 SEO 描述 <strong>{{ numText(summary.missingDesc) }}</strong></span>
          <span class="seo-summary-item">平均分 <strong :class="scoreClass(summary.avgScore)">{{ summary.avgScore }}</strong></span>
          <span class="seo-summary-item">元信息完整率 <strong>{{ pctText(summary.seoCompleteRate) }}</strong></span>
        </div>

        <DataTable
          :columns="columns"
          :data-source="rows"
          :loading="loading"
          :error="error"
          :retry="load"
          :pagination="{ current: page, pageSize: size, total: data?.total ?? 0 }"
          :empty-line="emptyLine"
          row-key="url"
          @change="onTableChange"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'score'">
              <span class="seo-score" :class="scoreClass((record as SeoPageRow).score)">
                {{ (record as SeoPageRow).score }}
              </span>
            </template>

            <template v-else-if="column.key === 'kind'">
              <a-tag :color="kindMeta((record as SeoPageRow).kind).color">
                {{ kindMeta((record as SeoPageRow).kind).label }}
              </a-tag>
            </template>

            <template v-else-if="column.key === 'page'">
              <div class="seo-cell">
                <a
                  class="seo-cell__link"
                  :href="(record as SeoPageRow).url"
                  target="_blank"
                  rel="noopener noreferrer"
                  :title="(record as SeoPageRow).title || (record as SeoPageRow).path"
                >
                  {{ (record as SeoPageRow).title || (record as SeoPageRow).path || '（无标题）' }}
                </a>
                <div class="seo-cell__sub">{{ (record as SeoPageRow).path }}</div>
              </div>
            </template>

            <template v-else-if="column.key === 'seoTitle'">
              <div class="seo-cell">
                <a-tooltip :title="(record as SeoPageRow).seoTitle || '未找到 SEO 标题'">
                  <span class="seo-cell__ellipsis" :class="{ 'is-empty': !(record as SeoPageRow).seoTitle }">
                    {{ (record as SeoPageRow).seoTitle || PH_NOT_SET }}
                  </span>
                </a-tooltip>
                <div class="seo-cell__sub">
                  <span v-if="(record as SeoPageRow).rawSeoTitle">自定义</span>
                  <span v-else-if="(record as SeoPageRow).seoTitle">回退为页面标题</span>
                  <span v-else>缺失</span>
                  <span
                    class="seo-len"
                    :class="titleLengthOk((record as SeoPageRow).seoTitleLength) ? 'is-ok' : 'is-warn'"
                  >
                    长度 {{ (record as SeoPageRow).seoTitleLength }}（建议 30–60）
                  </span>
                </div>
              </div>
            </template>

            <template v-else-if="column.key === 'seoDescription'">
              <div class="seo-cell">
                <a-tooltip :title="(record as SeoPageRow).seoDescription || '未填写 SEO 描述'">
                  <span class="seo-cell__ellipsis" :class="{ 'is-empty': !(record as SeoPageRow).seoDescription }">
                    {{ (record as SeoPageRow).seoDescription || PH_NOT_SET }}
                  </span>
                </a-tooltip>
                <div class="seo-cell__sub">
                  <span
                    class="seo-len"
                    :class="descLengthOk((record as SeoPageRow).seoDescriptionLength) ? 'is-ok' : 'is-warn'"
                  >
                    长度 {{ (record as SeoPageRow).seoDescriptionLength }}（建议 60–160）
                  </span>
                </div>
              </div>
            </template>

            <template v-else-if="column.key === 'content'">
              <div class="seo-tags">
                <a-tag :color="(record as SeoPageRow).schemaPresent ? 'green' : 'default'">Schema</a-tag>
                <a-tag :color="(record as SeoPageRow).faqPresent ? 'green' : 'default'">FAQ</a-tag>
                <a-tag :color="(record as SeoPageRow).llmsSummaryPresent ? 'green' : 'default'">AI 摘要</a-tag>
                <a-tag :color="(record as SeoPageRow).internalLinkPresent ? 'green' : 'default'">
                  站内链 {{ (record as SeoPageRow).internalLinkCount }}
                </a-tag>
              </div>
              <div class="seo-cell__sub">正文 {{ numText((record as SeoPageRow).contentLength) }} 字</div>
            </template>

            <template v-else-if="column.key === 'issues'">
              <div v-if="(record as SeoPageRow).issues.length" class="seo-tags">
                <a-tooltip
                  v-for="issue in (record as SeoPageRow).issues"
                  :key="issue.code"
                  :title="`${issue.title}：${issue.suggestion}`"
                >
                  <a-tag :color="severityMeta(issue.severity).color">{{ issue.title }}</a-tag>
                </a-tooltip>
              </div>
              <span v-else class="seo-cell__sub">无问题</span>
            </template>

            <template v-else-if="column.key === 'actions'">
              <a-button size="small" type="link" @click="editRow(record as SeoPageRow)">
                去修改
              </a-button>
            </template>

            <template v-else-if="column.key === 'updatedAt'">
              <span class="seo-cell__sub">{{ dateTimeText((record as SeoPageRow).updatedAt) }}</span>
            </template>
          </template>
        </DataTable>
      </UiCard>
    </template>
  </div>
</template>

<style scoped lang="less">
/* 留白归外壳与页签容器：本面板只负责排版，不再叠第二层 padding */
.seo-pages {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  min-width: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  /* 玻璃工具条：只承载筛选控件；下面的内容卡与摘要条仍是纯白 / 纯色不透明 */
  &__toolbar {
    padding: 8px 10px;
    background: var(--ui-glass-popover-bg);
    border: 1px solid var(--ui-glass-border);
    border-radius: var(--ui-radius-tile);
    box-shadow: var(--ui-shadow-control);
    -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
    backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));

    :deep(.admin-filter-bar) {
      margin-bottom: 0;
    }

    :deep(.ant-select-selector),
    :deep(.ant-input-affix-wrapper),
    :deep(.ant-input) {
      color: var(--ui-label) !important;
      font-size: var(--ui-font-body) !important;
      background: var(--ui-control-bg) !important;
      border-color: var(--ui-control-border) !important;
      border-radius: var(--ui-radius-field) !important;
    }
  }

  /* 内容卡（UiCard）：纯白不透明、细描边、卡片圆角；卡内用细分割线排列表 */
  &__card {
    overflow: hidden;

    :deep(.ui-card__header) {
      align-items: center;
      padding: 12px 16px 11px;
      margin-bottom: 0;
      border-bottom: 1px solid var(--ui-hairline);
    }

    :deep(.ui-card__body) {
      min-width: 0;
      padding: 0;
    }
  }

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 12px;
    min-width: 0;
  }

  &__title {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.3;
    letter-spacing: -0.015em;
  }

  &__subtitle {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 20px;
    padding: 9px 16px;
    background: var(--ui-surface-subtle);
    border-bottom: 1px solid var(--ui-hairline);
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    font-variant-numeric: tabular-nums;

    strong {
      color: var(--ui-label);
      font-weight: 600;

      &.is-good {
        color: var(--ui-green-text);
      }
      &.is-fair {
        color: var(--ui-orange-text);
      }
      &.is-poor {
        color: var(--ui-danger-text);
      }
      &.is-muted {
        color: var(--ui-label-3);
      }
    }
  }

  &__card :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-surface);
    border-radius: 0;
  }

  &__card :deep(.ant-table-container) {
    border: 0 !important;
    border-radius: 0 !important;
  }

  &__card :deep(.ant-table-thead > tr > th) {
    padding: 9px 12px;
    color: var(--ui-label-2) !important;
    font-size: var(--ui-font-caption);
    font-weight: 600;
    white-space: nowrap;
    background: var(--ui-surface-subtle) !important;
    border-bottom: 1px solid var(--ui-hairline);
  }

  &__card :deep(.ant-table-thead > tr > th::before) {
    background: var(--ui-hairline) !important;
  }

  &__card :deep(.ant-table-tbody > tr > td) {
    padding: 9px 12px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
    vertical-align: top;
    background: var(--ui-surface);
    border-bottom: 1px solid var(--ui-hairline);
    transition: background var(--ui-dur-fast) ease;
  }

  &__card :deep(.ant-table-tbody > tr:hover > td) {
    background: var(--ui-fill-hover) !important;
  }

  &__card :deep(.ant-table-tbody > tr.ant-table-placeholder > td),
  &__card :deep(.ant-table-tbody > tr.ant-table-placeholder:hover > td) {
    background: var(--ui-surface) !important;
  }

  &__card :deep(.ant-table-pagination.ant-pagination) {
    margin: 12px 16px !important;
  }
}

.seo-summary-item {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  white-space: nowrap;
}

.seo-score {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 38px;
  padding: 1px 6px;
  border-radius: var(--ui-radius-sm);
  border: 1px solid currentColor;
  background: var(--ui-surface);
  font-size: var(--ui-font-caption);
  font-weight: 600;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;

  &.is-good {
    color: var(--ui-green-text);
  }
  &.is-fair {
    color: var(--ui-orange-text);
  }
  &.is-poor {
    color: var(--ui-danger-text);
  }
  &.is-muted {
    color: var(--ui-label-3);
  }
}

.seo-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  &__link {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--ui-accent-text);
    text-decoration: none;
    transition: color var(--ui-dur-fast) ease;

    &:hover {
      text-decoration: underline;
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: 2px;
      border-radius: var(--ui-radius-sm);
    }
  }

  &__ellipsis {
    overflow: hidden;
    display: block;
    text-overflow: ellipsis;
    white-space: nowrap;

    &.is-empty {
      color: var(--ui-label-3);
    }
  }

  &__sub {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
    word-break: break-all;
  }
}

.seo-len {
  &.is-ok {
    color: var(--ui-green-text);
  }
  &.is-warn {
    color: var(--ui-orange-text);
  }
}

.seo-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;

  :deep(.ant-tag) {
    margin-inline-end: 0;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .seo-pages__toolbar {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .seo-pages__card :deep(.ant-table-tbody > tr > td),
  .seo-cell__link {
    transition: none;
  }
}
</style>
