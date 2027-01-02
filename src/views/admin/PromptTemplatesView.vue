<template>
  <div class="prompt-page admin-page">
    <!-- 标题只认路由 meta.title 那一份：从前卡片写着「平台提示词」、菜单写着「建站提示词」，
         同一条链路两个名字（Spec-M UIB-3）。 -->
    <!-- 2026-12-14 合并入口 + 单表：原「建站 → 建站提示词」与「系统与告警 → 提示词」读写的是
         同一张 `prompt_template` 表，现在只剩这一页、一张清单——顶部切域（建站那一族 / 其它用途），
         切的是同一张表的两批行，不再并排摆两张表。 -->
    <!-- 首屏只留一行屏名：口径说明在机器人页面卡（page.prompt-templates.intro）里，
         不在标题下摆一大段（SPEC-UI-11 R-9 硬门）。 -->
    <!-- 2027 全站 UI 升级（Spec v1.1 · 第 17 节「提示词模板」/ C 双栏工作台）：
         顶部分段控件切两族；左 300px 模板列表（名称 + 用途标签 + 最近修改）；
         右纯白编辑器（标题、变量提示条、代码风文本域，右上「保存这一份」）；
         变量清单与各站覆盖默认收起，未保存差异进右侧抽屉，还原改动用居中确认 Sheet。
         业务口径、请求参数、文案一个字没动，只换壳与层级。 -->
    <PageTitle />

    <a-alert v-if="denied" type="warning" show-icon class="prompt-page__notice">
      <template #message>{{ denied }}</template>
    </a-alert>

    <template v-else>
      <!-- 一张表：上面切域，下面只有一份清单。建站那一族与其它用途是同一张 `prompt_template`
           表的两批行，切域只换列与行内动作，不再并排摆两张表。 -->
      <!-- 玻璃只在这条工具条上（分段滑块 + 次要动作）；下面两栏都是纯白内容卡。 -->
      <div class="prompt-page__scope">
        <div class="prompt-page__scope-tabs" role="tablist" aria-label="提示词用途域">
          <span class="prompt-page__scope-thumb" :class="{ 'is-right': scope === 'other' }" aria-hidden="true" />
          <button
            v-for="tab in scopeTabs"
            :key="tab.key"
            type="button"
            role="tab"
            :aria-selected="scope === tab.key"
            class="prompt-page__scope-tab"
            :class="{ 'is-active': scope === tab.key }"
            @click="scope = tab.key"
          >
            <span class="prompt-page__scope-label">{{ tab.label }}</span>
            <span class="prompt-page__scope-count">{{ tab.count }}</span>
          </button>
        </div>
        <div class="prompt-page__toolbar-actions">
          <a-button v-if="scope === 'other'" type="primary" :disabled="!canWrite" @click="openOther()">
            新建模板
          </a-button>
          <a-button :loading="currentLoading" :disabled="currentLoading" @click="reloadCurrent">重新读取</a-button>
        </div>
      </div>

      <p class="scope-hint">{{ scopeHint }}</p>

      <!-- C 双栏工作台：左 300px 列表、右纯白编辑器；两栏各自内部滚动，整页一屏。 -->
      <div class="prompt-page__workbench">
        <UiCard class="prompt-page__pane prompt-page__pane--list" radius="card" padding="none">
          <div class="pane-head">
            <h3 class="pane-head__title">{{ scope === 'build' ? '建站提示词' : '其它用途' }}</h3>
            <span class="pane-head__count">{{ currentScopeCount }}</span>
          </div>

          <div class="prompt-page__list-wrap">
            <DataTable
              :key="scope"
              :data-source="currentRows"
              :columns="currentColumns"
              :loading="currentLoading"
              :error="currentError"
              :retry="reloadCurrent"
              :row-key="currentRowKey"
              :pagination="false"
              :scroll="false"
              size="small"
              :empty-line="currentEmptyLine"
            >
              <template #bodyCell="{ column, record }">
                <!-- 左栏是列表不是表：只有一列，把「名称 + 用途标签 + 最近修改 + 行内动作」摞进同一格 -->
                <template v-if="column.key === 'item'">
                  <template v-if="scope === 'build'">
                    <div class="prompt-item">
                      <div class="prompt-item__title">{{ record.title }}</div>
                      <code class="prompt-item__purpose">{{ record.purpose }}</code>
                      <div class="prompt-item__tags">
                        <a-tag v-if="record.id === null" color="orange">库里没有这一行</a-tag>
                        <a-tag v-else-if="!record.enabled" color="red">停用</a-tag>
                        <a-tag v-else color="green">生效中</a-tag>
                        <a-tag v-if="record.unknownPlaceholders.length" color="red">
                          {{ record.unknownPlaceholders.length }} 个位填不上
                        </a-tag>
                      </div>
                      <div class="prompt-item__meta">
                        <span>{{ record.stage }}</span>
                        <span>{{ record.charCount }} 字</span>
                        <span>最近修改 {{ formatDateTime(record.updatedAt) }}</span>
                      </div>
                      <div class="prompt-item__actions">
                        <a-button type="link" size="small" @click="openDetail(record)">查看 / 编辑</a-button>
                      </div>
                    </div>
                  </template>
                  <template v-else>
                    <div class="prompt-item">
                      <div class="prompt-item__title">{{ record.name || '（没起名）' }}</div>
                      <div class="prompt-item__tags">
                        <a-tag color="purple">{{ purposeName(record.purpose) }}</a-tag>
                        <a-tag :color="record.enabled ? 'green' : 'red'">{{ record.enabled ? '启用' : '停用' }}</a-tag>
                      </div>
                      <div class="prompt-item__meta">
                        <span>版本 {{ record.version || '—' }}</span>
                        <span>最近修改 {{ formatDateTime(record.updatedAt) }}</span>
                      </div>
                      <div class="prompt-item__actions">
                        <a-space>
                          <a-button type="link" size="small" :disabled="!canWrite" @click="openOther(record)">编辑</a-button>
                          <a-button type="link" size="small" danger :disabled="!canWrite" @click="askDeleteOther(record)">
                            删除
                          </a-button>
                        </a-space>
                      </div>
                    </div>
                  </template>
                </template>
              </template>
            </DataTable>
          </div>
        </UiCard>

        <UiCard class="prompt-page__pane prompt-page__pane--editor" radius="card" padding="none">
          <!-- 建站那一族：右侧就是编辑器，点左栏「查看 / 编辑」才读正文 -->
          <template v-if="scope === 'build'">
            <div v-if="!detailOpen" class="editor-empty">
              <UiEmpty
                title="还没选模板"
                description="从左侧挑一份，点「查看 / 编辑」；正文、变量清单与各站覆盖都在这一栏里读。"
              />
            </div>

            <div v-else class="editor-shell">
              <header class="editor-head">
                <div class="editor-head__main">
                  <h3 class="editor-head__title">{{ detailTitle }}</h3>
                  <div v-if="detail" class="editor-head__meta">
                    <a-tag :color="detail.summary.enabled ? 'green' : 'red'">
                      {{ detail.summary.enabled ? '生效中' : '停用' }}
                    </a-tag>
                    <code class="editor-head__purpose">{{ detail.summary.purpose }}</code>
                    <span>{{ detail.summary.stage }}</span>
                    <span class="prompt-page__muted">上次更新 {{ detail.summary.updatedAt || '—' }}</span>
                    <a-tag v-if="detail.summary.unknownPlaceholders.length" color="red">
                      {{ detail.summary.unknownPlaceholders.length }} 个位填不上
                    </a-tag>
                  </div>
                </div>
                <div class="editor-head__actions">
                  <!-- 未保存标记：只在草稿与后端那一份不一样时出现，点它打开差异抽屉 -->
                  <button v-if="dirty && detail" type="button" class="dirty-mark" @click="diffOpen = true">
                    <span class="dirty-mark__dot" aria-hidden="true" />
                    未保存
                  </button>
                  <a-button v-if="detail" :disabled="saving || !dirty" @click="askReset">还原改动</a-button>
                  <a-button
                    v-if="detail"
                    type="primary"
                    :disabled="!canWrite || !dirty || saving"
                    :loading="saving"
                    @click="askSave"
                  >
                    <CheckOutlined v-if="savedFlash" class="editor-head__check" />
                    保存这一份
                  </a-button>
                  <a-button type="text" size="small" aria-label="关闭编辑区" @click="handleClose">关闭</a-button>
                </div>
              </header>

              <div class="editor-body">
                <a-spin :spinning="detailLoading && !overridesLoading">
                  <a-alert v-if="detailError" type="error" show-icon>
                    <template #message>
                      正文没读到（后端原话：{{ detailError }}）
                      <a-button type="link" size="small" @click="retryDetail">重试</a-button>
                    </template>
                  </a-alert>

                  <template v-else-if="detail">
                    <a-alert
                      v-for="notice in detail.notices"
                      :key="notice"
                      type="warning"
                      show-icon
                      class="prompt-page__notice"
                    >
                      <template #message>{{ notice }}</template>
                    </a-alert>

                    <div class="prompt-page__fields">
                      <div class="prompt-page__field">
                        <label>名称</label>
                        <a-input v-model:value="form.name" :disabled="!canWrite" />
                      </div>
                      <div class="prompt-page__field">
                        <label>版本</label>
                        <a-input v-model:value="form.version" :disabled="!canWrite" />
                      </div>
                      <div class="prompt-page__field">
                        <label>状态</label>
                        <a-select
                          v-model:value="form.enabled"
                          :disabled="!canWrite || saving"
                          style="width: 100%"
                          :options="[{ value: true, label: '启用' }, { value: false, label: '停用' }]"
                        />
                      </div>
                    </div>

                    <!-- 变量提示条：占着的位摆成一排；平台级影响折叠在它旁边，说明与版本进抽屉 -->
                    <div class="var-bar">
                      <div class="var-bar__row">
                        <span class="var-bar__label">这一份里现在占着的位</span>
                        <p v-if="!detail.summary.placeholders.length" class="prompt-page__muted">
                          一个都没占：这一份是纯措辞，模型看不到任何现场变量。
                        </p>
                        <p v-else class="prompt-page__placeholders">
                          <a-tag
                            v-for="name in detail.summary.placeholders"
                            :key="name"
                            :color="isUnknown(name) ? 'red' : 'blue'"
                          >
                            {{ name }}
                          </a-tag>
                        </p>
                        <span class="var-bar__spacer" />
                        <button
                          type="button"
                          class="var-bar__toggle"
                          :aria-expanded="impactOpen"
                          @click="impactOpen = !impactOpen"
                        >
                          平台级影响
                          <span class="var-bar__chev" :class="{ 'is-open': impactOpen }" aria-hidden="true">
                            <DownOutlined />
                          </span>
                        </button>
                        <button type="button" class="var-bar__toggle" @click="infoOpen = true">模板信息</button>
                      </div>
                      <p v-show="impactOpen" class="var-bar__impact">
                        保存改的是所有客户的全局默认，下一轮生成立即生效、不用重启；已经自己盖过这一份的站点不受影响，
                        名单见下方「各站盖着这一份的行」。
                      </p>
                    </div>

                    <div class="prompt-page__textarea-label">
                      <b>正文</b>
                      <span class="prompt-page__count">{{ (form.templateText || '').length }} 字</span>
                    </div>
                    <a-textarea
                      v-model:value="form.templateText"
                      class="prompt-page__code"
                      :rows="16"
                      :disabled="!canWrite"
                      placeholder="这份提示词的正文"
                    />

                    <p class="prompt-page__note">{{ detail.note }}</p>
                    <p v-if="!canWrite" class="prompt-page__muted">{{ writeHint }}</p>

                    <!-- 收纳：变量清单与各站覆盖默认收起（内容仍在，展开才占屏） -->
                    <section class="fold">
                      <button
                        type="button"
                        class="fold__head"
                        :aria-expanded="openSections.variables"
                        @click="openSections.variables = !openSections.variables"
                      >
                        <span class="fold__title">这份能占的位（后端回的那一份，不是前端抄的）</span>
                        <span class="fold__meta">{{ variableRows.length }} 个</span>
                        <span class="fold__chev" :class="{ 'is-open': openSections.variables }" aria-hidden="true">
                          <DownOutlined />
                        </span>
                      </button>
                      <div v-show="openSections.variables" class="fold__body prompt-page__variables">
                        <DataTable
                          :data-source="variableRows"
                          :columns="variableColumns"
                          size="small"
                          row-key="name"
                          :pagination="false"
                          empty-line="这一份模板还没有可占的位。"
                        >
                          <template #bodyCell="{ column, record }">
                            <code v-if="column.key === 'name'">{{ placeholderText(record.name) }}</code>
                            <span v-else>{{ record.note }}</span>
                          </template>
                        </DataTable>
                      </div>
                    </section>

                    <section class="fold">
                      <button
                        type="button"
                        class="fold__head"
                        :aria-expanded="openSections.overrides"
                        @click="openSections.overrides = !openSections.overrides"
                      >
                        <span class="fold__title">各站盖着这一份的行（只读）</span>
                        <span class="fold__meta">{{ overridesLoading ? '…' : `${overrides.length} 行` }}</span>
                        <span class="fold__chev" :class="{ 'is-open': openSections.overrides }" aria-hidden="true">
                          <DownOutlined />
                        </span>
                      </button>
                      <div v-show="openSections.overrides" class="fold__body">
                        <a-spin :spinning="overridesLoading">
                          <p v-if="overrideError" class="prompt-page__muted">
                            覆盖行没读到（后端原话：{{ overrideError }}）
                            <a-button type="link" size="small" @click="retryOverrides">重试</a-button>
                          </p>
                          <p v-else-if="!overrides.length" class="prompt-page__muted">
                            还没有任何站点覆盖这一份：现在每一家读的都是这一份全局正文。
                          </p>
                          <div v-else class="prompt-page__overrides">
                            <DataTable
                              :data-source="overrides"
                              :columns="overrideColumns"
                              size="small"
                              row-key="id"
                              :pagination="false"
                            >
                              <template #bodyCell="{ column, record }">
                                <span v-if="column.key === 'site'">
                                  {{ record.siteName || `站点 #${record.siteId}（站点行读不到）` }}
                                </span>
                                <span v-else-if="column.key === 'name'">{{ record.name || '（没起名）' }}</span>
                                <span v-else-if="column.key === 'version'">{{ record.version || '—' }}</span>
                                <span v-else-if="column.key === 'charCount'">{{ record.charCount }}</span>
                                <template v-else-if="column.key === 'unknown'">
                                  <a-tag v-if="record.unknownPlaceholders.length" color="red">
                                    {{ record.unknownPlaceholders.join('、') }}
                                  </a-tag>
                                  <span v-else>—</span>
                                </template>
                              </template>
                            </DataTable>
                          </div>
                          <p v-if="overrides.length" class="prompt-page__muted">
                            一站一行，摆的是生成真会拿的那一条。这一期站级覆盖只给平台侧（那一口要
                            <code>portal:build:manage</code>，客户管理员连读都是 403），界面上也还没有摆那一页；这里只给看。
                          </p>
                        </a-spin>
                      </div>
                    </section>
                  </template>
                </a-spin>
              </div>
            </div>
          </template>

          <!-- 其它用途：行内「编辑 / 删除」与右上「新建模板」都走弹窗，右栏只摆一句用法 -->
          <template v-else>
            <div class="editor-empty">
              <UiEmpty
                title="这一族的模板在弹窗里改"
                description="从左侧点行内「编辑」改一份，或点右上「新建模板」补一份；保存后会重新读一遍清单。"
              />
            </div>
          </template>
        </UiCard>
      </div>

      <a-modal
        :open="otherOpen"
        :width="820"
        :title="otherEditingId ? '编辑提示词模板' : '新建提示词模板'"
        :body-style="{ maxHeight: '68vh', overflowY: 'auto', paddingRight: '4px' }"
        :mask-closable="false"
        centered
        destroy-on-close
        @cancel="closeOther"
      >
        <a-spin :spinning="otherSaving">
          <div class="prompt-page__fields">
            <div class="prompt-page__field">
              <label>名称</label>
              <a-input v-model:value="otherForm.name" :disabled="!canWrite" placeholder="请输入模板名称" />
            </div>
            <div class="prompt-page__field">
              <label>用途</label>
              <a-select
                v-model:value="otherForm.purpose"
                :disabled="!canWrite"
                :options="otherPurposeOptions"
                show-search
                placeholder="请选择用途"
              />
            </div>
            <div class="prompt-page__field">
              <label>版本</label>
              <a-input v-model:value="otherForm.version" :disabled="!canWrite" placeholder="例如 v1" />
            </div>
            <div class="prompt-page__field">
              <label>状态</label>
              <a-select
                v-model:value="otherForm.enabled"
                :disabled="!canWrite || otherSaving"
                style="width: 100%"
                :options="[{ value: true, label: '启用' }, { value: false, label: '停用' }]"
              />
            </div>
          </div>

          <div class="prompt-page__textarea-label">
            <b>正文</b>
            <span class="prompt-page__count">{{ (otherForm.templateText || '').length }} 字</span>
          </div>
          <a-textarea
            v-model:value="otherForm.templateText"
            class="prompt-page__code"
            :rows="14"
            :disabled="!canWrite"
            placeholder="请输入提示词内容，可使用花括号变量占位符"
          />

          <p class="prompt-page__note">
            这一份也是全局默认：保存改的是所有客户后面每一单 / 每一篇读到的措辞。
          </p>
          <p v-if="!canWrite" class="prompt-page__muted">{{ writeHint }}</p>
        </a-spin>

        <template #footer>
          <div class="prompt-page__footer-actions">
            <a-button :disabled="otherSaving" @click="closeOther">取消</a-button>
            <a-button
              type="primary"
              :disabled="!canWrite || otherSaving"
              :loading="otherSaving"
              @click="saveOther"
            >
              保存
            </a-button>
          </div>
        </template>
      </a-modal>

      <!-- 差异抽屉：保存前想看一眼改了什么时打开；只把草稿与读回来那一份并排摊开，不发请求 -->
      <UiDrawer v-model:open="diffOpen" :width="460" title="未保存的差异" :subtitle="detailTitle">
        <p v-if="!dirty" class="diff-empty">一个字都没改：草稿与后端那一份完全一致。</p>
        <ul v-else class="diff-list">
          <li v-for="row in diffRows" :key="row.label" class="diff-row">
            <div class="diff-row__label">{{ row.label }}</div>
            <div class="diff-row__cols">
              <div class="diff-block">
                <span class="diff-block__tag">后端那一份</span>
                <pre class="diff-block__text">{{ row.before || '（空）' }}</pre>
              </div>
              <div class="diff-block diff-block--after">
                <span class="diff-block__tag">现在草稿</span>
                <pre class="diff-block__text">{{ row.after || '（空）' }}</pre>
              </div>
            </div>
          </li>
        </ul>
      </UiDrawer>

      <!-- 模板信息抽屉：平台级影响、口径说明与当前版本都收在这里，主区不再摆第二段长说明 -->
      <UiDrawer v-model:open="infoOpen" :width="440" title="模板信息" :subtitle="detailTitle">
        <dl class="info-list">
          <div class="info-row">
            <dt>用途码</dt>
            <dd><code>{{ detail?.summary.purpose || activePurpose || '—' }}</code></dd>
          </div>
          <div class="info-row">
            <dt>所在步骤</dt>
            <dd>{{ detail?.summary.stage || '—' }}</dd>
          </div>
          <div class="info-row">
            <dt>当前版本</dt>
            <dd>{{ detail?.summary.version || form.version || '—' }}</dd>
          </div>
          <div class="info-row">
            <dt>上次更新</dt>
            <dd>{{ detail?.summary.updatedAt || '—' }}</dd>
          </div>
          <div class="info-row">
            <dt>字数</dt>
            <dd>{{ detail?.summary.charCount ?? (form.templateText || '').length }}</dd>
          </div>
          <div class="info-row">
            <dt>行类型</dt>
            <dd>{{ detail ? (detail.summary.isSystem ? '系统内置行' : '自定义行') : '—' }}</dd>
          </div>
        </dl>
        <section class="info-section">
          <h4 class="info-section__title">口径说明</h4>
          <p class="info-section__text">{{ detail?.note || '这一份的正文还没读到，口径说明随详情一起回来。' }}</p>
        </section>
        <section class="info-section">
          <h4 class="info-section__title">平台级影响</h4>
          <p class="info-section__text">
            保存之后，每一个客户后面每一单的这一步都改读这一份措辞（下一轮生成立即生效，不用重启）。
            已经自己盖过这一份的站点不受影响，名单见下方「各站盖着这一份的行」。
          </p>
        </section>
      </UiDrawer>

      <!-- 还原改动：轻量确认走居中 Sheet；它只把草稿退回刚读回来的那一份，不重新发请求 -->
      <UiSheet
        :open="resetOpen"
        title="还原改动？"
        confirm-text="还原改动"
        cancel-text="继续编辑"
        @update:open="resetOpen = $event"
        @confirm="confirmReset"
      >
        还原只把草稿退回刚读回来的那一份（后端原文），不会保存；要改回全局默认请点「保存这一份」。
      </UiSheet>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import Modal from 'ant-design-vue/es/modal'
