<template>
  <div class="skeleton-library" :class="{ 'skeleton-library--embedded': embedded }">
    <PageTitle :embedded="embedded">
      <template #extra>
        <a-space size="8">
          <a-button type="primary" :disabled="!canPreset" @click="distillOpen = true">沉淀与审核</a-button>
          <ExplainHint v-if="!canPreset" label="权限" text="这个账号没有 portal:build:preset，沉淀与审核都做不了；找有权限的同事在超级管理员工作台执行。" />
        </a-space>
      </template>
    </PageTitle>
    <!-- 骨架是什么的口径已搬进引导机器人（SPEC-UI-11 R-5）：首访讲一句，全文留在页头问号里 -->

    <!-- 指标条（SPEC-管理台界面优化 §3.4）：三个数全部按接口回的行现算（页数走 pageCountOf 同一判据，
         可建站只数「发布」那一档状态）；读不到清单时整条不摆，不给「读数是 0」的假话留位置 -->
    <div v-if="!loadError" class="skeleton-library__kpis">
      <UiStatTile label="骨架总数" :value="skeletons.length" tone="blue">
        <template #icon><AppstoreOutlined /></template>
      </UiStatTile>
      <UiStatTile label="页面合计" :value="totalPages" tone="indigo">
        <template #icon><FileTextOutlined /></template>
      </UiStatTile>
      <UiStatTile label="可建站骨架数" :value="publishableCount ?? '—'" tone="green">
        <template #icon><CheckCircleOutlined /></template>
      </UiStatTile>
    </div>

    <a-alert v-if="loadError" type="error" show-icon class="skeleton-library__notice" :message="loadError">
      <template #description>点右上「刷新」重试；如果提示的是权限，说明这个账号没有建设域的读口。</template>
    </a-alert>

    <a-alert v-if="buildMetaNote" type="info" show-icon class="skeleton-library__notice">
      <template #message>{{ buildMetaNote }}</template>
    </a-alert>

    <!-- 资产画廊：顶部一条统一工具条（搜索 + 刷新），主体 3 列纯白卡片；点卡片或「预览」开右侧预览抽屉 -->
    <section class="skeleton-library__gallery">
      <div class="skeleton-library__toolbar">
        <a-input v-model:value="keyword" allow-clear placeholder="按骨架名称或 key 过滤"
                 class="skeleton-library__search" />
        <div class="skeleton-library__toolbar-actions">
          <span class="skeleton-library__muted">共 {{ visibleSkeletons.length }} 套骨架</span>
          <a-button :loading="loading" :disabled="loading" @click="load">刷新</a-button>
        </div>
      </div>

      <div class="skeleton-library__grid">
      <DataTable
        :data-source="visibleSkeletons"
        :columns="columns"
        :loading="loading"
        :error="loadError"
        :retry="load"
        empty-line="还没有骨架进库。"
        row-key="skeletonKey"
        size="middle"
        :pagination="false"
        :show-header="false"
        :scroll="false"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'card'">
            <article class="skeleton-library__card" role="button" tabindex="0"
                     @click="openPreview(record)"
                     @keydown.enter="openPreview(record)"
                     @keydown.space.prevent="openPreview(record)">
              <div class="skeleton-library__cover" aria-hidden="true">
                <div class="skeleton-library__wire">
                  <span class="skeleton-library__wire-bar skeleton-library__wire-bar--title" />
                  <span class="skeleton-library__wire-bar" />
                  <span class="skeleton-library__wire-bar skeleton-library__wire-bar--short" />
                  <div class="skeleton-library__wire-tiles">
                    <span /><span /><span />
                  </div>
                </div>
                <div v-if="swatchesOf(record).length" class="skeleton-library__cover-swatches">
                  <i v-for="swatch in swatchesOf(record)" :key="swatch.label"
                     :style="{ background: swatch.color }" :title="`${swatch.label} ${swatch.color}`" />
                </div>
              </div>
              <div class="skeleton-library__card-body">
                <div class="skeleton-library__card-head">
                  <h3 class="skeleton-library__card-name">{{ record.name }}</h3>
                  <a-tag :color="statusTagColor(record.status)">{{ statusText(record.status) }}</a-tag>
                </div>
                <p class="skeleton-library__card-key">{{ record.skeletonKey }}</p>
                <p class="skeleton-library__card-desc">{{ record.description || '这套骨架没写说明' }}</p>
                <div class="skeleton-library__card-meta">
                  <span class="skeleton-library__chip">{{ pageCountOf(record) }} 页</span>
                  <span class="skeleton-library__chip">v{{ record.version }}</span>
                  <span class="skeleton-library__chip">{{ record.origin || '来路没写' }}</span>
                </div>
              </div>
              <div class="skeleton-library__card-foot">
                <a-space size="6">
                  <a-button size="small"
                            :loading="pagesLoadingKey === record.skeletonKey"
                            :disabled="pagesLoadingKey === record.skeletonKey"
                            @click.stop="openPreview(record)">预览</a-button>
                  <a-button size="small" :disabled="!canManage || pageCountOf(record) === 0"
                            @click.stop="openApply(record)">建站</a-button>
                </a-space>
              </div>
            </article>
          </template>
        </template>
      </DataTable>
      </div>
    </section>

    <!-- 逐页预览收进右侧预览抽屉：结构摘要、风格色卡、行业配置与逐页预览在同一格，主页面不再被撑长 -->
    <a-drawer :open="previewKey !== ''" placement="right" :width="720"
              :title="previewSkeleton ? `「${previewSkeleton.name}」逐页预览` : '逐页预览'"
              @close="closePreview">
      <div v-if="previewSkeleton" class="skeleton-library__bundle">
        <div class="skeleton-library__bundle-head">
          <div class="skeleton-library__bundle-title">
            <b>整套模板</b>
            <span class="skeleton-library__muted">结构（骨架）+ 风格（tokens）+ 行业配置（配方）在同一处看</span>
          </div>
          <a-space size="6" wrap>
            <a-button size="small" @click="goTab('presets')">去风格主题</a-button>
            <a-button size="small" @click="goTab('recipes')">去行业配置</a-button>
          </a-space>
        </div>
        <div class="skeleton-library__bundle-row">
          <span class="skeleton-library__bundle-label">结构</span>
          <span>{{ pageCountOf(previewSkeleton) }} 页 · v{{ previewSkeleton.version }} · {{ previewSkeleton.description || '暂无说明' }}</span>
        </div>
        <div class="skeleton-library__bundle-row">
          <span class="skeleton-library__bundle-label">风格</span>
          <a-space size="6" wrap>
            <span v-for="swatch in previewSwatches" :key="swatch.label" class="skeleton-library__swatch" :title="`${swatch.label} ${swatch.color}`">
              <i :style="{ background: swatch.color }" />{{ swatch.label }}
            </span>
            <span v-if="!previewSwatches.length" class="skeleton-library__muted">这套骨架没带 tokensJson</span>
          </a-space>
        </div>
        <div class="skeleton-library__bundle-row">
          <span class="skeleton-library__bundle-label">行业配置</span>
          <a-space v-if="previewRecipes.length" size="6" wrap>
            <a-tag v-for="recipe in previewRecipes" :key="recipe.recipeKey">
              {{ recipe.name }}<template v-if="recipe.status !== 'published'">（{{ recipe.status }}）</template>
            </a-tag>
          </a-space>
          <span v-else class="skeleton-library__muted">
            {{ previewRecipesLoading ? '正在查引用这套骨架的配方…' : previewRecipesError || '还没有配方引用这套骨架' }}
          </span>
        </div>
        <div class="skeleton-library__bundle-foot">
          <span class="skeleton-library__muted">把这一套补到某个站点：先出新增计划（不写库），确认之后才真的写页面。</span>
          <a-button size="small" type="primary"
                    :disabled="!canManage || pageCountOf(previewSkeleton) === 0"
                    @click="applyFromPreview(previewSkeleton)">应用到站点</a-button>
        </div>
      </div>
      <p class="skeleton-library__muted skeleton-library__modal-note">
        预览全是演示数据，不代表任何客户的站点
        <ExplainHint label="口径" text="layout 里的 {&quot;$data&quot;:...} 用本地演示数据提供器解析后交给真渲染器，看到的结构和访客端是同一种东西，但一行库都不碰；骨架自带的皮肤（tokensJson）也照落到预览上。" />
      </p>
      <a-spin :spinning="pagesLoadingKey !== ''">
        <a-alert v-if="pagesError" type="error" show-icon :message="pagesError" class="skeleton-library__page-alert" />
        <a-empty v-else-if="!previewPages.length"
                 description="这套骨架里一页都没有：去骨架库补页或换一套，空骨架不该被拿去建站">
          <template #image><span /></template>
        </a-empty>
        <a-card v-for="page in previewPages" :key="page.pageKey" size="small" class="skeleton-library__page">
          <template #title>
            <a-space size="6" wrap>
              <span>{{ page.title || page.slug || page.pageKey }}</span>
              <a-tag>{{ page.pageKey }}</a-tag>
              <a-tag v-if="page.pageType" color="blue">{{ page.pageType }}</a-tag>
              <a-tag v-if="!page.navVisible" color="default">不上导航</a-tag>
              <a-tag v-if="page.sectionKey" color="purple">栏目 {{ page.sectionKey }}</a-tag>
            </a-space>
          </template>
          <template #extra>
            <span class="skeleton-library__muted">导航顺序 {{ page.navSort }}</span>
          </template>

          <a-alert v-if="pageLayoutError(page)" type="error" show-icon :message="pageLayoutError(page)"
                   class="skeleton-library__page-alert" />
          <template v-else>
            <p v-if="skippedOf(page).length" class="skeleton-library__muted">
              这一页有 {{ skippedOf(page).length }} 个区块渲不出来（元数据里没有这个区块，或它的渲染器没登记）：
              {{ skippedOf(page).join('、') }}
            </p>
            <p v-if="bindingNote(page)" class="skeleton-library__muted">{{ bindingNote(page) }}</p>
            <PortalViewportPreview :blocks="renderedOf(page)" :theme="previewTheme" :shell="shell" />
          </template>
        </a-card>
      </a-spin>
    </a-drawer>

    <!-- 应用到站点收进右侧抽屉：两段式（先看计划 → 确认执行）与后果警示原样保留 -->
    <a-drawer v-model:open="applyOpen" placement="right" :width="560" title="应用到站点">
      <a-alert v-if="!canManage" type="warning" show-icon class="skeleton-library__notice"
               message="这个账号没有 portal:build:manage，能看骨架但不能补页面"
               description="按骨架建页会真的写 portal_page，属于建设域动作，找有权限的同事或在超级管理员工作台执行。" />
      <template v-else>
        <FilterBar>
          <a-form-item label="站点">
            <a-select v-model:value="siteId" style="width: 200px" :options="siteOptions"
                      placeholder="选一个要建站的站点" />
          </a-form-item>
          <a-form-item label="骨架">
            <a-select v-model:value="applyKey" style="width: 220px" :options="applyOptions"
                      placeholder="选一套有页可建的骨架" />
          </a-form-item>
          <template #actions>
            <a-space>
              <a-button :loading="planning" :disabled="!siteId || !applyKey" @click="planApply">
                先看新增计划（不写库）
              </a-button>
              <a-button type="primary" :loading="executing" :disabled="!canExecute" @click="executeApply">
                确认执行
              </a-button>
            </a-space>
          </template>
        </FilterBar>

        <a-alert v-if="applyError" type="error" show-icon class="skeleton-library__notice" :message="applyError" />

        <!-- 操作后果警示：常驻，不许折叠；长解释收进感叹号 -->
        <a-alert v-if="!plan && !applyError" type="info" show-icon class="skeleton-library__notice"
                 message="确认执行之前必须先取一次计划">
          <template #description>
            先看的计划一行都不写；已存在的页永远不动，换骨架不是改版。
            <ExplainHint label="为什么两步" text="确认执行会真的往站点写 portal_page。后端把 dry-run 与执行分成两次请求，换站点或换骨架旧计划作废重取，避免拿着旧计划确认到新组合上。" />
          </template>
        </a-alert>

        <template v-if="plan">
          <p class="skeleton-library__plan-title">
            站点「{{ siteNameOf(planSiteId) }}」按骨架「{{ planSkeletonName }}」v{{ planSkeletonVersion }}
            补页，共 {{ plan.items.length }} 页，其中会新建 {{ willCreateCount }} 页。
          </p>
          <DataTable
            :data-source="plan.items"
            :columns="planColumns"
            row-key="pageKey"
            size="small"
            :pagination="false"
            :scroll="{ x: 760 }"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'willCreate'">
                <a-tag :color="record.willCreate ? 'green' : 'default'">
                  {{ record.willCreate ? '会新建' : '跳过' }}
                </a-tag>
              </template>
              <template v-else-if="column.key === 'reason'">
                {{ record.reason || '后端没给原因' }}
              </template>
            </template>
          </DataTable>
          <a-space class="skeleton-library__confirm-row">
            <a-button type="primary" :loading="executing" :disabled="!canExecute" @click="executeApply">
              确认执行（新建 {{ willCreateCount }} 页）
            </a-button>
            <span class="skeleton-library__muted">执行后这一轮要重新取一次计划才允许再执行</span>
          </a-space>
        </template>

        <a-alert v-if="receipt" type="success" show-icon class="skeleton-library__receipt" :message="receiptText" />
      </template>
    </a-drawer>

    <!-- 沉淀与审核收进页头按钮打开的抽屉：证据逐条照列、发布/退役各要一次当场确认 -->
    <a-drawer v-model:open="distillOpen" placement="right" :width="640" title="沉淀与审核">
      <h4 class="skeleton-library__drawer-title">参考站 → 骨架沉淀</h4>
      <a-alert v-if="distillFromTaskId" type="info" show-icon class="skeleton-library__notice"
               :message="`来自参考站任务 #${distillFromTaskId}`"
               description="参考站任务已选好；这一发只多出一套待审骨架，发布仍要在下面的待审清单里单独确认。" />
      <a-alert v-if="!canPreset" type="warning" show-icon class="skeleton-library__notice"
               message="这个账号没有 portal:build:preset，沉淀与审核都做不了"
               description="沉淀会往平台骨架库里加一套新骨架，读口与写口挂的是同一个码；找有权限的同事在超级管理员工作台执行。" />
      <template v-else>
        <FilterBar>
          <a-form-item label="参考站任务">
            <a-select
              v-model:value="distillTaskId"
              style="width: 280px"
              placeholder="选择要沉淀的参考站任务"
              allow-clear
              show-search
              option-filter-prop="label"
              :options="referenceTaskOptions"
            />
            <span v-if="referenceTaskLoadError" class="skeleton-library__muted">
              参考站任务列表读取失败：{{ referenceTaskLoadError }}
            </span>
          </a-form-item>
          <a-form-item label="骨架 key">
            <a-input v-model:value="distillKey" style="width: 200px" placeholder="可空，后端按任务号兜一个" />
          </a-form-item>
          <a-form-item label="名称">
            <a-input v-model:value="distillName" style="width: 180px" placeholder="可空" />
          </a-form-item>
          <a-form-item label="说明">
            <a-input v-model:value="distillDescription" style="width: 220px" placeholder="可空" />
          </a-form-item>
          <template #actions>
            <a-space>
              <a-button :loading="distilling" :disabled="referenceTaskId === null" @click="runDistill">
                洗成待审骨架
              </a-button>
            </a-space>
          </template>
        </FilterBar>

        <a-alert v-if="distillError" type="error" show-icon class="skeleton-library__notice" :message="distillError" />

        <a-alert v-else-if="!distillReceipt" type="info" show-icon class="skeleton-library__notice"
                 message="这一发只会多出一套待审骨架，不会发布">
          <template #description>
            客户文案与指向客户站点的链接由后端洗掉；洗掉了什么、哪几页没带进来，回执里逐条照列，看完再到本抽屉下方的待审清单点发布。
          </template>
        </a-alert>

        <div v-if="distillReceipt" class="skeleton-library__evidence">
          <p class="skeleton-library__evidence-title">
            刚洗出来的是「{{ distillReceipt.name || distillReceipt.skeletonKey }}」
            （key {{ distillReceipt.skeletonKey }}）：{{ distillReceipt.pageCount }} 页 /
            {{ distillReceipt.blockCount }} 块。
          </p>
          <p class="skeleton-library__evidence-sub">
            洗掉的客户内容 {{ distillReceipt.stripped.length }} 处
            {{ distillReceipt.stripped.length ? '（后端逐条写的，原样列出）：' : '：后端一条都没报，也就是它没说自己洗过什么。' }}
          </p>
          <ul v-if="distillReceipt.stripped.length" class="skeleton-library__evidence-list">
            <li v-for="(line, index) in distillReceipt.stripped" :key="`stripped-${index}`">{{ line }}</li>
          </ul>
          <p class="skeleton-library__evidence-sub">
            没带进来的页 {{ distillReceipt.skippedPages.length }} 条
            {{ distillReceipt.skippedPages.length ? '（连原因一起）：' : '：后端没报跳过的页。' }}
          </p>
          <ul v-if="distillReceipt.skippedPages.length" class="skeleton-library__evidence-list">
            <li v-for="(line, index) in distillReceipt.skippedPages" :key="`skipped-${index}`">{{ line }}</li>
          </ul>
        </div>
      </template>

      <!-- 待审的沉淀骨架：发布/退役都是写动作，各要一次当场确认 -->
      <h4 class="skeleton-library__drawer-title skeleton-library__drawer-title--gap">待审核的沉淀骨架</h4>
      <a-alert v-if="!canPreset" type="warning" show-icon class="skeleton-library__notice"
               message="没有 preset 权限，这份待审清单取不到" />
      <template v-else>
        <a-alert v-if="pendingError" type="error" show-icon class="skeleton-library__notice" :message="pendingError"
                 description="清单没取到就是没取到：不拿骨架库那份列表凑数，也不在这一格点发布。" />
        <template v-else>
          <a-spin :spinning="pendingLoading">
            <p v-if="!pendingSkeletons.length" class="skeleton-library__muted">
              现在没有待审的沉淀骨架。沉淀一套要从上面那格选参考站任务，或从参考站任务抽屉的「去模板库洗成骨架」直接过来。
            </p>
            <div v-for="row in pendingSkeletons" :key="row.skeletonKey" class="skeleton-library__pending-row">
              <a-space size="6" wrap>
                <strong>{{ row.name }}</strong>
                <span class="skeleton-library__muted">{{ row.skeletonKey }}</span>
                <a-tag :color="statusTagColor(row.status)">{{ statusText(row.status) }}</a-tag>
                <a-tag color="blue">v{{ row.version }}</a-tag>
                <a-tag>{{ pageCountOf(row) }} 页</a-tag>
                <a-tag v-if="row.origin">{{ row.origin }}</a-tag>
              </a-space>
              <p class="skeleton-library__muted">{{ row.description || '这套骨架没写说明' }}</p>
              <a-space size="6">
                <template v-if="confirming?.skeletonKey === row.skeletonKey">
                  <span class="skeleton-library__confirm-tip">{{ confirmingPrompt }}</span>
                  <a-button size="small" type="primary" :loading="reviewing" :disabled="reviewing" @click="confirmReview(row)">
                    {{ confirmingLabel }}
                  </a-button>
                  <a-button size="small" :disabled="reviewing" @click="cancelReview">取消</a-button>
                </template>
                <template v-else>
                  <a-button size="small" type="primary" :disabled="reviewing" @click="askReview(row, 'publish')">
                    发布
                  </a-button>
                  <a-button size="small" :disabled="reviewing" @click="askReview(row, 'retire')">退役</a-button>
                </template>
              </a-space>
            </div>
            <a-alert v-if="reviewReceipt" type="success" show-icon class="skeleton-library__notice"
                     :message="reviewReceiptText" />
            <a-alert v-if="reviewError" type="error" show-icon class="skeleton-library__notice" :message="reviewError" />
          </a-spin>
        </template>
      </template>
    </a-drawer>
  </div>
