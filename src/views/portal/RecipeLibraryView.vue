<template>
  <PageShell
    class="recipe-library"
    :embedded="embedded"
    title="配方库"
    subtitle="配方 = 设计系统 + 页面蓝图 + 变量契约 + 素材许可；只引用骨架与皮肤，不复制渲染 layout。"
  >
    <template #actions>
      <a-button v-if="canManage" type="primary" @click="openCreate">新建配方</a-button>
      <a-button href="/showcase" target="_blank" rel="noopener">行业样板间</a-button>
      <a-button :loading="loading" :disabled="loading" @click="load">刷新</a-button>
    </template>

    <div class="recipe-library__toolbar">
      <a-input v-model:value="keyword" allow-clear class="recipe-library__search"
               placeholder="按配方名、recipeKey 或行业代码过滤" @press-enter="load" />
      <UiFilterPopover
        label="筛选"
        title="筛选配方"
        :active-count="activeFilterCount"
        @reset="resetFilters"
      >
        <a-form-item label="类别">
          <a-select v-model:value="category" :options="categoryOptions" allow-clear
                    placeholder="全部类别" style="width: 100%" @change="load" />
        </a-form-item>
        <a-form-item label="状态">
          <a-select v-model:value="status" :options="statusOptions" allow-clear
                    placeholder="全部状态" style="width: 100%" @change="load" />
        </a-form-item>
      </UiFilterPopover>
      <a-button :loading="loading" :disabled="loading" @click="load">查询</a-button>
      <span class="recipe-library__count">{{ loading ? '读取中…' : `共 ${recipes.length} 套配方` }}</span>
    </div>

    <a-alert v-if="loadError" type="error" show-icon class="recipe-library__notice" :message="loadError">
      <template #description>点右上「刷新」重试；如果提示的是权限，说明这个账号没有配方库的读口。</template>
    </a-alert>

    <UiCard padding="none" class="recipe-library__panel">
      <div class="recipe-library__table">
        <DataTable
          :data-source="recipes"
          :columns="columns"
          :loading="loading"
          :error="loadError"
          :retry="load"
          empty-line="还没有模板配方；新建入口走后续版本。"
          row-key="recipeKey"
          size="middle"
          :pagination="false"
          :scroll="{ x: 1360 }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'name'">
              <strong>{{ record.name }}</strong>
            </template>
            <template v-else-if="column.key === 'recipeKey'">
              {{ record.recipeKey }}
            </template>
            <template v-else-if="column.key === 'category'">
              {{ categoryLabel(record.category) }}
            </template>
            <template v-else-if="column.key === 'industryCode'">
              {{ record.industryCode || '—' }}
            </template>
            <template v-else-if="column.key === 'owners'">
              {{ ownerText(record) }}
            </template>
            <template v-else-if="column.key === 'styleCode'">
              {{ record.styleCode || '—' }}
            </template>
            <template v-else-if="column.key === 'skeletonKey'">
              {{ record.skeletonKey || '—' }}
            </template>
            <template v-else-if="column.key === 'status'">
              <a-tag :color="statusColor(record.status)">{{ statusLabel(record.status) }}</a-tag>
            </template>
            <template v-else-if="column.key === 'version'">
              v{{ record.version }}
            </template>
            <template v-else-if="column.key === 'updatedAt'">
              {{ formatDateTime(record.updatedAt) }}
            </template>
            <template v-else-if="column.key === 'actions'">
              <a-space size="4" wrap>
                <a-button size="small" @click="openDetail(record.recipeKey)">详情</a-button>
                <a-button size="small" :loading="validating && activeKey === record.recipeKey"
                          :disabled="validating" @click="validateFromList(record)">校验</a-button>
                <template v-if="canManage">
                  <a-button size="small" :disabled="record.status !== 'draft'"
                            :title="record.status !== 'draft' ? '只有草稿能编辑；已发布配方请克隆后再改' : ''"
                            @click="editFromList(record)">编辑</a-button>
                  <a-button size="small" @click="openClone(record)">克隆</a-button>
                  <a-button size="small" @click="openOwners(record)">负责人</a-button>
                  <a-button size="small" type="primary" ghost
                            :loading="publishing && activeKey === record.recipeKey"
                            :disabled="publishing" @click="publishFromList(record)">发布</a-button>
                  <a-button size="small" danger :loading="disabling && activeKey === record.recipeKey"
                            :disabled="record.status === 'disabled' || disabling"
                            @click="askDisable(record.recipeKey)">停用</a-button>
                </template>
              </a-space>
            </template>
          </template>
        </DataTable>
      </div>
    </UiCard>

    <a-drawer v-model:open="drawerOpen" placement="right" :width="760" :title="drawerTitle">
      <a-spin :spinning="detailLoading && !usageLoading && !versionLoading">
        <a-alert v-if="detailError" type="error" show-icon class="recipe-library__notice" :message="detailError" />

        <template v-else-if="detail">
          <div class="recipe-library__meta">
            <div class="recipe-library__meta-item"><span>recipeKey</span><b>{{ detail.recipeKey }}</b></div>
            <div class="recipe-library__meta-item"><span>类别</span><b>{{ categoryLabel(detail.category) }}</b></div>
            <div class="recipe-library__meta-item">
              <span>状态</span>
              <a-tag :color="statusColor(detail.status)">{{ statusLabel(detail.status) }}</a-tag>
            </div>
            <div class="recipe-library__meta-item"><span>版本</span><b>v{{ detail.version }}</b></div>
            <div class="recipe-library__meta-item"><span>行业</span><b>{{ detail.industryCode || '—' }}</b></div>
            <div class="recipe-library__meta-item"><span>负责人</span><b>{{ ownerText(detail) }}</b></div>
            <div class="recipe-library__meta-item"><span>风格</span><b>{{ detail.styleCode || '—' }}</b></div>
            <div class="recipe-library__meta-item"><span>骨架</span><b>{{ detail.skeletonKey || '—' }}</b></div>
            <div class="recipe-library__meta-item"><span>对外展示</span><b>{{ publicVisibleLabel(detail.publicVisible) }}</b></div>
            <div class="recipe-library__meta-item"><span>素材许可</span><b>{{ licenseLabel(detail.licenseCode) }}</b></div>
            <div class="recipe-library__meta-item"><span>审核人</span><b>{{ detail.approvedBy || '—' }}</b></div>
            <div class="recipe-library__meta-item"><span>审核时间</span><b>{{ formatDateTime(detail.approvedAt) }}</b></div>
            <div class="recipe-library__meta-item"><span>创建时间</span><b>{{ formatDateTime(detail.createdAt) }}</b></div>
            <div class="recipe-library__meta-item"><span>更新时间</span><b>{{ formatDateTime(detail.updatedAt) }}</b></div>
            <div class="recipe-library__meta-item recipe-library__meta-wide">
              <span>署名文案</span><b>{{ detail.attributionText || '—' }}</b>
            </div>
          </div>

          <a-alert v-if="!canManage" type="warning" show-icon class="recipe-library__notice"
                   message="这个账号没有 portal:recipe:manage，只能查看与校验，不能发布或停用" />

          <a-space class="recipe-library__ops" wrap>
            <a-button :loading="validating" :disabled="validating" @click="runValidation">校验</a-button>
            <template v-if="canManage">
              <a-button :disabled="detail.status !== 'draft'"
                        :title="detail.status !== 'draft' ? '只有草稿能编辑；已发布配方请克隆后再改' : ''"
                        @click="openEdit()">编辑</a-button>
              <a-button @click="openClone(detail)">克隆</a-button>
              <a-button @click="openOwners(detail)">负责人</a-button>
              <a-button @click="openLicenses(detail)">许可台账</a-button>
              <a-button type="primary" :loading="publishing" :disabled="!canPublish" @click="publishActive">
                发布
              </a-button>
              <a-button danger :loading="disabling" :disabled="!canDisable"
                        @click="askDisable(detail.recipeKey)">停用</a-button>
            </template>
          </a-space>
          <p v-if="canManage && detail.status !== 'draft'" class="recipe-library__muted">
            只有草稿能编辑；已发布/已停用配方请先克隆成新草稿再改，避免建站中途读到半套配置。
          </p>

          <a-alert v-if="validationError" type="error" show-icon class="recipe-library__notice"
                   :message="validationError" />
          <a-alert v-else-if="validation" :type="validation.ok ? 'success' : 'error'" show-icon
                   class="recipe-library__notice"
                   :message="validation.ok ? '校验通过，可以发布' : '校验没通过，发布已经拦下：'" />
          <ul v-if="validation && !validation.ok && validation.errors.length" class="recipe-library__errors">
            <li v-for="(line, index) in validation.errors" :key="`${index}-${line}`">{{ line }}</li>
          </ul>
          <p v-else-if="validation && !validation.ok" class="recipe-library__muted">
            后端只回了「不通过」，没有逐条原因。
          </p>

          <a-collapse class="recipe-library__json" :bordered="false">
            <a-collapse-panel key="design" header="设计系统（designSystemJson）">
              <pre class="recipe-library__json-body">{{ prettyJson(detail.designSystemJson) }}</pre>
            </a-collapse-panel>
            <a-collapse-panel key="blueprint" header="页面蓝图（pageBlueprintJson）">
              <pre class="recipe-library__json-body">{{ prettyJson(detail.pageBlueprintJson) }}</pre>
            </a-collapse-panel>
            <a-collapse-panel key="variables" header="变量契约（variablesSchemaJson）">
              <pre class="recipe-library__json-body">{{ prettyJson(detail.variablesSchemaJson) }}</pre>
            </a-collapse-panel>
          </a-collapse>

          <h4 class="recipe-library__section-title">使用记录</h4>
          <DataTable
            :data-source="usageRows"
            :columns="usageColumns"
            :loading="usageLoading"
            :error="usageError"
            :retry="loadUsage"
            row-key="id"
            size="small"
            :pagination="false"
            :scroll="{ x: 920 }"
            empty-line="这套配方还没有使用记录。"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'stage'">
                <a-tag :color="stageColor(record.stage)">{{ stageLabel(record.stage) }}</a-tag>
              </template>
              <template v-else-if="column.key === 'briefId'">
                {{ idText(record.briefId) }}
              </template>
              <template v-else-if="column.key === 'siteId'">
                {{ idText(record.siteId) }}
              </template>
              <template v-else-if="column.key === 'aiTokens'">
                {{ numberText(record.aiTokens) }}
              </template>
              <template v-else-if="column.key === 'passed'">
                <a-tag :color="passedColor(record.passed)">{{ passedLabel(record.passed) }}</a-tag>
              </template>
              <template v-else-if="column.key === 'revisionRounds'">
                {{ numberText(record.revisionRounds) }}
              </template>
              <template v-else-if="column.key === 'rating'">
                <!-- b4 人工抽检：只有已交付记录能评；没有 manage 码的人只读 -->
                <div v-if="record.stage === 'delivered' && canManage" class="recipe-library__rating">
                  <a-rate :value="record.rating || 0" :disabled="ratingSaving === record.id"
                          @change="onRatingChange(record, $event)" />
                  <a-button v-if="record.rating != null" type="link" size="small"
                            :loading="ratingSaving === record.id" :disabled="ratingSaving === record.id"
                            @click="submitRating(record, null)">撤销</a-button>
                </div>
                <span v-else>{{ ratingText(record.rating) }}</span>
              </template>
              <template v-else-if="column.key === 'createdAt'">
                {{ formatDateTime(record.createdAt) }}
              </template>
            </template>
          </DataTable>

          <h4 class="recipe-library__section-title">版本记录（发布快照）</h4>
          <DataTable
            :data-source="versionRows"
            :columns="versionColumns"
            :loading="versionLoading"
            :error="versionError"
            :retry="loadVersions"
            row-key="id"
            size="small"
            :pagination="false"
            :scroll="{ x: 680 }"
            empty-line="还没有发布快照；发布成功那一次会自动写一份。"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'version'">
                <strong>v{{ record.version }}</strong>
              </template>
              <template v-else-if="column.key === 'changeNote'">
                {{ record.changeNote || '—' }}
              </template>
              <template v-else-if="column.key === 'createdBy'">
                {{ record.createdBy || '—' }}
              </template>
              <template v-else-if="column.key === 'createdAt'">
                {{ formatDateTime(record.createdAt) }}
              </template>
              <template v-else-if="column.key === 'actions'">
                <a-popconfirm
                  title="回滚会把这版快照恢复成草稿（当前版本 +1）；线上已发布配方会变回草稿，需要重新发布。确认回滚？"
                  :disabled="!canManage" @confirm="rollbackTo(record.version)">
                  <a-button size="small" danger :disabled="!canManage"
                            :loading="rollingBack">回滚到草稿</a-button>
                </a-popconfirm>
              </template>
            </template>
          </DataTable>
        </template>
      </a-spin>
    </a-drawer>

    <UiDrawer v-model:open="formOpen" :title="formMode === 'create' ? '新建模板配方' : '编辑模板配方'"
              :subtitle="formMode === 'create' ? '配方 = 设计系统 + 页面蓝图 + 变量契约 + 素材许可' : form.recipeKey"
              :width="440">
      <a-alert v-if="formMode === 'edit'" type="info" show-icon class="recipe-library__notice"
               message="编辑保存后配方仍是草稿并让版本 +1；要上线再单独点「发布」。" />
      <a-form layout="vertical" class="recipe-library__form">
        <a-form-item label="recipeKey" required>
          <a-input v-model:value="form.recipeKey" :disabled="formMode === 'edit'"
                   placeholder="如 dental-clinic-v1" />
        </a-form-item>
        <a-form-item label="配方名" required>
          <a-input v-model:value="form.name" placeholder="如 信任型牙科诊所" />
        </a-form-item>
        <a-form-item label="类别" required>
          <a-select v-model:value="form.category" :options="categoryOptions" style="width: 100%" />
        </a-form-item>
        <a-form-item label="行业代码">
          <a-input v-model:value="form.industryCode" placeholder="如 dental" />
        </a-form-item>
        <a-form-item label="风格代码">
          <a-input v-model:value="form.styleCode" placeholder="如 trust" />
        </a-form-item>
        <a-form-item label="骨架 key" required>
          <a-input v-model:value="form.skeletonKey" placeholder="如 dental-trust" />
        </a-form-item>
        <a-form-item label="皮肤预设">
          <a-select
            v-model:value="form.themePresetId"
            style="width: 100%"
            placeholder="选择皮肤预设（可不选）"
            allow-clear
            show-search
            option-filter-prop="label"
            :options="themePresetOptions"
          />
        </a-form-item>
        <a-form-item label="负责人 · 产品">
          <a-input v-model:value="form.ownerProduct" />
        </a-form-item>
        <a-form-item label="负责人 · 设计">
          <a-input v-model:value="form.ownerDesign" />
        </a-form-item>
        <a-form-item label="负责人 · 前端">
          <a-input v-model:value="form.ownerFrontend" />
        </a-form-item>
        <a-form-item label="素材许可">
          <a-select v-model:value="form.licenseCode" :options="licenseOptions" style="width: 100%" />
        </a-form-item>
        <a-form-item label="对外展示">
          <a-switch v-model:checked="form.publicVisible"
                    checked-children="对外" un-checked-children="仅平台" />
        </a-form-item>
        <a-form-item label="署名文案">
          <a-input v-model:value="form.attributionText" />
        </a-form-item>
        <a-form-item label="设计系统（designSystemJson）" required>
          <a-textarea v-model:value="form.designSystemJson" :rows="8" class="recipe-library__code"
                      placeholder="颜色 / 字体 / 间距 / 圆角 / 动效 / 影像 / 语气" />
        </a-form-item>
        <a-form-item label="页面蓝图（pageBlueprintJson）" required>
          <a-textarea v-model:value="form.pageBlueprintJson" :rows="5" class="recipe-library__code" />
        </a-form-item>
        <a-form-item label="变量契约（variablesSchemaJson）" required>
          <a-textarea v-model:value="form.variablesSchemaJson" :rows="5" class="recipe-library__code" />
        </a-form-item>
        <a-form-item label="提示绑定（promptBindingJson）">
          <a-textarea v-model:value="form.promptBindingJson" :rows="3" class="recipe-library__code" />
        </a-form-item>
        <a-form-item label="素材清单（assetManifestJson）">
          <a-textarea v-model:value="form.assetManifestJson" :rows="3" class="recipe-library__code"
                      placeholder='{"items":[]}' />
        </a-form-item>
      </a-form>
      <template #footer>
        <a-button :disabled="saving" @click="formOpen = false">取消</a-button>
        <a-button type="primary" :loading="saving" :disabled="saving" @click="submitForm">保存</a-button>
      </template>
    </UiDrawer>

    <UiDrawer v-model:open="cloneOpen" title="克隆配方" subtitle="克隆成新草稿；线上原配方不动" :width="440">
      <a-alert type="info" show-icon class="recipe-library__notice"
               message="克隆会复制全部配置与素材许可台账，落成新草稿；线上原配方不动。" />
      <a-form layout="vertical">
        <a-form-item label="原配方">
          <b>{{ cloneSourceName }}</b>
          <span class="recipe-library__muted">（{{ cloneSource }}）</span>
        </a-form-item>
        <a-form-item label="新 recipeKey" required>
          <a-input v-model:value="cloneForm.recipeKey" placeholder="如 dental-clinic-v2" />
        </a-form-item>
        <a-form-item label="新配方名">
          <a-input v-model:value="cloneForm.name" placeholder="留空用「原名 · 副本」" />
        </a-form-item>
      </a-form>
      <template #footer>
        <a-button :disabled="saving" @click="cloneOpen = false">取消</a-button>
        <a-button type="primary" :loading="saving" :disabled="saving" @click="submitClone">克隆成草稿</a-button>
      </template>
    </UiDrawer>

    <UiDrawer v-model:open="ownerOpen" title="负责人" subtitle="只记归属，不改配方内容" :width="440">
      <a-alert type="info" show-icon class="recipe-library__notice"
               message="负责人只记归属，不改配方内容，也不会让版本 +1；留空表示这项还没指定人。" />
      <a-form layout="vertical">
        <a-form-item label="产品负责人">
          <a-input v-model:value="ownerForm.ownerProduct" />
        </a-form-item>
        <a-form-item label="设计负责人">
          <a-input v-model:value="ownerForm.ownerDesign" />
        </a-form-item>
        <a-form-item label="前端负责人">
          <a-input v-model:value="ownerForm.ownerFrontend" />
        </a-form-item>
      </a-form>
      <template #footer>
        <a-button :disabled="saving" @click="ownerOpen = false">取消</a-button>
        <a-button type="primary" :loading="saving" :disabled="saving" @click="submitOwners">保存负责人</a-button>
      </template>
    </UiDrawer>

    <UiDrawer v-model:open="licenseOpen" title="素材许可台账" subtitle="发布闸门逐项核对" :width="720">
      <a-alert type="info" show-icon class="recipe-library__notice"
               message="发布闸门逐项核对：素材清单里的每个 assetCode 都要在这里有 enabled 且 self/authorized/customer 的记录；客户素材没有来源会自动记成 blocked。" />
      <a-spin :spinning="licenseLoading">
        <a-alert v-if="licenseError" type="error" show-icon class="recipe-library__notice"
                 :message="licenseError" />
        <div v-if="!licenseLoading && !licenseRows.length" class="recipe-library__muted">
          台账还是空的；这套配方暂时没有登记素材。
        </div>
        <div v-for="(row, index) in licenseRows" :key="row._uid" class="recipe-library__license-card">
          <a-row :gutter="8">
            <a-col :span="8">
              <a-form-item label="assetCode" required>
                <a-input v-model:value="row.assetCode" placeholder="与素材清单一致" />
              </a-form-item>
            </a-col>
            <a-col :span="8">
              <a-form-item label="素材名">
                <a-input v-model:value="row.assetName" />
              </a-form-item>
            </a-col>
            <a-col :span="8">
              <a-form-item label="类型">
                <a-select v-model:value="row.assetType" :options="assetTypeOptions" style="width: 100%" />
              </a-form-item>
            </a-col>
          </a-row>
          <a-row :gutter="8">
            <a-col :span="8">
              <a-form-item label="许可">
                <a-select v-model:value="row.licenseCode" :options="licenseOptions" style="width: 100%" />
              </a-form-item>
            </a-col>
            <a-col :span="8">
              <a-form-item label="状态">
                <a-select v-model:value="row.status" :options="licenseStatusOptions" style="width: 100%" />
              </a-form-item>
            </a-col>
            <a-col :span="8">
              <a-form-item label="署名文案">
                <a-input v-model:value="row.attributionText" />
              </a-form-item>
            </a-col>
          </a-row>
          <a-row :gutter="8">
            <a-col :span="12">
              <a-form-item label="来源 URL">
                <a-input v-model:value="row.sourceUrl" placeholder="客户素材必填，否则按 blocked 记" />
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="证据 URL">
                <a-input v-model:value="row.proofUrl" placeholder="授权邮件/合同/购买记录的链接" />
              </a-form-item>
            </a-col>
          </a-row>
          <div class="recipe-library__license-footer">
            <a-button size="small" danger @click="removeLicenseRow(index)">删掉这条</a-button>
          </div>
        </div>
        <a-button type="dashed" block class="recipe-library__license-add" @click="addLicenseRow">
          新增一条素材
        </a-button>
      </a-spin>
      <template #footer>
        <a-button :disabled="saving" @click="licenseOpen = false">取消</a-button>
        <a-button type="primary" :loading="saving" :disabled="saving" @click="submitLicenses">保存台账</a-button>
      </template>
    </UiDrawer>

    <UiSheet
      v-model:open="disableSheetOpen"
      title="确认停用配方"
      confirm-text="停用"
      cancel-text="取消"
      :loading="disabling"
      @confirm="confirmDisable"
    >
      <p class="recipe-library__sheet-text">
        停用后新站点选不到这套配方；已按它建出来的站点不动。确认停用？
      </p>
      <p class="recipe-library__muted">{{ disableTarget }}</p>
    </UiSheet>
  </PageShell>
