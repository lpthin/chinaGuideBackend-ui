<template>
  <div class="dashboard">
    <!-- 页头：统一 PageTitle（标题 + 一句摘要）；右上收成「今日动态」与全屏唯一主按钮「新建」下拉 -->
    <PageTitle :summary="pageSummary">
      <template #extra>
        <div v-if="!isPlatformMode" class="page-actions">
          <a-button @click="activityOpen = true">
            <template #icon><BellOutlined /></template>
            今日动态
          </a-button>
          <UiPopover v-model:open="createOpen" placement="bottom-end" :width="232">
            <template #trigger="{ open }">
              <a-button type="primary" :aria-expanded="open" aria-haspopup="menu">
                <template #icon><PlusOutlined /></template>
                新建
                <DownOutlined class="page-actions__chev" />
              </a-button>
            </template>
            <div class="create-menu" role="menu" aria-label="新建">
              <button
                v-for="action in createActions"
                :key="action.key"
                type="button"
                role="menuitem"
                class="create-menu__item"
                @click="runCreate(action)"
              >
                <span class="create-menu__label">{{ action.label }}</span>
                <span class="create-menu__desc">{{ action.desc }}</span>
              </button>
            </div>
          </UiPopover>
        </div>
      </template>
    </PageTitle>

    <!-- 平台档：超管未选客户，整页是跨客户的平台总览；点客户行后切租户，这里换成租户视角 -->
    <PlatformOverview v-if="isPlatformMode" />

    <template v-else>
      <!-- 首屏主动作：今日待办（待审 / 草稿 / 待发布三行，点一行直接进入处理） + 今日产出与经营摘要 -->
      <div class="focus-grid">
        <section class="todo-card content-card">
          <div class="card-head">
            <div class="card-head__main">
              <h3 class="card-title">今日待办</h3>
              <span class="card-caption">审核优先 · 客户全部内容</span>
            </div>
            <span class="card-caption card-caption--hint">点一行直接进入处理</span>
          </div>
          <div class="todo-list" role="list" aria-label="今日待办">
            <button
              type="button"
              role="listitem"
              class="todo-row"
              :class="{ 'is-active': activeTodo === 'review' }"
              @click="openTodo('review', 'workspace-review')"
            >
              <span class="todo-row__icon"><ClockCircleOutlined /></span>
              <span class="todo-row__info">
                <span class="todo-row__label">待审核</span>
                <span class="todo-row__hint">审核通过后进入待发布队列</span>
              </span>
              <span class="todo-row__num">{{ counted('pendingReview', statsCard.data ? statsCard.data.pendingReview : null) }}</span>
              <ArrowRightOutlined class="todo-row__arrow" />
            </button>
            <button
              type="button"
              role="listitem"
              class="todo-row"
              :class="{ 'is-active': activeTodo === 'draft' }"
              @click="openTodo('draft', 'workspace-articles', { status: 'draft' })"
            >
              <span class="todo-row__icon"><EditOutlined /></span>
              <span class="todo-row__info">
                <span class="todo-row__label">草稿</span>
                <span class="todo-row__hint">继续写稿或提交审核</span>
              </span>
              <span class="todo-row__num">{{ counted('draftCount', statsCard.data ? statsCard.data.draftCount : null) }}</span>
              <ArrowRightOutlined class="todo-row__arrow" />
            </button>
            <button
              type="button"
              role="listitem"
              class="todo-row"
              :class="{ 'is-active': activeTodo === 'publish' }"
              @click="openTodo('publish', 'workspace-publish')"
            >
              <span class="todo-row__icon"><SendOutlined /></span>
              <span class="todo-row__info">
                <span class="todo-row__label">待发布</span>
                <span class="todo-row__hint">待发布队列在发布中心查看与处理</span>
              </span>
              <span class="todo-row__num todo-row__num--plain">—</span>
              <ArrowRightOutlined class="todo-row__arrow" />
            </button>
          </div>
          <div class="todo-links">
            <button class="todo-link" @click="goto('workspace-portal-analytics', { tab: 'citations' })">
              <span>引用与来源</span>
              <ArrowRightOutlined />
            </button>
            <button class="todo-link" @click="goto('workspace-geo-diagnostic', { tab: 'campaign' })">
              <span>GEO 战役</span>
              <ArrowRightOutlined />
            </button>
            <button class="todo-link" @click="goto('workspace-publish')">
              <span>发布记录</span>
              <ArrowRightOutlined />
            </button>
          </div>
        </section>

        <aside class="output-card content-card">
          <div class="card-head">
            <div class="card-head__main">
              <h3 class="card-title">今日产出与经营摘要</h3>
              <span class="card-caption">按当前客户汇总</span>
            </div>
          </div>
          <div class="output-grid">
            <div class="output-cell">
              <span class="output-cell__label">今日成文</span>
              <b class="output-cell__value">{{ counted('todayCount', statsCard.data ? statsCard.data.todayCount : null) }}</b>
            </div>
            <div class="output-cell">
              <span class="output-cell__label">本月成文</span>
              <b class="output-cell__value">{{ counted('monthCount', statsCard.data ? statsCard.data.monthCount : null) }}</b>
            </div>
            <div class="output-cell">
              <span class="output-cell__label">今日浏览</span>
              <b class="output-cell__value">{{ counted('pvToday', pvToday) }}</b>
            </div>
            <div class="output-cell">
              <span class="output-cell__label">独立访客</span>
              <b class="output-cell__value">{{ counted('uniqueVisitors', uniqueVisitors) }}</b>
            </div>
            <div class="output-cell">
              <span class="output-cell__label">发布成功</span>
              <b class="output-cell__value">{{ counted('publishSuccess', publishCard.data ? publishCard.data.successCount : null) }}</b>
            </div>
            <div class="output-cell">
              <span class="output-cell__label">发布失败</span>
              <b class="output-cell__value">{{ counted('publishFailed', publishCard.data ? publishCard.data.failedCount : null) }}</b>
            </div>
          </div>
          <div class="output-summary">
            <span>累计文章 <b>{{ statsCard.data ? formatMoney(statsCard.data.totalArticles) : '—' }}</b></span>
            <span>已发布 <b>{{ statsCard.data ? formatMoney(statsCard.data.publishedCount) : '—' }}</b></span>
            <span>关键词 <b>{{ kwCard.data ? formatMoney(kwCard.data.total) : '—' }}</b></span>
          </div>
        </aside>
      </div>

      <!-- 数字带：窗口概览。窗口控件只影响趋势与窗口类读数，长口径收进「今日动态」Sheet -->
      <section class="metric-band content-card">
        <div class="mb-head">
          <div class="mb-title">
            站点流量 · 近 {{ trendDays }} 天概览
            <span class="mb-scope">{{ trafficScopeText }}</span>
            <span v-if="trendCard.data" class="mb-range">{{ trendCard.data.from }} ~ {{ trendCard.data.to }}</span>
          </div>
          <div class="mb-tools">
            <!-- 这里只管流量类数字；内容类卡仍是客户级，不跟这个选择器混读（V260 §5.3） -->
            <a-select
              v-if="trafficScopes.multiSite"
              v-model:value="siteFilter"
              :options="siteOptions"
              class="mb-site-select"
              size="small"
              aria-label="站点流量范围"
              @change="handleSiteChange"
            />
            <a-radio-group v-model:value="trendDays" size="small" button-style="solid" class="chart-toggle">
              <a-radio-button :value="7">7天</a-radio-button>
              <a-radio-button :value="30">30天</a-radio-button>
              <a-radio-button :value="180">半年</a-radio-button>
            </a-radio-group>
          </div>
        </div>
        <div class="hero-metrics">
          <div class="hm"><b>{{ counted('pvToday', pvToday) }}</b><span>今日浏览</span></div>
          <div class="hm"><b>{{ counted('pvWindow', pvWindow) }}</b><span>近 {{ trendDays }} 天浏览</span></div>
          <div class="hm"><b>{{ counted('searchWindow', searchWindow) }}</b><span>搜索爬虫命中</span></div>
          <div class="hm hm--ai"><b>{{ counted('aiWindow', aiWindow) }}</b><span>AI 爬虫命中</span></div>
        </div>
      </section>

      <!-- 访问趋势：纯白内容卡，图表占满一列 -->
      <section class="hero-card content-card">
        <div class="card-head">
          <div class="card-head__main">
            <h3 class="card-title">访问趋势</h3>
            <span class="card-caption">{{ trafficScopeText }} · 埋点浏览与爬虫抓取分开算</span>
          </div>
        </div>
        <div class="hero-body">
          <div v-if="trendCard.loading && !trendCard.data" class="chart-skeleton">
            <i></i><i></i><i></i>
          </div>
          <div v-else-if="trendCard.denied" class="hero-state hero-state--denied">当前账号没有访问趋势的查看权限</div>
          <div v-else-if="trendCard.error" class="hero-state hero-state--error" :title="trendCard.error">
            读取失败
            <a-button size="small" type="link" @click.stop="loadTrend">重试</a-button>
          </div>
          <template v-else>
            <div ref="trendChartRef" class="hero-chart"></div>
            <div v-if="trendCard.data && trendCard.data.empty" class="hero-empty">
              {{ trafficScopeText }} · 近 {{ trendDays }} 天没有采集到访问数据
            </div>
          </template>
        </div>
      </section>

      <!-- 效果记分板：五块不等宽，主效果在前，语义色只走图标与细条 -->
      <section class="stat-row">
        <div class="stat-tile stat-tile--citation" @click="goto('workspace-portal-analytics', { tab: 'citations' })">
          <div class="st-head">
            <span class="st-icon"><RobotOutlined /></span>
            <span class="st-label">被 AI 引用</span>
            <a-tooltip v-if="citation.data">
              <template #title>
                <span>数据来自 GEO 诊断轮次（非全站埋点）<template v-if="citation.data.summary && citation.data.summary.probeCount > 0 && citation.data.summary.lastProbedAt">，截至 {{ formatDateTime(citation.data.summary.lastProbedAt) }}</template></span>
                <br v-if="citation.data.notice" />
                <span v-if="citation.data.notice">{{ citation.data.notice }}</span>
                <br v-if="citation.data.summary && citation.data.summary.lastProbeNotice" />
                <span v-if="citation.data.summary && citation.data.summary.lastProbeNotice">{{ citation.data.summary.lastProbeNotice }}</span>
              </template>
              <span class="st-note" @click.stop><InfoCircleOutlined /></span>
            </a-tooltip>
            <ArrowRightOutlined class="st-arrow" />
          </div>
          <div v-if="citation.loading && !citation.data" class="st-loading"><i></i><i></i></div>
          <div v-else-if="citation.denied" class="st-state st-state--denied">没有查看权限</div>
          <div v-else-if="citation.error" class="st-state st-state--error" :title="citation.error">
            读取失败
            <a-button size="small" type="link" @click.stop="loadCitation">重试</a-button>
          </div>
          <template v-else-if="citation.data">
            <template v-if="citation.data.summary">
              <div v-if="citation.data.summary.probeCount > 0" class="st-value">
                <span class="st-num">{{ counted('citedCallCount', citedCallCount) }}</span>
                <span class="st-unit">次</span>
              </div>
              <div v-else class="st-value"><span class="st-plain">未探测</span></div>
              <div class="st-sub" v-if="citation.data.summary.probeCount > 0">
                诊断 {{ citation.data.summary.probeCount }} 轮 · 对象 {{ citation.data.summary.citedTargets }}/{{ citation.data.summary.totalTargets }}
              </div>
              <div class="st-sub" v-else>还没发起过任何一轮引用探测</div>
            </template>
            <div v-else class="st-value">
              <span class="st-plain">{{ citation.data.notice || '当前客户还没有可统计的站点' }}</span>
            </div>
            <div v-if="citationDefaultSiteNote" class="st-sub st-sub--scope">{{ citationDefaultSiteNote }}</div>
          </template>
        </div>

        <div class="stat-tile stat-tile--bot" @click="goto('workspace-portal-analytics')">
          <div class="st-head">
            <span class="st-icon"><GlobalOutlined /></span>
            <span class="st-label">搜索引擎收录抓取</span>
            <a-tooltip>
              <template #title>服务端按 User-Agent 识别的搜索引擎抓取命中（只计 search-engine 分类），与经营大盘「AI 抓取与爬虫」里的搜索引擎收录同口径；不是页面浏览量，也不是搜索排名</template>
              <span class="st-note" @click.stop><InfoCircleOutlined /></span>
            </a-tooltip>
            <ArrowRightOutlined class="st-arrow" />
          </div>
          <div v-if="botCard.loading && !botCard.data" class="st-loading"><i></i><i></i></div>
          <div v-else-if="botCard.denied" class="st-state st-state--denied">没有查看权限</div>
          <div v-else-if="botCard.error" class="st-state st-state--error" :title="botCard.error">
            读取失败
            <a-button size="small" type="link" @click.stop="loadBot">重试</a-button>
          </div>
          <template v-else-if="botCard.data">
            <div class="st-value">
              <span class="st-num">{{ counted('searchEngineHits', botCard.data ? searchEngineHits : null) }}</span>
              <span class="st-unit">次</span>
            </div>
            <div class="st-sub">近 {{ trendDays }} 天命中 · {{ trafficScopeText }}</div>
          </template>
        </div>

        <div class="stat-tile stat-tile--today" @click="goto('workspace-portal-analytics')">
          <div class="st-head">
            <span class="st-icon"><EyeOutlined /></span>
            <span class="st-label">今日访问</span>
            <i class="live-dot" title="每分钟自动刷新"></i>
            <a-tooltip v-if="todayCard.data">
              <template #title>门户前端埋点 · 今日 {{ todayCard.data.from }} · {{ trafficScopeText }} · 每分钟自动刷新</template>
              <span class="st-note" @click.stop><InfoCircleOutlined /></span>
            </a-tooltip>
            <ArrowRightOutlined class="st-arrow" />
          </div>
          <div v-if="todayCard.loading && !todayCard.data" class="st-loading"><i></i><i></i></div>
          <div v-else-if="todayCard.denied" class="st-state st-state--denied">没有查看权限</div>
          <div v-else-if="todayCard.error" class="st-state st-state--error" :title="todayCard.error">
            读取失败
            <a-button size="small" type="link" @click.stop="loadToday">重试</a-button>
          </div>
          <template v-else-if="todayCard.data">
            <template v-if="!todayCard.data.empty">
              <div class="st-value">
                <span class="st-num">{{ counted('pvToday', pvToday) }}</span>
                <span class="st-unit">次浏览</span>
              </div>
              <div class="st-sub">独立访客 {{ formatMoney(todayCard.data.uniqueVisitors) }}</div>
            </template>
            <div v-else class="st-value"><span class="st-plain">今日暂未采集到浏览</span></div>
          </template>
        </div>

        <div class="stat-tile stat-tile--geo" @click="goto('workspace-geo-diagnostic', { tab: 'campaign' })">
          <div class="st-head">
            <span class="st-icon"><ThunderboltOutlined /></span>
            <span class="st-label">GEO 诊断</span>
            <a-tooltip v-if="geoCard.data && geoCard.data.report">
              <template #title>截至轮次完成时刻 {{ formatDateTime(geoCard.data.report.generatedAt) }}；比率明细在报告页</template>
              <span class="st-note" @click.stop><InfoCircleOutlined /></span>
            </a-tooltip>
            <ArrowRightOutlined class="st-arrow" />
          </div>
          <div v-if="geoCard.loading && !geoCard.data" class="st-loading"><i></i><i></i></div>
          <div v-else-if="geoCard.denied" class="st-state st-state--denied">没有查看权限</div>
          <div v-else-if="geoCard.error" class="st-state st-state--error" :title="geoCard.error">
            读取失败
            <a-button size="small" type="link" @click.stop="loadGeo">重试</a-button>
          </div>
          <template v-else-if="geoCard.data">
            <template v-if="geoCard.data.report">
              <div class="st-value">
                <span class="st-num">#{{ geoCard.data.runId }}</span>
              </div>
              <div class="st-sub">
                提问 {{ geoCard.data.report.callCount }} 次 · 失败 {{ geoCard.data.report.failedCallCount }}
                <a class="inline-link" @click.stop="goto('workspace-geo-campaign-report', { runId: String(geoCard.data.runId) })">看报告 →</a>
              </div>
            </template>
            <template v-else>
              <div class="st-value"><span class="st-plain">{{ geoCard.data.notice || '还没有跑完过 GEO 诊断' }}</span></div>
              <div class="st-sub">
                <a class="inline-link" @click.stop="goto('workspace-geo-diagnostic', { tab: 'campaign' })">去跑一轮 →</a>
              </div>
            </template>
          </template>
        </div>

        <div class="stat-tile stat-tile--seo" @click="goto('workspace-geo-diagnostic', { tab: 'seo', section: 'crawlability' })">
          <div class="st-head">
            <span class="st-icon"><SafetyCertificateOutlined /></span>
            <span class="st-label">SEO 体检</span>
            <a-tooltip v-if="seoCard.data && !seoCard.data.neverRun">
              <template #title>体检于 {{ formatDateTime(seoCard.data.measuredAt) }}；六项判据明细在体检页</template>
              <span class="st-note" @click.stop><InfoCircleOutlined /></span>
            </a-tooltip>
            <ArrowRightOutlined class="st-arrow" />
          </div>
          <div v-if="seoCard.loading && !seoCard.data" class="st-loading"><i></i><i></i></div>
          <div v-else-if="seoCard.denied" class="st-state st-state--denied">没有查看权限</div>
          <div v-else-if="seoCard.error" class="st-state st-state--error" :title="seoCard.error">读取失败</div>
          <template v-else-if="seoCard.data">
            <div v-if="seoCard.data.neverRun" class="st-value">
              <span class="st-plain">没跑过体检</span>
            </div>
            <template v-else>
              <div class="st-value">
                <span class="st-num">{{ counted('seoPass', seoCard.data.neverRun ? null : seoPass) }}</span>
                <span class="st-unit">/ {{ seoCard.data.items.length }} 项通过</span>
              </div>
              <div class="seo-dots">
                <i
                  v-for="item in seoCard.data.items"
                  :key="item.checkKey"
                  class="seo-dot"
                  :class="`seo-dot--${(item.verdict || 'NOT_MEASURED').toLowerCase()}`"
                  :title="`${item.label || item.checkKey}：${item.verdictLabel || item.verdict}`"
                ></i>
              </div>
            </template>
          </template>
        </div>
      </section>

      <!-- 内容生产线：三段用箭头表达管线，而不是三个等分按钮 -->
      <section class="prod-line content-card">
        <div class="card-head">
          <div class="card-head__main">
            <h3 class="card-title">内容生产线</h3>
            <span class="card-caption">热词 → 成文 → 发布 · 客户全部内容</span>
          </div>
        </div>
        <div class="pl-body">
          <button class="pb-seg" @click="goto('workspace-content-studio', { tab: 'topics', view: 'keywords' })">
            <span class="pb-label">热词库</span>
            <span class="pb-num">{{ kwCard.data ? formatMoney(kwCard.data.total) : '—' }}</span>
            <span class="pb-sub" v-if="kwCard.data">已成文 {{ kwCard.data.stage_articled }}</span>
          </button>
          <span class="pl-arrow"><ArrowRightOutlined /></span>
          <button class="pb-seg" @click="goto('workspace-articles')">
            <span class="pb-label">篇文章</span>
            <span class="pb-num">{{ statsCard.data ? formatMoney(statsCard.data.totalArticles) : '—' }}</span>
            <span class="pb-sub" v-if="statsCard.data">今日 {{ statsCard.data.todayCount }} · 本月 {{ statsCard.data.monthCount }}</span>
          </button>
          <span class="pl-arrow"><ArrowRightOutlined /></span>
          <button class="pb-seg" @click="goto('workspace-publish')">
            <span class="pb-label">平台发布</span>
            <span class="pb-num">
              <span class="ok">{{ publishCard.data ? formatMoney(publishCard.data.successCount) : '—' }}</span>
              <span class="pb-unit">成</span>
              <span class="bad">{{ publishCard.data ? formatMoney(publishCard.data.failedCount) : '' }}</span>
              <span v-if="publishCard.data" class="pb-unit">败</span>
            </span>
            <span class="pb-sub" v-if="publishCard.data">按发布任务计数 · 累计 {{ publishCard.data.total }}</span>
          </button>
        </div>
      </section>

      <!-- 今日动态 Sheet：通知、口径、站点完成度都收在这一层，首屏不再堆提示卡 -->
      <UiSheet
        v-model:open="activityOpen"
        title="今日动态"
        :width="520"
        confirm-text="知道了"
        :show-cancel="false"
        @confirm="activityOpen = false"
      >
        <div class="activity">
          <section class="activity-section">
            <h4 class="activity-section__title">通知</h4>
            <ul v-if="activityNotices.length" class="activity-list">
              <li v-for="(notice, index) in activityNotices" :key="index" class="activity-list__item">{{ notice }}</li>
            </ul>
            <p v-else class="activity-empty">今天没有新的通知。</p>
          </section>

          <section class="activity-section">
            <h4 class="activity-section__title">口径</h4>
            <dl class="activity-defs">
              <div class="activity-defs__row">
                <dt>站点流量</dt>
                <dd>与「经营大盘」同一口径：PV 来自门户前端埋点；搜索爬虫只计搜索引擎分类（不含 AI 抓取），AI 抓取单列；人工浏览与抓取不可相加。默认窗口同为近 30 天、全部语言，同站点可直接对账</dd>
              </div>
              <div class="activity-defs__row">
                <dt>被 AI 引用</dt>
                <dd>数据来自 GEO 诊断轮次（非全站埋点）<template v-if="citation.data && citation.data.summary && citation.data.summary.probeCount > 0 && citation.data.summary.lastProbedAt">，截至 {{ formatDateTime(citation.data.summary.lastProbedAt) }}</template></dd>
              </div>
              <div class="activity-defs__row">
                <dt>搜索引擎收录抓取</dt>
                <dd>服务端按 User-Agent 识别的搜索引擎抓取命中（只计 search-engine 分类），与经营大盘「AI 抓取与爬虫」里的搜索引擎收录同口径；不是页面浏览量，也不是搜索排名</dd>
              </div>
              <div class="activity-defs__row">
                <dt>今日访问</dt>
                <dd>门户前端埋点，每分钟自动刷新；今日口径为当天 0 点至当前。</dd>
              </div>
              <div class="activity-defs__row">
                <dt>GEO 诊断</dt>
                <dd>截至轮次完成时刻{{ geoCard.data && geoCard.data.report ? ` ${formatDateTime(geoCard.data.report.generatedAt)}` : '' }}；比率明细在报告页</dd>
              </div>
              <div class="activity-defs__row">
                <dt>SEO 体检</dt>
                <dd>六项判据明细在体检页{{ seoCard.data && !seoCard.data.neverRun ? `；体检于 ${formatDateTime(seoCard.data.measuredAt)}` : '' }}</dd>
              </div>
            </dl>
          </section>

          <section class="activity-section">
            <h4 class="activity-section__title">站点完成度</h4>
            <ul v-if="trafficScopes.sites.length" class="site-progress">
              <li v-for="site in trafficScopes.sites" :key="site.id" class="site-progress__item">
                <span class="site-progress__name">{{ site.name }}{{ site.primary ? '（主站）' : '' }}</span>
                <span class="site-progress__meta">{{ site.status === 'enabled' ? '启用中' : '已停用' }} · {{ site.delivered ? '已交付' : '未交付' }} · {{ (site.enabledLocales || site.locales || []).length }} 种语言</span>
              </li>
            </ul>
            <p v-else class="activity-empty">当前账号还没有可读的站点记录。</p>
          </section>
        </div>
      </UiSheet>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, nextTick, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { ECharts, EChartsOption } from 'echarts'
