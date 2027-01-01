<template>
  <div class="section-admin-page">
    <PageTitle :summary="pageSummary" />
    <!-- 玻璃工具栏：站点范围选择 + 栏目权限/依赖说明 + 刷新；内容区仍是纯白卡片 -->
    <div class="section-admin-page__toolbar-shell">
      <a-form layout="inline" class="section-admin-page__filter">
        <a-form-item label="站点">
          <!-- 宽到能装下整条「站名 #编号 · 状态 · 租户」：这一列原来只有 220px，站名一长就只剩省略号，
               而超管选站靠的就是那三个读数（2026-10-27 流程评审拍板③）。 -->
          <a-select v-model:value="siteId" style="width: 460px" :options="siteOptions"
                    :placeholder="sitePlaceholder" @change="load" />
        </a-form-item>
        <a-form-item class="toolbar-actions">
          <a-space>
            <UiPopover placement="bottom-end" :width="320" aria-label="栏目权限与依赖说明">
              <template #trigger="{ open }">
                <button type="button" class="section-admin-page__rule-trigger" :aria-expanded="open">
                  <InfoCircleOutlined />
                  栏目权限与依赖
                </button>
              </template>
              <div class="section-rule-panel">
                <strong class="section-rule-panel__title">栏目权限与依赖</strong>
                <ul class="section-rule-panel__list">
                  <li>栏目归超管：栏目集合、显示名、对外地址与内容入口都来自接口，这一页不维护第二份栏目清单。</li>
                  <li>关掉栏目时「进顶部导航」会一起收掉，库里不留「关着却上导航」的状态；两个值仍分开落库。</li>
                  <li>关掉只影响访客看不到这一栏，不等于删内容；示例页要有已发布落地页才渲得出来。</li>
                  <li>改完点「保存到站点」整批原子写入：后端整批拒绝时一条都不会写进去，下面草稿也保留。</li>
                </ul>
              </div>
            </UiPopover>
            <a-button :loading="loading" :disabled="loading" @click="refresh">刷新</a-button>
          </a-space>
        </a-form-item>
      </a-form>
    </div>

    <!-- 「关掉栏目不等于页面下线」的口径已搬进引导机器人（SPEC-UI-11 R-6）：
         首访说一句，全文留在页头问号里。 -->

    <!-- 站点清单本身的问题只一行说明清楚，不占色块（SPEC-UI-11 B 类） -->
    <p v-if="sitesNote" class="scope-hint">{{ sitesNote }}</p>
    <!-- 站点没选之前不摆导航预览、也不摆卡片：这一页读的是「某一个站点」的栏目，一个都还没选就等于什么都还没读。
         以前它是进页面自动取列表里第一个站点——那一屏看着像「平台只有这一站的栏目」，其实是界面替你选了一个。 -->
    <!-- 还没选站点：说清这一页读的是哪一座站，不替你选第一个（B 类内联） -->
    <p v-if="pickNotice" class="scope-hint">{{ pickNotice }}</p>
    <a-alert v-if="loadError" type="error" show-icon class="section-admin-page__notice" :message="loadError" />
    <a-alert v-if="saveError" type="error" show-icon class="section-admin-page__notice">
      <template #message>
        这一批没写进去（后端原话：{{ saveError }}）。
        整批是原子的，所以库里仍是保存前那一份，下面卡片上的草稿也还在，改了名字没丢。
      </template>
    </a-alert>

    <!-- 导航实时预览：动的就是页头那一排栏目名，草稿一改这里立刻跟着变。
         为什么不复用 SiteHeaderBlock：那个是访客端的页头，要吃 shell 与真栏目接口才能拼出地址与折叠态，
         这一条只要「人现在起的名字排在第几个」，套上来只会把没开通的东西也渲一遍（那是假预览）。 -->
    <div v-if="siteChosen" class="section-admin-page__nav">
      <span class="section-admin-page__nav-label">顶部导航预览</span>
      <template v-if="navPreview.length">
        <span v-for="row in navPreview" :key="row.key" class="section-admin-page__nav-item">
          {{ drafts[row.key].displayName || row.displayName }}
        </span>
      </template>
      <span v-else class="section-admin-page__nav-empty">
        导航上一个栏目都没有：访客看到的顶部导航就是空的。
      </span>
    </div>

    <div v-if="siteChosen" class="section-admin-page__toolbar">
      <a-space wrap>
        <a-button type="primary" :disabled="saving || !dirtyCount" :loading="saving" @click="saveAll">
          保存到站点{{ dirtyCount ? `（${dirtyCount} 处改动）` : '' }}
        </a-button>
        <a-button :disabled="!dirtyCount" @click="resetAll">全部还原</a-button>
        <a-button v-if="orderedRows.length" :disabled="saving" @click="askBulk('enable')">全选开通</a-button>
        <a-button v-if="orderedRows.length" :disabled="saving" @click="askBulk('disable')">全选停用</a-button>
        <span v-if="!dirtyCount" class="section-admin-page__muted">
          草稿和库里一模一样，没有可保存的改动——这一句是状态，不是按钮坏了。
        </span>
      </a-space>
    </div>

    <a-spin v-if="siteChosen" :spinning="loading">
      <div class="section-admin-page__grid">
        <a-card v-for="(record, position) in orderedRows" :key="record.key" size="small"
                class="section-card" :class="{ 'section-card--off': !draft(record.key).enabled }">
          <template #title>
            <span class="section-card__title">
              {{ draft(record.key).displayName || record.displayName }}
              <a-tag v-if="dirty(record.key)" color="orange">未保存</a-tag>
              <a-tag v-if="!draft(record.key).enabled">已关掉</a-tag>
            </span>
          </template>

          <a-descriptions :column="1" size="small" class="section-card__meta">
            <a-descriptions-item label="对外地址">
              <a :href="record.publicPath" target="_blank" rel="noopener">{{ record.publicPath }}</a>
            </a-descriptions-item>
            <a-descriptions-item label="内容入口">{{ record.contentEntry }}</a-descriptions-item>
          </a-descriptions>

          <div class="section-card__row">
            <span class="section-card__field-label">中文名</span>
            <a-input v-model:value="draft(record.key).displayName" :placeholder="record.displayName"
                     style="width: 160px" />
          </div>
          <div class="section-card__row">
            <span class="section-card__field-label">开通</span>
            <a-switch :checked="draft(record.key).enabled"
                      @change="(v: boolean) => onEnabledChange(record.key, v)" />
          </div>
          <div class="section-card__row">
            <span class="section-card__field-label">进顶部导航</span>
            <!-- 栏目关掉时这一颗置灰：栏目都关了还谈导航可见性是假选项，两个开关的数据仍分开落库 -->
            <a-switch :checked="draft(record.key).navVisible" :disabled="!draft(record.key).enabled"
                      @change="(v: boolean) => draft(record.key).navVisible = v" />
          </div>
          <div class="section-card__row">
            <span class="section-card__field-label">导航顺序</span>
            <!-- 这里原来是一个 a-input-number：那个框要人先记住全场有几个 10、几个 20 才敢改数，
                 而超管真正想表达的只有「这一栏挪到邻栏前面/后面」。换成上下两个按钮，动的还是同一个
                 navSort 字段。也不用拖拽：那要多引一个依赖，而栏目一共六七张卡，点两下的成本比装一套 dnd 低。
                 改成整批保存之后换序顺带不再有两半：一次点「保存到站点」发的是全部栏目。 -->
            <a-space :size="4">
              <a-button size="small" :disabled="!canMove(record.key, -1)" @click="move(record.key, -1)">↑</a-button>
              <a-button size="small" :disabled="!canMove(record.key, 1)" @click="move(record.key, 1)">↓</a-button>
              <span class="section-card__sort">{{ draft(record.key).navSort }}</span>
            </a-space>
          </div>
          <div class="section-card__row">
            <span class="section-card__field-label">落地页</span>
            <a-tag v-if="record.landingPageId" color="green">有已发布页</a-tag>
            <a-tag v-else color="orange">没有落地页</a-tag>
          </div>

          <div class="section-card__preview">
            <a-button size="small" :disabled="!record.landingPageId" :loading="previewLoading === record.key"
                      @click="openPreview(record)">
              看示例页
            </a-button>
            <span v-if="!record.landingPageId" class="section-card__preview-hint">
              这一栏还没有落地页：示例要有真页面才渲得出来，这里不拿别的页凑一张。
            </span>
          </div>
        </a-card>
      </div>
    </a-spin>

    <!-- 建议卡要在站点选好之后才摆：「采纳」是把建议填进这一页的草稿，草稿还没读出来时点它，
         每一条都会对上词表里那些 key 之外的东西，报回一句「对不上」——那是界面自己造的假失败。 -->
    <SectionAdviceCard v-if="adviceBriefId !== null && siteChosen" class="section-admin-page__advice" mode="apply"
                       :brief-id="adviceBriefId" :site-id="siteId" :local-edits-pending="dirtyCount > 0"
                       @apply="applyAdvice" />
    <p v-else-if="adviceBriefId === null" class="section-admin-page__muted section-admin-page__advice-hint">
      这一页没有挂建议卡：栏目建议是按需求单出的，从需求单详情点进来（地址上带 briefId）才会看到那一张。
    </p>

    <!-- 示例页弹窗：这一屏真正要回答的是「访客看到的那一页长什么样」，
         所以取景尽量给满——96vw 宽 + 视口高度内滚动，不再压成卡片里那块 420×320 的缩略。 -->
    <a-modal v-model:open="previewModalOpen" :title="previewModalTitle" :footer="null" width="96vw"
             :body-style="{ padding: '0 16px 16px' }" style="top: 16px" :mask-closable="true"
             class="section-preview-modal" @cancel="closePreview">
      <a-spin :spinning="previewModalLoading">
        <p v-if="previewModalError" class="section-preview-modal__error">
          示例页没读到（后端原话：{{ previewModalError }}）。
        </p>
        <div v-else-if="activePreview" class="section-preview-modal__body">
          <PortalViewportPreview :blocks="activePreview.blocks ?? null" :theme="activePreview.theme ?? null" />
        </div>
      </a-spin>
    </a-modal>

    <!-- 全选开通 / 停用的确认 Sheet：只改这一页草稿，不直接写库 -->
    <UiSheet
      v-model:open="bulkSheetOpen"
      :title="bulkSheetTitle"
      :confirm-text="bulkSheetMode === 'enable' ? '全部开通' : '全部停用'"
      @confirm="applyBulk"
    >
      <p class="section-bulk-sheet__desc">{{ bulkSheetDesc }}</p>
      <p class="section-bulk-sheet__note">确认只改这一页草稿，写库仍需点「保存到站点」。</p>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import message from 'ant-design-vue/es/message'