</template>

<script setup lang="ts">
defineProps<{ embedded?: boolean }>()
import { computed, onMounted, ref } from 'vue'
import message from 'ant-design-vue/es/message'
import PageShell from '../../components/PageShell.vue'
import DataTable from '../../components/DataTable.vue'
import { UiCard, UiDrawer, UiFilterPopover, UiSheet } from '../../components/ui'
import {
  recipesApi,
  type RecipeAssetLicense,
  type RecipeDetail,
  type RecipeForm,
  type RecipeSummary,
  type RecipeUsageRow,
  type RecipeValidation,
  type RecipeVersionRow
} from '../../api/recipes'
import { formatDateTime } from '../../utils/format'
import { themePresetsApi } from '../../api/themePresets'
import { createSubmitGuard } from '../../utils/submitGuard'
import { useAuthStore } from '../../stores/auth'

/**
 * 配方库（SPEC-T T-07 / b3 的前端落点）。
 *
 * 四条纪律：
 * 1. 只有草稿能编辑：已发布/已停用配方要么先克隆成新草稿，要么先回滚成草稿再改；
 * 2. 「发布」前必须先校验：校验没过（或没取到结果）时一发 publish 都不发，错误逐条摆出来；
 * 3. 素材许可台账整表替换，发布闸门按 assetCode 逐项核对，缺一条就挡发布；
 * 4. 界面上写死的中文只有「状态/类别/阶段/许可」这几个展示词，配方数据本身全部来自接口。
 */