import message from 'ant-design-vue/es/message'
import { CheckOutlined, DownOutlined } from '@ant-design/icons-vue'
import PageTitle from '../../components/PageTitle.vue'
import DataTable from '../../components/DataTable.vue'
import { UiCard, UiDrawer, UiEmpty, UiSheet } from '../../components/ui'
import {
  platformPromptApi,
  type PlatformPromptDetail,
  type PlatformPromptOverride,
  type PlatformPromptSummary
} from '../../api/platformPrompts'
import { useAuthStore } from '../../stores/auth'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import { formatDateTime } from '../../utils/format'
import { describeHttpError } from '../../api/http'
import { systemPromptApi } from '../../api'
import { createSubmitGuard } from '../../utils/submitGuard'
import type { PromptTemplate } from '../../types'

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

/**
 * 提示词模板页（Spec-M D2 / §7，P1；2026-12-14 合并入口 + 单表）。
 *
 * 同一张 `prompt_template` 表以前有两个入口——「建站 → 建站提示词」只管建站那一族
 * （10 个 purpose，带变量清单与闸），「系统与告警 → 提示词」管 article / keyword 这些链路的
 * 全局默认行；两页读同一批行，用户也说不清哪一份该去哪一页改。现在只剩这一页、一张清单：
 * - 顶部切域「建站那一族 / 其它用途」：切的是同一张表的两批行，只换列与行内动作；
 * - 建站那一族：沿用原列表 + 右侧编辑器（正文、变量、站点覆盖都在右栏里），变量白名单与四道闸照旧；
 * - 其它用途：非建站 purpose 的全局行，正文四格 + 新建 / 编辑 / 删除（与旧面板等价）；
 *   建站那一族在这里不出现，后端也对它们的裸 CRUD 一律拒绝。
 * 两份清单仍然一起读：切域不额外发请求，某一域的空 / 错状态也不许顶到另一域头上。
 */

