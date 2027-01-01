<template>
  <div class="media-storage">
    <PageTitle :summary="pageSummary" />
    <!-- PLAT-01/Q8：对象存储这组能力默认关闭。落点是本地磁盘时先把「未启用 + 开启方式」摆在页头，
         不等人搬完一批才从别处知道全站走的是磁盘（状态没取到就不猜，不出这一句） -->
    <a-alert v-if="objectStorageDisabledHint" class="media-storage__notice" type="info" show-icon :message="objectStorageDisabledHint" />
    <!-- 三件事的口径已搬进引导机器人（SPEC-UI-11 R-5）：首访讲一句，全文留在页头问号里 -->

    <!-- 顶部：存储用量卡（进度 + 存量分布） -->
    <UiCard class="usage-card" padding="md">
      <template #header>
        <div class="card-head">
          <div class="card-head__titles">
            <h3 class="card-title">存储用量</h3>
            <p class="card-sub">全站素材行数、存量跟进进度与当前写入落点</p>
          </div>
          <div v-if="state" class="card-head__meta">
            <span class="tone-chip">{{ activeStorageLabel }}</span>
            <span class="meta-text">{{ configSourceLabel }}</span>
          </div>
        </div>
      </template>

      <a-alert v-if="statusError" type="error" show-icon class="media-storage__row" :message="statusError" />
      <template v-else-if="state">
        <div class="usage-metrics">
          <div class="usage-metric">
            <span class="usage-metric__label">素材总行数</span>
            <strong class="usage-metric__value">{{ state.totalRows }}</strong>
            <small class="usage-metric__note">后端返回的素材表存量</small>
          </div>
          <div class="usage-metric">
            <span class="usage-metric__label">还差多少行没跟上</span>
            <strong class="usage-metric__value" :class="{ 'is-warn': state.pendingRows > 0 }">
              {{ state.pendingRows }}
              <span v-if="state.drained" class="usage-metric__tag">（已经搬完）</span>
            </strong>
            <small class="usage-metric__note">
              {{ state.pendingRows > 0 ? 'storage_type 还没跟上当前写入目标' : '后端没有给出还没跟上的行' }}
            </small>
          </div>
          <div class="usage-metric">
            <span class="usage-metric__label">明确保留本地副本</span>
            <strong class="usage-metric__value">{{ state.retainedLocalRows }}<em> 行</em></strong>
            <small class="usage-metric__note">这些搬完也仍会在磁盘上留一份，不算漏搬</small>
          </div>
        </div>

        <div class="usage-share">
          <div class="usage-share__head">
            <span class="usage-share__title">存量分布</span>
            <span class="usage-share__sum">已跟上 {{ caughtUpRows }} 行 · 还差 {{ state.pendingRows }} 行</span>
          </div>
          <div
            class="usage-bar"
            role="img"
            :aria-label="`已跟上 ${caughtUpRows} 行，还差 ${state.pendingRows} 行`"
          >
            <span class="usage-bar__done" :style="{ width: `${caughtUpPercent}%` }"></span>
            <span class="usage-bar__pending" :style="{ width: `${pendingPercent}%` }"></span>
          </div>
          <div class="usage-legend">
            <span class="usage-legend__item">
              <i class="legend-dot legend-dot--done" aria-hidden="true"></i>
              已跟上 {{ caughtUpRows }} 行（{{ caughtUpPercent }}%）
            </span>
            <span class="usage-legend__item">
              <i class="legend-dot legend-dot--pending" aria-hidden="true"></i>
              还差 {{ state.pendingRows }} 行（{{ pendingPercent }}%）
            </span>
            <span v-if="state.drained" class="usage-legend__drained">后端判定：已经搬完</span>
            <span class="usage-legend__note">比例按后端返回的行数换算</span>
          </div>
        </div>
      </template>
      <p v-else class="media-storage__loading">存储状态还没取到，所以下面这些数一个都没有。</p>
    </UiCard>

    <!-- 下方分组卡：存储明细 + 清理策略 -->
    <div class="media-storage__grid">
      <UiCard class="detail-card" padding="md">
        <template #header>
          <div class="card-head">
            <div class="card-head__titles">
              <h3 class="card-title">存储明细</h3>
              <p class="card-sub">新素材落到哪儿、判定来自哪里、还差多少行；完整字段收在右侧抽屉</p>
            </div>
            <button type="button" class="ghost-btn" @click="detailOpen = true">
              查看全部
            </button>
          </div>
        </template>

        <a-descriptions v-if="state" :column="2" bordered size="middle" class="media-storage__state">
          <a-descriptions-item label="新素材写到哪儿">
            <strong>{{ state.activeStorage }}</strong>
          </a-descriptions-item>
          <a-descriptions-item label="这份判定来自哪里">
            {{ configSourceLabel }}
          </a-descriptions-item>
          <a-descriptions-item label="系统现在认识哪几种存储">
            {{ state.availableStorages.join(' / ') || '一种都没配上' }}
          </a-descriptions-item>
          <a-descriptions-item label="素材总行数">{{ state.totalRows }}</a-descriptions-item>
          <a-descriptions-item label="还差多少行没跟上">
            <strong v-if="state.pendingRows > 0" class="media-storage__pending">{{ state.pendingRows }}</strong>
            <strong v-else>0</strong>
            <span v-if="state.drained">（已经搬完）</span>
          </a-descriptions-item>
          <a-descriptions-item label="明确保留本地副本">
            {{ state.retainedLocalRows }} 行
            <span class="media-storage__hint">这些搬完也仍会在磁盘上留一份，不算漏搬</span>
          </a-descriptions-item>
          <a-descriptions-item label="能不能搬" :span="2">
            <strong v-if="migratable">可以</strong>
            <strong v-else class="media-storage__pending">{{ blockedReason }}</strong>
            <div v-if="state.note" class="media-storage__note">后端那句原话：{{ state.note }}</div>
          </a-descriptions-item>
        </a-descriptions>
        <p v-else class="media-storage__loading">存储状态还没取到，所以下面这些数一个都没有。</p>
      </UiCard>

      <UiCard class="policy-card" padding="md">
        <template #header>
          <div class="card-head">
            <div class="card-head__titles">
              <h3 class="card-title">清理策略</h3>
              <p class="card-sub">本地副本怎么处理，由后端迁移逻辑决定</p>
            </div>
          </div>
        </template>

        <div class="policy-list">
          <div class="policy-row">
            <div class="policy-row__text">
              <span class="policy-label">迁移后删除本地文件</span>
              <small class="policy-desc">固定关闭：迁移只复制，本地文件不会被删</small>
            </div>
            <button
              type="button"
              class="ui-switch"
              role="switch"
              aria-checked="false"
              aria-label="迁移后删除本地文件（固定关闭）"
              disabled
            >
              <span class="ui-switch__knob"></span>
            </button>
          </div>
          <div class="policy-row">
            <div class="policy-row__text">
              <span class="policy-label">本地副本保留天数</span>
              <small class="policy-desc">旧路径记在 local_path_retained 上，后端没有自动清理任务</small>
            </div>
            <span class="policy-value">不设上限</span>
          </div>
          <div class="policy-row">
            <div class="policy-row__text">
              <span class="policy-label">当前明确保留本地副本</span>
              <small class="policy-desc">这些行搬完也仍会在磁盘上留一份，不算漏搬</small>
            </div>
            <span class="policy-value">{{ state ? `${state.retainedLocalRows} 行` : '—' }}</span>
          </div>
        </div>

        <div class="policy-fold">
          <button
            type="button"
            class="policy-fold__trigger"
            :aria-expanded="policyExpanded"
            @click="policyExpanded = !policyExpanded"
          >
            <span>策略说明</span>
            <span class="policy-fold__chev" :class="{ 'is-open': policyExpanded }" aria-hidden="true">⌄</span>
          </button>
          <div v-show="policyExpanded" class="policy-fold__body">
            <p>迁移只把文件复制到当前写入目标，不删除磁盘上的原文件：内容表里存的仍是 /uploads/... 地址，删了会当场断图。</p>
            <p>后端没有自动清理任务，迁移结果里的 localFilesDeleted 恒为 false；「本地副本保留天数」因此不设上限。</p>
          </div>
        </div>

        <div class="policy-actions">
          <button type="button" class="ghost-btn" @click="cleanupSheetOpen = true">清理本地副本</button>
        </div>
      </UiCard>
    </div>

    <!-- 存储配置（表单原样保留：读不到配置时整张表单不出现，按钮也点不动） -->
    <UiCard class="config-card" padding="md">
      <template #header>
        <div class="card-head">
          <div class="card-head__titles">
            <h3 class="card-title">存储配置</h3>
            <p class="card-sub">存进库里的这一行会盖过 YAML 与环境变量；改完不用重启</p>
          </div>
          <div class="card-head__actions">
            <a-button size="small" class="js-reload-config" :disabled="loadingConfig" @click="loadConfig">
              刷新配置
            </a-button>
            <a-button size="small" class="js-test" :disabled="!canTest" :loading="testing" @click="runTest">
              测试连接
            </a-button>
            <a-popconfirm
              class="js-save-pop"
              :disabled="!canSave"
              ok-text="就这样存"
              cancel-text="再看看"
              :title="saveTitle"
              @confirm="save">
              <template #description>
                这份配置决定全站每一个新上传落在哪儿，改完立刻生效（历史素材按各自的 <code>storage_type</code> 照常读）。
              </template>
              <a-button type="primary" size="small" class="js-save" :disabled="saving || !canSave" :loading="saving">
                保存配置
              </a-button>
            </a-popconfirm>
          </div>
        </div>
      </template>

      <a-alert v-if="configError" type="error" show-icon class="media-storage__row" :message="configError" />

      <p v-if="!config && !loadingConfig" class="media-storage__loading">
        没读到库里这份配置，所以下面三颗按钮都点不动——看不见库里已有什么就让人保存，
        等于让一张空表单把别人的参数清掉。
      </p>

      <a-form v-if="config" layout="vertical" :model="form" class="media-storage__form">
        <a-row :gutter="16">
          <a-col :span="8">
            <a-form-item label="新素材写到哪儿">
              <a-select v-model:value="form.storage" class="js-field-storage">
                <a-select-option value="">还没选：沿用 YAML 的 app.media.storage</a-select-option>
                <a-select-option value="local">本地磁盘（local）</a-select-option>
                <a-select-option value="oss">阿里云 OSS（oss）</a-select-option>
              </a-select>
              <span class="media-storage__hint">
                只有选 OSS 才要求下面四项齐、且先测通；选回本地不需要测试，也不删已经搬走的东西
              </span>
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="Endpoint（接入点）">
              <a-input v-model:value="form.endpoint" class="js-field-endpoint"
                       placeholder="oss-cn-hangzhou.aliyuncs.com" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="Bucket（桶名）">
              <a-input v-model:value="form.bucket" class="js-field-bucket" placeholder="例如 aiwebsites" />
            </a-form-item>
          </a-col>
        </a-row>

        <a-row :gutter="16">
          <a-col :span="8">
            <a-form-item label="AccessKey ID">
              <a-input v-model:value="form.accessKeyId" class="js-field-ak"
                       placeholder="留空或保留掩码 = 不改这一项" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="AccessKey Secret">
              <a-input-password v-model:value="form.accessKeySecret" class="js-field-sk"
                                placeholder="只会写进去，永远读不回来" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="公开访问域名（可选）">
              <a-input v-model:value="form.publicBaseUrl" class="js-field-public"
                       placeholder="CDN / 自定义域名；留空 = 用 https://桶.Endpoint" />
            </a-form-item>
          </a-col>
        </a-row>

        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="公开素材键前缀（可选）">
              <a-input v-model:value="form.keyPrefix" class="js-field-keyprefix"
                       placeholder="留空 = 素材键直接落在 <客户编号>/ 下" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="私有素材前缀">
              <a-input v-model:value="form.privatePrefix" class="js-field-privateprefix"
                       placeholder="留空 = 用代码默认值 private" />
            </a-form-item>
          </a-col>
        </a-row>

        <a-row :gutter="16" class="media-storage__secret-line">
          <a-col :span="24">
            密钥那两栏在库里是 AES-GCM 密文，接口永远只回掩码：
            <strong>留空、或把 <code>****</code> / 「已保存（不显示）」原样发回去，都表示「这一项不改」</strong>。
            想换新密钥就把整栏覆盖成新值——没有「看一眼旧密钥」这个操作，也不该有。
            <template v-if="config.configured">
              <br />上一次改动（改配置、或只点了一次「测试连接」，都会刷新这一行）：{{ config.updatedBy || '（没留名）' }} · {{ formatTime(config.updatedAt) || '时间未知' }}
            </template>
          </a-col>
        </a-row>
      </a-form>

      <a-alert v-if="testError" type="error" show-icon class="media-storage__row" :message="testError" />
      <a-alert v-else-if="testResult" :type="testResult.success ? 'success' : 'warning'" show-icon
               class="media-storage__row" :message="testResult.message" />
      <a-alert v-else-if="config" :type="lastTestType" show-icon class="media-storage__row"
               :message="lastTestMessage" :description="config.lastTestMessage || undefined" />

      <a-alert v-if="saveError" type="error" show-icon class="media-storage__row" :message="saveError" />
      <a-alert v-if="saveDone" type="success" show-icon class="media-storage__row" :message="saveDone" />
    </UiCard>

    <!-- 迁移素材：筛选栏、确认框、结果账目与失败明细原样保留 -->
    <UiCard class="migrate-card" padding="md">
      <template #header>
        <div class="card-head">
          <div class="card-head__titles">
            <h3 class="card-title">搬一批过去</h3>
            <p class="card-sub">按客户分批复制到当前写入目标；本地文件不删，内容表里的地址也不改</p>
          </div>
          <span
            v-if="report"
            class="tone-chip"
            :class="report.clean ? 'tone-chip--green' : 'tone-chip--orange'"
          >
            {{ report.clean ? '这批没有失败' : `有 ${report.failed} 行失败` }}
          </span>
        </div>
      </template>

      <FilterBar class="media-storage__toolbar">
        <a-form-item label="只搬这个客户">
          <a-select
            v-model:value="tenantId"
            class="js-tenant"
            style="width: 220px"
            placeholder="全部客户（全平台）"
            allow-clear
            show-search
            option-filter-prop="label"
            :options="tenantOptions"
          />
        </a-form-item>
        <a-form-item label="这次最多处理">
          <a-input-number v-model:value="limit" class="js-limit" :min="1" :max="2000" style="width: 120px" />
          <span class="media-storage__hint">行（重跑安全，已经搬过的会幂等跳过）</span>
        </a-form-item>
        <template #actions>
          <a-space>
            <a-button class="js-refresh-state" :disabled="loadingState" @click="loadState">刷新状态</a-button>
            <a-popconfirm
              class="js-migrate-pop"
              :disabled="!canRun"
              ok-text="开始搬"
              cancel-text="取消"
              :title="confirmTitle"
              @confirm="run">
              <template #description>
                这批最多 {{ limit }} 行会往目标存储复制一遍；本地文件不删，内容表里的地址也不改。
              </template>
              <a-button class="js-migrate" :disabled="!canRun" :loading="running">搬一批</a-button>
            </a-popconfirm>
          </a-space>
        </template>
      </FilterBar>

      <a-alert v-if="runError" type="error" show-icon :message="runError" />

      <template v-if="report">
        <a-descriptions :column="3" bordered size="middle" class="media-storage__report">
          <a-descriptions-item label="这次看了">{{ report.scanned }} 行</a-descriptions-item>
          <a-descriptions-item label="搬成">{{ report.migrated }} 行</a-descriptions-item>
          <a-descriptions-item label="本来就在目标存储">{{ report.skippedAlreadyOnTarget }} 行</a-descriptions-item>
          <a-descriptions-item label="源文件已不在">{{ report.missingSource }} 行</a-descriptions-item>
          <a-descriptions-item label="失败">
            <strong :class="report.failed > 0 ? 'media-storage__pending' : ''">{{ report.failed }} 行</strong>
          </a-descriptions-item>
          <a-descriptions-item label="搬到多少字节">{{ report.bytesMoved }}</a-descriptions-item>
          <a-descriptions-item label="搬到哪儿去了">{{ report.targetStorage }}</a-descriptions-item>
          <a-descriptions-item label="本地文件删了吗">
            {{ report.localFilesDeleted ? '删了' : '一个都没删' }}
          </a-descriptions-item>
          <a-descriptions-item label="这批账平不平">
            {{ report.clean ? '没有失败' : '有失败，见下面明细' }}
          </a-descriptions-item>
        </a-descriptions>

        <div v-if="report.errors.length" class="media-storage__error-head">
          <a-button
            size="small"
            :loading="running"
            :disabled="!canRun || running"
            @click="run"
          >
            重试失败项（只补还没搬成的行）
          </a-button>
          <span class="media-storage__hint">重跑是幂等的：已经搬到目标存储的行会自动跳过</span>
        </div>
        <DataTable v-if="report.errors.length" :data-source="report.errors" :columns="errorColumns"
                 :pagination="false" row-key="(r: string) => r" size="small" class="media-storage__errors">
          <template #bodyCell="{ text }">
            <span class="media-storage__error-line">{{ text }}</span>
          </template>
        </DataTable>
        <p v-else class="media-storage__hint">
          上面这些数之后端返回，界面没有自己算任何一个（「看了多少」不等于「搬成 + 失败」时，
          说明有素材被吃掉了，那是后端的错，不该由这里圆回来）。
        </p>
      </template>
    </UiCard>

    <!-- 完整存储明细：状态全字段、最近一次迁移与失败明细收进右侧玻璃抽屉 -->
    <UiDrawer
      v-model:open="detailOpen"
      title="存储明细"
      subtitle="完整状态、最近一次迁移与失败明细"
      :width="468"
    >
      <div class="drawer-body">
        <section class="drawer-section">
          <h4 class="drawer-section__label">现在的状态</h4>
          <dl v-if="state" class="drawer-list">
            <div class="drawer-item">
              <dt>新素材写到哪儿</dt>
              <dd><strong>{{ state.activeStorage }}</strong></dd>
            </div>
            <div class="drawer-item">
              <dt>这份判定来自哪里</dt>
              <dd>{{ configSourceLabel }}</dd>
            </div>
            <div class="drawer-item">
              <dt>系统现在认识哪几种存储</dt>
              <dd>{{ state.availableStorages.join(' / ') || '一种都没配上' }}</dd>
            </div>
            <div class="drawer-item">
              <dt>素材总行数</dt>
              <dd>{{ state.totalRows }}</dd>
            </div>
            <div class="drawer-item">
              <dt>还差多少行没跟上</dt>
              <dd>{{ state.pendingRows }}<span v-if="state.drained">（已经搬完）</span></dd>
            </div>
            <div class="drawer-item">
              <dt>明确保留本地副本</dt>
              <dd>{{ state.retainedLocalRows }} 行</dd>
            </div>
            <div class="drawer-item">
              <dt>能不能搬</dt>
              <dd>{{ migratable ? '可以' : blockedReason }}</dd>
            </div>
            <div v-if="state.note" class="drawer-item">
              <dt>后端那句原话</dt>
              <dd>{{ state.note }}</dd>
            </div>
          </dl>
          <p v-else class="drawer-empty">{{ statusError || '存储状态还没取到。' }}</p>
        </section>

        <section class="drawer-section">
          <h4 class="drawer-section__label">最近一次迁移</h4>
          <template v-if="report">
            <dl class="drawer-list">
              <div class="drawer-item">
                <dt>这次看了</dt>
                <dd>{{ report.scanned }} 行</dd>
              </div>
              <div class="drawer-item">
                <dt>搬成</dt>
                <dd>{{ report.migrated }} 行</dd>
              </div>
              <div class="drawer-item">
                <dt>本来就在目标存储</dt>
                <dd>{{ report.skippedAlreadyOnTarget }} 行</dd>
              </div>
              <div class="drawer-item">
                <dt>源文件已不在</dt>
                <dd>{{ report.missingSource }} 行</dd>
              </div>
              <div class="drawer-item">
                <dt>失败</dt>
                <dd>{{ report.failed }} 行</dd>
              </div>
              <div class="drawer-item">
                <dt>搬到多少字节</dt>
                <dd>{{ report.bytesMoved }}</dd>
              </div>
              <div class="drawer-item">
                <dt>搬到哪儿去了</dt>
                <dd>{{ report.targetStorage }}</dd>
              </div>
              <div class="drawer-item">
                <dt>本地文件删了吗</dt>
                <dd>{{ report.localFilesDeleted ? '删了' : '一个都没删' }}</dd>
              </div>
              <div class="drawer-item">
                <dt>这批账平不平</dt>
                <dd>{{ report.clean ? '没有失败' : '有失败，见下面明细' }}</dd>
              </div>
            </dl>
            <div v-if="report.errors.length" class="drawer-errors">
              <strong>失败明细（{{ report.errors.length }} 条）</strong>
              <ul>
                <li v-for="(line, index) in report.errors" :key="index">{{ line }}</li>
              </ul>
            </div>
          </template>
          <UiEmpty
            v-else
            size="sm"
            title="还没有迁移结果"
            description="在「搬一批过去」里确认跑一批后，这里会出现完整的账目。"
          />
        </section>
      </div>
    </UiDrawer>

    <!-- 清理说明 Sheet：后端没有清理本地副本的接口，这里只如实说明，不发任何删除请求 -->
    <UiSheet
      v-model:open="cleanupSheetOpen"
      title="清理本地副本"
      :width="468"
      confirm-text="知道了"
      :show-cancel="false"
      @confirm="cleanupSheetOpen = false"
    >
      <p class="sheet-text">迁移只复制、不删本地文件：内容表里存的仍是 /uploads/... 地址，删掉磁盘上的文件会让已发布页面当场断图。</p>
      <p class="sheet-text">当前后端没有提供清理本地副本的接口，也没有自动清理任务；这里不会发起任何删除请求。</p>
      <p v-if="state" class="sheet-text">目前有 {{ state.retainedLocalRows }} 行明确保留本地副本，不算漏搬。</p>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { describeHttpError } from '../../api/http'