const auth = useAuthStore()

/** 写口与后端 TemplateRecipeController 的写权限码同一条；读口由路由守卫挡 */
const canManage = computed(() => auth.hasPermission('portal:recipe:manage'))

const categoryOptions = [
  { value: 'industry', label: '行业' },
  { value: 'style', label: '风格' },
  { value: 'scene', label: '场景' }
]

const statusOptions = [
  { value: 'draft', label: '草稿' },
  { value: 'published', label: '已发布' },
  { value: 'disabled', label: '已停用' }
]

const licenseOptions = [
  { value: 'self', label: '自有素材（self）' },
  { value: 'authorized', label: '已授权（authorized）' },
  { value: 'customer', label: '客户授权（customer）' },
  { value: 'reference_only', label: '仅参考（reference_only）' }
]

const assetTypeOptions = [
  { value: 'image', label: '图片' },
  { value: 'video', label: '视频' },
  { value: 'font', label: '字体' },
  { value: 'icon', label: '图标' },
  { value: 'other', label: '其他' }
]

const licenseStatusOptions = [
  { value: 'enabled', label: 'enabled（可交付）' },
  { value: 'blocked', label: 'blocked（停止交付）' }
]

const columns = [
  { title: '配方名', dataIndex: 'name', key: 'name' },
  { title: 'recipeKey', dataIndex: 'recipeKey', key: 'recipeKey' },
  { title: '类别', key: 'category' },
  { title: '行业', key: 'industryCode' },
  { title: '负责人', key: 'owners' },
  { title: '风格', key: 'styleCode' },
  { title: '骨架', key: 'skeletonKey' },
  { title: '状态', key: 'status' },
  { title: '版本', key: 'version' },
  { title: '更新时间', key: 'updatedAt' },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 300 }
]

