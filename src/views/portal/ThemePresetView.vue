<template>
  <div class="theme-preset-page" :class="{ 'is-embedded': embedded }">
    <PageTitle :embedded="embedded" />

    <!-- 统一工具条：搜索 + 类型筛选 Popover + 唯一主操作 -->
    <div class="theme-preset-toolbar">
      <label class="theme-preset-toolbar__search">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          v-model="searchText"
          type="search"
          class="theme-preset-toolbar__input"
          placeholder="搜索名称、创建人或来源说明"
          aria-label="搜索风格与模板"
        />
      </label>

      <UiFilterPopover
        label="筛选"
        title="筛选风格与模板"
        :active-count="activeFilterCount"
        :width="280"
        @reset="resetFilters"
      >
        <div class="theme-preset-filter">
          <span class="theme-preset-filter__label">类型</span>
          <div class="theme-preset-filter__options" role="radiogroup" aria-label="类型">
            <button
              v-for="option in kindOptions"
              :key="option.value"
              type="button"
              role="radio"
              class="theme-preset-filter__chip"
              :class="{ 'is-active': kindFilter === option.value }"
              :aria-checked="kindFilter === option.value"
              @click="kindFilter = option.value"
            >
              {{ option.label }}
            </button>
          </div>
        </div>
        <div class="theme-preset-filter">
          <span class="theme-preset-filter__label">审核</span>
          <div class="theme-preset-filter__options" role="radiogroup" aria-label="审核">
            <button
              v-for="option in approvalOptions"
              :key="option.value"
              type="button"
              role="radio"
              class="theme-preset-filter__chip"
              :class="{ 'is-active': approvalFilter === option.value }"
              :aria-checked="approvalFilter === option.value"
              @click="approvalFilter = option.value"
            >
              {{ option.label }}
            </button>
          </div>
        </div>
      </UiFilterPopover>

      <div class="theme-preset-toolbar__spacer" />

      <div class="theme-preset-toolbar__actions">
        <a-button :loading="loading" :disabled="loading" @click="load">刷新</a-button>
        <a-button v-if="canPreset" @click="openSaveSkin">把页面样式沉淀为皮肤</a-button>
        <a-button v-if="canPromote" type="primary" @click="openPromote">沉淀为平台模板</a-button>
      </div>
    </div>

    <!-- 「皮肤只是样式变量、平台模板已脱敏」的口径已搬进引导机器人（SPEC-UI-11 R-6）：
         首访说一句，全文留在页头问号里。 -->

    <!-- 页面清单读不到只说明一行，不占色块（B 类） -->
    <p v-if="pagesNote" class="scope-hint">{{ pagesNote }}</p>

    <!-- 读失败：挂在页面上红着，能重试就重试 -->
    <a-alert v-if="presetsError" type="error" show-icon class="theme-preset-page__alert">
      <template #message>
        {{ presetsError }}
        <a-button size="small" type="link" @click="load">重试</a-button>
      </template>
    </a-alert>

    <!-- 加载态：纯白占位卡，不直接空屏 -->
    <div v-if="loading && presets.length === 0" class="theme-preset-grid" aria-hidden="true">
      <div v-for="n in 3" :key="n" class="theme-preset-skeleton">
        <span class="theme-preset-skeleton__cover" />
        <span class="theme-preset-skeleton__line" />
        <span class="theme-preset-skeleton__line theme-preset-skeleton__line--short" />
      </div>
    </div>

    <!-- 空态：没有沉淀记录，或筛选后没有命中 -->
    <UiCard v-else-if="presets.length === 0 && !presetsError" padding="lg">
      <UiEmpty
        title="还没有沉淀记录"
        :description="'还没有沉淀记录：先在「页面搭建」里调好样式变量，再回来点「沉淀为皮肤」'"
      />
    </UiCard>

    <UiCard v-else-if="filteredPresets.length === 0" padding="lg">
      <UiEmpty
        title="没有符合条件的风格与模板"
        description="换个关键词，或清空筛选后再看"
      >
        <a-button size="small" @click="clearSearchAndFilters">清空搜索与筛选</a-button>
      </UiEmpty>
    </UiCard>

    <!-- 主体：3 列纯白卡片（封面 16:10、名称、来源、状态） -->
    <div v-else class="theme-preset-grid">
      <UiCard
        v-for="record in filteredPresets"
        :key="record.id"
        class="preset-card"
        padding="none"
        radius="card"
        hoverable
        role="button"
        tabindex="0"
        :aria-label="`查看 ${record.name}`"
        @click="openPreview(record)"
        @keydown.enter.prevent="openPreview(record)"
        @keydown.space.prevent="openPreview(record)"
      >
        <div class="preset-cover">
          <div class="preset-cover__mock" aria-hidden="true">
            <div class="preset-cover__bar">
              <span
                class="preset-cover__mark"
                :style="primaryMarkStyle(record)"
              />
              <span class="preset-cover__line" />
              <span class="preset-cover__line preset-cover__line--short" />
            </div>
            <div class="preset-cover__panel">
              <span class="preset-cover__headline" :style="primaryTextStyle(record)" />
              <span class="preset-cover__line" />
              <span class="preset-cover__line preset-cover__line--short" />
            </div>
            <div class="preset-cover__swatches">
              <span
                v-for="color in colorSwatches(record.tokensJson)"
                :key="color.key"
                class="preset-cover__swatch"
                :style="{ background: color.value }"
              />
              <span v-if="!colorSwatches(record.tokensJson).length" class="preset-cover__swatch" />
            </div>
          </div>
          <a-tag class="preset-cover__kind" :color="record.isPlatform ? 'purple' : 'blue'">
            {{ record.isPlatform ? '平台模板' : '皮肤' }}
          </a-tag>
        </div>

        <div class="preset-card__body">
          <div class="preset-card__title-row">
            <h3 class="preset-card__name" :title="record.name">{{ record.name }}</h3>
            <span class="preset-card__status" :class="record.approvedBy ? 'is-ok' : 'is-pending'">
              {{ record.approvedBy ? '已审核' : '待审核' }}
            </span>
          </div>

          <div class="preset-card__meta">
            <span class="preset-card__meta-item">
              {{ tokenCount(record.tokensJson) }} 项样式变量
            </span>
            <span class="preset-card__meta-item">
              <template v-if="record.layoutJson">{{ blockCount(record.layoutJson) }} 个区块</template>
              <template v-else>—（皮肤不含结构）</template>
            </span>
          </div>

          <div class="preset-card__source">
            <span class="preset-card__muted">来源：</span>
            <a v-if="record.provenanceUrl" :href="record.provenanceUrl" target="_blank" rel="noopener noreferrer" @click.stop>
              查看来源
            </a>
            <span v-else-if="record.sourcePageId" class="theme-preset-page__muted">页面 #{{ record.sourcePageId }}</span>
            <span v-else class="theme-preset-page__muted">—</span>
            <span class="theme-preset-page__muted">· {{ formatDateTime(record.createdAt) }}</span>
          </div>
        </div>

        <footer class="preset-card__actions">
          <a-button v-if="canPreset" size="small" @click.stop="openApply(record)">应用到页面</a-button>
          <a-button v-if="canPreset && record.isPlatform" size="small" @click.stop="openInstantiate(record)">用此模板建页</a-button>
          <a-button v-if="canPreset" size="small" danger @click.stop="askRemove(record)">删除</a-button>
        </footer>
      </UiCard>
    </div>
    <!-- 右侧预览抽屉：封面预览、配色色卡、结构摘要与元数据都收进这里 -->
    <UiDrawer
      v-model:open="previewOpen"
      :title="previewPreset?.name || '风格预览'"
      :subtitle="previewPreset ? (previewPreset.isPlatform ? '平台模板 · 可复用版式' : '皮肤 · 只是一组样式变量') : ''"
      :width="460"
    >
      <div v-if="previewPreset" class="preset-preview">
        <div class="preset-cover preset-cover--drawer">
          <div class="preset-cover__mock" aria-hidden="true">
            <div class="preset-cover__bar">
              <span class="preset-cover__mark" :style="primaryMarkStyle(previewPreset)" />
              <span class="preset-cover__line" />
              <span class="preset-cover__line preset-cover__line--short" />
            </div>
            <div class="preset-cover__panel">
              <span class="preset-cover__headline" :style="primaryTextStyle(previewPreset)" />
              <span class="preset-cover__line" />
              <span class="preset-cover__line preset-cover__line--short" />
            </div>
            <div class="preset-cover__swatches">
              <span
                v-for="color in colorSwatches(previewPreset.tokensJson)"
                :key="color.key"
                class="preset-cover__swatch"
                :style="{ background: color.value }"
              />
            </div>
          </div>
        </div>

        <section class="preset-preview__section">
          <h4 class="preset-preview__title">配色与样式变量</h4>
          <div v-if="!tokenEntries(previewPreset.tokensJson).length" class="preset-preview__muted">（空）</div>
          <div v-else class="preset-preview__tokens">
            <span
              v-for="entry in tokenEntries(previewPreset.tokensJson)"
              :key="entry.key"
              class="preset-token"
              :title="`${entry.key}: ${entry.value}`"
            >
              <i
                v-if="entry.value.startsWith('#')"
                class="preset-token__dot"
                :style="{ background: entry.value }"
              />
              {{ designTokenLabel(entry.key) }}：{{ entry.value }}
            </span>
          </div>
        </section>

        <section class="preset-preview__section">
          <h4 class="preset-preview__title">结构摘要</h4>
          <dl class="preset-preview__list">
            <div>
              <dt>种类</dt>
              <dd>
                <a-tag :color="previewPreset.isPlatform ? 'purple' : 'blue'">
                  {{ previewPreset.isPlatform ? '平台模板' : '皮肤' }}
                </a-tag>
              </dd>
            </div>
            <div>
              <dt>结构</dt>
              <dd>
                <template v-if="previewPreset.layoutJson">{{ blockCount(previewPreset.layoutJson) }} 个区块</template>
                <template v-else>—（皮肤不含结构）</template>
              </dd>
            </div>
            <div>
              <dt>编号</dt>
              <dd>#{{ previewPreset.id }}</dd>
            </div>
            <div>
              <dt>来源</dt>
              <dd>
                <a v-if="previewPreset.provenanceUrl" :href="previewPreset.provenanceUrl" target="_blank" rel="noopener noreferrer">
                  查看来源
                </a>
                <span v-else-if="previewPreset.sourcePageId">页面 #{{ previewPreset.sourcePageId }}</span>
                <span v-else class="preset-preview__muted">—</span>
              </dd>
            </div>
            <div>
              <dt>审核</dt>
              <dd>
                <template v-if="previewPreset.approvedBy">
                  {{ previewPreset.approvedBy }}
                  <span class="preset-preview__muted">{{ formatDateTime(previewPreset.approvedAt) }}</span>
                </template>
                <span v-else class="preset-preview__muted">—</span>
              </dd>
            </div>
            <div>
              <dt>创建</dt>
              <dd>
                <template v-if="previewPreset.createdBy">{{ previewPreset.createdBy }} · </template>
                {{ formatDateTime(previewPreset.createdAt) }}
              </dd>
            </div>
          </dl>
          <p v-if="previewPreset.provenanceNote" class="preset-preview__note">
            <span class="preset-preview__muted">来源说明：</span>{{ previewPreset.provenanceNote }}
          </p>
          <div v-if="strippedItems(previewPreset.strippedJson).length" class="preset-preview__note">
            <span class="preset-preview__muted">沉淀时剥离/替换了：</span>
            <ul class="theme-preset-page__strip">
              <li v-for="(line, index) in strippedItems(previewPreset.strippedJson)" :key="index">{{ line }}</li>
            </ul>
          </div>
        </section>
      </div>

      <template #footer="{ close }">
        <template v-if="previewPreset">
          <a-button @click="close">关闭</a-button>
          <a-button v-if="canPreset" @click="applyFromPreview(previewPreset)">应用到页面</a-button>
          <a-button v-if="canPreset && previewPreset.isPlatform" @click="instantiateFromPreview(previewPreset)">
            用此模板建页
          </a-button>
          <a-button v-if="canPreset" danger @click="removeFromPreview(previewPreset)">删除</a-button>
        </template>
      </template>
    </UiDrawer>

    <a-modal v-model:open="saveSkinOpen" title="把页面样式沉淀为皮肤" :confirm-loading="saving" @ok="submitSaveSkin">
      <a-form layout="vertical">
        <a-form-item label="来源页面" required>
          <a-select
            v-model:value="saveSkinForm.pageId"
            :options="pageOptions"
            placeholder="取哪个页面当前保存的样式变量"
            show-search
            option-filter-prop="label"
          />
        </a-form-item>
        <a-form-item label="皮肤名称" required>
          <a-input v-model:value="saveSkinForm.name" placeholder="例如：诊所蓝 · 大字号" :maxlength="100" />
        </a-form-item>
        <a-form-item>
          <a-alert type="warning" show-icon>
            <template #message>
              沉淀的是页面「已经保存」的样式：「页面搭建」里还没保存的改动不会进来。
            </template>
          </a-alert>
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal v-model:open="applyOpen" title="应用皮肤到页面" :confirm-loading="saving" @ok="submitApply">
      <a-form layout="vertical">
        <a-form-item label="皮肤">
          <a-input :value="activePreset?.name" disabled />
        </a-form-item>
        <a-form-item label="目标页面" required>
          <a-select
            v-model:value="applyForm.pageId"
            :options="pageOptions"
            placeholder="选择要换上这套样式的页面"
            show-search
            option-filter-prop="label"
          />
        </a-form-item>
        <a-form-item>
          <span class="theme-preset-page__muted">
            只替换样式变量，页面结构与文案不动；这次改动会进版本历史（来源：手动），可随时回滚。
          </span>
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal v-model:open="instantiateOpen" title="用平台模板新建页面" :confirm-loading="saving" @ok="submitInstantiate">
      <a-form layout="vertical">
        <a-form-item label="站点">
          <a-select v-model:value="instantiateForm.siteId" :options="siteOptions" placeholder="默认当前站点" allow-clear />
        </a-form-item>
        <a-form-item label="slug" required>
          <a-input v-model:value="instantiateForm.slug" placeholder="例如：teshuguanjia" />
        </a-form-item>
        <a-form-item label="页面标题">
          <a-input v-model:value="instantiateForm.title" :placeholder="activePreset?.name || '默认用模板名称'" />
        </a-form-item>
        <a-form-item>
          <a-alert type="warning" show-icon>
            <template #message>
              建出来的是草稿页，文案位置是演示文本；改完内容再自己发布。
            </template>
          </a-alert>
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal
      v-model:open="promoteOpen"
      title="沉淀为平台模板"
      :confirm-loading="saving"
      ok-text="确认沉淀"
      @ok="submitPromote"
    >
      <a-form layout="vertical">
        <a-form-item label="来源页面" required>
          <a-select
            v-model:value="promoteForm.pageId"
            :options="pageOptions"
            placeholder="要沉淀哪个页面（演示页不允许）"
            show-search
            option-filter-prop="label"
          />
        </a-form-item>
        <a-form-item label="模板名称" required>
          <a-input v-model:value="promoteForm.name" placeholder="例如：口腔门诊 · 标准首页" :maxlength="100" />
        </a-form-item>
        <a-form-item label="来源网址" required>
          <a-input v-model:value="promoteForm.provenanceUrl" placeholder="https://..." :maxlength="500" />
          <template #extra>平台资产必须可反查来源，没有来源不进公共库。</template>
        </a-form-item>
        <a-form-item label="来源说明">
          <a-textarea v-model:value="promoteForm.provenanceNote" :rows="2" placeholder="这套版式参考了什么，近似到什么程度" />
        </a-form-item>
        <a-form-item>
          <a-checkbox v-model:checked="promoteForm.provenanceReviewed">
            我已人工确认版式来源与近似度，可接受它被所有客户复用
          </a-checkbox>
        </a-form-item>
        <a-form-item>
          <a-alert type="error" show-icon>
            <template #message>
              平台模板会被 N 个客户使用：一次侵权结构被复用 N 次，就是风险放大 N 倍。
              客户文案与链接会在服务端被剥离成演示文本，剥离清单记在这一行的审计字段里。
            </template>
          </a-alert>
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 删除确认：居中玻璃 Sheet（Spec v1.1 危险操作确认） -->
    <UiSheet
      v-model:open="removeOpen"
      :title="removeTarget?.isPlatform ? '删除平台模板' : '删除这份沉淀'"
      confirm-text="删除"
      cancel-text="取消"
      :loading="removing"
      @confirm="confirmRemove"
    >
      <p class="remove-sheet__question">
        {{ removeTarget?.isPlatform ? '删除平台模板会影响所有客户，确认删除？' : '确认删除这份沉淀？' }}
      </p>
      <p v-if="removeTarget" class="remove-sheet__target">{{ removeTarget.name }}</p>
      <p class="remove-sheet__hint">删除后不可恢复；已应用到页面的样式不会自动回滚。</p>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