const auth = useAuthStore()

const rows = ref<PlatformPromptSummary[]>([])
const listLoading = ref(false)
const listError = ref('')
const detailLoading = ref(false)
const overridesLoading = ref(false)
const saving = ref(false)
const denied = ref('')
const detailError = ref<string | null>(null)
const overrideError = ref<string | null>(null)
const detailOpen = ref(false)
/** 列表那一行：右栏标题先用它，正文回来之前不摆一个编出来的名字 */
const activeSummary = ref<PlatformPromptSummary | null>(null)
const activePurpose = ref('')
const detail = ref<PlatformPromptDetail | null>(null)
const overrides = ref<PlatformPromptOverride[]>([])
/** 读回来的那一份快照：dirty 与「还原改动」都只跟它比，不跟上一个草稿比 */
const snapshot = reactive<{ name: string; version: string; templateText: string; enabled: boolean }>({
  name: '',
  version: '',
  templateText: '',
  enabled: true
})

const form = reactive<{ name: string; version: string; templateText: string; enabled: boolean }>({
  name: '',
  version: '',
  templateText: '',
  enabled: true
})

const canRead = computed(() => auth.hasPermission('prompt:template:manage'))
// 写比读多一道：全局行影响所有租户，service 里那道角色码兜底在这儿同步摆，不让人点了才知道
const canWrite = computed(() => canRead.value && auth.isSuperAdmin)
const writeHint = computed(() =>
  canRead.value
    ? '这个账号能读，但不是超级管理员：全局正文一改就改到所有客户后面每一单，写口只认超级管理员。'
    : ''
)
const detailTitle = computed(() =>
  detail.value?.summary.title || activeSummary.value?.title || '提示词详情'
)

