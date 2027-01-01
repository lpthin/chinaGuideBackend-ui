<script setup lang="ts">
/**
 * 法务页面：隐私政策与服务条款。
 *
 * 这两页是系统的默认能力——每个站点建出来就带一份按「本租户企业信息」生成的文案，
 * 公开页脚写死的 /p/privacy 与 /p/terms 因此永远不是空链。租户在这里只能改四格文字，
 * 版式、SEO 与页面结构仍归平台；改乱了可以一键恢复默认。
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import { CheckOutlined, HistoryOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiSegmented, UiSheet } from '../../components/ui'
import { describeHttpError } from '../../api/http'
import { legalPageApi, type LegalPage } from '../../api/portal'
import { langName, localeStateText } from '../../utils/localeStamps'
import { useAuthStore } from '../../stores/auth'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 嵌在「站点资料」的 tab 里时由外层页画标题，这一页不再重复一条页头
defineProps<{ embedded?: boolean }>()

type LegalSlug = 'privacy' | 'terms'

interface LegalFormState {
  exists: boolean
  title: string
  subtitle: string
  heading: string
  text: string
  version: number
  path: string
  updatedAt: string | null
}

const TABS: Array<{ key: LegalSlug; label: string }> = [
  { key: 'privacy', label: '隐私政策' },
  { key: 'terms', label: '服务条款' }
]
const SEGMENT_OPTIONS = TABS.map(tab => ({ label: tab.label, value: tab.key }))

const auth = useAuthStore()
// 默认法务文本的口径只在 copy/robot.ts 一份：首访说一句，全文靠页头问号复看
const robot = useRobotNotices()
/** 超管要先选定一家客户；租户账号只认自己那一家（与「企业信息」同一口径） */
const requestedTenantId = computed<number | null>(() => {
  if (auth.isSuperAdmin) return auth.selectedTenantId ?? null
  return auth.user?.tenantId ?? null
})

const notReadyNotice = computed(() => {
  if (requestedTenantId.value !== null) return ''
  return auth.isSuperAdmin
    ? '当前没有选定客户，这一屏不发请求。请在右上角选一家客户。'
    : '登录信息里没有客户编号，这一屏不发请求。'
})

function blankPage(path: string): LegalFormState {
  return {
    exists: false,
    title: '',
    subtitle: '',
    heading: '',
    text: '',
    version: 0,
    path,
    updatedAt: null
  }
}

const pages = reactive<Record<LegalSlug, LegalFormState>>({
  privacy: blankPage('/p/privacy'),
  terms: blankPage('/p/terms')
})

/** 顶部分段当前页：隐私政策 / 服务条款 */
const activeSlug = ref<LegalSlug>('privacy')
const activeTab = computed(() => TABS.find(tab => tab.key === activeSlug.value) ?? TABS[0])

function onSlugChange(value: string | number) {
  activeSlug.value = value === 'terms' ? 'terms' : 'privacy'
}

const loading = ref(false)
const saving = ref<LegalSlug | null>(null)
const resetting = ref<LegalSlug | null>(null)
/** 读失败的后端原话；非空时表单整组退场，保存也一起锁住 */
const readFailed = ref('')

/** 恢复默认确认 / 历史版本：都收进 Sheet */
const resetSheetOpen = ref(false)
const historyOpen = ref(false)

/** 保存成功后的对勾反馈 */
const savedSlug = ref<LegalSlug | null>(null)
let savedTimer: ReturnType<typeof setTimeout> | null = null
function markSaved(slug: LegalSlug) {
  savedSlug.value = slug
  if (savedTimer) clearTimeout(savedTimer)
  savedTimer = setTimeout(() => {
    if (savedSlug.value === slug) savedSlug.value = null
  }, 1800)
}

/** P1 语言档：默认看中文源页；切到英文时读 portal_page_translation 并单独保存译文 */
const viewLocale = ref('')
const sourceLocale = ref('zh-CN')
const translationState = ref('ok')
const legalLocaleSaving = ref(false)
const localizedMode = computed(() => !!viewLocale.value && viewLocale.value !== sourceLocale.value)