import {
  mediaStorageApi,
  type MediaMigrationReport,
  type MediaStorageConfig,
  type MediaStorageConfigForm,
  type MediaStorageState,
  type MediaStorageTestResult
} from '../../api/mediaStorage'
import PageTitle from '../../components/PageTitle.vue'
import DataTable from '../../components/DataTable.vue'
import FilterBar from '../../components/FilterBar.vue'
import { UiCard, UiDrawer, UiEmpty, UiSheet } from '../../components/ui'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import { tenantApi } from '../../api/workspace'

const robot = useRobotNotices()

/**
 * 超管「素材存储」：OSS 那四个参数现在就在这屏上填，不用改 YAML、不用重启。
 *
 * 三条说法只跟着接口走：
 * 1. 「搬完了」只在后端 `drained` 为真时出现。状态没取到就整块不渲染，绝不把「我不知道」
 *    渲染成一张 0 的表——那读起来像全站素材已经都在 OSS 里了；
 * 2. 结果那九个格子全是后端返回的账，界面不做加法和换算；
 * 3. 「测试通过」这件事是后端按参数指纹记的（`lastTestMatchesCurrent`），界面上再叠一层
 *    「框里的字还是不是当初测过的那组」。改了一个字符就重新要求测一次——
 *    因为这一行配置决定的是从此以后全站每一个上传，一个打错的桶名不会只让这一次保存失败。
 *
 * 真正的判据全在后端那三道闸里（写入目标只认 local/oss/没选、选 OSS 必须四项齐、必须先测通）。
 * 这里的禁用只是不让人点一颗必然被拒的按钮，不是把规则抄一份到浏览器里。
 */