const dirty = computed(() =>
  form.name !== snapshot.name ||
  form.version !== snapshot.version ||
  form.templateText !== snapshot.templateText ||
  form.enabled !== snapshot.enabled
)

/** 保存成功后按钮上的对勾闪一下：纯反馈，不改按钮原来的名字与禁用口径 */
const savedFlash = ref(false)
let savedFlashTimer: ReturnType<typeof setTimeout> | null = null

/** 右侧抽屉：差异与模板信息都只读、不发请求 */
const diffOpen = ref(false)
const infoOpen = ref(false)
/** 还原改动用居中确认 Sheet（轻量确认），不再叠一层 antd Modal */
const resetOpen = ref(false)
/** 平台级影响提示折叠在变量条旁 */
const impactOpen = ref(false)
/** 变量清单与各站覆盖默认收起：内容仍在页面上，展开只是把同一份证据摆到眼前 */
const openSections = reactive({ variables: false, overrides: false })

/** 差异只把「草稿 vs 读回来那一份」并排摊开给人看：纯展示，不发请求、不改保存口径 */
const diffRows = computed(() => {
  const changed: Array<{ label: string; before: string; after: string }> = []
  if (form.name !== snapshot.name) {
    changed.push({ label: '名称', before: snapshot.name, after: form.name })
  }
  if (form.version !== snapshot.version) {
    changed.push({ label: '版本', before: snapshot.version, after: form.version })
  }
  if (form.enabled !== snapshot.enabled) {
    changed.push({ label: '状态', before: snapshot.enabled ? '启用' : '停用', after: form.enabled ? '启用' : '停用' })
  }
  if (form.templateText !== snapshot.templateText) {
    changed.push({ label: '正文', before: snapshot.templateText, after: form.templateText })
  }
  return changed
})