defineProps<{ embedded?: boolean }>()
import { computed, onMounted, reactive, ref } from 'vue'
import message from 'ant-design-vue/es/message'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiDrawer, UiEmpty, UiFilterPopover, UiSheet } from '../../components/ui'
import { themePresetsApi, type ThemePreset } from '../../api/themePresets'
import { portalPagesApi, type PortalPage } from '../../api/portalPages'
import { siteApi } from '../../api/workspace'
import { designTokenLabel, themePrimaryFromJson } from '../../portal/designTokens'
import { formatDateTime } from '../../utils/format'
import { createSubmitGuard } from '../../utils/submitGuard'
import { useAuthStore } from '../../stores/auth'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-6）
const robot = useRobotNotices()

/**
 * 沉淀资产视图（Spec §8.1 / 全站 UI 升级 Spec v1.1 §13 G 资产画廊）。
 *
 * 三条刻意：
 * 1. 「沉淀为平台模板」只对持有 portal:template:promote 的超管显示，且来源网址与人工确认勾选
 *    少一个都提交不了——服务端同样判，界面不负责兜底；
 * 2. 样式变量的中文名走 portal/designTokens.ts 那一份声明，值域一律由后端判，
 *    界面上出现的是接口回传的中文原因；
 * 3. 应用皮肤不写「成功」两个字之外的结论：它走的是页面结构的正常写入口，会占一个新版本号，
 *    所以成功后顺带把页面列表的版本号刷出来。
 *
 * 视觉改法：工具栏（搜索 + 类型/审核筛选 Popover + 唯一主操作）→ 3 列纯白卡片画廊 →
 * 点卡片打开右侧预览抽屉；删除/停用类确认收进居中 Sheet。表单类弹层仍用 a-modal（既有交互契约）。
 */

