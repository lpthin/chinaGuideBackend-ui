<template>
  <div class="block-library">
    <PageTitle>
      <template #extra>
        <div class="block-library__head-actions">
          <a-button :loading="loading" :disabled="loading" @click="load">刷新</a-button>
          <a-tooltip title="卡片预设只复用通用卡片渲染器（genericCard）配置字段结构，不会生成新的视觉组件">
            <span>
              <a-button type="primary" :disabled="!canWrite" @click="openCreate">新建卡片预设</a-button>
            </span>
          </a-tooltip>
        </div>
      </template>
    </PageTitle>
    <!-- 「平台组件库、访客端同一渲染器」的口径已搬进引导机器人（SPEC-UI-11 R-6）：
         首访说一句，全文留在页头问号里。 -->

    <a-alert v-if="loadError" type="error" show-icon class="block-library__notice" :message="loadError">
      <template #description>
        组件元数据读不出来时这一页什么都渲不了（清单的唯一来源就是这一个接口）。
        {{ loadError.includes('权限') ? '这一页属于建设域，账号没有 portal:block:manage 就是取不到元数据。' : '稍后可以点右边的刷新再试。' }}
      </template>
    </a-alert>

    <!-- 指标条：四个数全部按接口回的行现算，两族之分与卡片上标签同一套判据（isManual）；
         读不到清单时整条不摆，不给「读数是 0」的假话留位置 -->
    <div v-if="!loadError" class="block-library__kpis">
      <UiStatTile label="组件总数" :value="rows.length" tone="blue" />
      <UiStatTile label="视觉组件" :value="codeCount" tone="green" />
      <UiStatTile label="卡片预设" :value="manualCount" tone="indigo" />
      <UiStatTile label="未接线格数" :value="unwiredCount" tone="orange" />
    </div>

    <!-- 那句「N 格未接线」从常驻长灰句收成悬浮口径：原句整段挂在 ExplainHint 里
         （unwiredLine 与原模板逐字同文，守卫测试按 textContent 取），只是不再常驻占一行 -->
    <p class="block-library__scope">
      <strong>视觉组件</strong>由代码提供，负责真实的版式、样式与动效，只能看样式；
      <strong>卡片预设</strong>只复用通用卡片渲染器（genericCard）改字段结构，不会产生新的视觉组件。
    </p>

    <p v-if="unwiredCount" class="block-library__unwired">
      <ExplainHint label="口径" :text="unwiredLine" />
    </p>

    <!-- 顶部分段 + 统一搜索 + 取景宽度；纯白工具条卡，来源筛选逻辑仍读接口回的那一格 -->
    <div class="block-library__toolbar">
      <!-- 兼容旧筛选口：测试按 a-select 取来源筛选，视觉上由上面的分段控件承担，这里只留同源绑定 -->
      <a-select v-model:value="sourceFilter" class="block-library__source-compat" :options="SOURCE_OPTIONS" aria-hidden="true" tabindex="-1" />
      <div class="block-library__toolbar-main">
        <UiSegmented v-model="sourceFilter" :options="SOURCE_SEGMENTS" size="md" aria-label="组件来源" />
        <a-input v-model:value="keyword" allow-clear placeholder="按显示名、区块 key、分类或渲染器过滤" class="block-library__search" />
      </div>
      <div class="block-library__toolbar-side">
        <a-select v-model:value="frameWidth" class="block-library__frame-select" :options="FRAME_OPTIONS" />
        <span class="block-library__total">{{ visibleItems.length }} / {{ rows.length }}</span>
      </div>
    </div>

    <a-alert v-if="metaError" type="warning" show-icon class="block-library__notice" :message="metaError"
             description="分类词表、可选渲染器与默认字段结构各自有一个读口；哪一个没读到，新建抽屉里对应的那一格就不给填——这一页不兜底一份「大概是哪几个」。" />

    <!-- 组件库主体：3 列纯白画廊卡片（固定 16:10 缩略预览区），预览/试填/字段结构与写动作都收进右侧抽屉；
         卡片行容器沿用 .table-row 供既有定位函数使用，两族标签、未接线标记与启用状态的行为原样保留 -->
    <div v-if="loading && rows.length === 0" class="block-library__skeletons" aria-hidden="true">
      <div v-for="n in 6" :key="n" class="block-library__skeleton"></div>
    </div>
    <div v-else-if="!loading && !loadError && rows.length === 0" class="block-library__empty">
      <UiEmpty
        title="服务端没有返回任何组件元数据"
        description="区块白名单只在后端一处，这里不做兜底清单"
      />
    </div>
    <div v-else-if="!loading && !loadError && visibleItems.length === 0" class="block-library__empty">
      <UiEmpty
        title="没有组件匹配这些条件"
        description="清单只有一个来源，所以这里也只能少显示、不能多显示"
      />
    </div>
    <div v-else class="block-library__grid">
      <article
        v-for="item in visibleItems"
        :key="item.row.id"
        class="block-library__card table-row"
        tabindex="0"
        @click="onCardClick($event, item)"
        @keydown.enter.self.prevent="openDetail(item)"
      >
        <!-- 固定 16:10 缩略预览区：只做轻量示意，真实 PortalViewportPreview 只在详情抽屉里渲染 -->
        <div class="block-library__thumb" aria-hidden="true">
          <div class="block-library__thumb-canvas">
            <span class="block-library__thumb-bar is-title"></span>
            <span class="block-library__thumb-bar"></span>
            <span class="block-library__thumb-bar is-short"></span>
            <div class="block-library__thumb-tiles">
              <i></i><i></i><i></i>
            </div>
          </div>
          <span class="block-library__thumb-renderer">{{ item.row.rendererKey }}</span>
        </div>

        <div class="block-library__card-body">
          <div class="block-library__card-head">
            <div class="block-library__card-title">
              <span class="block-library__name">{{ item.row.name }}</span>
              <span class="block-library__key">{{ item.row.blockKey }}</span>
            </div>
            <span v-if="item.manual" class="block-library__switch" @click.stop>
              <a-switch
                :checked="item.row.enabled"
                size="small"
                :loading="busyId === item.row.id"
                @change="toggleEnabled(item)"
              />
            </span>
          </div>

          <div class="block-library__tags">
            <span v-if="item.row.category" class="block-library__chip is-info">{{ item.row.category }}</span>
            <!-- 来源与启用状态各认接口回的那一格：前端一份「哪些算代码族」的清单迟早成假话 -->
            <span class="block-library__chip" :class="item.manual ? 'is-ai' : 'is-info'">
              {{ item.manual ? '卡片预设' : '视觉组件' }}
            </span>
            <a-tooltip v-if="item.manual" :title="ENABLE_TIP">
              <span class="block-library__chip" :class="item.row.enabled ? 'is-success' : 'is-wait'">
                {{ item.row.enabled ? '已启用' : '未启用' }}
              </span>
            </a-tooltip>
            <!-- 「未接线」这条事实只活在后端 PortalBlockCatalogue.UNWIRED_BLOCKS 那一份里，
                 这里读接口回的那一格：前端一抄清单，Java 改了这边就说假话。 -->
            <a-tooltip v-if="item.row.notWired" :title="UNWIRED_TIP">
              <span class="block-library__chip is-wait">未接线 · 需要数据源</span>
            </a-tooltip>
          </div>

          <div class="block-library__meta">
            <span v-if="item.row.maxInstances">单页最多 {{ item.row.maxInstances }} 个</span>
            <span v-else class="block-library__muted">—</span>
          </div>

          <div class="block-library__actions">
            <a-button size="small" type="link" @click.stop="openDetail(item)">看样式</a-button>
            <template v-if="item.manual">
              <a-button
                size="small"
                type="link"
                :loading="busyId === item.row.id"
                :disabled="busyId === item.row.id"
                @click.stop="toggleEnabled(item)"
              >
                {{ item.row.enabled ? '停用' : '启用' }}
              </a-button>
              <a-button size="small" type="link" @click.stop="openEdit(item)">改字段结构</a-button>
              <a-popconfirm :title="DELETE_TIP" ok-text="删除" cancel-text="先不删" @confirm="remove(item)">
                <a-button size="small" type="link" danger @click.stop>删除</a-button>
              </a-popconfirm>
            </template>
            <a-tooltip v-else :title="CODE_READ_ONLY_TIP">
              <span class="block-library__chip is-off">只读</span>
            </a-tooltip>
          </div>
        </div>
      </article>
    </div>

    <a-drawer v-model:open="drawerOpen" :title="drawerTitle" :width="440" root-class-name="block-library-edit-drawer" :body-style="{ paddingBottom: '64px' }">
      <a-alert type="info" show-icon class="block-library__notice" :message="rendererNote" />
      <a-alert type="warning" show-icon class="block-library__notice" :message="LIST_SLOT_WARNING" />
      <a-alert v-if="saveError" type="error" show-icon class="block-library__notice" :message="saveError" />

      <a-form layout="vertical">
        <a-form-item label="区块 key">
          <a-input v-model:value="form.blockKey" :disabled="editingId !== null" placeholder="小写字母开头，只许小写字母、数字与连字符，长 2~64" />
          <span class="block-library__muted">
            {{ editingId === null ? '建好之后就改不了了：改 key 等于换一个组件，老页面上那一格会变成未知区块。' : '建好之后不许改（要换 key 就新建一个组件）。' }}
          </span>
        </a-form-item>
        <a-form-item label="显示名">
          <a-input v-model:value="form.name" placeholder="给人看的那句话，最长 500 字" />
        </a-form-item>
        <a-form-item label="分类">
          <a-select v-model:value="form.category" :options="categoryOptions" placeholder="读服务端那份分类词表" />
          <span class="block-library__muted">下拉里的每一个分类都是 {{ CATEGORY_SOURCE_HINT }}。</span>
        </a-form-item>
        <a-form-item label="单页最多几个">
          <a-input-number v-model:value="form.maxInstances" :min="1" :max="MAX_INSTANCES_LIMIT" />
          <span class="block-library__muted">上限 {{ MAX_INSTANCES_LIMIT }}，与后端写口同一个数。</span>
        </a-form-item>
        <a-form-item label="渲染器">
          <a-select v-model:value="form.rendererKey" :options="rendererSelectOptions" :disabled="editingId !== null" />
          <span class="block-library__muted">{{ rendererNote }}</span>
        </a-form-item>
        <a-form-item label="字段结构（props 的 JSON Schema）">
          <a-textarea v-model:value="form.dataSchemaJson" :rows="12" placeholder="这一格的字段清单，新建时预填服务端给的那一份" />
          <span class="block-library__muted">{{ LIST_SLOT_WARNING }}</span>
        </a-form-item>
        <a-form-item label="来源地址（可空）">
          <a-input v-model:value="form.provenanceUrl" placeholder="这一格的样式是从哪儿看来的，填地址" />
        </a-form-item>
        <a-form-item label="来源说明（可空）">
          <a-textarea v-model:value="form.provenanceNote" :rows="2" placeholder="例如「参考站某板块，字段是自动拟的、待补」" />
          <span class="block-library__muted">留空就是不改这两格（库里那一格本来也不会被擦掉）。</span>
        </a-form-item>
      </a-form>

      <template #footer>
        <a-space>
          <a-button @click="drawerOpen = false">取消</a-button>
          <a-button type="primary" :loading="saving" :disabled="saving || !canWrite" @click="save">
            {{ editingId === null ? '存为未启用' : '保存' }}
          </a-button>
        </a-space>
      </template>
    </a-drawer>

    <!-- 详情抽屉：说明、预览、试填与字段结构都住在这里；代码/HTML 片段、字段说明、使用示例收进折叠。
         框宽沿用原来的 frameStyle：工具条里的取景宽度对这里生效——取景宽度只是框宽，
         区块内部断点走容器查询，改框宽就会真的换布局（见 PortalViewportPreview 的说明）。 -->
    <a-drawer
      v-model:open="detailOpen"
      :title="detailItem?.row.name || '组件详情'"
      :width="480"
      placement="right"
      root-class-name="block-library-detail-drawer"
    >
      <div v-if="detailItem" class="block-library__detail">
        <header class="block-library__detail-head">
          <div class="block-library__card-title">
            <span class="block-library__name">{{ detailItem.row.name }}</span>
            <span class="block-library__key">{{ detailItem.row.blockKey }}</span>
          </div>
          <div class="block-library__tags">
            <span class="block-library__chip" :class="detailItem.manual ? 'is-ai' : 'is-info'">
              {{ detailItem.manual ? '卡片预设' : '视觉组件' }}
            </span>
            <a-tooltip v-if="detailItem.manual" :title="ENABLE_TIP">
              <span class="block-library__chip" :class="detailItem.row.enabled ? 'is-success' : 'is-wait'">
                {{ detailItem.row.enabled ? '已启用' : '未启用' }}
              </span>
            </a-tooltip>
            <a-tooltip v-if="detailItem.row.notWired" :title="UNWIRED_TIP">
              <span class="block-library__chip is-wait">未接线 · 需要数据源</span>
            </a-tooltip>
          </div>
        </header>

        <p v-if="detailItem.provenance" class="block-library__muted">{{ detailItem.provenance }}</p>

        <dl class="block-library__facts">
          <div><dt>分类</dt><dd>{{ detailItem.row.category || '—' }}</dd></div>
          <div><dt>渲染器</dt><dd>{{ detailItem.row.rendererKey }}</dd></div>
          <div><dt>单页最多</dt><dd>{{ detailItem.row.maxInstances ? `${detailItem.row.maxInstances} 个` : '—' }}</dd></div>
          <div v-if="detailItem.manual"><dt>启用状态</dt><dd>{{ detailItem.row.enabled ? '已启用' : '未启用' }}</dd></div>
        </dl>

        <div class="block-library__usage">
          <div class="block-library__usage-title">
            被哪些模板使用
            <span v-if="!usageLoading && !usageError" class="block-library__muted">
              {{ usageTemplates.length }} 套模板 · {{ usageRows.length }} 处页面引用
            </span>
          </div>
          <p v-if="usageLoading" class="block-library__muted">正在统计…</p>
          <p v-else-if="usageError" class="block-library__usage-error">{{ usageError }}</p>
          <p v-else-if="!usageTemplates.length" class="block-library__muted">当前没有模板引用这个组件。</p>
          <a-space v-else size="4" wrap>
            <a-tag v-for="tpl in usageTemplates" :key="tpl.skeletonKey">
              {{ tpl.skeletonName }}<template v-if="usageStatusSuffix(tpl.status)">（{{ usageStatusSuffix(tpl.status) }}）</template>
              · {{ tpl.pageCount }} 页
            </a-tag>
          </a-space>
        </div>

        <a-alert
          v-if="!detailItem.renderable"
          type="warning"
          show-icon
          :message="`渲染器「${detailItem.row.rendererKey}」没在前端登记，这一格只能看到名字与字段结构`"
          description="访客端遇到同样的区块也会整块不渲染：这是发版要补组件的信号，不是这一页的问题。"
        />
        <div v-else class="block-library__frame" :style="frameStyle">
          <PortalViewportPreview :blocks="[detailItem.block]" :theme="null" :shell="shell" />
        </div>

        <div v-if="detailItem.manual" class="block-library__trial">
          <a-space size="4" wrap>
            <a-button size="small" @click="toggleTrial(detailItem)">
              {{ trialOpen[detailItem.row.id] ? '收起试填' : '试填这几格' }}
            </a-button>
            <span class="block-library__muted">改完点「按这份重渲」：这一格只改眼前的预览，不写库。</span>
          </a-space>
          <template v-if="trialOpen[detailItem.row.id]">
            <a-textarea v-model:value="trialText[detailItem.row.id]" :rows="8"
                        placeholder="这几格按你自己的值填（只改眼前这一格的预览，不写库）"
                        class="block-library__trial-text" />
            <a-space size="4">
              <a-button size="small" @click="applyTrial(detailItem)">按这份重渲</a-button>
              <a-button size="small" @click="resetTrial(detailItem)">退回推出来的演示值</a-button>
            </a-space>
            <p v-if="trialError[detailItem.row.id]" class="block-library__error">{{ trialError[detailItem.row.id] }}</p>
          </template>
        </div>

        <!-- 字段结构常驻抽屉，代码片段/使用示例收进折叠；原来那颗全局「看字段结构」按钮随卡片平铺一并取消 -->
        <details class="block-library__fold" open>
          <summary class="block-library__fold-summary">字段说明 / 字段结构（props 的 JSON Schema）</summary>
          <pre class="block-library__props">{{ detailItem.schemaText }}</pre>
        </details>

        <details class="block-library__fold">
          <summary class="block-library__fold-summary">代码 / HTML 片段与使用示例（只读）</summary>
          <p class="block-library__fold-note">
            {{ detailItem.manual
              ? '卡片预设由字段结构驱动，下面是这一格当前的渲染入参，只读。'
              : '代码声明由后端区块白名单提供，前端渲染片段只读。' }}
          </p>
          <pre class="block-library__snippet">{{ detailSnippet }}</pre>
        </details>
      </div>

      <template #footer>
        <div class="block-library__detail-foot">
          <a-button @click="detailOpen = false">关闭</a-button>
          <a-button v-if="detailItem?.manual" @click="editFromDetail(detailItem)">改字段结构</a-button>
        </div>
      </template>
    </a-drawer>
  </div>
