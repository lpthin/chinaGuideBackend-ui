<template>
  <div class="model-usage-page">
    <PageTitle>
      <template #extra>
        <div class="header-tools">
          <UiPopover v-model:open="rangeOpen" placement="bottom-end" :width="320" aria-label="时间范围">
            <template #trigger="{ open: isOpen }">
              <button
                type="button"
                class="glass-control"
                :class="{ 'is-active': isOpen }"
                :aria-expanded="isOpen"
                aria-haspopup="dialog"
              >
                <span>时间范围 · {{ rangeLabel }}</span>
                <DownOutlined class="glass-control__chev" />
              </button>
            </template>
            <div class="popover-panel">
              <div class="popover-panel__head">
                <strong>时间范围</strong>
                <small>只作用于这一屏的取数区间，卡片标题跟着一起变</small>
              </div>
              <a-range-picker
                v-model:value="dateRange"
                :presets="dateRanges"
                @change="handleDateChange"
              />
              <p class="popover-note">
                选完区间后点下面那一排的「查询」重新取数；今日 / 本周 / 本月 / 近7天 / 近30天 五个快捷档也在那一排。
              </p>
              <div class="popover-panel__foot">
                <button type="button" class="ghost-control" @click="rangeOpen = false">收起</button>
              </div>
            </div>
          </UiPopover>

          <button
            type="button"
            class="glass-control glass-control--icon"
            :class="{ 'is-spinning': loading }"
            aria-label="刷新"
            title="刷新"
            @click="handleSearch"
          >
            <ReloadOutlined />
          </button>

          <button type="button" class="glass-control" @click="detailDrawerOpen = true">
            <span>用量明细</span>
          </button>

          <button type="button" class="glass-control" @click="basisSheetOpen = true">
            <span>计费口径</span>
          </button>
        </div>
      </template>
    </PageTitle>

    <!-- 这一屏所有「总数」取的是哪一段，由后端随响应说回来，界面照念（不写死「本月」） -->
    <div v-if="windowText" class="usage-window">{{ windowText }}</div>
    <!-- 平台档（超管没选客户）这四格与调用日志按全部客户合计；额度那两块按客户分账，读不到 -->
    <div v-if="isPlatformMode" class="usage-window usage-window--platform">
      当前：全部客户合计。上方四格、趋势与调用日志是各家相加；
      右栏「本月额度（两池分账）」和 GEO 池水位按客户分账，请先在右上角选择客户再读、再设。
    </div>

    <a-spin :spinning="loading">
      <div class="usage-body">
        <!-- 范围工具条：录旧的五个快捷档仍是按钮（文案与点击后的取数口径一字未改），
             自定义区间收进右上角的「时间范围」Popover；主按钮全屏只有「查询」这一颗 -->
        <div class="scope-bar">
          <div class="scope-bar__left">
            <span class="filter-label">日期范围：</span>
            <a-space>
              <a-button
                size="small"
                :class="{ 'preset-btn--active': quickDate === 'today' }"
                @click="setQuickDate('today')"
              >
                今日
              </a-button>
              <a-button
                size="small"
                :class="{ 'preset-btn--active': quickDate === 'week' }"
                @click="setQuickDate('week')"
              >
                本周
              </a-button>
              <a-button
                size="small"
                :class="{ 'preset-btn--active': quickDate === 'month' }"
                @click="setQuickDate('month')"
              >
                本月
              </a-button>
              <a-button
                size="small"
                :class="{ 'preset-btn--active': quickDate === '7d' }"
                @click="setQuickDate('7d')"
              >
                近7天
              </a-button>
              <a-button
                size="small"
                :class="{ 'preset-btn--active': quickDate === '30d' }"
                @click="setQuickDate('30d')"
              >
                近30天
              </a-button>
            </a-space>
          </div>
          <div class="scope-bar__actions">
            <a-space>
              <a-button @click="resetFilter">
                <template #icon><ReloadOutlined /></template>
                重置
              </a-button>
              <a-button type="primary" @click="handleSearch">
                <template #icon><SearchOutlined /></template>
                查询
              </a-button>
            </a-space>
          </div>
        </div>

        <!-- 统计口读失败时整排退化成一句「读取失败」：四格 ¥0.00 / 0 / 0 / 0.0% 读起来像「这个月一次都没调用」，
             而真相是那一次请求没回来。三态语义不许互换，所以这里走 StateBlock 的 error 态。 -->
        <div v-if="!statsError" class="kpi-grid">
          <div class="stat-tile stat-card main-stat">
            <div class="stat-content">
              <div class="stat-icon stat-icon--cost">
                <DollarOutlined />
              </div>
              <div class="stat-info">
                <!--
                  Q-P7-6a 起这一格不再恒念「¥0.00」；P9-A 起它有真来源：ModelPricing 按
                  「这一笔当时那台模型的单价」把 cost_estimate 算死再落库。
                  于是这里的三态是准的：数字 = 窗口里定价模型的钱；¥0.00 = 那些模型真免费；
                  「未配价」= 窗口里全是没定价的模型（一行 NULL 都没有），不是「花费为 0」。
                  0 是一个数，而真相是「没有这个数」，两者不许互换（§9.6 同一条纪律）。
                  「未配价」这个词 2026-10-16 换的：这一屏另有一批正经的「未统计」（环比、那两率后端
                  没有口径），钱这一路要是也念「未统计」，客户就分不清是没测还是没配价。
                -->
                <div class="stat-value" :class="{ 'stat-value--none': !hasStat('totalCost') }">
                  {{ hasStat('totalCost') ? formatYuan(totalCost) : '未配价' }}
                </div>
                <div class="stat-title">{{ rangeLabel }}总费用</div>
                <div v-if="hasStat('costGrowth')" class="stat-trend up">
                  <ArrowUpOutlined /> {{ costGrowth }}% 较上月
                </div>
                <!-- 批 2 UI 收敛：原来四行的口径说明收进 ⓘ（卡片横向溢出就是它撑的）；
                     class="stat-note" 保留——守卫测试按它取「扣费流水」那句，文本一字不变 -->
                <ExplainHint
                  v-if="!hasStat('totalCost')"
                  class="stat-note"
                  :text="UNPRICED_HINT"
                />
              </div>
            </div>
          </div>

          <div class="stat-tile stat-card">
            <div class="stat-content">
              <div class="stat-icon stat-icon--token">
                <BlockOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ totalTokens.toLocaleString() }}</div>
                <div class="stat-title">{{ rangeLabel }} Token 消耗</div>
                <div v-if="hasStat('tokenGrowth')" class="stat-trend up">
                  <ArrowUpOutlined /> {{ tokenGrowth }}% 较上月
                </div>
              </div>
            </div>
          </div>

          <div class="stat-tile stat-card">
            <div class="stat-content">
              <div class="stat-icon stat-icon--calls">
                <ApiOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ totalCalls.toLocaleString() }}</div>
                <div class="stat-title">{{ rangeLabel }}调用次数</div>
                <div v-if="hasStat('callGrowth')" class="stat-trend up">
                  <ArrowUpOutlined /> {{ callGrowth }}% 较上月
                </div>
              </div>
            </div>
          </div>

          <div class="stat-tile stat-card">
            <div class="stat-content">
              <div class="stat-icon stat-icon--success">
                <CheckCircleOutlined />
              </div>
              <div class="stat-info">
                <div class="stat-value">{{ successRate.toFixed(1) }}%</div>
                <div class="stat-title">{{ rangeLabel }}调用成功率</div>
                <div v-if="hasStat('successRateGrowth')" class="stat-trend" :class="successRateGrowth >= 0 ? 'up' : 'down'">
                  <ArrowUpOutlined v-if="successRateGrowth >= 0" />
                  <ArrowDownOutlined v-else />
                  {{ Math.abs(successRateGrowth).toFixed(1) }}% 较昨日
                </div>
              </div>
            </div>
          </div>
        </div>
        <UiCard v-else class="state-card" padding="md">
          <StateBlock
            state="error"
            title="这屏的统计没读到"
            detail="总费用、Token、调用次数、成功率这四格要的是 /ai/model/stats 那一条聚合，它这一次没回来。"
            next="点右上角「查询」重试；持续失败把本页右下角的 traceId 连同时间点提交工单。"
          />
        </UiCard>

        <!-- M-P27-B：这一屏的 Token 数加的是流水表的字数尺估算（提示词字数除以 4），不是网关实报。
             这句话由 /ai/model/stats 随数发回来，界面不抄第二份。 -->
        <TokenBasisNote v-if="!statsError" :text="statsTokenBasis" />
        <div v-if="!statsError" class="split-grid">
          <a-card title="今日用量" :bordered="false" class="panel-card">
            <!--
              接口没给「今日」这一档（它给的是所选区间的合计），所以这里不许再拿初始值 0 顶上去。
              同一个卡片的三个数一起退化成一块说明，比三格「0 / 0 / ¥0.00」诚实。
            -->
            <div v-if="hasStat('todayTokens')" class="mini-stat-row">
              <div class="mini-stat">
                <div class="mini-value">{{ todayStats.tokens.toLocaleString() }}</div>
                <div class="mini-label">今日 Token</div>
                <div class="mini-diff" :class="todayStats.tokenGrowth >= 0 ? 'up' : 'down'">
                  {{ todayStats.tokenGrowth >= 0 ? '+' : '' }}{{ todayStats.tokenGrowth.toFixed(1) }}%
                </div>
              </div>
              <div class="mini-stat">
                <div class="mini-value">{{ todayStats.calls.toLocaleString() }}</div>
                <div class="mini-label">今日调用</div>
                <div class="mini-diff" :class="todayStats.callGrowth >= 0 ? 'up' : 'down'">
                  {{ todayStats.callGrowth >= 0 ? '+' : '' }}{{ todayStats.callGrowth.toFixed(1) }}%
                </div>
              </div>
              <div class="mini-stat">
                <div class="mini-value">{{ formatYuan(todayStats.cost) }}</div>
                <div class="mini-label">今日费用</div>
                <div class="mini-diff" :class="todayStats.costGrowth >= 0 ? 'up' : 'down'">
                  {{ todayStats.costGrowth >= 0 ? '+' : '' }}{{ todayStats.costGrowth.toFixed(1) }}%
                </div>
              </div>
            </div>
            <StateBlock
              v-else
              state="not-measured"
              title="今日这一档没有数据源"
              detail="接口给的是所选区间的合计，没有单独按「今天」切的一组数，也不含环比。"
              next="把上面的日期切到「今日」，这一屏的数就是今天的；要一格常驻的今日数，得后端补一条按日聚合的口径。"
            />
          </a-card>

          <a-card :title="pools.length ? '本月额度（两池分账）' : `${rangeLabel}预算`" :bordered="false" class="panel-card">
            <!--
              两条路各有各的出处，界面不许把它们混成一句：
              1. 下面这块「本月额度」读的是 /billing/stats/overview 的 pools（G4 拆池之后两池各有一个
                 月度水位、各有一本已用账），它是 token，不是钱；没选租户时后端不回填这两格，
                 于是这块根本不存在（宁可不念，也不许拿全租户的流水除以一个不知道是谁的额度）。
              2. 原来那格 ¥预算：budgetUsed / budgetTotal 由 /ai/model/stats 回，回不来就走
                 StateBlock（那一格以前稳定显示「已使用 ¥0.00 / ¥0」「剩余 ¥0.00」「可使用 NaN 天」——
                 三个假数加一次 NaN，0 是一个数而真相是「没有这个数」）。
            -->
            <div v-if="pools.length" class="pool-list">
              <div v-for="pool in pools" :key="pool.usageType" class="pool-row">
                <div class="pool-head">
                  <span class="pool-name">{{ pool.poolLabel }}</span>
                  <!-- 三态各有各的念法（V158 / N2）：有上限念数，没上限念「不限制」，接口没回才念占位符 -->
                  <span v-if="poolIsUnlimited(pool)" class="pool-nums">
                    未设月度上限，不限制 · 本月已用
                    {{ pool.usedTokens?.toLocaleString() ?? PH_DASH }} Token
                  </span>
                  <span v-else class="pool-nums">
                    剩余 {{ pool.remainingTokens?.toLocaleString() ?? PH_DASH }} / 本月已用
                    {{ pool.usedTokens?.toLocaleString() ?? PH_DASH }} · 月度额度
                    {{ pool.monthlyQuota?.toLocaleString() ?? PH_DASH }} Token
                  </span>
                </div>
                <!-- 没有上限就没有「用了百分之几」这个数：那根条子的分母不存在。
                     画一条 0% 的条子读起来是「一分钱都没花」，而这一行的真相常常是已经花掉了几十万 -->
                <a-progress
                  v-if="!poolIsUnlimited(pool)"
                  :percent="poolUsedPercent(pool)"
                  :stroke-color="poolUsedPercent(pool) >= 90 ? '#d4380d' : '#1677ff'"
                  :show-info="false"
                />
                <div v-else class="pool-unlimited">
                  这一池没有上限可除，所以不算已用占比——不是 0%，是「没人设过上限」。
                </div>
                <div class="pool-ledger">
                  本月这一池的扣费流水 {{ pool.monthCount?.toLocaleString() ?? PH_DASH }} 笔、合计
                  {{ pool.monthTokenAmount?.toLocaleString() ?? PH_DASH }} Token<span
                    v-if="pool.usageType === 'AI_TOKEN'"
                  >（含拆池之前那几笔——它们没记池子，按当时的口径算进通用池）</span>。
                </div>
              </div>
              <div class="pool-note">
                两池分账：GEO 诊断花的钱不挤文章生成的额度，反过来也一样。
                通用池的水位跟着这个客户的计费套餐；GEO 那一池由超级管理员在本页设，
                <b>没设 = 不限制</b>（不是「额度为 0」，也不会去跟套餐的数）。
              </div>
              <!--
                N-P9d-3（2026-10-06 拍板「保持两条账，界面写明出处不同」）：这块的「已用」与上方那格
                「总费用」读的不是同一张表 —— 钱按每一次出网逐笔算，额度只由真正扣它的流水线写。
                两块对不上是口径不同，不许读成「漏记」或「额度扣错了」。
              -->
              <div class="pool-note">
                这一块和上方那格「{{ rangeLabel }}总费用」<b>不是同一本账</b>：费用按每一次出网逐笔记
                （正文生成、翻译、内容安全、评论种子与审查都在内），而这里的「已用」只有会扣额度的那几类调用才涨。
                2026-10-06 现场实测：一次生成新增 3 行出网留痕，这一池的已用增量是 0。
                两块数字对不上是口径不同，不是漏记。
              </div>

              <!--
                超管写入口（V158 / N2 拍板：「留给后端（超级管理员）设置」）。
                这句话要成立，必须有一处界面能写——水位只住在 application.yml 里，
                就等于留给一个既不持有 YAML、也无法重启服务的人设置。
                判据一条都不在这里重复实现：能不能存、留空算什么，以接口回的那句 note 为准。
              -->
              <div v-if="authStore.isSuperAdmin" class="geo-quota-setter">
                <div class="geo-quota-setter__title">设置 GEO 诊断池的月度上限（仅超级管理员）</div>
                <a-space>
                  <a-input-number
                    v-model:value="geoQuotaInput"
                    :min="1"
                    :step="10000"
                    :controls="false"
                    placeholder="留空 = 不限制"
                    style="width: 180px"
                  />
                  <a-button :loading="geoQuotaSaving" :disabled="geoQuotaSaving" @click="saveGeoQuota">保存</a-button>
                  <a-button :loading="geoQuotaSaving" :disabled="geoQuotaSaving" @click="clearGeoQuota">清空（改为不限制）</a-button>
                </a-space>
                <div v-if="geoQuota" class="geo-quota-setter__now">{{ geoQuotaNowText }}</div>
                <!-- 「为什么现在是这个数」与「去哪儿设」都由后端发原文，界面不拼第二份规则 -->
                <div v-if="geoQuota?.note" class="geo-quota-setter__note">{{ geoQuota.note }}</div>
                <div v-if="geoQuota" class="geo-quota-setter__who">{{ geoQuotaWhoText }}</div>
              </div>
            </div>
            <div v-else-if="hasStat('budgetTotal')" class="budget-container">
              <div class="budget-info">
                <span class="budget-label">已使用</span>
                <span class="budget-value">¥{{ budgetUsed.toFixed(2) }}</span>
                <span class="budget-label">/ ¥{{ budgetTotal }}</span>
              </div>
              <a-progress
                :percent="Math.round((budgetUsed / budgetTotal) * 100)"
                :stroke-color="getBudgetColor()"
                :show-info="false"
                style="margin-top: 12px"
              />
              <div class="budget-remaining">
                剩余 ¥{{ (budgetTotal - budgetUsed).toFixed(2) }}
                <!-- 一次都没花的时候「可用天数」是除以 0，会念成 Infinity 天；没有消耗就不算这一句 -->
                <span v-if="budgetUsed > 0" class="budget-days">预计可使用 {{ Math.ceil((budgetTotal - budgetUsed) / (budgetUsed / (new Date().getDate()))) }} 天</span>
                <span v-else class="budget-days">这一段还没有消耗，不算可用天数</span>
              </div>
            </div>
            <StateBlock
              v-else
              state="not-measured"
              title="预算那一格还没有接上额度口径"
              detail="这一格要的是钱（¥），而 /ai/model/stats 从来没回 budgetTotal；以前显示的 ¥0 是初始值，不是「没花钱」。Token 那一口径现在有了：选了客户就由上面那块念两池的数。"
              next="右上角选一个客户 ⇒ 这一屏变成「本月额度（两池分账）」，读的是 /billing/stats/overview 的 pools（G4）；¥那一格仍等 budgetTotal 回来。"
            />
          </a-card>
        </div>
        <!-- 主区：左 2/3 用量趋势，右 1/3 模型分布（Top 行列表）+ 性能指标 -->
        <div class="main-grid">
          <UiCard class="trend-card" padding="md">
            <template #header>
              <div class="panel-head">
                <div class="panel-title-group">
                  <h3 class="panel-title">用量趋势</h3>
                  <p class="panel-sub">按天 Token 消耗，右上角切换近 7 / 30 / 90 天会重新取数</p>
                </div>
                <a-radio-group v-model:value="timeRange" button-style size="small" aria-label="趋势时间范围">
                  <a-radio-button value="7d">近7天</a-radio-button>
                  <a-radio-button value="30d">近30天</a-radio-button>
                  <a-radio-button value="90d">近90天</a-radio-button>
                </a-radio-group>
              </div>
            </template>
            <div class="chart-container" :class="{ 'is-fading': trendFading }">
              <div class="chart-legend">
                <span class="legend-item">
                  <span class="legend-dot token-dot"></span>
                  Token 消耗
                </span>
                <span class="legend-item">
                  <span class="legend-dot cost-dot"></span>
                  费用
                </span>
              </div>
              <div class="chart-area">
                <div class="chart-bars">
                  <div
                    v-for="(item, index) in usageChartData"
                    :key="index"
                    class="bar-group"
                  >
                    <div
                      class="bar bar-token"
                      :style="{ height: `${(item.tokens / maxToken) * 100}%` }"
                    >
                      <span class="bar-tooltip">{{ item.tokens.toLocaleString() }}</span>
                    </div>
                  </div>
                </div>
                <div class="chart-labels">
                  <span v-for="(item, index) in usageChartData" :key="index" class="chart-label">
                    {{ item.date }}
                  </span>
                </div>
              </div>
            </div>
          </UiCard>

          <div class="side-column">
            <UiCard class="model-card" padding="md">
              <template #header>
                <div class="panel-title-group">
                  <h3 class="panel-title">模型用量分布</h3>
                  <p class="panel-sub">按 Token 占比排出前几行，完整清单在右侧「用量明细」抽屉</p>
                </div>
              </template>
              <div class="pie-chart-placeholder">
                <div class="pie-visual">
                  <div class="pie-ring" :style="{ background: getPieGradient() }"></div>
                  <div class="pie-center">
                    <div class="pie-total">{{ pieTotalTokens.toLocaleString() }}</div>
                    <div class="pie-label">总 Token</div>
                  </div>
                </div>
                <div class="pie-legend">
                  <div
                    v-for="(model, index) in modelUsageList"
                    :key="index"
                    class="legend-row"
                  >
                    <span
                      class="legend-color-block"
                      :style="{ background: modelColors[index] }"
                    ></span>
                    <span class="legend-model-name">{{ model.name }}</span>
                    <span class="legend-bar" aria-hidden="true">
                      <i :style="{ width: `${Math.min(100, Math.max(0, Number(model.percent ?? 0)))}%` }"></i>
                    </span>
                    <span class="legend-percent">{{ Number(model.percent ?? 0).toFixed(1) }}%</span>
                  </div>
                </div>
              </div>
            </UiCard>

            <UiCard class="perf-card" padding="md">
              <template #header>
                <div class="panel-title-group">
                  <h3 class="panel-title">性能指标</h3>
                  <p class="panel-sub">响应时间取均值与分位；两率后端没有口径就念「未统计」</p>
                </div>
              </template>
              <div class="performance-list">
                <div class="performance-item">
                  <span class="perf-label">平均响应时间</span>
                  <span v-if="hasStat('avgResponseTime')" class="perf-value">{{ Math.round(avgResponseTime) }}ms</span>
                  <span v-else class="perf-value perf-value--none">未统计</span>
                </div>
                <div class="performance-item">
                  <span class="perf-label">P50 响应时间</span>
                  <span v-if="hasStat('p50ResponseTime')" class="perf-value">{{ Math.round(p50ResponseTime) }}ms</span>
                  <span v-else class="perf-value perf-value--none">未统计</span>
                </div>
                <div class="performance-item">
                  <span class="perf-label">P90 响应时间</span>
                  <span v-if="hasStat('p90ResponseTime')" class="perf-value">{{ Math.round(p90ResponseTime) }}ms</span>
                  <span v-else class="perf-value perf-value--none">未统计</span>
                </div>
                <!-- 这两率后端没有统计口径（GEO 那段还明确「一次超时即计入失败、不自动重试」），
                     所以不许念 0%：0% 读起来像「一次都没重试」，而真相是「没数」。 -->
                <div class="performance-item">
                  <span class="perf-label">失败重试率</span>
                  <span v-if="hasStat('retryRate')" class="perf-value">{{ retryRate }}%</span>
                  <span v-else class="perf-value perf-value--none">未统计</span>
                </div>
                <div class="performance-item">
                  <span class="perf-label">限流触发率</span>
                  <span v-if="hasStat('limitRate')" class="perf-value">{{ limitRate }}%</span>
                  <span v-else class="perf-value perf-value--none">未统计</span>
                </div>
              </div>
            </UiCard>
          </div>
        </div>
        <!-- 最近调用：这一页已加载的最新几条摘要；完整明细与分页仍在下面「调用日志」那张表 -->
        <UiCard class="recent-card" padding="md">
          <template #header>
            <div class="panel-head">
              <div class="panel-title-group">
                <h3 class="panel-title">最近调用</h3>
                <p class="panel-sub">这一页已加载的最新 {{ recentCalls.length }} 条，完整明细进右侧抽屉或下方表格</p>
              </div>
              <button
                type="button"
                class="ghost-control"
                :disabled="!logList.length"
                @click="detailDrawerOpen = true"
              >
                查看全部
              </button>
            </div>
          </template>
          <ul v-if="recentCalls.length" class="recent-list">
            <li v-for="row in recentCalls" :key="row.id" class="recent-row">
              <span class="recent-time">{{ formatDateTime(row.createdAt) }}</span>
              <span class="recent-model">{{ row.model }}</span>
              <span class="recent-type">{{ aiCallPurposeLabel(row.type) }}</span>
              <span class="recent-tokens">{{ row.tokens ? row.tokens.toLocaleString() : '-' }}</span>
              <span class="recent-status" :class="row.status === 'success' ? 'is-ok' : 'is-bad'">
                {{ row.status === 'success' ? '成功' : '失败' }}
              </span>
            </li>
          </ul>
          <UiEmpty
            v-else
            size="sm"
            title="还没有可摆的调用"
            description="选一个更大的时间范围，或确认右上角已经选定客户。"
          />
        </UiCard>

        <UiCard class="logs-card" padding="md">
          <template #header>
            <div class="panel-title-group">
              <h3 class="panel-title">调用日志</h3>
              <p class="panel-sub">类型与关键词只在当前这一页已加载的数据里筛；分页由后端给</p>
            </div>
          </template>
          <!-- 日志表的筛选/导出从卡片 #extra 移入 FilterBar，与全站一行式工具条对齐 -->
          <filter-bar>
            <a-select
              v-model:value="logFilter.type"
              style="width: 220px"
              placeholder="按类型筛选"
              allowClear
              show-search
              :options="logTypeOptions"
              :filter-option="matchesPurposeOption"
            />
            <a-input-search
              v-model:value="logFilter.keyword"
              placeholder="搜索日志内容"
              style="width: 240px"
              enter-button
            />
            <template #actions>
              <a-space>
                <a-button :disabled="!paginatedLogs.length" @click="exportLogs">
                  <template #icon><DownloadOutlined /></template>
                  导出本页
                </a-button>
              </a-space>
            </template>
          </filter-bar>

          <!-- 表里「Token」那一列取的是每行的字数尺估算（token_estimate），同样不是网关实报 -->
          <TokenBasisNote :text="logsTokenBasis" />

          <DataTable
            :scroll="{ x: 'max-content' }"
            :columns="logColumns"
            :data-source="paginatedLogs"
            :pagination="false"
            :row-key="(record: any) => record.id"
          >
            <template #emptyText>
              <div class="logs-empty">
                <!-- 这一格为什么没行，后端答得出就逐字念它那一句；答不出用组件那句兜底，
                     不替它挑一种成因。「有行、本地筛选没命中」是界面这一侧的过滤，
                     不该记在后端的成因账上，所以另说一句。 -->
                <empty-list-hint
                  v-if="!logList.length"
                  :loading="loading"
                  :read-failed="logsReadFailed"
                  :retry="loadLogs"
                  :empty-line="logsEmptyLine"
                  :empty-reason="logsEmptyReason"
                />
                <p v-else-if="!paginatedLogs.length" class="filter-miss">
                  这一页读到 {{ logList.length }} 条，按现在的筛选（{{ logFilterLabel }}）没有匹配的行——不是这一档没有调用日志。
                </p>
              </div>
            </template>
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'status'">
                <a-tag :color="record.status === 'success' ? 'green' : 'red'">
                  {{ record.status === 'success' ? '成功' : '失败' }}
                </a-tag>
              </template>
              <template v-if="column.key === 'tokens'">
                <div class="tokens-badge">{{ record.tokens ? record.tokens.toLocaleString() : '-' }}</div>
              </template>
              <template v-if="column.key === 'cost'">
                <!-- 0 与 null 是两个答案：「定过价、真免费」和「这一台模型没配价，所以不报钱」。`record.cost ? …` 会把它们并成一个「-」 -->
                <span class="cost-value">{{ formatYuan(record.cost) }}</span>
              </template>
              <template v-if="column.key === 'duration'">
                {{ record.duration }}ms
              </template>
            </template>
          </DataTable>

          <div class="pagination-wrapper">
            <a-pagination
              v-model:current="logPagination.current"
              v-model:pageSize="logPagination.pageSize"
              :total="logTotal"
              show-size-changer
              :page-size-options="['20', '50', '100']"
              show-quick-jumper
              :show-total="(total: number) => localFilterActive ? `本页匹配 ${total} 条` : `共 ${total} 条`"
            />
          </div>
        </UiCard>
      </div>
    </a-spin>

    <!-- 完整用量明细进抽屉：只念这一屏已经取到的真数据（按模型 / 按天），不另发请求 -->
    <UiDrawer
      v-model:open="detailDrawerOpen"
      title="完整用量明细"
      :subtitle="detailDrawerSubtitle"
      :width="460"
    >
      <div class="detail-body">
        <div class="detail-summary">
          <div class="detail-cell">
            <small>{{ rangeLabel }} Token 消耗</small>
            <strong>{{ totalTokens.toLocaleString() }}</strong>
          </div>
          <div class="detail-cell">
            <small>{{ rangeLabel }}调用次数</small>
            <strong>{{ totalCalls.toLocaleString() }}</strong>
          </div>
          <div class="detail-cell">
            <small>{{ rangeLabel }}总费用</small>
            <strong>{{ formatYuan(totalCost) }}</strong>
          </div>
        </div>

        <section class="detail-section">
          <h4 class="detail-heading">按模型（{{ modelUsageList.length }} 条）</h4>
          <ul v-if="modelUsageList.length" class="detail-list">
            <li v-for="(model, index) in modelUsageList" :key="index" class="detail-row">
              <span class="detail-row__name">{{ model.name }}</span>
              <span class="detail-row__num">{{ Number(model.tokens ?? 0).toLocaleString() }} Token</span>
              <span class="detail-row__pct">{{ Number(model.percent ?? 0).toFixed(1) }}%</span>
            </li>
          </ul>
          <UiEmpty
            v-else
            size="sm"
            title="这一段还没有按模型的用量"
            description="换一个时间范围，或等有调用之后再来看。"
          />
        </section>

        <section class="detail-section">
          <h4 class="detail-heading">按天（{{ usageChartData.length }} 条）</h4>
          <ul v-if="usageChartData.length" class="detail-list">
            <li v-for="(item, index) in usageChartData" :key="index" class="detail-row">
              <span class="detail-row__name">{{ item.date }}</span>
              <span class="detail-row__num">{{ Number(item.tokens ?? 0).toLocaleString() }} Token</span>
            </li>
          </ul>
          <UiEmpty
            v-else
            size="sm"
            title="这段趋势区间还没有按天数据"
            description="趋势图右上角可以切近 7 / 30 / 90 天。"
          />
        </section>
      </div>
    </UiDrawer>

    <!-- 计费口径进 Sheet：费用 / Token 尺 / 两池额度 / 未统计 / 取数区间五段，口径与页面上的注释同源 -->
    <UiSheet v-model:open="basisSheetOpen" title="计费口径" :width="480">
      <div class="basis-body">
        <section class="basis-block">
          <h4>费用（¥）</h4>
          <p>
            按每一次出网逐笔记账：模型配了单价，就按「这一笔当时那台模型的单价」把 cost_estimate 算死再落库。
            三种读法不许互换：有数 = 是真账；¥0.00 = 这段窗口里定价模型真免费；未配价 = 窗口里全是没定价的模型，
            这一格没有数。单价到「模型配置」页填，改价不回填已经落库的历史账。
          </p>
        </section>
        <section class="basis-block">
          <h4>Token 数</h4>
          <p>
            这一屏的 Token 加的是调用流水里的字数尺估算（提示词字数除以 4），不是网关实报；
            这把尺由统计口与日志口随数发回，界面只原样念。
          </p>
        </section>
        <section class="basis-block">
          <h4>额度（两池分账）</h4>
          <p>
            选定客户才读得到：通用 AI 额度池跟着这个客户的计费套餐，GEO 诊断专用池由超级管理员在本页设，
            没设 = 不限制（不是「额度为 0」）。额度按 Token 记，与上方「总费用」不是同一本账：
            费用每一次出网都涨，额度只由真正扣它的流水线写，两块对不上是口径不同，不是漏记。
          </p>
        </section>
        <section class="basis-block">
          <h4>环比与那两率</h4>
          <p>
            较上月 / 较昨日、失败重试率、限流触发率、平均与 P50 / P90 响应时间都由后端统计口回；
            接口没回这一项就念「未统计」，不拿 0 顶替。费用这一路没配价时叫「未配价」，与「未统计」是两个词。
          </p>
        </section>
        <section class="basis-block">
          <h4>趋势与取数区间</h4>
          <p>
            趋势图独立按最近 7 / 30 / 90 天向趋势接口取数；四张指标卡与调用日志按页面上选的日期范围取数，
            实际区间由后端随响应说回来（含末日整天）。调用日志的类型与关键词筛选只在当前这一页已加载的数据里做。
          </p>
        </section>
      </div>
      <template #footer="{ close }">
        <button type="button" class="ghost-control" @click="close">知道了</button>
      </template>
    </UiSheet>
  </div>
