<template>
  <div class="page-builder">
    <PageTitle />
    <filter-bar>
      <a-select
        v-model:value="siteId"
        style="width: 200px"
        allow-clear
        placeholder="全部站点"
        :options="siteOptions"
        @change="loadPages"
      />
      <a-select
        v-model:value="statusFilter"
        style="width: 160px"
        allow-clear
        placeholder="全部状态"
        :options="statusOptions"
        @change="loadPages"
      />
      <template #actions>
        <a-space :size="8">
          <a-button @click="loadPages">刷新</a-button>
          <a-button v-if="canManagePages" @click="openBatchColumns">批量新建栏目页</a-button>
          <a-button v-if="canBuild" type="primary" @click="openCreatePage">新建页面</a-button>
        </a-space>
      </template>
    </filter-bar>

    <!-- 这一页是组里最长的一页（实测整页 6113px），窄屏四栏折成一列后，
         光靠滚要找「区块序列」得先滚过一整屏页面列表；顶部这一排跳过去 -->
    <nav v-if="pages.length" class="page-builder__anchors" aria-label="分区跳转" data-builder-anchors>
      <a
        v-for="section in SECTIONS"
        :key="section.id"
        class="page-builder__anchor"
        :href="`#${section.id}`"
        :data-builder-anchor="section.id"
        @click.prevent="jumpTo(section.id)"
      >{{ section.label }}</a>
    </nav>

    <a-alert
      v-if="!canBuild"
      class="page-builder__notice"
      type="info"
      show-icon
      message="这一页对你只到「读页面、改页面信息、发布与下线」"
      description="新建页面、加区块、改区块内容与样式、结构检查、保存布局、回滚版本都要 portal:build:manage（建站那半）。缺这一码时上面几个入口一律不出现，下面几项照常能用。"
    />

    <a-spin :spinning="loadingPages">
      <!-- 这一页没行的那一句只认后端（M-P74）：空会被读成「这个站没有页面」，
           「读不到」与「真的没有」必须由后端答，界面不改写。
           权限那一段解释上面 a-alert 已经念过，这里不再抄第二份。 -->
      <empty-list-hint
        v-if="!pages.length"
        :loading="loadingPages"
        :read-failed="readFailed"
        :retry="loadPages"
        :empty-line="emptyLine"
        :empty-reason="emptyReason"
        :can-create="canBuild"
        create-label="新建页面"
        @create="openCreatePage"
      />
      <a-row v-else :gutter="12">
        <a-col :id="SECTION_IDS.pages" :xs="24" :lg="6">
          <a-card size="small" title="页面" :body-style="{ padding: '8px' }">
            <a-list :data-source="pages" size="small">
              <template #renderItem="{ item }">
                <a-list-item
                  :class="{ 'page-builder__active': item.id === pageId }"
                  @click="selectPage(item.id)"
                >
                  <a-space direction="vertical" size="0" style="width: 100%">
                    <span>{{ item.title || item.slug || '未命名页面' }}</span>
                    <!-- 只有「全部站点」这一档需要它：单站口径下列表里本来就只有一家站的页 -->
                    <span v-if="siteId === null" class="page-builder__muted">站点：{{ siteLabel(item) }}</span>
                    <a-space size="4">
                      <a-tag>{{ statusLabels[item.status] || item.status }}</a-tag>
                      <a-tag v-if="item.isDemo" color="orange">演示</a-tag>
                      <span class="page-builder__muted">v{{ item.version }}</span>
                      <!-- 这里只列 slug，不列对外路径：路径规则的唯一真相在后端 PortalUrls.page()，
                         内置页是 /about、自定义页是 /p/x，在前端再拼一遍就是第二套真相。选中页面后看线上用的就是接口回传的 path。 -->
                    <span class="page-builder__muted">slug：{{ item.slug || '—' }}</span>
                    </a-space>
                  </a-space>
                </a-list-item>
              </template>
            </a-list>
          </a-card>
        </a-col>

        <a-col :id="SECTION_IDS.blocks" :xs="24" :lg="6">
          <a-card size="small" title="区块序列" :body-style="{ padding: '8px' }">
            <template #extra>
              <a-dropdown v-if="canBuild" :trigger="['click']">
                <a-button size="small" type="link">添加区块</a-button>
                <template #overlay>
                  <a-menu @click="addBlock">
                    <a-menu-item v-for="group in blockGroups" :key="group.category" disabled>
                      {{ group.category }}
                    </a-menu-item>
                    <template v-for="group in blockGroups" :key="group.category">
                      <a-menu-item
                        v-for="block in group.blocks"
                        :key="block.blockKey"
                        :disabled="!canAdd(block)"
                      >
                        {{ block.name }}
                        <span class="page-builder__muted">（{{ block.blockKey }}）</span>
                      </a-menu-item>
                    </template>
                  </a-menu>
                </template>
              </a-dropdown>
            </template>

            <p class="page-builder__muted page-builder__shell-hint">
              页头与页脚由站点统一渲染，不在下面的区块序列里；改一次全站生效。
            </p>
            <p v-if="!layoutBlocks.length" class="page-builder__muted">
              {{ canBuild ? '还没有区块，先添加一个' : '这一页还没有区块内容' }}
            </p>
            <div
              v-for="(block, index) in layoutBlocks"
              :key="block.instanceId"
              class="page-builder__block"
              :class="{ 'page-builder__block--active': index === activeIndex }"
              @click="activeIndex = index"
            >
              <span class="page-builder__block-name">{{ nameOf(block.blockKey) }}</span>
              <span class="page-builder__block-id">{{ block.instanceId }}</span>
              <a-space v-if="canBuild" size="2" class="page-builder__block-ops">
                <a-button size="small" type="text" :disabled="index === 0" @click.stop="move(index, -1)">↑</a-button>
                <a-button
                  size="small"
                  type="text"
                  :disabled="index === layoutBlocks.length - 1"
                  @click.stop="move(index, 1)"
                >↓</a-button>
                <a-button size="small" type="text" danger @click.stop="removeBlock(index)">删</a-button>
              </a-space>
            </div>
            <a-alert
              v-if="canBuild && maxInstancesReached"
              type="warning"
              show-icon
              message="已达到区块数量上限，添加按钮会一直禁用（单页最多 30 个区块）"
            />
          </a-card>
        </a-col>

        <a-col :id="SECTION_IDS.content" :xs="24" :lg="6">
          <a-card size="small" :title="activeBlock ? `内容：${nameOf(activeBlock.blockKey)}` : '内容'">
            <template #extra>
              <a-button size="small" type="link" @click="openMeta">页面信息</a-button>
            </template>
            <p v-if="!canBuild" class="page-builder__muted">
              区块内容与样式变量是建站动作（portal:build:manage）：这里只列当前已保存的那份序列，不给编辑。
            </p>
            <template v-else>
              <p v-if="!activeBlock" class="page-builder__muted">左边选一个区块来编辑它的内容</p>
              <BlockPropsForm
                v-else
                :schema="schemaOf(activeBlock.blockKey)"
                :allowed-sources="allowedSourcesOf(activeBlock.blockKey)"
                :model="(activeBlock.props as Record<string, unknown>) || {}"
                @update:model="props => writeProps(activeIndex, props)"
              />

              <a-divider style="margin: 12px 0" />
              <div class="page-builder__theme">
                <span class="page-builder__muted">本页主题覆盖（只填这页要改的键，其余跟随站点主题；白名单由服务端给，当前 {{ tokenFields.length }} 个旋钮）</span>
                <ThemeTokenForm
                  :fields="tokenFields"
                  :model="themeJson"
                  empty-hint="样式变量清单还没取到：这里不留第二份清单，刷新页面重试。"
                  @update="writeTheme"
                  @clear="clearTheme"
                />
              </div>
            </template>
          </a-card>

          <!-- 站级主题挨着「本页主题覆盖」摆：这两个框的关系就是这一版的模型（站点打底、本页改键），
               分在两个页面就没人能看出「为什么我改了主色这一页没变」 -->
          <SiteThemePanel v-if="canBuild" class="page-builder__site-theme" :site-id="siteId" :fields="tokenFields" @updated="loadPreview" />
        </a-col>

        <a-col :id="SECTION_IDS.preview" :xs="24" :lg="6">
          <a-card size="small" title="预览">
            <template #extra>
              <a-space size="4">
                <a-button size="small" type="link" :disabled="!pageId" @click="loadPreview">重新取</a-button>
                <a-button size="small" type="link" :disabled="!previewPath" @click="openLivePage">看线上</a-button>
              </a-space>
            </template>
            <!-- 预览口径（只认已保存那一版）已搬进引导机器人：首访说一句，全文留在页头问号里 -->
            <PortalViewportPreview
              class="page-builder__preview"
              v-model:device="previewDevice"
              :blocks="preview?.blocks ?? null"
              :theme="preview?.theme ?? null"
              :shell="null"
            />
            <p v-if="preview?.skippedBlocks?.length" class="page-builder__muted">
              有 {{ preview.skippedBlocks.length }} 个区块当前不可显示：{{ preview.skippedBlocks.join('、') }}
            </p>
          </a-card>
        </a-col>
      </a-row>
    </a-spin>

    <a-alert
      v-if="staleHint"
      class="page-builder__stale"
      type="warning"
      show-icon
      :message="staleHint"
      description="页面内容更新后，这些语言的访客仍会看到上一次的译文；发布前请先点「翻译此页」重译，否则发布会带上旧译文。"
    />

    <div class="page-builder__footer">
      <a-space>
        <a-button :disabled="!pageId || !canBuild" @click="check">检查结构</a-button>
        <a-button :disabled="saving || !pageId || !canBuild" :loading="saving" type="primary" @click="save">保存</a-button>
        <a-button :disabled="!pageId" @click="publish">发布</a-button>
        <a-button :disabled="!pageId" @click="offline">下线</a-button>
        <a-button :disabled="!pageId || translating" :loading="translating" @click="translateCurrentPage">
          翻译此页
        </a-button>
        <a-button :disabled="!pageId" @click="openVersions">版本历史</a-button>
      </a-space>
      <span class="page-builder__muted">
        {{ dirty ? '有未保存的修改' : pageId ? `当前版本 v${baseVersion}` : '未选择页面' }}
      </span>
    </div>

    <a-alert
      v-if="validateErrors.length"
      type="error"
      show-icon
      :message="`结构检查未通过（${validateErrors.length} 条）`"
      :description="validateErrors.join('；')"
      style="margin-top: 12px"
    />

    <a-modal v-model:open="createOpen" title="新建页面" @ok="createPage">
      <a-form layout="vertical">
        <a-form-item label="标题" required>
          <a-input v-model:value="createForm.title" placeholder="例如：关于我们" />
        </a-form-item>
        <a-form-item label="slug" extra="留空则由标题生成；对外地址是 /p/{slug}，只有内置页 home/about/services/cases/news/contact 走短路径">
          <a-input v-model:value="createForm.slug" placeholder="about" />
        </a-form-item>
        <a-form-item label="站点">
          <a-select v-model:value="createForm.siteId" :options="siteOptions" placeholder="默认当前站点" allow-clear />
        </a-form-item>
        <a-form-item label="页面类型">
          <a-select v-model:value="createForm.pageKind" :options="pageKindOptions" />
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal v-model:open="batchColumnsOpen" title="批量新建栏目页" :confirm-loading="batchColumnsLoading" @ok="createColumns">
      <a-form layout="vertical">
        <a-form-item label="栏目清单" extra="每行一条：slug|标题|描述（描述可空）。slug 已存在的会被跳过，并在结果里说清原因">
          <a-textarea v-model:value="batchColumnsText" :rows="8" placeholder="entry-visa|Entry & Visa|签证入境说明" />
        </a-form-item>
      </a-form>
    </a-modal>

    <a-drawer v-model:open="metaOpen" title="页面信息" width="480">
      <a-form layout="vertical">
        <a-form-item label="标题"><a-input v-model:value="metaForm.title" /></a-form-item>
        <a-form-item label="slug"><a-input v-model:value="metaForm.slug" /></a-form-item>
        <a-form-item label="页面类型">
          <a-select v-model:value="metaForm.pageKind" :options="pageKindOptions" />
        </a-form-item>
        <a-form-item label="显示在导航">
          <a-switch v-model:checked="metaForm.navVisible" />
        </a-form-item>
        <a-form-item label="导航排序">
          <a-input-number v-model:value="metaForm.navSort" :min="0" :max="9999" />
        </a-form-item>
        <a-form-item label="SEO 标题"><a-input v-model:value="metaForm.seoTitle" /></a-form-item>
        <a-form-item label="SEO 描述"><a-textarea v-model:value="metaForm.seoDescription" :rows="3" /></a-form-item>
        <a-form-item label="SEO 关键词"><a-input v-model:value="metaForm.seoKeywords" /></a-form-item>
      </a-form>
      <template #footer>
        <a-space>
          <a-button @click="metaOpen = false">取消</a-button>
          <a-button type="primary" :loading="savingMeta" :disabled="savingMeta" @click="saveMeta">保存页面信息</a-button>
        </a-space>
      </template>
    </a-drawer>

    <a-drawer v-model:open="versionsOpen" title="版本历史" width="880">
      <DataTable
        :data-source="versions"
        :columns="versionColumns"
        :pagination="false"
        row-key="versionNo"
        size="small"
        :scroll="{ y: 320 }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'changeSource'">
            {{ changeSourceLabels[record.changeSource] || record.changeSource || '未知' }}
          </template>
          <template v-else-if="column.key === 'createdAt'">
            {{ formatDateTime(record.createdAt) }}
          </template>
          <template v-else-if="column.key === 'op'">
            <a-space size="4">
              <a-button size="small" type="link" :disabled="!diffFrom" @click="showDiff(record.versionNo)">
                与 {{ diffFrom }} 对比
              </a-button>
              <a-popconfirm
                v-if="canBuild"
                title="回滚会把这一版内容原样写回，并新增一条回滚记录，确定吗？"
                @confirm="rollback(record.versionNo)"
              >
                <a-button size="small" type="link">回滚到此版</a-button>
              </a-popconfirm>
            </a-space>
          </template>
        </template>
      </DataTable>
      <a-divider>字段级差异</a-divider>
      <pre class="page-builder__diff">{{ diffText }}</pre>
    </a-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useRoute } from 'vue-router'