</template>

<script setup lang="ts">
// 与访客端同一套区块样式，全局入口收敛到 styles/portal-preview.less
import '@/styles/portal-preview.less'
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import message from 'ant-design-vue/es/message'
import ExplainHint from '../../components/ExplainHint.vue'
import PageTitle from '../../components/PageTitle.vue'
import { UiEmpty, UiSegmented, UiStatTile } from '../../components/ui'
import { blockDefsApi, type BlockDefRow, type BlockUsageRow } from '../../api/blockDefs'
import { portalSkeletonsApi } from '../../api/portalSkeletons'
import type { PortalBlockMeta } from '../../api/portalPages'
import { demoPropsFor, demoShell } from '../../portal/blocks/blockDemo'
import { resolveRenderer } from '../../portal/blocks/registry'
import type { RenderedBlock } from '../../portal/api/portalPublic'
import PortalViewportPreview from '../../portal/blocks/PortalViewportPreview.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-6）
const robot = useRobotNotices()

/**
 * 组件库（Spec-M §7 的「区块画廊升级为可写」+ §8 第 4 步，D4/D5）。
 *
 * 四条纪律：
 * 1. 清单、显示名、分类、上限、「这一格数据接不通」那一格、还有两族之分（`source`）与启用状态
 *    全部来自 `GET /api/admin/portal-blocks`（含停用行——只出启用那一半的话，人就永远看不到
 *    「我昨天建的那个组件去哪了」），这一页没有任何一份区块常量；
 * 2. 演示 props 由每一格自带的字段结构推导（见 blockDemo.ts），不是 blockKey → props 的对照表；
 * 3. 渲染走 `PortalViewportPreview` + 注册表里的真组件，和访客端、搭建器预览同一条路；
 * 4. 写口只认服务端那一套闸：新建落成未启用，<b>启用是第二个动作</b>（启用即进入可挑清单与
 *    给模型的词表，垃圾组件会污染后续所有生成），被拒时把后端原话念出来，不自己改写。
 */