</template>
<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch, nextTick, h } from 'vue'
import message from 'ant-design-vue/es/message'
import dayjs, { type Dayjs } from 'dayjs'
import {
  DollarOutlined,
  BlockOutlined,
  ApiOutlined,
  CheckCircleOutlined,
  ArrowUpOutlined,
  ArrowDownOutlined,
  DownloadOutlined,
  SearchOutlined,
  ReloadOutlined,
  DownOutlined,
} from '@ant-design/icons-vue'
import { aiModelApi } from '../../api/ai-model'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import { statsApi } from '../../api/billing'
import { geoQuotaApi, type GeoQuotaStatus } from '../../api/geoQuota'
import StateBlock from '../../components/StateBlock.vue'
import EmptyListHint from '../../components/EmptyListHint.vue'
import TokenBasisNote from '../../components/TokenBasisNote.vue'
import { useAuthStore } from '../../stores/auth'
import { formatDateTime } from '../../utils/format'
import { PH_DASH } from '../../utils/display'
import { AI_CALL_PURPOSE_GROUPS, UNGROUPED_PURPOSE_TITLE, aiCallPurposeLabel, matchesPurposeOption } from '../../utils/aiCallPurpose'
import { logError } from '../../utils/errorLog'
import { describeHttpError } from '../../api/http'
import {
  JUMP_BACK_NOTICE,
  asEmptyReason,
  shouldJumpBackToFirstPage,
  type EmptyReason,
} from '../../utils/emptyPage'
import PageTitle from '../../components/PageTitle.vue'
import ExplainHint from '../../components/ExplainHint.vue'
import { UiCard, UiPopover, UiDrawer, UiSheet, UiEmpty } from '../../components/ui'