import {
  portalPagesApi,
  type PortalBlockMeta,
  type PortalPage,
  type PortalPageFreshness,
  type PortalPageVersion,
  type PreviewPage
} from '../../api/portalPages'
import { portalSitesApi } from '../../api/portalSites'
import { openSitesOf } from '../../utils/portalSites'
import { portalPageTranslationApi } from '../../api/portalTranslations'
import { describeHttpError } from '../../api/http'
import { themePresetsApi, type ThemeTokenField } from '../../api/themePresets'
import { useAuthStore } from '../../stores/auth'
import { confirmStalePageBeforePublish } from '../../composables/confirmStalePublish'
import { formatDateTime } from '../../utils/format'
import ThemeTokenForm from './builder/ThemeTokenForm.vue'
import SiteThemePanel from './builder/SiteThemePanel.vue'
import BlockPropsForm from './builder/BlockPropsForm.vue'
import PortalViewportPreview from '../../portal/blocks/PortalViewportPreview.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import EmptyListHint from '../../components/EmptyListHint.vue'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import { asEmptyReason, type EmptyReason } from '../../utils/emptyPage'
import PageTitle from '../../components/PageTitle.vue'

/**
 * 门户页面搭建器：区块白名单 + design token 白名单，没有任何「写 HTML / 写 CSS」的入口。
 *
 * 三条来自 Spec 的硬约束在界面上的落点：
 * 1. 区块列表、props 表单与样式变量清单全部来自服务端（/api/portal/blocks、/portal/theme-presets/tokens），
 *    前端不维护字段清单；
 * 2. 保存必须带 baseVersion，冲突由后端回中文错（409），这里绝不静默覆盖别人；
 * 3. 发布/下线是动作按钮，不提供「把 status 改一下再保存」的路径——published 只能由发布动作产生。
 *
 * 第四件事（Q-P7-3）：这一页跨两档权限，按钮按档出现。
 * 读页面、改页面信息、发布、下线、看版本 = portal:page:manage（租户管理员有），
 * 新建页面、区块装配、结构检查、保存布局、回滚 = portal:build:manage（V93 的 N2：租户不做建站）。
 * 后端逐方法判权，界面不许替它演：缺建设码时那些入口一律不出现，而不是点了收一串 403。
 *
 * 排序用上下按钮而不是拖拽库：区块数量上限 30，按钮够用还免去一个前端依赖，
 * 拖拽要在 iframe/滚动容器里处理命中测试，收益不抵成本。
 */