import { InfoCircleOutlined } from '@ant-design/icons-vue'
import { portalSectionsApi, type SectionAdviceItem, type SectionBulkItem, type SectionState } from '../../api/portalSections'
import { portalPagesApi, type PreviewPage } from '../../api/portalPages'
import { siteApi, tenantApi } from '../../api/workspace'
import { siteStatusText } from '../../api/siteBriefs'
import { localePlanLabel } from '../../utils/portalSites'
import { useAuthStore } from '../../stores/auth'
import PortalViewportPreview from '../../portal/blocks/PortalViewportPreview.vue'
import SectionAdviceCard from './SectionAdviceCard.vue'
import PageTitle from '../../components/PageTitle.vue'
import { UiCard, UiPopover, UiSheet } from '../../components/ui'
// 示例页用的是访客端同一个渲染框；区块/设计包的全局样式也必须一起进来，
// 否则后台里的示例页只有零散 scoped 样式、没有 flight-path 这类整站版式（河南祈飞就是这一档）。
import '@/styles/portal-preview.less'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-6）
const robot = useRobotNotices()

/**
 * 超管栏目卡片页（Spec §5.2 / §7.2 + Spec-D D4，N5：栏目归超管）。
 *
 * 客户原话是「栏目选择这一块太丑了 ui」，超管原话是「改栏目要点六次保存」，这一版就是冲这两条：
 * 1. 一张卡一个栏目，卡里放示例页缩略（渲染框沿用访客端那一个 PortalViewportPreview），
 *    顶上另有一条导航实时预览——草稿一改就看到，不用先把改动落库再刷新；
 * 2. 保存只有<strong>一条</strong>整批请求（`PUT .../sections/bulk`），后端整批原子，
 *    回的是改完后的全量生效态，界面直接拿它覆盖本地，不自己数「改了几条」；
 * 3. 卡片集合、显示名占位、对外地址、内容入口全来自 `GET /api/admin/sites/{id}/sections`，
 *    这一页没有第二份栏目清单（I-1）；
 * 4. 「进顶部导航」在栏目关掉时置灰——那是个假选项；但数据仍分两栏落库，
 *    关栏目时界面顺手把导航也收掉，免得库里留着「关着却上导航」那种要靠人记住的状态；
 * 5. 导航顺序是上下按钮，按一次换的是<strong>看得见的邻位</strong>：卡片顺序就按草稿的 navSort 排，
 *    所以点完按钮的位置变化和顶上那条预览同时看得见。
 */