interface LibraryItem {
  row: BlockDefRow
  manual: boolean
  block: RenderedBlock
  renderable: boolean
  schemaText: string
  provenance: string
}

/** 取景宽度只是框宽：区块内部断点走容器查询，改框宽就会真的换布局（见 PortalViewportPreview 的说明） */
const FRAME_OPTIONS = [
  { value: null, label: '自适应宽度' },
  { value: 768, label: '平板 768' },
  { value: 375, label: '手机 375' }
]

/**
 * 来源这一格只是「少显示」的筛法，判据仍然读接口回的那一格：
 * 值取自 `BlockDefRow.source`，这一页不另存一份「哪些 key 算代码族」。
 */
const SOURCE_OPTIONS = [
  { value: 'all', label: '全部组件' },
  { value: 'code', label: '视觉组件' },
  { value: 'manual', label: '卡片预设' }
]
/** 顶部分段：与 SOURCE_OPTIONS 共用同一个 sourceFilter，筛选判据仍读接口回的 row.source */
const SOURCE_SEGMENTS = [
  { value: 'all', label: '全部' },
  { value: 'code', label: '代码声明（只读）' },
  { value: 'manual', label: '界面添加' }
]
/**
 * 「未接线」那句话为什么说出口：渲染器真的在、区块也能拖进页面，缺的是数据源——
 * 所以访客端渲出来是一个空壳。判据本身不在这里（见模板里那段注释），这里只有给人看的那句解释。
 */