// 左栏是列表不是表：只有一列，把「名称 + 用途标签 + 最近修改 + 行内动作」摞进同一格；
// 字段用法一个字没改，只是把五列收成一列，塞进 300px 的左栏。
const listColumns = [{ title: '建站那一族模板', key: 'item', width: 300 }]
const variableColumns = [
  { title: '变量', key: 'name', dataIndex: 'name', width: 190 },
  { title: '系统会往里填什么', key: 'note', dataIndex: 'note' }
]
const overrideColumns = [
  { title: '站点', key: 'site', dataIndex: 'siteId' },
  { title: '名称', key: 'name', dataIndex: 'name' },
  { title: '版本', key: 'version', dataIndex: 'version' },
  { title: '字数', key: 'charCount', dataIndex: 'charCount', width: 70 },
  { title: '填不上的位', key: 'unknown', dataIndex: 'unknownPlaceholders' }
]
const variableRows = computed(() =>
  Object.entries(detail.value?.variables ?? {}).map(([name, note]) => ({ name, note }))
)

function isUnknown(name: string) {
  return (detail.value?.summary.unknownPlaceholders ?? []).includes(name)
}

/** 成对花括号在这里拼出来：写在模板文本里会被 Vue 的插值语法吃掉（这一族的正文本来就全是 {{x}}） */
function placeholderText(name: string) {
  return '{' + '{' + name + '}' + '}'
}

// ===== 「其它用途」这一域：非建站 purpose 的全局行（原「系统 → 提示词」那一页） =====

const purposeNames: Record<string, string> = {
  keyword_distill: '关键词蒸馏',
  article_draft: '文章草稿',
  article_review: '文章审核'
}

/** 后端回的是 purpose 码：认识的那三个给中文名，其余原样摆（不编名字） */
function purposeName(purpose?: string) {
  if (!purpose) return '—'
  return purposeNames[purpose] || purpose
}

const otherColumns = [{ title: '其它用途模板', key: 'item', width: 300 }]

/** 后端全量读回来的那一批：建站那一族要等他们回来后再从「其它用途」里剔掉 */
const otherRaw = ref<PromptTemplate[]>([])
const otherRows = ref<PromptTemplate[]>([])
const otherLoading = ref(false)
const otherError = ref('')
const otherOpen = ref(false)
const otherSaving = ref(false)
const otherEditingId = ref<number | null>(null)
const otherForm = reactive<PromptTemplate>({
  name: '',
  purpose: '',
  version: 'v1',
  templateText: '',
  enabled: true
})

/** 建站那一族的 purpose 以列表回来的那份为准，不在前端抄一份白名单（抄一份就会与后端漂） */
const governedPurposes = computed(() => new Set(rows.value.map((row) => row.purpose)))

const otherPurposeOptions = computed(() => {
  const values = new Set<string>(Object.keys(purposeNames))
  otherRaw.value.forEach((row) => {
    if (row.purpose) values.add(row.purpose)
  })
  if (otherForm.purpose) values.add(otherForm.purpose)
  return [...values].map((value) => ({ value, label: purposeName(value) }))
})

function applyOtherFilter() {
  otherRows.value = otherRaw.value.filter((row) => !governedPurposes.value.has(row.purpose))
}

// ===== 顶部切域：一张清单，两批行 =====

/** 页面上永远只有一张表；这个 ref 决定的是「现在看哪一批行」，不是「看哪一张表」 */
const scope = ref<'build' | 'other'>('build')

/** 切域条上的份数：读失败时给「—」，不拿 0 冒充事实 */
function scopeCount(loading: boolean, error: string, size: number) {
  if (error) return '—'
  if (loading && size === 0) return '…'
  return `${size} 份`
}

const scopeTabs = computed(() => [
  {
    key: 'build' as const,
    label: '建站那一族',
    count: scopeCount(listLoading.value, listError.value, rows.value.length)
  },
  {
    key: 'other' as const,
    label: '其它用途',
    count: scopeCount(otherLoading.value, otherError.value, otherRows.value.length)
  }
])

const scopeHint = computed(() =>
  scope.value === 'build'
    ? '点「查看 / 编辑」才读正文；正文、变量清单与各站覆盖都在右栏里。能填的位由后端清单给，四道闸照旧。'
    : '文章、关键词这些用途的全局默认行：只有名称、用途、版本、状态与正文，可新建 / 编辑 / 删除；'
      + '不带建站那一族的变量清单与闸。'
)

const currentRows = computed(() => (scope.value === 'build' ? rows.value : otherRows.value))
const currentColumns = computed(() => (scope.value === 'build' ? listColumns : otherColumns))
const currentLoading = computed(() => (scope.value === 'build' ? listLoading.value : otherLoading.value))
const currentError = computed(() => (scope.value === 'build' ? listError.value : otherError.value))
const currentRowKey = computed(() => (scope.value === 'build' ? 'purpose' : 'id'))
const currentEmptyLine = computed(() =>
  scope.value === 'build' ? '这一族还没有平台默认提示词。' : '还没有其它用途的模板；点「新建模板」补一份。'
)
/** 左栏标题旁那一格：与顶部切域条同一个口径（读失败给「—」，不拿 0 冒充） */
const currentScopeCount = computed(() =>
  scopeCount(currentLoading.value, currentError.value, currentRows.value.length)
)

