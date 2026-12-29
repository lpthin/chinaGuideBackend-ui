<script setup lang="ts">
/**
 * 搜索表现：外部平台（GSC / Bing / 百度 / CrUX）的接入配置与真实数据展示。
 * 未接入的平台只显示未接入与原因，不伪造数据；没有 seo:external:manage 权限时只读。
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import { describeHttpError } from '../../api/http'
import seoDiagnosticApi from '../../api/seoDiagnostic'
import type {
  SeoCruxMetric,
  SeoProviderDetail,
  SeoProviderField,
  SeoSearchResponse
} from '../../api/seoDiagnostic'
import StateBlock from '../../components/StateBlock.vue'
import { useAuthStore } from '../../stores/auth'
import { PH_NOT_MEASURED } from '../../utils/display'
import {
  cruxRatingMeta,
  dateText,
  dateTimeText,
  numText,
  posText,
  providerStatusMeta,
  ratioText
} from './seoModel'

const props = withDefaults(
  defineProps<{
    days?: number
    refreshTick?: number
  }>(),
  { days: 30, refreshTick: 0 }
)

const emit = defineEmits<{
  (e: 'changed'): void
}>()

const auth = useAuthStore()
const canManage = computed(() => auth.hasPermission('seo:external:manage'))

const loading = ref(false)
const error = ref<string | null>(null)
const data = ref<SeoSearchResponse | null>(null)
const providers = ref<SeoProviderDetail[]>([])
const providersRef = ref<HTMLElement | null>(null)

const syncingProvider = ref<string | null>(null)
const modalOpen = ref(false)
const saving = ref(false)
const editing = ref<SeoProviderDetail | null>(null)
const form = reactive<Record<string, string>>({})

let seq = 0

const hasSite = computed(() => data.value?.hasSite !== false)
const modalFields = computed<SeoProviderField[]>(() => editing.value?.fields || [])
const modalTitle = computed(() => {
  const name = editing.value?.label || '外部平台'
  return editing.value?.connected ? `${name} · 编辑接入配置` : `${name} · 接入配置`
})

function configuredFields(p: SeoProviderDetail): SeoProviderField[] {
  return (p.fields || []).filter((f) => f.hasValue)
}

function fieldDisplay(f: SeoProviderField): string {
  if (f.secret) return f.masked || '已保存（不回显）'
  return f.value || f.masked || '未填写'
}

async function load() {
  const my = ++seq
  loading.value = true
  error.value = null
  try {
    const searchRes = await seoDiagnosticApi.search({ days: props.days })
    if (my !== seq) return
    data.value = searchRes
    if (searchRes.hasSite) {
      const provRes = await seoDiagnosticApi.providers()
      if (my !== seq) return
      providers.value = provRes.providers || []
    } else {
      providers.value = []
    }
  } catch (e) {
    if (my !== seq) return
    error.value = describeHttpError(e)
  } finally {
    if (my === seq) loading.value = false
  }
}

function openConnect(p: SeoProviderDetail) {
  editing.value = p
  Object.keys(form).forEach((k) => delete form[k])
  for (const f of p.fields || []) {
    // 密钥类字段不回显，留空表示沿用已保存的值
    form[f.key] = f.secret ? '' : f.value || ''
  }
  modalOpen.value = true
}

function scrollToProviders() {
  providersRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function providerMatching(pattern: RegExp): SeoProviderDetail | undefined {
  return providers.value.find((p) => pattern.test(`${p.provider} ${p.label}`))
}

/**
 * 未测量块的直达动作：找得到对应平台且有权限就直接接入/同步；
 * 没权限或词表里没这个平台就滚到上方接入区，不让人对着一句「先在上方接入」自己找。
 */
function fixProvider(pattern: RegExp) {
  const target = providerMatching(pattern)
  if (!target) {
    scrollToProviders()
    return
  }
  if (!canManage.value) {
    scrollToProviders()
    return
  }
  if (target.connected) {
    void runSync(target)
  } else {
    openConnect(target)
  }
}

