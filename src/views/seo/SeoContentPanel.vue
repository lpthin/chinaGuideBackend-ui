<script setup lang="ts">
/**
 * 内容与站内结构：文章/案例的 SEO 元信息覆盖率、正文质量，以及站内链接与重复元信息检查。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { describeHttpError } from '../../api/http'
import seoDiagnosticApi from '../../api/seoDiagnostic'
import type { SeoContentResponse, SeoIssueRow } from '../../api/seoDiagnostic'
import StateBlock from '../../components/StateBlock.vue'
import { pctOrZero, pctText, progressColor, severityMeta } from './seoModel'

const props = withDefaults(
  defineProps<{
    days?: number
    refreshTick?: number
  }>(),
  { days: 30, refreshTick: 0 }
)

const emit = defineEmits<{
  (e: 'locate-issue', issue: SeoIssueRow): void
}>()

const loading = ref(false)
const error = ref<string | null>(null)
const data = ref<SeoContentResponse | null>(null)

let seq = 0

const hasSite = computed(() => data.value?.hasSite !== false)

const structureCards = computed(() => {
  const s = data.value?.structure
  if (!s) return []
  return [
    { key: 'pages', label: '页面数', value: s.pages, hint: '当前站点已发布页面' },
    { key: 'navVisiblePages', label: '导航可见页面', value: s.navVisiblePages, hint: '能从主导航直接到达的页面' },
    { key: 'urls', label: '可索引 URL', value: s.urls, hint: '页面 + 文章 + 案例合计' },
    { key: 'totalInternalLinks', label: '站内链总数', value: s.totalInternalLinks, hint: '页面与内容正文中的内链数量' },
    { key: 'articlesWithInternalLink', label: '有内链文章', value: s.articlesWithInternalLink, hint: '至少含 1 条站内链的文章' },
    { key: 'articlesWithoutInternalLink', label: '无内链文章', value: s.articlesWithoutInternalLink, hint: '缺少站内链接、权重传递断点' },
    { key: 'duplicateTitles', label: '重复标题', value: s.duplicateTitles, hint: '多个 URL 共用同一标题' },
    { key: 'duplicateDescriptions', label: '重复描述', value: s.duplicateDescriptions, hint: '多个 URL 共用同一 SEO 描述' },
    { key: 'shortContent', label: '正文过短内容', value: s.shortContent, hint: '正文不足 300 字，难以形成排名竞争力' }
  ]
})

const statRows = computed(() => {
  const a = data.value?.articles
  const c = data.value?.cases
  if (!a || !c) return []
  return [
    { key: 'total', label: '内容数量', kind: 'number', article: a.total, kase: c.total, hint: '已发布的文章 / 案例数' },
    {
      key: 'seoTitleCoverage',
      label: 'SEO 标题覆盖率',
      kind: 'pct',
      article: a.seoTitleCoverage,
      kase: c.seoTitleCoverage,
      hint: '填写独立 SEO 标题的占比（建议 ≥ 90%）'
    },
    {
      key: 'seoDescriptionCoverage',
      label: 'SEO 描述覆盖率',
      kind: 'pct',
      article: a.seoDescriptionCoverage,
      kase: c.seoDescriptionCoverage,
      hint: '填写独立 SEO 描述的占比（建议 ≥ 90%）'
    },
    {
      key: 'schemaCoverage',
      label: '结构化数据覆盖率',
      kind: 'pct',
      article: a.schemaCoverage,
      kase: c.schemaCoverage,
      hint: '输出 Schema.org 标记、有机会出富摘要的占比'
    },
    {
      key: 'faqCoverage',
      label: 'FAQ 覆盖率',
      kind: 'pct',
      article: a.faqCoverage,
      kase: c.faqCoverage,
      hint: '带 FAQ 结构化内容的占比，利于长尾问答与 AI 引用'
    },
    {
      key: 'llmsSummaryCoverage',
      label: 'AI 摘要覆盖率',
      kind: 'pct',
      article: a.llmsSummaryCoverage,
      kase: c.llmsSummaryCoverage,
      hint: '带 AI 可读摘要（llms 摘要）的占比'
    },
    { key: 'avgContentLength', label: '平均正文长度', kind: 'number', article: a.avgContentLength, kase: c.avgContentLength, hint: '正文字符数均值' },
    { key: 'shortCount', label: '正文过短数量', kind: 'number', article: a.shortCount, kase: c.shortCount, hint: '正文不足 300 字的内容数' }
  ]
})

const issues = computed(() => data.value?.issues || [])

async function load() {
  const my = ++seq
  loading.value = true
  error.value = null
  try {
    const res = await seoDiagnosticApi.content({ days: props.days })
    if (my !== seq) return
    data.value = res
  } catch (e) {
    if (my !== seq) return
    error.value = describeHttpError(e)
  } finally {
    if (my === seq) loading.value = false
  }
}

watch(
  () => [props.days, props.refreshTick],
  () => {
    void load()
  }
)

onMounted(() => {
  void load()
})
</script>

<template>
  <div class="seo-content">
    <StateBlock v-if="error" state="error" :detail="error">
      <a-button size="small" @click="load">重试</a-button>
    </StateBlock>
    <StateBlock
      v-else-if="data && !hasSite"
      state="empty"
      title="暂无可以诊断的站点"
      :detail="data.message || undefined"
      next="先在右上角选择一个客户，并确认该客户已有对公众开放的站点"
    />
    <a-spin v-else :spinning="loading && !data">
      <template v-if="data">
        <div class="seo-content__block">
          <div class="seo-block-head">
            <h3>内容 SEO 覆盖率</h3>
            <span>文章与案例分开统计：元信息覆盖率越高，搜索结果里越容易拿到完整的标题与摘要</span>
          </div>
          <div class="seo-table-wrap">
            <table class="seo-plain-table">
              <thead>
                <tr>
                  <th>指标</th>
                  <th>文章</th>
                  <th>案例</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in statRows" :key="row.key">
                  <td>
                    <div class="seo-plain-table__label">{{ row.label }}</div>
                    <div class="seo-plain-table__hint">{{ row.hint }}</div>
                  </td>
                  <td>
                    <template v-if="row.kind === 'pct'">
                      <div class="seo-pct-cell">
                        <span class="seo-pct-cell__num">{{ pctText(row.article) }}</span>
                        <a-progress
                          :percent="pctOrZero(row.article)"
                          :show-info="false"
                          size="small"
                          :stroke-color="progressColor(row.article)"
                        />
                      </div>
                    </template>
                    <span v-else>{{ row.article }}</span>
                  </td>
                  <td>
                    <template v-if="row.kind === 'pct'">
                      <div class="seo-pct-cell">
                        <span class="seo-pct-cell__num">{{ pctText(row.kase) }}</span>
                        <a-progress
                          :percent="pctOrZero(row.kase)"
                          :show-info="false"
                          size="small"
                          :stroke-color="progressColor(row.kase)"
                        />
                      </div>
                    </template>
                    <span v-else>{{ row.kase }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="seo-content__block">
          <div class="seo-block-head">
            <h3>站内结构</h3>
            <span>站内链接与重复元信息决定爬虫能否发现更多 URL、权重能否在页面间流动</span>
          </div>
          <div class="seo-structure-grid">
            <div v-for="card in structureCards" :key="card.key" class="seo-structure-card">
              <div class="seo-structure-card__label">{{ card.label }}</div>
              <div class="seo-structure-card__value">{{ card.value }}</div>
              <div class="seo-structure-card__hint">{{ card.hint }}</div>
            </div>
          </div>
        </div>

        <div class="seo-content__block">
          <div class="seo-block-head">
            <h3>内容与结构问题</h3>
            <span>按严重程度与影响数量排序；修复建议可直接交给内容与开发同学</span>
          </div>
          <StateBlock
            v-if="!issues.length"
            state="empty"
            title="内容与站内结构暂未发现问题"
            detail="文章与案例的元信息、正文长度和站内链接检查均通过"
            next="发布新内容后回来刷新即可复检"
          />
          <div v-else class="seo-table-wrap">
            <table class="seo-plain-table">
              <thead>
                <tr>
                  <th style="width: 72px">严重度</th>
                  <th style="width: 240px">问题</th>
                  <th style="width: 88px">影响数量</th>
                  <th>修复建议</th>
                  <th style="width: 104px">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="issue in issues" :key="issue.code">
                  <td>
                    <a-tag :color="severityMeta(issue.severity).color">
                      {{ severityMeta(issue.severity).label }}
                    </a-tag>
                  </td>
                  <td>
                    <div>{{ issue.title }}</div>
                    <div v-if="issue.samples?.length" class="seo-plain-table__hint">
                      示例：{{ issue.samples.slice(0, 3).join('、') }}
                    </div>
                  </td>
                  <td><strong>{{ issue.count }}</strong></td>
                  <td>{{ issue.suggestion }}</td>
                  <td>
                    <a-button size="small" type="link" @click="emit('locate-issue', issue)">
                      去处理
                    </a-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
    </a-spin>
  </div>
</template>

<style scoped lang="less">
.seo-content {
  &__block {
    margin-bottom: 20px;

    &:last-child {
      margin-bottom: 0;
    }
  }
}

.seo-block-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  margin-bottom: 10px;

  h3 {
    margin: 0;
    font-size: var(--admin-font-size-title, 16px);
    color: var(--admin-text-primary);
  }

  span {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
  }
}

.seo-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--admin-border-soft, #e4e9f2);
  border-radius: var(--admin-radius-control, 8px);
}

.seo-plain-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--admin-font-size-dense, 13px);

  th,
  td {
    padding: 10px 12px;
    border-bottom: 1px solid var(--admin-border-soft, #e4e9f2);
    text-align: left;
    vertical-align: middle;
    color: var(--admin-text-primary);
  }

  th {
    background: var(--admin-surface-subtle, #f6f8fc);
    color: var(--admin-text-secondary);
    font-weight: 600;
    white-space: nowrap;
  }

  tbody tr:last-child td {
    border-bottom: none;
  }

  &__label {
    font-weight: 500;
  }

  &__hint {
    margin-top: 2px;
    color: var(--admin-text-muted, #8c99ae);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
  }
}

.seo-pct-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 160px;

  &__num {
    flex: none;
    width: 56px;
    font-weight: 600;
  }

  :deep(.ant-progress) {
    flex: 1;
    min-width: 80px;
    margin: 0;
  }
}

.seo-structure-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 12px;
}

.seo-structure-card {
  padding: 12px 14px;
  border: 1px solid var(--admin-border-soft, #e4e9f2);
  border-radius: var(--admin-radius-control, 8px);
  background: var(--admin-surface, #fff);

  &__label {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
  }

  &__value {
    margin: 4px 0;
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-display, 24px);
    font-weight: 700;
    line-height: 1.2;
  }

  &__hint {
    color: var(--admin-text-muted, #8c99ae);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
  }
}
</style>