function onLegalLocaleChange(value: string) {
  viewLocale.value = value === sourceLocale.value ? '' : value
  load()
}

function applyRow(slug: LegalSlug, row: LegalPage) {
  const target = pages[slug]
  target.exists = true
  target.title = row.title ?? ''
  target.subtitle = row.subtitle ?? ''
  target.heading = row.heading ?? ''
  target.text = row.text ?? ''
  target.version = row.version ?? 0
  target.path = row.path || target.path
  target.updatedAt = row.updatedAt ?? null
}

async function load() {
  readFailed.value = ''
  loading.value = true
  pages.privacy = blankPage('/p/privacy')
  pages.terms = blankPage('/p/terms')
  if (requestedTenantId.value === null) {
    loading.value = false
    return
  }
  try {
    const rows = localizedMode.value
      ? await legalPageApi.listLocalized(requestedTenantId.value, viewLocale.value, 'all')
      : await legalPageApi.list(requestedTenantId.value)
    if (localizedMode.value && rows.length) {
      sourceLocale.value = rows[0].sourceLocale || 'zh-CN'
      translationState.value = rows[0].translationState || 'missing'
    } else {
      translationState.value = 'ok'
    }
    for (const row of rows ?? []) {
      if (row.slug === 'privacy' || row.slug === 'terms') {
        applyRow(row.slug, row)
      }
    }
  } catch (error) {
    readFailed.value = describeHttpError(error)
  } finally {
    loading.value = false
  }
}

async function save(slug: LegalSlug) {
  const form = pages[slug]
  if (!form.exists) {
    message.warning('这一页还没有生成，先点「恢复默认」再修改')
    return
  }
  if (!form.heading.trim() || !form.text.trim()) {
    message.warning('正文小标题与正文不能为空')
    return
  }
  const payload = {
    title: form.title.trim() || undefined,
    subtitle: form.subtitle.trim() || undefined,
    heading: form.heading.trim(),
    text: form.text.trim(),
    baseVersion: form.version
  }
  saving.value = slug
  if (localizedMode.value) legalLocaleSaving.value = true
  try {
    const saved = localizedMode.value
      ? await legalPageApi.saveTranslation(slug, viewLocale.value, payload, requestedTenantId.value)
      : await legalPageApi.save(slug, payload, requestedTenantId.value)
    applyRow(slug, saved)
    if (localizedMode.value) translationState.value = saved.translationState || 'ok'
    markSaved(slug)
    message.success(localizedMode.value ? `${langName(viewLocale.value)}译稿已保存` : `${saved.title}已保存`)
  } catch (error) {
    message.error(`保存失败：${describeHttpError(error)}`)
  } finally {
    saving.value = null
    legalLocaleSaving.value = false
  }
}

async function resetToDefault(slug: LegalSlug) {
  resetting.value = slug
  try {
    const saved = await legalPageApi.reset(slug, pages[slug].version, requestedTenantId.value)
    applyRow(slug, saved)
    message.success('已恢复系统默认（按当前企业信息重新生成）')
  } catch (error) {
    message.error(`恢复失败：${describeHttpError(error)}`)
  } finally {
    resetting.value = null
  }
}

async function confirmReset() {
  if (resetting.value) return
  await resetToDefault(activeSlug.value)
  resetSheetOpen.value = false
}

function formatTime(value: string | null) {
  if (!value) return '—'
  return value.replace('T', ' ').slice(0, 19)
}

