<script setup lang="ts">
/**
 * 向导第 ⑤ 步「平台与预算」（Spec-F §10-2 ⑤ + §10-3，P2 接上）。
 *
 * P1 这里是一块「下一期接入」的牌子；P2 起它是整条链路上第一次真花钱的地方，所以顺序钉死：
 * 选平台（卡片只来自 `GET /geo/campaign/platforms`，界面不列「支持哪几家」）→ 存成计划 →
 * 看预估 → 勾确认 → 起跑。平台少于 3 家只提示不拦（§10-2 ⑤ 的建议式），
 * 而「没看预估」「没勾确认」「notice 非空」三种情况一律按不动按钮。
 *
 * 题的范围这一步不重挑：后端在建计划时把「该档案下当前启用的题」拍成快照（含平台通用题），
 * 要改问什么回第 ③④ 步的开关，这一屏只说清本轮会问几道。
 */
import { computed, onMounted, ref, watch } from 'vue'
import notification from 'ant-design-vue/es/notification'
import CampaignRunPanel from './CampaignRunPanel.vue'
import StateBlock from '../../components/StateBlock.vue'
import TokenBasisNote from '../../components/TokenBasisNote.vue'
import { geoCampaignApi, type GeoCampaign, type GeoPlatformOption } from '../../api/geoCampaign'
import { geoBrandApi, type GeoBrandQuestion, type GeoQuestionKind } from '../../api/geoBrand'
import { describeHttpError } from '../../api/http'
import { logError } from '../../utils/errorLog'
import { PH_DASH } from '../../utils/display'
import {
  REPEAT_MAX,
  REPEAT_MIN,
  emptyCampaignDraft,
  platformHint,
  wizardStateJson,
} from './geoCampaignModel'
import type { WizardState } from '../../components/wizardModel'

const props = defineProps<{
  profileId: number | null
  siteId: number | null
  brandName: string
  wizardState: WizardState
  runStatusLabels?: Record<string, string>
  /** 从工作台的「跑新一轮」带过来的计划 id：直接接着它预估，不必再挑一次 */
  initialCampaignId?: number | null
}>()

const emit = defineEmits<{ (e: 'view-report', runId: number): void }>()

const platforms = ref<GeoPlatformOption[]>([])
const platformsLoading = ref(false)
const platformsError = ref<string | null>(null)

const questions = ref<GeoBrandQuestion[]>([])
const campaigns = ref<GeoCampaign[]>([])

const draft = ref(emptyCampaignDraft())
const campaignId = ref<number | null>(null)
const saving = ref(false)
const panel = ref<InstanceType<typeof CampaignRunPanel> | null>(null)

const pickedCount = computed(() => draft.value.platformIds.length)
const availableCount = computed(() => platforms.value.length)
const hint = computed(() => platformHint(pickedCount.value, availableCount.value))

const questionCounts = computed(() => {
  const enabled = questions.value.filter((question) => question.enabled)
  const byKind = (kind: GeoQuestionKind) => enabled.filter((question) => question.kind === kind).length
  return { total: enabled.length, mention: byKind('MENTION'), reputation: byKind('REPUTATION') }
})

async function loadPlatforms() {
  if (!props.siteId) {
    platforms.value = []
    platformsError.value = null
    return
  }
  platformsLoading.value = true
  platformsError.value = null
  try {
    platforms.value = await geoCampaignApi.platforms(props.siteId)
    // 卡片变了就把不在清单里的勾选抹掉：留着它，后端会直接报「平台不在可选清单里」
    const ids = platforms.value.map((item) => item.id)
    draft.value.platformIds = draft.value.platformIds.filter((id) => ids.includes(id))
  } catch (e) {
    platformsError.value = describeHttpError(e)
    logError('geocampaign/平台清单', e)
  } finally {
    platformsLoading.value = false
  }
}