const authStore = useAuthStore()

/**
 * 「未配价」那一格的口径（批 2 UI 收敛收进 ⓘ，原文一字未动）：
 * 0 是一个数、未配价是「没有这个数」，这句解释原先四行常驻，也是费用卡横向溢出的元凶。
 */
const UNPRICED_HINT = '这一段窗口里的调用全落在没定价的模型上，所以这一格念「未配价」而不报钱，也不念 ¥0。去「模型配置」那一页给这些模型填每 1000 Token 的单价，之后的调用就开始计钱（已经落库的那些不回填——单价改一次，历史账就跟着变一次）。额度与扣费流水在下方那块，按 Token 记，要在右上角选定客户才读得到。'

/** 平台档 = 超管且右上角没选客户：统计按全部客户合计读，额度按客户分账 → 这一档只出前者 */
const isPlatformMode = computed(() => authStore.isSuperAdmin && authStore.selectedTenantId === null)

const loading = ref(false)
const quickDate = ref<string>('month')
const dateRange = ref<[Dayjs, Dayjs]>([dayjs().startOf('month'), dayjs().endOf('month')])

const dateRanges = [
  { label: '今日', value: [dayjs(), dayjs()] as [Dayjs, Dayjs] },
  { label: '本周', value: [dayjs().startOf('week'), dayjs().endOf('week')] as [Dayjs, Dayjs] },
  { label: '本月', value: [dayjs().startOf('month'), dayjs().endOf('month')] as [Dayjs, Dayjs] },
  { label: '近7天', value: [dayjs().subtract(6, 'day'), dayjs()] as [Dayjs, Dayjs] },
  { label: '近30天', value: [dayjs().subtract(29, 'day'), dayjs()] as [Dayjs, Dayjs] },
  { label: '近90天', value: [dayjs().subtract(89, 'day'), dayjs()] as [Dayjs, Dayjs] },
]