const route = useRoute()

interface Draft {
  displayName: string;
  enabled: boolean;
  navVisible: boolean;
  navSort: number;
}

/** 下拉里每一项要摆的四个读数：站名、编号、状态、归属租户（2026-10-27 流程评审拍板③） */
interface SitePick {
  id: number;
  name?: string | null;
  status?: string | null;
  tenantId?: number | null;
  defaultLocale?: string | null;
  enabledLocales?: string | null;
}

const sites = ref<SitePick[]>([])
const sitesNote = ref('')
/**
 * 租户名只是把「这一站归谁」说清楚，取不到就退回「租户 #编号」，不编一个名字出来
 * （与站点清单 `SitesView` 同一走法、同一个 `tenantApi.list()`，不抄第二份租户清单）。
 */
const tenantNames = ref<Record<number, string>>({})
const auth = useAuthStore()
const canReadSites = computed(() => auth.hasPermission('portal:build:manage'))
const siteId = ref<number | null>(null)
const rows = ref<SectionState[]>([])
const drafts = reactive<Record<string, Draft>>({})
const loading = ref(false)
const saving = ref(false)
const loadError = ref('')
const saveError = ref('')
/** 建议卡只在这页从需求单详情跳进来（地址带 briefId）时出现：建议本来就是按需求单出的 */
const adviceBriefId = computed<number | null>(() => {
  const raw = route.query.briefId
  const text = Array.isArray(raw) ? raw[0] : raw
  const parsed = Number(text)
  return text && Number.isFinite(parsed) && parsed > 0 ? parsed : null
})

