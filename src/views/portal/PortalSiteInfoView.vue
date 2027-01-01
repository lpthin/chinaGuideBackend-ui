<template>
  <div class="ss-page">
    <PageTitle description="AI 已先填好，你只在不同意时改。">
      <template #extra>
        <div class="ss-head-actions">
          <a-tooltip :title="SITE_INFO_AI_FIRST_TEXT">
            <span class="ss-readout">
              <i class="ss-readout__dot" />
              AI 已填好 <b>{{ filledCount }} / {{ AI_FILLED_TOTAL }}</b> 项，可审可改
            </span>
          </a-tooltip>
          <a-button :loading="loading" :disabled="loading" @click="load">
            <template #icon><ReloadOutlined /></template>
            重新读取
          </a-button>
        </div>
      </template>
    </PageTitle>

    <div v-if="loading && !view" class="ss-initial">
      <a-spin />
    </div>

    <StateBlock v-else-if="readFailed || notReadNotice" state="error" :detail="readFailed || notReadNotice">
      <a-button type="primary" @click="load">重新读取</a-button>
    </StateBlock>

    <div v-else-if="view" class="ss-work">
      <!-- 左栏：六项资料各一行，只报这一项的状态；点哪一项，右边就是哪一项 -->
      <nav class="ss-rail" aria-label="站点资料项">
        <div class="ss-rail__head">
          <div class="ss-rail__site">{{ view.siteName || '站点信息' }}</div>
          <div class="ss-rail__sub">
            <span v-if="view.siteStatus">{{ siteStatusText(view.siteStatus) }}</span>
            <span class="ss-rail__count">{{ filledCount }} 已填</span>
          </div>
        </div>
        <div class="ss-rail__list">
          <template v-for="step in steps" :key="step.key">
            <div v-if="isGroupStart(step)" class="ss-rail__group">{{ SITE_GROUP_LABELS[step.group] }}</div>
            <button
              type="button"
              class="ss-rail__item"
              :class="{ 'is-active': step.key === activeKey }"
              :aria-current="step.key === activeKey ? 'step' : undefined"
              @click="selectStep(step.key)"
            >
              <span class="ss-rail__no">{{ step.no }}</span>
              <span class="ss-rail__name">{{ step.title }}</span>
              <span v-if="step.stateText" class="ss-rail__state" :class="`is-${step.stateTone}`">{{ step.stateText }}</span>
              <i v-else class="ss-dot" :class="`is-${step.stateTone}`" />
            </button>
          </template>
        </div>
        <div class="ss-rail__foot">
          <div class="ss-rail__row">
            <span>抓取授权</span>
            <b>{{ allowedCount }} / {{ robotsCrawlers.length }} 家</b>
          </div>
          <div class="ss-rail__row">
            <span>逐页 SEO</span>
            <b>{{ pageSeoRows.length }} 页 · 缺 {{ missingSeoCount }}</b>
          </div>
        </div>
      </nav>

      <section v-if="activeStep" class="ss-stage">
        <header class="ss-stage__head">
          <div class="ss-stage__kicker">
            <span class="ss-stage__no">{{ activeStep.no }}</span>
            <span>第 {{ activeIndex + 1 }} 项 / 共 {{ steps.length }} 项</span>
            <a-tag v-if="activeStep.field" :color="changeSourceColor(activeStep.field.changeSource)" class="ss-source-tag">
              {{ activeStep.field.changeSourceLabel }}
            </a-tag>
          </div>
          <div class="ss-stage__row">
            <div class="ss-stage__names">
              <h2>{{ activeStep.title }}</h2>
              <p class="ss-stage__desc">{{ activeStep.desc }}</p>
            </div>
            <a-button
              v-if="
                (activeStep.render === 'text' || activeStep.render === 'privacy') &&
                activeStep.field?.editable &&
                editingKey !== activeStep.field?.key
              "
              size="small"
              @click="startEdit(activeStep.field)"
            >
              修改
            </a-button>
          </div>
        </header>

        <div class="ss-stage__body" :class="{ 'is-fixed': activeStep.render === 'appendix' }">
          <!-- 01 / 02：AI 已填的正文，默认只读，点「修改」才变输入框 -->
          <article v-if="activeStep.render === 'text'" class="ss-pane">
            <div v-if="editingKey !== activeStep.field?.key" class="ss-read">
              <pre class="ss-read__text">{{ activeStep.field?.text || '（AI 还没填过这一项）' }}</pre>
              <div class="ss-read__meta">
                <span>{{ charCount(activeStep.field?.text) }} 字</span>
                <span class="ss-read__sep">·</span>
                <span>{{ activeStep.field?.editable ? '改完保存，立刻对外生效' : '这一项只读' }}</span>
              </div>
            </div>
            <div v-else class="ss-compose">
              <a-textarea v-model:value="textDraft" :rows="9" :maxlength="2000" show-count />
              <div class="ss-actions">
                <a-button
                  type="primary"
                  :loading="savingKey === activeStep.field?.key"
                  :disabled="savingKey === activeStep.field?.key || !textDirty(activeStep.field)"
                  @click="saveTextField(activeStep.field)"
                >
                  保存
                </a-button>
                <a-button @click="editingKey = ''">取消</a-button>
              </div>
            </div>
            <div class="ss-preview">
              <div class="ss-preview__label">搜索摘要预览</div>
              <Transition name="ss-fade" mode="out-in">
                <p :key="previewText" class="ss-preview__text">{{ previewText || '（还没有可预览的摘要）' }}</p>
              </Transition>
            </div>
          </article>

          <!-- 03：robots 两档——按勾选生成（主形态）/ 手工覆写（高级档，完整编辑收进抽屉） -->
          <article v-else-if="activeStep.render === 'robots'" class="ss-pane">
            <p v-if="robotsMode === ROBOTS_MODE_RAW_OVERRIDE" class="ss-hint">
              当前对外的是手工覆写那一份；勾好爬虫再点「保存爬虫勾选」，会清掉覆写、切回按勾选生成。
            </p>

            <div class="ss-pane__head">
              <UiSegmented
                :model-value="robotsPane"
                :options="robotsPaneOptions"
                size="md"
                aria-label="robots 生成方式"
                @update:model-value="setRobotsPane"
              />
              <span class="ss-hint">勾选哪几家 AI 能抓取；需要逐字改原文时在右侧抽屉里完成。</span>
            </div>

            <div v-if="robotsPane === 'structured'" class="ss-robots">
              <div class="ss-card">
                <div class="ss-card__head">
                  <span class="ss-card__title">允许抓取的 AI 爬虫</span>
                  <span class="ss-card__meta">{{ allowedCount }} / {{ robotsCrawlers.length }} 家</span>
                </div>
                <div class="ss-card__body ss-crawlers">
                  <div v-for="c in robotsCrawlers" :key="c.id" class="ss-crawler">
                    <a-checkbox v-model:checked="crawlerChecked[c.id]">
                      <span class="ss-crawler__label">{{ c.label }}</span>
                      <code class="ss-crawler__ua" :title="c.userAgent">{{ c.userAgent }}</code>
                    </a-checkbox>
                  </div>
                </div>
              </div>

              <div class="ss-card">
                <div class="ss-card__head">
                  <span class="ss-card__title">按勾选会生成的原文</span>
                  <a-button type="text" size="small" @click="copyText(robotsExportedText, '预览')">复制</a-button>
                </div>
                <pre class="ss-code">{{ robotsExportedText }}</pre>
              </div>

              <div class="ss-actions ss-actions--end">
                <span class="ss-dirty-hint">{{ robotsChecksDirty ? '勾选有改动，还没保存' : '勾选与库里的配置一致' }}</span>
                <a-button
                  type="primary"
                  :loading="savingKey === ROBOTS_KEY"
                  :disabled="savingKey === ROBOTS_KEY || !robotsChecksDirty"
                  @click="saveRobotsChecks(activeStep.field)"
                >
                  保存爬虫勾选
                </a-button>
              </div>
            </div>

            <div v-if="robotsPane === 'override'" class="ss-override-closed">
              <p class="ss-hint">当前是手工覆写那一档：逐字对外的是抽屉里那一份原文。</p>
              <a-button @click="robotsDrawerOpen = true">打开完整编辑</a-button>
            </div>

            <!-- 完整编辑进 560px 玻璃抽屉：错误档与缺口提示都在抽屉顶部，保存也在抽屉里 -->
            <UiDrawer
              v-model:open="robotsDrawerOpen"
              title="robots.txt 完整编辑"
              subtitle="逐字对外生效；保存前会先过一遍闸。"
              :width="560"
            >
              <div v-if="robotsPane === 'override'" class="ss-robots ss-robots--single ss-drawer-body">
                <!-- 保存闸会拒的那一类：闸只拦新的贴入、不动历史行，所以库里可能躺着一份今天存不回去的原文 -->
                <!-- 说明句和点名的行必须一起走 #description 槽：a-alert 的 description **prop** 会把槽挤掉
                     （2026-10-04 现场：错误档只回了那句解释，「按下面点名的那一行」下面什么都没有）。 -->
                <a-alert
                  v-if="robotsBlocking.length"
                  type="error"
                  show-icon
                  :message="`这份覆写原文里有 ${robotsBlocking.length} 处是保存闸会当场拒的`"
                  style="margin-bottom: 12px"
                >
                  <template #description>
                    <p class="robots-block-note">这一份是在闸之前存进来的，闸只拦新的贴入、不改已经躺在库里的行 —— 所以你打开这一页看到的就是逐字对外的那一份，但在这一栏里点「保存覆写原文」会被拒。要么按下面点名的这一处改掉（或写 {sitemap} 让系统换成本站地址），要么勾爬虫改走「保存爬虫勾选」。</p>
                    <ul class="robots-warnings">
                      <li v-for="(issue, index) in robotsBlocking" :key="index">{{ issue }}</li>
                    </ul>
                  </template>
                </a-alert>

                <!-- 缺口提示：只点名不拦人（客户有权屏蔽某一家），但必须看得见，否则「贴了原文却没人告诉我省了哪段」 -->
                <a-alert
                  v-if="robotsWarnings.length"
                  type="info"
                  show-icon
                  :message="`这份覆写原文里有 ${robotsWarnings.length} 处要留意的地方（${robotsSaveBlocked ? '这一份现在点保存会先被上面那条拒掉' : '不影响保存'}）`"
                  style="margin-bottom: 12px"
                >
                  <template #description>
                    <ul class="robots-warnings">
                      <li v-for="(warning, index) in robotsWarnings" :key="index">{{ warning }}</li>
                    </ul>
                  </template>
                </a-alert>

                <a-textarea
                  v-model:value="overrideDraft"
                  :rows="14"
                  placeholder="逐字对外生效的 robots.txt 原文。Sitemap 那行请写 https:// 开头的完整地址，或写 {sitemap} 由系统换成本站的地址；相对地址（如 /sitemap.xml）搜索引擎收不到，保存会被拒。"
                  class="ss-override"
                />

                <div class="ss-actions ss-actions--end">
                  <span class="ss-dirty-hint">{{ robotsOverrideDirty ? '原文有改动，还没保存' : '原文与库里那份一致' }}</span>
                  <a-button
                    type="primary"
                    :loading="savingKey === ROBOTS_KEY"
                    :disabled="savingKey === ROBOTS_KEY || !robotsOverrideDirty"
                    @click="saveRobotsOverride(activeStep.field)"
                  >
                    保存覆写原文
                  </a-button>
                </div>
              </div>
            </UiDrawer>
          </article>

          <!-- 04：隐私告知正文 + 版本号（版本号是同一个字段表里的一格，单独改） -->
          <article v-else-if="activeStep.render === 'privacy'" class="ss-pane">
            <div v-if="editingKey !== activeStep.field?.key" class="ss-read">
              <pre class="ss-read__text">{{ activeStep.field?.text || '（AI 还没填过这一项）' }}</pre>
              <div class="ss-read__meta">
                <span>{{ charCount(activeStep.field?.text) }} 字</span>
                <span class="ss-read__sep">·</span>
                <span>{{ activeStep.field?.editable ? '改完保存，立刻对外生效' : '这一项只读' }}</span>
              </div>
            </div>
            <div v-else class="ss-compose">
              <a-textarea v-model:value="textDraft" :rows="9" :maxlength="2000" show-count />
              <div class="ss-actions">
                <a-button
                  type="primary"
                  :loading="savingKey === activeStep.field?.key"
                  :disabled="savingKey === activeStep.field?.key || !textDirty(activeStep.field)"
                  @click="saveTextField(activeStep.field)"
                >
                  保存
                </a-button>
                <a-button @click="editingKey = ''">取消</a-button>
              </div>
            </div>

            <div class="ss-version">
              <div class="ss-version__meta">
                <span class="ss-version__label">{{ versionField?.label || '版本' }}</span>
                <a-tag :color="changeSourceColor(versionField?.changeSource)">
                  {{ versionField?.changeSourceLabel || '—' }}
                </a-tag>
              </div>
              <template v-if="!versionEditing">
                <span class="ss-version__value">{{ versionField?.text || '—' }}</span>
                <!-- 按日期规则推进：vYYYY.MM.DD，同一天已有就加序号；只填进编辑态，仍要用户点保存 -->
                <a-button size="small" class="ss-btn-soft" @click="fillVersionByDate">
                  按日期补上
                </a-button>
                <a-button size="small" @click="startVersionEdit">改版本号</a-button>
              </template>
              <template v-else>
                <a-input v-model:value="versionDraft" class="ss-version__input" placeholder="例如 v2 / 2026-01-15" />
                <a-button
                  type="primary"
                  size="small"
                  :loading="savingKey === versionField?.key"
                  :disabled="savingKey === versionField?.key || !versionDirty"
                  @click="saveVersion"
                >
                  保存
                </a-button>
                <a-button size="small" @click="versionEditing = false">取消</a-button>
              </template>
            </div>
          </article>

          <!-- 05：默认语言 + 启用语言 chips + 路径预览 -->
          <article v-else-if="activeStep.render === 'locales'" class="ss-pane">
            <StateBlock
              v-if="!localeSettings"
              state="error"
              detail="语言设置这一发没读回来：不是「没有语言」，而是这一屏还没取到内容。请刷新重试。"
            >
              <a-button @click="loadLocales">重新读取这一发</a-button>
            </StateBlock>
            <template v-else>
              <div class="ss-field">
                <span class="ss-field__label">默认语言</span>
                <a-select v-model:value="localeDraftDefault" class="ss-field__select" @change="ensureDefaultEnabled">
                  <a-select-option v-for="loc in localeOptions" :key="loc.code" :value="loc.code">
                    {{ loc.label }}
                  </a-select-option>
                </a-select>
              </div>

              <div class="ss-field">
                <span class="ss-field__label">启用的语言</span>
                <div class="ss-chips">
                  <span
                    v-for="chip in localeChips"
                    :key="chip.code"
                    class="ss-chip"
                    :class="{ 'is-default': chip.isDefault }"
                  >
                    <span>{{ chip.label }}</span>
                    <code class="ss-chip__code">{{ chip.code }}</code>
                    <span v-if="chip.isDefault" class="ss-chip__flag">默认</span>
                    <button
                      v-else
                      type="button"
                      class="ss-chip__x"
                      :aria-label="`停用 ${chip.label}`"
                      @click="removeLocale(chip.code)"
                    >
                      ×
                    </button>
                  </span>
                  <button
                    v-for="loc in addableLocales"
                    :key="loc.code"
                    type="button"
                    class="ss-chip ss-chip--add"
                    @click="addLocale(loc.code)"
                  >
                    ＋ {{ loc.label }}
                  </button>
                </div>
              </div>
              <p class="ss-hint">默认语言走根路径，其余语言带前缀；保存后新内容按新语言生成。</p>

              <div class="ss-route">
                <div class="ss-card__head">
                  <span class="ss-card__title">路径预览</span>
                </div>
                <div v-for="row in localeRouteRows" :key="row.code" class="ss-route__row">
                  <code>{{ row.path }}</code>
                  <span class="ss-route__label">{{ row.label }}</span>
                  <span class="ss-tag" :class="row.isDefault ? 'ss-tag--ok' : 'ss-tag--muted'">
                    {{ row.isDefault ? '默认' : '前缀' }}
                  </span>
                </div>
                <div v-if="!localeRouteRows.length" class="ss-hint">还没启用任何语言，先在上面加一个。</div>
              </div>

              <div class="ss-actions ss-actions--end">
                <span class="ss-dirty-hint">{{ localeDirty ? '语言设置有改动，还没保存' : '与库里的语言设置一致' }}</span>
                <a-button
                  type="primary"
                  :loading="savingLocales"
                  :disabled="savingLocales || !localeDirty"
                  @click="saveLocales"
                >
                  保存语言设置
                </a-button>
              </div>
            </template>
          </article>

          <!-- 06：逐页 SEO 只读镜像 / 模板原文，两页签都只核对，不改写 -->
          <article v-else class="ss-pane ss-appendix">
            <UiSegmented v-model="appendixTab" :options="appendixTabOptions" size="md" aria-label="索引与模板" />

            <template v-if="appendixTab === 'seo'">
              <StateBlock v-if="pagesFailed" state="error" :detail="pagesFailed">
                <a-button @click="loadPages">重新读取这一发</a-button>
              </StateBlock>
              <template v-else>
                <div class="ss-toolbar">
                  <a-checkbox v-model:checked="onlyMissing" :disabled="!missingSeoCount">只看缺项</a-checkbox>
                  <span class="ss-toolbar__count">{{ pageSeoRows.length }} 页 · 缺 {{ missingSeoCount }}</span>
                  <a-button type="text" size="small" @click="loadPages">重新读取</a-button>
                </div>
                <div class="ss-table">
                  <DataTable
                    :data-source="visibleSeoRows"
                    :columns="seoColumns"
                    :pagination="false"
                    :error="pagesFailed"
                    :retry="loadPages"
                    row-key="pageId"
                    size="small"
                  >
                    <template #bodyCell="{ column, record }">
                      <template v-if="column.key === 'page'">
                        <div class="ss-page-cell">
                          <b>{{ record.title }}</b>
                          <code>{{ record.slug }}</code>
                        </div>
                      </template>
                      <template v-else-if="column.key === 'seoTitle'">
                        <span v-if="record.seoTitle" class="ss-cell">{{ record.seoTitle }}</span>
                        <span v-else class="ss-tag ss-tag--danger">缺</span>
                      </template>
                      <template v-else-if="column.key === 'seoDesc'">
                        <span v-if="record.seoDescription" class="ss-cell">{{ record.seoDescription }}</span>
                        <span v-else class="ss-tag ss-tag--danger">缺</span>
                      </template>
                      <template v-else>
                        <span class="ss-tag" :class="seoMissing(record).length ? 'ss-tag--danger' : 'ss-tag--ok'">
                          {{ seoStatus(record) }}
                        </span>
                      </template>
                    </template>
                    <template #emptyText>
                      <div class="ss-table__empty">{{ seoEmptyText }}</div>
                    </template>
                  </DataTable>
                </div>
              </template>
            </template>

            <div v-else class="ss-template">
              <div class="ss-toolbar">
                <span class="ss-toolbar__label">{{ templateField?.label || '模板' }}</span>
                <span class="ss-tag ss-tag--muted">只读 · 由页面搭建生成</span>
                <a-button type="text" size="small" @click="copyText(templateField?.text || '', '模板')">复制</a-button>
              </div>
              <pre class="ss-code ss-code--fill">{{ templateField?.text || '（AI 还没填过这一项）' }}</pre>
            </div>
          </article>

          <!-- 空项不用从零写：先核对会用到系统里的哪些资料，生成只出草稿，确认后才保存 -->
          <div v-if="aiFillField && editingKey !== aiFillField.key" class="ss-ai">
            <div class="ss-ai__head">
              <div class="ss-ai__intro">
                <span class="ss-ai__title">这一项还没有内容</span>
                <span class="ss-ai__note">AI 按下面列出的系统资料起稿；生成只出草稿，你确认后才写进站点信息。</span>
              </div>
              <a-button
                size="small"
                class="ss-btn-soft"
                :loading="basisLoadingKey === aiFillField.key"
                :disabled="!basisReady(aiFillField.key) || basisLoadingKey === aiFillField.key"
                @click="openBasis(aiFillField.key)"
              >
                AI 帮我写
              </a-button>
            </div>

            <!-- 不能补时把后端原话摆在按钮旁边：缺什么、去哪里补，不让人点一颗置灰的按钮猜 -->
            <p v-if="basisErrorByKey[aiFillField.key]" class="ss-ai__error">
              {{ basisErrorByKey[aiFillField.key] }}
              <a-button type="text" size="small" @click="ensureBasis(aiFillField.key, true)">重试</a-button>
            </p>
            <p v-else-if="basisOf(aiFillField.key) && !basisReady(aiFillField.key)" class="ss-ai__blocked">
              {{ basisOf(aiFillField.key)?.blockedReason || '这一项现在还缺资料，暂时不能生成。' }}
              <router-link
                v-if="aiFillField.key === 'geo_citation_summary'"
                to="/workspace/portal/analytics?tab=citations"
              >
                去「引用与来源」
              </router-link>
            </p>
            <p v-else-if="basisOf(aiFillField.key)" class="ss-ai__note">
              会用到系统里的 {{ basisOf(aiFillField.key)?.basis.length ?? 0 }} 条资料；勾掉不想用的再生成。
            </p>
            <p v-else class="ss-ai__note">
              {{ basisLoadingKey === aiFillField.key ? '正在核对这一项能用哪些系统资料…' : '先核对这一项能用哪些系统资料。' }}
            </p>

            <!-- 依据面板：勾掉的条目原样回传，后端不放进提示词 -->
            <div v-if="basisOpenKey === aiFillField.key" class="ss-ai__panel">
              <div class="ss-card__head">
                <span class="ss-card__title">起稿会用到的系统资料</span>
                <span class="ss-card__meta">
                  {{ includedBasisCount(aiFillField.key) }} / {{ basisOf(aiFillField.key)?.basis.length ?? 0 }} 条
                </span>
              </div>
              <ul class="ss-ai__basis">
                <li v-for="item in basisOf(aiFillField.key)?.basis ?? []" :key="item.id" class="ss-ai__basis-row">
                  <a-checkbox v-model:checked="basisChecked[item.id]">
                    <span class="ss-ai__basis-title">{{ item.title }}</span>
                  </a-checkbox>
                  <span class="ss-ai__basis-meta">
                    {{ item.sourceLabel }}<template v-if="item.updatedAt"> · {{ item.updatedAt }}</template>
                  </span>
                </li>
              </ul>
              <div class="ss-ai__panel-actions">
                <span class="ss-dirty-hint">草稿不会自动保存</span>
                <a-button
                  type="primary"
                  size="small"
                  :loading="generatingKey === aiFillField.key"
                  :disabled="generatingKey === aiFillField.key || !includedBasisCount(aiFillField.key)"
                  @click="generateDraft(aiFillField.key)"
                >
                  生成草稿
                </a-button>
                <a-button size="small" @click="basisOpenKey = ''">取消</a-button>
              </div>
            </div>

            <!-- 草稿预览：还没写进站点信息；「空 → N 字」把这次变化说清楚 -->
            <div v-if="draftByKey[aiFillField.key]" class="ss-ai__draft">
              <div class="ss-ai__draft-head">
                <span class="ss-ai__title">草稿预览 · 还没保存</span>
                <span class="ss-card__meta">空 → {{ charCount(draftByKey[aiFillField.key]?.text) }} 字</span>
              </div>
              <a-alert
                v-if="draftByKey[aiFillField.key]?.warning"
                type="warning"
                show-icon
                :message="draftByKey[aiFillField.key]?.warning"
                class="ss-ai__alert"
              />
              <pre class="ss-read__text ss-ai__draft-text">{{ draftByKey[aiFillField.key]?.text }}</pre>
              <div class="ss-ai__draft-meta">
                <span>依据 {{ draftByKey[aiFillField.key]?.basis.length ?? 0 }} 条</span>
                <span class="ss-read__sep">·</span>
                <span>{{ sourceNames(draftByKey[aiFillField.key]) }}</span>
                <span class="ss-read__sep">·</span>
                <span>只登记草稿，站点信息一行没动</span>
              </div>
              <div class="ss-ai__draft-actions">
                <a-button
                  type="primary"
                  :loading="adoptingKey === aiFillField.key"
                  :disabled="adoptingKey === aiFillField.key"
                  @click="adoptDraft(aiFillField.key)"
                >
                  采用并保存
                </a-button>
                <a-button :disabled="generatingKey === aiFillField.key" @click="generateDraft(aiFillField.key)">
                  重新生成
                </a-button>
                <a-button @click="discardDraft(aiFillField.key)">放弃</a-button>
              </div>
            </div>
          </div>
        </div>

        <footer class="ss-stage__foot">
          <div class="ss-stage__foot-left">
            <span class="scope-hint ss-stage__hint">一次只改一项；保存后立刻对外生效</span>
            <Transition name="ss-fade">
              <span v-if="savedPulse" class="ss-saved"><CheckOutlined /> 已保存</span>
            </Transition>
          </div>
          <div class="ss-pager">
            <a-button size="small" @click="savedSheetOpen = true">已保存版本</a-button>
            <a-button size="small" :disabled="activeIndex <= 0" @click="goStep(-1)">上一项</a-button>
            <span class="ss-pager__index">{{ activeIndex + 1 }} / {{ steps.length }}</span>
            <a-button size="small" :disabled="activeIndex >= steps.length - 1" @click="goStep(1)">下一项</a-button>
          </div>
        </footer>
      </section>
    </div>

    <UiSheet v-model:open="savedSheetOpen" title="已保存版本" :width="600" :show-footer="false">
      <div class="ss-sheet">
        <div class="ss-sheet__head">
          <span class="ss-sheet__title">{{ activeStep?.title }}</span>
          <a-tag v-if="activeStep?.field" :color="changeSourceColor(activeStep.field.changeSource)">
            {{ activeStep.field.changeSourceLabel }}
          </a-tag>
        </div>
        <pre class="ss-read__text ss-sheet__text">{{ savedPreviewText || '（库里这一项还没有内容）' }}</pre>
        <p class="ss-sheet__note">这里展示的是库里当前已保存的那一份，方便修改前对照；保存后会立刻对外生效。</p>
      </div>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