const auth = useAuthStore()
/**
 * 四枚码各管一件事，名字一律跟着码走：
 * - `portal:build:preset`：套皮肤、存皮肤、平台模板的删除与停用（与路由守卫同码）
 * - `portal:template:promote`：沉淀成平台资产，独立一枚，V81 起就是它
 * - `portal:build:manage`：站点清单那一个下拉
 * - `portal:page:manage`：页面下拉，Q-P7-3 之后与 build:manage 分家
 */
const canPreset = computed(() => auth.hasPermission('portal:build:preset'))
const canPromote = computed(() => auth.hasPermission('portal:template:promote'))
const canBuild = computed(() => auth.hasPermission('portal:build:manage'))
/** 页面下拉只是读清单：Q-P7-3 之后读页挂 portal:page:manage，与 build:manage（站点清单那棵）分家 */
const canReadPages = computed(() => auth.hasPermission('portal:page:manage'))

const presets = ref<ThemePreset[]>([])
const presetsError = ref<string | null>(null)
const pages = ref<PortalPage[]>([])
const pagesNote = ref('')
const sites = ref<Array<{ id: number; name: string }>>([])
const loading = ref(false)
const saving = ref(false)

// ---------------- 画廊：搜索 / 筛选 ----------------
type RadioFilter = 'all' | 'skin' | 'platform'
type ApprovalFilter = 'all' | 'approved' | 'pending'