const totalCost = ref(0)
const totalTokens = ref(0)
const totalCalls = ref(0)
const successRate = ref(0)
const successRateGrowth = ref(0)
const costGrowth = ref(0)
const tokenGrowth = ref(0)
const callGrowth = ref(0)

const todayStats = reactive({
  tokens: 0,
  calls: 0,
  cost: 0,
  tokenGrowth: 0,
  callGrowth: 0,
  costGrowth: 0,
})

const budgetUsed = ref(0)
const budgetTotal = ref(0)

/**
 * 两池的本月额度（Spec-G G4 / P5）。
 *
 * <p>这一份是 <b>token</b>，不是钱：{@code /billing/stats/overview} 的 {@code pools} 给的是
 * 「通用 AI 额度池」与「GEO 诊断专用池」各自的水位、已用、剩余，加上本月流水笔数与合计。
 * 界面拿它做一件事——把「本月剩余额度」这个词指实：拆池之前那一句在两个产品线上是同一个数，
 * 于是「文章写多了能不能跑诊断」这种问题根本没有答案（缺口 F2）。</p>
 *
 * <p>只有点名了租户才读得到：全租户视角下「月度额度」没有归属，把各家的水位相加是个假上限。
 * 所以 {@link loadPools} 没选租户时直接清空这块，由那块说明文字解释为什么没有数。</p>
 *
 * <p>V158（N2 拍板）之后多了一格 {@code quotaUnlimited}：GEO 那一池可以<b>压根没设上限</b>，
 * 那时 {@code monthlyQuota} 与 {@code remainingTokens} 是 null。这一格必须由后端说，界面不许自己
 * 拿「额度是 0」去推断——0 是「钱花光了」，null 是「没人设过上限」，两个相反的意思共用一个数
 * 就是下一句谎。</p>
 */
interface PoolStat {
  usageType: string
  poolLabel: string
  monthTokenAmount?: number
  monthCount?: number
  monthlyQuota?: number | null
  usedTokens?: number
  remainingTokens?: number | null
  /** 后端直说「这一池没设上限」；通用池那一路恒为 false */
  quotaUnlimited?: boolean
}
const pools = ref<PoolStat[]>([])

/** 这一池是不是「没人设过上限」：只认后端那一格，不拿 monthlyQuota 是否为 0/null 去猜 */
function poolIsUnlimited(pool: PoolStat): boolean {
  return pool.quotaUnlimited === true
}

/** 已用占比：没有水位就不算百分比（除以 0 会念成 Infinity%，那一类假数这次已经清过一遍） */
function poolUsedPercent(pool: PoolStat): number {
  const quota = pool.monthlyQuota ?? 0
  const used = pool.usedTokens ?? 0
  if (quota <= 0) {
    return 0
  }
  return Math.min(100, Math.round((used / quota) * 100))
}

const loadPools = async () => {
  const tenantId = authStore.selectedTenantId ?? undefined
  if (!tenantId) {
    pools.value = []
    geoQuota.value = null
    return
  }
  try {
    const result = await statsApi.overview(tenantId)
    pools.value = Array.isArray(result?.pools) ? result.pools : []
  } catch (error) {
    logError('ai/model-usage-view', 'Failed to load token pools:', error)
    pools.value = []
  }
  await loadGeoQuota(tenantId)
}

/**
 * 超管写 GEO 池水位那一块（V158 / N2 拍板唯一能「留给超级管理员设置」的入口）。
 *
 * <p>界面在这里只做两件事：把后端回的那句「为什么现在是这个数」原样念出来，和把人填的数交出去。
 * 「留空 = 不限制」「填 0 会被拒」这两条判据都在 `GeoQuotaService.setTenantQuota`，
 * 这里不复制一份（复制一次就是下一次两边对不上的来源）。</p>
 */
const geoQuota = ref<GeoQuotaStatus | null>(null)
const geoQuotaInput = ref<number | null>(null)
const geoQuotaSaving = ref(false)