import { loadECharts } from '../../utils/echartsLoader'
import {
  RobotOutlined,
  GlobalOutlined,
  EyeOutlined,
  ThunderboltOutlined,
  SafetyCertificateOutlined,
  InfoCircleOutlined,
  ClockCircleOutlined,
  ArrowRightOutlined,
  BellOutlined,
  PlusOutlined,
  DownOutlined,
  EditOutlined,
  SendOutlined,
} from '@ant-design/icons-vue'
import { dashboardApi, keywordApi, publishApi } from '../../api'
import { citationApi, type CitationLatestSummary } from '../../api/citation'
import { analyticsApi, type AnalyticsBotSummary, type AnalyticsOverview, type AnalyticsScopes, type AnalyticsSiteScope, type AnalyticsTrendResult } from '../../api/analytics'
import { geoCrawlabilityApi, type CrawlabilitySnapshot } from '../../api/geoCrawlability'
import { geoCampaignApi, type GeoLatestReport } from '../../api/geoCampaign'
import { describeHttpError } from '../../api/http'
import { useAuthStore } from '../../stores/auth'
import { useAdminSkinStore } from '../../stores/adminSkin'
import type { DashboardStats } from '../../types/workspace'
import { formatDateTime, formatMoney } from '@/utils/format'
import { logError } from '../../utils/errorLog'
import PageTitle from '../../components/PageTitle.vue'
import PlatformOverview from './PlatformOverview.vue'
import { UiPopover, UiSheet } from '../../components/ui'