/**
 * 下拉那一行摆全四个读数：`站名 #编号 · 状态 · 租户`。
 *
 * <p>原来只有 `site.name`：平台上有几十座站、名字还会重复（候选站叫「XX 的方案 1/2/3」，
 * 归档的旧方案同名），只看名字就等于让超管凭印象猜自己点进了哪一座——而这一页点下去改的是那一站的栏目，
 * 保存还是整批写。状态非摆不可是因为 <code>archived</code> 的那一套写不进栏目（2026-10-27 拍板④）。</p>
 */
const siteOptions = computed(() => sites.value.map(site => {
  const plan = localePlanLabel(site.defaultLocale, site.enabledLocales)
  // 旧回包/测试桩没有语言两列时不硬写「未设语言」：那里本来就没有可读的值
  const planPart = plan === '未设语言' ? '' : ` · ${plan}`
  return {
    value: site.id,
    label: `${site.name || '未命名站点'} #${site.id} · ${siteStatusText(site.status)}`
      + ` · ${tenantLabel(site.tenantId)}${planPart}`
  }
}))

const siteChosen = computed(() => siteId.value !== null)

const sitePlaceholder = computed(() => {
  if (!canReadSites.value) return '这个账号读不到站点清单'
  if (!sites.value.length) return '没有可选的站点'
  return '选一个站点（这一页不替你选）'
})

/**
 * 站点没选之前那一页什么都没读，所以这里要摆一句「还没读」。
 *
 * <p>站点清单本身有问题时（缺码 / 那一发失败 / 一家都没有）成因已经写在上面的 `sitesNote` 里，
 * 这里不再重复一遍。</p>
 */