const state = ref<MediaStorageState | null>(null)
const report = ref<MediaMigrationReport | null>(null)
const config = ref<MediaStorageConfig | null>(null)
const testResult = ref<MediaStorageTestResult | null>(null)
const tenantId = ref<number | string | undefined>(undefined)
const tenantOptions = ref<Array<{ label: string; value: number }>>([])
const limit = ref(500)

/** 右侧完整明细抽屉 / 清理说明 Sheet / 策略说明折叠 */
const detailOpen = ref(false)
const cleanupSheetOpen = ref(false)
const policyExpanded = ref(false)

/** 客户下拉：搬哪一家从列表里选，不让超管背租户号 */
async function loadTenants() {
  try {
    const list = await tenantApi.list()
    tenantOptions.value = (list || []).map((tenant: any) => ({
      label: tenant.name,
      value: tenant.id
    }))
  } catch {
    tenantOptions.value = []
  }
}

const loadingState = ref(false)
const loadingConfig = ref(false)
const testing = ref(false)
const saving = ref(false)
const running = ref(false)
const statusError = ref('')
const runError = ref('')
const configError = ref('')
const testError = ref('')
const saveError = ref('')
const saveDone = ref('')

/** 表单里那份（可能还没保存的）参数。读到配置后从库里那份回填，密钥回填的是掩码 */
const form = reactive<Required<MediaStorageConfigForm>>({
  storage: '',
  endpoint: '',
  bucket: '',
  accessKeyId: '',
  accessKeySecret: '',
  publicBaseUrl: '',
  keyPrefix: '',
  privatePrefix: ''
})