const searchText = ref('')
const kindFilter = ref<RadioFilter>('all')
const approvalFilter = ref<ApprovalFilter>('all')

const kindOptions: Array<{ value: RadioFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'skin', label: '皮肤' },
  { value: 'platform', label: '平台模板' }
]

const approvalOptions: Array<{ value: ApprovalFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'approved', label: '已审核' },
  { value: 'pending', label: '待审核' }
]

const activeFilterCount = computed(() => (kindFilter.value !== 'all' ? 1 : 0) + (approvalFilter.value !== 'all' ? 1 : 0))

function resetFilters() {
  kindFilter.value = 'all'
  approvalFilter.value = 'all'
}

function clearSearchAndFilters() {
  searchText.value = ''
  resetFilters()
}

const filteredPresets = computed(() => {
  const keyword = searchText.value.trim().toLowerCase()
  return presets.value.filter(record => {
    if (kindFilter.value === 'skin' && record.isPlatform) return false
    if (kindFilter.value === 'platform' && !record.isPlatform) return false
    if (approvalFilter.value === 'approved' && !record.approvedBy) return false
    if (approvalFilter.value === 'pending' && record.approvedBy) return false
    if (!keyword) return true
    const haystack = [record.name, record.createdBy || '', record.provenanceNote || '', record.provenanceUrl || '']
      .join(' ')
      .toLowerCase()
    return haystack.includes(keyword)
  })
})