const usageColumns = [
  { title: '阶段', key: 'stage' },
  { title: '需求单', key: 'briefId' },
  { title: '站点', key: 'siteId' },
  { title: 'AI Token', key: 'aiTokens' },
  { title: '是否通过', key: 'passed' },
  { title: '返工轮次', key: 'revisionRounds' },
  { title: '抽检评分', key: 'rating' },
  { title: '记录时间', key: 'createdAt' }
]

const versionColumns = [
  { title: '版本', key: 'version' },
  { title: '变更说明', key: 'changeNote' },
  { title: '操作人', key: 'createdBy' },
  { title: '快照时间', key: 'createdAt' },
  { title: '操作', key: 'actions', fixed: 'right' as const, width: 140 }
]

const loading = ref(false)
const loadError = ref('')
const recipes = ref<RecipeSummary[]>([])
const category = ref<string | undefined>(undefined)
const status = ref<string | undefined>(undefined)
const keyword = ref('')

const activeFilterCount = computed(() => (category.value ? 1 : 0) + (status.value ? 1 : 0))

/** 停用确认 Sheet：列表行与抽屉里都先弹这一张，确认后才发 disable */
const disableSheetOpen = ref(false)
const disableTarget = ref('')

function askDisable(recipeKey: string) {
  if (!canManage.value || !recipeKey) return
  disableTarget.value = recipeKey
  disableSheetOpen.value = true
}