const pickNotice = computed(() => {
  if (siteChosen.value || sitesNote.value) {
    return ''
  }
  return '先从上面选一个站点：栏目是挂在某一个站点上的，这一页不替你选第一个。'
    + '选了哪一座，下面的卡片、顶部导航预览和那颗「保存到站点」动的就都是哪一座。'
})

function tenantLabel(tenantId?: number | null): string {
  if (!tenantId) return '未绑定客户'
  return tenantNames.value[tenantId] || `客户 #${tenantId}`
}

/**
 * 卡片顺序 = 当前草稿的导航顺序（稳定排序：同值仍按接口回的那份词表序，
 * 后端 `SectionAccess.states` 本来就是按词表声明序回的）。
 *
 * <p>为什么界面得先按 navSort 排一遍：上下按钮的语义是「和看得见的那个邻位换」，
 * 而接口回的行序是词表序、和 navSort 不保证一致——不排的话点「↑」换到的可能是屏幕外那张卡，
 * 数字变了、卡却没动，等于让人对着看不见的东西操作。</p>
 */
const orderedRows = computed<SectionState[]>(() =>
  [...rows.value].sort((left, right) => sortOf(left.key) - sortOf(right.key))
)

/** 顶部那条预览：进导航的那几张卡、按当前草稿的名字与顺序排 */
const navPreview = computed<SectionState[]>(() =>
  orderedRows.value.filter(row => draft(row.key)?.enabled && draft(row.key)?.navVisible)
)

const dirtyCount = computed(() => rows.value.filter(row => dirty(row.key)).length)

/** 整页顶部那句已开通数量：读的是草稿里的开通态，与卡片开关同步 */
const enabledCount = computed(() => orderedRows.value.filter(row => draft(row.key)?.enabled).length)

const pageSummary = computed(() => {
  if (!siteChosen.value) return '先选一个站点，这里会显示这一站的栏目开通数量与顶部导航'
  if (loading.value) return '正在读取这一站的栏目…'
  if (loadError.value) return '这一站栏目没读上来，可点「刷新」重试'
  return `已开通 ${enabledCount.value} / ${orderedRows.value.length} 个栏目 · 顶部导航 ${navPreview.value.length} 个`
})

function sortOf(key: string): number {
  return drafts[key]?.navSort ?? 0
}

/** 这张卡在导航里有没有邻位（头一张的「↑」、末一张的「↓」）：不给一颗点了没反应的按钮 */
function canMove(key: string, delta: number): boolean {
  const index = orderedRows.value.findIndex(row => row.key === key)
  const target = index + delta
  return index >= 0 && target >= 0 && target < orderedRows.value.length
}

/** 与看得见的那个邻位交换导航顺序：两张卡的草稿同时改，一次整批保存就把这一对写干净 */
function move(key: string, delta: number) {
  const list = orderedRows.value
  const index = list.findIndex(row => row.key === key)
  const target = index + delta
  if (index < 0 || target < 0 || target >= list.length) {
    return
  }
  const mine = draft(key)
  const neighbour = draft(list[target].key)
  if (!mine || !neighbour) {
    return
  }
  if (mine.navSort === neighbour.navSort) {
    // 同值是旧数字框留下的历史数据（两个栏目可以都填 3）：换值换不出任何差别，
    // 那就把这一格挪到邻位的上一名/下一名，让按钮在任何数据上都有看得见的反应
    mine.navSort = neighbour.navSort + delta
    return
  }
  const swap = mine.navSort
  mine.navSort = neighbour.navSort
  neighbour.navSort = swap
}

function draft(key: string): Draft {
  return drafts[key]
}

function dirty(key: string): boolean {
  const current = draft(key)
  const saved = rows.value.find(row => row.key === key)
  if (!current || !saved) {
    return false
  }
  return current.displayName !== saved.displayName
    || current.enabled !== saved.enabled
    || current.navVisible !== saved.navVisible
    || current.navSort !== saved.navSort
}