</template>

<script setup lang="ts">
defineProps<{ embedded?: boolean }>()
// 与访客端同一套区块样式，全局入口收敛到 styles/portal-preview.less
import '@/styles/portal-preview.less'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import message from 'ant-design-vue/es/message'
import { AppstoreOutlined, CheckCircleOutlined, FileTextOutlined } from '@ant-design/icons-vue'
import PageTitle from '../../components/PageTitle.vue'
import DataTable from '../../components/DataTable.vue'
import FilterBar from '../../components/FilterBar.vue'
import ExplainHint from '../../components/ExplainHint.vue'
import { UiStatTile } from '../../components/ui'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import { portalPagesApi, type PortalBlockMeta } from '../../api/portalPages'
import {
  portalSkeletonsApi,
  type DistilledSkeleton,
  type SkeletonApplyResult,
  type SkeletonPage,
  type SkeletonRecord,
  type SkeletonView
} from '../../api/portalSkeletons'
import { siteApi } from '../../api/workspace'
import { portalReferenceApi, type ReferenceSite } from '../../api/referenceSites'
import { recipesApi, type RecipeSummary } from '../../api/recipes'
import { themeSwatchesFromJson } from '../../portal/designTokens'
import { useAuthStore } from '../../stores/auth'
import {
  blockMetaMap,
  demoShell,
  parseLayoutBlocks,
  parseTheme,
  resolveDemoBlocks
} from '../../portal/blocks/blockDemo'
import type { RenderedBlock } from '../../portal/api/portalPublic'
import type { SkeletonPlanItem } from '../../api/portalSkeletons'
import PortalViewportPreview from '../../portal/blocks/PortalViewportPreview.vue'