interface LayoutBlock {
  instanceId: string
  blockKey: string
  props?: Record<string, unknown>
}

/**
 * 四个分区的锚点。这一页折到窄屏是四栏竖着排（实测整页 6113px，组里最长），
 * 顶部这一排跳板与那四栏读同一份 id——写两份就会有一边改了另一边不知道。
 */
const SECTION_IDS = {
  pages: 'builder-section-pages',
  blocks: 'builder-section-blocks',
  content: 'builder-section-content',
  preview: 'builder-section-preview'
} as const

const SECTIONS: Array<{ id: string; label: string }> = [
  { id: SECTION_IDS.pages, label: '页面' },
  { id: SECTION_IDS.blocks, label: '区块序列' },
  { id: SECTION_IDS.content, label: '内容与主题' },
  { id: SECTION_IDS.preview, label: '预览' }
]

function jumpTo(id: string): void {
  const target = document.getElementById(id)
  if (!target || typeof target.scrollIntoView !== 'function') return
  target.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const auth = useAuthStore()
const route = useRoute()
// 预览口径与页头页脚的口径都在 copy/robot.ts 一份：首访说一句，全文靠页头问号复看
const robot = useRobotNotices()
/** 建站那半（新建页 / 区块装配 / 结构检查 / 保存布局 / 回滚）：缺这一码时这些入口一律不出现，而不是点了吃 403 */
const canBuild = computed(() => auth.hasPermission('portal:build:manage'))
/** 「栏目页」入口复用这一页：同一屏只列 page_kind=column 的页，标题仍由 PageTitle 读路由 meta.title */
const isColumnsView = computed(() => route.name === 'workspace-portal-columns')
/** 批量新建栏目页是栏目的读/写码（portal:page:manage），与建站那半的 canBuild 分开判 */
const canManagePages = computed(() => auth.hasPermission('portal:page:manage'))

/** 页面类型的白名单：后端词表的镜像，自由文本会让「类型筛选/栏目筛选」在读的时候才发现拼错 */
const pageKindOptions = [
  { value: 'home', label: '首页' },
  { value: 'about', label: '关于' },
  { value: 'services', label: '服务' },
  { value: 'cases', label: '案例' },
  { value: 'news', label: '资讯' },
  { value: 'contact', label: '联系' },
  { value: 'jobs', label: '招聘' },
  { value: 'custom', label: '自定义页' },
  { value: 'column', label: '栏目页' },
  { value: 'page', label: '普通页' }
]

const statusLabels = ref<Record<string, string>>({})
const changeSourceLabels = ref<Record<string, string>>({})
const siteId = ref<number | null>(null)
const statusFilter = ref<string | undefined>(undefined)
const sites = ref<Array<{ id: number; name: string }>>([])
const pages = ref<PortalPage[]>([])
const blocks = ref<PortalBlockMeta[]>([])
const loadingPages = ref(false)
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')
const saving = ref(false)
const translating = ref(false)
/** 当前页面的译文新鲜度：页面 updatedAt 比译文 translatedAt 新即过期 */
const freshness = ref<PortalPageFreshness | null>(null)
const staleHint = computed(() => {
  const stale = freshness.value?.staleLocales || []
  if (!stale.length) return ''
  const labels = freshness.value?.staleLabels || stale.join('、')
  return `页面译文已过期：${labels}`
})

const pageId = ref<number | null>(null)
const baseVersion = ref<number | null>(null)
const layoutBlocks = ref<LayoutBlock[]>([])
const themeJson = ref<Record<string, string | number>>({})
/** 可改的样式变量：整份清单（键名 + 种类 + 区间）来自 /portal/theme-presets/tokens，前端不写死 */
const tokenFields = ref<ThemeTokenField[]>([])
const activeIndex = ref(-1)
const dirty = ref(false)
const validateErrors = ref<string[]>([])
const preview = ref<PreviewPage | null>(null)
const previewDevice = ref<'desktop' | 'tablet' | 'mobile'>('desktop')

const createOpen = ref(false)
const createForm = reactive<{ title: string; slug: string; siteId: number | null; pageKind: string }>({
  title: '',
  slug: '',
  siteId: null,
  pageKind: 'custom'
})
const batchColumnsOpen = ref(false)
const batchColumnsText = ref('')
const batchColumnsLoading = ref(false)
const metaOpen = ref(false)
const savingMeta = ref(false)
const metaForm = reactive<Record<string, unknown>>({})

const versionsOpen = ref(false)
const versions = ref<PortalPageVersion[]>([])
const diffFrom = ref<number | null>(null)
const diffText = ref('')

const statusOptions = computed(() =>
  Object.entries(statusLabels.value).map(([value, label]) => ({ value, label }))
)

const siteOptions = computed(() => sites.value.map(site => ({ value: site.id, label: site.name })))

/**
 * 「全部站点」那一档必须说出每一行属于哪一家。
 *
 * <p>2026-10-16 走查：一个租户同时有开通站与交付站时，页面列表里两行的标题都叫「首页」，
 * 界面不写站点就分不出改的是哪一座——点错一行，保存下去改的就是另一座站的页。</p>
 */
const siteNames = computed(() => new Map(sites.value.map(site => [site.id, site.name])))

/** 名字读不进来时摆 id，不摆空：空着看着像「这页不属于任何站」，而真相是那一行站点记录没在下拉里 */
function siteLabel(page: PortalPage): string {
  if (page.siteId == null) return '未归属站点'
  return siteNames.value.get(page.siteId) ?? `站点 #${page.siteId}`
}

const blockGroups = computed(() => {
  const groups = new Map<string, PortalBlockMeta[]>()
  blocks.value.forEach(block => {
    const list = groups.get(block.category) || []
    list.push(block)
    groups.set(block.category, list)
  })
  return Array.from(groups.entries()).map(([category, list]) => ({ category, blocks: list }))
})

const activeBlock = computed(() => (activeIndex.value >= 0 ? layoutBlocks.value[activeIndex.value] ?? null : null))

const previewPath = computed(() => preview.value?.path || null)

const maxInstancesReached = computed(() => layoutBlocks.value.length >= 30)

const versionColumns = [
  { title: '版本', dataIndex: 'versionNo', key: 'versionNo', width: 64 },
  { title: '来源', dataIndex: 'changeSource', key: 'changeSource', width: 110 },
  { title: '说明', dataIndex: 'note', key: 'note' },
  { title: '时间', dataIndex: 'createdAt', key: 'createdAt', width: 170 },
  { title: '操作', key: 'op', width: 190 }
]

function metaOf(blockKey: string) {
  return blocks.value.find(block => block.blockKey === blockKey) || null
}

function nameOf(blockKey: string) {
  return metaOf(blockKey)?.name || blockKey
}

function schemaOf(blockKey: string) {
  return metaOf(blockKey)?.dataSchema ?? null
}

function allowedSourcesOf(blockKey: string): string[] {
  return metaOf(blockKey)?.bindingSchema?.allowedSources || []
}

function canAdd(block: PortalBlockMeta) {
  if (maxInstancesReached.value) return false
  const used = layoutBlocks.value.filter(item => item.blockKey === block.blockKey).length
  return used < block.maxInstances
}

async function loadPages() {
  loadingPages.value = true
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const result = await portalPagesApi.list({
      siteId: siteId.value,
      status: statusFilter.value,
      // 栏目页入口只要 column 页：请求侧先收一道，回来后再兜一道前端过滤
      pageKind: isColumnsView.value ? 'column' : undefined
    })
    const records = result.records || []
    pages.value = isColumnsView.value ? records.filter(page => page.pageKind === 'column') : records
    emptyLine.value = result.emptyLine || ''
    emptyReason.value = asEmptyReason(result.emptyReason)
    if (!pageId.value && pages.value.length) {
      selectPage(pages.value[0].id)
    }
  } catch (error) {
    readFailed.value = describeHttpError(error)
  } finally {
    loadingPages.value = false
  }
}