const router = useRouter()
const auth = useAuthStore()
const skinStore = useAdminSkinStore()

interface Card<T> { loading: boolean; error: string | null; data: T | null; denied: boolean }
const newCard = <T>(): Card<T> => reactive({ loading: false, error: null, data: null, denied: false })

async function loadCard<T>(card: Card<T>, fn: () => Promise<T>) {
  card.loading = true
  card.error = null
  card.denied = false
  try {
    card.data = await fn()
  } catch (error) {
    logError('workspace/dashboard-view', '卡片数据加载失败:', error)
    card.error = describeHttpError(error)
    card.data = null
  } finally {
    card.loading = false
  }
}

/**
 * 这一块的接口后端按权限码执法（analytics:view / seo:audit:view / geo:report:view）。
 * 明知这个账号进不来还去发请求，换来的是一屏「读取失败」：租户以为系统坏了，
 * 真实原因只是「没有这块权限」。所以先按码判定，不给权限就不发请求、也不谎报失败。
 * 码与后端 @RequirePermission 对齐，超管照旧直接放行。
 */
function loadIfAllowed<T>(card: Card<T>, permissionCode: string, fn: () => Promise<T>) {
  if (auth.isSuperAdmin || auth.hasPermission(permissionCode)) return loadCard(card, fn)
  card.loading = false
  card.error = null
  card.data = null
  card.denied = true
  return Promise.resolve()
}

