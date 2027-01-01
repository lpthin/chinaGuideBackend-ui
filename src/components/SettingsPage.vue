<script setup lang="ts">
/**
 * C 型「设置表单」页模板（Spec-Q §4.1 C 型，P3 第一次落地；用它的是企业信息和站点设置两页）。
 *
 * 立这个组件的理由是实测：企业信息那一屏 8 张卡、37 格要填，整页高 2648px，
 * 没有一个地方告诉你「填到哪儿了、还差哪几格」，也定位不了——想改一个邮编得从头滚到底；
 * 站点设置那一屏读失败只弹一个 toast，页面上照样摆着一份空表（Q3 拍的「三态各说各的」正是拦这个）。
 * 这里把四件事收在一处：
 *
 * 1. 页头一次：标题 + 一句说明 + 右上那组动作（保存 / 重置）只摆一回，不在每张卡里重复。
 * 2. 分组锚点一排 + 完成度读数（已填 X / 共 Y 项）：分母来自页面声明的字段清单，
 *    数字由 settingsPageModel.ts 那三个纯函数算，模板不猜、页面也不许自己写一个数。
 * 3. 限宽 + 窄屏折单栏：原来右列写死 `:span="8"`，526px 视口下直接压扁（§1.2）。
 * 4. 三态各说各的：没发出去 / 读失败 / 还没取到，读失败时整组卡退场——
 *    一份没读回来的空表摆在那儿还能点保存，那就是拿空表单去覆盖客户填过的东西。
 *
 * 不做两件事：
 * - 不替页面决定「怎么保存」。站点设置那一屏的写口天生是一格一 save
 *   （后端 PUT 只认 `{ fields: { key: patch } }`），硬套「页头一颗保存按钮」会改接口，
 *   §10 明确不许动接口；所以 `#actions` 是可省的，卡里的动作条由页面自己摆。
 * - 不做粘性吸顶。这一屏的滚动容器在布局壳里，吸顶要不要加取决于壳的 overflow，
 *   留给实测；跳转靠锚点这一排已经成立。
 */
import { computed, ref } from 'vue'
import PageTitle from './PageTitle.vue'
import StateBlock from './StateBlock.vue'
import {
  groupProgress,
  settingsAnchorId,
  settingsProgress,
  settingsProgressText,
  type SettingsGroup
} from './settingsPageModel'

const props = withDefaults(
  defineProps<{
    /** 这一屏是干什么的，只这一句（同一屏不许在卡头再解释一遍） */
    description?: string
    loading?: boolean
    /** 两栏形：主列 + 右侧窄列。窄屏（<992px）折回一栏，两组仍按数组顺序 */
    twoColumn?: boolean
    /** 连请求都没发出去（超管没选定客户就是这一档）：它既不是读失败也不是没填 */
    notSent?: string
    /** 读失败的后端原话：非空时整组卡退场，只说失败 */
    readFailed?: string
    /** 后端答了但这一屏还没有内容（未取到）：和「读失败」是两件事 */
    notRead?: string
    groups?: readonly SettingsGroup[]
    /** 读数前面那个词。默认「已填」；AI 先填好的那一屏传「AI 已填」，不让人以为是自己没填 */
    progressWord?: string
    /** 分组进度条（批 2 UI 收敛）：按信息域把几组合成一条彩条（5-6 组），替代锚点那排纯文字。
     *  不传就摆原来的锚点排（站点设置那页不受影响）。 */
    progressBands?: ReadonlyArray<{ label: string; keys: readonly string[] }>
    /** 嵌在别的页面里（如「站点资料」的 tab）时不画自己的页头，标题由外层页负责 */
    embedded?: boolean
  }>(),
  {
    description: '',
    loading: false,
    twoColumn: false,
    notSent: '',
    readFailed: '',
    notRead: '',
    groups: () => [],
    progressWord: '已填',
    progressBands: () => [],
    embedded: false,
  }
)