async function confirmDisable() {
  const recipeKey = disableTarget.value
  disableSheetOpen.value = false
  if (recipeKey) await disableRecipe(recipeKey)
}

const drawerOpen = ref(false)
const activeKey = ref('')
const detail = ref<RecipeDetail | null>(null)
const detailLoading = ref(false)
const detailError = ref('')

const usageRows = ref<RecipeUsageRow[]>([])
const usageLoading = ref(false)
const usageError = ref('')
/** 正在保存评分的那一行 usageId；同一时刻只发一发，其余行先禁用 */
const ratingSaving = ref<number | null>(null)

const validation = ref<RecipeValidation | null>(null)
const validating = ref(false)
const validationError = ref('')

const versionRows = ref<RecipeVersionRow[]>([])
const versionLoading = ref(false)
const versionError = ref('')
const rollingBack = ref(false)

/** 所有写口共用一条保存态：一次只开一个弹窗，互斥反而省得防重复提交 */
const saving = ref(false)

const formOpen = ref(false)
const formMode = ref<'create' | 'edit'>('create')
const form = ref<RecipeForm>(emptyForm())
const themePresetOptions = ref<Array<{ label: string; value: number }>>([])

/** 皮肤预设从清单里选，不再让人填数字 ID */
async function loadThemePresets() {
  try {
    const list = await themePresetsApi.list()
    themePresetOptions.value = (list || []).map(preset => ({
      value: preset.id,
      label: preset.name ? `${preset.name}（#${preset.id}）` : `皮肤预设 #${preset.id}`
    }))
  } catch {
    themePresetOptions.value = []
  }
}

const cloneOpen = ref(false)
const cloneSource = ref('')
const cloneSourceName = ref('')
const cloneForm = ref({ recipeKey: '', name: '' })

const ownerOpen = ref(false)
const ownerTarget = ref('')
const ownerForm = ref({ ownerProduct: '', ownerDesign: '', ownerFrontend: '' })

/** 许可台账行带一个客户端 _uid，只用于 v-for 的 key；提交前会剥掉 */
interface LicenseDraft extends RecipeAssetLicense {
  _uid: number
}

const licenseOpen = ref(false)
const licenseTarget = ref('')
const licenseRows = ref<LicenseDraft[]>([])
const licenseLoading = ref(false)
const licenseError = ref('')
let licenseUid = 0

const { pending: publishing, run: runPublish } = createSubmitGuard()
const { pending: disabling, run: runDisable } = createSubmitGuard()

const drawerTitle = computed(() => {
  const name = detail.value?.name
    || recipes.value.find(item => item.recipeKey === activeKey.value)?.name
  return name ? `模板配方「${name}」` : '模板配方详情'
})

/** 校验没过时按钮直接按不下去；没校验过时允许点，点了先校验再决定发不发 */
const canPublish = computed(() => canManage.value && !!detail.value
  && !publishing.value && !validating.value
  && !(validation.value && !validation.value.ok))

const canDisable = computed(() => canManage.value && !!detail.value
  && detail.value.status !== 'disabled' && !disabling.value)

/**
 * 负责人三项拼成一行（SPEC-T b2）：空项不占位；三项都空时显示「—」，
 * 不拿「未分配」这种界面自己造的状态词糊过去。
 */
function ownerText(row: {
  ownerProduct?: string | null
  ownerDesign?: string | null
  ownerFrontend?: string | null
}): string {
  const parts: string[] = []
  if (row.ownerProduct) parts.push(`产品 ${row.ownerProduct}`)
  if (row.ownerDesign) parts.push(`设计 ${row.ownerDesign}`)
  if (row.ownerFrontend) parts.push(`前端 ${row.ownerFrontend}`)
  return parts.length ? parts.join(' · ') : '—'
}

function categoryLabel(value: string | null | undefined): string {
  if (!value) return '—'
  return categoryOptions.find(option => option.value === value)?.label || value
}

function statusLabel(value: string | null | undefined): string {
  if (!value) return '—'
  return statusOptions.find(option => option.value === value)?.label || value
}

/** 状态片只挑色不挑字：草稿=橙、已发布=绿、已停用=灰 */
function statusColor(value: string | null | undefined): string {
  if (value === 'published') return 'green'
  if (value === 'draft') return 'orange'
  return 'default'
}

function publicVisibleLabel(value: boolean | null | undefined): string {
  if (value === true) return '是对外展示'
  if (value === false) return '只在平台内'
  return '—'
}

/** 许可显示成「中文（原文码）」：人读得懂，同时能对上后端那条 licenseCode */
function licenseLabel(value: string | null | undefined): string {
  if (!value) return '—'
  const labels: Record<string, string> = {
    self: '自有素材',
    authorized: '已授权',
    customer: '客户授权',
    reference_only: '仅参考'
  }
  return `${labels[value] || value}（${value}）`
}

function stageLabel(value: string | null | undefined): string {
  if (!value) return '—'
  const labels: Record<string, string> = {
    generated: '生成',
    selected: '选定',
    delivered: '交付'
  }
  return labels[value] || value
}

function stageColor(value: string | null | undefined): string {
  if (value === 'selected') return 'green'
  if (value === 'delivered') return 'purple'
  if (value === 'generated') return 'blue'
  return 'default'
}

function passedLabel(value: boolean | null | undefined): string {
  if (value === true) return '通过'
  if (value === false) return '未通过'
  return '未记录'
}

function passedColor(value: boolean | null | undefined): string {
  if (value === true) return 'green'
  if (value === false) return 'red'
  return 'default'
}

function idText(value: number | null | undefined): string {
  return value == null ? '—' : `#${value}`
}

