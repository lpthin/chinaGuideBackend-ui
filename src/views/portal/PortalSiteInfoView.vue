<template>
  <div class="ss-page">
    <PageTitle description="AI 已先填好，你只在不同意时改。">
      <template #extra>
        <div class="ss-head-actions">
          <a-tooltip :title="SITE_INFO_AI_FIRST_TEXT">
            <span class="ss-readout">
              <i class="ss-readout__dot" />
              AI 已填 <b>{{ filledCount }} / {{ AI_FILLED_TOTAL }}</b>
            </span>
          </a-tooltip>
          <a-button :loading="loading" @click="load">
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
          <button
            v-for="step in steps"
            :key="step.key"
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
          </article>

          <!-- 03：robots 两档——按勾选生成（主形态）/ 手工覆写（高级档） -->
          <article v-else-if="activeStep.render === 'robots'" class="ss-pane">
            <p v-if="robotsMode === ROBOTS_MODE_RAW_OVERRIDE" class="ss-hint">
              当前对外的是手工覆写那一份；勾好爬虫再点「保存爬虫勾选」，会清掉覆写、切回按勾选生成。
            </p>

            <div class="ss-seg" role="group" aria-label="robots 生成方式">
              <button
                type="button"
                class="ss-seg__btn"
                :class="{ 'is-on': robotsPane === 'structured' }"
                @click="robotsPane = 'structured'"
              >
                按勾选生成
              </button>
              <button
                type="button"
                class="ss-seg__btn"
                :class="{ 'is-on': robotsPane === 'override' }"
                @click="robotsPane = 'override'"
              >
                手工覆写
              </button>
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

            <div v-if="robotsPane === 'override'" class="ss-robots ss-robots--single">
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
                <a-button
                  size="small"
                  :type="(versionField?.text ?? '').trim() ? 'default' : 'primary'"
                  @click="fillVersionByDate"
                >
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
            <div class="ss-seg" role="group" aria-label="索引与模板">
              <button
                type="button"
                class="ss-seg__btn"
                :class="{ 'is-on': appendixTab === 'seo' }"
                @click="appendixTab = 'seo'"
              >
                逐页 SEO（只读）
              </button>
              <button
                type="button"
                class="ss-seg__btn"
                :class="{ 'is-on': appendixTab === 'template' }"
                @click="appendixTab = 'template'"
              >
                {{ templateField?.label || '模板' }}
              </button>
            </div>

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
                  <a-table
                    :data-source="visibleSeoRows"
                    :columns="seoColumns"
                    :pagination="false"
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
                  </a-table>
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
                :type="basisReady(aiFillField.key) ? 'primary' : 'default'"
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
          <span class="scope-hint ss-stage__hint">一次只改一项；保存后立刻对外生效</span>
          <div class="ss-pager">
            <a-button size="small" :disabled="activeIndex <= 0" @click="goStep(-1)">上一项</a-button>
            <span class="ss-pager__index">{{ activeIndex + 1 }} / {{ steps.length }}</span>
            <a-button size="small" :disabled="activeIndex >= steps.length - 1" @click="goStep(1)">下一项</a-button>
          </div>
        </footer>
      </section>
    </div>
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
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import message from 'ant-design-vue/es/message'
import { ReloadOutlined } from '@ant-design/icons-vue'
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
import PageTitle from '../../components/PageTitle.vue'
import StateBlock from '../../components/StateBlock.vue'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

const ROBOTS_KEY = 'robots'
const AI_FILLED_TOTAL = 5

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

interface SiteStep {
  key: string
  no: string
  title: string
  desc: string
  render: 'text' | 'robots' | 'privacy' | 'locales' | 'appendix'
  field?: SiteInfoFieldView
  stateText: string
  stateTone: 'ok' | 'warn'
}