const progress = computed(() => settingsProgress(props.groups))
/** 一格的字段都没声明（只读表那种）就不摆读数——摆一个「已填 0 / 共 0 项」是谎报 */
const hasFields = computed(() => progress.value.total > 0)
const progressText = computed(() => settingsProgressText(progress.value, props.progressWord))
const missingOpen = ref(false)

/**
 * `side` 只在两栏形里生效。单栏页里带 `side` 的组必须仍留在主列——
 * 按「非 side」硬筛会让那一组凭空消失（页面没开两栏时，它连卡都不该少一张）。
 */
const mainGroups = computed(() =>
  props.twoColumn ? props.groups.filter(group => !group.side) : [...props.groups]
)
const sideGroups = computed(() =>
  props.twoColumn ? props.groups.filter(group => group.side) : []
)
/** 锚点那一排：把「这一组齐了几项」先算好，模板里不做非空断言 */
const anchorRows = computed(() =>
  props.groups.map(group => ({ ...group, progress: groupProgress(group) }))
)

/**
 * 分组进度条（批 2 UI 收敛）：把传进来的组键聚合成 5-6 条彩条——
 * 分子分母仍由 settingsPageModel 那套纯函数口径算（页面的字段清单是唯一事实源），
 * 模板里只摆结果；一组一格都没声明的带子不摆，免得出现「0/0」。
 */
const bandRows = computed(() =>
  props.progressBands
    .map(band => {
      const fields = band.keys.flatMap(key => props.groups.find(group => group.key === key)?.fields ?? [])
      let filled = 0
      for (const field of fields) if (field.done) filled += 1
      return {
        label: band.label,
        target: band.keys[0],
        filled,
        total: fields.length,
        pct: fields.length ? Math.round((filled / fields.length) * 100) : 0
      }
    })
    .filter(band => band.total > 0)
)

function jump(groupKey: string) {
  const target = document.getElementById(settingsAnchorId(groupKey))
  if (!target || typeof target.scrollIntoView !== 'function') return
  target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  missingOpen.value = false
}
</script>

