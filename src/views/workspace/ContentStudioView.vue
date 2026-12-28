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
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageTitle from '../../components/PageTitle.vue'
import KeywordLibraryView from './KeywordLibraryView.vue'
import ClusterPanel from './ClusterPanel.vue'
import ArticleGeneratePanel from './ArticleGeneratePanel.vue'
import DailyOutputView from './DailyOutputView.vue'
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
    <PageTitle description="找选题、写文章、自动写稿，一条流水线" />
    <a-tabs v-model:activeKey="activeTab" @change="onTabChange">
      <a-tab-pane key="topics" tab="找选题">
        <a-segmented
          v-model:value="topicView"
          class="topic-switch"
          :options="topicOptions"
          @change="onTopicViewChange"
        />
        <KeywordLibraryView v-if="topicView === 'keywords'" embedded />
        <ClusterPanel v-else embedded />
      </a-tab-pane>
      <a-tab-pane v-if="canWriteArticles" key="writing" tab="写文章">
        <ArticleGeneratePanel embedded />
      </a-tab-pane>
      <a-tab-pane v-if="canReadAuto" key="auto" tab="自动写稿">
        <DailyOutputView embedded />
      </a-tab-pane>
    </a-tabs>
  </div>
</template>

<style scoped lang="less">
// 子视图原来都是独立页，嵌进来以后 tab 内容区自己承担左右留白
.content-studio-page {
  :deep(.ant-tabs-content-holder) {
    padding: 0 4px;
  }
}

.topic-switch {
  margin-bottom: 16px;
}
</style>