const citation = newCard<CitationLatestSummary>()
const botCard = newCard<AnalyticsBotSummary>()
const todayCard = newCard<AnalyticsOverview>()
const seoCard = newCard<CrawlabilitySnapshot>()
const geoCard = newCard<GeoLatestReport>()
const kwCard = newCard<{ total: number; stage_new: number; stage_suggested: number; stage_articled: number }>()
const statsCard = newCard<DashboardStats>()
const publishCard = newCard<{ total: number; successCount: number; failedCount: number }>()
const trendCard = newCard<AnalyticsTrendResult>()

/**
 * 「站点流量」分区的范围（V260 §5.3）：与访问统计页同一个 `analytics/scopes` 口。
 * 0 = 全部站点；多站客户由后端 `defaultScope` 给 all，单站客户落到该站。
 * 加载失败时退回 all（与改造前的客户全量口径一致），不拦住其它卡片。
 */
function emptyScopes(): AnalyticsScopes {
  return { sites: [], defaultSiteId: null, defaultScope: 'all', multiSite: false, allSitesLabel: '全部站点' }
}
const trafficScopes = ref<AnalyticsScopes>(emptyScopes())
const siteFilter = ref(0)
/** 默认窗口与「经营大盘」一致（近 30 天，含今天），同站点同区间默认读数可直接对账 */
const trendDays = ref(30)
const siteIdParam = computed(() => (siteFilter.value > 0 ? siteFilter.value : undefined))
const selectedTrafficSite = computed<AnalyticsSiteScope | null>(
  () => trafficScopes.value.sites.find(site => site.id === siteFilter.value) ?? null,
)
const siteOptions = computed(() => [
  { label: trafficScopes.value.allSitesLabel || '全部站点', value: 0 },
  ...trafficScopes.value.sites.map(site => ({
    label: site.primary ? `${site.name}（主站）` : site.name,
    value: site.id,
  })),
])
/** 数字旁必须写清范围：all 档写「合计 N 个站」，单站档写站名（与访问统计页同一句话） */
const trafficScopeText = computed(() => {
  if (trafficScopes.value.multiSite && siteFilter.value === 0) {
    return trafficScopes.value.allSitesLabel
      || `全部站点（合计 ${trafficScopes.value.sites.length} 个站）`
  }
  return selectedTrafficSite.value?.name || trafficScopes.value.allSitesLabel || '全部站点'
})
/** 引用探测按站记录，all 档没法合计：固定默认站，并把「看的是哪家」写在卡片上 */
const citationDefaultSiteNote = computed(() => {
  if (!trafficScopes.value.multiSite || siteFilter.value !== 0) return ''
  const name = citation.data?.siteName
  return name ? `引用监测按站记录，当前显示默认站「${name}」` : ''
})