const pageOptions = computed(() =>
  pages.value.map(page => ({
    value: page.id,
    label: `${page.title || page.slug || '未命名页面'}（#${page.id} · v${page.version}）`
  }))
)

const siteOptions = computed(() => sites.value.map(site => ({ value: site.id, label: site.name })))

function parseJsonObject(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch {
    // 库里的值是服务端校验过才落的，读到这里解析不了就是脏数据：原样让人看见，不当成「没有样式」
    return { 原始值: raw }
  }
}

function tokenEntries(raw: string | null): Array<{ key: string; value: string }> {
  return Object.entries(parseJsonObject(raw)).map(([key, value]) => ({ key, value: String(value) }))
}

function tokenCount(raw: string | null): number {
  return tokenEntries(raw).length
}

function colorSwatches(raw: string | null) {
  return tokenEntries(raw)
    .filter(entry => entry.key.startsWith('color') && entry.value.startsWith('#'))
    .slice(0, 4)
}

/** 封面预览用到的两处取色：都来自该条记录的真实样式变量，不写死色值 */
function primaryColor(raw: string | null): string | null {
  const primary = themePrimaryFromJson(raw)
  if (primary) return primary
  const first = colorSwatches(raw)[0]
  return first ? first.value : null
}

function primaryMarkStyle(record: ThemePreset): Record<string, string> {
  const color = primaryColor(record.tokensJson)
  return color ? { background: color } : {}
}

function primaryTextStyle(record: ThemePreset): Record<string, string> {
  const color = primaryColor(record.tokensJson)
  return color ? { background: color } : {}
}

function blockCount(layoutJson: string | null): number {
  const blocks = parseJsonObject(layoutJson).blocks
  return Array.isArray(blocks) ? blocks.length : 0
}

function strippedItems(raw: string | null): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.map(item => String(item)) : [String(parsed)]
  } catch {
    return [raw]
  }
}

