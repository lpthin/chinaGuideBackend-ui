<template>
  <div class="page-builder">
    <PageTitle />
    <filter-bar>
      <a-select
        v-model:value="siteId"
        style="width: 200px"
        allow-clear
        placeholder="全部站点"
        :options="siteOptions"
        @change="loadPages"
      />
      <a-select
        v-model:value="statusFilter"
        style="width: 160px"
        allow-clear
        placeholder="全部状态"
        :options="statusOptions"
        @change="loadPages"
      />
      <template #actions>
        <a-space :size="8">
          <a-button @click="loadPages">刷新</a-button>
          <a-button v-if="canManagePages" @click="openBatchColumns">批量新建栏目页</a-button>
          <a-button v-if="canBuild" @click="openCreatePage">新建页面</a-button>
        </a-space>
      </template>
    </filter-bar>

    <!-- 这一页是组里最长的一页（实测整页 6113px），窄屏四栏折成一列后，
         光靠滚要找「区块序列」得先滚过一整屏页面列表；顶部这一排跳过去 -->
    <nav v-if="pages.length && canBuild" class="page-builder__anchors" aria-label="分区跳转" data-builder-anchors>
      <a
        v-for="section in SECTIONS"
        :key="section.id"
        class="page-builder__anchor"
        :href="`#${section.id}`"
        :data-builder-anchor="section.id"
        @click.prevent="jumpTo(section.id)"
      >{{ section.label }}</a>
    </nav>

    <a-alert
      v-if="!canBuild"
      class="page-builder__notice"
      type="info"
      show-icon
      message="这一页对你只到「读页面、改页面信息、发布与下线」"
      description="新建页面、加区块、改区块内容与样式、结构检查、保存布局、回滚版本都要 portal:build:manage（建站那半）。缺这一码时上面几个入口一律不出现，下面几项照常能用。"
    />

    <header class="page-builder__toolbar">
      <div class="page-builder__toolbar-left">
        <span class="page-builder__toolbar-title">
          {{ currentPage ? (currentPage.title || currentPage.slug || '未命名页面') : '未选择页面' }}
        </span>
        <span class="page-builder__muted">
          {{ dirty ? '有未保存的修改' : pageId ? `当前版本 v${baseVersion}` : '未选择页面' }}
        </span>
      </div>
      <div class="page-builder__toolbar-actions">
        <template v-if="canBuild">
          <a-button :disabled="!pageId" @click="check">检查结构</a-button>
          <a-button :disabled="saving || !pageId" :loading="saving" @click="save">保存</a-button>
        </template>
        <a-button :disabled="!pageId" @click="loadPreview">预览</a-button>
        <a-button
          type="primary"
          :disabled="!pageId"
          :loading="reviewLoading || publishing"
          @click="openPublishReview"
        >
          <CheckOutlined v-if="publishOk" />
          发布
        </a-button>
        <a-dropdown :trigger="['click']">
          <a-button>更多</a-button>
          <template #overlay>
            <div class="page-builder__more-panel">
              <a-button type="text" block :disabled="!pageId" @click="openVersions">版本历史</a-button>
              <a-button type="text" block :disabled="!pageId" @click="offline">下线</a-button>
              <a-button
                type="text"
                block
                :disabled="!pageId || translating"
                :loading="translating"
                @click="translateCurrentPage"
              >翻译此页</a-button>
            </div>
          </template>
        </a-dropdown>
      </div>
    </header>

    <a-alert
      v-if="staleHint"
      class="page-builder__stale"
      type="warning"
      show-icon
      :message="staleHint"
      description="页面内容更新后，这些语言的访客仍会看到上一次的译文；发布前请先点「翻译此页」重译，否则发布会带上旧译文。"
    />

    <a-spin :spinning="loadingPages">
      <!-- 这一页没行的那一句只认后端（M-P74）：空会被读成「这个站没有页面」，
           「读不到」与「真的没有」必须由后端答，界面不改写。
           权限那一段解释上面 a-alert 已经念过，这里不再抄第二份。 -->
      <empty-list-hint
        v-if="!pages.length"
        :loading="loadingPages"
        :read-failed="readFailed"
        :retry="loadPages"
        :empty-line="emptyLine"
        :empty-reason="emptyReason"
        :can-create="canBuild"
        create-label="新建页面"
        @create="openCreatePage"
      />
      <a-row
        v-else
        :gutter="12"
        class="page-builder__grid"
        :class="{ 'page-builder__grid--workbench': canBuild, 'is-inspector-collapsed': !inspectorOpen }"
      >
        <a-col :id="SECTION_IDS.pages" :xs="24" :lg="6" class="builder-col builder-col--pages">
          <a-card size="small" title="页面" class="builder-card builder-card--pages" :body-style="{ padding: '8px' }">
            <template v-if="canBuild" #extra>
              <a-button size="small" type="link" @click="openCreatePage">新建</a-button>
            </template>
            <a-list :data-source="pages" size="small">
              <template #renderItem="{ item }">
                <a-list-item
                  :class="{ 'page-builder__active': item.id === pageId }"
                  @click="selectPage(item.id)"
                >
                  <a-space direction="vertical" size="0" style="width: 100%">
                    <span>{{ item.title || item.slug || '未命名页面' }}</span>
                    <!-- 只有「全部站点」这一档需要它：单站口径下列表里本来就只有一家站的页 -->
                    <span v-if="siteId === null" class="page-builder__muted">站点：{{ siteLabel(item) }}</span>
                    <a-space size="4">
                      <a-tag>{{ statusLabels[item.status] || item.status }}</a-tag>
                      <a-tag v-if="item.isDemo" color="orange">演示</a-tag>
                      <span class="page-builder__muted">v{{ item.version }}</span>
                      <!-- 这里只列 slug，不列对外路径：路径规则的唯一真相在后端 PortalUrls.page()，
                         内置页是 /about、自定义页是 /p/x，在前端再拼一遍就是第二套真相。选中页面后看线上用的就是接口回传的 path。 -->
                    <span class="page-builder__muted">slug：{{ item.slug || '—' }}</span>
                    </a-space>
                  </a-space>
                </a-list-item>
              </template>
            </a-list>
          </a-card>
        </a-col>

        <!--
          租户档（没有 portal:build:manage）：这一屏只摆「页面清单 + 页面信息」。
          区块序列 / 内容与主题变量 / 预览是建站的三块工作面，对不建站的人就是一整屏点不动的死面板
          （Q-P7-3 拆码之后这一页本来就只给租户「读页、改页面信息、发布/下线」这半）。
          所以不是删页，是按码分档：有建设码的人下面三栏原样都在，缺码的人只看到自己真会改的那几格。
        -->
        <a-col v-if="!canBuild" :xs="24" :lg="18" class="builder-col builder-col--tenant-meta">
          <a-card size="small" title="页面信息" class="builder-card builder-card--tenant-meta" data-tenant-meta>
            <template #extra>
              <a-button size="small" type="link" :disabled="!previewPath" @click="openLivePage">看线上</a-button>
            </template>
            <p class="page-builder__muted">
              版式、区块内容与站点主题由平台侧统一维护，这一页改不了；这里只改这一页的标题、地址、导航位置与 SEO。
            </p>
            <a-form layout="vertical">
              <a-form-item label="标题"><a-input v-model:value="metaForm.title" /></a-form-item>
              <a-form-item label="slug"><a-input v-model:value="metaForm.slug" /></a-form-item>
              <a-form-item label="页面类型">
                <a-select v-model:value="metaForm.pageKind" :options="pageKindOptions" />
              </a-form-item>
              <a-form-item label="显示在导航">
                <a-switch v-model:checked="metaForm.navVisible" />
              </a-form-item>
              <a-form-item label="导航排序">
                <a-input-number v-model:value="metaForm.navSort" :min="0" :max="9999" />
              </a-form-item>
              <a-form-item label="SEO 标题"><a-input v-model:value="metaForm.seoTitle" /></a-form-item>
              <a-form-item label="SEO 描述"><a-textarea v-model:value="metaForm.seoDescription" :rows="3" /></a-form-item>
              <a-form-item label="SEO 关键词"><a-input v-model:value="metaForm.seoKeywords" /></a-form-item>
            </a-form>
            <a-space>
              <a-button :loading="savingMeta" :disabled="savingMeta || !pageId" @click="saveMeta">保存页面信息</a-button>
            </a-space>
          </a-card>
        </a-col>

        <a-col v-if="canBuild" :id="SECTION_IDS.blocks" :xs="24" :lg="6" class="builder-col builder-col--blocks">
          <a-card size="small" title="区块序列" class="builder-card builder-card--blocks" :body-style="{ padding: '8px' }">
            <template #extra>
              <a-space size="4">
                <a-button size="small" type="link" @click="blockPanelOpen = true">添加区块</a-button>
                <button
                  type="button"
                  class="icon-btn icon-btn--sm"
                  :aria-label="blocksCollapsed ? '展开区块库' : '收起区块库'"
                  :title="blocksCollapsed ? '展开区块库' : '收起区块库'"
                  @click="blocksCollapsed = !blocksCollapsed"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path :d="blocksCollapsed ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6'" />
                  </svg>
                </button>
              </a-space>
            </template>

            <div v-show="!blocksCollapsed" class="builder-blocks__body">
            <p class="page-builder__muted page-builder__shell-hint">
              页头与页脚由站点统一渲染，不在下面的区块序列里；改一次全站生效。
            </p>
            <p v-if="!layoutBlocks.length" class="page-builder__muted">还没有区块，先添加一个</p>
            <div
              v-for="(block, index) in layoutBlocks"
              :key="block.instanceId"
              class="page-builder__block"
              :class="{ 'page-builder__block--active': index === activeIndex }"
              @click="activeIndex = index"
            >
              <span class="page-builder__block-name">{{ nameOf(block.blockKey) }}</span>
              <span class="page-builder__block-id">{{ block.instanceId }}</span>
              <a-space v-if="canBuild" size="2" class="page-builder__block-ops">
                <a-button size="small" type="text" :disabled="index === 0" @click.stop="move(index, -1)">↑</a-button>
                <a-button
                  size="small"
                  type="text"
                  :disabled="index === layoutBlocks.length - 1"
                  @click.stop="move(index, 1)"
                >↓</a-button>
                <a-button size="small" type="text" danger @click.stop="removeBlock(index)">删</a-button>
              </a-space>
            </div>
            <a-alert
              v-if="canBuild && maxInstancesReached"
              type="warning"
              show-icon
              message="已达到区块数量上限，添加按钮会一直禁用（单页最多 30 个区块）"
            />
            </div>
          </a-card>
        </a-col>

        <a-col v-if="canBuild" :id="SECTION_IDS.content" :xs="24" :lg="6" class="builder-col builder-col--content">
          <a-card
            size="small"
            class="builder-card builder-inspector"
            :title="activeBlock ? `内容：${nameOf(activeBlock.blockKey)}` : '内容'"
          >
            <template #extra>
              <a-space size="4">
                <a-button size="small" type="link" @click="openMeta">页面信息</a-button>
                <button
                  type="button"
                  class="icon-btn icon-btn--sm"
                  aria-label="收起检查器"
                  title="收起检查器"
                  @click="inspectorOpen = false"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                </button>
              </a-space>
            </template>
            <p v-if="!activeBlock" class="page-builder__muted">左边选一个区块来编辑它的内容</p>
            <BlockPropsForm
              v-else
              :schema="schemaOf(activeBlock.blockKey)"
              :allowed-sources="allowedSourcesOf(activeBlock.blockKey)"
              :model="(activeBlock.props as Record<string, unknown>) || {}"
              @update:model="props => writeProps(activeIndex, props)"
            />

            <a-divider style="margin: 12px 0" />
            <div class="page-builder__theme">
              <span class="page-builder__muted">本页主题覆盖（只填这页要改的键，其余跟随站点主题；白名单由服务端给，当前 {{ tokenFields.length }} 个旋钮）</span>
              <ThemeTokenForm
                :fields="tokenFields"
                :model="themeJson"
                empty-hint="样式变量清单还没取到：这里不留第二份清单，刷新页面重试。"
                @update="writeTheme"
                @clear="clearTheme"
              />
            </div>
          </a-card>

          <!-- 站级主题挨着「本页主题覆盖」摆：这两个框的关系就是这一版的模型（站点打底、本页改键），
               分在两个页面就没人能看出「为什么我改了主色这一页没变」 -->
          <SiteThemePanel v-if="canBuild" class="page-builder__site-theme" :site-id="siteId" :fields="tokenFields" @updated="loadPreview" />
        </a-col>

        <a-col v-if="canBuild" :id="SECTION_IDS.preview" :xs="24" :lg="6" class="builder-col builder-col--preview">
          <a-card size="small" title="预览" class="builder-card builder-canvas">
            <template #extra>
              <a-space size="4">
                <a-button size="small" type="link" :disabled="!pageId" @click="loadPreview">重新取</a-button>
                <a-button size="small" type="link" :disabled="!previewPath" @click="openLivePage">看线上</a-button>
              </a-space>
            </template>
            <div class="builder-canvas__head">
              <UiSegmented
                :model-value="previewDevice"
                :options="previewDeviceOptions"
                size="sm"
                aria-label="预览设备"
                @update:model-value="setPreviewDevice"
              />
              <button
                v-if="!inspectorOpen"
                type="button"
                class="tool-btn"
                @click="inspectorOpen = true"
              >显示检查器</button>
            </div>
            <!-- 预览口径（只认已保存那一版）已搬进引导机器人：首访说一句，全文留在页头问号里 -->
            <div :key="previewDevice" class="builder-canvas__stage" :data-device="previewDevice">
              <PortalViewportPreview
                class="page-builder__preview"
                v-model:device="previewDevice"
                :blocks="preview?.blocks ?? null"
                :theme="preview?.theme ?? null"
                :shell="null"
              />
            </div>
            <p v-if="preview?.skippedBlocks?.length" class="page-builder__muted">
              有 {{ preview.skippedBlocks.length }} 个区块当前不可显示：{{ preview.skippedBlocks.join('、') }}
            </p>
          </a-card>
        </a-col>
      </a-row>
    </a-spin>

    <!-- 添加区块：从左下角滑出的玻璃面板按分类选区块 -->
    <div v-if="blockPanelOpen" class="block-library-panel" role="dialog" aria-label="添加区块">
      <div class="block-library-panel__head">
        <span>添加区块</span>
        <button type="button" class="icon-btn icon-btn--sm" aria-label="关闭区块面板" title="关闭" @click="blockPanelOpen = false">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <p v-if="!blockGroups.length" class="page-builder__muted">区块库还没有加载出来</p>
      <div v-for="group in blockGroups" :key="group.category" class="block-library-panel__group">
        <span class="block-library-panel__category">{{ group.category }}</span>
        <button
          v-for="block in group.blocks"
          :key="block.blockKey"
          type="button"
          class="block-library-panel__item"
          :disabled="!canAdd(block)"
          @click="addBlockFromPanel(block)"
        >
          <span>{{ block.name }}</span>
          <span class="page-builder__muted">{{ block.blockKey }}</span>
        </button>
      </div>
    </div>

    <UiSheet v-model:open="validateSheetOpen" title="结构检查结果" :width="520">
      <p class="page-builder__muted">结构检查未通过（{{ validateErrors.length }} 条）</p>
      <ul class="page-builder__check-list">
        <li v-for="(error, index) in validateErrors" :key="index">{{ error }}</li>
      </ul>
      <p class="page-builder__muted">
        改完对应区块后点「重新检查」；找不到问题区块可直接回滚历史版本。
      </p>
      <template #footer>
        <button type="button" class="tool-btn" @click="validateSheetOpen = false">关闭</button>
        <button type="button" class="tool-btn" @click="openVersions">回滚历史版本</button>
        <a-button size="small" @click="check">重新检查</a-button>
      </template>
    </UiSheet>

    <!-- 发布前审核（P0）：点发布先审这一份草稿，真实缺陷没有人工放行口 -->
    <a-drawer v-model:open="reviewOpen" title="发布前审核" width="560" @close="closeReview">
      <div class="review-panel">
        <div class="review-service">
          <div class="review-service-head">
            <a-tag :color="reviewServiceColor(reviewServiceState)">
              {{ reviewServiceLabel(reviewServiceState) }}
            </a-tag>
            <span class="review-service-meta">{{ reviewServiceMeta }}</span>
            <a-button size="small" :loading="reviewServiceStatusLoading" :disabled="reviewServiceStatusLoading" @click="recheckReviewService">
              重新检测
            </a-button>
          </div>
          <div v-if="reviewServiceStatus?.checkedAt" class="review-service-time">
            检测时间：{{ formatDateTime(reviewServiceStatus.checkedAt) }}
          </div>
          <a-alert
            v-if="reviewServiceBannerInfo"
            :type="reviewServiceBannerInfo.type"
            show-icon
            :message="reviewServiceBannerInfo.message"
            :description="reviewServiceBannerInfo.description"
          />
        </div>
        <a-spin v-if="reviewLoading" tip="正在启动审核…" />
        <template v-else-if="review">
          <a-alert
            v-if="!reviewMatchesCurrent"
            type="warning"
            show-icon
            message="这份审核结论已失效"
            description="审核之后页面又保存过，当前草稿和当时审的那份不一样。请重新审核后再发布。"
          />
          <a-alert
            v-else-if="review.status === 'running'"
            type="info"
            show-icon
            message="正在用真实浏览器检查"
            description="审核服务正在打开这份草稿的签名预览，检查联系区块对齐、页脚分层、溢出/重叠、图片加载与文字对比度。通常十几秒，请稍等。"
          />
          <a-alert
            v-else-if="review.status === 'error'"
            type="error"
            show-icon
            message="审核没能完成，本次发布被拦下"
            :description="review.failureReason || '审核服务不可达，请检查审核服务后重新审核。'"
          />
          <a-alert
            v-else-if="review.decision === 'block'"
            type="error"
            show-icon
            :message="`审核未通过：${review.blockingCount} 个必须修的问题`"
            description="真实缺陷没有人工放行。请按下面的证据逐项修好，再点「重新审核」。"
          />
          <a-alert
            v-else
            type="success"
            show-icon
            message="审核通过"
            description="结构项与渲染项都通过，可以确认发布。"
          />

          <div class="review-section-title">检查项</div>
          <div class="review-checks">
            <div v-for="check in reviewChecks" :key="check.code" class="review-check">
              <div class="review-check-main">
                <div class="review-check-label">
                  <span class="review-check-code">{{ check.code }}</span>{{ check.label }}
                </div>
                <div class="review-check-detail">{{ check.detail }}</div>
              </div>
              <a-tag :color="checkTagColor(check.status)">{{ checkStatusText[check.status] || check.status }}</a-tag>
            </div>
          </div>

          <a-alert
            v-if="review.status === 'completed' && review.decision === 'pass' && reviewShadowIssues.length"
            type="info"
            show-icon
            :message="`${reviewShadowIssues.length} 条影子规则提醒，不拦发布`"
            description="页脚分层、溢出/重叠、图片加载、对比度这四条 P1 规则当前只记录不拦截。可以现在修，也可以直接发布。"
          />

          <div v-if="canOverrideReview" class="review-override">
            <a-alert
              type="warning"
              show-icon
              message="审核服务故障下的超管例外发布"
              description="只有审核服务本身不可用（不是页面有真实缺陷）才允许例外发布。原因必填，会写进审核留痕，事后可追溯。"
            />
            <a-textarea
              v-model:value="overrideReason"
              :rows="3"
              :maxlength="200"
              show-count
              placeholder="必填：说明为什么必须在审核服务不可用时发布（例如「审核服务停机，客户交付窗口今天截止」）"
            />
            <a-button
              type="primary"
              danger
              :loading="publishing"
              :disabled="!overrideReason.trim()"
              @click="overridePublish"
            >
              填写原因并例外发布
            </a-button>
          </div>

          <template v-if="review.issues.length">
            <div class="review-section-title">问题与证据</div>
            <a-space direction="vertical" size="small" style="width: 100%">
              <a-card v-for="(issue, index) in review.issues" :key="`${issue.ruleId}-${index}`" size="small">
                <template #title>
                  <a-tag :color="issue.severity === 'blocking' ? 'red' : 'orange'">
                    {{ issue.severity === 'blocking' ? '必须修' : issue.source === 'render' ? '影子规则·仅提醒' : '提醒' }}
                  </a-tag>
                  <span class="review-issue-title">{{ issue.title }}</span>
                </template>
                <p class="review-issue-detail">{{ issue.detail }}</p>
                <div
                  v-if="issue.evidence?.bandLeft != null && issue.evidence?.contactLeft != null"
                  class="review-metrics"
                >
                  文字段落标题 {{ issue.evidence.bandLeft }}px · 联系标题 {{ issue.evidence.contactLeft }}px
                  · 相差 {{ issue.evidence.diff }}px（容差 {{ issue.evidence.tolerance }}px）
                </div>
                <img
                  v-if="issue.evidence?.screenshot"
                  :src="issue.evidence.screenshot"
                  class="review-shot"
                  alt="审核截图证据"
                />
              </a-card>
            </a-space>
          </template>

          <div class="review-actions">
            <a-button size="small" @click="openReviewPreview">查看草稿预览</a-button>
            <a-button
              size="small"
              :loading="reviewBusy"
              :disabled="review.status === 'running' || reviewServiceBlocks"
              @click="rerunReview"
            >
              重新审核
            </a-button>
            <a-button type="primary" :loading="publishing" :disabled="!canPublish" @click="confirmPublish">
              {{ waitingReview ? '等待审核完成（' + publishWaitSeconds + 's）' : '确认发布' }}
            </a-button>
          </div>
        </template>
        <template v-else>
          <a-alert
            type="warning"
            show-icon
            message="审核还没有开始"
            description="发布前必须让审核服务看一遍这一份草稿。若刚遇到服务错误，请点下方开始审核。"
          />
          <div class="review-actions">
            <a-button type="primary" :loading="reviewBusy" :disabled="reviewServiceBlocks" @click="rerunReview">
              开始审核
            </a-button>
          </div>
          <div v-if="canOverrideReview" class="review-override">
            <a-alert
              type="warning"
              show-icon
              message="审核服务不可用时的超管例外发布"
              description="只有审核服务本身不可用（不是页面有真实缺陷）才允许例外发布。原因必填，会写进审核留痕，事后可追溯。"
            />
            <a-textarea
              v-model:value="overrideReason"
              :rows="3"
              :maxlength="200"
              show-count
              placeholder="必填：说明为什么必须在审核服务不可用时发布（例如「审核服务停机，客户交付窗口今天截止」）"
            />
            <a-button
              type="primary"
              danger
              :loading="publishing"
              :disabled="!overrideReason.trim()"
              @click="overridePublish"
            >
              填写原因并例外发布
            </a-button>
          </div>
        </template>
      </div>
    </a-drawer>

    <a-modal v-model:open="createOpen" title="新建页面" @ok="createPage">
      <a-form layout="vertical">
        <a-form-item label="标题" required>
          <a-input v-model:value="createForm.title" placeholder="例如：关于我们" />
        </a-form-item>
        <a-form-item label="slug" extra="留空则由标题生成；对外地址是 /p/{slug}，只有内置页 home/about/services/cases/news/contact 走短路径">
          <a-input v-model:value="createForm.slug" placeholder="about" />
        </a-form-item>
        <a-form-item label="站点">
          <a-select v-model:value="createForm.siteId" :options="siteOptions" placeholder="默认当前站点" allow-clear />
        </a-form-item>
        <a-form-item label="页面类型">
          <a-select v-model:value="createForm.pageKind" :options="pageKindOptions" />
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal v-model:open="batchColumnsOpen" title="批量新建栏目页" :confirm-loading="batchColumnsLoading" @ok="createColumns">
      <a-form layout="vertical">
        <a-form-item label="栏目清单" extra="每行一条：slug|标题|描述（描述可空）。slug 已存在的会被跳过，并在结果里说清原因">
          <a-textarea v-model:value="batchColumnsText" :rows="8" placeholder="entry-visa|Entry & Visa|签证入境说明" />
        </a-form-item>
      </a-form>
    </a-modal>

    <UiDrawer v-model:open="metaOpen" title="页面信息" :width="440">
      <a-form layout="vertical">
        <a-form-item label="标题"><a-input v-model:value="metaForm.title" /></a-form-item>
        <a-form-item label="slug"><a-input v-model:value="metaForm.slug" /></a-form-item>
        <a-form-item label="页面类型">
          <a-select v-model:value="metaForm.pageKind" :options="pageKindOptions" />
        </a-form-item>
        <a-form-item label="显示在导航">
          <a-switch v-model:checked="metaForm.navVisible" />
        </a-form-item>
        <a-form-item label="导航排序">
          <a-input-number v-model:value="metaForm.navSort" :min="0" :max="9999" />
        </a-form-item>
        <a-form-item label="SEO 标题"><a-input v-model:value="metaForm.seoTitle" /></a-form-item>
        <a-form-item label="SEO 描述"><a-textarea v-model:value="metaForm.seoDescription" :rows="3" /></a-form-item>
        <a-form-item label="SEO 关键词"><a-input v-model:value="metaForm.seoKeywords" /></a-form-item>
      </a-form>
      <template #footer>
        <button type="button" class="tool-btn" @click="metaOpen = false">取消</button>
        <a-button :loading="savingMeta" :disabled="savingMeta" @click="saveMeta">保存页面信息</a-button>
      </template>
    </UiDrawer>

    <a-drawer v-model:open="versionsOpen" title="版本历史" width="880">
      <DataTable
        :data-source="versions"
        :columns="versionColumns"
        :pagination="false"
        row-key="versionNo"
        size="small"
        :scroll="{ y: 320 }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'changeSource'">
            {{ changeSourceLabels[record.changeSource] || record.changeSource || '未知' }}
          </template>
          <template v-else-if="column.key === 'createdAt'">
            {{ formatDateTime(record.createdAt) }}
          </template>
          <template v-else-if="column.key === 'op'">
            <a-space size="4">
              <a-button size="small" type="link" :disabled="!diffFrom" @click="showDiff(record.versionNo)">
                与 {{ diffFrom }} 对比
              </a-button>
              <a-popconfirm
                v-if="canBuild"
                title="回滚会把这一版内容原样写回，并新增一条回滚记录，确定吗？"
                @confirm="rollback(record.versionNo)"
              >
                <a-button size="small" type="link">回滚到此版</a-button>
              </a-popconfirm>
            </a-space>
          </template>
        </template>
      </DataTable>
      <a-divider>字段级差异</a-divider>
      <pre class="page-builder__diff">{{ diffText }}</pre>
    </a-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import { CheckOutlined } from '@ant-design/icons-vue'