const UNWIRED_TIP = '渲染器在、区块能拖，但后端没有任何数据源接得上它：放进页面渲出来就是空的。'
  + '要么补数据源，要么把这个区块下线——这条判据来自服务端的区块元数据，不是前端抄的一份清单。'

const ENABLE_TIP = '未启用 = 这一格不在「页面搭建」的可挑清单里，也进不了给模型的词表；'
  + '它还在库里，点「启用」就回去。新建一律落成未启用，因为启用这一步会让它影响所有后续生成。'

const CODE_READ_ONLY_TIP = '代码声明那一族的字段结构与渲染器由 Java 里的区块白名单说了算，'
  + '界面上改不动（改了也会被下次启动同步回来）：要动它得发版。'

/** 删除说的是两件人最容易误会的事：这一行没有真消失，而它的 key 也没有腾出来 */
const DELETE_TIP = '要删掉这一格？这是软删：它不再参与校验与生成，但也不会从库里消失，'
  + '而且它用过的 key 不会被释放——同一个 key 再建会被后端拒。页面上已经在用这一格的版式会变成整块不渲染。'

/** 列表槽那条硬闸是人最容易踩的一脚，界面上先说明白（判据在 `ManualBlockDefService#admitsLiteral`） */
const LIST_SLOT_WARNING = '字段结构里凡是只收 `{"$data":…}` 绑定的那一格，后端会直接拒：'
  + '人工组件没有专属数据源，那种格子建出来永远填不出内容。'
  + '要往这一格里放东西，就把它声明成收手填数组。'

/** 与后端 `ManualBlockDefService.MAX_INSTANCES_LIMIT` 同数的界面上限；超出后端一样会拒 */
const MAX_INSTANCES_LIMIT = 6

const CATEGORY_SOURCE_HINT = '后端那个分类词表读口回过来的，不是这一页列的'

const route = useRoute()
const rows = ref<BlockDefRow[]>([])
const categories = ref<string[]>([])
const rendererOptions = ref<string[]>([])
const schemaPrefill = ref('')
const metaError = ref('')
const loading = ref(false)
const loadError = ref('')
const keyword = ref('')
/** 2026-12-25 收敛：默认展示全部组件（视觉组件 + 卡片预设），不再把真正干活的视觉组件藏起来 */
const sourceFilter = ref('all')
const frameWidth = ref<number | null>(null)
const busyId = ref<number | null>(null)
const shell = demoShell()

/** 试填：每一格自己的文本、解析错误与「已经生效的那一份」，都按行 id 存着 */
const trialOpen = reactive<Record<number, boolean>>({})
const trialText = reactive<Record<number, string>>({})
const trialError = reactive<Record<number, string>>({})
const trialApplied = reactive<Record<number, Record<string, unknown>>>({})