async function loadGeoQuota(tenantId: number): Promise<void> {
  if (!authStore.isSuperAdmin) {
    geoQuota.value = null
    return
  }
  try {
    const status = await geoQuotaApi.status(tenantId)
    geoQuota.value = status ?? null
    // 回填的是「这个租户单独设的那个数」，不是生效值：生效值可能是平台兜底，
    // 把它当租户级设置回填，下一次保存就会把平台值抄成租户值（来源悄悄变了，数没变，最难查）
    geoQuotaInput.value = status?.tenantQuota ?? null
  } catch (error) {
    logError('ai/model-usage-view', 'Failed to load GEO quota:', error)
    geoQuota.value = null
  }
}

/** 提交这一池的水位。{@code quota} 为 null 就是「清空 = 不限制」，与填 0 是两件事 */
async function submitGeoQuota(quota: number | null): Promise<void> {
  const tenantId = authStore.selectedTenantId
  if (!tenantId) {
    message.warning('请先在右上角选择一个客户：这一池是按客户分账的，没有客户编号就没有「设给谁」')
    return
  }
  geoQuotaSaving.value = true
  try {
    const status = await geoQuotaApi.set({ tenantId, monthlyTokenQuota: quota })
    geoQuota.value = status ?? null
    geoQuotaInput.value = status?.tenantQuota ?? null
    message.success(status?.note || '已保存')
    // 两池那块读的是另一条口（/billing/stats/overview），改完必须一起刷新，否则同一屏两个数各说一套
    await loadPools()
  } catch (error: any) {
    message.error(error?.message || '保存失败')
    logError('ai/model-usage-view', 'Failed to save GEO quota:', error)
  } finally {
    geoQuotaSaving.value = false
  }
}

const saveGeoQuota = () => submitGeoQuota(geoQuotaInput.value ?? null)

const clearGeoQuota = async () => {
  geoQuotaInput.value = null
  await submitGeoQuota(null)
}

const geoQuotaNowText = computed(() => {
  const status = geoQuota.value
  if (!status) return ''
  const quota = status.monthlyQuota
  const effective = quota === null || quota === undefined ? '不限制（没设过上限）' : `${quota.toLocaleString()} Token`
  const source = QUOTA_SOURCE_TEXT[status.quotaSource] || status.quotaSource
  return `现在生效的是 ${effective}，来源：${source}；本月已用 ${status.usedTokens.toLocaleString()} Token。`
})

const geoQuotaWhoText = computed(() => {
  const status = geoQuota.value
  if (!status) return ''
  const at = status.updatedAt ? formatDateTime(status.updatedAt) : '这个客户还没单独设过'
  const by = status.updatedBy === null || status.updatedBy === undefined ? '没记到改动人' : `管理员 id ${status.updatedBy}`
  return `最后一次单独设置：${at} · ${by}（要核对是谁，按这个 id 在「用户管理」里查）`
})

/** 生效水位来自哪一路：词表在这一份文件里只有一份，跟后端三个常量一一对应 */
const QUOTA_SOURCE_TEXT: Record<string, string> = {
  TENANT: '这个客户单独设置',
  PLATFORM: '平台兜底（app.ai.quota.geo-monthly-quota）',
  UNLIMITED: '两处都没设',
}

// 统计那一次请求到底回没回。没回就不许把四格初始值当数念（见上面那排卡的注释）
const statsError = ref(false)

const timeRange = ref('7d')
const avgResponseTime = ref(0)
const p50ResponseTime = ref(0)
const p90ResponseTime = ref(0)
// null = 接口没给这一项（界面上念「未统计」），0 = 真的测出来是 0%。这两个不能都写 0
const retryRate = ref<number | null>(null)
const limitRate = ref<number | null>(null)

// 纯展示态：时间范围 Popover / 明细抽屉 / 计费口径 Sheet 的开合，以及趋势图切换范围时的淡入
const rangeOpen = ref(false)
const detailDrawerOpen = ref(false)
const basisSheetOpen = ref(false)
const trendFading = ref(false)
const modelColors = ['#722ed1', '#1890ff', '#52c41a', '#fa8c16', '#eb2f96']

const modelUsageList = ref<any[]>([])

const usageChartData = ref<any[]>([])

/**
 * 环中心那个数与它下面那串图例同源（Spec-G P2）。
 * 以前中心念的是统计口的 totalTokens，图例来自另一个接口的模型清单，两边一不相等就是「总数对不上」。
 */
const pieTotalTokens = computed(() =>
  modelUsageList.value.reduce((sum, row: any) => sum + (Number(row.tokens) || 0), 0)
)

// 一条数据都没有时 Math.max() 给 -Infinity，柱高会变成 NaN%；全 0 同理。兜成 1 让所有柱子站平
const maxToken = computed(() => {
  return Math.max(1, ...usageChartData.value.map(d => Number(d.tokens) || 0))
})

const getBudgetColor = () => {
  const percent = (budgetUsed.value / budgetTotal.value) * 100
  if (percent < 60) return '#52c41a'
  if (percent < 85) return '#fa8c16'
  return '#f5222d'
}

const getPieGradient = () => {
  if (modelUsageList.value.length === 0) {
    return '#e5e7eb'
  }
  const colors = modelColors.slice(0, modelUsageList.value.length)
  let gradient = ''
  let currentPercent = 0
  for (let i = 0; i < colors.length; i++) {
    const nextPercent = currentPercent + modelUsageList.value[i].percent
    gradient += `${colors[i]} ${currentPercent}% ${nextPercent}%,`
    currentPercent = nextPercent
  }
  if (currentPercent < 100) {
    gradient += `#e5e7eb ${currentPercent}% 100%`
  } else {
    gradient = gradient.slice(0, -1)
  }
  return `conic-gradient(${gradient})`
}

/** 类型筛选项的词表在 utils/aiCallPurpose，下拉、表格那一格、那句筛选说明三处都从它取 */
const logFilter = reactive({
  type: undefined as string | undefined,
  keyword: '',
})

const logPagination = reactive({
  current: 1,
  pageSize: 20,
  total: 0,
})

const logList = ref<any[]>([])

/** 纯展示：最近调用摘要取这一页已加载的最新几条，完整明细仍在下方表格与右侧抽屉里 */
const recentCalls = computed(() => logList.value.slice(0, 5))

/** 纯展示：明细抽屉的副标题，念的是这一屏已经拿到的条数 */
const detailDrawerSubtitle = computed(
  () => `${rangeLabel.value} · 按模型 ${modelUsageList.value.length} 条 · 按天 ${usageChartData.value.length} 条`
)

/**
 * 下拉真正摆的那些组：词表里登记过的，加上「这一页读到但词表没登记」的原码。
 *
 * <p>后一组是故意留的口：库里以后新增一种用途而这里没补名字时，它至少还能按原码筛，
 * 不会退回成「选哪一档都筛不到行」那一形。</p>
 */
const logTypeGroups = computed(() => {
  const known = new Set(AI_CALL_PURPOSE_GROUPS.flatMap((group) => group.options.map((o) => o.value)))
  const seen = new Set<string>()
  logList.value.forEach((row: any) => {
    const value = String(row?.type ?? '').toLowerCase()
    if (value && !known.has(value)) seen.add(value)
  })
  const groups = AI_CALL_PURPOSE_GROUPS.map((group) => ({
    title: group.title,
    options: group.options.map((o) => ({ ...o })),
  }))
  if (seen.size) {
    groups.push({
      title: UNGROUPED_PURPOSE_TITLE,
      options: [...seen].sort().map((value) => ({ value, label: value })),
    })
  }
  return groups
})

/**
 * 交给下拉的那份数据：组名 + 组里每档的取值和人话名。
 *
 * 走 `:options` 数据而不是 `<a-select-option>` 插槽——插槽那形下 antd 把选项文字算成子节点 vnode，
 * 搜索回调拿到的 label 不是字符串，输中文名一条也筛不出来（现场实测「配图」0 条，「site_brief_image」才中）。
 */
const logTypeOptions = computed(() => logTypeGroups.value.map((group) => ({
  label: group.title,
  options: group.options,
})))

/** 后端 GET /ai/model/logs 只接受 tenantId/page/size，类型与关键词只能在已加载的本页数据里筛 */
const localFilterActive = computed(() => Boolean(logFilter.type || logFilter.keyword.trim()))

const paginatedLogs = computed(() => {
  const kw = logFilter.keyword.trim().toLowerCase()
  return logList.value.filter((row: any) => {
    if (logFilter.type && String(row.type ?? '').toLowerCase() !== logFilter.type) return false
    if (kw) {
      const haystack = `${row.prompt ?? ''} ${row.model ?? ''}`.toLowerCase()
      if (!haystack.includes(kw)) return false
    }
    return true
  })
})

/** 本地筛选生效时不能继续显示接口返回的未筛选总数，否则「共 N 条」与表格对不上 */
const logTotal = computed(() => (localFilterActive.value ? paginatedLogs.value.length : logPagination.total))

const logColumns = [
  {
    title: '时间',
    dataIndex: 'createdAt',
    key: 'createdAt',
    width: 180,
    customRender: ({ text }: { text: string }) => formatDateTime(text, true),
  },
  {
    title: '模型',
    dataIndex: 'model',
    key: 'model',
    width: 120,
  },
  {
    title: '类型',
    dataIndex: 'type',
    key: 'type',
    width: 150,
    customRender: ({ record }: { record: any }) => aiCallPurposeLabel(record.type),
  },
  {
    title: '提示词',
    dataIndex: 'prompt',
    key: 'prompt',
    ellipsis: true,
  },
  {
    title: 'Token',
    key: 'tokens',
    width: 100,
  },
  {
    title: '费用',
    key: 'cost',
    width: 100,
  },
  {
    title: '耗时',
    key: 'duration',
    width: 80,
  },
  {
    title: '状态',
    key: 'status',
    width: 80,
  },
]