function onEnabledChange(key: string, enabled: boolean) {
  draft(key).enabled = enabled
  // 关掉栏目时把导航一起收掉：留着 nav_visible=1 会让「四处一致」变成一句要靠人记住的话
  if (!enabled) {
    draft(key).navVisible = false
  }
}

/** 后端回的全量生效态是唯一的一份真相：界面只覆盖，不自己拼「哪几条改了」 */
function applyStates(states: SectionState[]) {
  rows.value = states
  states.forEach(state => {
    drafts[state.key] = {
      displayName: state.displayName,
      enabled: state.enabled,
      navVisible: state.navVisible,
      navSort: state.navSort
    }
  })
  Object.keys(drafts).forEach(key => {
    if (!states.some(state => state.key === key)) {
      delete drafts[key]
    }
  })
  // 落地页可能已经换过：示例页缓存不作数了，下次点开重取
  Object.keys(previews).forEach(key => delete previews[key])
  previewModalOpen.value = false
}

async function load() {
  if (siteId.value === null) {
    return
  }
  loading.value = true
  loadError.value = ''
  saveError.value = ''
  try {
    applyStates(await portalSectionsApi.adminList(siteId.value))
  } catch (error: any) {
    loadError.value = error?.message || '栏目读取失败'
  } finally {
    loading.value = false
  }
}

async function saveAll() {
  if (siteId.value === null || !dirtyCount.value) {
    return
  }
  // 整批发的是全部栏目，不只发脏的那几张：换序本来就是两张卡一起动，少发一张就会留下一对相同的
  // navSort；后端整批原子，多发的栏目只是把同样的值再写一遍，代价比留一个半截状态小
  const items: SectionBulkItem[] = orderedRows.value.map(record => ({
    key: record.key,
    displayName: draft(record.key).displayName,
    enabled: draft(record.key).enabled,
    navVisible: draft(record.key).navVisible,
    navSort: draft(record.key).navSort
  }))
  const changed = dirtyCount.value
  saving.value = true
  saveError.value = ''
  try {
    const states = await portalSectionsApi.adminBulkUpdate(siteId.value, items)
    applyStates(states)
    message.success(`已保存到站点（${changed} 处改动）`)
  } catch (error: any) {
    // 后端那句中文原因就是「为什么一条都没写」（key 不认识/重复等），原样挂出来，不转成「保存失败」
    saveError.value = error?.message || '栏目保存失败'
  } finally {
    saving.value = false
  }
}

function resetAll() {
  rows.value.forEach(row => {
    drafts[row.key] = {
      displayName: row.displayName,
      enabled: row.enabled,
      navVisible: row.navVisible,
      navSort: row.navSort
    }
  })
}

/* ---------------- 全选开通 / 停用：先弹 Sheet 确认，确认后只改草稿，写库仍是「保存到站点」 ---------------- */

const bulkSheetOpen = ref(false)
const bulkSheetMode = ref<'enable' | 'disable'>('enable')
const bulkSheetTitle = computed(() => (bulkSheetMode.value === 'enable' ? '全选开通栏目' : '全选停用栏目'))
const bulkSheetDesc = computed(() => {
  const total = orderedRows.value.length
  return bulkSheetMode.value === 'enable'
    ? `会把全部 ${total} 个栏目的「开通」打开；各栏「进顶部导航」保留各自草稿里的设置。`
    : `会把全部 ${total} 个栏目的「开通」关掉，同时收掉它们的「进顶部导航」。`
})

function askBulk(mode: 'enable' | 'disable') {
  if (!orderedRows.value.length) return
  bulkSheetMode.value = mode
  bulkSheetOpen.value = true
}

function applyBulk() {
  orderedRows.value.forEach(row => {
    if (bulkSheetMode.value === 'enable') {
      draft(row.key).enabled = true
    } else {
      onEnabledChange(row.key, false)
    }
  })
  bulkSheetOpen.value = false
}

/**
 * 采纳 = 把建议搬进草稿，写库那一下仍然是上面那条「保存到站点」（拍板 N2）。
 * 对不上这一页的 key 一个都不新建：栏目词表住在后端，界面不认识的东西就该说它不认识。
 */