/** 平台档 = 超管且没选租户：/portal、/analytics、/geoseo 口在这一档全部调不动（Spec-I Q2a） */
const isPlatformMode = computed(() => auth.isSuperAdmin && auth.selectedTenantId === null)

/** 页头一句摘要：首屏先回答「今天先做什么、今天产出了什么」 */
const pageSummary = computed(() => {
  if (isPlatformMode.value) return '跨客户平台总览：先看平台用量与待处理事项，再点客户进入租户工作台。'
  if (statsCard.data) {
    return `今天待审核 ${statsCard.data.pendingReview} 篇、草稿 ${statsCard.data.draftCount} 篇；今日成文 ${statsCard.data.todayCount} 篇、本月累计 ${statsCard.data.monthCount} 篇。先处理待办，再看站点流量与经营摘要。`
  }
  return `待审核、草稿与近 ${trendDays.value} 天站点流量集中在这一屏，先处理待办，再看流量与效果。`
})

/** 页头入口与 Sheet 开关 */
const activityOpen = ref(false)
const createOpen = ref(false)
const activeTodo = ref('')

const createActions: Array<{ key: string; label: string; desc: string; route: string; query?: Record<string, string> }> = [
  { key: 'article', label: '新建文章', desc: '进入编辑页写一篇新文章', route: 'workspace-article-edit' },
  { key: 'studio', label: '写稿工作台', desc: '找选题、成文与自动写稿', route: 'workspace-content-studio', query: { tab: 'writing' } },
  { key: 'geo', label: '发起 GEO 诊断', desc: '跑一轮提问探测', route: 'workspace-geo-diagnostic', query: { tab: 'campaign' } },
  { key: 'publish', label: '打开发布中心', desc: '发布候选、待发布队列与发布记录', route: 'workspace-publish' },
]

function runCreate(action: { route: string; query?: Record<string, string> }) {
  createOpen.value = false
  goto(action.route, action.query)
}

function currentTenantId(): number | undefined {
  return auth.selectedTenantId ?? undefined
}

function toDayParam(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function windowDays(days: number): { from: string; to: string } {
  const to = new Date()
  // 按日历日回退（与经营大盘 dayjs().subtract(days-1,'day') 同一算法），跨夏令时也不会少一天
  const from = new Date(to.getFullYear(), to.getMonth(), to.getDate() - (days - 1))
  return { from: toDayParam(from), to: toDayParam(to) }
}

const searchEngineHits = computed(() => {
  const slice = botCard.data?.slices?.find(s => s.botCategory === 'search-engine')
  return slice ? slice.hits : 0
})

const seoPass = computed(() =>
  (seoCard.data?.items || []).filter(i => i.verdict === 'PASS').length
)

const pvToday = computed(() =>
  todayCard.data && !todayCard.data.empty ? todayCard.data.pageviews : null
)
const uniqueVisitors = computed(() =>
  todayCard.data && !todayCard.data.empty ? todayCard.data.uniqueVisitors : null
)
const citedCallCount = computed(() =>
  citation.data?.summary && citation.data.summary.probeCount > 0 ? citation.data.summary.citedCallCount : null
)

function trendSum(key: 'pageviews' | 'uniqueVisitors' | 'botHits' | 'aiCrawlerHits' | 'searchEngineHits'): number | null {
  const points = trendCard.data?.points
  if (!points) return null
  return points.reduce((acc, p) => acc + (p[key] || 0), 0)
}
const pvWindow = computed(() => trendSum('pageviews'))
const searchWindow = computed(() => trendSum('searchEngineHits'))
const aiWindow = computed(() => trendSum('aiCrawlerHits'))

/**
 * 首屏数字淡入计数一次：每格只在第一次拿到读数时从 0 数到终值，后续轮询/切站直接落终值。
 * 测试环境与系统「减少动态」偏好下不做计数，直接给终值（读数不延迟）。
 */
const countTargets = computed<Record<string, number | null>>(() => ({
  pvToday: pvToday.value,
  pvWindow: pvWindow.value,
  searchWindow: searchWindow.value,
  aiWindow: aiWindow.value,
  pendingReview: statsCard.data ? statsCard.data.pendingReview : null,
  draftCount: statsCard.data ? statsCard.data.draftCount : null,
  todayCount: statsCard.data ? statsCard.data.todayCount : null,
  monthCount: statsCard.data ? statsCard.data.monthCount : null,
  uniqueVisitors: uniqueVisitors.value,
  publishSuccess: publishCard.data ? publishCard.data.successCount : null,
  publishFailed: publishCard.data ? publishCard.data.failedCount : null,
  citedCallCount: citedCallCount.value,
  searchEngineHits: botCard.data ? searchEngineHits.value : null,
  seoPass: seoCard.data && !seoCard.data.neverRun ? seoPass.value : null,
}))

const displayedCounts = reactive<Record<string, number>>({})
const settledCounts = new Set<string>()
const countRafs = new Map<string, number>()

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function countUpAllowed(): boolean {
  const env = import.meta.env as Record<string, unknown>
  return env.MODE !== 'test'
    && !env.VITEST
    && typeof requestAnimationFrame === 'function'
    && !prefersReducedMotion()
}

watch(countTargets, (targets) => {
  const animate = countUpAllowed()
  for (const key of Object.keys(targets)) {
    const target = targets[key]
    if (target === null || target === undefined || !Number.isFinite(target)) continue
    if (settledCounts.has(key)) {
      const running = countRafs.get(key)
      if (running !== undefined) {
        cancelAnimationFrame(running)
        countRafs.delete(key)
      }
      displayedCounts[key] = target
      continue
    }
    settledCounts.add(key)
    if (!animate) {
      displayedCounts[key] = target
      continue
    }
    const from = displayedCounts[key] ?? 0
    displayedCounts[key] = from
    const startedAt = performance.now()
    const duration = 560
    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      displayedCounts[key] = Math.round(from + (target - from) * eased)
      if (progress < 1) countRafs.set(key, requestAnimationFrame(step))
      else countRafs.delete(key)
    }
    countRafs.set(key, requestAnimationFrame(step))
  }
}, { immediate: true })

function counted(key: string, target: number | null): string {
  if (target === null || !Number.isFinite(target)) return '—'
  return formatMoney(displayedCounts[key] ?? target)
}

/** 今日动态 Sheet 的通知：只念本页已读接口真给的 notice，不自己编 */
const activityNotices = computed<string[]>(() => {
  const list: string[] = []
  const citationNotice = citation.data?.notice
  if (citationNotice) list.push(citationNotice)
  const probeNotice = citation.data?.summary?.lastProbeNotice
  if (probeNotice) list.push(probeNotice)
  const geoNotice = geoCard.data?.notice
  if (geoNotice) list.push(geoNotice)
  return list
})

const loadCitation = () => loadIfAllowed(citation, 'analytics:view', () =>
  citationApi.summaryLatest(siteIdParam.value ? { siteId: siteIdParam.value } : {}))
const loadBot = () => loadIfAllowed(botCard, 'analytics:view', () =>
  analyticsApi.bot({ tenantId: currentTenantId(), siteId: siteIdParam.value, ...windowDays(trendDays.value) }))