/** 六项目录：标题只认后端字段名（I-1），序号与一句短说明是本页自己的排版 */
const steps = computed<SiteStep[]>(() => {
  const appendixState = pagesFailed.value ? '未读到' : loadingPages.value && !pageSeoRows.value.length ? '读取中' : ''
  const seoState = appendixState || (missingSeoCount.value ? `缺 ${missingSeoCount.value}` : '')
  return [
    {
      key: 'summary',
      no: '01',
      title: labelOf('llms_summary', '站点摘要'),
      desc: 'llms.txt 的开头一段，也当首页描述用。',
      render: 'text',
      field: summaryField.value,
      stateText: '',
      stateTone: isFilled('llms_summary') ? 'ok' : 'warn'
    },
    {
      key: 'citation',
      no: '02',
      title: labelOf('geo_citation_summary', '引用摘要'),
      desc: 'AI 回答里可以直接引用的事实。',
      render: 'text',
      field: citationField.value,
      stateText: '',
      stateTone: isFilled('geo_citation_summary') ? 'ok' : 'warn'
    },
    {
      key: 'citation_en',
      no: '03',
      title: labelOf('geo_citation_summary_en', '引用摘要（英文档）'),
      desc: '英文站 AI 引用时优先使用的事实摘要；未填不拿中文冒充。',
      render: 'text',
      field: enCitationField.value,
      stateText: '',
      stateTone: isFilled('geo_citation_summary_en') ? 'ok' : 'warn'
    },
    {
      key: 'robots',
      no: '04',
      title: labelOf(ROBOTS_KEY, '抓取授权'),
      desc: '决定哪几家 AI 能抓取这一站；没勾的会明确拒绝。',
      render: 'robots',
      field: fieldOf(ROBOTS_KEY),
      stateText: `${allowedCount.value} / ${robotsCrawlers.value.length}`,
      stateTone: allowedCount.value > 0 ? 'ok' : 'warn'
    },
    {
      key: 'privacy',
      no: '05',
      title: labelOf('privacy_notice', '隐私告知'),
      desc: '站点页脚与表单下方展示的正文。',
      render: 'privacy',
      field: privacyField.value,
      stateText: '',
      stateTone: isFilled('privacy_notice') ? 'ok' : 'warn'
    },
    {
      key: 'locales',
      no: '06',
      title: '语言设置',
      desc: '默认语言决定根路径，其余语言带前缀。',
      render: 'locales',
      stateText: localeSettings.value ? `${localeDraftEnabled.value.length} 种` : '未读到',
      stateTone: localeSettings.value ? 'ok' : 'warn'
    },
    {
      key: 'appendix',
      no: '07',
      title: '索引与模板',
      desc: '逐页 SEO 与模板归页面搭建；这里只核对缺项。',
      render: 'appendix',
      stateText: seoState,
      stateTone: seoState ? 'warn' : 'ok'
    }
  ]
})

const activeKey = ref('summary')
const activeIndex = computed(() => steps.value.findIndex(step => step.key === activeKey.value))
const activeStep = computed(() => steps.value.find(step => step.key === activeKey.value) ?? null)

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
</script>

<style scoped lang="less">
/* 一屏一项：整页不滚，内容高了在 stage 的内容区里滚 */
.ss-page {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 120px);
  min-height: 480px;
}

.ss-initial {
  display: flex;
  justify-content: center;
  padding: var(--admin-space-5) 0;
}

.ss-head-actions {
  display: flex;
  align-items: center;
  gap: var(--admin-space-1);
}

/* 页头读数：五格已填几格；口径全文在悬浮提示里，不铺成一段常驻说明 */
.ss-readout {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--admin-border-soft);
  border-radius: 999px;
  background: var(--admin-surface);
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-caption);
  cursor: default;

  b {
    color: var(--admin-text-primary);
    font-variant-numeric: var(--admin-font-nums);
  }
}

.ss-readout__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--admin-success-text);
}

.ss-work {
  display: grid;
  grid-template-columns: 236px minmax(0, 1fr);
  gap: var(--admin-space-2);
  flex: 1;
  min-height: 0;
}

/* ── 左栏目录 ── */
.ss-rail {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);
}

.ss-rail__head {
  padding: var(--admin-space-2);
  border-bottom: 1px solid var(--admin-border-soft);
}

.ss-rail__site {
  font-size: var(--admin-font-size-dense);
  font-weight: 600;
  color: var(--admin-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ss-rail__sub {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--admin-space-1);
  margin-top: 4px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.ss-rail__count {
  color: var(--admin-primary);
}

.ss-rail__list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: var(--admin-space-1);
}

.ss-rail__item {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--admin-space-2);
  width: 100%;
  min-height: 40px;
  padding: var(--admin-space-2);
  border: 0;
  border-radius: var(--admin-radius-control);
  background: transparent;
  color: var(--admin-text-secondary);
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:hover {
    background: var(--admin-surface-subtle);
    color: var(--admin-text-primary);
  }

  &.is-active {
    background: var(--admin-primary-soft);
    color: var(--admin-text-primary);
  }
}