async function submitConnection() {
  const target = editing.value
  if (!target) return
  const missing: string[] = []
  for (const f of modalFields.value) {
    const filled = (form[f.key] || '').trim()
    if (f.required && !f.hasValue && !filled) missing.push(f.label)
  }
  if (missing.length) {
    message.warning(`请填写必填项：${missing.join('、')}`)
    return
  }
  const payload: Record<string, string> = {}
  for (const f of modalFields.value) {
    const v = (form[f.key] || '').trim()
    if (v) payload[f.key] = v
  }
  saving.value = true
  try {
    const res = await seoDiagnosticApi.saveConnection(target.provider, payload)
    message.success(res.message || '接入配置已保存')
    modalOpen.value = false
    await load()
    emit('changed')
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    saving.value = false
  }
}

async function runSync(p: SeoProviderDetail) {
  if (syncingProvider.value) return
  syncingProvider.value = p.provider
  try {
    const res = await seoDiagnosticApi.sync(p.provider, { days: props.days })
    if (res.success) {
      message.success(res.message || `${p.label} 同步完成`)
    } else {
      message.warning(res.message || res.lastError || `${p.label} 同步失败，请检查凭据或配额`)
    }
    await load()
    emit('changed')
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    syncingProvider.value = null
  }
}

async function doDisconnect(p: SeoProviderDetail) {
  try {
    const res = await seoDiagnosticApi.disconnect(p.provider)
    message.success(res.message || `${p.label} 已断开`)
    await load()
    emit('changed')
  } catch (e) {
    message.error(describeHttpError(e))
  }
}

function cruxValueText(m: SeoCruxMetric): string {
  if (m.value === null || m.value === undefined) return PH_NOT_MEASURED
  const n = Number(m.value)
  if (!Number.isFinite(n)) return PH_NOT_MEASURED
  const text = m.unit === 'ms' ? String(Math.round(n)) : String(Math.round(n * 1000) / 1000)
  return m.unit ? `${text} ${m.unit}` : text
}