const loadToday = () => {
  const day = toDayParam(new Date())
  return loadIfAllowed(todayCard, 'analytics:view', () =>
    analyticsApi.overview({ tenantId: currentTenantId(), siteId: siteIdParam.value, from: day, to: day }))
}
const loadSeo = () => loadIfAllowed(seoCard, 'seo:audit:view', () => geoCrawlabilityApi.latest())
const loadGeo = () => loadIfAllowed(geoCard, 'geo:report:view', () => geoCampaignApi.latestReport())
const loadKeywords = () => loadCard(kwCard, () => keywordApi.getLibraryStats(currentTenantId()))
const loadStats = () => loadCard(statsCard, () => dashboardApi.getStats(currentTenantId()))
const loadPublish = () => loadCard(publishCard, () => publishApi.recordStats({ tenantId: currentTenantId() }))
const loadTrend = () => loadIfAllowed(trendCard, 'analytics:view', () =>
  analyticsApi.trend({ tenantId: currentTenantId(), siteId: siteIdParam.value, ...windowDays(trendDays.value) }))

/** 先取站点范围再发流量请求：siteId 由所选档位决定，不能等页面画完才补 */
async function loadTrafficScopes(): Promise<void> {
  if (!auth.isSuperAdmin && !auth.hasPermission('analytics:view')) {
    trafficScopes.value = emptyScopes()
    siteFilter.value = 0
    return
  }
  try {
    const result = await analyticsApi.scopes({ tenantId: currentTenantId() })
    trafficScopes.value = result
    siteFilter.value = result.multiSite ? 0 : (result.defaultSiteId ?? result.sites[0]?.id ?? 0)
  } catch (error) {
    logError('workspace/dashboard-view', '统计范围加载失败:', error)
    trafficScopes.value = emptyScopes()
    siteFilter.value = 0
  }
}

/** 切站只换流量类四块（今日/爬虫/趋势/引用）；内容类与诊断卡不跟着动 */
async function handleSiteChange() {
  await Promise.all([loadCitation(), loadBot(), loadToday(), loadTrend()])
  nextTick(renderTrendChart)
}

const trendChartRef = ref<HTMLElement>()
let trendChart: ECharts | null = null
let trendObserver: ResizeObserver | null = null

/** 图表颜色也从令牌读，页面与图不再各挑一支蓝；令牌没加载时用兜底值（单测环境无 getComputedStyle 取值） */
function cssVar(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

function withAlpha(hex: string, alpha: number): string {
  const matched = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!matched) return hex
  const n = parseInt(matched[1], 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

async function renderTrendChart() {
  const result = trendCard.data
  if (!trendChartRef.value || !result) return
  const echarts = await loadECharts()
  if (!trendChartRef.value || !trendCard.data) return
  if (!trendChart) {
    trendChart = echarts.init(trendChartRef.value)
    // 卡片列宽由 grid 决定，进页那一下量到的宽度可能还不是最终值：跟着容器尺寸走，避免画布比内容区宽出去把末位刻度裁掉
    if (typeof ResizeObserver !== 'undefined') {
      trendObserver = new ResizeObserver(() => trendChart?.resize())
      trendObserver.observe(trendChartRef.value)
    }
  }
  const points = result.points || []
  const dates = points.map(p => p.date.slice(5))
  const cPrimary = cssVar('--ui-accent', '#0071ec')
  const cText2 = cssVar('--ui-label-2', 'rgba(60, 60, 67, 0.73)')
  const cMuted = cssVar('--ui-label-3', 'rgba(60, 60, 67, 0.5)')
  const cAi = cssVar('--ui-orange-text', '#b76300')
  const cLine = cssVar('--ui-hairline', 'rgba(60, 60, 67, 0.14)')
  const cSurface = cssVar('--ui-surface', '#ffffff')
  const area = new echarts.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: withAlpha(cPrimary, 0.14) },
    { offset: 1, color: withAlpha(cPrimary, 0) },
  ])
  const option: EChartsOption = {
    animationDuration: 500,
    tooltip: {
      trigger: 'axis',
      backgroundColor: cSurface,
      borderColor: cLine,
      borderWidth: 1,
      textStyle: { color: cssVar('--ui-label', '#1d1d1f'), fontSize: 12 },
      padding: [10, 14],
      extraCssText: 'box-shadow: var(--ui-shadow-popover); border-radius: var(--ui-radius-popper);',
    },
    legend: {
      data: ['浏览量', '独立访客', 'bot 抓取', 'AI 抓取'],
      right: 0,
      top: 0,
      icon: 'circle',
      itemWidth: 8,
      itemHeight: 8,
      itemGap: 18,
      textStyle: { color: cText2, fontSize: 12 },
    },
    grid: { left: 8, right: 8, top: 40, bottom: 4, containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: dates,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: cText2, fontSize: 12 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: cLine, type: 'dashed' } },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: cText2, fontSize: 12 },
    },
    series: [
      {
        name: '浏览量', type: 'line', smooth: 0.35, data: points.map(p => p.pageviews),
        lineStyle: { color: cPrimary, width: 2 }, itemStyle: { color: cPrimary },
        showSymbol: false, areaStyle: { color: area },
      },
      {
        name: '独立访客', type: 'line', smooth: 0.35, data: points.map(p => p.uniqueVisitors),
        lineStyle: { color: cText2, width: 1.5 }, itemStyle: { color: cText2 },
        showSymbol: false,
      },
      {
        name: 'bot 抓取', type: 'line', smooth: 0.35, data: points.map(p => p.botHits),
        lineStyle: { color: cMuted, width: 1.5, type: 'dashed' }, itemStyle: { color: cMuted },
        showSymbol: false,
      },
      {
        name: 'AI 抓取', type: 'line', smooth: 0.35, data: points.map(p => p.aiCrawlerHits),
        lineStyle: { color: cAi, width: 1.5, type: 'dashed' }, itemStyle: { color: cAi },
        showSymbol: false,
      },
    ],
  }
  trendChart.setOption(option, { notMerge: true })
}

watch(trendDays, async () => {
  await Promise.all([loadTrend(), loadBot()])
  nextTick(renderTrendChart)
})

const handleResize = () => trendChart?.resize()

function goto(name: string, params?: Record<string, string>) {
  if (name === 'workspace-geo-campaign-report' && params?.runId) {
    router.push({ name, params: { runId: params.runId } })
    return
  }
  router.push({ name, query: params })
}

/** 今日待办行点击：先落在选中态（视觉反馈），再进入对应处理页 */
function openTodo(key: string, name: string, params?: Record<string, string>) {
  activeTodo.value = key
  goto(name, params)
}