const errorColumns = [{ title: '哪一条为什么没搬成', dataIndex: 'text', key: 'text' }]

const isOss = computed(() => form.storage === 'oss')

/**
 * PLAT-01：对象存储是否启用只看后端那份状态（`activeStorage`），读不到就 null、不出横幅。
 * 这句话只在落点是 local 时出现——已经是 oss 了再去说「未启用」就是把已经开了的人吓一跳。
 */
const objectStorageDisabledHint = computed(() => {
  if (!state.value || state.value.activeStorage !== 'local') return ''
  return '对象存储未启用：全站新素材现在写在本地磁盘（local），历史素材不受影响。'
    + '要启用：把上面「新素材写到哪儿」选成 oss、填全四项连接参数，先点「测试连接」通过再保存（保存后立即生效）。'
})

/** 四项连接参数齐了才谈得上测一次（缺项后端当「这次测试没发生」，不记失败） */
const TEST_FIELDS: Array<[keyof MediaStorageConfigForm, string]> = [
  ['endpoint', 'Endpoint（接入点）'],
  ['bucket', 'Bucket（桶名）'],
  ['accessKeyId', 'AccessKey ID'],
  ['accessKeySecret', 'AccessKey Secret']
]

const missingForTest = computed(() => TEST_FIELDS
  .filter(([key]) => !String(form[key] ?? '').trim())
  .map(([, label]) => label))