onMounted(() => {
  const card = ROBOT_PAGE_CARDS['page.legal-page.intro']
  robot.announce(
    { key: 'page.legal-page.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  load()
})
watch(requestedTenantId, load)
onBeforeUnmount(() => {
  if (savedTimer) clearTimeout(savedTimer)
})
</script>

<template>
  <div class="legal-page-view">
    <PageTitle :embedded="embedded" />

    <a-alert
      v-if="notReadyNotice"
      type="info"
      show-icon
      :message="notReadyNotice"
      class="legal-notice"
    />

    <div v-else-if="readFailed" class="legal-failed">
      <a-alert type="error" show-icon :message="`读取失败：${readFailed}`" />
      <a-button class="retry-button" @click="load">重试</a-button>
    </div>

    <a-spin v-else :spinning="loading">
      <div class="legal-shell">
        <header class="legal-toolbar">
          <div class="legal-toolbar__left">
            <UiSegmented
              :model-value="activeSlug"
              :options="SEGMENT_OPTIONS"
              size="md"
              aria-label="法务页面切换"
              @update:model-value="onSlugChange"
            />
            <span class="legal-locale-switch">
              <span class="legal-locale-switch__label">语言档</span>
              <a-select
                :value="localizedMode ? viewLocale : sourceLocale"
                size="small"
                style="width: 150px"
                data-legal-locale-select
                @change="onLegalLocaleChange"
              >
                <a-select-option :value="sourceLocale">{{ langName(sourceLocale) }}（源语言）</a-select-option>
                <a-select-option v-if="sourceLocale !== 'en'" value="en">English（译文）</a-select-option>
              </a-select>
              <a-tag v-if="localizedMode" :color="translationState === 'ok' ? 'green' : translationState === 'stale' ? 'orange' : 'red'">
                {{ localeStateText(translationState) }}
              </a-tag>
            </span>
          </div>
          <div class="legal-toolbar__right">
            <button type="button" class="tool-btn" @click="historyOpen = true">
              <HistoryOutlined />
              历史版本
            </button>
            <a-button
              type="primary"
              class="legal-save-btn"
              :class="{ 'is-saved': savedSlug === activeSlug && saving !== activeSlug }"
              :loading="legalLocaleSaving || saving === activeSlug"
              :disabled="!pages[activeSlug].exists || readFailed !== ''"
              @click="save(activeSlug)"
            >
              <template #icon>
                <CheckOutlined v-if="savedSlug === activeSlug && saving !== activeSlug" />
              </template>
              保存{{ localizedMode ? `${langName(viewLocale)}译稿` : activeTab.label }}
            </a-button>
          </div>
        </header>

        <!-- 默认法务文本的生成口径已搬进引导机器人（页头问号可复看）；这里只留一行去处 -->
        <p class="legal-intro-line">
          两页文案由系统按「企业信息」生成，变更后点「恢复默认」即可重写
          <router-link class="intro-link" to="/workspace/portal/company">去核对企业信息 →</router-link>
        </p>

        <a-alert
          v-if="localizedMode && (translationState === 'missing' || translationState === 'failed')"
          type="warning"
          show-icon
          class="legal-missing"
          :message="`英文译文${localeStateText(translationState)}，当前显示回退的中文源文`"
          description="可直接在下方填写英文文案并保存，保存后写入 portal_page_translation；不影响中文源页。"
        />

        <div class="legal-work">
          <UiCard class="legal-editor-card" padding="md">
            <template #header>
              <div class="legal-card-head">
                <h2 class="legal-card-title">{{ activeTab.label }}</h2>
                <div class="legal-meta">
                  <span class="meta-pill">公开地址 {{ pages[activeSlug].path }}</span>
                  <span class="meta-item">版本 v{{ pages[activeSlug].version || '—' }}</span>
                  <span class="meta-item">最后更新 {{ formatTime(pages[activeSlug].updatedAt) }}</span>
                </div>
              </div>
            </template>

            <a-alert
              v-if="!pages[activeSlug].exists"
              type="warning"
              show-icon
              class="legal-missing"
              message="这一页还没有生成或不是标准法务版式，请先点「恢复默认」。"
            />

            <a-form layout="vertical" class="legal-form">
              <a-row :gutter="16">
                <a-col :xs="24" :md="12">
                  <a-form-item label="页面标题">
                    <a-input
                      v-model:value="pages[activeSlug].title"
                      :maxlength="200"
                      placeholder="例如：隐私政策"
                    />
                  </a-form-item>
                </a-col>
                <a-col :xs="24" :md="12">
                  <a-form-item label="生效日期与版本">
                    <a-input
                      v-model:value="pages[activeSlug].subtitle"
                      :maxlength="200"
                      placeholder="例如：生效日期：2026-11-24　版本 1.0"
                    />
                  </a-form-item>
                </a-col>
              </a-row>

              <a-form-item label="正文小标题">
                <a-input
                  v-model:value="pages[activeSlug].heading"
                  :maxlength="200"
                  placeholder="例如：河南祈飞科技有限公司 隐私政策"
                />
              </a-form-item>

              <a-form-item label="正文">
                <a-textarea
                  v-model:value="pages[activeSlug].text"
                  :maxlength="20000"
                  show-count
                  :auto-size="{ minRows: 18, maxRows: 40 }"
                  placeholder="法务正文"
                />
              </a-form-item>

              <div v-if="!localizedMode" class="legal-actions">
                <button
                  type="button"
                  class="tool-btn"
                  :disabled="!pages[activeSlug].exists || readFailed !== '' || resetting === activeSlug"
                  @click="resetSheetOpen = true"
                >
                  <ReloadOutlined />
                  恢复默认
                </button>
                <span class="legal-actions__hint">将按当前企业信息重新生成整页文案</span>
              </div>

              <details class="legal-typo-note">
                <summary>排版说明</summary>
                <ul>
                  <li>版式、SEO 与页面结构由平台统一生成，这里只改标题、生效日期、正文小标题与正文四格文字。</li>
                  <li>正文按纯文本保存，换行与空行会原样显示在公开页。</li>
                  <li>恢复默认会按当前「企业信息」重新生成整页文案，并覆盖你改过的内容。</li>
                </ul>
              </details>
            </a-form>
          </UiCard>

          <UiCard class="legal-preview-card" padding="md">
            <template #header>
              <h2 class="legal-card-title">实时预览</h2>
              <span class="legal-preview-note">随输入更新</span>
            </template>
            <div :key="activeSlug" class="legal-preview">
              <template
                v-if="
                  pages[activeSlug].title ||
                  pages[activeSlug].subtitle ||
                  pages[activeSlug].heading ||
                  pages[activeSlug].text
                "
              >
                <h1 class="legal-preview__title">{{ pages[activeSlug].title || activeTab.label }}</h1>
                <p v-if="pages[activeSlug].subtitle" class="legal-preview__subtitle">
                  {{ pages[activeSlug].subtitle }}
                </p>
                <h2 v-if="pages[activeSlug].heading" class="legal-preview__heading">
                  {{ pages[activeSlug].heading }}
                </h2>
                <div class="legal-preview__text">
                  {{ pages[activeSlug].text || '正文还没写，左侧填写后会显示在这里。' }}
                </div>
              </template>
              <div v-else class="legal-preview__empty">
                <p>还没有可预览的内容</p>
                <span>左侧填写标题与正文后，这里会同步显示访客看到的排版。</span>
              </div>
            </div>
          </UiCard>
        </div>
      </div>
    </a-spin>

    <UiSheet
      v-model:open="resetSheetOpen"
      title="恢复默认"
      confirm-text="恢复默认"
      cancel-text="取消"
      :loading="resetting === activeSlug"
      :confirm-disabled="resetting === activeSlug"
      @confirm="confirmReset"
    >
      <p class="sheet-text">
        将按当前企业信息重新生成「{{ activeTab.label }}」整页文案，你改过的内容会被覆盖。确定恢复默认？
      </p>
    </UiSheet>

    <UiSheet
      v-model:open="historyOpen"
      title="历史版本"
      confirm-text="关闭"
      :show-cancel="false"
      @confirm="historyOpen = false"
    >
      <div class="history-list">
        <div class="history-row">
          <span class="history-row__label">当前页面</span>
          <span class="history-row__value">{{ activeTab.label }} · {{ pages[activeSlug].path }}</span>
        </div>
        <div class="history-row">
          <span class="history-row__label">当前版本</span>
          <span class="history-row__value">v{{ pages[activeSlug].version || '—' }}</span>
        </div>
        <div class="history-row">
          <span class="history-row__label">最后更新</span>
          <span class="history-row__value">{{ formatTime(pages[activeSlug].updatedAt) }}</span>
        </div>
      </div>
      <p class="sheet-note">
        当前只保留最新一版：保存或恢复默认都会覆盖现有文案，更早版本的对比回溯暂未开放。
      </p>
    </UiSheet>
  </div>
</template>

<style scoped lang="less">
.legal-page-view {
  width: 100%;
  min-width: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
}

.legal-shell {
  width: 100%;
  min-width: 0;
}

.legal-toolbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--ui-gap);
  margin-bottom: var(--ui-gap);
  padding: 10px 12px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
}