/** 切域不额外读：两批行挂载时已一起读回来，这颗按钮只重读当前那一域 */
function reloadCurrent() {
  return scope.value === 'build' ? loadList() : loadOtherList()
}

async function loadOtherList() {
  if (!canRead.value) {
    otherRaw.value = []
    otherRows.value = []
    otherError.value = ''
    return
  }
  otherLoading.value = true
  otherError.value = ''
  try {
    // 一次拿全（十几份）：这十几行里还要在前端剔掉建站那一族，分页总数会对不上
    const res = await systemPromptApi.list({ page: 1, size: 200 })
    otherRaw.value = res?.records ?? []
    applyOtherFilter()
  } catch (error: any) {
    otherRaw.value = []
    otherRows.value = []
    otherError.value = `其它用途没读到（后端原话：${describeHttpError(error)}）`
  } finally {
    otherLoading.value = false
  }
}

function openOther(row?: PromptTemplate) {
  if (!canWrite.value) return
  if (row) {
    otherEditingId.value = row.id ?? null
    Object.assign(otherForm, {
      name: row.name ?? '',
      purpose: row.purpose ?? '',
      version: row.version ?? '',
      templateText: row.templateText ?? '',
      enabled: row.enabled !== false
    })
  } else {
    otherEditingId.value = null
    Object.assign(otherForm, { name: '', purpose: '', version: 'v1', templateText: '', enabled: true })
  }
  otherOpen.value = true
}

function closeOther() {
  if (otherSaving.value) return
  otherOpen.value = false
  otherEditingId.value = null
}

async function saveOther() {
  if (!canWrite.value) return
  if (!otherForm.name || !otherForm.purpose || !otherForm.templateText) {
    message.warning('请把名称、用途与正文都填上')
    return
  }
  otherSaving.value = true
  try {
    if (otherEditingId.value) {
      await systemPromptApi.update(otherEditingId.value, { ...otherForm })
      message.success('已存下')
    } else {
      await systemPromptApi.create({ ...otherForm })
      message.success('已新建')
    }
    otherOpen.value = false
    otherEditingId.value = null
    await loadOtherList()
  } catch (error: any) {
    message.error(`没存进去（后端原话：${describeHttpError(error)}）`, 8)
  } finally {
    otherSaving.value = false
  }
}

// 删除是不可逆写入（SPEC-UI-10 G-2）：同一拍连点两次只发一次请求
const deleteGuard = createSubmitGuard()

function askDeleteOther(row: PromptTemplate) {
  if (!canWrite.value || !row.id) return
  Modal.confirm({
    title: `删除「${row.name || purposeName(row.purpose)}」？`,
    content: '删掉之后，这一用途就回落到系统内置的措辞；这一发不可逆。',
    okText: '删除',
    okButtonProps: { danger: true },
    cancelText: '先不删',
    onOk: () =>
      deleteGuard.run(async () => {
        try {
          await systemPromptApi.delete(row.id!)
          message.success('已删除')
          await loadOtherList()
        } catch (error: any) {
          message.error(`没删掉（后端原话：${describeHttpError(error)}）`, 8)
        }
      })
  })
}

/**
 * 读页面：两份清单一起读。建站那一族先回来、再筛「其它用途」——
 * 同一行不能在两个域各出现一次（那正是这次要收掉的重复）。
 */
async function loadList() {
  if (!canRead.value) {
    rows.value = []
    otherRaw.value = []
    otherRows.value = []
    listError.value = ''
    otherError.value = ''
    denied.value = '这个账号没有 prompt:template:manage：平台默认提示词连读都不给读，'
      + '这里不演任何内容，既不是「读失败」也不是「一份都没有」。'
    return
  }
  denied.value = ''
  await Promise.all([loadBuildList(), loadOtherList()])
  applyOtherFilter()
}

async function loadBuildList() {
  listLoading.value = true
  listError.value = ''
  try {
    rows.value = await platformPromptApi.list()
  } catch (error: any) {
    rows.value = []
    // 不弹 toast：DataTable 的错误块会把这句原话摆在列表原位，重试也在那里
    listError.value = `清单没读到（后端原话：${error?.message || '未知原因'}）`
  } finally {
    listLoading.value = false
  }
}

async function openDetail(row: PlatformPromptSummary) {
  activeSummary.value = row
  activePurpose.value = row.purpose
  detailOpen.value = true
  detail.value = null
  overrides.value = []
  detailError.value = null
  overrideError.value = null
  Object.assign(form, { name: '', version: '', templateText: '', enabled: true })
  Object.assign(snapshot, form)
  await Promise.all([loadDetail(row.purpose), loadOverrides(row.purpose)])
}

async function loadDetail(purpose: string) {
  detailLoading.value = true
  detailError.value = null
  try {
    applyDetail(await platformPromptApi.detail(purpose))
  } catch (error: any) {
    // 库里缺这一行（那一支迁移还没跑）时后端就是这么说的：原文摆出来，不换成「暂无数据」
    detailError.value = (error as { message?: string })?.message || '未知原因'
  } finally {
    detailLoading.value = false
  }
}

function applyDetail(next: PlatformPromptDetail) {
  detail.value = next
  form.name = next.summary.name ?? ''
  form.version = next.summary.version ?? ''
  form.templateText = next.templateText ?? ''
  form.enabled = next.summary.enabled !== false
  Object.assign(snapshot, form)
}

async function loadOverrides(purpose: string) {
  overridesLoading.value = true
  overrideError.value = null
  try {
    overrides.value = await platformPromptApi.overrides(purpose)
  } catch (error: any) {
    overrides.value = []
    overrideError.value = (error as { message?: string })?.message || '未知原因'
  } finally {
    overridesLoading.value = false
  }
}

function retryDetail() {
  return loadDetail(activePurpose.value)
}

function retryOverrides() {
  return loadOverrides(activePurpose.value)
}

/** 只是把草稿还原成刚读回来的那一份，不重新发请求 */
function resetForm() {
  Object.assign(form, snapshot)
}

/** 还原改动前先问一句（轻量确认走居中 Sheet）：它只退回刚读回来的那一份 */
function askReset() {
  if (saving.value || !dirty.value) return
  resetOpen.value = true
}