/**
 * 骨架库（Spec §7.2 / §5.2，Q2）。
 *
 * 三条要紧的：
 * 1. 骨架清单、页数、状态中文名一个都不在前端写死——列表来自 `/admin/portal/skeletons`，
 *    状态说法来自 `/admin/portal/skeletons/statuses`（后端那份词表是唯一的，N3/I-1）；
 * 2. 逐页预览读 `/admin/portal/skeletons/{key}/pages`，layout 里的 `{"$data":...}` 用本地演示数据
 *    提供器解析后交给<strong>真渲染器</strong>，所以看到的结构和访客端是同一种东西，但一行库都不碰；
 * 3. 「应用到站点」是两步：先 dry-run 出计划表（含后端给的中文跳过原因），页面上再有一次明确的
 *    「确认执行」才发 confirm=true。选完站点或换完骨架计划会作废重取，避免拿着旧计划确认到新组合上。
 *
 * 沉淀与审核这一半（Spec §6.4）守着另外三条：
 * 4. 「待审」这件事只有 `/admin/portal/skeletons/pending` 说了算，前端一处状态字符串都不比对；
 * 5. 沉淀的回执（洗掉了什么、哪几页没带进来）原样列出来给人看证据，不归纳成「已清洗」三个字；
 * 6. 发布与退役各要一次当场确认，点了第一颗只把这一行的问题摆出来，第二颗才发那一发请求，
 *    发完也不会自动接一步（发布之后再退役仍然是另一次确认）。
 */