function setQuickDate(type: string) {
  quickDate.value = type
  const now = dayjs()
  switch (type) {
    case 'today':
      dateRange.value = [now, now]
      break
    case 'week':
      dateRange.value = [now.startOf('week'), now.endOf('week')]
      break
    case 'month':
      dateRange.value = [now.startOf('month'), now.endOf('month')]
      break
    case '7d':
      dateRange.value = [now.subtract(6, 'day'), now]
      break
    case '30d':
      dateRange.value = [now.subtract(29, 'day'), now]
      break
  }
  handleSearch()
}

function handleDateChange(dates: any) {
  quickDate.value = ''
  if (dates && dates.length === 2) {
    dateRange.value = dates
  }
}

function resetFilter() {
  quickDate.value = 'month'
  dateRange.value = [dayjs().startOf('month'), dayjs().endOf('month')]
  handleSearch()
}

function handleSearch() {
  fetchData()
}

const getCommonParams = () => {
  return {
    tenantId: authStore.selectedTenantId ?? undefined,
    startDate: dateRange.value?.[0]?.format('YYYY-MM-DD'),
    endDate: dateRange.value?.[1]?.format('YYYY-MM-DD'),
  }
}
/**
 * 接口回来的是什么，界面就只念什么（Spec-G P2 现场挖出的那条，同 §9.6 的纪律）。
 *
 * <p>以前这里是一串 `result.xxx ?? 0`：后端从来没回过 todayTokens / costGrowth / budgetTotal /
 * retryRate 这几组键，于是它们被 ?? 兜成 0 之后，屏幕上稳定出现「今日 Token 0」「较上月 0%」
 * 「剩余 ¥0.00」「预计可使用 NaN 天」。0 是一个数，而真相是「没有这个数」，两者不能互换。</p>
 */
const statsPayload = ref<Record<string, unknown>>({})

function hasStat(key: string): boolean {
  const value = statsPayload.value?.[key]
  return value !== undefined && value !== null
}

/**
 * 这一屏那几个 Token 数是用哪把尺量的（M-P27-B）：加的是流水表的 token_estimate（提示词字数除以 4），
 * 不是网关实报。这句话由 /ai/model/stats 随数一起发回来，界面不许抄第二份。
 */
const statsTokenBasis = computed<string | null>(() => {
  const value = statsPayload.value?.tokenBasis
  return typeof value === 'string' ? value : null
})

/** 流水表那一张的「Token」列同样是这把尺，话跟着 /ai/model/logs 那一份响应走 */
const logsTokenBasis = ref<string | null>(null)

/**
 * 「调用日志」那张表这一格为什么是空的，三种念法各占一格（M-P84）。
 *
 * 换之前这一格是 ant-design-vue 的默认「暂无数据」：于是「选中的这一家在这张表里读不到行」、
 * 「这一页翻过了头」和「这一发请求压根没打回来」都被念成同一个「暂无数据」，
 * 而这一屏的表是真分页（后端 selectPage + 页面下面那条翻页条），三种都点得出来。
 * 成因那句话由后端发（唯一出处 EmptyResultReasons），界面逐字念、不改写、不合并。
 */
const logsEmptyLine = ref('')
const logsEmptyReason = ref<EmptyReason>(null)
const logsReadFailed = ref('')

/** 本地筛选生效时那句「没命中」要念出人按什么筛的 */
const logFilterLabel = computed(() => {
  const parts: string[] = []
  const type = logFilter.type
  if (type) parts.push(`类型「${aiCallPurposeLabel(type)}」`)
  const keyword = logFilter.keyword.trim()
  if (keyword) parts.push(`关键词「${keyword}」`)
  return parts.join(' + ')
})

/**
 * 费用的念法。三位一体：null = 「未配价」（这一台模型没定价，钱这个数压根不存在），
 * 0 = 「¥0.00」（定过价、就是免费），有数就报数。
 *
 * <p>为什么这一档不叫「未统计」（2026-10-16 走查第 10 条拍板「先只念 token，费用页明说未配价」）：
 * 这一屏上「未统计」还有另一处正经用法——环比、成功率那几格后端压根没有口径（见 hasStat 那一段），
 * 两处共用一个词，客户分不清到底是「没测」还是「没配价」。钱这一路的真相是「没配价，所以不报钱」，
 * 界面就直接这么念。</p>
 *
 * <p>为什么要专门写这个而不是 `toFixed(2)`：真跑 P9-A2 时接口回的是 totalCost=0.001742，
 * 卡片按两位小数一舍就成了「¥0.00」——那一眼看上去正是「真免费」，把 P9-A 立起来要区分的
 * 三态又并回了一个。所以非零的数一律不许被舍成零：不到一分的按有效位展开，不到百万分之一的
 * 直接换成科学计数法，宁可念得难看，也不许念成一个看起来像读数的 0。</p>
 */
function formatYuan(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '未配价'
  if (value === 0) return '¥0.00'
  const abs = Math.abs(value)
  if (abs >= 0.01) return `¥${value.toFixed(2)}`
  if (abs < 0.000001) return `¥${value.toExponential(2)}`
  return `¥${value.toFixed(6).replace(/0+$/, '')}`
}

const QUICK_DATE_LABELS: Record<string, string> = {
  today: '今日',
  week: '本周',
  month: '本月',
  '7d': '近 7 天',
  '30d': '近 30 天',
}

/** 卡片标题上那个时间限定词跟着真正生效的选择器走，不再写死「本月」 */
const rangeLabel = computed(() => QUICK_DATE_LABELS[quickDate.value] ?? '所选区间')

/** 后端把这一屏取的是哪一段说了回来，界面就把它摆在筛选栏里（左闭右开，末日整天在内） */
const windowText = computed(() => {
  const from = statsPayload.value?.windowFrom
  const to = statsPayload.value?.windowTo
  if (typeof from !== 'string' || typeof to !== 'string') {
    return ''
  }
  return `取数区间 ${from.slice(0, 10)} 至 ${to.slice(0, 10)}（含末日整天）`
})

const loadStats = async () => {
  try {
    const params = getCommonParams()
    const result = await aiModelApi.getStats(params)
    statsPayload.value = result ?? {}
    statsError.value = false
    totalCost.value = result.totalCost ?? 0
    totalTokens.value = result.totalTokens ?? 0
    totalCalls.value = result.totalCalls ?? 0
    successRate.value = result.successRate ?? 0
    successRateGrowth.value = result.successRateGrowth ?? 0
    costGrowth.value = result.costGrowth ?? 0
    tokenGrowth.value = result.tokenGrowth ?? 0
    callGrowth.value = result.callGrowth ?? 0
    todayStats.tokens = result.todayTokens ?? 0
    todayStats.calls = result.todayCalls ?? 0
    todayStats.cost = result.todayCost ?? 0
    todayStats.tokenGrowth = result.todayTokenGrowth ?? 0
    todayStats.callGrowth = result.todayCallGrowth ?? 0
    todayStats.costGrowth = result.todayCostGrowth ?? 0
    budgetUsed.value = result.budgetUsed ?? 0
    budgetTotal.value = result.budgetTotal ?? 0
    avgResponseTime.value = result.avgResponseTime ?? 0
    p50ResponseTime.value = result.p50ResponseTime ?? 0
    p90ResponseTime.value = result.p90ResponseTime ?? 0
    retryRate.value = result.retryRate ?? null
    limitRate.value = result.limitRate ?? null
  } catch (error) {
    message.error('加载统计数据失败')
    logError('ai/model-usage-view', 'Failed to load stats:', error)
    statsError.value = true
  }
}

const loadUsageByModel = async () => {
  try {
    const params = getCommonParams()
    const result = await aiModelApi.getUsageByModel(params)
    modelUsageList.value = result ?? []
  } catch (error) {
    message.error('加载模型用量数据失败')
    logError('ai/model-usage-view', 'Failed to load usage by model:', error)
    modelUsageList.value = []
  }
}

/** 趋势图自己那排按钮（近7天/30天/90天）→ 天数。它以前只是长得像控件：改了不重新取数，图永远是那 7 天 */
const TREND_DAYS: Record<string, number> = { '7d': 7, '30d': 30, '90d': 90 }

const loadUsageTrend = async () => {
  // 范围切换时让图表淡入一次（纯展示，不参与取数）
  trendFading.value = true
  try {
    const days = TREND_DAYS[timeRange.value] ?? 7
    const end = dayjs()
    const result = await aiModelApi.getUsageTrend({
      tenantId: authStore.selectedTenantId ?? undefined,
      startDate: end.subtract(days - 1, 'day').format('YYYY-MM-DD'),
      endDate: end.format('YYYY-MM-DD'),
    })
    usageChartData.value = result ?? []
  } catch (error) {
    message.error('加载用量趋势数据失败')
    logError('ai/model-usage-view', 'Failed to load usage trend:', error)
    usageChartData.value = []
  }
  await nextTick()
  trendFading.value = false
}

watch(timeRange, () => {
  loadUsageTrend()
})
const loadLogs = async () => {
  logsEmptyLine.value = ''
  logsEmptyReason.value = null
  logsReadFailed.value = ''
  try {
    const params = {
      ...getCommonParams(),
      page: logPagination.current,
      // 后端分页参数名是 size，之前传 pageSize 会被忽略、每页固定返回 10 条
      size: logPagination.pageSize,
    }
    const result = await aiModelApi.getLogs(params)
    logList.value = result.records ?? []
    logPagination.total = result.total ?? 0
    logsTokenBasis.value = result.tokenBasis ?? null
    logsEmptyLine.value = result.emptyLine ?? ''
    logsEmptyReason.value = asEmptyReason(result.emptyReason)
    // 「这一页翻过了头」不能只给一句解释：把页码挪回第一页，翻页条那个 watcher 会照新页码重读一遍。
    // 这里不自己再发一发，否则同一页读两遍；挪页码也不会死循环（第一页没行后端判的是「真的没有」）。
    if (shouldJumpBackToFirstPage(logsEmptyReason.value, logPagination.current)) {
      logPagination.current = 1
      message.info(JUMP_BACK_NOTICE)
    }
  } catch (error) {
    const reason = describeHttpError(error)
    logError('ai/model-usage-view', 'Failed to load logs:', error)
    logList.value = []
    logPagination.total = 0
    logsTokenBasis.value = null
    // 读失败与「这一格没行」是两件事：清掉行数不许顺手把它报成「这一家没有调用日志」
    logsReadFailed.value = reason
  }
}