/**
 * 站点设置：六项资料一次一屏。
 *
 * <p>每屏只摆一项：左边是目录（六项的状态），右边是这一项的全部内容；
 * 底部固定「上一项 / 下一项」翻页。整页不滚动，内容高了就在内容区里滚。</p>
 *
 * <p>契约不变：字段名、来源标签、爬虫名、站点状态全部来自后端词表（I-1）；
 * 写入口只有 PUT /portal/site-info 与 /portal/site-info/locales，一格一保存，没有整页提交。</p>
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import message from 'ant-design-vue/es/message'
import { CheckOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import { describeHttpError } from '../../api/http'
import { siteStatusText } from '../../api/siteBriefs'
import {
  ROBOTS_MODE_RAW_OVERRIDE,
  SITE_INFO_AI_FIRST_TEXT,
  changeSourceColor,
  siteInfoApi,
  type AiBasisView,
  type AiDraft,
  type PageSeoRow,
  type SiteInfoFieldView,
  type SiteInfoView,
  type SiteLocaleSettings
} from '../../api/portalSiteInfo'
import DataTable from '../../components/DataTable.vue'
import PageTitle from '../../components/PageTitle.vue'
import StateBlock from '../../components/StateBlock.vue'
import { UiDrawer, UiSegmented, UiSheet } from '../../components/ui'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

const ROBOTS_KEY = 'robots'
const AI_FILLED_TOTAL = 5
/** robots 两档：按勾选生成（主形态）/ 手工覆写（完整编辑在抽屉里） */
const robotsPaneOptions = [
  { label: '按勾选生成', value: 'structured' },
  { label: '手工覆写', value: 'override' }
]