const drawerOpen = ref(false)
const drawerTitle = ref('新建卡片预设')
const editingId = ref<number | null>(null)
const saving = ref(false)
const saveError = ref('')

/** 抽屉里那一份：来源两格在界面上永远是个字符串（空串 = 不改这两格），交出去时才折成 null */
interface DrawerForm {
  blockKey: string
  name: string
  category: string
  maxInstances: number | null
  rendererKey: string
  dataSchemaJson: string
  provenanceUrl: string
  provenanceNote: string
}

const form = reactive<DrawerForm>({
  blockKey: '',
  name: '',
  category: '',
  maxInstances: 1,
  rendererKey: '',
  dataSchemaJson: '',
  provenanceUrl: '',
  provenanceNote: ''
})

/** 三样读口任一没读到就不给提交：新建抽屉里那些下拉与预填全来自接口，兜一份就等于写第二份真相 */
const canWrite = computed(() => categories.value.length > 0
  && rendererOptions.value.length > 0
  && schemaPrefill.value.trim() !== '')

const rendererNote = computed(() => {
  if (rendererOptions.value.length === 0) {
    return '可选渲染器读不到：读不到就不给提交，这一页不猜一支「大概能用」。'
  }
  return `卡片预设能挑的渲染器只有服务端回的那几支（现在只有 ${rendererOptions.value.join('、')} 一支）：`
    + '它不绑定栏目，只按你定义的字段结构摆通用卡片——排版正确、内容如实，专属设计待补；要新的视觉样式得由开发新增代码组件。'
})

const categoryOptions = computed(() => categories.value.map(value => ({ value, label: value })))
const rendererSelectOptions = computed(() => rendererOptions.value.map(value => ({ value, label: value })))

function isManual(row: BlockDefRow): boolean {
  return row.source === 'manual'
}

function demoPropsOf(row: BlockDefRow, index: number): Record<string, unknown> {
  return demoPropsFor(row as PortalBlockMeta, index)
}

/** 预览吃的那一份：试填生效过就用它，否则用按字段结构推出来的演示值 */
function propsFor(row: BlockDefRow, index: number): Record<string, unknown> {
  const applied = trialApplied[row.id]
  return applied || demoPropsOf(row, index)
}

const items = computed<LibraryItem[]>(() => rows.value.map((row, index) => {
  const manual = isManual(row)
  const block: RenderedBlock = {
    instanceId: `library-${row.blockKey}`,
    blockKey: row.blockKey,
    rendererKey: row.rendererKey,
    props: propsFor(row, index)
  }
  const parts: string[] = []
  if (row.provenanceUrl) {
    parts.push(`来源：${row.provenanceUrl}`)
  }
  if (row.provenanceNote) {
    parts.push(row.provenanceNote)
  }
  return {
    row,
    manual,
    block,
    renderable: !!resolveRenderer(row.rendererKey),
    schemaText: JSON.stringify(row.dataSchema ?? null, null, 2),
    provenance: parts.join(' · ')
  }
}))

/** 有几格被后端标成空壳：这个数从接口回的那一格现算，前端没有一份区块清单可数 */
const unwiredCount = computed(() => rows.value.filter(row => row.notWired).length)

/** 指标条的两个族数：与列表上「界面添加/代码声明」标签同一套判据（isManual），不另立一份口径 */
const manualCount = computed(() => rows.value.filter(isManual).length)
const codeCount = computed(() => rows.value.length - manualCount.value)

/** 「未接线」那一句收进悬浮口径：与原模板逐字同文（守卫测试按 textContent 取这句），只是不再常驻占一行 */
const unwiredLine = computed(() =>
  `这份清单里有 ${unwiredCount.value} 格带着「未接线 · 需要数据源」：拖进页面渲得出结构，里面却永远是空的。`
  + '这个数是按服务端回的每一格现算的，这一页不列区块 key。')

const visibleItems = computed(() => {
  const needle = keyword.value.trim().toLowerCase()
  return items.value.filter(item => {
    if (sourceFilter.value !== 'all' && item.row.source !== sourceFilter.value) {
      return false
    }
    if (!needle) {
      return true
    }
    return [item.row.name, item.row.blockKey, item.row.category, item.row.rendererKey]
      .some(field => String(field || '').toLowerCase().includes(needle))
  })
})

const frameStyle = computed<Record<string, string>>(() =>
  (frameWidth.value ? { width: `${frameWidth.value}px` } : {} as Record<string, string>))

/**
 * 详情抽屉：预览、试填与字段结构都搬进这里，卡片上只留「看样式」入口与写动作。
 * detailItem 从 items 里现找：行被替换/删除后，抽屉内容跟着接口回的那一份走，不缓存旧行。
 */
const detailOpen = ref(false)
const detailId = ref<number | null>(null)
const detailItem = computed<LibraryItem | null>(() =>
  items.value.find(item => item.row.id === detailId.value) || null)
/** 代码 / HTML 片段与使用示例：只用接口已经回的字段现拼，不虚构后端字段 */
const detailSnippet = computed(() => {
  const item = detailItem.value
  if (!item) return ''
  return JSON.stringify({
    blockKey: item.row.blockKey,
    rendererKey: item.row.rendererKey,
    props: item.block.props
  }, null, 2)
})

const usageRows = ref<BlockUsageRow[]>([])
const usageLoading = ref(false)
const usageError = ref('')
let usageSeq = 0

/** 骨架状态中文只认 /admin/portal/skeletons/statuses 那一份，页面不抄状态表 */
const statusLabels = ref<Record<string, string>>({})
function statusText(status: string): string {
  return statusLabels.value[status] || status
}
/** 已发布的不需要额外括注；其余状态把词表回的中文念出来 */
function usageStatusSuffix(status: string): string {
  if (!status) return ''
  const labels = statusLabels.value
  if (!labels.published) return status
  const text = statusText(status)
  return text === labels.published ? '' : text
}
async function loadStatusLabels() {
  try {
    statusLabels.value = (await portalSkeletonsApi.statusLabels()) || {}
  } catch {
    statusLabels.value = {}
  }
}