import { useRoute } from 'vue-router'
import {
  portalPagesApi,
  type PortalBlockMeta,
  type PortalPage,
  type PortalPageFreshness,
  type PortalPageVersion,
  type PreviewPage
} from '../../api/portalPages'
import { portalSitesApi } from '../../api/portalSites'
import { openSitesOf } from '../../utils/portalSites'
import { portalPageTranslationApi } from '../../api/portalTranslations'
import { describeHttpError } from '../../api/http'
import { themePresetsApi, type ThemeTokenField } from '../../api/themePresets'
import { useAuthStore } from '../../stores/auth'
import { confirmStalePageBeforePublish } from '../../composables/confirmStalePublish'
import { portalPageReviewApi, type ReviewServiceStatus, type ReviewSummary } from '../../api/portalPageReview'
import { isReviewRunningError, waitForPublishReview } from '../../utils/publishReviewWait'
import { snapshotFailureNotice } from '../../utils/publishSnapshotNotice'
import {
  reviewServiceBanner,
  reviewServiceBlocksAudit,
  reviewServiceColor,
  reviewServiceLabel,
  type ReviewServiceState
} from './reviewServiceStatus'
import { formatDateTime } from '../../utils/format'
import ThemeTokenForm from './builder/ThemeTokenForm.vue'
import SiteThemePanel from './builder/SiteThemePanel.vue'
import BlockPropsForm from './builder/BlockPropsForm.vue'
import PortalViewportPreview from '../../portal/blocks/PortalViewportPreview.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'
import EmptyListHint from '../../components/EmptyListHint.vue'
import FilterBar from '../../components/FilterBar.vue'
import DataTable from '../../components/DataTable.vue'
import { asEmptyReason, type EmptyReason } from '../../utils/emptyPage'
import PageTitle from '../../components/PageTitle.vue'
import { UiDrawer, UiSegmented, UiSheet } from '../../components/ui'