/** 首访那句「只看缺项」与页头问号读的是 copy/robot.ts 里的同一张卡 */
const robot = useRobotNotices()
const route = useRoute()

const siteId = computed(() => {
  const raw = route.query.site
  const n = Number(Array.isArray(raw) ? raw[0] : raw)
  return Number.isFinite(n) && n > 0 ? n : null
})

const loading = ref(false)
const loadingPages = ref(false)
const view = ref<SiteInfoView | null>(null)
const pageSeoRows = ref<PageSeoRow[]>([])
/** 站点信息那一发读失败的后端原话。非空时整块退场：一份没读回来的空表摆在屏上，逐格保存就成了拿空白覆盖 AI 已填的内容 */
const readFailed = ref('')
const pagesFailed = ref('')
const loadSettled = ref(false)
/** 整页读回但里面没有站点信息 —— 和「这个站点什么都没填」是两件事 */
const notReadNotice = computed(() => {
  if (loading.value || !loadSettled.value || readFailed.value || view.value) return ''
  return '这一发请求回来了，但里面没有站点信息——这不是「这个站点什么都没填」，是这一屏还没取到内容。请刷新重试。'
})

/** 语言设置（默认语言 + 启用语言）：独立接口，读失败只让这一项退场，不牵连其他五项 */
const localeSettings = ref<SiteLocaleSettings | null>(null)
const localeDraftDefault = ref('')
const localeDraftEnabled = ref<string[]>([])
const savingLocales = ref(false)
const localeOptions = computed(() => localeSettings.value?.availableLocales ?? [])