.ss-rail__no {
  font-size: var(--admin-font-size-caption);
  font-variant-numeric: var(--admin-font-nums);
  color: var(--admin-text-muted);
}

.ss-rail__item.is-active .ss-rail__no {
  color: var(--admin-primary);
}

.ss-rail__name {
  font-size: var(--admin-font-size-dense);
  font-weight: 600;
  line-height: 1.45;
  word-break: break-word;
}

.ss-rail__item.is-active .ss-rail__name {
  color: var(--admin-primary);
}

.ss-rail__state {
  font-size: var(--admin-font-size-caption);
  font-variant-numeric: var(--admin-font-nums);
  color: var(--admin-text-secondary);
}

.ss-rail__state.is-warn {
  color: var(--admin-burn-text);
}

.ss-rail__state.is-ok {
  color: var(--admin-success-text);
}

.ss-rail__foot {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: var(--admin-space-1) var(--admin-space-2);
  border-top: 1px solid var(--admin-border-soft);
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.ss-rail__row {
  display: flex;
  justify-content: space-between;
  gap: var(--admin-space-1);

  b {
    color: var(--admin-text-primary);
    font-variant-numeric: var(--admin-font-nums);
  }
}

/* 小圆点状态：只表示「这项有没有东西」，文字仍是后端那一份 */
.ss-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--admin-text-muted);

  &.is-ok {
    background: var(--admin-success-text);
  }

  &.is-warn {
    background: var(--admin-burn-text);
  }
}

/* ── 右侧一项一屏 ── */
.ss-stage {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--admin-surface);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-card);
  box-shadow: var(--admin-shadow-soft);
}

.ss-stage__head {
  padding: var(--admin-space-2);
  border-bottom: 1px solid var(--admin-border-soft);
}

.ss-stage__kicker {
  display: flex;
  align-items: center;
  gap: var(--admin-space-1);
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.ss-stage__no {
  color: var(--admin-primary);
  font-variant-numeric: var(--admin-font-nums);
}

.ss-stage__row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--admin-space-2);
  margin-top: 4px;
}

.ss-stage__names {
  min-width: 0;
}

.ss-stage__row h2 {
  margin: 0;
  font-size: var(--admin-font-size-title);
  font-weight: 600;
  line-height: 1.4;
  color: var(--admin-text-primary);
}

.ss-stage__desc {
  margin: 2px 0 0;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.ss-stage__body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: var(--admin-space-2);
  overflow-y: auto;
}

.ss-stage__body.is-fixed {
  overflow: hidden;
}

.ss-stage__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--admin-space-2);
  padding: var(--admin-space-1) var(--admin-space-2);
  border-top: 1px solid var(--admin-border-soft);
  background: var(--admin-surface-subtle);
}

.scope-hint {
  margin: 0;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-caption);
  line-height: 20px;
}

.ss-pager {
  display: flex;
  align-items: center;
  gap: var(--admin-space-1);
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.ss-pager__index {
  font-variant-numeric: var(--admin-font-nums);
  min-width: 40px;
  text-align: center;
}

/* ── 一项的通用零件 ── */
.ss-pane {
  display: flex;
  flex-direction: column;
  gap: var(--admin-space-2);
  min-width: 0;
}

.ss-read {
  padding: var(--admin-space-2);
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-control);
  background: var(--admin-surface-subtle);
}

.ss-read__text {
  margin: 0;
  max-height: 46vh;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font-size: var(--admin-font-size-body);
  line-height: 1.9;
  color: var(--admin-text-primary);
}

.ss-read__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: var(--admin-space-1);
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.ss-read__sep {
  color: var(--admin-text-muted);
}

.ss-compose {
  display: flex;
  flex-direction: column;
  gap: var(--admin-space-1);
}

.ss-actions {
  display: flex;
  align-items: center;
  gap: var(--admin-space-1);
}

.ss-actions--end {
  justify-content: flex-end;
}

.ss-dirty-hint {
  margin-right: auto;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

/* 空项 AI 起稿：依据核对 → 草稿预览 → 采用才保存 */
.ss-ai {
  display: flex;
  flex-direction: column;
  gap: var(--admin-space-1);
  padding: 12px var(--admin-space-2);
  border: 1px dashed var(--admin-primary-line);
  border-radius: var(--admin-radius-control);
  background: var(--admin-primary-soft);
}

.ss-ai__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--admin-space-2);
}