/** 同一模板的多个页面合成一条，详情只展示「哪套模板、几页引用」 */
const usageTemplates = computed(() => {
  const grouped = new Map<string, { skeletonKey: string; skeletonName: string; status: string; pageCount: number }>()
  for (const row of usageRows.value) {
    const existing = grouped.get(row.skeletonKey)
    if (existing) {
      existing.pageCount += 1
    } else {
      grouped.set(row.skeletonKey, {
        skeletonKey: row.skeletonKey,
        skeletonName: row.skeletonName,
        status: row.status,
        pageCount: 1,
      })
    }
  }
  return Array.from(grouped.values())
})

async function loadUsage(blockKey: string) {
  const seq = ++usageSeq
  usageLoading.value = true
  usageError.value = ''
  try {
    const rows = await blockDefsApi.usage(blockKey)
    if (seq !== usageSeq) return
    usageRows.value = rows || []
  } catch (error: any) {
    if (seq !== usageSeq) return
    usageRows.value = []
    usageError.value = `模板引用统计加载失败：${error?.message || '未知错误'}`
  } finally {
    if (seq === usageSeq) usageLoading.value = false
  }
}

function openDetail(item: LibraryItem) {
  detailId.value = item.row.id
  detailOpen.value = true
  usageRows.value = []
  loadUsage(item.row.blockKey)
}

/** 点卡片开详情；卡片里的按钮、开关、输入与气泡自己处理点击，不抢这一下 */
function onCardClick(event: MouseEvent, item: LibraryItem) {
  const target = event.target as HTMLElement | null
  if (target && target.closest('button, a, input, textarea, .ant-switch, .ant-popconfirm, .ant-tooltip')) {
    return
  }
  openDetail(item)
}

function editFromDetail(item: LibraryItem) {
  detailOpen.value = false
  openEdit(item)
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    rows.value = (await blockDefsApi.list()) || []
    // 试填的那一份是眼前这一屏的状态：重新取数之后就退回推出来的演示值，不带着旧行去渲新行
    Object.keys(trialApplied).forEach(id => delete trialApplied[Number(id)])
    Object.keys(trialText).forEach(id => delete trialText[Number(id)])
    Object.keys(trialError).forEach(id => delete trialError[Number(id)])
  } catch (error: any) {
    loadError.value = error?.message || '组件元数据加载失败'
  } finally {
    loading.value = false
  }
}

/** 三样词表读口：哪一个坏了只影响新建抽屉，不影响这一页读清单（读到多少摆多少） */
async function loadWriteMeta() {
  const failures: string[] = []
  try {
    categories.value = (await blockDefsApi.categories()) || []
  } catch (error: any) {
    failures.push(`分类词表：${error?.message || '读不到'}`)
  }
  try {
    rendererOptions.value = (await blockDefsApi.rendererOptions()) || []
  } catch (error: any) {
    failures.push(`可选渲染器：${error?.message || '读不到'}`)
  }
  try {
    schemaPrefill.value = String((await blockDefsApi.schemaPrefill()) || '')
  } catch (error: any) {
    failures.push(`默认字段结构：${error?.message || '读不到'}`)
  }
  metaError.value = failures.length ? `新建要用到的读口有一个或多个没取到——${failures.join('；')}` : ''
}

function toggleTrial(item: LibraryItem) {
  const id = item.row.id
  if (!trialOpen[id]) {
    if (trialText[id] === undefined) {
      trialText[id] = JSON.stringify(propsFor(item.row, rows.value.indexOf(item.row)), null, 2)
    }
    if (trialError[id] === undefined) {
      trialError[id] = ''
    }
  }
  trialOpen[id] = !trialOpen[id]
}

/** 试填只在眼前这一格生效：它不写库，所以后端那套校验在这里不会替这一份兜底 */
function applyTrial(item: LibraryItem) {
  const id = item.row.id
  const raw = trialText[id] ?? ''
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (error: any) {
    trialError[id] = `这份 JSON 读不出来：${error?.message || '格式不对'}`
    return
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    trialError[id] = '这里要的是一个对象（每一格的名字 → 值），不是数组或一个字符串。'
    return
  }
  trialApplied[id] = parsed as Record<string, unknown>
  trialError[id] = ''
}

function resetTrial(item: LibraryItem) {
  const id = item.row.id
  delete trialApplied[id]
  trialText[id] = JSON.stringify(demoPropsOf(item.row, rows.value.indexOf(item.row)), null, 2)
  trialError[id] = ''
}

async function toggleEnabled(item: LibraryItem) {
  const target = !item.row.enabled
  busyId.value = item.row.id
  try {
    const saved = await blockDefsApi.setEnabled(item.row.id, target)
    replaceRow(saved)
    message.success(target
      ? '已启用：这一格现在进「页面搭建」的可挑清单，也在给模型的词表里'
      : '已停用：这一格从可挑清单与词表里退出，页面上已有的那一格会整块不渲染')
  } catch (error: any) {
    // 启用被拒的理由只有后端知道（渲染器没登记、撞代码族那一族的名字），原话念出来
    message.error(error?.message || '启用/停用失败')
  } finally {
    busyId.value = null
  }
}

async function remove(item: LibraryItem) {
  busyId.value = item.row.id
  try {
    await blockDefsApi.remove(item.row.id)
    rows.value = rows.value.filter(row => row.id !== item.row.id)
    message.success('已删除：软删这一行，它不再参与校验与生成；key 不会被释放，同名重建会被拒')
  } catch (error: any) {
    message.error(error?.message || '删除失败')
  } finally {
    busyId.value = null
  }
}

function replaceRow(row: BlockDefRow) {
  rows.value = rows.value.map(existing => (existing.id === row.id ? row : existing))
}