function fieldOf(key: string): SiteInfoFieldView | undefined {
  return view.value?.fields?.[key]
}
function labelOf(key: string, fallback: string): string {
  return fieldOf(key)?.label || fallback
}

const robotsStructured = computed(() => fieldOf(ROBOTS_KEY)?.structured ?? null)
const robotsMode = computed(() => robotsStructured.value?.mode ?? '')
const robotsCrawlers = computed(() => robotsStructured.value?.crawlers ?? [])
const robotsExportedText = computed(() => robotsStructured.value?.exportedText ?? '')
const robotsWarnings = computed(() => robotsStructured.value?.warnings ?? [])
const robotsBlocking = computed(() => robotsStructured.value?.blocking ?? [])
const robotsSaveBlocked = computed(() => robotsBlocking.value.length > 0)

const summaryField = computed(() => fieldOf('llms_summary'))
const citationField = computed(() => fieldOf('geo_citation_summary'))
const enCitationField = computed(() => fieldOf('geo_citation_summary_en'))
const privacyField = computed(() => fieldOf('privacy_notice'))
const versionField = computed(() => fieldOf('privacy_version'))
const templateField = computed(() => fieldOf('llms_txt_template'))

/** 五格算「已填」：robots 认结构化状态，其余认正文非空 */
const FILLED_KEYS = ['robots', 'llms_summary', 'geo_citation_summary', 'privacy_notice', 'privacy_version']
function isFilled(key: string): boolean {
  const field = fieldOf(key)
  if (!field) return false
  if (key === ROBOTS_KEY) return !!field.structured
  return !!(field.text ?? '').trim()
}
const filledCount = computed(() => FILLED_KEYS.filter(key => isFilled(key)).length)

/** 勾选袋：id -> checked，初值来自后端 structured.crawlers[].allowed（真相不猜） */
const crawlerChecked = reactive<Record<string, boolean>>({})
const robotsPane = ref<'structured' | 'override'>('structured')
const robotsDrawerOpen = ref(false)

function setRobotsPane(value: string | number) {
  const next = value === 'override' ? 'override' : 'structured'
  robotsPane.value = next
  robotsDrawerOpen.value = next === 'override'
}
const robotsBaseline = ref<string[]>([])
const overrideStart = ref('')
const overrideDraft = ref('')
const allowedCount = computed(() => robotsCrawlers.value.filter(c => crawlerChecked[c.id]).length)
const robotsChecksDirty = computed(() => {
  const now = robotsCrawlers.value.filter(c => crawlerChecked[c.id]).map(c => c.id).sort().join('|')
  return now !== robotsBaseline.value.slice().sort().join('|')
})
const robotsOverrideDirty = computed(() => overrideDraft.value !== overrideStart.value)

const savingKey = ref('')
const editingKey = ref('')
const textDraft = ref('')
const versionEditing = ref(false)
const versionDraft = ref('')
const versionDirty = computed(() => versionDraft.value.trim() !== (versionField.value?.text ?? ''))
const savedPulse = ref(false)
const savedSheetOpen = ref(false)
let savedTimer: ReturnType<typeof setTimeout> | null = null
function markSaved() {
  savedPulse.value = true
  if (savedTimer) clearTimeout(savedTimer)
  savedTimer = setTimeout(() => { savedPulse.value = false }, 1800)
}

/* ── 空项 AI 起稿：依据核对 → 草稿预览 → 采用才保存 ──
 * 只对下面三项的空文开放：robots 是结构化配置，版本号按日期规则来，模板由页面搭建生成。
 * 生成只登记草稿（带 ai_call_log_id），不写 geoseo_config；采用时走原 PUT 并带 source=ai_brief_seo，
 * 服务端拿登记表里的草稿原文比对，对不上就拒——来源章不是客户端说了算。 */
const AI_DRAFT_KEYS = ['llms_summary', 'geo_citation_summary', 'privacy_notice']
const basisByKey = ref<Record<string, AiBasisView>>({})
const basisErrorByKey = ref<Record<string, string>>({})
/** 依据条目 id -> 是否会放进提示词（默认全用，勾掉即排除） */
const basisChecked = reactive<Record<string, boolean>>({})
const basisLoadingKey = ref('')
const basisOpenKey = ref('')
const generatingKey = ref('')
const draftByKey = ref<Record<string, AiDraft>>({})
const adoptingKey = ref('')

function isAiFillable(field?: SiteInfoFieldView): boolean {
  return (
    !!field &&
    field.editable &&
    AI_DRAFT_KEYS.includes(field.key) &&
    !(field.text ?? '').trim()
  )
}

function basisOf(key: string): AiBasisView | null {
  return basisByKey.value[key] ?? null
}
function basisReady(key: string): boolean {
  return basisOf(key)?.ready === true
}
function includedBasisIds(key: string): string[] {
  const basis = basisOf(key)
  if (!basis) return []
  return basis.basis.filter(item => basisChecked[item.id] !== false).map(item => item.id)
}
function includedBasisCount(key: string): number {
  return includedBasisIds(key).length
}
function sourceNames(draft?: AiDraft): string {
  if (!draft) return ''
  return Array.from(new Set(draft.basis.map(item => item.sourceLabel))).join('、')
}