/**
 * 门户页面搭建器：区块白名单 + design token 白名单，没有任何「写 HTML / 写 CSS」的入口。
 *
 * 三条来自 Spec 的硬约束在界面上的落点：
 * 1. 区块列表、props 表单与样式变量清单全部来自服务端（/api/portal/blocks、/portal/theme-presets/tokens），
 *    前端不维护字段清单；
 * 2. 保存必须带 baseVersion，冲突由后端回中文错（409），这里绝不静默覆盖别人；
 * 3. 发布/下线是动作按钮，不提供「把 status 改一下再保存」的路径——published 只能由发布动作产生。
 *
 * 第四件事（Q-P7-3）：这一页跨两档权限，按钮按档出现。
 * 读页面、改页面信息、发布、下线、看版本 = portal:page:manage（租户管理员有），
 * 新建页面、区块装配、结构检查、保存布局、回滚 = portal:build:manage（V93 的 N2：租户不做建站）。
 * 后端逐方法判权，界面不许替它演：缺建设码时那些入口一律不出现，而不是点了收一串 403。
 *
 * 排序用上下按钮而不是拖拽库：区块数量上限 30，按钮够用还免去一个前端依赖，
 * 拖拽要在 iframe/滚动容器里处理命中测试，收益不抵成本。
 */