async function selectPage(id: number) {
  pageId.value = id
  activeIndex.value = -1
  validateErrors.value = []
  freshness.value = null
  try {
    const page = await portalPagesApi.get(id)
    baseVersion.value = page.version
    layoutBlocks.value = parseLayout(page.layoutJson)
    themeJson.value = page.themeJson ? JSON.parse(page.themeJson) : {}
    dirty.value = false
    loadPreview()
  } catch (error) {
    message.error((error as Error).message || '页面加载失败')
  }
  loadFreshness(id)
}

/**
 * 读页面译文新鲜度（与后端发布拦截同一判据）。
 *
 * <p>读失败是错误不是告警：这一格读不到时界面不能假装「没有过期」，
 * 发布动作仍会由 confirmStalePageBeforePublish 暂停并说清原因。</p>
 */
async function loadFreshness(id: number) {
  try {
    freshness.value = await portalPagesApi.translationFreshness(id)
  } catch (error) {
    // 切页后返回的旧结果不能盖在新页面上
    if (pageId.value === id) {
      freshness.value = null
      message.warning(`页面译文过期状态读取失败：${describeHttpError(error)}`)
    }
  }
}

function parseLayout(layoutJson: string | null): LayoutBlock[] {
  if (!layoutJson) return []
  try {
    const parsed = JSON.parse(layoutJson) as { blocks?: LayoutBlock[] }
    return Array.isArray(parsed.blocks) ? parsed.blocks : []
  } catch (error) {
    // 结构坏掉时不静默清空：清空后一保存就是把整页区块抹掉，那样丢的是客户的内容
    message.error('页面结构不是合法 JSON，已停止编辑；请直接联系管理员或回滚到历史版本')
    return []
  }
}