function applyAdvice(items: SectionAdviceItem[]) {
  const unknown: string[] = []
  items.forEach(item => {
    const target = drafts[item.sectionKey]
    if (!target) {
      unknown.push(item.label || item.sectionKey)
      return
    }
    target.displayName = item.label
    target.enabled = item.enabled
    target.navVisible = item.enabled ? item.navVisible : false
    target.navSort = item.navSort
  })
  if (unknown.length) {
    saveError.value = `这几条建议对不上这一页的栏目，没有搬进来：${unknown.join('、')}。`
      + '词表住在后端那一份里，界面不替它凭空补一张卡。'
  } else {
    message.success('建议已填进草稿：点「保存到站点」才会写库')
  }
}

/* ---------------- 示例页弹窗：点开那张卡才取那一页，六张卡不该在进页面时发六发请求 ---------------- */

const previews = reactive<Record<string, PreviewPage | null>>({})
const previewErrors = reactive<Record<string, string>>({})
const previewLoading = ref('')
const previewModalOpen = ref(false)
const activePreviewKey = ref('')
const previewModalTitle = ref('示例页')

const activePreview = computed<PreviewPage | null>(() =>
  activePreviewKey.value ? previews[activePreviewKey.value] ?? null : null
)

const previewModalLoading = computed(() => previewLoading.value === activePreviewKey.value)

const previewModalError = computed(() =>
  activePreviewKey.value ? previewErrors[activePreviewKey.value] || '' : ''
)

async function openPreview(record: SectionState) {
  activePreviewKey.value = record.key
  previewModalTitle.value = `${draft(record.key)?.displayName || record.displayName} · 示例页`
  previewModalOpen.value = true
  // 这一页读过一次就缓存：同一栏反复开关不该反复打后端
  if (previews[record.key] || !record.landingPageId) {
    return
  }
  previewLoading.value = record.key
  previewErrors[record.key] = ''
  try {
    previews[record.key] = await portalPagesApi.preview(record.landingPageId)
  } catch (error: any) {
    previewErrors[record.key] = error?.message || '示例页读取失败'
  } finally {
    previewLoading.value = ''
  }
}

function closePreview() {
  previewModalOpen.value = false
}

/**
 * 站点清单自己那一发（缺码 / 失败 / 空）都在这一处说话，界面不许留一个「不知道为什么是空的」下拉。
 *
 * <p>这一页按 `portal:build:section` 放行，而清单是 `portal:build:manage` 的口，所以缺码要先挡住再发请求：
 * 不然 403 会被读成「平台没有站点」。</p>
 */
async function loadSites() {
  if (!canReadSites.value) {
    sitesNote.value = '这个账号没有 portal:build:manage，站点清单读不出来：没有站点可选，这一页就列不出栏目（这一页本身要的是 portal:build:section）'
    return
  }
  sitesNote.value = ''
  try {
    const siteList = await siteApi.list({ scope: 'content' })
    sites.value = (siteList || []).map(site => ({
      id: site.id,
      name: site.name,
      status: site.status,
      tenantId: site.tenantId,
      defaultLocale: (site as SitePick).defaultLocale,
      enabledLocales: (site as SitePick).enabledLocales
    }))
    if (!sites.value.length) {
      sitesNote.value = '平台一个站点都还没有：栏目是挂在站点上的，没有站点这一页就无从列起。'
        + '先去「站点与客户 > 站点清单」开一座，或走「建站 > 新建站点」出一套。'
    }
  } catch (error: any) {
    // 失败要说成失败：这一发没回来时，下拉里「一个站点都没有」是界面自己编的读数
    sites.value = []
    sitesNote.value = `站点清单没取到（后端原话：${error?.message || '未知原因'}）：`
      + '这不是「平台没有站点」，是这一发失败了，点上面那颗「刷新」再试一次'
  }
  if (siteId.value !== null && !sites.value.some(site => site.id === siteId.value)) {
    // 选中的那一站不在刚取回的清单里（清单读失败时整份就是空的）：留着那个号就是让界面拿一个没读到的站点摆卡片
    siteId.value = null
  }
  void loadTenantNames()
}