const canTest = computed(() => !!config.value && missingForTest.value.length === 0)

/**
 * 框里的连接参数与读到的那份不一样 = 换了一组参数，之前那次通过不再算数。
 *
 * 只比那七项连接参数，**故意不比写入目标**：选 local / oss 是这一屏要让人做的动作，
 * 而后端那次指纹（`connectionFingerprint`）里也不含 storage——两边口径必须一致，
 * 否则会出现「界面说没测过、后端说测过了」这种没人能核对的账。
 */
const formDirty = computed(() => {
  const stored = config.value
  if (!stored) return true
  const pairs: Array<[string | null, string | null]> = [
    [form.endpoint, stored.endpoint],
    [form.bucket, stored.bucket],
    [form.accessKeyId, stored.accessKeyId],
    [form.accessKeySecret, stored.accessKeySecret],
    [form.publicBaseUrl, stored.publicBaseUrl],
    [form.keyPrefix, stored.keyPrefix],
    [form.privatePrefix, stored.privatePrefix]
  ]
  return pairs.some(([current, original]) => (current ?? '').trim() !== (original ?? '').trim())
})

/** 后端记的那次通过 + 界面看见的这框内容 = 同一组参数，才允许把它设成全站写入目标 */
const testedAndUntouched = computed(() =>
  !!config.value && config.value.lastTestStatus === 'ok' && config.value.lastTestMatchesCurrent && !formDirty.value)

const canSave = computed(() => !!config.value && !(isOss.value && !testedAndUntouched.value))

const saveTitle = computed(() => isOss.value
  ? `把 ${form.bucket || '（桶名还没填）'} 设为全站新素材的落点？`
  : '保存这份配置？')

const lastTestType = computed(() => {
  const status = config.value?.lastTestStatus
  return status === 'ok' ? 'success' : status === 'failed' ? 'warning' : 'info'
})