/** 资产画廊只留一列：整张纯白卡片在 bodyCell 里画，表头隐藏，tbody 排成 3 列（见样式 __grid） */
const columns = [
  { title: '骨架', dataIndex: 'name', key: 'card' }
]

const planColumns = [
  { title: '页面 key', dataIndex: 'pageKey', key: 'pageKey' },
  { title: '标题', dataIndex: 'title', key: 'title' },
  { title: '地址', dataIndex: 'slug', key: 'slug' },
  { title: '页型', dataIndex: 'pageType', key: 'pageType' },
  { title: '导航顺序', dataIndex: 'navSort', key: 'navSort' },
  { title: '结果', dataIndex: 'willCreate', key: 'willCreate' },
  { title: '原因（后端原文）', dataIndex: 'reason', key: 'reason' }
]

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const skeletons = ref<SkeletonView[]>([])
const statusLabels = ref<Record<string, string>>({})
const metas = ref<PortalBlockMeta[]>([])
const sites = ref<Array<{ id: number; name: string }>>([])
const loading = ref(false)
const loadError = ref('')
const buildMetaNote = ref('')
const keyword = ref('')
const robot = useRobotNotices()

const previewKey = ref('')
const previewPages = ref<SkeletonPage[]>([])
const pagesLoadingKey = ref('')
const pagesError = ref('')

/** 建站与沉淀审核两只抽屉的开关；表单状态本身不随抽屉开关清空 */
const applyOpen = ref(false)
const distillOpen = ref(false)