function confirmReset() {
  resetForm()
  resetOpen.value = false
}

/** 关编辑区：有未存改动时先问一句，别让人手滑把一头午的措辞关没了 */
function handleClose() {
  if (saving.value) return
  if (dirty.value && detail.value) {
    Modal.confirm({
      title: '放弃这次改动？',
      content: '关闭后这次改动不会保存，正文仍是后端那一份。',
      okText: '放弃改动',
      cancelText: '继续编辑',
      onOk: () => {
        detailOpen.value = false
      }
    })
    return
  }
  detailOpen.value = false
}

/** 保存前问一次：这一发的代价是所有租户后面的每一单，不是眼前这一页 */
function askSave() {
  const title = detail.value?.summary.title ?? activeSummary.value?.title ?? activePurpose.value
  Modal.confirm({
    title: `改的是全局默认：${title}`,
    content: '保存之后，每一个客户后面每一单的这一步都改读这一份措辞（下一轮生成立即生效，不用重启）。'
      + '已经自己盖过这一份的站点不受影响，名单见弹窗下方「各站盖着这一份的行」。',
    okText: '确认改动全局',
    cancelText: '先不改',
    onOk: runSave
  })
}

async function runSave() {
  saving.value = true
  try {
    applyDetail(await platformPromptApi.save(activePurpose.value, {
      name: form.name,
      version: form.version,
      templateText: form.templateText,
      enabled: form.enabled
    }))
    message.success('已存下：下一轮生成读的就是这一份')
    savedFlash.value = true
    if (savedFlashTimer) clearTimeout(savedFlashTimer)
    savedFlashTimer = setTimeout(() => {
      savedFlash.value = false
      savedFlashTimer = null
    }, 1600)
    await loadList()
    await loadOverrides(activePurpose.value)
  } catch (error: any) {
    // 四道闸的原话（空正文 / 填不上的位 / 最后一条启用行 / 不是超管）都带下一步动作，原样念
    message.error(`没存进去（后端原话：${error?.message || '未知原因'}）：正文还在你眼前，没丢`, 8)
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.prompt-templates.intro']
  robot.announce(
    { key: 'page.prompt-templates.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  void loadList()
})

onBeforeUnmount(() => {
  if (savedFlashTimer) clearTimeout(savedFlashTimer)
})
</script>

<style scoped lang="less">
/* 提示词模板：顶部分段 + 左 300px 模板列表 + 右纯白编辑器（Spec v1.1 第 17 节 / C 双栏工作台）。
   颜色、圆角、阴影、动效只引用 --ui-*；玻璃只在这条工具条与抽屉 / Sheet 上，两栏内容卡一律纯白不透明。 */
.prompt-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

/* ── 顶部玻璃工具条：分段滑块 + 次要动作 ── */
.prompt-page__scope {
  position: sticky;
  top: 8px;
  z-index: 6;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
}

.prompt-page__scope-tabs {
  position: relative;
  display: inline-grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  width: 300px;
  max-width: 100%;
  padding: 2px;
  border-radius: 8px;
  background: var(--ui-fill);
}

/* 选中滑块：0.32s spring 横移，替代整块换色 */
.prompt-page__scope-thumb {
  position: absolute;
  top: 2px;
  bottom: 2px;
  left: 2px;
  width: calc(50% - 2px);
  border-radius: var(--ui-radius-sm);
  background: var(--ui-surface);
  box-shadow: var(--ui-shadow-control);
  transition: transform 0.32s var(--ui-ease-spring);

  &.is-right {
    transform: translateX(100%);
  }
}

.prompt-page__scope-tab {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 0;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--ui-radius-sm);
  background: transparent;
  color: var(--ui-label-2);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  appearance: none;
  transition: color var(--ui-dur-fast) ease;

  &:hover {
    color: var(--ui-label);
  }

  &.is-active {
    color: var(--ui-label);
    font-weight: 600;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 1px;
  }
}

.prompt-page__scope-count {
  padding: 1px 6px;
  border-radius: var(--ui-radius-pill);
  background: var(--ui-fill-hover);
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.prompt-page__scope-tab.is-active .prompt-page__scope-count {
  color: var(--ui-accent-text);
}

.scope-hint {
  margin: 0;
  min-height: 19px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.prompt-page__toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.prompt-page__notice {
  margin-bottom: 0;
}

.prompt-page__muted {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* ── 双栏工作台：左 300px 列表 + 右编辑器，两栏纯白、各自内部滚动 ── */
.prompt-page__workbench {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: stretch;
}

.prompt-page__pane {
  min-height: 420px;
  max-height: calc(100vh - 236px);
  overflow: hidden;

  :deep(.ui-card__body) {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
}

.pane-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 14px 10px;
  border-bottom: 1px solid var(--ui-hairline);
}

.pane-head__title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: -0.01em;
}

.pane-head__count {
  flex: none;
  padding: 1px 8px;
  border-radius: var(--ui-radius-pill);
  background: var(--ui-fill-hover);
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
}

/* ── 左栏列表：一张单列表，表头不摆；每行就是一张「名称 + 用途标签 + 最近修改 + 动作」 ── */
.prompt-page__list-wrap {
  flex: 1;
  min-height: 0;
  overflow-y: auto;

  :deep(.ant-table) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    background: var(--ui-surface);
  }

  :deep(.ant-table-thead) {
    display: none;
  }

  :deep(.ant-table-tbody > tr > td) {
    padding: 0;
    border-bottom: 1px solid var(--ui-hairline);
  }

  :deep(.ant-table-tbody > tr:last-child > td) {
    border-bottom: 0;
  }

  :deep(.ant-table-tbody > tr:hover > td) {
    background: var(--ui-fill-hover) !important;
  }

  :deep(.ant-table-container),
  :deep(.ant-table-content) {
    border: 0;
  }
}

.prompt-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px 14px 8px;
  min-width: 0;
}

.prompt-item__title {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.4;
  word-break: break-word;
}

.prompt-item__purpose {
  display: block;
  overflow: hidden;
  color: var(--ui-label-2);
  font-family: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace;
  font-size: var(--ui-font-micro);
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.prompt-item__tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;

  :deep(.ant-tag) {
    margin: 0;
  }
}

.prompt-item__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}

.prompt-item__actions {
  display: flex;
  justify-content: flex-end;

  :deep(.ant-btn-link) {
    height: auto;
    padding: 0;
  }
}