const lastTestMessage = computed(() => {
  const stored = config.value
  if (!stored) return ''
  if (!stored.lastTestStatus) return '这组参数还没测过：先点「测试连接」，通过了才允许把写入目标设成 OSS。'
  const head = stored.lastTestStatus === 'ok' ? '上次测试通过' : '上次测试没通过'
  const when = stored.lastTestedAt ? `（${formatTime(stored.lastTestedAt)}）` : ''
  if (stored.lastTestStatus === 'ok' && !stored.lastTestMatchesCurrent) {
    // 这一句挡住的是「拿 A 桶测通、把参数改成 B 桶就存」：那个 ok 属于一套已经不存在的参数
    return `${head}${when}，但库里这份参数后来被改过，那次通过不再算数——请重测一次`
  }
  if (stored.lastTestStatus === 'ok' && formDirty.value) {
    return `${head}${when}，但你框里填的已经和测过的那组不一样了，保存前请重新测一次`
  }
  return `${head}${when}`
})

/** 迁移这道题：配了两种存储才谈得上「搬」，且后端得真拿得出可用后端 */
const hasSecondStorage = computed(() => (state.value?.availableStorages.length ?? 0) > 1)
const migratable = computed(() => !!state.value && state.value.usable && hasSecondStorage.value && state.value.pendingRows > 0)

const configSourceLabel = computed(() => {
  switch (state.value?.configSource) {
    case 'database': return '本页面存的那份（库里）'
    case 'database-unreadable': return '库里那份读不出来，暂时按 YAML / 环境变量在服务'
    case 'env': return 'YAML / 环境变量（界面上还没保存过配置）'
    default: return '后端没说'
  }
})

const blockedReason = computed(() => {
  if (!state.value) return '状态还没取到'
  if (state.value.note) return state.value.note
  if (!hasSecondStorage.value) return '没有可搬去的地方：OSS 后端还没建出来，请在上面的「存储配置」里填全四项并保存'
  if (state.value.activeStorage !== 'oss') return '写入目标还不是 OSS，现在点「搬」只会把文件从磁盘复制到磁盘，请在上面把写入目标存成 oss'
  return '库里已经没有没跟上的行了'
})

/** 顶部用量卡：只展示后端返回的行数，以及由总量与未跟上数换算出的分布比例 */
const activeStorageLabel = computed(() => {
  const active = state.value?.activeStorage
  if (active === 'oss') return '阿里云 OSS（oss）'
  if (active === 'local') return '本地磁盘（local）'
  return active || '未取到'
})

const caughtUpRows = computed(() => {
  const current = state.value
  if (!current) return 0
  return Math.max(0, Number(current.totalRows) - Number(current.pendingRows))
})

const pendingPercent = computed(() => {
  const current = state.value
  if (!current || current.totalRows <= 0) return 0
  return Math.min(100, Math.max(0, Math.round((current.pendingRows / current.totalRows) * 100)))
})

const caughtUpPercent = computed(() => {
  const current = state.value
  if (!current || current.totalRows <= 0) return 0
  return Math.max(0, 100 - pendingPercent.value)
})

/** 页头一句状态摘要：没取到状态就不摆任何数字，绝不把「我不知道」说成「0 行」 */
const pageSummary = computed(() => {
  if (statusError.value) return '存储状态没读上来'
  const current = state.value
  if (!current) return '正在读取存储状态…'
  const parts = [`新素材写到${activeStorageLabel.value}`]
  if (current.drained) parts.push('已经搬完')
  else parts.push(`还差 ${current.pendingRows} 行没跟上`)
  return parts.join(' · ')
})

const parsedTenantId = computed(() => {
  const raw: unknown = tenantId.value
  if (raw === undefined || raw === null || raw === '') return null
  const parsed = Number(raw)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
})

/** 选了就只能是合法的客户号：半截的值会让后端按「全平台」搬，那正是最怕的误操作 */
const tenantIdValid = computed(() => {
  const raw: unknown = tenantId.value
  if (raw === undefined || raw === null || raw === '') return true
  return parsedTenantId.value !== null
})
const canRun = computed(() => migratable.value && tenantIdValid.value)

const tenantDisplayName = computed(() => {
  const id = parsedTenantId.value
  if (!id) return ''
  return tenantOptions.value.find((option) => option.value === id)?.label || `客户 #${id}`
})

const confirmTitle = computed(() =>
  parsedTenantId.value
    ? `把客户「${tenantDisplayName.value}」的素材往 ${state.value?.activeStorage} 搬最多 ${limit.value} 行？`
    : `把全平台的素材往 ${state.value?.activeStorage} 搬最多 ${limit.value} 行？`)

/** 后端回的是 LocalDateTime 的序列化值，这里只做「看得顺一点」，不做时区换算 */
function formatTime(value: string | null): string {
  if (!value) return ''
  return value.replace('T', ' ').slice(0, 19)
}

function applyConfig(next: MediaStorageConfig | null) {
  config.value = next
  if (!next) return
  form.storage = next.storage ?? ''
  form.endpoint = next.endpoint ?? ''
  form.bucket = next.bucket ?? ''
  form.accessKeyId = next.accessKeyId ?? ''
  // 密钥读不回来，这一栏只会是那句占位；原样发回去 = 不改
  form.accessKeySecret = next.accessKeySecret ?? ''
  form.publicBaseUrl = next.publicBaseUrl ?? ''
  form.keyPrefix = next.keyPrefix ?? ''
  form.privatePrefix = next.privatePrefix ?? ''
  testResult.value = null
  testError.value = ''
  saveDone.value = ''
}

async function loadConfig() {
  loadingConfig.value = true
  configError.value = ''
  try {
    applyConfig(await mediaStorageApi.config())
  } catch (err) {
    // 读不到就不渲染表单：让一张空表单去 PUT，效果是把库里那份真配置清成空值
    configError.value = describeHttpError(err)
    config.value = null
  } finally {
    loadingConfig.value = false
  }
}