const siteId = ref<number | null>(null)
const applyKey = ref<string | undefined>(undefined)
const planning = ref(false)
const executing = ref(false)
const applyError = ref('')
const plan = ref<{
  items: SkeletonPlanItem[]
  siteId: number
  skeletonKey: string
  skeletonName: string | null
  skeletonVersion: number
} | null>(null)
const receipt = ref<SkeletonApplyResult | null>(null)

const shell = demoShell()

const canManage = computed(() => auth.hasPermission('portal:build:manage'))

/** 沉淀与审核（读待审清单、发布、退役）在后端挂的是同一个码，界面按它决定给不给这两格 */
const canPreset = computed(() => auth.hasPermission('portal:build:preset'))
const canRecipe = computed(() => auth.isSuperAdmin && auth.hasPermission('portal:recipe:read'))

const visibleSkeletons = computed(() => {
  const needle = keyword.value.trim().toLowerCase()
  if (!needle) {
    return skeletons.value
  }
  return skeletons.value.filter(item => [item.name, item.skeletonKey, item.description]
    .some(field => String(field || '').toLowerCase().includes(needle)))
})

const previewSkeleton = computed(() => skeletons.value.find(item => item.skeletonKey === previewKey.value) || null)

const previewTheme = computed(() => parseTheme(previewSkeleton.value?.tokensJson))

const metaMap = computed<Map<string, PortalBlockMeta>>(() => blockMetaMap(metas.value))

const siteOptions = computed(() => sites.value.map(site => ({ value: site.id, label: site.name })))

/** 下拉里只出「有页可建」的骨架：空骨架点下去只会得到一个「补齐 0 页」的成功，那不如不给这个选项 */
const applyOptions = computed(() => skeletons.value
  .filter(item => pageCountOf(item) > 0)
  .map(item => ({ value: item.skeletonKey, label: `${item.name}（${pageCountOf(item)} 页）` })))

const willCreateCount = computed(() => (plan.value?.items || []).filter(item => item.willCreate).length)

const planSkeletonName = computed(() => plan.value?.skeletonName || applyKey.value || '')
const planSkeletonVersion = computed(() => plan.value?.skeletonVersion ?? 0)
const planSiteId = computed(() => plan.value?.siteId ?? null)

/** 计划必须和当前选中的（站点, 骨架）一对得上才允许点「确认执行」；取计划或执行在途时一律不许再点 */
const canExecute = computed(() => {
  const current = plan.value
  return !!current && !planning.value && !executing.value
    && current.siteId === siteId.value && current.skeletonKey === applyKey.value
})

const receiptText = computed(() => {
  const done = receipt.value
  if (!done) {
    return ''
  }
  return `骨架「${done.skeletonName || done.skeletonKey}」v${done.skeletonVersion} 已执行：本站新建 ${done.created} 个页面。`
    + '已有的页面一行都没动（换骨架不是改版）；新页面是什么状态、访客能不能看到，以「页面搭建」里显示为准，'
    + '这一页不替后端猜它把新页标成了什么。'
})

function pageCountOf(skeleton: SkeletonView): number {
  // 页数自己按 pages.length 算：后端那个 pageCount 不是 record 分量，不保证序列化出来
  return skeleton.pages?.length ?? 0
}

/** 指标条的两个合计：页数走 pageCountOf 同一判据求和；可建站只数「发布」那一档——
 *  档位名认 /statuses 词表回的那一格（与表格同一个 statusText），不比对状态码字面
 *  （portal-skeletons-api.spec 的守卫钉着这条：界面不挑状态字面）；词表没回就露「—」，不摆 0 假话 */
const totalPages = computed(() => skeletons.value.reduce((total, item) => total + pageCountOf(item), 0))
const publishableCount = computed<number | null>(() => {
  const publishedLabel = statusLabels.value.published
  if (publishedLabel == null) return null
  return skeletons.value.filter(item => statusText(item.status) === publishedLabel).length
})

function statusText(status: string): string {
  return statusLabels.value[status] || status
}

/** 状态片只挑色不挑字：发布=绿、草稿=橙、其它=灰；档位名认 /statuses 词表回的那一格
 *  （与表格同一个 statusText），不比对状态码字面（portal-skeletons-api.spec 的守卫钉着这条）；
 *  词表没回就整列灰片，不替后端猜档位 */
function statusTagColor(status: string): string {
  if (statusText(status) === statusLabels.value.published) return 'green'
  if (statusText(status) === statusLabels.value.draft) return 'orange'
  return 'default'
}

function siteNameOf(id: number | null): string {
  return sites.value.find(site => site.id === id)?.name || `站点 ${id ?? '未选'}`
}

function blocksOf(page: SkeletonPage) {
  return parseLayoutBlocks(page.layoutJson)
}

function pageLayoutError(page: SkeletonPage): string {
  return blocksOf(page) === null
    ? `这一页（${page.pageKey}）的结构不是合法 JSON，预览停止：骨架种子坏了要在后端修数据，这里不猜内容`
    : ''
}

function renderedOf(page: SkeletonPage): RenderedBlock[] {
  const blocks = blocksOf(page)
  if (!blocks) {
    return []
  }
  return resolveDemoBlocks(blocks, metaMap.value).blocks
}

function skippedOf(page: SkeletonPage): string[] {
  const blocks = blocksOf(page)
  if (!blocks) {
    return []
  }
  return resolveDemoBlocks(blocks, metaMap.value).skipped
}

/** 把「这一页哪些槽位是演示数据」说清楚：绑定的槽位在预览里全是演示值，正式内容要租户自己填 */
function bindingNote(page: SkeletonPage): string {
  const blocks = blocksOf(page) || []
  const bound = blocks.reduce((total, block) => total + Object.values(block.props || {})
    .filter(value => !!value && typeof value === 'object' && '$data' in value).length, 0)
  return bound ? `这一页有 ${bound} 个内容槽绑定门户数据，预览里显示的是演示值。` : ''
}

const previewRecipes = ref<RecipeSummary[]>([])
const previewRecipesLoading = ref(false)
const previewRecipesError = ref('')
let previewRecipeSeq = 0

/** 风格摘要：色卡解析与 token 键名收在 designTokens.ts，视图不再抄一份白名单 */
const previewSwatches = computed(() => themeSwatchesFromJson(previewSkeleton.value?.tokensJson))