async function loadQuestions() {
  if (!props.profileId) {
    questions.value = []
    return
  }
  try {
    const data = await geoBrandApi.questions(props.profileId)
    questions.value = [...(data.tenant || []), ...(data.platform || [])]
  } catch (e) {
    // 题数读不到不影响存计划（服务端自己拍快照），这里只留一句可查的错
    logError('geocampaign/题池计数', e)
  }
}

async function loadCampaigns() {
  if (!props.profileId) {
    campaigns.value = []
    return
  }
  try {
    const data = await geoCampaignApi.listCampaigns({ brandProfileId: props.profileId, page: 1, size: 20 })
    campaigns.value = data.records || []
  } catch (e) {
    logError('geocampaign/计划清单', e)
  }
}

/** 存这一屏的勾选：没有计划就建一个（题与平台在后端拍成快照），有了就改下一轮问什么 */
async function savePlan() {
  if (!props.profileId) return
  saving.value = true
  try {
    const wizardState = wizardStateJson(props.wizardState)
    if (campaignId.value) {
      await geoCampaignApi.updateCampaign(campaignId.value, {
        // 空串原样发过去：后端的语义是「null = 这列不动」，写成 || null 就成了「改回去了但没改」
        name: draft.value.name.trim(),
        platformIds: draft.value.platformIds,
        repeatTimes: draft.value.repeatTimes,
        note: draft.value.note.trim(),
        wizardState,
      })
      notification.success({ message: '计划已更新', description: '下一轮按新的勾选跑；已经在跑的那一轮不受影响。' })
    } else {
      const created = await geoCampaignApi.createCampaign({
        siteId: props.siteId,
        brandProfileId: props.profileId,
        name: draft.value.name.trim(),
        platformIds: draft.value.platformIds,
        questionIds: [],
        repeatTimes: draft.value.repeatTimes,
        wizardState,
        note: draft.value.note.trim(),
      })
      campaignId.value = created.id
      notification.success({ message: '诊断计划已建好', description: '现在可以看预估了——那一步一次模型都不调。' })
    }
    await loadCampaigns()
    panel.value?.loadEstimate()
  } catch (e) {
    notification.error({ message: '保存诊断计划失败', description: describeHttpError(e) })
    logError('geocampaign/存计划', e)
  } finally {
    saving.value = false
  }
}

function useCampaign(campaign: GeoCampaign) {
  campaignId.value = campaign.id
  draft.value = {
    name: campaign.name,
    repeatTimes: campaign.repeatTimes,
    note: campaign.note || '',
    platformIds: [...campaign.platformIds],
  }
}

function startNewPlan() {
  campaignId.value = null
  draft.value = emptyCampaignDraft()
}

watch(() => props.siteId, loadPlatforms)
watch(() => props.profileId, async () => {
  campaignId.value = null
  await Promise.all([loadQuestions(), loadCampaigns()])
})

onMounted(async () => {
  await Promise.all([loadPlatforms(), loadQuestions(), loadCampaigns()])
  const wanted = campaigns.value.find((item) => item.id === Number(props.initialCampaignId))
  if (wanted) useCampaign(wanted)
})
</script>

