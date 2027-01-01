<script setup lang="ts">
/**
 * 写稿工作台（2026-11-25）：把「热词库 / 聚类分析 / AI生成 / 每日产出」四颗菜单收成一颗。
 *
 * <p>收口的是栏目，不是能力：四个页面原样嵌进来，各自动作、权限与空态一条没改。
 * 菜单只留这一颗，因为对普通用户来说它们是同一件事的三个阶段——先找选题，再写文章；
 * 「每日产出」不是日常步骤，是这一套流程的自动挡，所以放在同一个页面的第三个 tab。</p>
 *
 * <p>tab 与子视图都进 URL（`?tab=topics|writing|auto`、`?view=keywords|clusters`）：
 * 页面内部跳（聚类里点「生成单篇文章」、生成页点「去聚类选题」）只换 query，
 * 不再依赖已经删掉的旧路由；刷新后也停在同一处。</p>
 *
 * <p>2026-12-31：按设计 Spec 第 6 节换成「统一页头 + 纯白工具栏里的两层分段（UiSegmented）」，
 * 去掉旧 a-tabs / a-segmented；主区仍是原子视图（继续传 embedded），两层面板切换带 6px 平移淡入。</p>
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageTitle from '../../components/PageTitle.vue'
import KeywordLibraryView from './KeywordLibraryView.vue'
import ClusterPanel from './ClusterPanel.vue'
import ArticleGeneratePanel from './ArticleGeneratePanel.vue'
import DailyOutputView from './DailyOutputView.vue'
import { UiCard, UiSegmented } from '../../components/ui'
import { useAuthStore } from '../../stores/auth'

type StudioTab = 'topics' | 'writing' | 'auto'
type TopicView = 'keywords' | 'clusters'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

/** 「自动写稿」原来是一扇带权限的路由，收进 tab 后按同一枚权限码决定这颗 tab 露不露 */
const canReadAuto = computed(() => auth.isSuperAdmin || auth.hasPermission('content:output:view'))
/** 「写文章」会触发 AI 生成并写入文章，只读角色（如 VIEWER）不展示这一颗 tab */
const canWriteArticles = computed(() => auth.isSuperAdmin
  || auth.hasPermission('content:output:manage')
  || auth.hasPermission('article:manage'))

const activeTab = ref<StudioTab>('topics')
const topicView = ref<TopicView>('keywords')

const topicOptions = [
  { label: '热词', value: 'keywords' },
  { label: '聚类选题', value: 'clusters' },
]

/** 顶层分段：找选题永远在，写文章 / 自动写稿按权限露出 */
const tabOptions = computed(() => {
  const options: Array<{ label: string; value: StudioTab }> = [{ label: '找选题', value: 'topics' }]
  if (canWriteArticles.value) options.push({ label: '写文章', value: 'writing' })
  if (canReadAuto.value) options.push({ label: '自动写稿', value: 'auto' })
  return options
})

function readTab(): StudioTab {
  const tab = String(route.query.tab ?? '')
  if (tab === 'auto') {
    return canReadAuto.value ? 'auto' : 'topics'
  }
  if (tab === 'writing') {
    return canWriteArticles.value ? 'writing' : 'topics'
  }
  return 'topics'
}

function syncFromQuery() {
  activeTab.value = readTab()
  topicView.value = route.query.view === 'clusters' ? 'clusters' : 'keywords'
}

function go(query: Record<string, string>) {
  router.replace({ name: 'workspace-content-studio', query })
}

function onTabChange(key: string | number) {
  const tab = String(key)
  // 切 tab 不带 clusterId：那个参数只属于「从聚类跳过来写这一篇」的一次性深链
  go(tab === 'topics' ? { tab: 'topics', view: topicView.value } : { tab })
}

function onTopicViewChange(value: string | number) {
  go({ tab: 'topics', view: String(value) })
}

onMounted(syncFromQuery)
watch(() => [route.query.tab, route.query.view], syncFromQuery)
</script>

<template>
  <div class="content-studio-page">
    <PageTitle summary="找选题、写文章、自动写稿，一条流水线" />

    <UiCard class="studio-bar" padding="sm">
      <div class="studio-bar__row">
        <UiSegmented
          size="md"
          :model-value="activeTab"
          :options="tabOptions"
          aria-label="写稿阶段"
          @change="onTabChange"
        />
        <UiSegmented
          v-if="activeTab === 'topics'"
          size="md"
          :model-value="topicView"
          :options="topicOptions"
          aria-label="找选题视图"
          @change="onTopicViewChange"
        />
      </div>
    </UiCard>

    <div class="studio-stage">
      <div :key="activeTab" class="studio-pane">
        <template v-if="activeTab === 'topics'">
          <div :key="topicView" class="studio-pane">
            <KeywordLibraryView v-if="topicView === 'keywords'" embedded />
            <ClusterPanel v-else embedded />
          </div>
        </template>
        <ArticleGeneratePanel v-else-if="activeTab === 'writing' && canWriteArticles" embedded />
        <DailyOutputView v-else-if="activeTab === 'auto' && canReadAuto" embedded />
      </div>
    </div>
  </div>
</template>

<style scoped lang="less">
.content-studio-page {
  :deep(.page-title) {
    margin-bottom: 12px;
  }
}

.studio-bar {
  margin-bottom: var(--ui-gap);
}

.studio-bar__row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.studio-stage {
  min-width: 0;
}

.studio-pane {
  animation: studio-pane-in 0.26s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1)) both;
}

@keyframes studio-pane-in {
  from {
    opacity: 0;
    transform: translateX(6px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .studio-pane {
    animation: none;
  }
}
</style>