/** 卡片封面上的小色点：和预览抽屉同一份解析，只认 tokensJson */
function swatchesOf(skeleton: SkeletonView) {
  return themeSwatchesFromJson(skeleton.tokensJson).slice(0, 4)
}

async function loadPreviewRecipes(skeletonKey: string) {
  const seq = ++previewRecipeSeq
  previewRecipes.value = []
  previewRecipesError.value = ''
  previewRecipesLoading.value = true
  try {
    if (!canRecipe.value) return
    const recipes = (await recipesApi.list({})) || []
    if (seq !== previewRecipeSeq) return
    previewRecipes.value = recipes.filter(recipe => recipe.skeletonKey === skeletonKey)
  } catch (error: any) {
    if (seq !== previewRecipeSeq) return
    previewRecipesError.value = error?.message || '配方引用读取失败'
  } finally {
    if (seq === previewRecipeSeq) previewRecipesLoading.value = false
  }
}

async function openPreview(skeleton: SkeletonView) {
  previewKey.value = skeleton.skeletonKey
  previewPages.value = []
  pagesError.value = ''
  pagesLoadingKey.value = skeleton.skeletonKey
  loadPreviewRecipes(skeleton.skeletonKey)
  try {
    previewPages.value = (await portalSkeletonsApi.pages(skeleton.skeletonKey)) || []
  } catch (error: any) {
    pagesError.value = error?.message || '骨架页清单读取失败'
  } finally {
    pagesLoadingKey.value = ''
  }
}

function closePreview() {
  previewKey.value = ''
  previewPages.value = []
  previewRecipes.value = []
  previewRecipesError.value = ''
  pagesError.value = ''
}

function goTab(tab: 'presets' | 'recipes') {
  closePreview()
  router.push({ name: 'workspace-portal-templates', query: { tab } })
}

/** 从行上点「建站」：骨架先选好，站点由调用方挑；换骨架会作废旧计划（watch 已钉住） */
function openApply(skeleton: SkeletonView) {
  applyKey.value = skeleton.skeletonKey
  applyOpen.value = true
}

/** 预览抽屉里点「应用到站点」：先收起预览，再带着这套骨架打开建站抽屉 */
function applyFromPreview(skeleton: SkeletonView) {
  closePreview()
  openApply(skeleton)
}

/** 换站点或换骨架：旧计划立刻作废，确认执行不能作用在一份对不上的计划上 */
function invalidate() {
  plan.value = null
  receipt.value = null
  applyError.value = ''
}

// 监听这两个值而不是挂 @change：清空、键盘选值、代码里改值都算变了，一条都漏不掉
watch([siteId, applyKey], invalidate)

async function planApply() {
  if (!siteId.value || !applyKey.value || planning.value || executing.value) {
    applyError.value = '先选一个站点和一套骨架'
    return
  }
  const { siteId: plannedSite, skeletonKey: plannedKey } = { siteId: siteId.value, skeletonKey: applyKey.value }
  planning.value = true
  applyError.value = ''
  receipt.value = null
  plan.value = null
  try {
    const result = await portalSkeletonsApi.apply(plannedSite, plannedKey, false)
    plan.value = {
      items: result.items || [],
      siteId: plannedSite,
      skeletonKey: plannedKey,
      skeletonName: result.skeletonName,
      skeletonVersion: result.skeletonVersion
    }
  } catch (error: any) {
    plan.value = null
    applyError.value = error?.message || '取计划失败'
  } finally {
    planning.value = false
  }
}

async function executeApply() {
  const current = plan.value
  // 只认 canExecute：计划还挂在实例上、但这一轮已经在跑（或计划已对不上）时，第二次点必须原地弹开
  if (!current || !canExecute.value) {
    return
  }
  executing.value = true
  applyError.value = ''
  try {
    const result = await portalSkeletonsApi.apply(current.siteId, current.skeletonKey, true)
    receipt.value = result
    plan.value = null
    message.success(`已新建 ${result.created} 个页面`)
  } catch (error: any) {
    applyError.value = error?.message || '骨架执行失败'
  } finally {
    executing.value = false
  }
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const [list, labels] = await Promise.all([
      portalSkeletonsApi.list(),
      portalSkeletonsApi.statusLabels()
    ])
    skeletons.value = list || []
    statusLabels.value = labels || {}
  } catch (error: any) {
    loadError.value = error?.message || '骨架库加载失败'
  } finally {
    loading.value = false
  }
  await loadBuildMeta()
}

/**
 * 区块元数据和站点下拉都是 portal:build:manage 的口，而这一页按 portal:build:preset 放行。
 * 只有 preset 的账号不发这两个请求：拿 manage 域的数据来搭预览是加分项，不该让缺码变成整页报错。
 */
async function loadBuildMeta() {
  if (!canManage.value) {
    metas.value = []
    sites.value = []
    buildMetaNote.value = '这个账号没有 portal:build:manage，预览按区块原码显示、站点列表不加载'
    return
  }
  try {
    const [blocks, siteList] = await Promise.all([portalPagesApi.blocks(), siteApi.list({ scope: 'content' })])
    metas.value = blocks || []
    sites.value = (siteList || []).map(site => ({ id: site.id, name: site.name }))
    buildMetaNote.value = ''
  } catch (error: any) {
    metas.value = []
    sites.value = []
    buildMetaNote.value = `区块元数据或站点列表读取失败：${error?.message || '未知原因'}，预览按区块原码显示`
  }
}

/**
 * 参考站 → 骨架沉淀（Spec §6.4）。
 *
 * 任务从参考站任务清单里选（下拉），不再让人手抄任务 ID；够不够格沉淀仍由后端判、由它说原因。
 */
const distillTaskId = ref<number | undefined>(undefined)
const referenceTaskOptions = ref<Array<{ label: string; value: number }>>([])
const referenceTaskLoadError = ref('')
const distillKey = ref('')
const distillName = ref('')
const distillDescription = ref('')
const distilling = ref(false)
const distillError = ref('')
const distillReceipt = ref<DistilledSkeleton | null>(null)
/** 从参考站任务抽屉带过来的任务号：只用于在抽屉顶部说清「这一发是从哪一单来的」 */
const distillFromTaskId = ref<number | null>(null)

const referenceTaskId = computed(() => {
  const id = distillTaskId.value
  return typeof id === 'number' && Number.isInteger(id) && id > 0 ? id : null
})