// AC-4：轮询只打「今日访问」这一个口；平台档与离页即停
let pollTimer: ReturnType<typeof setInterval> | null = null
function startPolling() {
  stopPolling()
  if (isPlatformMode.value) return
  pollTimer = setInterval(() => {
    loadToday()
  }, 60_000)
}
function stopPolling() {
  if (pollTimer !== null) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

async function refreshAll() {
  stopPolling()
  activeTodo.value = ''
  if (isPlatformMode.value) return
  // 站点范围先落定再发流量口，否则第一屏会按上一家的档位读数
  await loadTrafficScopes()
  await Promise.all([
    loadCitation(),
    loadBot(),
    loadToday(),
    loadSeo(),
    loadGeo(),
    loadKeywords(),
    loadStats(),
    loadPublish(),
    loadTrend(),
  ])
  nextTick(renderTrendChart)
  startPolling()
}

watch(() => auth.selectedTenantId, refreshAll)
// 换肤后趋势图跟着新令牌重画：图表颜色只在 renderTrendChart 里读一次 CSS 变量
watch(() => skinStore.skin, () => nextTick(renderTrendChart))

onMounted(() => {
  refreshAll()
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  stopPolling()
  window.removeEventListener('resize', handleResize)
  for (const handle of countRafs.values()) cancelAnimationFrame(handle)
  countRafs.clear()
  trendObserver?.disconnect()
  trendObserver = null
  trendChart?.dispose()
  trendChart = null
})
</script>

<style lang="less" scoped>
.dashboard {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  min-height: 100%;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

/* 内容卡统一定式：纯白、不透明、不模糊 */
.content-card {
  min-width: 0;
  padding: 14px 16px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}

/* ---------- 页头右侧动作（今日动态 + 新建下拉） ---------- */

.page-actions {
  display: flex;
  align-items: center;
  gap: 8px;

  &__chev {
    margin-left: 3px;
    font-size: 10px;
    color: var(--ui-label-2);
  }

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

.create-menu {
  display: flex;
  flex-direction: column;
  padding: 2px;

  &__item {
    display: flex;
    flex-direction: column;
    gap: 1px;
    width: 100%;
    padding: 7px 9px;
    text-align: left;
    font-family: inherit;
    border: 0;
    border-radius: var(--ui-radius-sm);
    background: transparent;
    cursor: pointer;
    transition: background var(--ui-dur-fast) ease;

    &:hover {
      background: var(--ui-fill-hover);
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: 1px;
    }
  }

  &__label {
    font-size: var(--ui-font-body);
    font-weight: 500;
    color: var(--ui-label);
  }

  &__desc {
    font-size: var(--ui-font-micro);
    line-height: 1.4;
    color: var(--ui-label-2);
  }
}

/* ---------- 通用卡头 ---------- */

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--ui-gap);
  margin-bottom: 10px;
}

.card-head__main {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.card-title {
  margin: 0;
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  letter-spacing: -0.015em;
  color: var(--ui-label);
}

.card-caption {
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  &--hint {
    color: var(--ui-label-3);
  }
}

/* ---------- 今日待办 + 今日产出与经营摘要 ---------- */

.focus-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(300px, 1fr);
  gap: var(--ui-gap);
  align-items: stretch;
}

.todo-card,
.output-card {
  display: flex;
  flex-direction: column;
}

.todo-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-bottom: 10px;
}

.todo-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: var(--ui-row-height);
  padding: 8px 10px;
  text-align: left;
  font-family: inherit;
  border: 0;
  border-radius: var(--ui-radius-sm);
  background: transparent;
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-fill-hover);

    .todo-row__arrow {
      opacity: 1;
      transform: translateX(0);
    }
  }

  &:active {
    transform: scale(0.995);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 1px;
  }

  &.is-active {
    background: var(--ui-accent-soft);

    .todo-row__icon,
    .todo-row__label,
    .todo-row__arrow {
      color: var(--ui-accent-text);
    }

    .todo-row__arrow {
      opacity: 1;
      transform: translateX(0);
    }
  }

  &__icon {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    font-size: 14px;
    color: var(--ui-label-2);
    background: var(--ui-fill-hover);
    border-radius: 50%;
  }

  &__info {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }

  &__label {
    font-size: var(--ui-font-body);
    font-weight: 600;
    color: var(--ui-label);
  }

  &__hint {
    font-size: var(--ui-font-micro);
    color: var(--ui-label-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__num {
    flex: none;
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.02em;
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;

    &--plain {
      color: var(--ui-label-3);
    }
  }

  &__arrow {
    flex: none;
    font-size: 12px;
    color: var(--ui-label-3);
    opacity: 0;
    transform: translateX(-4px);
    transition:
      opacity var(--ui-dur-fast) ease,
      transform var(--ui-dur-fast) ease;
  }
}

.todo-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 14px;
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid var(--ui-hairline);
}

.todo-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 0;
  font-family: inherit;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
  background: transparent;
  border: 0;
  cursor: pointer;
  transition: color var(--ui-dur-fast) ease;

  :deep(.anticon) {
    font-size: 11px;
  }

  &:hover {
    color: var(--ui-accent-text);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
    border-radius: var(--ui-radius-sm);
  }
}

.output-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px 10px;
}

.output-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 8px 10px;
  background: var(--ui-surface-subtle);
  border-radius: var(--ui-radius-tile);

  &__label {
    font-size: var(--ui-font-micro);
    line-height: 1.35;
    color: var(--ui-label-2);
    white-space: nowrap;
  }

  &__value {
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.02em;
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;
  }
}

.output-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid var(--ui-hairline);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);

  b {
    color: var(--ui-label);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
}

/* ---------- 站点流量数字带 ---------- */

.metric-band {
  padding: 12px 16px 14px;
}

.mb-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding-bottom: 12px;
}

