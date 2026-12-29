<script setup lang="ts">
/**
 * 法务页面：隐私政策与服务条款。
 *
 * 这两页是系统的默认能力——每个站点建出来就带一份按「本租户企业信息」生成的文案，
 * 公开页脚写死的 /p/privacy 与 /p/terms 因此永远不是空链。租户在这里只能改四格文字，
 * 版式、SEO 与页面结构仍归平台；改乱了可以一键恢复默认。
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import PageTitle from '../../components/PageTitle.vue'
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

const loading = ref(false)
const saving = ref<LegalSlug | null>(null)
const resetting = ref<LegalSlug | null>(null)
/** 读失败的后端原话；非空时表单整组退场，保存也一起锁住 */
const readFailed = ref('')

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
</script>

<template>
  <div class="legal-page-view admin-page">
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
      <a-card :bordered="false" class="legal-card">
        <!-- 默认法务文本的生成口径已搬进引导机器人（页头问号可复看）；这里只留一行去处 -->
        <p class="legal-intro-line">
          两页文案由系统按「企业信息」生成，变更后点「恢复默认」即可重写
          <router-link class="intro-link" to="/workspace/portal/company">去核对企业信息 →</router-link>
          <span class="legal-locale-switch">
            <span>语言档：</span>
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
        </p>
        <a-alert
          v-if="localizedMode && (translationState === 'missing' || translationState === 'failed')"
          type="warning"
          show-icon
          class="legal-missing"
          :message="`英文译文${localeStateText(translationState)}，当前显示回退的中文源文`"
          description="可直接在下方填写英文文案并保存，保存后写入 portal_page_translation；不影响中文源页。"
        />

        <a-tabs :default-active-key="'privacy'" class="legal-tabs">
          <a-tab-pane v-for="tab in TABS" :key="tab.key" :tab="tab.label">
            <div class="legal-meta">
              <a-tag color="blue">公开地址 {{ pages[tab.key].path }}</a-tag>
              <span class="meta-item">版本 v{{ pages[tab.key].version || '—' }}</span>
              <span class="meta-item">最后更新 {{ formatTime(pages[tab.key].updatedAt) }}</span>
            </div>

            <a-alert
              v-if="!pages[tab.key].exists"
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
                      v-model:value="pages[tab.key].title"
                      :maxlength="200"
                      placeholder="例如：隐私政策"
                    />
                  </a-form-item>
                </a-col>
                <a-col :xs="24" :md="12">
                  <a-form-item label="生效日期与版本">
                    <a-input
                      v-model:value="pages[tab.key].subtitle"
                      :maxlength="200"
                      placeholder="例如：生效日期：2026-11-24　版本 1.0"
                    />
                  </a-form-item>
                </a-col>
              </a-row>

              <a-form-item label="正文小标题">
                <a-input
                  v-model:value="pages[tab.key].heading"
                  :maxlength="200"
                  placeholder="例如：河南祈飞科技有限公司 隐私政策"
                />
              </a-form-item>

              <a-form-item label="正文">
                <a-textarea
                  v-model:value="pages[tab.key].text"
                  :maxlength="20000"
                  show-count
                  :auto-size="{ minRows: 18, maxRows: 40 }"
                  placeholder="法务正文"
                />
              </a-form-item>

              <div class="legal-actions">
                <a-button
                  type="primary"
                  :loading="legalLocaleSaving || saving === tab.key"
                  :disabled="!pages[tab.key].exists || readFailed !== ''"
                  @click="save(tab.key)"
                >
                  保存{{ localizedMode ? `${langName(viewLocale)}译稿` : tab.label }}
                </a-button>
                <a-popconfirm
                  v-if="!localizedMode"
                  title="将按当前企业信息重新生成整页文案，你改过的内容会被覆盖。确定恢复默认？"
                  ok-text="恢复默认"
                  cancel-text="取消"
                  :disabled="resetting === tab.key"
                  @confirm="resetToDefault(tab.key)"
                >
                  <a-button :loading="resetting === tab.key">恢复默认</a-button>
                </a-popconfirm>
              </div>
            </a-form>
          </a-tab-pane>
        </a-tabs>
      </a-card>
    </a-spin>
  </div>
</template>

<style scoped>
/* 留白归外壳（.workspace-area 给一次 32px） */
.legal-page-view.admin-page {
  padding: 0;
}

.legal-card {
  border-radius: 12px;
}

.legal-intro-line {
  margin: 0 0 16px;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
  line-height: 1.7;
}

.intro-link {
  margin-left: 6px;
  font-size: var(--admin-font-size-dense);
}

.legal-locale-switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: 12px;
}

.legal-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
  color: rgba(0, 0, 0, 0.55);
  font-size: var(--admin-font-size-dense);
}

.legal-missing {
  margin-bottom: 12px;
}

.legal-actions {
  display: flex;
  gap: 12px;
  padding-top: 4px;
}

.legal-failed {
  display: flex;
  align-items: center;
  gap: 16px;
}
</style>