const fetchData = async () => {
  loading.value = true
  try {
    await Promise.all([
      loadStats(),
      loadPools(),
      loadUsageByModel(),
      loadUsageTrend(),
      loadLogs(),
    ])
  } catch (error) {
    message.error('数据加载失败')
    logError('ai/model-usage-view', 'Failed to fetch usage data:', error)
  } finally {
    loading.value = false
  }
}

const TYPE_LABELS: Record<string, string> = {
  chat: '聊天',
  embedding: '向量',
  image: '图像',
}

function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/**
 * AI 接口没有导出端点，这里导出的是「本页已加载且经过类型/关键词筛选的行」，
 * 不是全量日志，所以按钮叫「导出本页」、提示也带条数。
 */
function exportLogs() {
  const rows = paginatedLogs.value
  if (!rows.length) {
    message.warning('本页没有可导出的日志')
    return
  }
  const header = ['时间', '模型', '类型', '提示词', 'Token', '费用(元)', '耗时(ms)', '状态']
  const lines = [header.map(csvCell).join(',')]
  for (const row of rows) {
    const type = String(row.type ?? '').toLowerCase()
    lines.push([
      row.createdAt ?? '',
      row.model ?? '',
      TYPE_LABELS[type] || row.type || '',
      row.prompt ?? '',
      row.tokens ?? '',
      row.cost ?? '',
      row.duration ?? '',
      row.status === 'success' ? '成功' : '失败',
    ].map(csvCell).join(','))
  }
  // \uFEFF BOM：没有它 Excel 会按本地编码解析，中文全成乱码
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', `ai_call_logs_${dayjs().format('YYYYMMDD')}_p${logPagination.current}.csv`)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.URL.revokeObjectURL(url)
  message.success(`已导出本页 ${rows.length} 条日志`)
}

// 翻页要真的重新取数：原来只有 v-model 改 current，表格一直停在首次加载的那页
watch(
  () => [logPagination.current, logPagination.pageSize],
  () => {
    loadLogs()
  },
)

// 本地筛选回看第 1 页，避免停在深页时匹配结果为空
watch(
  () => [logFilter.type, logFilter.keyword],
  () => {
    logPagination.current = 1
  },
)

watch(
  () => authStore.selectedTenantId,
  () => {
    fetchData()
  },
)

onMounted(() => {
  fetchData()
})
</script>
<style scoped lang="less">
.model-usage-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  min-width: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);

  :deep(.page-title) {
    margin-bottom: 0;
  }
}

.header-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.glass-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  white-space: nowrap;
  background: var(--ui-glass-nav-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover:not(:disabled) {
    background: var(--ui-control-bg);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &.is-active {
    color: var(--ui-accent-text);
    border-color: var(--ui-accent);
  }

  &--icon {
    width: 28px;
    padding: 0;
  }

  &__chev {
    flex: none;
    font-size: 10px;
    color: var(--ui-label-3);
  }
}

.glass-control--icon.is-spinning :deep(.anticon) {
  animation: usage-spin 0.8s linear infinite;
}

@keyframes usage-spin {
  to {
    transform: rotate(360deg);
  }
}

.ghost-control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 11px;
  color: var(--ui-label-2);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  line-height: 1;
  white-space: nowrap;
  background: transparent;
  border: 0;
  border-radius: var(--ui-radius-btn);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease;

  &:hover:not(:disabled) {
    color: var(--ui-label);
    background: var(--ui-fill-hover);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

.popover-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 4px 4px 2px;

  &__head {
    display: flex;
    flex-direction: column;
    gap: 1px;

    strong {
      color: var(--ui-label);
      font-size: var(--ui-font-body);
      font-weight: 600;
    }

    small {
      color: var(--ui-label-2);
      font-size: var(--ui-font-micro);
    }
  }

  &__foot {
    display: flex;
    justify-content: flex-end;
    gap: 4px;
    padding-top: 8px;
    border-top: 1px solid var(--ui-hairline);
  }
}

.popover-note {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: 1.55;
}

/* 取数区间那一行：数本身没说错，说的是「这是哪一段的数」 */
.usage-window {
  padding: 0 2px;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-3);
}

/* 平台档那一句是「这屏按什么范围读」的交代，别和取数区间一样淡 */
.usage-window--platform {
  color: var(--ui-accent-text);
}

.usage-body {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
}

.scope-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  box-shadow: var(--ui-shadow-card);

  &__left {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }

  &__actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }
}

.filter-label {
  font-size: var(--ui-font-caption);
  font-weight: 500;
  color: var(--ui-label-2);
}

.scope-bar__left .preset-btn--active {
  color: var(--ui-accent-text);
  border-color: var(--ui-accent);
  background: var(--ui-accent-soft);
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--ui-gap);
}

.stat-tile {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 12px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
  transition:
    box-shadow var(--ui-dur-fast) ease,
    transform var(--ui-dur-popover) var(--ui-ease-spring);

  &:hover {
    transform: translateY(-1px);
    box-shadow: var(--ui-shadow-card-hover);
  }
}

.stat-card {
  .stat-content {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .stat-icon {
    flex: none;
    width: 44px;
    height: 44px;
    border-radius: var(--ui-radius-pill);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 20px;
    background: var(--ui-fill);
    color: var(--ui-label-2);

    &--cost {
      background: var(--ui-fill);
      color: var(--ui-orange-text);
    }

    &--token {
      background: var(--ui-accent-soft);
      color: var(--ui-accent-text);
    }

    &--success {
      background: var(--ui-fill);
      color: var(--ui-green-text);
    }
  }

  .stat-info {
    flex: 1;
    /* 批 2 UI 收敛：flex 子项默认 min-width:auto，长口径说明会把卡片撑出横向滚动；
       补上 min-width:0 让文字在卡内折行（说明本身已收进 ⓘ） */
    min-width: 0;
  }

  .stat-value {
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.025em;
    font-variant-numeric: tabular-nums;
    color: var(--ui-label);
  }

  // 「未配价」不是一个数，不许长得像读数：褪成灰、不加重，免得这一眼扫过去仍当成 ¥ 的额度
  .stat-value--none {
    color: var(--ui-label-3);
    font-weight: 400;
  }

  .stat-note {
    display: block;
    margin: 6px 0 0;
    font-size: var(--ui-font-micro);
    line-height: 1.5;
    color: var(--ui-label-2);
  }

  .stat-title {
    font-size: var(--ui-font-micro);
    color: var(--ui-label-2);
    margin-top: 2px;
  }

  .stat-trend {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-size: var(--ui-font-micro);
    font-weight: 500;
    margin-top: 6px;

    &.up {
      color: var(--ui-green-text);
    }

    &.down {
      color: var(--ui-danger-text);
    }
  }
}

.state-card {
  min-width: 0;
}
/* 仍用 a-card 的两块（今日用量 / 本月额度）：标题要留在 a-card 上（守卫测试按 title 戳 .st-title），
   外观在这一层收成纯白内容卡：不透明、1px 细线、轻阴影，不用毛玻璃 */
.panel-card {
  min-width: 0;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
  transition: box-shadow var(--ui-dur-fast) ease;

  &:hover {
    box-shadow: var(--ui-shadow-card-hover);
  }

  :deep(.ant-card-head) {
    min-height: 0;
    padding: 16px 18px 0;
    background: transparent;
    border-bottom: 0;
  }

  :deep(.ant-card-head-title) {
    padding: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
  }

  :deep(.ant-card-extra) {
    padding: 0;
  }

  :deep(.ant-card-body) {
    padding: 12px 18px 16px;
    color: var(--ui-label);
  }
}

.split-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ui-gap);
  align-items: start;
}

.mini-stat-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.mini-stat {
  text-align: center;
  padding: 8px 6px;
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface-subtle);

  .mini-value {
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    color: var(--ui-label);
  }

  .mini-label {
    font-size: var(--ui-font-micro);
    color: var(--ui-label-2);
    margin-top: 2px;
  }

  .mini-diff {
    font-size: var(--ui-font-micro);
    margin-top: 4px;
    color: var(--ui-label-3);

    &.up {
      color: var(--ui-green-text);
    }

    &.down {
      color: var(--ui-danger-text);
    }
  }
}

.budget-container {
  .budget-info {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }

  .budget-label {
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
  }

  .budget-value {
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    color: var(--ui-label);
  }

  .budget-remaining {
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
    margin-top: 8px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }

  .budget-days {
    color: var(--ui-accent-text);
    font-weight: 500;
  }
}

/*
 * 本月额度那块（G4 两池分账）。字号与配色沿用这一页既有的写法：数字 20px 强调、
 * 说明 12px 次要色，间距只用 8 的倍数（§9.5 的约定）。
 */
.pool-list {
  .pool-row + .pool-row {
    margin-top: 16px;
    padding-top: 16px;
    border-top: 1px solid var(--ui-hairline);
  }

  .pool-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
    flex-wrap: wrap;
  }

  .pool-name {
    font-size: var(--ui-font-body);
    font-weight: 600;
    color: var(--ui-label);
  }

  .pool-nums {
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
  }

  .pool-ledger {
    margin-top: 8px;
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
  }

  .pool-note {
    margin-top: 16px;
    font-size: var(--ui-font-caption);
    line-height: 1.55;
    color: var(--ui-label-2);
  }

  /* 「不限制」那一行替代进度条的位置：没有分母就没有百分比，这里留一句解释而不是画一条 0% 的条子 */
  .pool-unlimited {
    margin-top: 8px;
    font-size: var(--ui-font-caption);
    color: var(--ui-green-text);
  }

  /*
   * 超管设 GEO 池水位那一块（V158 / N2）。放在两池列表下面、同一张卡里：
   * 它改的就是上面那一行的数，分开两处就会「改了不知道改的是哪一行」。
   */
  .geo-quota-setter {
    margin-top: 16px;
    padding-top: 16px;
    border-top: 1px dashed var(--ui-hairline);

    .geo-quota-setter__title {
      margin-bottom: 8px;
      font-size: var(--ui-font-caption);
      font-weight: 600;
      color: var(--ui-label);
    }

    .geo-quota-setter__now {
      margin-top: 8px;
      font-size: var(--ui-font-caption);
      color: var(--ui-label);
    }

    .geo-quota-setter__note {
      margin-top: 4px;
      font-size: var(--ui-font-caption);
      color: var(--ui-label-2);
    }

    .geo-quota-setter__who {
      margin-top: 4px;
      font-size: var(--ui-font-micro);
      color: var(--ui-label-3);
    }
  }
}