async function loadState() {
  loadingState.value = true
  statusError.value = ''
  try {
    state.value = await mediaStorageApi.status()
  } catch (err) {
    // 取不到就说取不到：把失败渲染成「还差 0 行」等于告诉超管全站已经搬完了
    statusError.value = describeHttpError(err)
    state.value = null
  } finally {
    loadingState.value = false
  }
}

async function runTest() {
  testing.value = true
  testError.value = ''
  testResult.value = null
  try {
    testResult.value = await mediaStorageApi.testConfig({ ...form })
    // 测的就是框里这组参数，所以后端记下的指纹与掩码要重新读一遍才知道
    await loadConfig()
  } catch (err) {
    testError.value = describeHttpError(err)
  } finally {
    testing.value = false
  }
}

async function save() {
  saving.value = true
  saveError.value = ''
  saveDone.value = ''
  try {
    applyConfig(await mediaStorageApi.saveConfig({ ...form }))
    saveDone.value = isOss.value
      ? '已保存，新素材从现在起写往 OSS。已有素材还各自留在原来的存储上，要继续就点下面的「搬一批」。'
      : '已保存。'
    await loadState()
  } catch (err) {
    saveError.value = describeHttpError(err)
  } finally {
    saving.value = false
  }
}

async function run() {
  running.value = true
  runError.value = ''
  try {
    report.value = await mediaStorageApi.migrateToOss({ tenantId: parsedTenantId.value, limit: limit.value })
    await loadState()
  } catch (err) {
    runError.value = describeHttpError(err)
  } finally {
    running.value = false
  }
}

onMounted(() => {
  // 三件事的口径与数据无关，挂载就说一句；同会话只说一次，全文靠页头问号复看
  const card = ROBOT_PAGE_CARDS['media.storage.intro']
  robot.announce(
    { key: 'media.storage.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true },
  )
  loadConfig()
  loadState()
  loadTenants()
})
</script>

<style scoped lang="less">
.media-storage {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  padding: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  :deep(.page-title) {
    margin-bottom: 0;
  }

  &__notice {
    margin: 0;
    border-radius: var(--ui-radius-tile);
  }

  &__grid {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(280px, 0.65fr);
    gap: var(--ui-gap);
    align-items: start;
  }

  &__row {
    margin-bottom: 10px;
  }

  &__form {
    margin-bottom: 4px;
  }

  &__secret-line {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__toolbar {
    margin-bottom: 12px;
  }

  &__report,
  &__errors {
    margin-top: 12px;
  }

  &__pending {
    color: var(--ui-orange-text);
  }

  &__hint {
    display: block;
    margin-left: 8px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__note {
    margin-top: 4px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  &__error-line {
    font-family: Consolas, Monaco, monospace;
    font-size: var(--ui-font-caption);
    white-space: pre-wrap;
  }

  &__loading {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__error-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin: 8px 0;
  }
}

/* 卡片头：标题 + 副标题在左，数量/操作在右 */
.card-head {
  display: flex;
  flex: 1;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  width: 100%;
  min-width: 0;

  &__titles {
    min-width: 0;
  }

  &__meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
  }

  &__actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
}

.card-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  letter-spacing: -0.015em;
}

.card-sub {
  margin: 3px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

.tone-chip {
  display: inline-flex;
  flex: none;
  align-items: center;
  height: 24px;
  padding: 0 9px;
  color: var(--ui-accent-text);
  font-size: var(--ui-font-micro);
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-accent-soft);
  border-radius: var(--ui-radius-pill);

  &--green {
    color: var(--ui-green-text);
    background: color-mix(in srgb, var(--ui-green-text) 12%, transparent);
  }

  &--orange {
    color: var(--ui-orange-text);
    background: color-mix(in srgb, var(--ui-orange-text) 12%, transparent);
  }
}

.meta-text {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: 1.45;
}

.ghost-btn {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: var(--ui-control-height-sm);
  padding: 0 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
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

/* 顶部用量卡 */
.usage-card {
  min-width: 0;
}

.usage-metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.usage-metric {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 11px 13px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  &__label {
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 1.4;
  }

  &__value {
    color: var(--ui-label);
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;

    em {
      color: var(--ui-label-3);
      font-size: var(--ui-font-caption);
      font-style: normal;
      font-weight: 400;
    }

    &.is-warn {
      color: var(--ui-orange-text);
    }
  }

  &__tag {
    color: var(--ui-green-text);
    font-size: var(--ui-font-caption);
    font-weight: 500;
    letter-spacing: 0;
  }

  &__note {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    line-height: 1.45;
  }
}

.usage-share {
  margin-top: 12px;
  padding: 11px 13px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  &__head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
  }

  &__title {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    font-weight: 600;
  }

  &__sum {
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    font-variant-numeric: tabular-nums;
  }
}

.usage-bar {
  display: flex;
  height: 8px;
  margin-top: 8px;
  overflow: hidden;
  background: var(--ui-fill);
  border-radius: var(--ui-radius-pill);
  transform-origin: left center;
  animation: usage-bar-grow 0.7s var(--ui-ease-spring) both;

  span {
    display: block;
    height: 100%;
  }

  &__done {
    background: var(--ui-accent);
  }

  &__pending {
    background: var(--ui-orange-text);
  }
}

@keyframes usage-bar-grow {
  from {
    opacity: 0.4;
    transform: scaleX(0);
  }

  to {
    opacity: 1;
    transform: scaleX(1);
  }
}

.usage-legend {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin-top: 8px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;

  &__item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  &__drained {
    color: var(--ui-green-text);
    font-weight: 600;
  }

  &__note {
    color: var(--ui-label-3);
  }
}

.legend-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ui-label-3);

  &--done {
    background: var(--ui-accent);
  }

  &--pending {
    background: var(--ui-orange-text);
  }
}