async function ensureBasis(key: string, force = false) {
  if (!key) return
  if (!force && (basisByKey.value[key] || basisLoadingKey.value === key)) return
  basisLoadingKey.value = key
  try {
    const basis = await siteInfoApi.aiBasis(key, siteId.value)
    basisByKey.value = { ...basisByKey.value, [key]: basis }
    basis.basis.forEach(item => {
      if (basisChecked[item.id] === undefined) basisChecked[item.id] = true
    })
    const nextErrors = { ...basisErrorByKey.value }
    delete nextErrors[key]
    basisErrorByKey.value = nextErrors
  } catch (error) {
    basisErrorByKey.value = {
      ...basisErrorByKey.value,
      [key]: `依据没读回来：${describeHttpError(error)}`
    }
  } finally {
    if (basisLoadingKey.value === key) basisLoadingKey.value = ''
  }
}

// 空项一进屏就核对依据：置灰原因（缺需求单 / 缺页面 / 缺引用记录）要直接露在屏上，不藏在按钮后面
// （aiFillField 在 activeStep 之后定义，这里只声明函数，watch 挂在那里）
function openBasis(key: string) {
  if (!basisReady(key)) return
  basisOpenKey.value = key
}

async function generateDraft(key: string) {
  if (generatingKey.value || !basisReady(key)) return
  generatingKey.value = key
  const excluded = (basisOf(key)?.basis ?? [])
    .filter(item => basisChecked[item.id] === false)
    .map(item => item.id)
  try {
    const result = await siteInfoApi.aiRewrite({
      siteId: siteId.value,
      fields: [key],
      excludedBasis: excluded
    })
    const draft = result.drafts.find(item => item.key === key)
    if (!result.generated || !draft) {
      message.warning(result.message || '这次没有产出草稿，站点信息保持原样。')
      return
    }
    draftByKey.value = { ...draftByKey.value, [key]: draft }
    basisOpenKey.value = ''
  } catch (error) {
    // 资料不足 / 模型失败都在这里：只报原话，既不写站点信息，也不拿空值覆盖已有内容
    message.error(`没有生成：${describeHttpError(error)}`)
  } finally {
    generatingKey.value = ''
  }
}

function discardDraft(key: string) {
  const next = { ...draftByKey.value }
  delete next[key]
  draftByKey.value = next
}

async function adoptDraft(key: string) {
  const draft = draftByKey.value[key]
  if (!draft) return
  adoptingKey.value = key
  try {
    view.value = await siteInfoApi.update({
      siteId: siteId.value,
      fields: { [key]: { text: draft.text, source: 'ai_brief_seo' } }
    })
    discardDraft(key)
    basisOpenKey.value = ''
    message.success('已采用这份草稿并保存；来源按 AI 写的记')
    markSaved()
  } catch (error) {
    // 草稿被改过 / 后来重新生成过：后端会拒，草稿留在屏上供重新生成或放弃
    message.error(`保存失败：${describeHttpError(error)}`)
  } finally {
    adoptingKey.value = ''
  }
}

/** 重新读取时把依据与草稿一并作废：它们对应的是上一份站点资料 */
function resetAiState() {
  basisByKey.value = {}
  basisErrorByKey.value = {}
  basisLoadingKey.value = ''
  basisOpenKey.value = ''
  draftByKey.value = {}
  Object.keys(basisChecked).forEach(id => delete basisChecked[id])
}

/** 版本号按日期规则：vYYYY.MM.DD；同一天已有（含带序号的）就往后加序号 */
function pad2(value: number): string {
  return String(value).padStart(2, '0')
}
function nextVersionByDate(): string {
  const now = new Date()
  const base = `v${now.getFullYear()}.${pad2(now.getMonth() + 1)}.${pad2(now.getDate())}`
  const current = (versionField.value?.text ?? '').trim()
  if (!current.startsWith(base)) return base
  const suffix = current.slice(base.length)
  if (!suffix) return `${base}-2`
  const seq = suffix.match(/^-(\d+)$/)
  return seq ? `${base}-${Number(seq[1]) + 1}` : `${base}-2`
}
function fillVersionByDate() {
  versionDraft.value = nextVersionByDate()
  versionEditing.value = true
}

const appendixTab = ref<'seo' | 'template'>('seo')
const appendixTabOptions = computed(() => [
  { label: '逐页 SEO（只读）', value: 'seo' },
  { label: templateField.value?.label || '模板', value: 'template' }
])
const onlyMissing = ref(false)
const seoColumns = [
  { title: '页面', dataIndex: 'title', key: 'page', width: '30%' },
  { title: 'SEO 标题', dataIndex: 'seoTitle', key: 'seoTitle' },
  { title: '描述', dataIndex: 'seoDescription', key: 'seoDesc' },
  { title: '状态', key: 'status', width: '72px' }
]

function seoMissing(row: PageSeoRow): string[] {
  const missing: string[] = []
  if (!(row.seoTitle ?? '').trim()) missing.push('标题')
  if (!(row.seoDescription ?? '').trim()) missing.push('描述')
  return missing
}
function seoStatus(row: PageSeoRow): string {
  const n = seoMissing(row).length
  return n ? `缺 ${n}` : '齐'
}
const missingSeoCount = computed(() => pageSeoRows.value.filter(row => seoMissing(row).length > 0).length)
const visibleSeoRows = computed(() =>
  onlyMissing.value ? pageSeoRows.value.filter(row => seoMissing(row).length > 0) : pageSeoRows.value
)
const seoEmptyText = computed(() => {
  if (!pageSeoRows.value.length) return '这一栏还没有内容。'
  if (!visibleSeoRows.value.length) return `没有缺项，${pageSeoRows.value.length} 页的标题与描述都齐了。`
  return '这一栏还没有内容。'
})

const localeChips = computed(() =>
  localeDraftEnabled.value.map(code => {
    const option = localeOptions.value.find(item => item.code === code)
    return { code, label: option?.label || code, isDefault: code === localeDraftDefault.value }
  })
)
const addableLocales = computed(() => localeOptions.value.filter(item => !localeDraftEnabled.value.includes(item.code)))
const localeRouteRows = computed(() =>
  localeChips.value.map(chip => ({
    code: chip.code,
    label: chip.label,
    isDefault: chip.isDefault,
    path: chip.isDefault ? '/' : `/${chip.code}`
  }))
)
const localeDirty = computed(() => {
  if (!localeSettings.value) return false
  const base = (localeSettings.value.enabledLocales ?? []).map(item => item.code).sort().join('|')
  return (
    localeDraftDefault.value !== localeSettings.value.defaultLocale ||
    localeDraftEnabled.value.slice().sort().join('|') !== base
  )
})

type SiteGroupKey = 'basic' | 'seo' | 'geo' | 'robots' | 'contact'

const SITE_GROUP_LABELS: Record<SiteGroupKey, string> = {
  basic: '基础信息',
  seo: '搜索引擎',
  geo: 'GEO 可见度',
  robots: '抓取与 robots',
  contact: '联系与社交'
}

interface SiteStep {
  key: string
  no: string
  group: SiteGroupKey
  title: string
  desc: string
  render: 'text' | 'robots' | 'privacy' | 'locales' | 'appendix'
  field?: SiteInfoFieldView
  stateText: string
  stateTone: 'ok' | 'warn'
}

/** 分组导航与左栏目录：标题只认后端字段名（I-1），分组、序号与一句短说明是本页自己的排版 */
const steps = computed<SiteStep[]>(() => {
  const appendixState = pagesFailed.value ? '未读到' : loadingPages.value && !pageSeoRows.value.length ? '读取中' : ''
  const seoState = appendixState || (missingSeoCount.value ? `缺 ${missingSeoCount.value}` : '')
  return [
    {
      key: 'summary',
      no: '01',
      group: 'basic',
      title: labelOf('llms_summary', '站点摘要'),
      desc: 'llms.txt 的开头一段，也当首页描述用。',
      render: 'text',
      field: summaryField.value,
      stateText: '',
      stateTone: isFilled('llms_summary') ? 'ok' : 'warn'
    },
    {
      key: 'locales',
      no: '02',
      group: 'basic',
      title: '语言设置',
      desc: '默认语言决定根路径，其余语言带前缀。',
      render: 'locales',
      stateText: localeSettings.value ? `${localeDraftEnabled.value.length} 种` : '未读到',
      stateTone: localeSettings.value ? 'ok' : 'warn'
    },
    {
      key: 'appendix',
      no: '03',
      group: 'seo',
      title: '索引与模板',
      desc: '逐页 SEO 与模板归页面搭建；这里只核对缺项。',
      render: 'appendix',
      stateText: seoState,
      stateTone: seoState ? 'warn' : 'ok'
    },
    {
      key: 'citation',
      no: '04',
      group: 'geo',
      title: labelOf('geo_citation_summary', '引用摘要'),
      desc: 'AI 回答里可以直接引用的事实。',
      render: 'text',
      field: citationField.value,
      stateText: '',
      stateTone: isFilled('geo_citation_summary') ? 'ok' : 'warn'
    },
    {
      key: 'citation_en',
      no: '05',
      group: 'geo',
      title: labelOf('geo_citation_summary_en', '引用摘要（英文档）'),
      desc: '英文站 AI 引用时优先使用的事实摘要；未填不拿中文冒充。',
      render: 'text',
      field: enCitationField.value,
      stateText: '',
      stateTone: isFilled('geo_citation_summary_en') ? 'ok' : 'warn'
    },
    {
      key: 'robots',
      no: '06',
      group: 'robots',
      title: labelOf(ROBOTS_KEY, '抓取授权'),
      desc: '决定哪几家 AI 能抓取这一站；没勾的会明确拒绝。',
      render: 'robots',
      field: fieldOf(ROBOTS_KEY),
      stateText: `${allowedCount.value} / ${robotsCrawlers.value.length}`,
      stateTone: allowedCount.value > 0 ? 'ok' : 'warn'
    },
    {
      key: 'privacy',
      no: '07',
      group: 'contact',
      title: labelOf('privacy_notice', '隐私告知'),
      desc: '站点页脚与表单下方展示的正文。',
      render: 'privacy',
      field: privacyField.value,
      stateText: '',
      stateTone: isFilled('privacy_notice') ? 'ok' : 'warn'
    }
  ]
})