.main-grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: start;
}

.side-column {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
}

.panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 12px;
  width: 100%;
}

.panel-title-group {
  min-width: 0;
}

.panel-title {
  margin: 0;
  color: var(--ui-label);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  letter-spacing: -0.01em;
}

.panel-sub {
  margin: 2px 0 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-micro);
  line-height: var(--ui-font-caption-line);
}

.trend-card,
.model-card,
.perf-card,
.recent-card,
.logs-card {
  min-width: 0;
}

.chart-container {
  height: 280px;
  padding: 8px 0 0;
  opacity: 1;
  transition: opacity var(--ui-dur-popover) var(--ui-ease-spring);

  &.is-fading {
    opacity: 0.35;
  }

  .chart-legend {
    display: flex;
    gap: 20px;
    margin-bottom: 12px;

    .legend-item {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: var(--ui-font-caption);
      color: var(--ui-label-2);
    }

    .legend-dot {
      width: 9px;
      height: 9px;
      border-radius: var(--ui-radius-pill);

      &.token-dot {
        background: var(--ui-accent);
      }

      &.cost-dot {
        background: var(--ui-orange-text);
      }
    }
  }

  .chart-area {
    height: 212px;
    display: flex;
    flex-direction: column;
  }

  .chart-bars {
    flex: 1;
    display: flex;
    align-items: flex-end;
    gap: 10px;
    min-height: 0;
  }

  .bar-group {
    flex: 1;
    display: flex;
    justify-content: center;
    height: 100%;
    align-items: flex-end;
  }

  .bar {
    width: 100%;
    max-width: 36px;
    border-radius: var(--ui-radius-sm) var(--ui-radius-sm) 0 0;
    position: relative;
    transition: height var(--ui-dur-popover) var(--ui-ease-spring);

    &.bar-token {
      background: linear-gradient(180deg, var(--ui-accent) 0%, var(--ui-accent-hover) 100%);
    }

    .bar-tooltip {
      position: absolute;
      top: -24px;
      left: 50%;
      transform: translateX(-50%);
      font-size: var(--ui-font-micro);
      font-variant-numeric: tabular-nums;
      color: var(--ui-label-2);
      white-space: nowrap;
      opacity: 0;
      transition: opacity var(--ui-dur-fast) ease;
    }

    &:hover .bar-tooltip {
      opacity: 1;
    }
  }

  .chart-labels {
    display: flex;
    padding: 8px 0 0;
    border-top: 1px solid var(--ui-hairline);

    .chart-label {
      flex: 1;
      text-align: center;
      font-size: var(--ui-font-micro);
      color: var(--ui-label-3);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
}

.trend-card :deep(.ant-radio-button-wrapper) {
  color: var(--ui-label-2);
  background: var(--ui-surface);
  border-color: var(--ui-hairline);

  &:hover {
    color: var(--ui-accent-text);
  }
}

.trend-card :deep(.ant-radio-button-wrapper-checked:not(.ant-radio-button-wrapper-disabled)) {
  color: var(--ui-accent-text);
  background: var(--ui-accent-soft);
  border-color: var(--ui-accent);
}

.trend-card :deep(.ant-radio-button-wrapper-checked:not(.ant-radio-button-wrapper-disabled)::before) {
  background: var(--ui-accent);
}

.pie-chart-placeholder {
  .pie-visual {
    position: relative;
    width: 152px;
    height: 152px;
    margin: 0 auto;
  }

  .pie-ring {
    width: 100%;
    height: 100%;
    border-radius: var(--ui-radius-pill);
    mask: radial-gradient(transparent 55%, #000 55%);
  }

  .pie-center {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    text-align: center;

    .pie-total {
      font-size: var(--ui-font-metric);
      font-weight: var(--ui-font-metric-weight);
      line-height: var(--ui-font-metric-line);
      font-variant-numeric: tabular-nums;
      color: var(--ui-label);
    }

    .pie-label {
      font-size: var(--ui-font-micro);
      color: var(--ui-label-2);
    }
  }

  .pie-legend {
    margin-top: 16px;

    .legend-row {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 30px;
      padding: 0 2px;
      font-size: var(--ui-font-caption);
      border-radius: var(--ui-radius-sm);
      transition: background var(--ui-dur-fast) ease;

      &:hover {
        background: var(--ui-fill-hover);
      }
    }

    .legend-color-block {
      flex: none;
      width: 9px;
      height: 9px;
      border-radius: var(--ui-radius-sm);
    }

    .legend-model-name {
      flex: 0 1 auto;
      max-width: 45%;
      color: var(--ui-label);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .legend-bar {
      flex: 1;
      height: 5px;
      min-width: 24px;
      border-radius: var(--ui-radius-pill);
      background: var(--ui-fill);
      overflow: hidden;

      i {
        display: block;
        height: 100%;
        border-radius: var(--ui-radius-pill);
        background: var(--ui-accent);
        transition: width var(--ui-dur-popover) var(--ui-ease-spring);
      }
    }

    .legend-percent {
      flex: none;
      min-width: 48px;
      text-align: right;
      color: var(--ui-label);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
  }
}

.performance-list {
  .performance-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    min-height: var(--ui-row-height-compact);
    border-bottom: 1px solid var(--ui-hairline);

    &:last-child {
      border-bottom: none;
    }

    .perf-label {
      font-size: var(--ui-font-caption);
      color: var(--ui-label-2);
    }

    .perf-value {
      font-size: var(--ui-font-body);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--ui-label);
    }
  }
}

.perf-value--none {
  color: var(--ui-label-3);
  font-weight: 400;
}

.recent-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.recent-row {
  display: grid;
  grid-template-columns: 150px 110px minmax(0, 1fr) 90px 60px;
  align-items: center;
  gap: 10px;
  min-height: var(--ui-row-height);
  padding: 0 4px;
  border-bottom: 1px solid var(--ui-hairline);
  font-size: var(--ui-font-caption);
  border-radius: var(--ui-radius-sm);
  transition: background var(--ui-dur-fast) ease;

  &:last-child {
    border-bottom: none;
  }

  &:hover {
    background: var(--ui-fill-hover);
  }
}

.recent-time {
  color: var(--ui-label-2);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.recent-model {
  color: var(--ui-label);
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.recent-type {
  color: var(--ui-label-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.recent-tokens {
  color: var(--ui-label);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.recent-status {
  justify-self: end;
  padding: 1px 8px;
  border-radius: var(--ui-radius-pill);
  font-size: var(--ui-font-micro);
  white-space: nowrap;

  &.is-ok {
    color: var(--ui-green-text);
    background: var(--ui-fill);
  }

  &.is-bad {
    color: var(--ui-danger-text);
    background: var(--ui-fill);
  }
}

.tokens-badge {
  display: inline-block;
  padding: 2px 8px;
  background: var(--ui-accent-soft);
  color: var(--ui-accent-text);
  border-radius: var(--ui-radius-sm);
  font-size: var(--ui-font-micro);
  font-variant-numeric: tabular-nums;
}

.cost-value {
  color: var(--ui-orange-text);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.pagination-wrapper {
  margin-top: 14px;
  display: flex;
  justify-content: flex-end;
}

/* 表格空态那一格：占位与全站一致，句子由后端发 */
.logs-empty {
  padding: 32px 0;
}

/* 「有行、筛选没命中」那句：说的是界面这一侧的过滤，不是后端那一档空 */
.filter-miss {
  margin: 0;
  text-align: center;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}

/* ---- 右侧「完整用量明细」抽屉 ---- */
.detail-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.detail-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.detail-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface-subtle);

  small {
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
  }

  strong {
    color: var(--ui-label);
    font-size: var(--ui-font-metric);
    font-weight: var(--ui-font-metric-weight);
    line-height: var(--ui-font-metric-line);
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }
}

.detail-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.detail-heading {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  font-weight: 600;
}

.detail-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.detail-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: var(--ui-row-height-compact);
  border-bottom: 1px solid var(--ui-hairline);
  font-size: var(--ui-font-caption);

  &:last-child {
    border-bottom: none;
  }
}

.detail-row__name {
  flex: 1;
  min-width: 0;
  color: var(--ui-label);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.detail-row__num {
  color: var(--ui-label-2);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.detail-row__pct {
  min-width: 52px;
  text-align: right;
  color: var(--ui-label);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* ---- 「计费口径」Sheet ---- */
.basis-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.basis-block {
  h4 {
    margin: 0 0 4px;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  p {
    margin: 0;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    line-height: 1.65;
  }
}

@media (max-width: 1280px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .main-grid,
  .split-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 900px) {
  .kpi-grid,
  .mini-stat-row,
  .detail-summary {
    grid-template-columns: minmax(0, 1fr);
  }

  .recent-row {
    grid-template-columns: 120px minmax(0, 1fr) 70px 48px;
  }

  .recent-type {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .chart-container,
  .chart-container .bar,
  .chart-container .bar .bar-tooltip,
  .stat-tile,
  .panel-card,
  .recent-row,
  .pie-chart-placeholder .pie-legend .legend-row,
  .pie-chart-placeholder .pie-legend .legend-bar i {
    transition: none;
  }

  .stat-tile:hover {
    transform: none;
  }

  .glass-control--icon.is-spinning :deep(.anticon) {
    animation: none;
  }
}
</style>