<template>
  <div class="settings-page" :class="{ 'settings-page--two': twoColumn }">
    <PageTitle :description="description" :embedded="embedded">
      <template v-if="$slots.actions" #extra>
        <slot name="actions" />
      </template>
    </PageTitle>

    <a-alert v-if="notSent" class="settings-page__notice" type="info" show-icon :message="notSent" />

    <div v-if="readFailed" class="settings-page__state">
      <StateBlock state="error" :detail="readFailed">
        <slot name="retry" />
      </StateBlock>
    </div>

    <div v-else-if="notRead" class="settings-page__state">
      <StateBlock state="not-measured" :detail="notRead">
        <slot name="retry" />
      </StateBlock>
    </div>

    <template v-else>
      <div v-if="hasFields" class="settings-page__bar">
        <!-- 分组进度条（批 2 UI 收敛）：传了 progressBands 就摆彩条；没传摆原来的锚点排 -->
        <div v-if="progressBands.length" class="settings-page__bands" role="list" aria-label="按信息域看完成度">
          <a
            v-for="band in bandRows"
            :key="band.label"
            class="settings-page__band"
            role="listitem"
            href="#"
            @click.prevent="jump(band.target)"
          >
            <span class="settings-page__band-head">
              <span class="settings-page__band-label">{{ band.label }}</span>
              <span class="settings-page__band-num">{{ band.filled }}/{{ band.total }}</span>
            </span>
            <span class="settings-page__band-track">
              <span
                class="settings-page__band-fill"
                :class="{ 'settings-page__band-fill--done': band.filled === band.total }"
                :style="{ width: `${band.pct}%` }"
              />
            </span>
          </a>
        </div>
        <nav v-else class="settings-page__anchors" aria-label="分组跳转">
          <a
            v-for="group in anchorRows"
            :key="group.key"
            class="settings-page__anchor"
            :href="`#${settingsAnchorId(group.key)}`"
            data-anchor-group
            @click.prevent="jump(group.key)"
          >
            {{ group.label }}
            <span v-if="group.progress" class="settings-page__anchor-count">
              {{ group.progress.filled }}/{{ group.progress.total }}
            </span>
          </a>
        </nav>

        <p class="settings-page__progress">
          <span class="settings-page__progress-num">{{ progressText }}</span>
          <span v-if="progress.requiredMissing.length" class="settings-page__required">
            必填还没填：
            <a
              v-for="item in progress.requiredMissing"
              :key="`${item.groupKey}-${item.label}`"
              class="settings-page__jump"
              href="#"
              data-jump-group
              @click.prevent="jump(item.groupKey)"
            >{{ item.label }}</a>
          </span>
          <a
            v-else-if="progress.missing.length"
            class="settings-page__jump"
            href="#"
            data-missing-toggle
            @click.prevent="missingOpen = !missingOpen"
          >还差 {{ progress.missing.length }} 项，点这里看</a>
        </p>

        <p v-if="missingOpen" class="settings-page__missing">
          <a
            v-for="item in progress.missing"
            :key="`${item.groupKey}-${item.label}`"
            class="settings-page__jump"
            href="#"
            data-jump-group
            @click.prevent="jump(item.groupKey)"
          >{{ item.label }}</a>
        </p>
      </div>

      <a-spin :spinning="loading">
        <div class="settings-page__body">
          <div class="settings-page__main">
            <a-card
              v-for="group in mainGroups"
              :id="settingsAnchorId(group.key)"
              :key="group.key"
              :bordered="false"
              class="settings-page__card"
            >
              <template #title>
                <span class="settings-page__card-title">{{ group.label }}</span>
                <span v-if="group.note" class="settings-page__card-note">{{ group.note }}</span>
              </template>
              <slot :name="group.key" />
            </a-card>
          </div>
          <div v-if="twoColumn" class="settings-page__side">
            <a-card
              v-for="group in sideGroups"
              :id="settingsAnchorId(group.key)"
              :key="group.key"
              :bordered="false"
              class="settings-page__card"
            >
              <template #title>
                <span class="settings-page__card-title">{{ group.label }}</span>
                <span v-if="group.note" class="settings-page__card-note">{{ group.note }}</span>
              </template>
              <slot :name="group.key" />
            </a-card>
          </div>
        </div>
      </a-spin>
    </template>
  </div>
</template>