/* ── 右栏编辑器 ── */
.editor-empty {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 0;
  padding: 24px 16px;
}

.editor-shell {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.editor-head {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 12px;
  padding: 12px 16px 10px;
  border-bottom: 1px solid var(--ui-hairline);
}

.editor-head__main {
  min-width: 0;
}

.editor-head__title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  letter-spacing: -0.015em;
  word-break: break-word;
}

.editor-head__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin-top: 5px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.editor-head__purpose {
  padding: 1px 6px;
  border-radius: var(--ui-radius-sm);
  background: var(--ui-fill-hover);
  color: var(--ui-label-2);
  font-family: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace;
  font-size: var(--ui-font-micro);
  line-height: 1.5;
}

.editor-head__actions {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

.editor-head__check {
  margin-right: 4px;
  color: currentColor;
}

/* 未保存标记：只在草稿与后端那一份不一样时淡入 */
.dirty-mark {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: var(--ui-control-height-sm);
  padding: 0 9px;
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  background: var(--ui-control-bg);
  color: var(--ui-orange-text);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: var(--ui-shadow-control);
  animation: dirty-mark-in var(--ui-dur-popover) ease both;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-control-bg-hover);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

.dirty-mark__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ui-orange-text);
}

@keyframes dirty-mark-in {
  from {
    opacity: 0;
    transform: translateY(2px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.editor-body {
  flex: 1;
  min-height: 0;
  padding: 14px 16px 18px;
  overflow-y: auto;
  animation: editor-in var(--ui-dur-popover) ease both;
}

@keyframes editor-in {
  from {
    opacity: 0;
    transform: translateY(3px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

.prompt-page__fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 10px 12px;
  margin-bottom: 14px;
}

.prompt-page__field label {
  display: block;
  margin-bottom: 4px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* ── 变量提示条：占着的位 + 折叠的平台级影响 ── */
.var-bar {
  padding: 9px 12px;
  margin-bottom: 14px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);
}

.var-bar__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.var-bar__label {
  flex: none;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  font-weight: 600;
  line-height: var(--ui-font-caption-line);
}

.var-bar__spacer {
  flex: 1 1 auto;
  min-width: 0;
}

.var-bar__toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 7px;
  border: 1px solid transparent;
  border-radius: var(--ui-radius-sm);
  background: transparent;
  color: var(--ui-accent-text);
  font-family: inherit;
  font-size: var(--ui-font-micro);
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-accent-soft);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 1px;
  }
}

.var-bar__chev,
.fold__chev {
  display: inline-flex;
  align-items: center;
  font-size: 10px;
  transition: transform var(--ui-dur-fast) ease;

  &.is-open {
    transform: rotate(180deg);
  }
}

.var-bar__impact {
  margin: 8px 0 0;
  padding-top: 8px;
  border-top: 1px solid var(--ui-hairline);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.prompt-page__placeholders {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin: 0;

  :deep(.ant-tag) {
    margin: 0;
  }
}

.prompt-page__textarea-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
}

.prompt-page__count {
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
}

/* 代码风文本域：正文本来全是 {{占位符}}，等宽才读得准 */
.prompt-page__code {
  font-family: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace;
  font-size: var(--ui-font-caption);
  line-height: 1.65;
  border-radius: var(--ui-radius-field);
}

.prompt-page__note {
  margin: 8px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* ── 收起的证据区：变量清单 / 各站覆盖 ── */
.fold {
  margin-top: 14px;
  border-top: 1px solid var(--ui-hairline);
}

.fold__head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 2px 6px;
  border: 0;
  background: transparent;
  color: var(--ui-label);
  font-family: inherit;
  text-align: left;
  cursor: pointer;

  &:hover {
    color: var(--ui-accent-text);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 1px;
    border-radius: var(--ui-radius-sm);
  }
}

.fold__title {
  min-width: 0;
  color: inherit;
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.4;
}

.fold__meta {
  flex: none;
  padding: 1px 8px;
  border-radius: var(--ui-radius-pill);
  background: var(--ui-fill-hover);
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.fold__chev {
  margin-left: auto;
  color: var(--ui-label-3);
}

.fold__body {
  padding: 2px 0 8px;

  :deep(.ant-btn-link) {
    height: auto;
    padding: 0;
  }
}

.prompt-page__overrides {
  margin-bottom: 8px;
}

/* ── 差异抽屉 / 模板信息抽屉（玻璃抽屉自己带材质，里面只摆纯内容） ── */
.diff-empty {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.diff-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.diff-row__label {
  margin-bottom: 6px;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.4;
}

.diff-row__cols {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.diff-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 8px 10px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);

  &--after {
    border-color: var(--ui-accent-soft);
    background: var(--ui-accent-soft);
  }
}

.diff-block__tag {
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-weight: 500;
  line-height: 1.4;
}

.diff-block__text {
  margin: 0;
  max-height: 200px;
  overflow: auto;
  color: var(--ui-label);
  font-family: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace;
  font-size: var(--ui-font-micro);
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.info-list {
  display: flex;
  flex-direction: column;
  margin: 0 0 14px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  overflow: hidden;
}

.info-row {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 8px 12px;

  &:not(:last-child) {
    border-bottom: 1px solid var(--ui-hairline);
  }

  dt {
    flex: none;
    width: 72px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  dd {
    flex: 1;
    min-width: 0;
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
    font-variant-numeric: tabular-nums;
    word-break: break-word;
  }
}

.info-section {
  margin-bottom: 14px;
}

.info-section__title {
  margin: 0 0 5px;
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.4;
}

.info-section__text {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* 「其它用途」弹窗：字段与正文沿用同一套类名，只把按钮对齐 */
.prompt-page__footer-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 1100px) {
  .prompt-page__workbench {
    grid-template-columns: minmax(0, 1fr);
  }

  .prompt-page__pane {
    max-height: none;
  }

  .prompt-page__list-wrap {
    max-height: 360px;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .prompt-page__scope {
    background: var(--ui-surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .prompt-page__scope-thumb,
  .prompt-page__scope-tab,
  .var-bar__chev,
  .fold__chev,
  .dirty-mark,
  .prompt-page__scope-tab,
  .fold__head,
  .var-bar__toggle {
    transition: none;
  }

  .dirty-mark,
  .editor-body {
    animation: none;
  }

  .dirty-mark:active {
    transform: none;
  }

  .dirty-mark,
  .editor-body {
    opacity: 1;
    transform: none;
  }
}
</style>