interface LayoutBlock {
  instanceId: string
  blockKey: string
  props?: Record<string, unknown>
}

/**
 * 四个分区的锚点。这一页折到窄屏是四栏竖着排（实测整页 6113px，组里最长），
 * 顶部这一排跳板与那四栏读同一份 id——写两份就会有一边改了另一边不知道。
 */
const SECTION_IDS = {
  pages: 'builder-section-pages',
  blocks: 'builder-section-blocks',
  content: 'builder-section-content',
  preview: 'builder-section-preview'
} as const

const SECTIONS: Array<{ id: string; label: string }> = [
  { id: SECTION_IDS.pages, label: '页面' },
  { id: SECTION_IDS.blocks, label: '区块序列' },
  { id: SECTION_IDS.content, label: '内容与主题' },
  { id: SECTION_IDS.preview, label: '预览' }
]

function jumpTo(id: string): void {
  const target = document.getElementById(id)
  if (!target || typeof target.scrollIntoView !== 'function') return
  target.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const auth = useAuthStore()
const route = useRoute()
// 预览口径与页头页脚的口径都在 copy/robot.ts 一份：首访说一句，全文靠页头问号复看
const robot = useRobotNotices()
/** 建站那半（新建页 / 区块装配 / 结构检查 / 保存布局 / 回滚）：缺这一码时这些入口一律不出现，而不是点了吃 403 */
const canBuild = computed(() => auth.hasPermission('portal:build:manage'))
/** 「栏目页」入口复用这一页：同一屏只列 page_kind=column 的页，标题仍由 PageTitle 读路由 meta.title */
const isColumnsView = computed(() => route.name === 'workspace-portal-columns')
/** 批量新建栏目页是栏目的读/写码（portal:page:manage），与建站那半的 canBuild 分开判 */
const canManagePages = computed(() => auth.hasPermission('portal:page:manage'))

/** 页面类型的白名单：后端词表的镜像，自由文本会让「类型筛选/栏目筛选」在读的时候才发现拼错 */
const pageKindOptions = [
  { value: 'home', label: '首页' },
  { value: 'about', label: '关于' },
  { value: 'services', label: '服务' },
  { value: 'cases', label: '案例' },
  { value: 'news', label: '资讯' },
  { value: 'contact', label: '联系' },
  { value: 'jobs', label: '招聘' },
  { value: 'custom', label: '自定义页' },
  { value: 'column', label: '栏目页' },
  { value: 'page', label: '普通页' }
]

const statusLabels = ref<Record<string, string>>({})
const changeSourceLabels = ref<Record<string, string>>({})
const siteId = ref<number | null>(null)
const statusFilter = ref<string | undefined>(undefined)
const sites = ref<Array<{ id: number; name: string }>>([])
const pages = ref<PortalPage[]>([])
const blocks = ref<PortalBlockMeta[]>([])
const loadingPages = ref(false)
const emptyLine = ref('')
const emptyReason = ref<EmptyReason>(null)
const readFailed = ref('')
const saving = ref(false)
const translating = ref(false)
/** 当前页面的译文新鲜度：页面 updatedAt 比译文 translatedAt 新即过期 */
const freshness = ref<PortalPageFreshness | null>(null)
const staleHint = computed(() => {
  const stale = freshness.value?.staleLocales || []
  if (!stale.length) return ''
  const labels = freshness.value?.staleLabels || stale.join('、')
  return `页面译文已过期：${labels}`
})

/**
 * 发布前审核抽屉（P0）。点「发布」先开这里，不再直接调发布接口：
 * 审核服务看的是后端落库的草稿，所以有未保存修改时必须先保存，否则审的是一份旧内容。
 */
const reviewOpen = ref(false)
const reviewLoading = ref(false)
const reviewBusy = ref(false)
const publishing = ref(false)
/** 发布成功的对勾反馈（文案不变，只多一枚图标） */
const publishOk = ref(false)
/** PUB-02：第一次点发布撞上审核 RUNNING 时进入等待态，按钮上显示已等秒数 */
const waitingReview = ref(false)
const publishWaitSeconds = ref(0)
const review = ref<ReviewSummary | null>(null)
const reviewMatchesCurrent = ref(false)
const reviewServiceStatus = ref<ReviewServiceStatus | null>(null)
const reviewServiceStatusLoading = ref(false)
let reviewPollTimer: ReturnType<typeof setTimeout> | null = null

const pageId = ref<number | null>(null)
const baseVersion = ref<number | null>(null)
const layoutBlocks = ref<LayoutBlock[]>([])
const themeJson = ref<Record<string, string | number>>({})
/** 可改的样式变量：整份清单（键名 + 种类 + 区间）来自 /portal/theme-presets/tokens，前端不写死 */
const tokenFields = ref<ThemeTokenField[]>([])
const activeIndex = ref(-1)
const dirty = ref(false)
const validateErrors = ref<string[]>([])
const validateSheetOpen = ref(false)
const preview = ref<PreviewPage | null>(null)
const previewDevice = ref<'desktop' | 'tablet' | 'mobile'>('desktop')
const previewDeviceOptions = [
  { label: '桌面', value: 'desktop' },
  { label: '平板', value: 'tablet' },
  { label: '手机', value: 'mobile' }
]
/** 工作台：右侧属性检查器可收起、左侧区块库可折叠、添加区块面板从左侧滑出 */
const inspectorOpen = ref(true)
const blocksCollapsed = ref(false)
const blockPanelOpen = ref(false)

const createOpen = ref(false)
const createForm = reactive<{ title: string; slug: string; siteId: number | null; pageKind: string }>({
  title: '',
  slug: '',
  siteId: null,
  pageKind: 'custom'
})
const batchColumnsOpen = ref(false)
const batchColumnsText = ref('')
const batchColumnsLoading = ref(false)
const metaOpen = ref(false)
const savingMeta = ref(false)
const metaForm = reactive<Record<string, unknown>>({})

const versionsOpen = ref(false)
const versions = ref<PortalPageVersion[]>([])
const diffFrom = ref<number | null>(null)
const diffText = ref('')

const statusOptions = computed(() =>
  Object.entries(statusLabels.value).map(([value, label]) => ({ value, label }))
)

const siteOptions = computed(() => sites.value.map(site => ({ value: site.id, label: site.name })))

const currentPage = computed(() => pages.value.find(page => page.id === pageId.value) || null)

function setPreviewDevice(value: string | number) {
  previewDevice.value = value as 'desktop' | 'tablet' | 'mobile'
}

/**
 * 「全部站点」那一档必须说出每一行属于哪一家。
 *
 * <p>2026-10-16 走查：一个租户同时有开通站与交付站时，页面列表里两行的标题都叫「首页」，
 * 界面不写站点就分不出改的是哪一座——点错一行，保存下去改的就是另一座站的页。</p>
 */
const siteNames = computed(() => new Map(sites.value.map(site => [site.id, site.name])))

/** 名字读不进来时摆 id，不摆空：空着看着像「这页不属于任何站」，而真相是那一行站点记录没在下拉里 */
function siteLabel(page: PortalPage): string {
  if (page.siteId == null) return '未归属站点'
  return siteNames.value.get(page.siteId) ?? `站点 #${page.siteId}`
}

const blockGroups = computed(() => {
  const groups = new Map<string, PortalBlockMeta[]>()
  blocks.value.forEach(block => {
    const list = groups.get(block.category) || []
    list.push(block)
    groups.set(block.category, list)
  })
  return Array.from(groups.entries()).map(([category, list]) => ({ category, blocks: list }))
})

const activeBlock = computed(() => (activeIndex.value >= 0 ? layoutBlocks.value[activeIndex.value] ?? null : null))

const previewPath = computed(() => preview.value?.path || null)

const maxInstancesReached = computed(() => layoutBlocks.value.length >= 30)

/** 审核检查项的统一状态词与颜色：结构项来自后端，渲染项由问题清单推导 */
const checkStatusText: Record<string, string> = {
  pass: '通过',
  warn: '提醒',
  block: '未通过',
  skip: '跳过',
  running: '检查中',
  error: '失败'
}

function checkTagColor(status: string): string {
  if (status === 'pass') return 'green'
  if (status === 'warn') return 'orange'
  if (status === 'block' || status === 'error') return 'red'
  if (status === 'running') return 'blue'
  return 'default'
}

/** PR-R01 不在结构项里：只有真浏览器能给出结论，状态从审核结果/issues 推 */
const renderCheck = computed(() => {
  const current = review.value
  if (!current) return null
  if (current.status === 'running') {
    return {
      code: 'PR-R01',
      label: '渲染对齐',
      status: 'running',
      detail: '真实浏览器正在检查联系区块与文字段落是否同列'
    }
  }
  if (current.status === 'error') {
    return {
      code: 'PR-R01',
      label: '渲染对齐',
      status: 'error',
      detail: current.failureReason || '渲染审核没有完成'
    }
  }
  const blocking = current.issues.some(issue => issue.ruleId === 'PR-R01')
  return {
    code: 'PR-R01',
    label: '渲染对齐',
    status: blocking ? 'block' : 'pass',
    detail: blocking
      ? '联系区块标题没有和正文列对齐，证据见下方'
      : '联系区块标题与正文列对齐（页面没有对应区块时按不适用）'
  }
})

const reviewShadowIssues = computed(() =>
  (review.value?.issues || []).filter(issue => issue.source === 'render' && issue.severity !== 'blocking')
)

/** P1 四条影子规则：只提醒不拦发布，状态从渲染审核结果/issues 推 */
const shadowRuleCheck = computed(() => {
  const current = review.value
  if (!current) return null
  if (current.status === 'running') {
    return {
      code: 'PR-R02~05',
      label: '影子规则',
      status: 'running',
      detail: '正在检查页脚分层、溢出/重叠、图片加载与文字对比度（只提醒，不拦发布）'
    }
  }
  if (current.status === 'error') {
    return {
      code: 'PR-R02~05',
      label: '影子规则',
      status: 'error',
      detail: '影子规则随渲染审核一起中断'
    }
  }
  const warnings = reviewShadowIssues.value
  return {
    code: 'PR-R02~05',
    label: '影子规则',
    status: warnings.length ? 'warn' : 'pass',
    detail: warnings.length
      ? `${warnings.length} 条影子提醒，不拦发布；证据见下方`
      : '页脚分层、溢出/重叠、图片加载、文字对比度未发现提醒项'
  }
})

const reviewChecks = computed(() => {
  const rows = (review.value?.checks || []).map(check => ({
    code: check.code,
    label: check.label,
    status: check.status as string,
    detail: check.detail
  }))
  if (renderCheck.value) rows.push(renderCheck.value)
  if (shadowRuleCheck.value) rows.push(shadowRuleCheck.value)
  return rows
})

const reviewServiceState = computed<ReviewServiceState | null>(
  () => reviewServiceStatus.value?.status ?? null
)
const reviewServiceBlocks = computed(() => reviewServiceBlocksAudit(reviewServiceState.value))
const reviewServiceBannerInfo = computed(() => reviewServiceBanner(reviewServiceState.value))

/** 超管例外发布（PUB-01）：原因必填，后端还会实时探活确认「服务真不可用」才放行并写留痕 */
const overrideReason = ref('')
const canOverrideReview = computed(() =>
  auth.isSuperAdmin && (reviewServiceBlocks.value || review.value?.status === 'error')
)
const reviewServiceMeta = computed(() => {
  const status = reviewServiceStatus.value
  if (!status) return '正在检测审核服务状态…'
  return [status.baseUrlHost, status.detail].filter(Boolean).join(' · ')
})

const canPublish = computed(() =>
  !!review.value
  && review.value.status === 'completed'
  && review.value.decision === 'pass'
  && reviewMatchesCurrent.value
)

const versionColumns = [
  { title: '版本', dataIndex: 'versionNo', key: 'versionNo', width: 64 },
  { title: '来源', dataIndex: 'changeSource', key: 'changeSource', width: 110 },
  { title: '说明', dataIndex: 'note', key: 'note' },
  { title: '时间', dataIndex: 'createdAt', key: 'createdAt', width: 170 },
  { title: '操作', key: 'op', width: 190 }
]

function metaOf(blockKey: string) {
  return blocks.value.find(block => block.blockKey === blockKey) || null
}

function nameOf(blockKey: string) {
  return metaOf(blockKey)?.name || blockKey
}

function schemaOf(blockKey: string) {
  return metaOf(blockKey)?.dataSchema ?? null
}

function allowedSourcesOf(blockKey: string): string[] {
  return metaOf(blockKey)?.bindingSchema?.allowedSources || []
}

function canAdd(block: PortalBlockMeta) {
  if (maxInstancesReached.value) return false
  const used = layoutBlocks.value.filter(item => item.blockKey === block.blockKey).length
  return used < block.maxInstances
}

async function loadPages() {
  loadingPages.value = true
  emptyLine.value = ''
  emptyReason.value = null
  readFailed.value = ''
  try {
    const result = await portalPagesApi.list({
      siteId: siteId.value,
      status: statusFilter.value,
      // 栏目页入口只要 column 页：请求侧先收一道，回来后再兜一道前端过滤
      pageKind: isColumnsView.value ? 'column' : undefined
    })
    const records = result.records || []
    pages.value = isColumnsView.value ? records.filter(page => page.pageKind === 'column') : records
    emptyLine.value = result.emptyLine || ''
    emptyReason.value = asEmptyReason(result.emptyReason)
    // 从 SEO 诊断台 / 页面巡检带 pageId 进来时先落那一页（页面可能不在第一页，先按清单收口）
    const queryPageId = Number(route.query.pageId)
    const preferred = Number.isFinite(queryPageId) && queryPageId > 0
      ? pages.value.find(page => page.id === queryPageId)
      : undefined
    if (preferred) {
      selectPage(preferred.id)
    } else if (!pageId.value && pages.value.length) {
      selectPage(pages.value[0].id)
    }
  } catch (error) {
    readFailed.value = describeHttpError(error)
  } finally {
    loadingPages.value = false
  }
}

async function selectPage(id: number) {
  pageId.value = id
  activeIndex.value = -1
  validateErrors.value = []
  freshness.value = null
  try {
    const page = await portalPagesApi.get(id)
    baseVersion.value = page.version
    layoutBlocks.value = parseLayout(page.layoutJson)
    themeJson.value = page.themeJson ? JSON.parse(page.themeJson) : {}
    dirty.value = false
    // 租户档的页面信息是常驻表单（没有抽屉）：选中哪一页就把服务端那一份灌进去，别让表单停在上一个页的值
    if (!canBuild.value) syncMetaForm(page)
    loadPreview()
  } catch (error) {
    message.error((error as Error).message || '页面加载失败')
  }
  loadFreshness(id)
}

/**
 * 读页面译文新鲜度（与后端发布拦截同一判据）。
 *
 * <p>读失败是错误不是告警：这一格读不到时界面不能假装「没有过期」，
 * 发布动作仍会由 confirmStalePageBeforePublish 暂停并说清原因。</p>
 */
async function loadFreshness(id: number) {
  try {
    freshness.value = await portalPagesApi.translationFreshness(id)
  } catch (error) {
    // 切页后返回的旧结果不能盖在新页面上
    if (pageId.value === id) {
      freshness.value = null
      message.warning(`页面译文过期状态读取失败：${describeHttpError(error)}`)
    }
  }
}

function parseLayout(layoutJson: string | null): LayoutBlock[] {
  if (!layoutJson) return []
  try {
    const parsed = JSON.parse(layoutJson) as { blocks?: LayoutBlock[] }
    return Array.isArray(parsed.blocks) ? parsed.blocks : []
  } catch (error) {
    // 结构坏掉时不静默清空：清空后一保存就是把整页区块抹掉，那样丢的是客户的内容
    message.error('页面结构不是合法 JSON，已停止编辑；请直接联系管理员或回滚到历史版本')
    return []
  }
}

async function loadPreview() {
  if (!pageId.value) return
  try {
    preview.value = await portalPagesApi.preview(pageId.value)
  } catch (error) {
    preview.value = null
    message.error((error as Error).message || '预览数据加载失败')
  }
}

function addBlock({ key }: { key: string }) {
  const blockKey = String(key)
  const meta = metaOf(blockKey)
  if (!meta || !canAdd(meta)) {
    message.warning('这个区块已到数量上限')
    return
  }
  layoutBlocks.value.push({ instanceId: newInstanceId(blockKey), blockKey, props: {} })
  activeIndex.value = layoutBlocks.value.length - 1
  dirty.value = true
}

function addBlockFromPanel(block: PortalBlockMeta) {
  addBlock({ key: block.blockKey })
  blockPanelOpen.value = false
}

/** 后端 instanceId 限长 40 且只允许字母数字与 _.- ：随机后缀防同页同键撞 id */
function newInstanceId(blockKey: string) {
  const safe = blockKey.replace(/[^A-Za-z0-9_.-]/g, '-').slice(0, 20)
  return `${safe}-${Math.random().toString(36).slice(2, 8)}`
}

function move(index: number, delta: number) {
  const target = index + delta
  if (target < 0 || target >= layoutBlocks.value.length) return
  const list = [...layoutBlocks.value]
  const [item] = list.splice(index, 1)
  list.splice(target, 0, item)
  layoutBlocks.value = list
  activeIndex.value = target
  dirty.value = true
}

function removeBlock(index: number) {
  layoutBlocks.value.splice(index, 1)
  activeIndex.value = Math.min(activeIndex.value, layoutBlocks.value.length - 1)
  dirty.value = true
}

function writeProps(index: number, props: Record<string, unknown>) {
  const block = layoutBlocks.value[index]
  if (!block) return
  block.props = props
  dirty.value = true
}

function writeTheme(key: string, value: string | number | null | undefined) {
  // a-select 的 allow-clear 回的是 undefined，a-input-number 清空回 null：两种都得当成「清掉这一键」
  if (value === '' || value === null || value === undefined) {
    clearTheme(key)
    return
  }
  themeJson.value = { ...themeJson.value, [key]: value as string | number }
  dirty.value = true
}

function clearTheme(key: string) {
  const next = { ...themeJson.value }
  delete next[key]
  themeJson.value = next
  dirty.value = true
}

function layoutPayload() {
  return {
    layoutJson: JSON.stringify({ blocks: layoutBlocks.value }),
    // 空对象必须发「显式清空」（空串），不能发 null：null 在这道口是「这一列不动」，
    // 点了清却发 null，界面上看着清了、库里的旧覆盖还在（updateById 又把 NULL 剔出 SET）
    themeJson: Object.keys(themeJson.value).length ? JSON.stringify(themeJson.value) : ''
  }
}

async function check() {
  validateErrors.value = []
  validateSheetOpen.value = false
  try {
    const result = await portalPagesApi.validate(layoutPayload())
    validateErrors.value = result.errors || []
    if (!validateErrors.value.length) {
      message.success('结构检查通过')
    } else {
      validateSheetOpen.value = true
    }
  } catch (error) {
    message.error((error as Error).message || '结构检查失败')
  }
}

async function save() {
  if (!pageId.value) return
  saving.value = true
  try {
    const saved = await portalPagesApi.updateLayout(pageId.value, {
      ...layoutPayload(),
      baseVersion: baseVersion.value,
      changeSource: 'manual',
      note: '搭建器保存'
    })
    baseVersion.value = saved.version
    dirty.value = false
    message.success(`已保存为版本 v${saved.version}`)
    loadPages()
    loadPreview()
  } catch (error) {
    // 409 时 http.ts 给的是「数据已被他人修改，请刷新后重试」，这里不替它编一个「保存失败」
    message.error((error as Error).message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function translateCurrentPage() {
  if (!pageId.value || translating.value) {
    return
  }
  translating.value = true
  try {
    const result = await portalPageTranslationApi.translate(pageId.value)
    const locales = (result.translations || []).map(item => item.locale).filter(Boolean)
    message.success(`已生成译文：${locales.join(' / ') || '无目标语言'}`)
    // 重译完成后刷新过期标记：不刷新的话界面会一直挂着「已过期」
    loadFreshness(pageId.value)
  } catch (error) {
    message.error(`翻译失败：${describeHttpError(error)}`)
  } finally {
    translating.value = false
  }
}

function stopReviewPoll() {
  if (reviewPollTimer) {
    clearTimeout(reviewPollTimer)
    reviewPollTimer = null
  }
}

function scheduleReviewPoll() {
  stopReviewPoll()
  reviewPollTimer = setTimeout(() => {
    reviewPollTimer = null
    void refreshReviewStatus()
  }, 2000)
}

/** 读最近一轮审核 + 它是否还对得上当前草稿；running 时继续轮询 */
async function refreshReviewStatus() {
  if (!pageId.value) return
  try {
    const display = await portalPageReviewApi.latest(pageId.value)
    review.value = display.review
    reviewMatchesCurrent.value = display.matchesCurrentRevision
    if (display.review?.status === 'running') scheduleReviewPoll()
  } catch (error) {
    message.error(`审核状态读取失败：${describeHttpError(error)}`)
  }
}

/** 状态接口本身失败时按 unknown 处理：不拦审核，真实结果仍以 /audit 为准 */
async function loadReviewServiceStatus(refresh: boolean): Promise<ReviewServiceStatus> {
  reviewServiceStatusLoading.value = true
  try {
    const status = await portalPageReviewApi.serviceStatus(refresh)
    reviewServiceStatus.value = status
    return status
  } catch (error) {
    const fallback: ReviewServiceStatus = {
      enabled: true,
      status: 'unknown',
      baseUrlHost: '',
      httpStatus: null,
      latencyMs: 0,
      tokenConfigured: false,
      tokenRequired: false,
      ruleCount: 0,
      checkedAt: '',
      detail: `状态检测失败：${describeHttpError(error)}`
    }
    reviewServiceStatus.value = fallback
    return fallback
  } finally {
    reviewServiceStatusLoading.value = false
  }
}

async function recheckReviewService() {
  await loadReviewServiceStatus(true)
}

async function openPublishReview() {
  if (!pageId.value) return
  // 审核看的是后端落库的草稿：前端还有未保存的修改时先保存，否则审的是一份旧内容
  if (dirty.value) {
    message.warning('页面有未保存的修改，请先保存再发布')
    return
  }
  // 页面改过、另一语言还没重译时不静默发布旧译文：先问，确认后才继续
  if (!(await confirmStalePageBeforePublish(pageId.value))) return
  reviewOpen.value = true
  publishOk.value = false
  reviewLoading.value = true
  reviewBusy.value = false
  review.value = null
  overrideReason.value = ''
  reviewMatchesCurrent.value = false
  // 先看服务状态：非 ok 就不发起这次必然失败的审核，只留「重新检测」
  const serviceStatus = await loadReviewServiceStatus(true)
  if (reviewServiceBlocksAudit(serviceStatus.status)) {
    reviewLoading.value = false
    return
  }
  try {
    await portalPageReviewApi.start(pageId.value, false)
    await refreshReviewStatus()
  } catch (error) {
    message.error(`审核发起失败：${describeHttpError(error)}`)
  } finally {
    reviewLoading.value = false
  }
}

/** 重新审核：同一份修订也要新开一轮（用于服务故障恢复后、或修复后复核） */
async function rerunReview() {
  if (!pageId.value || reviewBusy.value) return
  if (reviewServiceBlocks.value) {
    message.warning('审核服务状态不正常，请先点「重新检测」')
    return
  }
  reviewBusy.value = true
  stopReviewPoll()
  try {
    await portalPageReviewApi.start(pageId.value, true)
    await refreshReviewStatus()
  } catch (error) {
    message.error(`审核发起失败：${describeHttpError(error)}`)
  } finally {
    reviewBusy.value = false
    reviewLoading.value = false
  }
}

async function openReviewPreview() {
  if (!pageId.value) return
  try {
    const link = await portalPageReviewApi.previewLink(pageId.value)
    window.open(link.url, '_blank', 'noopener')
  } catch (error) {
    message.error(`草稿预览打开失败：${describeHttpError(error)}`)
  }
}

/** 真正调发布接口的那一发：确认发布与「审核通过后自动续发」共用 */
async function publishNow() {
  if (!pageId.value) return
  const result = await portalPagesApi.publish(pageId.value, { confirmStaleTranslations: true })
  // PUB-03：页面已经发出去了，快照失败不影响发布结果；但必须当场说明「线上首包还是旧的」
  const snapshotNotice = snapshotFailureNotice(result)
  if (snapshotNotice) {
    message.warning({ content: snapshotNotice, duration: 8 })
  } else {
    message.success('已发布')
  }
  publishOk.value = true
  reviewOpen.value = false
  closeReview()
  loadPages()
}

/**
 * PUB-02：第一次点发布时审核刚开始，发布闸回 PAGE_REVIEW_RUNNING。
 * 不把它当失败弹窗——在抽屉里显示等待进度，审核通过且仍对得上当前草稿时自动再发一次。
 * 只有 blocked / 审核出错 / 超过 60 秒没结论才把原因摆到界面上。
 */
async function waitReviewThenPublish() {
  const page = pageId.value
  if (!page) return
  stopReviewPoll()
  waitingReview.value = true
  publishWaitSeconds.value = 0
  message.info('发布前审核还在进行，正在等结果；审核通过后会自动继续发布，无需再点一次')
  try {
    const result = await waitForPublishReview({
      read: async () => {
        const display = await portalPageReviewApi.latest(page)
        review.value = display.review
        reviewMatchesCurrent.value = display.matchesCurrentRevision
        return {
          status: display.review?.status,
          decision: display.review?.decision,
          matchesCurrentRevision: display.matchesCurrentRevision,
          failureReason: display.review?.failureReason
        }
      },
      onProgress: (seconds) => {
        publishWaitSeconds.value = seconds
      }
    })
    if (result.outcome === 'pass') {
      try {
        await publishNow()
      } catch (error) {
        // 极少数情况：等的这一轮通过后，发布闸又对上新修订发起了一轮
        message.error(
          isReviewRunningError(error)
            ? '发布前审核又发起了新一轮，请等这轮完成后重试一次'
            : (error as Error).message || '发布失败'
        )
        await refreshReviewStatus()
      }
      return
    }
    if (result.outcome === 'block') {
      message.error('发布前审核未通过，请按审核详情逐项修复后重新审核')
    } else if (result.outcome === 'error') {
      message.error(`发布前审核没能完成：${result.reason}`)
    } else {
      message.warning('发布前审核超过 60 秒仍没有结论，请稍后在审核抽屉里查看结果再发布')
    }
    await refreshReviewStatus()
  } finally {
    waitingReview.value = false
    publishWaitSeconds.value = 0
  }
}

async function confirmPublish() {
  if (!pageId.value || !canPublish.value) return
  publishing.value = true
  try {
    await publishNow()
  } catch (error) {
    if (isReviewRunningError(error)) {
      await waitReviewThenPublish()
      return
    }
    message.error((error as Error).message || '发布失败')
    // 发布闸可能刚好又发起了一轮审核：把最新状态拉回来，别让抽屉停在旧结论上
    await refreshReviewStatus()
  } finally {
    publishing.value = false
  }
}

function closeReview() {
  stopReviewPoll()
  review.value = null
  reviewMatchesCurrent.value = false
  reviewServiceStatus.value = null
  overrideReason.value = ''
}

/**
 * 超管例外发布（PUB-01 / Q1）：只在审核服务本身不可用时可用，真实缺陷永远没有放行口。
 * 原因必填——后端会把它连同操作人写回审核行，事后在审核留痕里查得到。
 */
async function overridePublish() {
  if (!pageId.value || !overrideReason.value.trim()) return
  publishing.value = true
  try {
    await portalPagesApi.publish(pageId.value, {
      confirmStaleTranslations: true,
      overrideReviewServiceFailure: true,
      overrideReason: overrideReason.value.trim()
    })
    message.success('已例外发布，原因已写入审核留痕')
    reviewOpen.value = false
    closeReview()
    loadPages()
  } catch (error) {
    message.error(describeHttpError(error) || '例外发布失败')
    await refreshReviewStatus()
  } finally {
    publishing.value = false
  }
}

watch(pageId, () => {
  if (reviewOpen.value) {
    reviewOpen.value = false
  }
  closeReview()
})

onBeforeUnmount(stopReviewPoll)

async function offline() {
  if (!pageId.value) return
  try {
    await portalPagesApi.offline(pageId.value)
    message.success('已下线')
    loadPages()
  } catch (error) {
    message.error((error as Error).message || '下线失败')
  }
}

function openCreatePage() {
  createForm.title = ''
  createForm.slug = ''
  createForm.siteId = siteId.value
  // 「栏目页」入口里新建的默认为栏目页：默认 custom 会建出一页草稿，而这一屏只列 column 页，
  // 用户看到的是「提示创建成功、列表里却没有」——新入口第一下就踩空（2026-11-17 审计发现）
  createForm.pageKind = isColumnsView.value ? 'column' : 'custom'
  createOpen.value = true
}

function openBatchColumns() {
  batchColumnsText.value = ''
  batchColumnsOpen.value = true
}

/** 按行 `slug|标题|描述` 解析；标题缺省时退回 slug，空行与无 slug 的行不发出去 */
function parseColumnLines(): Array<{ slug: string; title: string; description?: string }> {
  return batchColumnsText.value
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const [slug = '', title = '', description = ''] = line.split('|').map(part => part.trim())
      return { slug, title: title || slug, description: description || undefined }
    })
    .filter(column => !!column.slug)
}

async function createColumns() {
  const columns = parseColumnLines()
  if (!columns.length) {
    message.warning('请按行输入 slug|标题|描述（描述可空）')
    return
  }
  batchColumnsLoading.value = true
  try {
    const result = await portalPagesApi.createColumns(siteId.value, columns)
    const list = Array.isArray(result) ? result : []
    list.forEach(item => {
      if (item.created) {
        message.success(`新建：${item.slug}${item.reason ? `（${item.reason}）` : ''}`)
      } else {
        message.warning(`跳过：${item.slug}——${item.reason || '原因未返回'}`)
      }
    })
    batchColumnsOpen.value = false
    await loadPages()
  } catch (error) {
    message.error((error as Error).message || '批量新建失败')
  } finally {
    batchColumnsLoading.value = false
  }
}

async function createPage() {
  try {
    const created = await portalPagesApi.create(
      { title: createForm.title, slug: createForm.slug || null, pageKind: createForm.pageKind || 'custom' },
      createForm.siteId
    )
    createOpen.value = false
    message.success('页面已创建（草稿）')
    await loadPages()
    selectPage(created.id)
  } catch (error) {
    message.error((error as Error).message || '创建失败')
  }
}

/** 页面信息就这八格：抽屉与租户档的常驻表单共用这一份取值，字段增删只改这里 */
function metaFieldsOf(page: PortalPage) {
  return {
    title: page.title,
    slug: page.slug,
    pageKind: page.pageKind,
    navVisible: page.navVisible,
    navSort: page.navSort,
    seoTitle: page.seoTitle,
    seoDescription: page.seoDescription,
    seoKeywords: page.seoKeywords
  }
}

function syncMetaForm(page: PortalPage) {
  Object.assign(metaForm, metaFieldsOf(page))
}

function openMeta() {
  const current = pages.value.find(item => item.id === pageId.value)
  if (!current) return
  syncMetaForm(current)
  metaOpen.value = true
}

async function saveMeta() {
  if (!pageId.value) return
  savingMeta.value = true
  try {
    await portalPagesApi.updateMeta(pageId.value, metaForm as Partial<PortalPage>)
    metaOpen.value = false
    message.success('页面信息已保存')
    loadPages()
  } catch (error) {
    message.error((error as Error).message || '保存失败')
  } finally {
    savingMeta.value = false
  }
}

function openLivePage() {
  if (previewPath.value) {
    window.open(previewPath.value, '_blank', 'noopener')
  }
}

async function openVersions() {
  if (!pageId.value) return
  try {
    versions.value = await portalPagesApi.versions(pageId.value)
    diffFrom.value = versions.value.length > 1 ? versions.value[0].versionNo : null
    diffText.value = ''
    versionsOpen.value = true
  } catch (error) {
    message.error((error as Error).message || '版本历史加载失败')
  }
}

async function showDiff(toVersion: number) {
  if (!pageId.value || !diffFrom.value) return
  try {
    const diff = await portalPagesApi.versionsDiff(pageId.value, diffFrom.value, toVersion)
    diffText.value = JSON.stringify(diff, null, 2)
  } catch (error) {
    diffText.value = ''
    message.error((error as Error).message || '对比失败')
  }
}

async function rollback(versionNo: number) {
  if (!pageId.value) return
  try {
    const saved = await portalPagesApi.rollback(pageId.value, versionNo)
    baseVersion.value = saved.version
    message.success(`已回滚到 v${versionNo}，当前版本 v${saved.version}`)
    versionsOpen.value = false
    selectPage(pageId.value)
    loadPages()
  } catch (error) {
    message.error((error as Error).message || '回滚失败')
  }
}

onMounted(async () => {
  // 预览与页头页脚的口径不随数据变：挂载就说一句，同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.page-builder.intro']
  robot.announce(
    { key: 'page.page-builder.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  // 三档读口分开发：整页不该因为「建站那半读不到」而一片空白（Q-P7-3 之后租户也进得来这一页）。
  try {
    const [siteList, labels, sourceLabels] = await Promise.all([
      // 站点下拉走租户侧那个口（portal:siteinfo:manage）。以前用 /api/admin/sites，整棵挂
      // portal:build:manage（V93），在租户这一路它必然 403；后端按登录态过滤，超管照样看到全部。
      portalSitesApi.listMine(),
      portalPagesApi.statusLabels(),
      portalPagesApi.changeSourceLabels()
    ])
    // 这一页要能看「全部站点」的页面清单（两站同名首页各带自己的站名），所以不收敛到 primary
    sites.value = openSitesOf(siteList).map(site => ({ id: site.id, name: site.name }))
    statusLabels.value = labels || {}
    changeSourceLabels.value = sourceLabels || {}
    if (sites.value.length === 1) {
      siteId.value = sites.value[0].id
    }
  } catch (error) {
    message.error((error as Error).message || '筛选项与词表加载失败')
  }
  // 区块白名单（/api/portal/blocks）与样式变量（/portal/theme-presets/tokens）都是建设域的口：
  // 缺码就不发——发了只会得到一条租户看不懂的 403，而界面上那两处入口本来就已经按码藏好。
  if (!canBuild.value) {
    loadPages()
    return
  }
  try {
    const [blockMeta, tokenList] = await Promise.all([
      portalPagesApi.blocks(),
      // 样式变量的白名单也来自服务端：留一份前端常量的话，服务端加旋钮时这里会安静地少一个输入框
      themePresetsApi.tokens()
    ])
    blocks.value = (blockMeta || []).filter(block => !block.shellBlock)
    tokenFields.value = tokenList || []
  } catch (error) {
    message.error((error as Error).message || '区块元数据加载失败')
  }
  loadPages()
})
</script>

<style scoped lang="less">
.page-builder {
  /* 区块行正文相对卡片外沿的左内缩：卡片边框 1 + 卡体 padding 8 + 行自己的边框 1 + 行左 padding 8 */
  --pb-row-left: 18px;

  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 0;
  color: var(--ui-label);
  font-family: var(--ui-font-family);

  &__anchors {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 8px;
    margin-bottom: var(--ui-gap);
  }

  &__anchor {
    display: inline-flex;
    align-items: center;
    height: 26px;
    padding: 0 10px;
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
    text-decoration: none;
    background: var(--ui-control-bg);
    border: 1px solid var(--ui-control-border);
    border-radius: var(--ui-radius-pill);
    box-shadow: var(--ui-shadow-control);
    transition: color var(--ui-dur-fast) ease, background var(--ui-dur-fast) ease;

    &:hover {
      color: var(--ui-accent-text);
      background: var(--ui-accent-soft);
      border-color: transparent;
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: 2px;
    }
  }

  &__notice {
    margin-bottom: var(--ui-gap);
  }

  &__muted {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
  }

  &__shell-hint {
    margin: 0 0 8px;
  }

  &__active {
    background: var(--ui-accent-soft);
  }

  &__page-title {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 500;
  }

  &__toolbar {
    position: sticky;
    top: 0;
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-gap);
    flex-wrap: wrap;
    margin-bottom: var(--ui-gap);
    padding: 10px 14px;
    background: var(--ui-glass-nav-bg);
    border: 1px solid var(--ui-glass-border);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-control);
    -webkit-backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
    backdrop-filter: blur(var(--ui-glass-nav-blur)) saturate(var(--ui-glass-nav-saturate));
  }

  &__toolbar-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  &__toolbar-title {
    color: var(--ui-label);
    font-size: var(--ui-font-section-title);
    font-weight: var(--ui-font-section-title-weight);
    line-height: 1.3;
    letter-spacing: -0.015em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__toolbar-actions {
    flex: none;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__more-panel {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 140px;
    padding: 5px;
    background: var(--ui-glass-popover-bg);
    border: 1px solid var(--ui-glass-border);
    border-radius: var(--ui-radius-popper);
    box-shadow: var(--ui-shadow-popover);
    -webkit-backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));
    backdrop-filter: blur(var(--ui-glass-popover-blur)) saturate(var(--ui-glass-popover-saturate));

    :deep(.ant-btn) {
      justify-content: flex-start;
      color: var(--ui-label);
      font-size: var(--ui-font-caption);
      border-radius: var(--ui-radius-btn);
    }
  }

  &__stale {
    margin-bottom: var(--ui-gap);
  }

  &__block {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 8px;
    padding: 7px 8px 7px 10px;
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-field);
    background: var(--ui-surface);
    margin-bottom: 6px;
    cursor: pointer;
    transition:
      border-color var(--ui-dur-fast) ease,
      background var(--ui-dur-fast) ease,
      transform var(--ui-dur-press) var(--ui-ease-press);

    &:hover {
      background: var(--ui-fill-hover);
    }

    &:active {
      transform: scale(0.995);
    }

    &--active {
      border-color: var(--ui-accent);
      background: var(--ui-accent-soft);
    }
  }

  &__block-name {
    font-size: var(--ui-font-body);
    color: var(--ui-label);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__block-id {
    font-size: var(--ui-font-micro);
    color: var(--ui-label-3);
    font-variant-numeric: tabular-nums;
  }

  &__block-ops {
    justify-self: end;
  }

  &__site-theme {
    margin-top: 0;

    :deep(.ant-card) {
      background: var(--ui-surface);
      border-color: var(--ui-hairline);
      border-radius: var(--ui-radius-tile);
      box-shadow: none;
    }

    :deep(.ant-card-head) {
      border-bottom-color: var(--ui-hairline);
    }

    /* 每屏只留「发布」一颗蓝色实心主按钮：站级主题面板里的保存降为默认按钮 */
    :deep(.ant-btn-primary:not(.ant-btn-dangerous)) {
      color: var(--ui-label);
      background: var(--ui-control-bg);
      border: 1px solid var(--ui-control-border);
      box-shadow: var(--ui-shadow-control);

      &:hover:not(:disabled) {
        color: var(--ui-label);
        background: var(--ui-control-bg-hover);
      }
    }
  }

  &__preview {
    margin-top: 0;

    :deep(.pbv__toolbar) {
      display: none;
    }

    :deep(.pbv__frame) {
      border-radius: var(--ui-radius-tile);
    }
  }

  &__check-list {
    margin: 0;
    padding-left: 18px;
    color: var(--ui-danger-text);
    font-size: var(--ui-font-caption);
    line-height: 1.7;
  }

  &__diff {
    max-height: 360px;
    overflow: auto;
    padding: 12px;
    color: var(--ui-label);
    background: var(--ui-surface-subtle);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-tile);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: var(--ui-font-caption);
    white-space: pre-wrap;
    word-break: break-all;
  }

  :deep(.ant-card) {
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }

  :deep(.ant-card-head) {
    min-height: 44px;
    padding: 0 12px;
    border-bottom: 1px solid var(--ui-hairline);
    color: var(--ui-label);
  }

  :deep(.ant-card-head-title) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  :deep(.ant-card-body) {
    color: var(--ui-label);
  }

  :deep(.ant-list-item) {
    cursor: pointer;
    padding: 8px;
    margin-bottom: 4px;
    border-block-end: 0;
    border-radius: var(--ui-radius-field);
    transition: background var(--ui-dur-fast) ease;

    &:hover {
      background: var(--ui-fill-hover);
    }
  }

  :deep(.page-builder__active) {
    background: var(--ui-accent-soft);
  }

  :deep(.ant-form-item) {
    margin-bottom: 12px;
  }

  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-input),
  :deep(.ant-input-affix-wrapper),
  :deep(.ant-select-selector),
  :deep(.ant-input-number) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    background: var(--ui-control-bg);
    border-color: var(--ui-control-border);
    border-radius: var(--ui-radius-field);
  }
}