.ss-ai__intro {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ss-ai__title {
  font-size: var(--admin-font-size-dense);
  font-weight: 600;
  color: var(--admin-text-primary);
}

.ss-ai__note {
  margin: 0;
  font-size: var(--admin-font-size-caption);
  line-height: 1.6;
  color: var(--admin-text-secondary);
}

.ss-ai__blocked {
  margin: 0;
  font-size: var(--admin-font-size-caption);
  line-height: 1.6;
  color: var(--admin-burn-text);
}

.ss-ai__error {
  margin: 0;
  font-size: var(--admin-font-size-caption);
  line-height: 1.6;
  color: var(--admin-danger-text);
}

.ss-ai__panel,
.ss-ai__draft {
  display: flex;
  flex-direction: column;
  gap: var(--admin-space-1);
  overflow: hidden;
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-control);
  background: var(--admin-surface);
}

.ss-ai__basis {
  margin: 0;
  padding: 0 12px;
  overflow-y: auto;
  max-height: 220px;
  list-style: none;
}

.ss-ai__basis-row {
  display: flex;
  align-items: flex-start;
  gap: var(--admin-space-1);
  padding: 4px 0;
  border-bottom: 1px solid var(--admin-border-soft);
}

.ss-ai__basis-row:last-child {
  border-bottom: none;
}

.ss-ai__basis-row :deep(.ant-checkbox-wrapper) {
  align-items: flex-start;
  min-width: 0;
}

.ss-ai__basis-title {
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-primary);
  word-break: break-word;
}

.ss-ai__basis-meta {
  flex: none;
  margin-left: auto;
  padding-top: 1px;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.ss-ai__panel-actions {
  display: flex;
  align-items: center;
  gap: var(--admin-space-1);
  padding: 0 12px 12px;
}

.ss-ai__draft-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--admin-space-1);
  padding: var(--admin-space-1) 12px;
  border-bottom: 1px solid var(--admin-border-soft);
  background: var(--admin-table-header-bg);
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
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.ss-ai__draft-actions {
  display: flex;
  align-items: center;
  gap: var(--admin-space-1);
  padding: 0 12px 12px;
}

.ss-hint {
  margin: 0;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-caption);
  line-height: 1.6;
}

.ss-seg {
  display: inline-flex;
  align-self: flex-start;
  padding: 2px;
  border: 1px solid var(--admin-border-soft);
  border-radius: 999px;
  background: var(--admin-surface-subtle);
}

.ss-seg__btn {
  padding: 4px var(--admin-space-2);
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-caption);
  font: inherit;
  cursor: pointer;

  &.is-on {
    background: var(--admin-surface);
    color: var(--admin-primary);
    font-weight: 600;
    box-shadow: var(--admin-shadow-soft);
  }
}

/* ── 03 robots ── */
.ss-robots {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--admin-space-2);
  align-items: start;
}

.ss-robots--single {
  grid-template-columns: minmax(0, 1fr);
}

.ss-card {
  min-width: 0;
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-control);
  overflow: hidden;
}

.ss-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--admin-space-1);
  padding: var(--admin-space-1) 12px;
  border-bottom: 1px solid var(--admin-border-soft);
  background: var(--admin-table-header-bg);
}

.ss-card__title {
  font-size: var(--admin-font-size-caption);
  font-weight: 600;
  color: var(--admin-text-primary);
}

.ss-card__meta {
  font-size: var(--admin-font-size-caption);
  font-variant-numeric: var(--admin-font-nums);
  color: var(--admin-text-secondary);
}

.ss-card__body {
  padding: var(--admin-space-1) 12px;
}

.ss-crawlers {
  display: flex;
  flex-direction: column;
  gap: 6px;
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
  font-size: var(--admin-font-size-dense);
  line-height: 1.45;
  word-break: break-word;
}

.ss-crawler__ua {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  color: var(--admin-text-secondary);
  font-family: 'Courier New', Consolas, monospace;
  font-size: var(--admin-font-size-caption);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.ss-code {
  margin: 0;
  padding: 12px;
  max-height: 260px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-all;
  font-family: 'Courier New', Consolas, monospace;
  font-size: var(--admin-font-size-caption);
  line-height: 1.7;
  color: var(--admin-text-primary);
}

.ss-code--fill {
  flex: 1;
  min-height: 0;
  max-height: none;
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-control);
  background: var(--admin-surface-subtle);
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
  gap: var(--admin-space-2);
  padding: 12px var(--admin-space-2);
  border: 1px dashed var(--admin-border-soft);
  border-radius: var(--admin-radius-control);
  background: var(--admin-surface-subtle);
}