async function load() {
  presetsError.value = null
  loading.value = true
  try {
    const presetList = await themePresetsApi.list()
    presets.value = presetList || []
  } catch (error) {
    presetsError.value = (error as { message?: string })?.message || '沉淀记录加载失败'
  } finally {
    loading.value = false
  }
  await loadPages()
}

/**
 * 页面清单走 portal:page:manage 的口（Q-P7-3 拆档后读页不再是建设码），而这一页按 preset 码放行。
 * 缺这个码就不发请求：三个「选页面」的下拉如实为空，而不是把已经读到的沉淀记录一起报成加载失败。
 */
async function loadPages() {
  if (!canReadPages.value) {
    pages.value = []
    pagesNote.value = '这个账号没有 portal:page:manage，读不到页面清单：要选页面的操作暂时无法使用，皮肤与模板列表照常'
    return
  }
  try {
    pages.value = (await portalPagesApi.list()).records || []
    pagesNote.value = ''
  } catch (error) {
    message.error((error as Error).message || '页面列表加载失败')
  }
}

onMounted(async () => {
  // 皮肤与模板的口径与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['portal.theme.intro']
  robot.announce(
    { key: 'portal.theme.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  await load()
  if (!canBuild.value) {
    return
  }
  try {
    const siteList = await siteApi.list({ scope: 'content' })
    sites.value = (siteList || []).map(site => ({ id: site.id, name: site.name }))
  } catch {
    // 站点只影响「用模板建页」的默认值，拿不到时该下拉为空，不让它把整页变成错误态
  }
})

function versionOf(pageId: number | null | undefined): number | null {
  if (pageId == null) return null
  return pages.value.find(page => page.id === pageId)?.version ?? null
}

const activePreset = ref<ThemePreset | null>(null)

// ---------------- 预览抽屉 ----------------
const previewOpen = ref(false)
const previewPreset = ref<ThemePreset | null>(null)

function openPreview(record: ThemePreset) {
  previewPreset.value = record
  previewOpen.value = true
}

function applyFromPreview(record: ThemePreset) {
  previewOpen.value = false
  openApply(record)
}

function instantiateFromPreview(record: ThemePreset) {
  previewOpen.value = false
  openInstantiate(record)
}

function removeFromPreview(record: ThemePreset) {
  previewOpen.value = false
  askRemove(record)
}

// ---------------- 沉淀皮肤 ----------------
const saveSkinOpen = ref(false)
const saveSkinForm = reactive<{ pageId: number | null; name: string }>({ pageId: null, name: '' })

function openSaveSkin() {
  saveSkinForm.pageId = null
  saveSkinForm.name = ''
  saveSkinOpen.value = true
}

async function submitSaveSkin() {
  if (!saveSkinForm.pageId || !saveSkinForm.name.trim()) {
    message.warning('请选择页面并填写皮肤名称')
    return
  }
  saving.value = true
  try {
    await themePresetsApi.saveSkin({ pageId: saveSkinForm.pageId, name: saveSkinForm.name.trim() })
    saveSkinOpen.value = false
    message.success('已沉淀为皮肤')
    await load()
  } catch (error) {
    message.error((error as Error).message || '沉淀失败')
  } finally {
    saving.value = false
  }
}

// ---------------- 应用皮肤 ----------------
const applyOpen = ref(false)
const applyForm = reactive<{ pageId: number | null }>({ pageId: null })

function openApply(preset: ThemePreset) {
  activePreset.value = preset
  applyForm.pageId = null
  applyOpen.value = true
}

async function submitApply() {
  const preset = activePreset.value
  const baseVersion = versionOf(applyForm.pageId)
  if (!preset || !applyForm.pageId || baseVersion == null) {
    message.warning('请选择要应用皮肤的页面')
    return
  }
  saving.value = true
  try {
    const updated = await themePresetsApi.apply(preset.id, { pageId: applyForm.pageId, baseVersion })
    applyOpen.value = false
    message.success(`已应用到页面 #${applyForm.pageId}，现在版本为 v${updated.version}`)
    await load()
  } catch (error) {
    message.error((error as Error).message || '应用失败')
  } finally {
    saving.value = false
  }
}

// ---------------- 用模板建页 ----------------
const instantiateOpen = ref(false)
const instantiateForm = reactive<{ siteId: number | null; slug: string; title: string }>({
  siteId: null,
  slug: '',
  title: ''
})

function openInstantiate(preset: ThemePreset) {
  activePreset.value = preset
  instantiateForm.siteId = null
  instantiateForm.slug = ''
  instantiateForm.title = ''
  instantiateOpen.value = true
}

async function submitInstantiate() {
  const preset = activePreset.value
  if (!preset || !instantiateForm.slug.trim()) {
    message.warning('请填写页面 slug')
    return
  }
  saving.value = true
  try {
    const created = await themePresetsApi.instantiate(preset.id, {
      siteId: instantiateForm.siteId,
      slug: instantiateForm.slug.trim(),
      title: instantiateForm.title.trim() || null
    })
    instantiateOpen.value = false
    message.success(`草稿页已创建（#${created.id}），请在「页面搭建」里改内容后发布`)
    await load()
  } catch (error) {
    message.error((error as Error).message || '建页失败')
  } finally {
    saving.value = false
  }
}

// ---------------- 平台级沉淀 ----------------
const promoteOpen = ref(false)
const promoteForm = reactive<{
  pageId: number | null
  name: string
  provenanceUrl: string
  provenanceNote: string
  provenanceReviewed: boolean
}>({ pageId: null, name: '', provenanceUrl: '', provenanceNote: '', provenanceReviewed: false })

function openPromote() {
  promoteForm.pageId = null
  promoteForm.name = ''
  promoteForm.provenanceUrl = ''
  promoteForm.provenanceNote = ''
  promoteForm.provenanceReviewed = false
  promoteOpen.value = true
}

async function submitPromote() {
  if (!promoteForm.pageId || !promoteForm.name.trim()) {
    message.warning('请选择页面并填写模板名称')
    return
  }
  if (!promoteForm.provenanceUrl.trim() || !promoteForm.provenanceReviewed) {
    message.warning('来源网址与「已人工确认」缺一不可：平台资产会被所有客户复用')
    return
  }
  saving.value = true
  try {
    const created = await themePresetsApi.promote({
      pageId: promoteForm.pageId,
      name: promoteForm.name.trim(),
      provenanceUrl: promoteForm.provenanceUrl.trim(),
      provenanceNote: promoteForm.provenanceNote.trim() || null,
      provenanceReviewed: true
    })
    promoteOpen.value = false
    message.success(`已沉淀为平台模板（#${created.id}），剥离项 ${strippedItems(created.strippedJson).length} 条`)
    await load()
  } catch (error) {
    message.error((error as Error).message || '沉淀失败')
  } finally {
    saving.value = false
  }
}

// ---------------- 删除确认 Sheet ----------------
const removeOpen = ref(false)
const removeTarget = ref<ThemePreset | null>(null)
const removing = ref(false)

function askRemove(record: ThemePreset) {
  removeTarget.value = record
  removeOpen.value = true
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求
const deleteGuard = createSubmitGuard()

async function confirmRemove() {
  const target = removeTarget.value
  if (!target || deleteGuard.pending.value) return
  removing.value = true
  try {
    await deleteGuard.run(async () => {
      try {
        await themePresetsApi.remove(target.id)
        removeOpen.value = false
        message.success('已删除')
        await load()
      } catch (error) {
        message.error((error as Error).message || '删除失败')
      }
    })
  } finally {
    removing.value = false
  }
}
</script>

<style scoped lang="less">
.theme-preset-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
}

/* 前置条件与清单说明：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 统一工具条：玻璃材质只给工具栏，内容卡片一律纯白 */
.theme-preset-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  min-height: var(--ui-toolbar-height);
  padding: 8px 12px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));

  &__search {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    flex: 1 1 240px;
    max-width: 360px;
    height: var(--ui-control-height-md);
    padding: 0 11px;
    color: var(--ui-label-2);
    background: var(--ui-control-bg);
    border: 1px solid var(--ui-control-border);
    border-radius: var(--ui-radius-field);
    box-shadow: var(--ui-shadow-control);
    transition: box-shadow var(--ui-dur-fast) ease, border-color var(--ui-dur-fast) ease;

    &:focus-within {
      border-color: var(--ui-accent);
      box-shadow: var(--ui-shadow-focus);
    }
  }

  &__input {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0;
    color: var(--ui-label);
    font-family: inherit;
    font-size: var(--ui-font-body);
    line-height: 1;
    background: transparent;
    border: 0;
    outline: none;

    &::placeholder {
      color: var(--ui-placeholder);
    }

    &::-webkit-search-cancel-button {
      display: none;
    }
  }

  &__spacer {
    flex: 1 1 auto;
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-left: auto;
  }
}