.page-builder__grid {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: start;
  margin: 0 !important;

  > :deep(.ant-col) {
    flex: none !important;
    width: auto !important;
    max-width: none !important;
    padding: 0 !important;
  }

  &--workbench {
    grid-template-columns: 228px minmax(0, 1fr) 300px;
    grid-template-rows: auto 1fr;
    min-height: calc(100vh - 260px);
  }

  &.is-inspector-collapsed {
    grid-template-columns: 228px minmax(0, 1fr) 0;

    > .builder-col--content {
      opacity: 0;
      transform: translateX(12px);
      pointer-events: none;
      overflow: hidden;
    }
  }
}

.builder-col {
  min-width: 0;
  transition:
    opacity var(--ui-dur-fast) ease,
    transform var(--ui-dur-fast) var(--ui-ease-spring);

  &--pages {
    grid-column: 1;
    grid-row: 1;
  }

  &--tenant-meta {
    grid-column: 2;
    grid-row: 1;
  }

  &--blocks {
    grid-column: 1;
    grid-row: 2;
  }

  &--preview {
    grid-column: 2;
    grid-row: 1 / span 2;
  }

  &--content {
    grid-column: 3;
    grid-row: 1 / span 2;
  }
}

.builder-card {
  min-width: 0;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    min-width: 0;
  }

  &__title {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.35;
    letter-spacing: -0.01em;
  }

  &__meta {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
    font-variant-numeric: tabular-nums;
  }

  &__actions {
    display: flex;
    align-items: center;
    gap: 4px;
  }
}