function numberText(value: number | null | undefined): string {
  return value == null ? '—' : Number(value).toLocaleString('zh-CN')
}

function ratingText(value: number | null | undefined): string {
  return value == null ? '—' : `${value} 分`
}

/** a-rate 清空时回 0；0 统一换算成 null（撤销评分），不把 0 分写进库 */
function onRatingChange(record: RecipeUsageRow, value: number | undefined) {
  void submitRating(record, value && value > 0 ? value : null)
}

/**
 * 保存人工抽检分（SPEC-T b4）：只有 delivered 行能评，传 null 撤销。
 * 无论成败都重取一次使用记录——评分以服务端那一行为准，控件不被本地值带偏。
 */
async function submitRating(record: RecipeUsageRow, rating: number | null) {
  if (!canManage.value || record.stage !== 'delivered') return
  if (rating === record.rating) return
  ratingSaving.value = record.id
  try {
    await recipesApi.rateUsage(record.id, rating)
    message.success(rating == null ? '已撤销抽检评分' : `已记 ${rating} 分`)
  } catch (error: any) {
    message.error(error?.message || '评分保存失败')
  } finally {
    ratingSaving.value = null
    await loadUsage()
  }
}

/**
 * 格式化 JSON 只负责缩进：解析不了就把原文摆出来，
 * 不把脏数据说成「空」，也不在这里替后端修一遍。
 */
function prettyJson(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return '（空）'
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    recipes.value = (await recipesApi.list({
      category: category.value,
      status: status.value,
      keyword: keyword.value.trim() || undefined
    })) || []
  } catch (error: any) {
    loadError.value = error?.message || '配方库加载失败'
  } finally {
    loading.value = false
  }
}

function resetFilters() {
  category.value = undefined
  status.value = undefined
  keyword.value = ''
  load()
}

async function loadUsage() {
  const recipeKey = activeKey.value
  if (!recipeKey) return
  usageLoading.value = true
  usageError.value = ''
  try {
    usageRows.value = (await recipesApi.usage(recipeKey)) || []
  } catch (error: any) {
    usageError.value = error?.message || '使用记录读取失败'
  } finally {
    usageLoading.value = false
  }
}

async function loadVersions() {
  const recipeKey = activeKey.value
  if (!recipeKey) return
  versionLoading.value = true
  versionError.value = ''
  try {
    versionRows.value = (await recipesApi.versions(recipeKey)) || []
  } catch (error: any) {
    versionError.value = error?.message || '版本记录读取失败'
  } finally {
    versionLoading.value = false
  }
}

async function refreshDetail(recipeKey: string) {
  if (activeKey.value !== recipeKey) return
  try {
    detail.value = await recipesApi.detail(recipeKey)
    detailError.value = ''
  } catch (error: any) {
    detailError.value = error?.message || '配方详情刷新失败'
  }
}

/** 详情抽屉：一次把详情与使用记录都取回来；校验结果不继承上一次（换了配方就是另一件事） */
async function openDetail(recipeKey: string) {
  activeKey.value = recipeKey
  drawerOpen.value = true
  detail.value = null
  detailError.value = ''
  detailLoading.value = true
  usageRows.value = []
  usageError.value = ''
  versionRows.value = []
  versionError.value = ''
  validation.value = null
  validationError.value = ''
  try {
    detail.value = await recipesApi.detail(recipeKey)
  } catch (error: any) {
    detailError.value = error?.message || '配方详情读取失败'
  } finally {
    detailLoading.value = false
  }
  await loadUsage()
  await loadVersions()
}

/** 只发校验那一口：结果写进抽屉的校验区，失败时由按钮与发布动作一起拦住 */
async function fetchValidation(recipeKey: string): Promise<RecipeValidation | null> {
  validating.value = true
  validationError.value = ''
  try {
    const result = await recipesApi.validation(recipeKey)
    validation.value = result
    return result
  } catch (error: any) {
    validation.value = null
    validationError.value = error?.message || '校验请求没成功'
    return null
  } finally {
    validating.value = false
  }
}

async function runValidation() {
  if (!activeKey.value) return
  await fetchValidation(activeKey.value)
}

/** 列表行的「校验」：先开抽屉，再把错误逐条摆到人眼前 */
async function validateFromList(recipe: RecipeSummary) {
  await openDetail(recipe.recipeKey)
  await runValidation()
}

/**
 * 发布（抽屉与列表都走这一条）：先校验，不通过就只提示、绝不发 publish。
 * 通过之后才真的发那一发，并重取列表与详情，状态以接口回来那一行为准。
 */
async function publishActive() {
  const recipeKey = activeKey.value
  if (!recipeKey || !canManage.value) return
  const result = await fetchValidation(recipeKey)
  if (!result?.ok) {
    message.error(result ? '校验没通过，发布已经拦下' : '校验没取到结果，发布已经拦下')
    return
  }
  await runPublish(async () => {
    const updated = await recipesApi.publish(recipeKey)
    message.success(`配方「${updated?.name || recipeKey}」已发布`)
    validation.value = null
    await load()
    await refreshDetail(recipeKey)
  })
}

/** 列表行的「发布」：先开抽屉让人看见校验结论，再走同一条发布流程 */
async function publishFromList(recipe: RecipeSummary) {
  if (!canManage.value) return
  await openDetail(recipe.recipeKey)
  await publishActive()
}

async function disableRecipe(recipeKey: string) {
  if (!canManage.value || !recipeKey) return
  await runDisable(async () => {
    const updated = await recipesApi.disable(recipeKey)
    message.success(`配方「${updated?.name || recipeKey}」已停用`)
    validation.value = null
    await load()
    if (activeKey.value === recipeKey) {
      await refreshDetail(recipeKey)
    }
  })
}

function emptyForm(): RecipeForm {
  return {
    recipeKey: '',
    name: '',
    category: 'industry',
    industryCode: '',
    ownerProduct: '',
    ownerDesign: '',
    ownerFrontend: '',
    styleCode: '',
    skeletonKey: '',
    themePresetId: null,
    designSystemJson: '',
    pageBlueprintJson: '',
    variablesSchemaJson: '',
    promptBindingJson: '',
    assetManifestJson: '',
    licenseCode: 'self',
    attributionText: '',
    publicVisible: false
  }
}

function openCreate() {
  if (!canManage.value) return
  formMode.value = 'create'
  form.value = emptyForm()
  formOpen.value = true
}