async function loadReferenceTasks() {
  referenceTaskLoadError.value = ''
  try {
    const list: ReferenceSite[] = (await portalReferenceApi.list()) || []
    referenceTaskOptions.value = list.map(site => ({
      value: site.id,
      label: `${site.sourceUrl || '截图任务'}（#${site.id}）`
    }))
  } catch (error: any) {
    referenceTaskOptions.value = []
    referenceTaskLoadError.value = error?.message || '参考站任务列表读取失败'
  }
}

async function runDistill() {
  const referenceId = referenceTaskId.value
  if (referenceId === null || distilling.value) {
    return
  }
  distilling.value = true
  distillError.value = ''
  distillReceipt.value = null
  try {
    distillReceipt.value = await portalSkeletonsApi.distill(referenceId, {
      skeletonKey: distillKey.value.trim() || null,
      name: distillName.value.trim() || null,
      description: distillDescription.value.trim() || null
    })
    await Promise.all([load(), loadPending()])
  } catch (error: any) {
    distillError.value = error?.message || '沉淀失败'
  } finally {
    distilling.value = false
  }
}

/** 待审清单与审核动作 */
const pendingSkeletons = ref<SkeletonView[]>([])
const pendingLoading = ref(false)
const pendingError = ref('')
const confirming = ref<{ skeletonKey: string; action: 'publish' | 'retire' } | null>(null)
const reviewing = ref(false)
const reviewError = ref('')
const reviewReceipt = ref<SkeletonRecord | null>(null)

const confirmingLabel = computed(() => {
  const target = confirming.value
  if (!target) {
    return ''
  }
  return target.action === 'publish' ? '确认发布这一套' : '确认退役这一套'
})

/** 第二颗按钮上那句话就是这一步的后果：说清它改的是「新站点选不选得到」，不是删数据 */
const confirmingPrompt = computed(() => {
  const target = confirming.value
  if (!target) {
    return ''
  }
  return target.action === 'publish'
    ? '发布之后新站点才选得到这一套，后端还会把每一页与皮肤重校验一遍。再点一次才真的发这一发。'
    : '退役只让新站点选不到它，已经按它建出来的页面一行都不动。再点一次才真的发这一发。'
})

const reviewReceiptText = computed(() => {
  const row = reviewReceipt.value
  if (!row) {
    return ''
  }
  // 状态读的是后端回来的那一行，不是「刚才点了哪颗按钮」
  const status = row.status ? `现在回的状态是「${statusText(row.status)}」` : '这一发后端没把状态带回来'
  const approver = row.approvedBy ? `，审核人 ${row.approvedBy}` : ''
  return `骨架「${row.name || row.skeletonKey}」${status}${approver}。清单与上面的骨架库列表都按接口重取过一遍。`
})

async function loadPending() {
  // 没权限就不去撞那一发：这一格自己会写「取不到」，不需要一个 403 来告诉用户
  if (!canPreset.value) {
    return
  }
  pendingLoading.value = true
  pendingError.value = ''
  try {
    pendingSkeletons.value = (await portalSkeletonsApi.pending()) || []
  } catch (error: any) {
    pendingSkeletons.value = []
    pendingError.value = error?.message || '待审骨架清单加载失败'
  } finally {
    pendingLoading.value = false
  }
}

/** 第一颗按钮只把「要发布/要退役的是这一套」问出来，一次请求都不发 */
function askReview(skeleton: SkeletonView, action: 'publish' | 'retire') {
  if (reviewing.value) {
    return
  }
  reviewError.value = ''
  confirming.value = { skeletonKey: skeleton.skeletonKey, action }
}

function cancelReview() {
  confirming.value = null
}

async function confirmReview(skeleton: SkeletonView) {
  const target = confirming.value
  // 确认框对着的必须还是这一行这一件事：换行确认、重复点都在这一步弹开
  if (!target || target.skeletonKey !== skeleton.skeletonKey || reviewing.value) {
    return
  }
  reviewing.value = true
  reviewError.value = ''
  try {
    const record = target.action === 'publish'
      ? await portalSkeletonsApi.publish(skeleton.skeletonKey)
      : await portalSkeletonsApi.retire(skeleton.skeletonKey)
    reviewReceipt.value = record
    confirming.value = null
    await Promise.all([load(), loadPending()])
  } catch (error: any) {
    reviewError.value = error?.message || '审核这一发没成'
  } finally {
    reviewing.value = false
  }
}