.legal-toolbar__left,
.legal-toolbar__right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  min-width: 0;
}

.legal-locale-switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.legal-locale-switch__label {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.legal-intro-line {
  margin: 0 0 var(--ui-gap);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.7;
}

.intro-link {
  margin-left: 6px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-caption);
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
    border-radius: 4px;
  }
}

.legal-missing {
  margin-bottom: var(--ui-gap);
}

.legal-work {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: stretch;
}

.legal-editor-card,
.legal-preview-card {
  height: 100%;
  background: var(--ui-surface);
  border-radius: var(--ui-radius-card);
}

.legal-editor-card {
  :deep(.ui-card__header) {
    margin-bottom: 12px;
  }

  :deep(.ant-form-item) {
    margin-bottom: 14px;
  }

  :deep(.ant-form-item:last-child) {
    margin-bottom: 0;
  }

  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-input),
  :deep(.ant-input-affix-wrapper) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-field);
  }

  :deep(.ant-input:focus),
  :deep(.ant-input-focused),
  :deep(.ant-input-affix-wrapper-focused) {
    border-color: var(--ui-accent);
    box-shadow: var(--ui-shadow-focus);
  }
}

.legal-preview-card {
  :deep(.ui-card__header) {
    align-items: center;
    margin-bottom: 12px;
  }

  :deep(.ui-card__body) {
    max-height: 860px;
    overflow-y: auto;
  }
}