function openEditFor(row: RecipeDetail) {
  if (!canManage.value) return
  if (row.status !== 'draft') {
    message.warning('只有草稿能编辑；已发布/已停用配方请先克隆成新草稿')
    return
  }
  activeKey.value = row.recipeKey
  formMode.value = 'edit'
  form.value = {
    recipeKey: row.recipeKey,
    name: row.name,
    category: row.category,
    industryCode: row.industryCode || '',
    ownerProduct: row.ownerProduct || '',
    ownerDesign: row.ownerDesign || '',
    ownerFrontend: row.ownerFrontend || '',
    styleCode: row.styleCode || '',
    skeletonKey: row.skeletonKey || '',
    themePresetId: row.themePresetId ?? null,
    designSystemJson: row.designSystemJson || '',
    pageBlueprintJson: row.pageBlueprintJson || '',
    variablesSchemaJson: row.variablesSchemaJson || '',
    promptBindingJson: row.promptBindingJson || '',
    assetManifestJson: row.assetManifestJson || '',
    licenseCode: row.licenseCode || 'self',
    attributionText: row.attributionText || '',
    publicVisible: row.publicVisible === true
  }
  formOpen.value = true
}

function openEdit() {
  if (!detail.value) return
  openEditFor(detail.value)
}

async function editFromList(record: RecipeSummary) {
  if (!canManage.value || record.status !== 'draft') return
  await openDetail(record.recipeKey)
  openEdit()
}

/** 只查 JSON 能不能解析：字段是否齐全交给后端校验，界面不重复造一套 schema */
function jsonIssue(label: string, raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return ''
  try {
    JSON.parse(raw)
    return ''
  } catch {
    return `${label} 不是合法 JSON`
  }
}

async function submitForm() {
  if (!canManage.value) return
  const payload = form.value
  if (!payload.name.trim()) {
    message.error('配方名不能为空')
    return
  }
  if (!payload.skeletonKey.trim()) {
    message.error('骨架 key 不能为空')
    return
  }
  if (formMode.value === 'create' && !/^[a-z0-9][a-z0-9-]{2,63}$/.test(payload.recipeKey.trim())) {
    message.error('recipeKey 必须是 3–64 位小写字母/数字/连字符，且以字母或数字开头')
    return
  }
  const issues = [
    jsonIssue('设计系统', payload.designSystemJson),
    jsonIssue('页面蓝图', payload.pageBlueprintJson),
    jsonIssue('变量契约', payload.variablesSchemaJson),
    jsonIssue('提示绑定', payload.promptBindingJson),
    jsonIssue('素材清单', payload.assetManifestJson)
  ].filter(Boolean)
  if (issues.length) {
    message.error(issues[0])
    return
  }
  saving.value = true
  try {
    const normalized: RecipeForm = {
      ...payload,
      recipeKey: payload.recipeKey.trim(),
      name: payload.name.trim(),
      industryCode: payload.industryCode?.trim() || null,
      ownerProduct: payload.ownerProduct?.trim() || null,
      ownerDesign: payload.ownerDesign?.trim() || null,
      ownerFrontend: payload.ownerFrontend?.trim() || null,
      styleCode: payload.styleCode?.trim() || null,
      skeletonKey: payload.skeletonKey.trim(),
      themePresetId: payload.themePresetId ?? null,
      attributionText: payload.attributionText?.trim() || null
    }
    if (formMode.value === 'create') {
      const created = await recipesApi.create(normalized)
      message.success(`配方「${created.name}」已建为草稿`)
      formOpen.value = false
      await load()
      await openDetail(created.recipeKey)
    } else {
      const updated = await recipesApi.update(activeKey.value, normalized)
      message.success(`配方「${updated.name}」已保存为草稿 v${updated.version}`)
      formOpen.value = false
      await load()
      await refreshDetail(activeKey.value)
      await loadVersions()
    }
  } catch (error: any) {
    message.error(error?.message || '配方保存失败')
  } finally {
    saving.value = false
  }
}

function openClone(row: Pick<RecipeSummary, 'recipeKey' | 'name'>) {
  if (!canManage.value) return
  cloneSource.value = row.recipeKey
  cloneSourceName.value = row.name
  cloneForm.value = { recipeKey: `${row.recipeKey}-copy`, name: '' }
  cloneOpen.value = true
}

async function submitClone() {
  if (!canManage.value) return
  const key = cloneForm.value.recipeKey.trim()
  if (!/^[a-z0-9][a-z0-9-]{2,63}$/.test(key)) {
    message.error('新 recipeKey 必须是 3–64 位小写字母/数字/连字符，且以字母或数字开头')
    return
  }
  saving.value = true
  try {
    const created = await recipesApi.clone(cloneSource.value, {
      recipeKey: key,
      name: cloneForm.value.name.trim() || null
    })
    message.success(`已克隆为草稿「${created.name}」`)
    cloneOpen.value = false
    await load()
    await openDetail(created.recipeKey)
  } catch (error: any) {
    message.error(error?.message || '配方克隆失败')
  } finally {
    saving.value = false
  }
}

function openOwners(row: Pick<RecipeSummary,
  'recipeKey' | 'ownerProduct' | 'ownerDesign' | 'ownerFrontend'>) {
  if (!canManage.value) return
  ownerTarget.value = row.recipeKey
  ownerForm.value = {
    ownerProduct: row.ownerProduct || '',
    ownerDesign: row.ownerDesign || '',
    ownerFrontend: row.ownerFrontend || ''
  }
  ownerOpen.value = true
}

async function submitOwners() {
  if (!canManage.value || !ownerTarget.value) return
  saving.value = true
  try {
    const updated = await recipesApi.updateOwner(ownerTarget.value, {
      ownerProduct: ownerForm.value.ownerProduct.trim() || null,
      ownerDesign: ownerForm.value.ownerDesign.trim() || null,
      ownerFrontend: ownerForm.value.ownerFrontend.trim() || null
    })
    message.success(`配方「${updated.name}」负责人已更新`)
    ownerOpen.value = false
    await load()
    if (activeKey.value === ownerTarget.value) {
      await refreshDetail(ownerTarget.value)
    }
  } catch (error: any) {
    message.error(error?.message || '负责人保存失败')
  } finally {
    saving.value = false
  }
}

function toLicenseDraft(row: RecipeAssetLicense): LicenseDraft {
  return {
    ...row,
    assetCode: row.assetCode || '',
    assetName: row.assetName || '',
    assetType: row.assetType || 'image',
    sourceUrl: row.sourceUrl || '',
    licenseCode: row.licenseCode || 'self',
    attributionText: row.attributionText || '',
    proofUrl: row.proofUrl || '',
    status: row.status || 'enabled',
    _uid: ++licenseUid
  }
}