.builder-blocks__body {
  min-width: 0;
}

.page-builder__grid--workbench > .builder-col--preview,
.page-builder__grid--workbench > .builder-col--content {
  align-self: stretch;
  height: 100%;
}

.builder-col--content {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
}

.builder-col--preview .builder-canvas {
  height: 100%;
}

.builder-canvas {
  :deep(.ant-card-body) {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: calc(100vh - 340px);
  }
}

.builder-canvas__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.builder-canvas__stage {
  flex: 1;
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface-subtle);
  animation: pb-canvas-in var(--ui-dur-popover) var(--ui-ease-spring);

  &[data-device='desktop'] {
    background: var(--ui-surface);
  }
}

.builder-inspector {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow: hidden;

  :deep(.ant-card-body) {
    display: flex;
    flex-direction: column;
    gap: 12px;
    flex: 1;
    min-height: 0;
    max-height: calc(100vh - 340px);
    padding: 12px 14px 16px;
    overflow-y: auto;
  }
}

.icon-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  color: var(--ui-label-2);
  font-size: 12px;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    color: var(--ui-label);
    background: var(--ui-control-bg-hover);
  }

  &:active {
    transform: scale(0.96);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &--sm {
    width: 24px;
    height: 24px;
  }
}

.tool-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: var(--ui-control-height-sm);
  padding: 0 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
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

  &:hover:not(:disabled) {
    background: var(--ui-control-bg-hover);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.block-library-panel {
  position: fixed;
  left: 18px;
  bottom: 18px;
  z-index: 1800;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(320px, calc(100vw - 24px));
  max-height: min(440px, 62vh);
  padding: 12px;
  overflow-y: auto;
  color: var(--ui-label);
  font-family: var(--ui-font-family);
  background: var(--ui-glass-sheet-bg);
  border: 1px solid var(--ui-glass-border);
  border-radius: var(--ui-radius-sheet);
  box-shadow: var(--ui-shadow-overlay);
  -webkit-backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
  backdrop-filter: blur(var(--ui-glass-sheet-blur)) saturate(var(--ui-glass-sheet-saturate));
  animation: pb-panel-in var(--ui-dur-sheet) var(--ui-ease-spring);

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  &__group {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  &__category {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
  }

  &__item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 10px;
    color: var(--ui-label);
    font-family: inherit;
    font-size: var(--ui-font-caption);
    text-align: left;
    background: var(--ui-control-bg);
    border: 1px solid var(--ui-control-border);
    border-radius: var(--ui-radius-btn);
    cursor: pointer;
    transition:
      background var(--ui-dur-fast) ease,
      transform var(--ui-dur-press) var(--ui-ease-press);

    &:hover:not(:disabled) {
      background: var(--ui-control-bg-hover);
    }

    &:active:not(:disabled) {
      transform: scale(0.985);
    }

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    &:focus-visible {
      outline: 3px solid var(--ui-accent);
      outline-offset: 2px;
    }
  }
}

@keyframes pb-canvas-in {
  from {
    opacity: 0;
    transform: scale(0.985);
  }

  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes pb-panel-in {
  from {
    opacity: 0;
    transform: translateX(-14px);
  }

  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@media (max-width: 1080px) {
  .page-builder__grid {
    grid-template-columns: 1fr !important;

    &--workbench {
      grid-template-columns: 1fr;
      grid-template-rows: auto;
    }

    > .builder-col {
      grid-column: 1 !important;
      grid-row: auto !important;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .builder-canvas__stage,
  .block-library-panel {
    animation: none;
  }

  .page-builder__grid,
  .builder-col {
    transition: none;
  }
}

/* 发布前审核抽屉：所有行左对齐、状态靠右，和页面其它列表的排法一致 */
.review-panel {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  color: var(--ui-label);
  font-family: var(--ui-font-family);
}

.review-service {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--ui-hairline);
}

.review-service-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.review-service-meta {
  flex: 1;
  min-width: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
  word-break: break-all;
}

.review-service-time {
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}

.review-section-title {
  margin-top: 4px;
  font-weight: 600;
  color: var(--ui-label);
}

.review-checks {
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  overflow: hidden;
}

.review-check {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--ui-hairline);

  &:last-child {
    border-bottom: 0;
  }
}

.review-check-main {
  min-width: 0;
}

.review-check-label {
  font-weight: 500;
  color: var(--ui-label);
}

.review-check-code {
  margin-right: 6px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}

.review-check-detail {
  margin-top: 2px;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: 1.5;
}

.review-issue-title {
  font-weight: 500;
}

.review-issue-detail {
  margin: 0 0 8px;
  color: var(--ui-label-3);
  line-height: 1.6;
}

.review-metrics {
  margin-bottom: 8px;
  padding: 8px 10px;
  border-radius: var(--ui-radius-sm);
  background: var(--ui-surface-subtle);
  color: var(--ui-label);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
}

.review-shot {
  display: block;
  width: 100%;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);
}

.review-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline);
}

.review-override {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 12px;
  padding: 12px;
  border: 1px dashed var(--ui-orange-text);
  border-radius: var(--ui-radius-tile);
  background: color-mix(in srgb, var(--ui-orange-text) 10%, transparent);
}

.review-override > .ant-btn {
  align-self: flex-end;
}
</style>