onMounted(async () => {
  // 骨架的口径与数据无关，挂载就说一句；同会话只说一次，全文靠页头问号复看
  const card = ROBOT_PAGE_CARDS['portal.skeleton.intro']
  robot.announce(
    { key: 'portal.skeleton.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true },
  )
  await Promise.all([load(), loadPending(), loadReferenceTasks()])
  // 参考站任务抽屉的「去模板库洗成骨架」带 ?distillTaskId=：把任务选好并直接打开抽屉，
  // 不再让人抄一遍任务 ID。深链不是第二套流程，只是把下拉默认选中那一单。
  const rawDistillTaskId = route?.query?.distillTaskId
  if (typeof rawDistillTaskId === 'string' && /^\d+$/.test(rawDistillTaskId) && Number(rawDistillTaskId) > 0) {
    distillFromTaskId.value = Number(rawDistillTaskId)
    distillTaskId.value = Number(rawDistillTaskId)
    distillOpen.value = true
  }
})
</script>

<style scoped lang="less">
/* 骨架库（模板库 tab）：令牌只用 --ui-*；内容卡片纯白不透明，玻璃只给工具条/抽屉/浮层 */
.skeleton-library {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-height: 100%;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  /* 嵌入模板中心时页级标题由外层给，这里不再重复留白 */
  :deep(.page-title) {
    margin-bottom: 0;
  }

  &__kpis {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-gap);
  }

  &__notice {
    margin: 0;
    border-radius: var(--ui-radius-tile);
  }

  /* 统一工具条：搜索 + 计数 + 刷新，玻璃底只出现在这一条上 */
  &__toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    min-height: var(--ui-toolbar-height);
    padding: 6px 12px;
    background: var(--ui-glass-nav-bg);
    border: 1px solid var(--ui-glass-border);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-control);
    -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
    backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  }

  &__search {
    width: 280px;
    max-width: 100%;
    height: var(--ui-control-height-md);
    padding: 0 11px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-field);
    box-shadow: none;

    &::placeholder {
      color: var(--ui-placeholder);
    }

    &:hover,
    &:focus {
      border-color: var(--ui-accent);
    }

    &:focus {
      box-shadow: var(--ui-shadow-focus);
    }
  }

  &__toolbar-actions {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-left: auto;
  }

  /* 资产画廊：一张 a-table 只承载卡片网格，表头隐藏，tbody 排成 3 列 */
  &__gallery {
    display: flex;
    flex-direction: column;
    gap: var(--ui-gap);
    min-width: 0;
  }

  &__grid {
    min-width: 0;

    :deep(.ant-table),
    :deep(.ant-table-container),
    :deep(.ant-table-content) {
      background: transparent;
    }

    :deep(.ant-table-container) {
      border: 0;
    }

    :deep(table) {
      display: block;
      width: 100%;
      table-layout: fixed;
    }

    :deep(colgroup),
    :deep(.ant-table-measure-row) {
      display: none;
    }

    :deep(.ant-table-tbody) {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--ui-gap);
    }

    :deep(.ant-table-tbody > tr) {
      display: flex;
      min-width: 0;
    }

    :deep(.ant-table-tbody > tr > td),
    :deep(.ant-table-tbody > tr.ant-table-row:hover > td) {
      display: flex;
      flex: 1;
      min-width: 0;
      padding: 0 !important;
      background: transparent !important;
      border: 0 !important;
    }
  }

  /* 纯白卡片：不透明、无 backdrop-filter；hover 抬起 */
  &__card {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    padding: 10px;
    color: var(--ui-label);
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
    cursor: pointer;
    outline: none;
    transition:
      transform var(--ui-dur-popover) var(--ui-ease-spring),
      box-shadow var(--ui-dur-fast) ease,
      border-color var(--ui-dur-fast) ease;

    &:hover,
    &:focus-visible {
      transform: translateY(-2px);
      border-color: var(--ui-separator);
      box-shadow: var(--ui-shadow-card-hover);
    }

    &:focus-visible {
      box-shadow: var(--ui-shadow-focus);
    }
  }

  /* 封面预览 16:10：纯 CSS 线框 + tokensJson 色点，不引入任何外部图 */
  &__cover {
    display: flex;
    flex-direction: column;
    gap: 6px;
    aspect-ratio: 16 / 10;
    min-height: 0;
    padding: 12px;
    overflow: hidden;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__wire {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    min-height: 0;
  }

  &__wire-bar {
    display: block;
    flex: 0 0 auto;
    width: 100%;
    height: 6px;
    background: var(--ui-fill);
    border-radius: var(--ui-radius-pill);

    &--title {
      width: 56%;
      height: 10px;
      background: var(--ui-fill-strong);
    }

    &--short {
      width: 38%;
    }
  }

  &__wire-tiles {
    display: flex;
    flex: 1;
    gap: 6px;
    min-height: 0;

    span {
      flex: 1;
      background: var(--ui-fill);
      border-radius: var(--ui-radius-sm);
    }
  }

  &__cover-swatches {
    display: flex;
    gap: 4px;

    i {
      display: inline-block;
      width: 12px;
      height: 12px;
      border: 1px solid var(--ui-hairline);
      border-radius: var(--ui-radius-pill);
    }
  }

  &__card-body {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  &__card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
  }

  &__card-name {
    min-width: 0;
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

  &__card-key {
    margin: 0;
    overflow: hidden;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__card-desc {
    display: -webkit-box;
    min-height: calc(var(--ui-font-caption) * 1.5 * 2);
    margin: 0;
    overflow: hidden;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  &__card-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 4px;
  }

  &__chip {
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 8px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 1;
    white-space: nowrap;
    background: var(--ui-fill);
    border-radius: var(--ui-radius-pill);
  }

  &__card-foot {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    margin-top: auto;
    padding-top: 8px;
    border-top: 1px solid var(--ui-hairline);
  }

  &__bundle {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-bottom: var(--ui-gap);
    padding: 12px 14px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__bundle-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  &__bundle-title {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
    min-width: 0;

    b {
      color: var(--ui-label);
      font-size: var(--ui-font-body);
      font-weight: 600;
    }
  }

  &__bundle-row {
    display: flex;
    align-items: baseline;
    gap: 10px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__bundle-label {
    flex: 0 0 56px;
    color: var(--ui-label-3);
    font-weight: 600;
  }

  &__bundle-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--ui-hairline);
  }

  &__swatch {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);

    i {
      display: inline-block;
      width: 13px;
      height: 13px;
      border: 1px solid var(--ui-hairline);
      border-radius: var(--ui-radius-pill);
    }
  }

  &__modal-note {
    margin: 0 0 var(--ui-gap);
  }

  &__page {
    margin-bottom: var(--ui-gap);
    overflow: hidden;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
    box-shadow: var(--ui-shadow-card);
  }

  &__page-alert {
    margin-bottom: 10px;
  }

  &__drawer-title {
    margin: 0 0 12px;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.35;
  }

  &__drawer-title--gap {
    margin-top: 20px;
    padding-top: 16px;
    border-top: 1px solid var(--ui-hairline);
  }

  &__plan-title {
    margin: 12px 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: var(--ui-font-body-line);
  }

  &__confirm-row {
    margin-top: 12px;
  }

  &__receipt {
    margin-top: 12px;
  }

  &__evidence {
    margin-top: 12px;
    padding: 12px 14px;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__evidence-title {
    margin: 0 0 8px;
    color: var(--ui-label);
    font-weight: 600;
  }

  &__evidence-sub {
    margin: 8px 0 4px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__evidence-list {
    margin: 0 0 8px;
    padding-left: 20px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__pending-row {
    padding: 12px 0;
    border-bottom: 1px solid var(--ui-hairline);
  }

  &__confirm-tip {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__muted {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }
}

@media (max-width: 1080px) {
  .skeleton-library__grid :deep(.ant-table-tbody) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .skeleton-library__kpis {
    grid-template-columns: minmax(0, 1fr);
  }

  .skeleton-library__grid :deep(.ant-table-tbody) {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton-library__card {
    transition: none;

    &:hover,
    &:focus-visible {
      transform: none;
    }
  }
}
</style>