const searchBlock = computed(() => data.value?.search || null)
const pushBlock = computed(() => data.value?.push || null)
const cruxBlock = computed(() => data.value?.crux || null)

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
  <div class="seo-search">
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
        <div v-if="!canManage" class="seo-search__notice">
          当前账号只有查看权限：可以查看接入状态与搜索表现；接入、修改凭据、同步与断开需要「外部平台接入管理」权限（seo:external:manage）。
        </div>

        <div class="seo-search__section">
          <div class="seo-block-head">
            <h3>外部平台接入</h3>
            <span>接入后拉取真实搜索表现、主动推送结果与真实用户体验指标；未接入的平台不会伪造数据</span>
          </div>
          <div ref="providersRef" class="seo-providers">
            <div v-for="p in providers" :key="p.provider" class="seo-provider">
              <div class="seo-provider__head">
                <div class="seo-provider__name">
                  <strong>{{ p.label }}</strong>
                  <a-tag :color="providerStatusMeta(p).color">{{ providerStatusMeta(p).label }}</a-tag>
                </div>
                <a-tooltip :title="canManage ? '' : '需要 seo:external:manage 权限'">
                  <div class="seo-provider__actions">
                    <template v-if="!p.connected">
                      <a-button type="primary" size="small" :disabled="!canManage" @click="openConnect(p)">
                        接入配置
                      </a-button>
                    </template>
                    <template v-else>
                      <a-button
                        type="primary"
                        size="small"
                        :loading="syncingProvider === p.provider"
                        :disabled="!canManage"
                        @click="runSync(p)"
                      >
                        立即同步
                      </a-button>
                      <a-button size="small" :disabled="!canManage" @click="openConnect(p)">编辑凭据</a-button>
                      <a-popconfirm
                        title="断开后会清除该平台已同步的指标，确定断开？"
                        ok-text="断开"
                        cancel-text="取消"
                        @confirm="doDisconnect(p)"
                      >
                        <a-button size="small" danger :disabled="!canManage">断开</a-button>
                      </a-popconfirm>
                    </template>
                  </div>
                </a-tooltip>
              </div>
              <div class="seo-provider__desc">{{ p.description }}</div>

              <div v-if="p.connected" class="seo-provider__meta">
                <div v-if="configuredFields(p).length" class="seo-provider__fields">
                  <span v-for="f in configuredFields(p)" :key="f.key" class="seo-provider__field">
                    {{ f.label }}：{{ fieldDisplay(f) }}
                  </span>
                </div>
                <div>最近同步：{{ p.lastSyncAt ? dateTimeText(p.lastSyncAt) : '尚未同步' }}</div>
                <div v-if="p.lastError" class="seo-provider__error">
                  最近错误（{{ dateTimeText(p.lastErrorAt) }}）：{{ p.lastError }}
                </div>
              </div>
              <div v-else class="seo-provider__meta">
                <div>未接入：{{ p.helpUrl ? '按接入说明填写凭据后即可拉取真实数据' : '填写凭据后即可拉取真实数据' }}</div>
              </div>

              <a
                v-if="p.helpUrl"
                class="seo-provider__help"
                :href="p.helpUrl"
                target="_blank"
                rel="noopener noreferrer"
              >
                查看接入说明
              </a>
            </div>
          </div>
        </div>

        <div class="seo-search__section">
          <div class="seo-block-head">
            <h3>自然搜索表现</h3>
            <span>真实点击、展示、CTR、平均排名与热门查询词 / 页面，数据来自已接入并同步的搜索平台</span>
          </div>
          <template v-if="searchBlock && searchBlock.available">
            <div class="seo-search__source">
              <a-tag color="blue">{{ searchBlock.providerLabel || searchBlock.provider }}</a-tag>
              <span v-if="searchBlock.periodStart || searchBlock.periodEnd">
                周期 {{ dateText(searchBlock.periodStart) }} ~ {{ dateText(searchBlock.periodEnd) }}
              </span>
              <span v-if="searchBlock.syncedAt">同步于 {{ dateTimeText(searchBlock.syncedAt) }}</span>
            </div>
            <div class="seo-search__kpis">
              <div class="seo-search-kpi">
                <div class="seo-search-kpi__label">点击次数</div>
                <div class="seo-search-kpi__value">{{ numText(searchBlock.clicks) }}</div>
                <div class="seo-search-kpi__hint">用户在搜索结果中点击站点的次数</div>
              </div>
              <div class="seo-search-kpi">
                <div class="seo-search-kpi__label">展示次数</div>
                <div class="seo-search-kpi__value">{{ numText(searchBlock.impressions) }}</div>
                <div class="seo-search-kpi__hint">站点在搜索结果中被展示的次数</div>
              </div>
              <div class="seo-search-kpi">
                <div class="seo-search-kpi__label">点击率 CTR</div>
                <div class="seo-search-kpi__value">{{ ratioText(searchBlock.ctr) }}</div>
                <div class="seo-search-kpi__hint">点击 ÷ 展示，反映标题与描述的吸引力</div>
              </div>
              <div class="seo-search-kpi">
                <div class="seo-search-kpi__label">平均排名</div>
                <div class="seo-search-kpi__value">{{ posText(searchBlock.position) }}</div>
                <div class="seo-search-kpi__hint">越小越靠前（1 为第一位）</div>
              </div>
            </div>

            <div class="seo-search__grid">
              <div class="seo-search__card">
                <div class="seo-block-head">
                  <h3>热门查询词</h3>
                  <span>展示或点击最高的查询词，用于内容选题与标题优化</span>
                </div>
                <StateBlock
                  v-if="!(searchBlock.topQueries || []).length"
                  state="empty"
                  title="该周期没有查询词数据"
                  detail="平台尚未返回查询词明细，或周期内没有展示"
                  next="同步更长周期后再看，或检查站点是否已被收录"
                />
                <div v-else class="seo-table-wrap">
                  <table class="seo-plain-table">
                    <thead>
                      <tr>
                        <th>查询词</th>
                        <th style="width: 72px">点击</th>
                        <th style="width: 78px">展示</th>
                        <th style="width: 78px">CTR</th>
                        <th style="width: 82px">平均排名</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(row, idx) in searchBlock.topQueries" :key="`q-${idx}`">
                        <td><span class="seo-break">{{ row.query || '-' }}</span></td>
                        <td><strong>{{ numText(row.clicks) }}</strong></td>
                        <td>{{ numText(row.impressions) }}</td>
                        <td>{{ ratioText(row.ctr) }}</td>
                        <td>{{ posText(row.position) }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div class="seo-search__card">
                <div class="seo-block-head">
                  <h3>热门页面</h3>
                  <span>自然搜索流量最高的页面，优先优化它们的元信息与内容</span>
                </div>
                <StateBlock
                  v-if="!(searchBlock.topPages || []).length"
                  state="empty"
                  title="该周期没有页面数据"
                  detail="平台尚未返回页面维度明细，或周期内没有展示"
                  next="同步更长周期后再看"
                />
                <div v-else class="seo-table-wrap">
                  <table class="seo-plain-table">
                    <thead>
                      <tr>
                        <th>页面</th>
                        <th style="width: 72px">点击</th>
                        <th style="width: 78px">展示</th>
                        <th style="width: 78px">CTR</th>
                        <th style="width: 82px">平均排名</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(row, idx) in searchBlock.topPages" :key="`p-${idx}`">
                        <td><span class="seo-break">{{ row.page || '-' }}</span></td>
                        <td><strong>{{ numText(row.clicks) }}</strong></td>
                        <td>{{ numText(row.impressions) }}</td>
                        <td>{{ ratioText(row.ctr) }}</td>
                        <td>{{ posText(row.position) }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div class="seo-search__card seo-search__trend">
              <div class="seo-block-head">
                <h3>每日搜索趋势</h3>
                <span>观察点击与展示的走势，判断内容或算法变化带来的影响</span>
              </div>
              <StateBlock
                v-if="!(searchBlock.trend || []).length"
                state="empty"
                title="该周期没有每日趋势"
                detail="平台尚未返回按日明细，或周期过短"
                next="同步更长周期后再看"
              />
              <div v-else class="seo-table-wrap seo-scroll">
                <table class="seo-plain-table">
                  <thead>
                    <tr>
                      <th style="width: 110px">日期</th>
                      <th style="width: 84px">点击</th>
                      <th style="width: 90px">展示</th>
                      <th style="width: 84px">CTR</th>
                      <th style="width: 88px">平均排名</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in searchBlock.trend" :key="row.date">
                      <td>{{ dateText(row.date) }}</td>
                      <td><strong>{{ numText(row.clicks) }}</strong></td>
                      <td>{{ numText(row.impressions) }}</td>
                      <td>{{ ratioText(row.ctr) }}</td>
                      <td>{{ posText(row.position) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </template>
          <StateBlock
            v-else
            state="not-measured"
            title="暂无自然搜索表现数据"
            :detail="searchBlock?.reason || '尚未接入 Google Search Console、Bing Webmaster 或百度搜索资源平台并完成同步'"
            next="先在上方接入搜索平台并点击「立即同步」，这里会展示真实点击、展示、CTR、排名与趋势"
          >
            <a-button size="small" type="primary" @click="fixProvider(/gsc|google|search console|bing|baidu|百度/i)">
              {{ canManage ? '去接入/同步搜索平台' : '查看接入状态' }}
            </a-button>
          </StateBlock>
        </div>

        <div class="seo-search__grid">
          <div class="seo-search__card">
            <div class="seo-block-head">
              <h3>百度主动推送</h3>
              <span>把 sitemap 中的 URL 主动提交给百度，缩短百度发现新内容的时间</span>
            </div>
            <template v-if="pushBlock && pushBlock.available">
              <div class="seo-search__source">
                <a-tag color="blue">{{ pushBlock.providerLabel || '百度搜索资源平台' }}</a-tag>
                <span v-if="pushBlock.periodStart || pushBlock.periodEnd">
                  周期 {{ dateText(pushBlock.periodStart) }} ~ {{ dateText(pushBlock.periodEnd) }}
                </span>
                <span v-if="pushBlock.syncedAt">同步于 {{ dateTimeText(pushBlock.syncedAt) }}</span>
              </div>
              <div class="seo-push">
                <div class="seo-push__item">
                  <span>成功推送</span>
                  <strong>{{ numText(pushBlock.success) }}</strong>
                </div>
                <div class="seo-push__item">
                  <span>本次提交</span>
                  <strong>{{ numText(pushBlock.submitted) }}</strong>
                </div>
                <div class="seo-push__item">
                  <span>剩余配额</span>
                  <strong>{{ numText(pushBlock.remain) }}</strong>
                </div>
              </div>
              <div v-if="pushBlock.message" class="seo-search__reason">{{ pushBlock.message }}</div>
            </template>
            <StateBlock
              v-else
              state="not-measured"
              title="百度主动推送未运行"
              :detail="pushBlock?.reason || '尚未接入百度搜索资源平台并同步'"
              next="在上方接入百度搜索资源平台后点击「立即同步」，会把 sitemap 中 URL 主动提交给百度"
            >
              <a-button size="small" type="primary" @click="fixProvider(/baidu|百度/i)">
                {{ canManage ? '去接入/同步百度平台' : '查看接入状态' }}
              </a-button>
            </StateBlock>
          </div>

          <div class="seo-search__card">
            <div class="seo-block-head">
              <h3>Core Web Vitals（真实用户体验）</h3>
              <span>LCP / INP / CLS 是 Google 页面体验信号，数据来自 Chrome UX Report</span>
            </div>
            <template v-if="cruxBlock && cruxBlock.available">
              <div class="seo-search__source">
                <a-tag color="blue">{{ cruxBlock.providerLabel || 'Chrome UX Report' }}</a-tag>
                <span v-if="cruxBlock.origin">{{ cruxBlock.origin }}</span>
                <span v-if="cruxBlock.syncedAt">同步于 {{ dateTimeText(cruxBlock.syncedAt) }}</span>
              </div>
              <div class="seo-crux">
                <div v-for="m in cruxBlock.metrics || []" :key="m.key" class="seo-crux__item">
                  <div class="seo-crux__head">
                    <span class="seo-crux__label">{{ m.label }}</span>
                    <a-tag :color="cruxRatingMeta(m.rating).color">{{ cruxRatingMeta(m.rating).label }}</a-tag>
                  </div>
                  <div class="seo-crux__value">{{ cruxValueText(m) }}</div>
                  <div class="seo-crux__hint">
                    良好 ≤ {{ m.thresholdGood }}{{ m.unit }} · 差 &gt; {{ m.thresholdPoor }}{{ m.unit }}
                  </div>
                </div>
                <div v-if="!(cruxBlock.metrics || []).length" class="seo-search__reason">
                  本次同步没有返回指标，请稍后重试同步。
                </div>
              </div>
            </template>
            <StateBlock
              v-else
              state="not-measured"
              title="暂无 Core Web Vitals 数据"
              :detail="cruxBlock?.reason || '尚未接入 Chrome UX Report 并同步'"
              next="在上方接入 Chrome UX Report 后点击「立即同步」，按站点 origin 拉取真实用户体验指标"
            >
              <a-button size="small" type="primary" @click="fixProvider(/crux|chrome/i)">
                {{ canManage ? '去接入/同步 CrUX' : '查看接入状态' }}
              </a-button>
            </StateBlock>
          </div>
        </div>
      </template>
    </a-spin>

    <a-modal
      v-model:open="modalOpen"
      :title="modalTitle"
      :confirm-loading="saving"
      ok-text="保存并启用"
      cancel-text="取消"
      :width="560"
      @ok="submitConnection"
    >
      <div v-if="editing" class="seo-modal">
        <div class="seo-modal__desc">{{ editing.description }}</div>
        <div v-for="f in modalFields" :key="f.key" class="seo-modal__field">
          <label class="seo-modal__label">
            <span>{{ f.label }}</span>
            <em v-if="f.required">*</em>
          </label>
          <a-input-password
            v-if="f.secret"
            v-model:value="form[f.key]"
            :placeholder="f.hasValue ? `已保存：${f.masked || '已加密'}（留空沿用）` : f.placeholder"
            autocomplete="new-password"
          />
          <a-input
            v-else
            v-model:value="form[f.key]"
            :placeholder="f.placeholder"
            autocomplete="off"
          />
          <div v-if="f.hint" class="seo-modal__hint">{{ f.hint }}</div>
        </div>
        <a-alert
          v-if="editing.helpUrl"
          type="info"
          show-icon
          :message="`凭据获取方式：前往 ${editing.label} 开放平台按接入说明创建并复制`"
        />
        <div v-if="!editing.fields || !editing.fields.length" class="seo-modal__hint">
          该平台无需填写凭据，直接保存即可启用。
        </div>
      </div>
    </a-modal>
  </div>
</template>

<style scoped lang="less">
.seo-search {
  &__notice {
    margin-bottom: 14px;
    padding: 8px 12px;
    border: 1px solid var(--admin-warning-border, #ffe58f);
    border-radius: var(--admin-radius-control, 8px);
    background: var(--admin-warning-bg, #fffbe6);
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    line-height: 1.6;
  }

  &__section {
    margin-bottom: 20px;
  }

  &__source {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    margin-bottom: 10px;
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
  }

  &__kpis {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: 12px;
    margin-bottom: 14px;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
    gap: 16px;
    margin-bottom: 16px;
  }

  &__card {
    padding: 14px 16px;
    border: 1px solid var(--admin-border-soft, #e4e9f2);
    border-radius: var(--admin-radius-control, 8px);
    background: var(--admin-surface, #fff);
    min-width: 0;
  }

  &__trend {
    margin-bottom: 16px;
  }

  &__reason {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    line-height: 1.6;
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

.seo-providers {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 14px;
}

.seo-provider {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid var(--admin-border-soft, #e4e9f2);
  border-radius: var(--admin-radius-control, 8px);
  background: var(--admin-surface, #fff);
  min-width: 0;

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  &__name {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-body, 14px);

    :deep(.ant-tag) {
      margin-inline-end: 0;
    }
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__desc {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    line-height: 1.6;
  }

  &__meta {
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--admin-text-muted, #8c99ae);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
  }

  &__fields {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    color: var(--admin-text-secondary);
  }

  &__field {
    word-break: break-all;
  }

  &__error {
    padding: 6px 8px;
    border-radius: 6px;
    background: var(--admin-danger-bg, #fff2f0);
    color: var(--admin-danger-text, #ff4d4f);
    word-break: break-all;
  }

  &__help {
    align-self: flex-start;
    color: var(--admin-primary, #245bff);
    font-size: var(--admin-font-size-caption);
  }
}

.seo-search-kpi {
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

.seo-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--admin-border-soft, #e4e9f2);
  border-radius: var(--admin-radius-control, 8px);
}

.seo-scroll {
  max-height: 320px;
  overflow-y: auto;

  thead th {
    position: sticky;
    top: 0;
    z-index: 1;
  }
}

.seo-plain-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--admin-font-size-dense, 13px);

  th,
  td {
    padding: 8px 10px;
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
}

.seo-break {
  word-break: break-all;
}

.seo-push {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 8px;

  &__item {
    flex: 1 1 120px;
    padding: 10px 12px;
    border: 1px solid var(--admin-border-soft, #e4e9f2);
    border-radius: var(--admin-radius-control, 8px);
    background: var(--admin-surface-subtle, #f6f8fc);

    span {
      display: block;
      color: var(--admin-text-secondary);
      font-size: var(--admin-font-size-caption);
    }

    strong {
      display: block;
      margin-top: 2px;
      color: var(--admin-text-primary);
      font-size: var(--admin-font-size-title, 18px);
    }
  }
}

.seo-crux {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 12px;

  &__item {
    padding: 10px 12px;
    border: 1px solid var(--admin-border-soft, #e4e9f2);
    border-radius: var(--admin-radius-control, 8px);
    background: var(--admin-surface-subtle, #f6f8fc);
  }

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;

    :deep(.ant-tag) {
      margin-inline-end: 0;
    }
  }

  &__label {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
  }

  &__value {
    margin: 4px 0;
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-title, 18px);
    font-weight: 700;
  }

  &__hint {
    color: var(--admin-text-muted, #8c99ae);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
  }
}

.seo-modal {
  display: flex;
  flex-direction: column;
  gap: 12px;

  &__desc {
    color: var(--admin-text-secondary);
    font-size: var(--admin-font-size-caption);
    line-height: 1.6;
  }

  &__field {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  &__label {
    color: var(--admin-text-primary);
    font-size: var(--admin-font-size-dense, 13px);
    font-weight: 500;

    em {
      margin-left: 2px;
      color: var(--admin-danger-text, #ff4d4f);
      font-style: normal;
    }
  }

  &__hint {
    color: var(--admin-text-muted, #8c99ae);
    font-size: var(--admin-font-size-caption);
    line-height: 1.5;
  }
}
</style>