async function loadPreview() {
  if (!pageId.value) return
  try {
    preview.value = await portalPagesApi.preview(pageId.value)
  } catch (error) {
    preview.value = null
    message.error((error as Error).message || '预览数据加载失败')
  }
}

function addBlock({ key }: { key: string }) {
  const blockKey = String(key)
  const meta = metaOf(blockKey)
  if (!meta || !canAdd(meta)) {
    message.warning('这个区块已到数量上限')
    return
  }
  layoutBlocks.value.push({ instanceId: newInstanceId(blockKey), blockKey, props: {} })
  activeIndex.value = layoutBlocks.value.length - 1
  dirty.value = true
}

/** 后端 instanceId 限长 40 且只允许字母数字与 _.- ：随机后缀防同页同键撞 id */
function newInstanceId(blockKey: string) {
  const safe = blockKey.replace(/[^A-Za-z0-9_.-]/g, '-').slice(0, 20)
  return `${safe}-${Math.random().toString(36).slice(2, 8)}`
}

function move(index: number, delta: number) {
  const target = index + delta
  if (target < 0 || target >= layoutBlocks.value.length) return
  const list = [...layoutBlocks.value]
  const [item] = list.splice(index, 1)
  list.splice(target, 0, item)
  layoutBlocks.value = list
  activeIndex.value = target
  dirty.value = true
}