.ss-version__meta {
  display: flex;
  align-items: center;
  gap: var(--admin-space-1);
  flex: none;
}

.ss-version__label {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.ss-version__value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--admin-font-size-display);
  font-weight: 600;
  line-height: 1.2;
  color: var(--admin-text-primary);
}

.ss-version__input {
  flex: 1;
  min-width: 120px;
}

/* ── 05 语言 ── */
.ss-field {
  display: flex;
  align-items: center;
  gap: var(--admin-space-2);
}

.ss-field__label {
  width: 88px;
  flex: none;
  font-size: var(--admin-font-size-dense);
  color: var(--admin-text-primary);
}

.ss-field__select {
  width: 220px;
  max-width: 100%;
}

.ss-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--admin-space-1);
}

.ss-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 1px solid var(--admin-border-soft);
  border-radius: 999px;
  background: var(--admin-surface-subtle);
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-primary);
}

.ss-chip.is-default {
  border-color: var(--admin-primary-line);
  background: var(--admin-primary-soft);
}

.ss-chip__code {
  font-family: 'Courier New', Consolas, monospace;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.ss-chip__flag {
  font-weight: 600;
  color: var(--admin-primary);
}

.ss-chip__x {
  padding: 0 2px;
  border: 0;
  background: transparent;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-body);
  line-height: 1;
  cursor: pointer;

  &:hover {
    color: var(--admin-danger-text);
  }
}

.ss-chip--add {
  border-style: dashed;
  background: transparent;
  color: var(--admin-text-secondary);
  cursor: pointer;

  &:hover {
    border-color: var(--admin-primary-line);
    color: var(--admin-primary);
  }
}

.ss-route {
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-control);
  overflow: hidden;
}

.ss-route__row {
  display: flex;
  align-items: center;
  gap: var(--admin-space-2);
  padding: var(--admin-space-1) 12px;
  border-top: 1px solid var(--admin-border-soft);
  font-size: var(--admin-font-size-caption);
}

.ss-route__row code {
  min-width: 96px;
  color: var(--admin-text-primary);
  font-family: 'Courier New', Consolas, monospace;
}

.ss-route__label {
  flex: 1;
  min-width: 0;
  color: var(--admin-text-secondary);
}

/* ── 06 索引与模板 ── */
.ss-appendix {
  flex: 1;
  min-height: 0;
}

.ss-toolbar {
  display: flex;
  align-items: center;
  gap: var(--admin-space-2);
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.ss-toolbar__count,
.ss-toolbar__label {
  margin-right: auto;
  font-variant-numeric: var(--admin-font-nums);
}

.ss-toolbar__label {
  color: var(--admin-text-primary);
  font-weight: 600;
}

.ss-table {
  flex: 1;
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--admin-border-soft);
  border-radius: var(--admin-radius-control);
}

.ss-page-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ss-page-cell b {
  font-weight: 600;
  color: var(--admin-text-primary);
}

.ss-page-cell code {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
  word-break: break-all;
}

.ss-cell {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}

.ss-table__empty {
  padding: var(--admin-space-2) 0;
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-secondary);
}

.ss-template {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: var(--admin-space-1);
}

/* 只读标记：不是按钮的色块，只是让人一眼知道这一格不在本页改 */
.ss-tag {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border: 1px solid transparent;
  border-radius: 4px;
  font-size: var(--admin-font-size-caption);
  white-space: nowrap;
}

.ss-tag--ok {
  color: var(--admin-success-text);
  background: var(--admin-success-bg);
}

.ss-tag--danger {
  color: var(--admin-danger-text);
  background: var(--admin-fail-bg);
}

.ss-tag--muted {
  color: var(--admin-text-secondary);
  background: var(--admin-surface-subtle);
  border-color: var(--admin-border-soft);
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

  .ss-rail__item {
    grid-template-columns: 24px minmax(120px, 1fr) auto;
    min-width: 200px;
  }

  .ss-rail__foot {
    flex-direction: row;
    gap: var(--admin-space-2);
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
    gap: var(--admin-space-1);
  }

  .ss-stage__foot {
    flex-wrap: wrap;
  }
}
</style>