<style scoped lang="less">
.settings-page {
  /* 限宽：单栏 1000px、两栏 1240px（16:8 分下去是 827 / 413）。
     原来这一组不限宽，超宽屏上一行输入框拉到 1900px，label 和格子隔半屏。 */
  width: 100%;
  max-width: 1000px;

  &--two {
    max-width: 1240px;
  }

  &__notice {
    margin-bottom: var(--ui-gap);
    border-radius: var(--ui-radius-tile);
  }

  /* 三态块与内容卡同一份材质：纯白、不透明、1px 描边 + 卡片投影（Spec v1.1） */
  &__state {
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }

  &__bar {
    margin-bottom: var(--ui-gap);
  }

  &__anchors {
    display: flex;
    flex-wrap: wrap;
    gap: 8px var(--ui-gap);
  }

  &__anchor {
    font-size: var(--ui-font-body);
    color: var(--ui-accent-text);
    border-radius: var(--ui-radius-sm);
    transition: color var(--ui-dur-fast) ease;

    &:hover {
      color: var(--ui-accent);
    }

    &:focus-visible {
      outline: 2px solid var(--ui-accent);
      outline-offset: 2px;
    }
  }

  &__anchor-count {
    margin-left: 4px;
    color: var(--ui-label-2);
    font-variant-numeric: tabular-nums;
  }

  /* 分组进度条（批 2 UI 收敛）：一条信息域一条彩条，齐了的走绿，没齐的走主色；
     色只取 --ui-* 令牌，不抄十六进制（theme.spec 的 P3 禁令管着这一组页） */
  &__bands {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: var(--ui-gap);
    margin-bottom: 8px;
  }

  &__band {
    display: block;
    border-radius: var(--ui-radius-sm);
    transition: opacity var(--ui-dur-fast) ease;

    &:hover {
      opacity: 0.8;
    }

    &:focus-visible {
      outline: 2px solid var(--ui-accent);
      outline-offset: 2px;
    }
  }

  &__band-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 4px;
  }

  &__band-label {
    font-size: var(--ui-font-caption);
    color: var(--ui-label);
  }

  &__band-num {
    font-size: var(--ui-font-micro);
    color: var(--ui-label-2);
    font-variant-numeric: tabular-nums;
  }

  &__band-track {
    display: block;
    height: 6px;
    border-radius: var(--ui-radius-pill);
    background: var(--ui-fill);
    overflow: hidden;
  }

  &__band-fill {
    display: block;
    height: 100%;
    border-radius: var(--ui-radius-pill);
    background: var(--ui-accent);
    transition: width var(--ui-dur-popover) var(--ui-ease-spring);
  }

  &__band-fill--done {
    background: var(--ui-green-text);
  }

  &__progress {
    margin: 8px 0 0;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
  }

  &__progress-num {
    /* 读数是数字，要能上下对齐；同一屏不再各抄各的字号 */
    font-variant-numeric: tabular-nums;
    color: var(--ui-label);
  }

  &__required {
    margin-left: var(--ui-gap);
    color: var(--ui-danger-text);
  }

  &__missing {
    margin: 8px 0 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px var(--ui-gap);
    font-size: var(--ui-font-caption);
  }

  &__jump {
    color: var(--ui-accent-text);
    border-radius: var(--ui-radius-sm);
    transition: color var(--ui-dur-fast) ease;

    &:hover {
      color: var(--ui-accent);
    }

    &:focus-visible {
      outline: 2px solid var(--ui-accent);
      outline-offset: 2px;
    }
  }

  &__body {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-gap);
  }

  &__main {
    flex: 1 1 0;
    min-width: 0;
  }

  &__side {
    flex: 0 0 320px;
    min-width: 0;
  }

  /* 内容卡：纯白不透明 + 1px hairline + 卡片投影 + --ui-radius-card（Spec v1.1）。
     a-card 带 :bordered="false"，描边由这里补上；全局 .ant-card 那层投影被本类盖住。 */
  &__card {
    margin-bottom: var(--ui-gap);
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
    scroll-margin-top: var(--ui-gap);
  }

  &__card-title {
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
  }

  &__card-note {
    margin-left: 8px;
    font-size: var(--ui-font-caption);
    font-weight: 400;
    color: var(--ui-label-3);
  }

  :deep(.ant-card-head) {
    border-bottom-color: var(--ui-hairline);
  }

  /* antd 的卡标题默认 nowrap + 截断。站点设置那一屏的卡名是后端回的站点名，
     后面还跟着状态那一格（375 视口实测整条被顶到 388px，状态那三个字压根读不到），
     这里让标题允许折行：名字长就换行，状态那一句不许被裁掉。 */
  :deep(.ant-card-head-title) {
    white-space: normal;
    word-break: break-word;
  }
}

/* 窄屏折一栏：右列那三张卡回到主列后面，不再压扁（原来写死 :span="8"）。
   align-items 必须一起改回 stretch：`.settings-page__body` 是 flex，
   行方向时 align-items:flex-start 只管交叉轴高度，折成列方向后同一句管的是宽度——
   浏览器实测 375 视口下主列被撑成 306 / 386px（按内容收缩），页面横向溢出。 */
@media (max-width: 991px) {
  .settings-page__body {
    flex-direction: column;
    align-items: stretch;
  }

  .settings-page__main {
    width: 100%;
    min-width: 0;
  }

  .settings-page__side {
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
  }
}

/* 尊重系统「减少动态」偏好：进度条生长与链接换色的过渡一并关掉 */
@media (prefers-reduced-motion: reduce) {
  .settings-page__anchor,
  .settings-page__jump,
  .settings-page__band,
  .settings-page__band-fill {
    transition: none;
  }
}
</style>