function isGroupStart(step: SiteStep): boolean {
  const index = steps.value.findIndex(item => item.key === step.key)
  return index <= 0 || steps.value[index - 1].group !== step.group
}

const activeKey = ref('summary')
const activeIndex = computed(() => steps.value.findIndex(step => step.key === activeKey.value))
const activeStep = computed(() => steps.value.find(step => step.key === activeKey.value) ?? null)

/** 搜索摘要预览：跟当前编辑框里的文字实时走，输入时由过渡淡更新 */
const previewText = computed(() => {
  const raw = editingKey.value ? textDraft.value : activeStep.value?.field?.text ?? ''
  const flat = raw.replace(/\s+/g, ' ').trim()
  return flat.length > 160 ? `${flat.slice(0, 160)}…` : flat
})

/** 已保存版本 Sheet：库里当前这一份（没有历史接口，就不再编一份历史） */
const savedPreviewText = computed(() => {
  const step = activeStep.value
  if (!step) return ''
  if (step.key === 'robots') return robotsStructured.value?.overrideText || robotsExportedText.value || ''
  if (step.key === 'locales') {
    if (!localeSettings.value) return ''
    const codes = (localeSettings.value.enabledLocales ?? []).map(item => item.code)
    return `默认语言：${localeSettings.value.defaultLocale}\n启用语言：${codes.join(' / ') || '—'}`
  }
  if (step.key === 'appendix') return templateField.value?.text ?? ''
  return step.field?.text ?? ''
})

/** 当前这一屏是不是「空着、可由 AI 起稿」的那一项；不是就整块不出现 */
const aiFillField = computed(() => {
  const field = activeStep.value?.field
  return field && isAiFillable(field) ? field : null
})

// 空项一进屏就核对依据：置灰原因（缺需求单 / 缺页面 / 缺引用记录）要直接露在屏上，不藏在按钮后面
watch(
  aiFillField,
  field => {
    if (field) ensureBasis(field.key)
  },
  { immediate: true }
)

function seedRobots() {
  Object.keys(crawlerChecked).forEach(key => delete crawlerChecked[key])
  robotsCrawlers.value.forEach(c => { crawlerChecked[c.id] = c.allowed === true })
  robotsBaseline.value = robotsCrawlers.value.filter(c => c.allowed).map(c => c.id)
  robotsPane.value = robotsMode.value === ROBOTS_MODE_RAW_OVERRIDE ? 'override' : 'structured'
  robotsDrawerOpen.value = false
  overrideStart.value = robotsStructured.value?.overrideText ?? robotsExportedText.value
  overrideDraft.value = overrideStart.value
}

function resetTransient() {
  editingKey.value = ''
  versionEditing.value = false
  // 翻到别的项时收起依据面板；草稿留在各自那一项上，回来还能接着看
  basisOpenKey.value = ''
  seedRobots()
}

function selectStep(key: string) {
  if (key === activeKey.value) return
  activeKey.value = key
  resetTransient()
}
function goStep(delta: number) {
  const next = activeIndex.value + delta
  if (next < 0 || next >= steps.value.length) return
  activeKey.value = steps.value[next].key
  resetTransient()
}

function applyLocaleSettings(settings: SiteLocaleSettings | null) {
  localeSettings.value = settings
  localeDraftDefault.value = settings?.defaultLocale ?? ''
  localeDraftEnabled.value = (settings?.enabledLocales ?? []).map(item => item.code)
}

async function loadLocales() {
  try {
    applyLocaleSettings(await siteInfoApi.locales(siteId.value))
  } catch {
    // 语言这一项读不到只让这一项退场，不牵连站点信息与逐页 SEO
    applyLocaleSettings(null)
  }
}

async function saveLocales() {
  if (!localeDraftDefault.value) {
    message.warning('请先选择默认语言')
    return
  }
  if (!localeDraftEnabled.value.includes(localeDraftDefault.value)) {
    message.warning('启用语言里必须包含默认语言，否则前台切不回默认语言')
    return
  }
  savingLocales.value = true
  try {
    const saved = await siteInfoApi.updateLocales({
      siteId: siteId.value,
      defaultLocale: localeDraftDefault.value,
      enabledLocales: localeDraftEnabled.value
    })
    applyLocaleSettings(saved)
    message.success('语言设置已保存：前台与生成链会按新语言出内容')
    markSaved()
  } catch (error) {
    message.error(`保存失败：${describeHttpError(error)}`)
  } finally {
    savingLocales.value = false
  }
}

function ensureDefaultEnabled() {
  const code = localeDraftDefault.value
  if (code && !localeDraftEnabled.value.includes(code)) localeDraftEnabled.value.push(code)
}
function addLocale(code: string) {
  if (code && !localeDraftEnabled.value.includes(code)) localeDraftEnabled.value.push(code)
}
function removeLocale(code: string) {
  localeDraftEnabled.value = localeDraftEnabled.value.filter(item => item !== code)
}

async function load() {
  loading.value = true
  readFailed.value = ''
  // 重新读取就丢掉上一轮的依据与草稿：依据会随资料变化过期，旧草稿也不该在新读数上被采用
  resetAiState()
  try {
    view.value = await siteInfoApi.read(siteId.value)
    editingKey.value = ''
    versionEditing.value = false
    seedRobots()
    // 语言设置与站点信息并行读：它读不到只让「语言设置」那一项退场
    loadLocales()
  } catch (error) {
    const reason = describeHttpError(error)
    view.value = null
    readFailed.value = `站点信息没读回来：${reason}`
  } finally {
    loading.value = false
    loadSettled.value = true
  }
}

async function loadPages() {
  loadingPages.value = true
  pagesFailed.value = ''
  try {
    pageSeoRows.value = await siteInfoApi.pagesSeo(siteId.value)
  } catch (error) {
    const reason = describeHttpError(error)
    pageSeoRows.value = []
    pagesFailed.value = `逐页 SEO 没读回来：${reason}`
  } finally {
    loadingPages.value = false
  }
}

function startEdit(field?: SiteInfoFieldView) {
  if (!field) return
  versionEditing.value = false
  editingKey.value = field.key
  textDraft.value = field.text ?? ''
}
function textDirty(field?: SiteInfoFieldView) {
  return !!field && textDraft.value !== (field.text ?? '')
}
async function saveTextField(field?: SiteInfoFieldView) {
  if (!field || !textDirty(field)) return
  savingKey.value = field.key
  try {
    view.value = await siteInfoApi.update({
      siteId: siteId.value,
      fields: { [field.key]: { text: textDraft.value } }
    })
    editingKey.value = ''
    message.success('已保存你的修改')
    markSaved()
  } catch (error) {
    message.error(`保存失败：${describeHttpError(error)}`)
  } finally {
    savingKey.value = ''
  }
}

function startVersionEdit() {
  versionEditing.value = true
  versionDraft.value = versionField.value?.text ?? ''
}
async function saveVersion() {
  const field = versionField.value
  if (!field || !versionDirty.value) return
  savingKey.value = field.key
  try {
    view.value = await siteInfoApi.update({
      siteId: siteId.value,
      fields: { [field.key]: { text: versionDraft.value.trim() } }
    })
    versionEditing.value = false
    message.success('已保存版本号')
    markSaved()
  } catch (error) {
    message.error(`保存失败：${describeHttpError(error)}`)
  } finally {
    savingKey.value = ''
  }
}