async function loadTenantNames() {
  try {
    const list = await tenantApi.list()
    const map: Record<number, string> = {}
    ;(list || []).forEach(tenant => {
      if (tenant?.id != null) {
        map[tenant.id] = tenant.name || tenant.code || `客户 #${tenant.id}`
      }
    })
    tenantNames.value = map
  } catch {
    // 名字只是让下拉更好读，读不到就退回「租户 #编号」：这一页不能因为少一个名字就读不了栏目
  }
}

/** 「刷新」刷的是这一页的两发：站点清单没取到时，只重发栏目那一发永远还是空的 */
async function refresh() {
  await loadSites()
  await load()
}

onMounted(() => {
  // 栏目口径与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['portal.sections.intro']
  robot.announce(
    { key: 'portal.sections.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  refresh()
})
</script>

<style scoped lang="less">
/* 前置条件与清单说明：一行灰字，不占色块（SPEC-UI-11 B 类） */
.scope-hint {
  margin-bottom: 16px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: 20px;
}

/* 玻璃工具栏：只包站点选择与说明入口，下面的内容仍是纯白卡片 */
.section-admin-page__toolbar-shell {
  margin-bottom: 14px;
  padding: 10px 12px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  background: var(--ui-glass-popover-bg);
  background: color-mix(in srgb, var(--ui-surface) 78%, transparent);
  backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
  box-shadow: var(--ui-shadow-control);
}

.section-admin-page__rule-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: var(--ui-control-height-md);
  padding: 0 10px;
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  background: var(--ui-control-bg);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  cursor: pointer;
}

.section-admin-page__rule-trigger:hover {
  background: var(--ui-control-bg-hover);
  color: var(--ui-label);
}

.section-rule-panel__title {
  display: block;
  margin-bottom: 8px;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
}

.section-rule-panel__list {
  margin: 0;
  padding-left: 18px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.7;
}

.section-bulk-sheet__desc {
  margin: 0 0 8px;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  line-height: 1.6;
}

.section-bulk-sheet__note {
  margin: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
}

.section-admin-page {
  &__filter {
    margin-bottom: 12px;
  }

  &__notice {
    margin-bottom: 16px;
  }

  &__muted {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  // 页头那一排的名字是超管最想要的反馈，所以摆在卡上面，不是等保存完再刷新看
  &__nav {
    display: flex;
    align-items: center;
    gap: 20px;
    flex-wrap: wrap;
    padding: 12px 16px;
    margin-bottom: 16px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-field);
    box-shadow: var(--ui-shadow-card);
  }

  &__nav-label {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  &__nav-item {
    font-weight: 500;
  }

  &__nav-empty {
    color: var(--ui-label-3);
  }

  &__toolbar {
    margin-bottom: 16px;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    gap: var(--ui-gap);
  }

  &__advice {
    margin-top: 24px;
  }

  &__advice-hint {
    margin-top: 24px;
  }
}

.section-card {
  border-color: var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  background: var(--ui-surface);
  box-shadow: var(--ui-shadow-card);
  transition: box-shadow var(--ui-dur-fast) ease, border-color var(--ui-dur-fast) ease;

  &:hover {
    box-shadow: var(--ui-shadow-card-hover);
  }

  &--off {
    background: var(--ui-surface-subtle);
    box-shadow: none;
  }

  &__title {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--ui-label);
    font-weight: 600;
  }

  &__meta {
    margin-bottom: 12px;
  }

  &__row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }

  &__field-label {
    width: 84px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  // 换序后当前值要看得见：只有两个箭头的按钮，点完不知道自己在第几名
  &__sort {
    color: var(--ui-label-3);
    font-variant-numeric: tabular-nums;
  }

  &__preview {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px dashed var(--ui-hairline);
  }

  &__preview-hint {
    margin: 8px 0 0;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }
}

/* 示例页弹窗：取景尽量给满，页面本身在弹窗内滚动 */
.section-preview-modal__error {
  margin: 8px 0;
  color: var(--ui-danger-text);
  font-size: var(--ui-font-caption);
}

.section-preview-modal__body {
  height: calc(100vh - 130px);
  overflow: auto;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);
  background: var(--ui-surface);
}

.section-preview-modal__body :deep(.pbv) {
  max-width: none;
  max-height: none;
}
</style>