async function openLicenses(row: Pick<RecipeSummary, 'recipeKey'>) {
  if (!canManage.value) return
  licenseTarget.value = row.recipeKey
  licenseOpen.value = true
  await loadLicenses()
}

async function loadLicenses() {
  if (!licenseTarget.value) return
  licenseLoading.value = true
  licenseError.value = ''
  try {
    const rows = (await recipesApi.licenses(licenseTarget.value)) || []
    licenseRows.value = rows.map(toLicenseDraft)
  } catch (error: any) {
    licenseRows.value = []
    licenseError.value = error?.message || '许可台账读取失败'
  } finally {
    licenseLoading.value = false
  }
}

function addLicenseRow() {
  licenseRows.value.push({
    assetCode: '',
    assetName: '',
    assetType: 'image',
    sourceUrl: '',
    licenseCode: 'self',
    attributionText: '',
    proofUrl: '',
    status: 'enabled',
    _uid: ++licenseUid
  })
}

function removeLicenseRow(index: number) {
  licenseRows.value.splice(index, 1)
}

async function submitLicenses() {
  if (!canManage.value || !licenseTarget.value) return
  const codes = new Set<string>()
  for (const row of licenseRows.value) {
    const code = row.assetCode.trim()
    if (!code) {
      message.error('素材台账每行都要有 assetCode')
      return
    }
    if (codes.has(code)) {
      message.error(`assetCode「${code}」重复登记`)
      return
    }
    codes.add(code)
  }
  saving.value = true
  try {
    const items = licenseRows.value.map(({ _uid, ...rest }) => ({
      ...rest,
      assetCode: rest.assetCode.trim(),
      assetName: rest.assetName?.trim() || null,
      sourceUrl: rest.sourceUrl?.trim() || null,
      proofUrl: rest.proofUrl?.trim() || null,
      attributionText: rest.attributionText?.trim() || null
    }))
    const saved = await recipesApi.saveLicenses(licenseTarget.value, items)
    licenseRows.value = (saved || []).map(toLicenseDraft)
    message.success('许可台账已保存')
    licenseOpen.value = false
    if (activeKey.value === licenseTarget.value) {
      await refreshDetail(licenseTarget.value)
    }
  } catch (error: any) {
    message.error(error?.message || '许可台账保存失败')
  } finally {
    saving.value = false
  }
}

async function rollbackTo(version: number) {
  const recipeKey = activeKey.value
  if (!recipeKey || !canManage.value) return
  rollingBack.value = true
  try {
    const updated = await recipesApi.rollback(recipeKey, version)
    message.success(`已恢复 v${version} 的配置，现在是草稿 v${updated.version}；确认后重新发布`)
    validation.value = null
    await load()
    await refreshDetail(recipeKey)
    await loadVersions()
  } catch (error: any) {
    message.error(error?.message || '回滚失败')
  } finally {
    rollingBack.value = false
  }
}

onMounted(() => {
  load()
  loadThemePresets()
})
</script>

<style scoped lang="less">
.recipe-library {
  font-family: var(--ui-font-family);
  color: var(--ui-label);

  &__notice {
    margin-bottom: 12px;
  }

  &__muted {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  /* 统一工具条：玻璃材质只给工具条这一层，内容卡片保持纯白 */
  &__toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: var(--ui-gap);
    padding: 8px 10px;
    background: var(--ui-glass-nav-bg);
    -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
    backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }

  &__search {
    width: 280px;
    max-width: 100%;
  }

  &__count {
    margin-left: auto;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    white-space: nowrap;
  }

  /* 主体面板：纯白内容卡 + 44px 行高表格 */
  &__panel {
    margin-bottom: var(--ui-gap);
    overflow: hidden;
  }

  &__table {
    :deep(.ant-table) {
      background: var(--ui-surface);
      font-size: var(--ui-font-body);
      line-height: var(--ui-font-body-line);
    }

    :deep(.ant-table-container),
    :deep(.ant-table-content) {
      border-radius: 0;
    }

    :deep(.ant-table-thead > tr > th) {
      min-height: var(--ui-row-height);
      padding: 10px 12px;
      background: var(--ui-surface-subtle) !important;
      color: var(--ui-label-2) !important;
      font-size: var(--ui-font-caption);
      font-weight: 600;
      border-bottom: 1px solid var(--ui-hairline);
    }

    :deep(.ant-table-tbody > tr > td) {
      height: var(--ui-row-height);
      padding: 8px 12px;
      color: var(--ui-label);
      font-size: var(--ui-font-body);
      border-bottom: 1px solid var(--ui-hairline);
    }

    :deep(.ant-table-tbody > tr:hover > td) {
      background: var(--ui-fill-hover) !important;
    }

    :deep(.ant-table-tbody > tr > td strong) {
      color: var(--ui-label);
      font-weight: 600;
    }
  }

  &__sheet-text {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
  }

  &__meta {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
    gap: 10px 16px;
    margin-bottom: 16px;
    padding: 12px 14px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__meta-item {
    display: flex;
    gap: 8px;
    min-width: 0;
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);

    span {
      flex: none;
      min-width: 64px;
      color: var(--ui-label-3);
      font-size: var(--ui-font-caption);
      line-height: var(--ui-font-body-line);
    }

    b {
      color: var(--ui-label);
      font-weight: 500;
      word-break: break-all;
    }
  }

  &__meta-wide {
    grid-column: 1 / -1;
  }

  &__ops {
    margin-bottom: 12px;
  }

  &__errors {
    margin: 0 0 12px;
    padding-left: 20px;
    color: var(--ui-danger-text);
    font-size: var(--ui-font-body);
    line-height: 1.6;
  }

  &__json {
    margin-top: 8px;
  }

  &__json-body {
    margin: 0;
    padding: 10px 12px;
    max-height: 320px;
    overflow: auto;
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-field);
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.55;
    white-space: pre-wrap;
    word-break: break-word;
  }

  &__section-title {
    margin: 20px 0 8px;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.35;
    letter-spacing: -0.015em;
  }

  &__form {
    padding-top: 4px;
  }

  &__code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: var(--ui-font-caption);
    line-height: 1.55;
  }

  &__rating {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
  }

  &__license-card {
    margin-bottom: 12px;
    padding: 12px 14px 2px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
  }

  &__license-footer {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    padding: 12px 0 4px;
  }

  &__license-add {
    margin-top: 4px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .recipe-library__toolbar {
    transition: none;
  }
}
</style>