/* 存储明细卡 */
.detail-card,
.policy-card,
.config-card,
.migrate-card {
  min-width: 0;
}

.media-storage__state {
  :deep(.ant-descriptions-view) {
    border-color: var(--ui-hairline);
    border-radius: 12px;
    overflow: hidden;
  }

  :deep(.ant-descriptions-item-label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    background: var(--ui-surface-subtle);
  }

  :deep(.ant-descriptions-item-content) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
  }
}

/* 清理策略卡 */
.policy-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.policy-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  &__text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
}

.policy-label {
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  font-weight: 500;
}

.policy-desc {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
  line-height: 1.45;
}

.policy-value {
  flex: none;
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.ui-switch {
  position: relative;
  flex: none;
  width: 38px;
  height: 22px;
  padding: 0;
  background: var(--ui-fill-strong);
  border: 0;
  border-radius: var(--ui-radius-pill);
  opacity: 0.65;
  cursor: not-allowed;
  transition: background var(--ui-dur-fast) ease;

  &__knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 18px;
    height: 18px;
    background: var(--ui-surface);
    border-radius: 50%;
    box-shadow: 0 1px 3px rgba(31, 64, 120, 0.24);
    transition: transform var(--ui-dur-popover) var(--ui-ease-spring);
  }

  &[aria-checked='true'] {
    background: var(--ui-accent);
  }

  &[aria-checked='true'] .ui-switch__knob {
    transform: translateX(16px);
  }
}

.policy-fold {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--ui-hairline);

  &__trigger {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0;
    color: var(--ui-accent-text);
    font-family: inherit;
    font-size: var(--ui-font-caption);
    font-weight: 500;
    line-height: 1.4;
    background: transparent;
    border: 0;
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: 2px;
      border-radius: 4px;
    }
  }

  &__chev {
    display: inline-block;
    color: var(--ui-label-3);
    transition: transform var(--ui-dur-fast) ease;

    &.is-open {
      transform: rotate(180deg);
    }
  }

  &__body {
    margin-top: 8px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.6;

    p {
      margin: 0 0 6px;
    }

    p:last-child {
      margin-bottom: 0;
    }
  }
}

.policy-actions {
  display: flex;
  justify-content: flex-start;
  margin-top: 12px;
}

/* 配置卡：表单控件贴齐令牌 */
.config-card {
  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-input),
  :deep(.ant-input-affix-wrapper),
  :deep(.ant-select-selector),
  :deep(.ant-input-number),
  :deep(.ant-input-number-input) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-field);
  }

  :deep(.ant-input::placeholder),
  :deep(.ant-select-selection-placeholder),
  :deep(.ant-input-number-input::placeholder) {
    color: var(--ui-placeholder);
  }

  :deep(.ant-btn-default) {
    height: var(--ui-control-height-sm);
    padding: 0 10px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-btn);
    box-shadow: var(--ui-shadow-control);
  }

  :deep(.ant-btn-primary) {
    height: var(--ui-control-height-sm);
    padding: 0 12px;
    font-size: var(--ui-font-caption);
    background: var(--ui-accent-fill);
    border: 0;
    border-radius: var(--ui-radius-btn);
    box-shadow: 0 4px 12px rgba(0, 113, 236, 0.24);

    &:hover:not(:disabled) {
      background: var(--ui-accent-hover);
    }
  }
}

/* 迁移卡 */
.migrate-card {
  :deep(.admin-filter-bar) {
    margin-bottom: 12px;
  }

  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-btn-default) {
    height: var(--ui-control-height-sm);
    padding: 0 10px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-btn);
    box-shadow: var(--ui-shadow-control);
  }

  :deep(.ant-descriptions-view) {
    border-color: var(--ui-hairline);
    border-radius: 12px;
    overflow: hidden;
  }

  :deep(.ant-descriptions-item-label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    background: var(--ui-surface-subtle);
  }

  :deep(.ant-descriptions-item-content) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
  }
}

/* 抽屉内明细 */
.drawer-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.drawer-section {
  display: flex;
  flex-direction: column;
  gap: 6px;

  &__label {
    margin: 0 0 0 2px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    font-weight: 500;
  }
}

.drawer-list {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  overflow: hidden;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: 12px;
}

.drawer-item {
  display: grid;
  grid-template-columns: 136px minmax(0, 1fr);
  gap: 10px;
  padding: 8px 11px;

  & + & {
    border-top: 1px solid var(--ui-hairline);
  }

  dt {
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
    line-height: 1.5;
  }

  dd {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
    word-break: break-word;
  }
}

.drawer-errors {
  margin-top: 4px;
  padding: 10px 12px;
  background: color-mix(in srgb, var(--ui-orange-text) 7%, var(--ui-surface));
  border: 1px solid color-mix(in srgb, var(--ui-orange-text) 22%, transparent);
  border-radius: 12px;

  strong {
    color: var(--ui-orange-text);
    font-size: var(--ui-font-caption);
  }

  ul {
    margin: 6px 0 0;
    padding-left: 16px;
    color: var(--ui-label-2);
    font-family: Consolas, Monaco, monospace;
    font-size: var(--ui-font-micro);
    line-height: 1.6;
  }
}

.drawer-empty {
  margin: 0;
  padding: 12px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
  text-align: center;
  background: var(--ui-surface-subtle);
  border: 1px solid var(--ui-hairline);
  border-radius: 12px;
}

.sheet-text {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
}

@media (max-width: 1024px) {
  .media-storage__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 720px) {
  .usage-metrics {
    grid-template-columns: minmax(0, 1fr);
  }

  .drawer-item {
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .usage-bar,
  .ui-switch,
  .ui-switch__knob,
  .policy-fold__chev {
    animation: none;
    transition: none;
  }
}
</style>