<template>
  <div class="geo-step-platform">
    <StateBlock
      v-if="!profileId"
      state="empty"
      title="还没有品牌档案"
      detail="第 ⑤ 步要建的是挂在某个档案上的诊断计划，没有档案就没有主体。"
      next="回到第 ① 步保存品牌档案"
    />

    <template v-else>
      <section class="geo-step-platform__block">
        <h4 class="geo-step-platform__title">检测平台（{{ pickedCount }} / {{ availableCount }} 已勾）</h4>
        <p class="geo-step-platform__note">
          清单只有一个出处：库里启用的聊天模型配置行。向量模型与出图模型收不到这个问题——
          它们不会报错，只会返回一段没用的东西，而那段照样花钱。
        </p>
        <p v-if="platformsLoading" class="geo-step-platform__loading">正在读平台清单…</p>
        <StateBlock v-else-if="platformsError" state="error" :detail="platformsError" />
        <StateBlock
          v-else-if="!platforms.length"
          state="empty"
          title="一个可选平台都没有"
          next="先在「模型配置」里为这个客户或平台启用一个聊天模型，再回来刷新这一屏"
        />
        <a-checkbox-group v-else v-model:value="draft.platformIds" class="geo-step-platform__cards">
          <a-checkbox v-for="item in platforms" :key="item.id" :value="item.id" class="geo-step-platform__card">
            {{ item.name }}<span class="geo-step-platform__card-model">（{{ item.modelName || PH_DASH }}）</span>
          </a-checkbox>
        </a-checkbox-group>
        <p v-if="hint" class="geo-step-platform__hint">{{ hint }}</p>
      </section>

      <section class="geo-step-platform__block">
        <h4 class="geo-step-platform__title">这一轮问什么</h4>
        <p class="geo-step-platform__note">
          默认问该档案下<b>当前启用</b>的题：可见度 {{ questionCounts.mention }} 道、口碑 {{ questionCounts.reputation }} 道，
          合计 {{ questionCounts.total }} 道（含平台通用题）。要改问哪些，回第 ③④ 步的启用开关；
          存成计划之后，这一批题就拍成快照了，后来改题池不影响已经跑过的那一轮。
        </p>
        <div class="geo-step-platform__fields">
          <a-form-item label="计划名称">
            <a-input v-model:value="draft.name" :maxlength="100" :placeholder="`${brandName || '本品牌'} 诊断 <今天>`" />
          </a-form-item>
          <a-form-item :label="`每题重复次数（${REPEAT_MIN}~${REPEAT_MAX}）`">
            <a-input-number v-model:value="draft.repeatTimes" :min="REPEAT_MIN" :max="REPEAT_MAX" />
            <span class="geo-step-platform__field-note">
              默认 3 次是置信区间的最低要求；填 1 就没有 ± 可谈，报告上那一格会显示「未取到」。
            </span>
          </a-form-item>
          <a-form-item label="备注（给自己看）">
            <a-input v-model:value="draft.note" :maxlength="200" placeholder="例如：这轮先看牙科三家在 deepseek 上的样子" />
          </a-form-item>
        </div>
        <!-- 同屏唯一的蓝色主按钮是下面 CampaignRunPanel 的「确认并开始诊断」；这一颗只存这一屏的勾选，走 default -->
        <a-button :loading="saving" :disabled="saving" @click="savePlan">
          {{ campaignId ? '保存这一屏的勾选' : '存为诊断计划' }}
        </a-button>
      </section>

      <section v-if="campaigns.length" class="geo-step-platform__block">
        <h4 class="geo-step-platform__title">这个档案已有的计划</h4>
        <ul class="geo-step-platform__plans">
          <li v-for="item in campaigns" :key="item.id">
            <span class="geo-step-platform__plan-name">{{ item.name }}</span>
            <span class="geo-step-platform__plan-meta">
              {{ item.questionCount }} 题 × {{ item.platformCount }} 平台 × {{ item.repeatTimes }} 次 ·
              {{ item.confirmStateLabel }} · 预估提问 {{ item.costEstimateCalls }} 次 / {{ item.costEstimateTokens }} Token（判定另算）
            </span>
            <a-button size="small" type="text" @click="useCampaign(item)">用它</a-button>
            <a-button v-if="item.latestRun" size="small" type="text" @click="emit('view-report', item.latestRun.id)">
              最近一轮报告
            </a-button>
          </li>
        </ul>
        <!-- 上面每一行的「预估 N token」是字数除以 4 这把尺的下界；这句话后端随每一行发回来，这里只念一次 -->
        <div class="geo-step-platform__plans-foot">
          <TokenBasisNote :text="campaigns[0]?.tokenBasis" />
          <a-button size="small" @click="startNewPlan">另建一个计划</a-button>
        </div>
      </section>

      <CampaignRunPanel
        ref="panel"
        :campaign-id="campaignId"
        :run-status-labels="runStatusLabels"
        @view-report="(runId: number) => emit('view-report', runId)"
      />
    </template>
  </div>