.theme-preset-filter {
  display: flex;
  flex-direction: column;
  gap: 6px;

  &__label {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-weight: 500;
    line-height: 1.4;
  }

  &__options {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__chip {
    height: 28px;
    padding: 0 11px;
    color: var(--ui-label);
    font-family: inherit;
    font-size: var(--ui-font-caption);
    line-height: 1;
    background: var(--ui-control-bg);
    border: 1px solid var(--ui-control-border);
    border-radius: var(--ui-radius-pill);
    cursor: pointer;
    transition:
      background var(--ui-dur-fast) ease,
      border-color var(--ui-dur-fast) ease,
      color var(--ui-dur-fast) ease;

    &:hover {
      background: var(--ui-control-bg-hover);
    }

    &.is-active {
      color: var(--ui-accent-text);
      background: var(--ui-accent-soft);
      border-color: var(--ui-accent);
      font-weight: 500;
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: 2px;
    }
  }
}

.theme-preset-page__alert {
  margin: 0;
}

.theme-preset-page__muted {
  color: var(--ui-label-2);
  margin-left: 4px;
}

/* 3 列纯白卡片画廊 */
.theme-preset-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--ui-gap);
  align-items: stretch;
}

.preset-card.ui-card {
  position: relative;
  overflow: hidden;
  cursor: pointer;
  padding: 0;

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  :deep(.ui-card__body) {
    display: flex;
    flex-direction: column;
    flex: 1;
  }
}