.legal-card-head {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.legal-card-title {
  margin: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.01em;
}

.legal-preview-note {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  white-space: nowrap;
}

.legal-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
}

.meta-pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-micro);
  background: var(--ui-accent-soft);
  border-radius: var(--ui-radius-pill);
}

.meta-item {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
}

.tool-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: var(--ui-control-height-md);
  padding: 0 12px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover:not(:disabled) {
    background: var(--ui-control-bg-hover);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.legal-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding-top: 2px;
}

.legal-actions__hint {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.legal-typo-note {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.7;

  summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    font-weight: 500;
    cursor: pointer;
    list-style: none;

    &::-webkit-details-marker {
      display: none;
    }

    &::after {
      content: '展开';
      color: var(--ui-label-3);
      font-size: var(--ui-font-micro);
      font-weight: 400;
    }
  }

  &[open] summary::after {
    content: '收起';
  }

  ul {
    margin: 8px 0 0;
    padding-left: 18px;
  }

  li + li {
    margin-top: 4px;
  }
}

.legal-preview {
  color: var(--ui-label);
  animation: legal-preview-in var(--ui-dur-popover) var(--ui-ease-spring);

  &__title {
    margin: 0;
    color: var(--ui-label);
    font-family: var(--ui-font-family);
    font-size: 22px;
    font-weight: 600;
    line-height: 1.35;
    letter-spacing: -0.02em;
  }

  &__subtitle {
    margin: 8px 0 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  &__heading {
    margin: 20px 0 10px;
    padding-top: 14px;
    border-top: 1px solid var(--ui-hairline);
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: 600;
    line-height: 1.45;
  }

  &__text {
    margin-top: 14px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-body);
    line-height: 1.85;
    white-space: pre-wrap;
    word-break: break-word;
  }

  &__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 260px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    text-align: center;

    p {
      margin: 0;
      color: var(--ui-label-2);
      font-size: var(--ui-font-body);
    }
  }
}

.sheet-text {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: 1.7;
}

.sheet-note {
  margin: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: 1.65;
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.history-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);
  font-size: var(--ui-font-caption);
}

.history-row__label {
  color: var(--ui-label-3);
}

.history-row__value {
  color: var(--ui-label);
  text-align: right;
  word-break: break-all;
}

.legal-failed {
  display: flex;
  align-items: center;
  gap: 16px;
}

@keyframes legal-preview-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (max-width: 1024px) {
  .legal-work {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .legal-preview {
    animation: none;
  }

  .tool-btn {
    transition: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .legal-toolbar {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