.mb-title {
  flex: 1;
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  font-size: var(--ui-font-caption);
  font-weight: 600;
  color: var(--ui-label-2);

  .mb-range {
    font-size: var(--ui-font-micro);
    font-weight: 400;
    color: var(--ui-label-3);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mb-scope {
    font-size: var(--ui-font-micro);
    font-weight: 400;
    color: var(--ui-label-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

:deep(.mb-site-select) {
  width: 200px;

  .ant-select-selection-item {
    font-size: var(--ui-font-caption);
  }
}

.mb-tools {
  display: flex;
  align-items: center;
  gap: 10px;
}

.hero-metrics {
  display: flex;
  align-items: stretch;

  .hm {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding-left: 14px;

    & + .hm {
      border-left: 1px solid var(--ui-hairline);
    }

    b {
      font-size: var(--ui-font-metric);
      font-weight: var(--ui-font-metric-weight);
      line-height: var(--ui-font-metric-line);
      letter-spacing: -0.02em;
      color: var(--ui-label);
      font-variant-numeric: tabular-nums;
    }

    span {
      font-size: var(--ui-font-caption);
      line-height: var(--ui-font-caption-line);
      color: var(--ui-label-2);
    }

    &--ai b {
      color: var(--ui-accent-text);
    }
  }
}

:deep(.chart-toggle) {
  .ant-radio-button-wrapper {
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);

    &:not(.ant-radio-button-wrapper-checked):hover {
      color: var(--ui-accent-text);
    }
  }

  .ant-radio-button-wrapper-checked {
    background: var(--ui-accent-fill);
    border-color: var(--ui-accent-fill);
    color: #ffffff;
  }
}

/* ---------- 访问趋势 ---------- */

.hero-card {
  display: flex;
  flex-direction: column;
}

.hero-body {
  position: relative;
  flex: 1;
  min-height: 0;
}

.hero-chart {
  width: 100%;
  height: 264px;
}

.hero-state {
  height: 264px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ui-label-2);
  font-size: var(--ui-font-body);

  &--error {
    color: var(--ui-danger-text);
  }

  /* 没有权限不是坏了：灰色说「这块不给这个账号看」，别用报错的红去骗运营 */
  &--denied {
    color: var(--ui-label-3);
  }
}

.hero-empty {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ui-label-2);
  font-size: var(--ui-font-body);
  background: var(--ui-surface);
}

/* 骨架屏：数据没到也不摆一句「加载中…」 */
.chart-skeleton {
  height: 264px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 14px;
  padding: 14px 0;

  i {
    display: block;
    height: 10px;
    border-radius: var(--ui-radius-sm);
    background: var(--ui-fill);
    animation: shimmer 1.4s ease-in-out infinite;
  }

  i:nth-child(1) { width: 62%; }
  i:nth-child(2) { width: 88%; }
  i:nth-child(3) { width: 46%; }
}

/* ---------- 效果记分板 ---------- */

.stat-row {
  display: grid;
  grid-template-columns: 1.35fr 1fr 1fr 1.15fr 1.15fr;
  gap: var(--ui-gap);
}

.stat-tile {
  --tile-color: var(--ui-label-2);
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 12px 14px;
  cursor: pointer;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-fast) ease;

  &:hover {
    box-shadow: var(--ui-shadow-card-hover);
    transform: translateY(-2px);

    .st-arrow {
      opacity: 1;
      transform: translateX(0);
    }
  }

  &:active {
    transform: scale(0.995);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  .st-head {
    display: flex;
    align-items: center;
    gap: 6px;

    .st-icon {
      display: inline-flex;
      align-items: center;
      font-size: 15px;
      color: var(--tile-color);
    }

    .st-label {
      flex: 1;
      font-size: var(--ui-font-caption);
      font-weight: 600;
      color: var(--ui-label-2);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .st-note {
      font-size: var(--ui-font-caption);
      color: var(--ui-label-3);
      cursor: help;

      &:hover {
        color: var(--tile-color);
      }
    }
  }

  .st-arrow {
    font-size: var(--ui-font-caption);
    color: var(--ui-label-3);
    opacity: 0;
    transform: translateX(-4px);
    transition:
      opacity var(--ui-dur-fast) ease,
      transform var(--ui-dur-fast) ease;
  }

  .live-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--ui-green-text);
    animation: livePulse 1.8s ease-in-out infinite;
  }

  .st-value {
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-height: 38px;

    .st-num {
      font-size: var(--ui-font-metric);
      font-weight: var(--ui-font-metric-weight);
      line-height: var(--ui-font-metric-line);
      letter-spacing: -0.02em;
      color: var(--ui-label);
      font-variant-numeric: tabular-nums;
    }

    .st-unit {
      font-size: var(--ui-font-caption);
      color: var(--ui-label-2);
    }

    .st-plain {
      font-size: var(--ui-font-body);
      font-weight: 600;
      line-height: 1.5;
      color: var(--ui-label);
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
  }

  .st-sub {
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);

    &--scope {
      color: var(--ui-label-3);
    }

    .inline-link {
      margin-left: 4px;
      font-weight: 600;
      color: var(--tile-color);
      cursor: pointer;
      white-space: nowrap;
    }
  }

  .st-state {
    padding: 14px 0;
    font-size: var(--ui-font-body);
    color: var(--ui-label-2);

    &--error {
      color: var(--ui-danger-text);
    }

    &--denied {
      color: var(--ui-label-3);
    }
  }

  .st-loading {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 0 14px;

    i {
      display: block;
      height: 10px;
      border-radius: var(--ui-radius-sm);
      background: var(--ui-fill);
      animation: shimmer 1.4s ease-in-out infinite;
    }

    i:nth-child(1) { width: 46%; }
    i:nth-child(2) { width: 72%; }
  }

  .seo-dots {
    display: flex;
    gap: 6px;

    .seo-dot {
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: var(--ui-label-3);
      cursor: help;
      transition: transform var(--ui-dur-fast) ease;

      &:hover {
        transform: scale(1.25);
      }

      &--pass { background: var(--ui-green-text); }
      &--warn { background: var(--ui-orange-text); }
      &--fail { background: var(--ui-danger-text); }
    }
  }

  &--citation { --tile-color: var(--ui-accent-text); }
  &--bot { --tile-color: var(--ui-accent); }
  &--today { --tile-color: var(--ui-green-text); }
  &--geo { --tile-color: var(--ui-orange-text); }
  &--seo { --tile-color: var(--ui-label-2); }
}

/* ---------- 内容生产线 ---------- */

.prod-line {
  padding: 14px 16px;
}

.pl-body {
  display: grid;
  /* 箭头列加宽到 36px，给分段悬浮底色的左扩留出余量，不会顶到箭头 */
  grid-template-columns: 1fr 36px 1fr 36px 1fr;
  align-items: center;
}

.pl-arrow {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-3);
}

.pb-seg {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  /* 悬浮底色往左多探出去一截，文字仍与卡片标题左对齐，避免底色紧贴文字显得死板 */
  margin-left: -12px;
  padding: 4px 12px;
  text-align: left;
  font-family: inherit;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: var(--ui-radius-tile);
  transition: background var(--ui-dur-fast) ease;

  &:hover {
    background: var(--ui-fill-hover);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 1px;
  }

  .pb-label {
    font-size: var(--ui-font-caption);
    font-weight: 600;
    color: var(--ui-label-2);
  }

  .pb-num {
    display: flex;
    align-items: baseline;
    gap: 3px;
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.02em;
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;

    .pb-unit {
      font-size: var(--ui-font-caption);
      font-weight: 400;
      color: var(--ui-label-2);
    }

    .pb-unit + .bad {
      margin-left: 6px;
    }

    .ok { color: var(--ui-green-text); }
    .bad { color: var(--ui-danger-text); }
  }

  .pb-sub {
    font-size: var(--ui-font-caption);
    color: var(--ui-label-3);
  }
}

/* ---------- 今日动态 Sheet 内容 ---------- */

.activity {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.activity-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;

  &__title {
    margin: 0;
    font-size: var(--ui-font-micro);
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--ui-label-3);
  }
}

.activity-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;

  &__item {
    padding: 8px 10px;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label);
    background: var(--ui-surface-subtle);
    border-radius: var(--ui-radius-field);
  }
}

.activity-empty {
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-3);
}

.activity-defs {
  display: flex;
  flex-direction: column;
  margin: 0;

  &__row {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 10px;
    padding: 7px 0;
    border-bottom: 1px solid var(--ui-hairline);
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);

    &:last-child {
      border-bottom: 0;
    }

    dt {
      color: var(--ui-label-3);
    }

    dd {
      margin: 0;
      color: var(--ui-label);
    }
  }
}

.site-progress {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;

  &__item {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 10px;
    background: var(--ui-surface-subtle);
    border-radius: var(--ui-radius-field);
  }

  &__name {
    font-size: var(--ui-font-body);
    font-weight: 500;
    color: var(--ui-label);
  }

  &__meta {
    font-size: var(--ui-font-micro);
    color: var(--ui-label-2);
    text-align: right;
  }
}

/* ---------- 进入动效 ---------- */

.focus-grid > *,
.metric-band,
.hero-card,
.stat-tile,
.prod-line {
  animation: card-in var(--ui-dur-popover) ease backwards;
}

.stat-tile:nth-child(2) { animation-delay: 0.03s; }
.stat-tile:nth-child(3) { animation-delay: 0.06s; }
.stat-tile:nth-child(4) { animation-delay: 0.09s; }
.stat-tile:nth-child(5) { animation-delay: 0.12s; }

@keyframes card-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes shimmer {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}

@keyframes livePulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}

@media (max-width: 1280px) {
  .stat-row {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .focus-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .hero-metrics {
    flex-wrap: wrap;
    gap: 12px;

    .hm {
      flex: 1 1 40%;
      padding-left: 0;

      & + .hm {
        border-left: none;
      }
    }
  }
}

@media (max-width: 768px) {
  .stat-row {
    grid-template-columns: minmax(0, 1fr);
  }

  .output-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pl-body {
    grid-template-columns: 1fr;
    gap: 6px;

    .pl-arrow {
      transform: rotate(90deg);
    }
  }

  .activity-defs__row {
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }

  .stat-tile:hover,
  .stat-tile:active,
  .todo-row:active,
  .seo-dot:hover {
    transform: none;
  }
}
</style>