.preset-card__body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px 4px;
}

.preset-card__title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.preset-card__name {
  margin: 0;
  overflow: hidden;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preset-card__status {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  font-size: var(--ui-font-micro);
  font-weight: 500;
  line-height: 1;
  border-radius: var(--ui-radius-pill);

  &.is-ok {
    color: var(--ui-green-text);
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
  }

  &.is-pending {
    color: var(--ui-orange-text);
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
  }
}

.preset-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.preset-card__source {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  word-break: break-word;

  a {
    color: var(--ui-accent-text);
  }
}

.preset-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: auto;
  padding: 10px 14px 12px;
  border-top: 1px solid var(--ui-hairline);
}

/* 封面预览：固定 16:10，内容全部来自该条记录的样式变量 */
.preset-cover {
  position: relative;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  background: var(--ui-surface-subtle);
  border-bottom: 1px solid var(--ui-hairline);

  &--drawer {
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__mock {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 8px;
    height: 100%;
    padding: 12px 14px;
  }

  &__bar {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  &__mark {
    flex: none;
    width: 18px;
    height: 18px;
    border-radius: var(--ui-radius-sm);
    background: var(--ui-fill-strong);
  }

  &__line {
    display: block;
    height: 5px;
    flex: 1;
    border-radius: var(--ui-radius-pill);
    background: var(--ui-fill);

    &--short {
      flex: 0 0 32%;
    }
  }

  &__panel {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 12px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__headline {
    display: block;
    width: 58%;
    height: 9px;
    border-radius: var(--ui-radius-pill);
    background: var(--ui-fill-strong);
  }

  &__swatches {
    display: flex;
    gap: 5px;
  }

  &__swatch {
    display: block;
    width: 18px;
    height: 10px;
    border-radius: var(--ui-radius-sm);
    background: var(--ui-fill);
    border: 1px solid var(--ui-hairline);
  }

  &__kind {
    position: absolute;
    top: 10px;
    right: 10px;
    margin: 0;
  }
}

/* 预览抽屉内容 */
.preset-preview {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);

  &__section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 13px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__title {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
  }

  &__tokens {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;

    > div {
      display: grid;
      grid-template-columns: 64px minmax(0, 1fr);
      gap: 8px;
      align-items: start;
    }

    dt {
      color: var(--ui-label-3);
      font-size: var(--ui-font-micro);
      line-height: 1.5;
    }

    dd {
      margin: 0;
      color: var(--ui-label);
      font-size: var(--ui-font-caption);
      line-height: var(--ui-font-caption-line);
      word-break: break-word;
    }

    a {
      color: var(--ui-accent-text);
    }
  }

  &__note {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    word-break: break-word;
  }

  &__muted {
    color: var(--ui-label-2);
  }
}

.preset-token {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 3px 8px;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  line-height: 1.4;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-pill);
  word-break: break-word;

  &__dot {
    flex: none;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    border: 1px solid var(--ui-hairline);
  }
}

.theme-preset-page__strip {
  margin: 4px 0 0;
  padding-left: 20px;
}

/* 加载态：纯白占位卡 */
.theme-preset-skeleton {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 220px;
  padding: 12px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);

  &__cover {
    display: block;
    flex: 1;
    min-height: 130px;
    border-radius: var(--ui-radius-tile);
    background: var(--ui-fill);
    animation: preset-pulse 1.4s ease-in-out infinite;
  }

  &__line {
    display: block;
    height: 10px;
    border-radius: var(--ui-radius-pill);
    background: var(--ui-fill);

    &--short {
      width: 55%;
    }
  }
}

@keyframes preset-pulse {
  0%,
  100% {
    opacity: 0.65;
  }
  50% {
    opacity: 1;
  }
}

/* 删除确认 Sheet 内容 */
.remove-sheet__question {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: 1.5;
}

.remove-sheet__target {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  font-weight: 600;
  line-height: 1.5;
}

.remove-sheet__hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

@media (max-width: 1180px) {
  .theme-preset-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .theme-preset-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .theme-preset-toolbar__actions {
    margin-left: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .theme-preset-skeleton__cover {
    animation: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .theme-preset-toolbar {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