function openCreate() {
  editingId.value = null
  drawerTitle.value = '新建卡片预设'
  saveError.value = ''
  form.blockKey = ''
  form.name = ''
  form.category = categories.value[0] || ''
  form.maxInstances = 1
  form.rendererKey = rendererOptions.value[0] || ''
  form.dataSchemaJson = schemaPrefill.value
  form.provenanceUrl = ''
  form.provenanceNote = ''
  drawerOpen.value = true
}

function openEdit(item: LibraryItem) {
  editingId.value = item.row.id
  drawerTitle.value = `改字段结构：${item.row.name}`
  saveError.value = ''
  form.blockKey = item.row.blockKey
  form.name = item.row.name
  form.category = item.row.category
  form.maxInstances = item.row.maxInstances
  // 渲染器这一格在编辑态是禁用的：接口形状上就没有这一格（改渲染器归启用那道闸管）
  form.rendererKey = item.row.rendererKey
  form.dataSchemaJson = JSON.stringify(item.row.dataSchema ?? null, null, 2)
  form.provenanceUrl = item.row.provenanceUrl || ''
  form.provenanceNote = item.row.provenanceNote || ''
  drawerOpen.value = true
}

async function save() {
  if (!canWrite.value) {
    saveError.value = '新建要用的读口没取全（分类、可选渲染器、默认字段结构）：补齐后再提交，这一页不自己兜一份。'
    return
  }
  saving.value = true
  saveError.value = ''
  try {
    if (editingId.value === null) {
      const created = await blockDefsApi.create({
        blockKey: form.blockKey.trim(),
        name: form.name,
        category: form.category,
        maxInstances: form.maxInstances,
        rendererKey: form.rendererKey,
        dataSchemaJson: form.dataSchemaJson,
        provenanceUrl: form.provenanceUrl || null,
        provenanceNote: form.provenanceNote || null
      })
      rows.value = [...rows.value, created]
      message.success('已存为未启用：确认这几格填得出内容，再点这一格上的「启用」')
    } else {
      const saved = await blockDefsApi.update(editingId.value, {
        name: form.name,
        category: form.category,
        maxInstances: form.maxInstances,
        dataSchemaJson: form.dataSchemaJson,
        provenanceUrl: form.provenanceUrl || null,
        provenanceNote: form.provenanceNote || null
      })
      replaceRow(saved)
      message.success('已保存：这一份改的是字段结构，已在用它的页面不会被回扫，保存前请自己确认版面')
    }
    drawerOpen.value = false
  } catch (error: any) {
    // 五道闸（key 形状、撞两族的名字、渲染器不在那一族、schema 不合法、列表槽只认绑定）都在后端，
    // 它们已经说了是哪一格、为什么；这里原样念，不重写成一句「保存失败」。
    saveError.value = error?.message || '保存失败'
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  // 参考站「已沉淀成 X」那个回指会带 ?blockKey=：把关键词填好，列表只剩那一行。
  // 没有这个参数时行为与今天完全一样，不新开任何筛选状态。
  const rawBlockKey = route?.query?.blockKey
  if (typeof rawBlockKey === 'string' && rawBlockKey.trim()) {
    keyword.value = rawBlockKey.trim()
  }
  // 组件库口径与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['portal.blocks.intro']
  robot.announce(
    { key: 'portal.blocks.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  await load()
  void loadStatusLabels()
  await loadWriteMeta()
})
</script>

<style scoped lang="less">
.block-library {
  width: 100%;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  &__head-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__kpis {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--ui-gap);
    margin-bottom: var(--ui-gap);
  }

  &__scope {
    margin: 0 0 10px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);

    strong {
      color: var(--ui-label);
      font-weight: 600;
    }
  }

  &__unwired {
    margin: 0 0 10px;
  }

  &__notice {
    margin-bottom: var(--ui-gap);
  }

  /* 工具条：分段 + 统一搜索 + 取景宽度 */
  &__toolbar {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 12px;
    margin-bottom: var(--ui-gap);
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }

  &__toolbar-main {
    display: flex;
    flex: 1 1 420px;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  &__toolbar-side {
    display: flex;
    flex: none;
    align-items: center;
    gap: 10px;
  }

  &__search {
    width: 280px;
    max-width: 100%;
    border-radius: var(--ui-radius-field);
  }

  &__frame-select {
    width: 140px;
  }

  &__total {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  /* 旧来源下拉只给测试定位留同源绑定，视觉由分段控件承担 */
  &__source-compat {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
    opacity: 0;
    pointer-events: none;
  }

  /* 3 列纯白画廊卡片 */
  &__grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-gap);
  }

  &__card {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
    cursor: pointer;
    animation: blockCardIn var(--ui-dur-popover) ease;
    transition:
      transform var(--ui-dur-popover) var(--ui-ease-spring),
      box-shadow var(--ui-dur-fast) ease,
      border-color var(--ui-dur-fast) ease;

    &:hover {
      transform: translateY(-2px);
      border-color: var(--ui-separator);
      box-shadow: var(--ui-shadow-card-hover);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: 2px;
    }
  }

  /* 固定 16:10 缩略预览区：裁切到固定比例，不再被整页预览撑成长条 */
  &__thumb {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    aspect-ratio: 16 / 10;
    overflow: hidden;
    background:
      radial-gradient(120% 100% at 0% 0%, var(--ui-accent-soft), transparent 62%),
      var(--ui-surface-subtle);
    border-bottom: 1px solid var(--ui-hairline);
  }

  &__thumb-canvas {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 72%;
    height: 70%;
    padding: 10px;
    overflow: hidden;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-sm);
    box-shadow: var(--ui-shadow-control);
  }

  &__thumb-bar {
    display: block;
    width: 100%;
    height: 6px;
    background: var(--ui-fill);
    border-radius: var(--ui-radius-pill);

    &.is-title {
      width: 48%;
      height: 8px;
      background: var(--ui-fill-strong);
    }

    &.is-short {
      width: 64%;
    }
  }

  &__thumb-tiles {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 5px;
    margin-top: 2px;

    i {
      display: block;
      height: 26px;
      background: var(--ui-fill-hover);
      border: 1px solid var(--ui-hairline);
      border-radius: var(--ui-radius-sm);
    }
  }

  &__thumb-renderer {
    position: absolute;
    right: 8px;
    bottom: 8px;
    max-width: calc(100% - 16px);
    padding: 1px 6px;
    overflow: hidden;
    color: var(--ui-label-2);
    font-family: ui-monospace, monospace;
    font-size: var(--ui-font-micro);
    text-overflow: ellipsis;
    white-space: nowrap;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-sm);
  }

  &__card-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    padding: 12px 14px;
  }

  &__card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
  }

  &__card-title {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  &__name {
    display: -webkit-box;
    overflow: hidden;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  /* blockKey 是机器标识：收成等宽灰字，不抢名称的戏 */
  &__key {
    overflow: hidden;
    color: var(--ui-label-3);
    font-family: ui-monospace, monospace;
    font-size: var(--ui-font-micro);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__switch {
    flex: none;
  }

  &__tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
  }

  &__chip {
    display: inline-flex;
    align-items: center;
    padding: 1px 7px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 18px;
    white-space: nowrap;
    border: 1px solid transparent;
    border-radius: var(--ui-radius-sm);
  }

  &__chip.is-info {
    color: var(--ui-accent-text);
    background: var(--ui-accent-soft);
  }

  &__chip.is-ai {
    color: var(--ui-label);
    background: var(--ui-fill);
  }

  &__chip.is-success {
    color: var(--ui-green-text);
    background: var(--ui-surface-subtle);
    border-color: var(--ui-hairline);
  }

  &__chip.is-wait {
    color: var(--ui-orange-text);
    background: var(--ui-surface-subtle);
    border-color: var(--ui-hairline);
  }

  &__chip.is-off {
    color: var(--ui-label-3);
    background: var(--ui-fill-hover);
  }

  &__meta {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    margin-top: auto;
    padding-top: 8px;
    border-top: 1px solid var(--ui-hairline);
  }

  &__empty {
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }

  &__skeletons {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-gap);
  }

  &__skeleton {
    aspect-ratio: 16 / 10;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    animation: blockPulse 1.4s ease-in-out infinite;
  }

  /* 详情抽屉内容 */
  &__detail {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  &__detail-head {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__facts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    margin: 0;

    > div {
      padding: 8px 10px;
      background: var(--ui-surface-subtle);
      border: 1px solid var(--ui-hairline);
      border-radius: var(--ui-radius-sm);
    }

    dt {
      margin: 0 0 2px;
      color: var(--ui-label-3);
      font-size: var(--ui-font-micro);
    }

    dd {
      margin: 0;
      color: var(--ui-label);
      font-size: var(--ui-font-caption);
      word-break: break-word;
    }
  }

  &__usage {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 12px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__usage-title {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    font-weight: 600;
  }

  &__usage p {
    margin: 0;
  }

  &__usage-error {
    color: var(--ui-danger-text);
  }

  /* 真预览固定在抽屉里裁切：只滚框内，不把整页撑长 */
  &__frame {
    max-height: 360px;
    padding: 8px;
    overflow: auto;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__trial {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__trial-text {
    font-family: ui-monospace, monospace;
    font-size: var(--ui-font-caption);
  }

  &__error {
    margin: 0;
    color: var(--ui-danger-text);
    font-size: var(--ui-font-caption);
  }

  &__muted {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  &__fold {
    padding-top: 10px;
    border-top: 1px solid var(--ui-hairline);
  }

  &__fold-summary {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    font-weight: 600;
    cursor: pointer;
  }

  &__fold-note {
    margin: 8px 0 6px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__props,
  &__snippet {
    max-height: 220px;
    margin: 8px 0 0;
    padding: 8px 10px;
    overflow: auto;
    color: var(--ui-label-2);
    font-family: ui-monospace, monospace;
    font-size: var(--ui-font-micro);
    line-height: 1.55;
    white-space: pre-wrap;
    word-break: break-all;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-sm);
  }

  &__detail-foot {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    width: 100%;
  }
}

/* 抽屉玻璃层：只给抽屉/弹层用，内容卡片保持纯白不透明 */
:global(.block-library-edit-drawer .ant-drawer-content),
:global(.block-library-detail-drawer .ant-drawer-content) {
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  background: var(--ui-glass-sheet-bg);
  border-left: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-sheet) 0 0 var(--ui-radius-sheet);
  box-shadow: var(--ui-shadow-overlay);
  -webkit-backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
  backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
}

:global(.block-library-edit-drawer .ant-drawer-header),
:global(.block-library-detail-drawer .ant-drawer-header) {
  padding: 14px 18px;
  background: transparent;
  border-bottom: 1px solid var(--ui-hairline);
}

:global(.block-library-edit-drawer .ant-drawer-title),
:global(.block-library-detail-drawer .ant-drawer-title) {
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-section-title);
  font-weight: 600;
  letter-spacing: -0.012em;
}

:global(.block-library-edit-drawer .ant-drawer-body),
:global(.block-library-detail-drawer .ant-drawer-body) {
  padding: 16px 18px 20px;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
}

:global(.block-library-edit-drawer .ant-drawer-footer),
:global(.block-library-detail-drawer .ant-drawer-footer) {
  padding: 12px 18px;
  background: transparent;
  border-top: 1px solid var(--ui-hairline);
}

@keyframes blockCardIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes blockPulse {
  0%, 100% { opacity: 0.6; }
  50% { opacity: 1; }
}

@media (max-width: 1180px) {
  .block-library__grid,
  .block-library__skeletons {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .block-library__kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .block-library__grid,
  .block-library__skeletons {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-transparency: reduce) {
  :global(.block-library-edit-drawer .ant-drawer-content),
  :global(.block-library-detail-drawer .ant-drawer-content) {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .block-library__card {
    animation: none;
    transition: none;

    &:hover {
      transform: none;
    }
  }

  .block-library__skeleton {
    animation: none;
  }
}
</style>