</template>

<style scoped lang="less">
.geo-step-platform {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
    transition:
      transform var(--ui-dur-press) var(--ui-ease-press),
      background var(--ui-dur-fast) ease,
      border-color var(--ui-dur-fast) ease;

    &:active:not(:disabled) {
      transform: scale(0.97);
    }
  }

  /* 内容区块：纯白不透明卡（玻璃只留给工具条 / 抽屉 / 浮层，这一屏没有那类东西） */
  &__block {
    min-width: 0;
    padding: 16px 18px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
    animation: geo-step-platform-in var(--ui-dur-popover) var(--ui-ease-spring) both;
  }

  &__title {
    margin: 0 0 8px;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.3;
    letter-spacing: -0.015em;
  }

  &__note {
    margin: 0 0 12px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.7;

    b {
      color: var(--ui-label);
      font-weight: 600;
    }
  }

  &__loading {
    margin: 0 0 12px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 10px;
  }

  /* 平台选项是卡内的小选项块，不是内容卡：浅底 + hairline，选中借主色描边与浅蓝底 */
  &__card {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    margin: 0;
    padding: 11px 13px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    line-height: var(--ui-font-body-line);
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
    transition:
      border-color var(--ui-dur-fast) ease,
      background var(--ui-dur-fast) ease,
      box-shadow var(--ui-dur-fast) ease;

    &:hover {
      border-color: var(--ui-accent);
      box-shadow: var(--ui-shadow-control);
    }

    &.ant-checkbox-wrapper-checked {
      background: var(--ui-accent-soft);
      border-color: var(--ui-accent);
    }
  }

  &__card-model {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  &__hint {
    margin: 12px 0 0;
    padding: 8px 12px;
    color: var(--ui-orange-text);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    background: var(--ui-surface-subtle);
    border-left: 3px solid var(--ui-orange-text);
    border-radius: 0 var(--ui-radius-sm) var(--ui-radius-sm) 0;
  }

  &__fields {
    margin-bottom: 14px;

    :deep(.ant-form-item) {
      margin-bottom: 14px;
    }

    :deep(.ant-form-item:last-child) {
      margin-bottom: 0;
    }

    :deep(.ant-form-item-label > label) {
      color: var(--ui-label-2);
      font-size: var(--ui-font-caption);
      line-height: var(--ui-font-caption-line);
    }

    :deep(.ant-input),
    :deep(.ant-input-number) {
      border-radius: var(--ui-radius-field);
    }
  }

  &__field-note {
    margin-left: 10px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  &__plans {
    margin: 0 0 4px;
    padding: 0;
    list-style: none;

    li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 10px;
      margin: 0 -8px;
      padding: 9px 8px;
      border-bottom: 1px solid var(--ui-hairline);
      border-radius: var(--ui-radius-sm);
      transition: background var(--ui-dur-fast) ease;

      &:hover {
        background: var(--ui-fill-hover);
      }

      &:last-child {
        border-bottom: 0;
      }
    }
  }

  &__plan-name {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: var(--ui-font-body-line);
    word-break: break-word;
  }

  &__plan-meta {
    flex: 1 1 260px;
    min-width: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    font-variant-numeric: tabular-nums;
  }

  &__plans-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    margin-top: 10px;

    :deep(.token-basis-note) {
      margin: 0;
    }
  }
}

@keyframes geo-step-platform-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (max-width: 720px) {
  .geo-step-platform {
    &__block {
      padding: 14px;
    }

    &__field-note {
      display: block;
      margin: 6px 0 0;
    }

    &__plan-meta {
      flex-basis: 100%;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .geo-step-platform {
    :deep(.ant-btn) {
      transition: none;

      &:active:not(:disabled) {
        transform: none;
      }
    }

    &__block {
      animation: none;
    }

    &__card,
    &__plans li {
      transition: none;
    }

    &__card:hover {
      box-shadow: none;
    }
  }
}
</style>