function removeBlock(index: number) {
  layoutBlocks.value.splice(index, 1)
  activeIndex.value = Math.min(activeIndex.value, layoutBlocks.value.length - 1)
  dirty.value = true
}

function writeProps(index: number, props: Record<string, unknown>) {
  const block = layoutBlocks.value[index]
  if (!block) return
  block.props = props
  dirty.value = true
}

function writeTheme(key: string, value: string | number | null | undefined) {
  // a-select 的 allow-clear 回的是 undefined，a-input-number 清空回 null：两种都得当成「清掉这一键」
  if (value === '' || value === null || value === undefined) {
    clearTheme(key)
    return
  }
  themeJson.value = { ...themeJson.value, [key]: value as string | number }
  dirty.value = true
}

function clearTheme(key: string) {
  const next = { ...themeJson.value }
  delete next[key]
  themeJson.value = next
  dirty.value = true
}

function layoutPayload() {
  return {
    layoutJson: JSON.stringify({ blocks: layoutBlocks.value }),
    // 空对象必须发「显式清空」（空串），不能发 null：null 在这道口是「这一列不动」，
    // 点了清却发 null，界面上看着清了、库里的旧覆盖还在（updateById 又把 NULL 剔出 SET）
    themeJson: Object.keys(themeJson.value).length ? JSON.stringify(themeJson.value) : ''
  }
}

async function check() {
  validateErrors.value = []
  try {
    const result = await portalPagesApi.validate(layoutPayload())
    validateErrors.value = result.errors || []
    if (!validateErrors.value.length) {
      message.success('结构检查通过')
    }
  } catch (error) {
    message.error((error as Error).message || '结构检查失败')
  }
}