async function saveRobotsChecks(field?: SiteInfoFieldView) {
  if (!field || !robotsChecksDirty.value) return
  // 只提交勾选集合这一档（后端会清空覆写原文，两档互斥）
  const crawlers = robotsCrawlers.value.filter(c => crawlerChecked[c.id]).map(c => c.id)
  savingKey.value = field.key
  try {
    view.value = await siteInfoApi.update({
      siteId: siteId.value,
      fields: { [field.key]: { crawlers } }
    })
    seedRobots()
    message.success('已保存爬虫勾选')
    markSaved()
  } catch (error) {
    message.error(`保存失败：${describeHttpError(error)}`)
  } finally {
    savingKey.value = ''
  }
}

async function saveRobotsOverride(field?: SiteInfoFieldView) {
  if (!field || !robotsOverrideDirty.value) return
  savingKey.value = field.key
  try {
    view.value = await siteInfoApi.update({
      siteId: siteId.value,
      fields: { [field.key]: { overrideText: overrideDraft.value } }
    })
    seedRobots()
    message.success('已保存覆写原文')
    markSaved()
  } catch (error) {
    message.error(`保存失败：${describeHttpError(error)}`)
  } finally {
    savingKey.value = ''
  }
}

function charCount(text?: string | null) {
  return (text ?? '').replace(/\s/g, '').length
}

async function copyText(text: string, label: string) {
  if (!text) {
    message.warning('这一项还没有可复制的内容')
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    message.success(`${label}已复制`)
  } catch {
    message.warning('复制失败：请手动选中文本复制')
  }
}

onMounted(() => {
  // 「页面 SEO 只读镜像」与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['portal.site-info.seo']
  robot.announce(
    { key: 'portal.site-info.seo', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  load()
  loadPages()
})

onBeforeUnmount(() => {
  if (savedTimer) clearTimeout(savedTimer)
})
</script>

<style scoped lang="less">
/* 一屏一项：整页不滚，内容高了在 stage 的内容区里滚 */
.ss-page {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 120px);
  min-height: 480px;
  font-family: var(--ui-font-family);
  color: var(--ui-label);
}

.ss-initial {
  display: flex;
  justify-content: center;
  padding: 40px 0;
}

.ss-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 页头读数：五格已填几格；口径全文在悬浮提示里，不铺成一段常驻说明 */
.ss-readout {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 12px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-pill);
  background: var(--ui-surface);
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  cursor: default;

  b {
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;
  }
}

.ss-readout__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ui-green-text);
}

.ss-work {
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr);
  gap: var(--ui-gap);
  flex: 1;
  min-height: 0;
}

/* ── 左栏 200px 分组导航 ── */
.ss-rail {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}

.ss-rail__head {
  padding: 14px 14px 12px;
  border-bottom: 1px solid var(--ui-hairline);
}

.ss-rail__site {
  overflow: hidden;
  font-size: var(--ui-font-body);
  font-weight: 600;
  color: var(--ui-label);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ss-rail__sub {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.ss-rail__count {
  color: var(--ui-accent-text);
  font-variant-numeric: tabular-nums;
}

.ss-rail__list {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 0;
  padding: 8px;
  overflow-y: auto;
}

.ss-rail__group {
  padding: 10px 8px 4px;
  font-size: var(--ui-font-micro);
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--ui-label-3);
}

.ss-rail__group:first-child {
  padding-top: 2px;
}

.ss-rail__item {
  position: relative;
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 38px;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--ui-radius-field);
  background: transparent;
  color: var(--ui-label-2);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    color var(--ui-dur-fast) ease;

  &::before {
    position: absolute;
    top: 8px;
    bottom: 8px;
    left: 0;
    width: 3px;
    border-radius: 0 3px 3px 0;
    background: var(--ui-accent);
    opacity: 0;
    transform: scaleY(0.5);
    transition:
      opacity var(--ui-dur-fast) ease,
      transform var(--ui-dur-fast) var(--ui-ease-spring);
    content: '';
  }

  &:hover {
    background: var(--ui-fill-hover);
    color: var(--ui-label);
  }

  &.is-active {
    background: var(--ui-accent-soft);
    color: var(--ui-accent-text);

    &::before {
      opacity: 1;
      transform: scaleY(1);
    }
  }
}

.ss-rail__no {
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
  color: var(--ui-label-3);
}

.ss-rail__item.is-active .ss-rail__no {
  color: var(--ui-accent-text);
}

.ss-rail__name {
  font-size: var(--ui-font-body);
  font-weight: 600;
  line-height: 1.4;
  word-break: break-word;
}

.ss-rail__item.is-active .ss-rail__name {
  color: var(--ui-accent-text);
}

.ss-rail__state {
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
  color: var(--ui-label-2);
}

.ss-rail__state.is-warn {
  color: var(--ui-orange-text);
}

.ss-rail__state.is-ok {
  color: var(--ui-green-text);
}

.ss-rail__foot {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 14px;
  border-top: 1px solid var(--ui-hairline);
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.ss-rail__row {
  display: flex;
  justify-content: space-between;
  gap: 8px;

  b {
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;
  }
}

/* 小圆点状态：只表示「这项有没有东西」，文字仍是后端那一份 */
.ss-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ui-label-3);

  &.is-ok {
    background: var(--ui-green-text);
  }

  &.is-warn {
    background: var(--ui-orange-text);
  }
}

/* ── 右侧一项一屏：单张纯白分组卡 ── */
.ss-stage {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}

.ss-stage__head {
  padding: 16px 20px 14px;
  border-bottom: 1px solid var(--ui-hairline);
}

.ss-stage__kicker {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.ss-stage__no {
  color: var(--ui-accent-text);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.ss-source-tag {
  margin-left: auto;
}

.ss-stage__row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  margin-top: 6px;
}

.ss-stage__names {
  min-width: 0;
}

.ss-stage__row h2 {
  margin: 0;
  font-size: var(--ui-font-section-title);
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: -0.01em;
  color: var(--ui-label);
}

.ss-stage__desc {
  margin: 4px 0 0;
  font-size: var(--ui-font-caption);
  line-height: 1.5;
  color: var(--ui-label-2);
}

.ss-stage__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-height: 0;
  padding: 18px 20px;
  overflow-y: auto;
}

.ss-stage__body.is-fixed {
  overflow: hidden;
}

.ss-stage__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  border-top: 1px solid var(--ui-hairline);
}

.ss-stage__foot-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.scope-hint {
  margin: 0;
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
  line-height: 20px;
}

.ss-pager {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.ss-pager__index {
  min-width: 40px;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.ss-saved {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--ui-font-caption);
  color: var(--ui-green-text);
}

/* ── 一项的通用零件 ── */
.ss-pane {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  min-width: 0;
  animation: ss-pane-in var(--ui-dur-popover) var(--ui-ease-spring);
}

.ss-pane__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.ss-read {
  padding: 16px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface);
}

.ss-read__text {
  margin: 0;
  max-height: 46vh;
  overflow: auto;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: 1.75;
  color: var(--ui-label);
  white-space: pre-wrap;
  word-break: break-word;
}

.ss-read__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.ss-read__sep {
  color: var(--ui-label-3);
}

.ss-compose {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ss-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ss-actions--end {
  justify-content: flex-end;
}

.ss-dirty-hint {
  margin-right: auto;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-3);
}

.ss-preview {
  padding: 12px 14px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface-subtle);
}

.ss-preview__label {
  font-size: var(--ui-font-micro);
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--ui-label-3);
}

.ss-preview__text {
  margin: 6px 0 0;
  font-size: var(--ui-font-body);
  line-height: 1.6;
  color: var(--ui-label);
  word-break: break-word;
}

.ss-btn-soft:deep(.ant-btn),
.ss-btn-soft.ant-btn {
  border-color: var(--ui-accent-soft);
  background: var(--ui-accent-soft);
  color: var(--ui-accent-text);

  &:hover,
  &:focus {
    border-color: var(--ui-accent);
    background: var(--ui-accent-soft);
    color: var(--ui-accent-text);
  }
}

@keyframes ss-pane-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

/* 空项 AI 起稿：依据核对 → 草稿预览 → 采用才保存 */
.ss-ai {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border: 1px dashed var(--ui-accent);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-accent-soft);
}

.ss-ai__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
}

.ss-ai__intro {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ss-ai__title {
  font-size: var(--ui-font-body);
  font-weight: 600;
  color: var(--ui-label);
}

.ss-ai__note {
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: 1.6;
  color: var(--ui-label-2);
}

.ss-ai__blocked {
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: 1.6;
  color: var(--ui-orange-text);
}

.ss-ai__error {
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: 1.6;
  color: var(--ui-danger-text);
}

.ss-ai__panel,
.ss-ai__draft {
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow: hidden;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface);
}

.ss-ai__basis {
  max-height: 220px;
  margin: 0;
  padding: 0 12px;
  overflow-y: auto;
  list-style: none;
}

.ss-ai__basis-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 4px 0;
  border-bottom: 1px solid var(--ui-hairline);
}