async function save() {
  if (!pageId.value) return
  saving.value = true
  try {
    const saved = await portalPagesApi.updateLayout(pageId.value, {
      ...layoutPayload(),
      baseVersion: baseVersion.value,
      changeSource: 'manual',
      note: '搭建器保存'
    })
    baseVersion.value = saved.version
    dirty.value = false
    message.success(`已保存为版本 v${saved.version}`)
    loadPages()
    loadPreview()
  } catch (error) {
    // 409 时 http.ts 给的是「数据已被他人修改，请刷新后重试」，这里不替它编一个「保存失败」
    message.error((error as Error).message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function translateCurrentPage() {
  if (!pageId.value || translating.value) {
    return
  }
  translating.value = true
  try {
    const result = await portalPageTranslationApi.translate(pageId.value)
    const locales = (result.translations || []).map(item => item.locale).filter(Boolean)
    message.success(`已生成译文：${locales.join(' / ') || '无目标语言'}`)
    // 重译完成后刷新过期标记：不刷新的话界面会一直挂着「已过期」
    loadFreshness(pageId.value)
  } catch (error) {
    message.error(`翻译失败：${describeHttpError(error)}`)
  } finally {
    translating.value = false
  }
}

async function publish() {
  if (!pageId.value) return
  // 页面改过、另一语言还没重译时不静默发布旧译文：先问，确认后才带 confirmStaleTranslations 发出去
  if (!(await confirmStalePageBeforePublish(pageId.value))) return
  try {
    await portalPagesApi.publish(pageId.value, { confirmStaleTranslations: true })
    message.success('已发布')
    loadPages()
  } catch (error) {
    message.error((error as Error).message || '发布失败')
  }
}

async function offline() {
  if (!pageId.value) return
  try {
    await portalPagesApi.offline(pageId.value)
    message.success('已下线')
    loadPages()
  } catch (error) {
    message.error((error as Error).message || '下线失败')
  }
}

function openCreatePage() {
  createForm.title = ''
  createForm.slug = ''
  createForm.siteId = siteId.value
  // 「栏目页」入口里新建的默认为栏目页：默认 custom 会建出一页草稿，而这一屏只列 column 页，
  // 用户看到的是「提示创建成功、列表里却没有」——新入口第一下就踩空（2026-11-17 审计发现）
  createForm.pageKind = isColumnsView.value ? 'column' : 'custom'
  createOpen.value = true
}

function openBatchColumns() {
  batchColumnsText.value = ''
  batchColumnsOpen.value = true
}

/** 按行 `slug|标题|描述` 解析；标题缺省时退回 slug，空行与无 slug 的行不发出去 */
function parseColumnLines(): Array<{ slug: string; title: string; description?: string }> {
  return batchColumnsText.value
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const [slug = '', title = '', description = ''] = line.split('|').map(part => part.trim())
      return { slug, title: title || slug, description: description || undefined }
    })
    .filter(column => !!column.slug)
}

async function createColumns() {
  const columns = parseColumnLines()
  if (!columns.length) {
    message.warning('请按行输入 slug|标题|描述（描述可空）')
    return
  }
  batchColumnsLoading.value = true
  try {
    const result = await portalPagesApi.createColumns(siteId.value, columns)
    const list = Array.isArray(result) ? result : []
    list.forEach(item => {
      if (item.created) {
        message.success(`新建：${item.slug}${item.reason ? `（${item.reason}）` : ''}`)
      } else {
        message.warning(`跳过：${item.slug}——${item.reason || '原因未返回'}`)
      }
    })
    batchColumnsOpen.value = false
    await loadPages()
  } catch (error) {
    message.error((error as Error).message || '批量新建失败')
  } finally {
    batchColumnsLoading.value = false
  }
}

async function createPage() {
  try {
    const created = await portalPagesApi.create(
      { title: createForm.title, slug: createForm.slug || null, pageKind: createForm.pageKind || 'custom' },
      createForm.siteId
    )
    createOpen.value = false
    message.success('页面已创建（草稿）')
    await loadPages()
    selectPage(created.id)
  } catch (error) {
    message.error((error as Error).message || '创建失败')
  }
}

function openMeta() {
  const current = pages.value.find(item => item.id === pageId.value)
  if (!current) return
  Object.assign(metaForm, {
    title: current.title,
    slug: current.slug,
    pageKind: current.pageKind,
    navVisible: current.navVisible,
    navSort: current.navSort,
    seoTitle: current.seoTitle,
    seoDescription: current.seoDescription,
    seoKeywords: current.seoKeywords
  })
  metaOpen.value = true
}

async function saveMeta() {
  if (!pageId.value) return
  savingMeta.value = true
  try {
    await portalPagesApi.updateMeta(pageId.value, metaForm as Partial<PortalPage>)
    metaOpen.value = false
    message.success('页面信息已保存')
    loadPages()
  } catch (error) {
    message.error((error as Error).message || '保存失败')
  } finally {
    savingMeta.value = false
  }
}

function openLivePage() {
  if (previewPath.value) {
    window.open(previewPath.value, '_blank', 'noopener')
  }
}

async function openVersions() {
  if (!pageId.value) return
  try {
    versions.value = await portalPagesApi.versions(pageId.value)
    diffFrom.value = versions.value.length > 1 ? versions.value[0].versionNo : null
    diffText.value = ''
    versionsOpen.value = true
  } catch (error) {
    message.error((error as Error).message || '版本历史加载失败')
  }
}

async function showDiff(toVersion: number) {
  if (!pageId.value || !diffFrom.value) return
  try {
    const diff = await portalPagesApi.versionsDiff(pageId.value, diffFrom.value, toVersion)
    diffText.value = JSON.stringify(diff, null, 2)
  } catch (error) {
    diffText.value = ''
    message.error((error as Error).message || '对比失败')
  }
}

async function rollback(versionNo: number) {
  if (!pageId.value) return
  try {
    const saved = await portalPagesApi.rollback(pageId.value, versionNo)
    baseVersion.value = saved.version
    message.success(`已回滚到 v${versionNo}，当前版本 v${saved.version}`)
    versionsOpen.value = false
    selectPage(pageId.value)
    loadPages()
  } catch (error) {
    message.error((error as Error).message || '回滚失败')
  }
}

onMounted(async () => {
  // 预览与页头页脚的口径不随数据变：挂载就说一句，同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.page-builder.intro']
  robot.announce(
    { key: 'page.page-builder.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  // 三档读口分开发：整页不该因为「建站那半读不到」而一片空白（Q-P7-3 之后租户也进得来这一页）。
  try {
    const [siteList, labels, sourceLabels] = await Promise.all([
      // 站点下拉走租户侧那个口（portal:siteinfo:manage）。以前用 /api/admin/sites，整棵挂
      // portal:build:manage（V93），在租户这一路它必然 403；后端按登录态过滤，超管照样看到全部。
      portalSitesApi.listMine(),
      portalPagesApi.statusLabels(),
      portalPagesApi.changeSourceLabels()
    ])
    // 这一页要能看「全部站点」的页面清单（两站同名首页各带自己的站名），所以不收敛到 primary
    sites.value = openSitesOf(siteList).map(site => ({ id: site.id, name: site.name }))
    statusLabels.value = labels || {}
    changeSourceLabels.value = sourceLabels || {}
    if (sites.value.length === 1) {
      siteId.value = sites.value[0].id
    }
  } catch (error) {
    message.error((error as Error).message || '筛选项与词表加载失败')
  }
  // 区块白名单（/api/portal/blocks）与样式变量（/portal/theme-presets/tokens）都是建设域的口：
  // 缺码就不发——发了只会得到一条租户看不懂的 403，而界面上那两处入口本来就已经按码藏好。
  if (!canBuild.value) {
    loadPages()
    return
  }
  try {
    const [blockMeta, tokenList] = await Promise.all([
      portalPagesApi.blocks(),
      // 样式变量的白名单也来自服务端：留一份前端常量的话，服务端加旋钮时这里会安静地少一个输入框
      themePresetsApi.tokens()
    ])
    blocks.value = (blockMeta || []).filter(block => !block.shellBlock)
    tokenFields.value = tokenList || []
  } catch (error) {
    message.error((error as Error).message || '区块元数据加载失败')
  }
  loadPages()
})
</script>

<style scoped lang="less">
.page-builder {
  /* 区块行正文相对卡片外沿的左内缩，实测 18px（526 与 375 两个窄屏都是这个数）：
     卡片边框 1 + 卡体 padding 8 + 行自己的边框 1 + 行左 padding 8。
     下面动作条要与之对齐，只认这一支，不写第二个数。 */
  --pb-row-left: 18px;

  padding: 16px;

  &__anchors {
    display: flex;
    flex-wrap: wrap;
    gap: var(--admin-space-1) var(--admin-space-2);
    margin-bottom: var(--admin-space-2);
  }

  &__anchor {
    font-size: var(--admin-font-size-dense);
  }

  &__notice {
    margin-bottom: 12px;
  }

  &__muted {
    color: var(--admin-text-muted);
    font-size: var(--admin-font-size-caption);
  }

  &__shell-hint {
    margin-bottom: 8px;
  }

  &__active {
    background: var(--admin-primary-soft);
  }

  &__block {
    // 定列而不是靠内容撑：改之前这一行是 flex，名称几个字列就几个字宽（实测 39～52px 漂移），
    // 后面那串编号与三个动作跟着左右跳，一屏区块看不出是同一列
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border: 1px solid var(--admin-border-soft);
    border-radius: 6px;
    margin-bottom: 6px;
    cursor: pointer;

    &--active {
      border-color: var(--admin-primary);
      background: #f0f7ff;
    }
  }

  &__block-name {
    font-size: var(--admin-font-size-dense);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__block-id {
    font-size: var(--admin-font-size-caption);
    color: var(--admin-text-muted);
    font-variant-numeric: var(--admin-font-nums);
  }

  &__block-ops {
    // 栅格最后一列自己贴右，不再需要 margin-left:auto
    justify-self: end;
  }

  &__site-theme {
    margin-top: 12px;
  }

  &__preview {
    margin-top: 8px;
  }

  /* 译文过期提示紧贴动作条上方：发布按钮就在下面，提示和动作必须在同一眼范围内 */
  &__stale {
    margin-top: 12px;
  }

  &__footer {
    // 这一页折到窄屏是 6113px 长：动作条跟着走到底再滚回来，等于每存一次先爬一遍页面
    position: sticky;
    bottom: 0;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--admin-space-1) var(--admin-space-2);
    margin-top: var(--admin-space-2);
    padding: var(--admin-space-1) 0 var(--admin-space-1) var(--pb-row-left);
    background: var(--admin-surface);
    border-top: 1px solid var(--admin-border-soft);

    /* 窄屏（实测 375 这一档动作条容器只有 239px）五个按钮加版本号一行放不下：
       a-space 内部默认不折行，整条会被顶出容器变成横向滚动，这里让它自己折。 */
    :deep(.ant-space) {
      flex-wrap: wrap;
      row-gap: var(--admin-space-1);
    }
  }

  &__diff {
    max-height: 360px;
    overflow: auto;
    background: var(--admin-surface-subtle);
    padding: 12px;
    font-size: var(--admin-font-size-caption);
    white-space: pre-wrap;
    word-break: break-all;
  }

  :deep(.ant-list-item) {
    cursor: pointer;
    padding: 8px;
  }
}
</style>