.ss-ai__basis-row:last-child {
  border-bottom: none;
}

.ss-ai__basis-row :deep(.ant-checkbox-wrapper) {
  align-items: flex-start;
  min-width: 0;
}

.ss-ai__basis-title {
  font-size: var(--ui-font-body);
  color: var(--ui-label);
  word-break: break-word;
}

.ss-ai__basis-meta {
  flex: none;
  margin-left: auto;
  padding-top: 1px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.ss-ai__panel-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px 12px;
}

.ss-ai__draft-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--ui-hairline);
  background: var(--ui-surface-subtle);
}

.ss-ai__alert {
  margin: 0 12px;
}

.ss-ai__draft-text {
  max-height: 32vh;
  margin: 0 12px;
}

.ss-ai__draft-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 0 12px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.ss-ai__draft-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px 12px;
}

.ss-hint {
  margin: 0;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.6;
}

/* ── 03 robots ── */
.ss-robots {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: start;
}

.ss-robots--single {
  grid-template-columns: minmax(0, 1fr);
}

.ss-drawer-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ss-override-closed {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border: 1px dashed var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface-subtle);
}

.ss-override-closed .ss-hint {
  flex: 1;
}

.ss-card {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface);
}

.ss-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--ui-hairline);
  background: var(--ui-surface-subtle);
}

.ss-card__title {
  font-size: var(--ui-font-caption);
  font-weight: 600;
  color: var(--ui-label);
}

.ss-card__meta {
  font-size: var(--ui-font-caption);
  font-variant-numeric: tabular-nums;
  color: var(--ui-label-2);
}

.ss-card__body {
  padding: 12px 14px;
}

.ss-crawlers {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ss-crawler {
  min-width: 0;
}

.ss-crawler :deep(.ant-checkbox-wrapper) {
  align-items: flex-start;
}

.ss-crawler :deep(.ant-checkbox) {
  margin-top: 3px;
}

.ss-crawler__label {
  display: block;
  font-size: var(--ui-font-body);
  line-height: 1.45;
  word-break: break-word;
}

.ss-crawler__ua {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  color: var(--ui-label-2);
  font-family: 'Courier New', Consolas, monospace;
  font-size: var(--ui-font-caption);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.ss-code {
  max-height: 260px;
  margin: 0;
  padding: 14px;
  overflow: auto;
  font-family: 'Courier New', Consolas, monospace;
  font-size: var(--ui-font-caption);
  line-height: 1.7;
  color: var(--ui-label);
  white-space: pre-wrap;
  word-break: break-all;
  background: var(--ui-surface-subtle);
}

.ss-code--fill {
  flex: 1;
  min-height: 0;
  max-height: none;
  overflow: auto;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface-subtle);
}

.ss-override {
  font-family: 'Courier New', Consolas, monospace;
}

.robots-warnings {
  margin: 0;
  padding-left: 18px;
}

.robots-warnings li {
  margin-bottom: 4px;
}

.robots-block-note {
  margin: 0 0 8px;
}

/* ── 04 隐私版本号 ── */
.ss-version {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 16px;
  border: 1px dashed var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface-subtle);
}

.ss-version__meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.ss-version__label {
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.ss-version__value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: var(--ui-font-metric);
  font-weight: 600;
  line-height: 1.2;
  color: var(--ui-label);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ss-version__input {
  flex: 1;
  min-width: 120px;
}

/* ── 05 语言 ── */
.ss-field {
  display: flex;
  align-items: center;
  gap: 14px;
}

.ss-field__label {
  width: 88px;
  flex: none;
  font-size: var(--ui-font-body);
  color: var(--ui-label);
}

.ss-field__select {
  width: 220px;
  max-width: 100%;
}

.ss-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ss-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-pill);
  background: var(--ui-surface-subtle);
  font-size: var(--ui-font-caption);
  color: var(--ui-label);
}

.ss-chip.is-default {
  border-color: var(--ui-accent-soft);
  background: var(--ui-accent-soft);
}

.ss-chip__code {
  font-family: 'Courier New', Consolas, monospace;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.ss-chip__flag {
  font-weight: 600;
  color: var(--ui-accent-text);
}

.ss-chip__x {
  padding: 0 2px;
  border: 0;
  background: transparent;
  color: var(--ui-label-3);
  font-size: var(--ui-font-body);
  line-height: 1;
  cursor: pointer;

  &:hover {
    color: var(--ui-danger-text);
  }
}

.ss-chip--add {
  border-style: dashed;
  background: transparent;
  color: var(--ui-label-2);
  cursor: pointer;

  &:hover {
    border-color: var(--ui-accent);
    color: var(--ui-accent-text);
  }
}

.ss-route {
  overflow: hidden;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface);
}

.ss-route__row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 8px 14px;
  border-top: 1px solid var(--ui-hairline);
  font-size: var(--ui-font-caption);
}

.ss-route__row code {
  min-width: 96px;
  color: var(--ui-label);
  font-family: 'Courier New', Consolas, monospace;
}

.ss-route__label {
  flex: 1;
  min-width: 0;
  color: var(--ui-label-2);
}

/* ── 06 索引与模板 ── */
.ss-appendix {
  flex: 1;
  min-height: 0;
}

.ss-toolbar {
  display: flex;
  align-items: center;
  gap: 14px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.ss-toolbar__count,
.ss-toolbar__label {
  margin-right: auto;
  font-variant-numeric: tabular-nums;
}

.ss-toolbar__label {
  font-weight: 600;
  color: var(--ui-label);
}

.ss-table {
  flex: 1;
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface);
}

.ss-page-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ss-page-cell b {
  font-weight: 600;
  color: var(--ui-label);
}

.ss-page-cell code {
  font-size: var(--ui-font-caption);
  color: var(--ui-label-3);
  word-break: break-all;
}

.ss-cell {
  display: -webkit-box;
  overflow: hidden;
  word-break: break-word;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.ss-table__empty {
  padding: 16px 0;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.ss-template {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
}

/* 只读标记：不是按钮的色块，只是让人一眼知道这一格不在本页改 */
.ss-tag {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border: 1px solid transparent;
  border-radius: var(--ui-radius-sm);
  font-size: var(--ui-font-caption);
  white-space: nowrap;
}

.ss-tag--ok {
  color: var(--ui-green-text);
  background: var(--ui-surface-subtle);
}

.ss-tag--danger {
  color: var(--ui-danger-text);
  background: var(--ui-surface-subtle);
}

.ss-tag--muted {
  color: var(--ui-label-2);
  background: var(--ui-surface-subtle);
  border-color: var(--ui-hairline);
}

/* ── 已保存版本 Sheet ── */
.ss-sheet {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ss-sheet__head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ss-sheet__title {
  font-size: var(--ui-font-body);
  font-weight: 600;
  color: var(--ui-label);
}

.ss-sheet__text {
  max-height: 46vh;
  padding: 12px 14px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface-subtle);
}

.ss-sheet__note {
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: 1.6;
  color: var(--ui-label-2);
}

/* ── 淡更新 / 抽屉与分组切换的动效 ── */
.ss-fade-enter-active,
.ss-fade-leave-active {
  transition: opacity var(--ui-dur-fast) ease;
}

.ss-fade-enter-from,
.ss-fade-leave-to {
  opacity: 0;
}

/* 窄屏：不再一屏一项的硬高度，改成整页顺读；左栏目录横排 */
@media (max-width: 1080px) {
  .ss-page {
    height: auto;
    min-height: 0;
  }

  .ss-work {
    grid-template-columns: minmax(0, 1fr);
  }

  .ss-rail__list {
    flex-direction: row;
    overflow-x: auto;
    overflow-y: hidden;
  }

  .ss-rail__group {
    display: none;
  }

  .ss-rail__item {
    grid-template-columns: 22px minmax(120px, 1fr) auto;
    min-width: 180px;
  }

  .ss-rail__foot {
    flex-direction: row;
    gap: 14px;
    justify-content: flex-start;
  }

  .ss-stage {
    min-height: 480px;
  }

  .ss-stage__body.is-fixed {
    overflow: visible;
  }

  .ss-table,
  .ss-template {
    flex: none;
  }

  .ss-code--fill {
    flex: none;
  }
}

@media (max-width: 880px) {
  .ss-robots {
    grid-template-columns: minmax(0, 1fr);
  }

  .ss-version {
    flex-wrap: wrap;
  }

  .ss-version__input {
    flex-basis: 100%;
  }

  .ss-field {
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
  }

  .ss-stage__foot {
    flex-wrap: wrap;
  }

  .ss-pager {
    flex-wrap: wrap;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ss-pane,
  .ss-rail__item,
  .ss-rail__item::before,
  .ss-fade-enter-active,
  .ss-fade-leave-active {
    animation: none;
    transition: none;
  }
}
</style>
