# SPEC：中英双语站点（默认中文 + 英文切换）

> 范围：China Survival Guide（租户 1070 / 站点 1146 / `chinasurevivalguide.com`）先落地，平台能力按可复用到其他租户设计。
> 状态：待评审（本文只做差距盘点与方案，不含代码改动）。
> 日期：2026-11-17

---

## 1. 一句话结论

**后端目前只支持「单语站」，不支持「一个站、两种语言、线上切换」。**

数据层有半套底座：`site.default_locale / enabled_locales`、`article_version.locale`、`TranslationStep` 都存在；但**读口、门户渲染、导航/页面文案、SEO（canonical/hreflang/sitemap）、后台入口、发布门禁、生成链**没有一处按语言分流。实际运行结果是：

- 一个站只有一个默认语言，门户界面文案按它出（`portalCopy` 只有中/英两套）；
- 文章公开读**永远只出源语言那一行**，有译稿也不对外；
- `TranslationStep` 每轮生成都会执行，但**每次都空转**：没有任何调用方传 `targetLocales`，所以真实链路从未产出过译文；
- 当前站点 1146 的 135 篇文章内容是英文，但库里全部标成 `zh-CN`（源语言标记也是 `zh-CN`）。

所以：**要做「中文站 + 中英切换」，不是打开一个开关，而是一次跨数据模型、公开读链路、SEO、后台和生成链的改造。**

---

## 2. 现状盘点（代码级证据）

### 2.1 已经有的（可复用）

| 能力 | 现状 | 位置 |
|---|---|---|
| 站点语言字段 | `site.default_locale`、`site.enabled_locales` 已建列；修改时有「默认语言必须在启用语言里」校验 | `site/Site.java:32-33`、`site/SiteService.java:155-175` |
| 文章多语言行 | `article_version.locale` 已存在，一篇文章可以有多行不同语言 | `article/ArticleVersion.java:20`、迁移 `V1__phase1_core_schema.sql:146` |
| 源语言标记 | `article.source_locale` 已存在 | `article/Article.java:33` |
| 版本选择器 | `ArticleVersions.preferred/pick` 已集中了「对外算哪一行」的规则（当前只认源语言） | `article/ArticleVersions.java:36-63` |
| 翻译步骤骨架 | `TranslationStep` 已实现「调模型→插一条目标语言 version」 | `article/pipeline/steps/TranslationStep.java` |
| 门户界面文案 | 空态/翻页/评论等界面字已有中英两套，按 `shell.locale` 选 | `portal/copy.ts`、`portal/PortalPageShell.vue:49-51` |
| 内容校验器 | 8 段式校验的标题中英文都认（翻译成中文也能过校验） | `article/ArticleContentStandards.java:20-21,40` |
| 后台译稿查看/编辑 | 文章详情已有「语言档」区块，可读可改已有译稿 | `views/article/ArticleDetailView.vue:79-118` |
| 门户站点身份 | `?site=` / 域名解析、候选站预览令牌已稳定 | `portal/api/portalData.ts`、`site/SiteResolver.java` |

### 2.2 只有壳、没接上的（半成品）

| 能力 | 实际情况 | 位置 |
|---|---|---|
| `enabled_locales` | 只在保存站点时做「默认语言必须在启用语言里」校验；**读口、生成、门户没有一处消费它** | `site/SiteService.java:155-175` |
| `TranslationStep` | 读 `context.params.targetLocales`；**全仓没有任何地方写入这个参数**（前端也不传），步骤每次空转 | `TranslationStep.java:144-173`；`WorkspaceController.java:489`；前端 `targetLocales` 只出现在旧测试注释里 |
| 后台语言档 | 只能改**已经存在**的译稿；没有「新增一个语言版本」的接口（`/articles/{id}/versions` 只有 GET 和 PUT 已有 versionId） | `article/ArticleController.java:261,293` |
| 语言设置入口 | 只有超管的「站点清单」能改默认/启用语言；租户端的「站点设置」没有语言项 | 路由 `router/index.ts:1029-1033`（`requiresSuperAdmin`）；`geoseo/SiteInfoFields.java:21-34` 无语言字段 |
| 多语言建站 | 需求单的 `languages` 只取第一个当默认/启用；问卷注释明确「本期不做自动翻译」 | `siteproposal/SiteProposalOrchestrator.java:1525-1533`、`sitebrief/SiteBriefVocabulary.java:272-282` |

### 2.3 完全没有的（缺口）

| 能力 | 现状 |
|---|---|
| 公开读按语言取内容 | `PortalPublicController` 所有端点都没有 locale 参数；`PortalContentService.findArticle/articles` 始终 `ArticleVersions.pick`（源语言） |
| 页面/栏目多语言 | `portal_page`、`portal_page_version` 没有 locale 维度；标题、导航名、区块文案、页面 SEO 只有一份 |
| 企业信息多语言 | `portal_company_info` 单表单语；页脚/关于/联系方式只有一份 |
| 门户语言切换 | 没有切换组件；`SiteShell` 不返回 `enabledLocales`，前端不知道「能切哪些语言」 |
| 语言 URL | 路由只有 `/`、`/news/:slug`、`/p/:slug`；没有 `/en/**` 或 `?lang=` 的读法 |
| SEO 多语言 | 无 `hreflang`、无 `og:locale`、canonical 只有一个、sitemap 只有一套 URL；llms.txt 单语 |
| 按语言发布 | `article.status` 是整篇级；没有「这一语言已就绪/可发布」的状态与门禁 |
| 译文质检/安全 | `TranslationStep` 直接 `insert`，不经过 QualityCheck / ContentSafety / ArticleContentStandards |
| 翻译幂等 | `article_version` 只有普通索引 `(article_id, locale)`，不是唯一键；重跑会插重复行 |
| 翻译字段完整性 | 只翻了 `title/summary/contentMd`；`seoTitle/seoDescription/keywords/faqJson/schemaJson/llmsSummary/geoCitationSummary` 直接复制源语言 |
| 术语一致 | 需求文档写的 30 个核心术语表没有实现 |
| 留资表单中英 | 表单标签与 `InquiryBudgets` 档位只有中文，英文站也会显示中文 |
| 内部链接按语言 | `InternalLinkStep` 只写源语言行；译文里的链接不会带语言前缀 |

---

## 3. 关键数据事实（站点 1146）

以 2026-11-17 线上库实测：

```
site 1146: default_locale=en, enabled_locales=en
article_version (site 1146): locale=zh-CN, translation_status=source, 135 行
article (site 1146): 135 篇（published 77 篇），source_locale 全部 = zh-CN
```

说明两件事：

1. 当前站点的**内容语言是英文，但语言元数据全部标成中文**。这是历史生成链硬编码造成的（`SaveStep.java:228,257`、`ArticleController.java:143,149`）。
2. 如果现在把 `default_locale` 改成 `zh-CN`，门户界面会变中文，但文章仍然出这一行英文稿——「中文站」是假的；必须先把英文稿重新标成 `en`，再补中文版本。

---

## 4. 缺口清单（按优先级）

### P0：不做就无法上线「中文站 + 中英切换」

| 编号 | 缺口 | 影响 |
|---|---|---|
| P0-1 | 语言设置只有超管能改，租户看不到「启用英文」入口 | 客户自己开不了英文，每次都要平台介入 |
| P0-2 | `enabled_locales` 不参与任何读/生成逻辑 | 即使填了 `zh-CN,en` 也只是一行字符串 |
| P0-3 | 生成/手写文章的语言硬编码为 `zh-CN` | 语言元数据不可信，翻译方向与发布判断都会错 |
| P0-4 | 公开读没有 locale 维度，永远只出源语言 | 译稿永远上不了线，切换按钮没有内容可切 |
| P0-5 | 页面/栏目页没有多语言存储 | 导航、H1、按钮、栏目文案无法切换 |
| P0-6 | 企业信息没有多语言存储 | 页脚、关于我们、联系方式、版权仍是单语 |
| P0-7 | 门户没有语言切换组件，shell 不返回可用语言 | 访客无从切换 |
| P0-8 | URL 没有语言维度 | 两种语言无法在同一域名下共存，SEO 也无法配对 |
| P0-9 | 无 hreflang/canonical 配对，sitemap 单语 | 搜索引擎会把两套内容当重复或只收录一套 |
| P0-10 | 现有 1146 英文稿语言标记错误 | 不迁移就切默认语言，中文站会直接展示英文 |
| P0-11 | 翻译步骤不可达、字段不全、无质检、无幂等 | 就算接上读口，产出的译稿也不可信、不可重跑 |

### P1：上线后必须尽快补

| 编号 | 缺口 | 影响 |
|---|---|---|
| P1-1 | 后台不能手动新增语言版本/生成翻译 | 只能等整篇重新生成，运营不可控 |
| P1-2 | 没有「按语言就绪/发布」状态与门禁 | 一篇里英文未审、中文已审时会一起上线或一起挡住 |
| P1-3 | 没有批量翻译任务/成本预估/取消重试 | 135 篇翻译无法可控执行 |
| P1-4 | 案例/招聘/横幅/展示内容单语 | 英文站会出现中文案例卡片等残留 |
| P1-5 | 留资表单、预算档位、部分后端错误消息中文 | 英文站体验不完整 |
| P1-6 | 译文内链不带语言前缀 | 英文页点进中文文章 |
| P1-7 | 页面版本回滚没有语言维度 | 回滚英文页会把中文页一起回滚 |

### P2：体验与长期维护

| 编号 | 缺口 |
|---|---|
| P2-1 | 术语表（30 个核心词）未实现，翻译一致性无保障 |
| P2-2 | 本地化 slug（英文 URL 仍用中文 slug） |
| P2-3 | 第三语言扩展（ja/ko/es 等） |
| P2-4 | 翻译记忆/复用、人工校对工作流 |
| P2-5 | 日期、数字、货币按语言格式化 |

---

## 5. 方案对比

### 方案 A（推荐）：一个站点 + 语言维度内容

- 站点仍是一行 `site`，`default_locale=zh-CN`、`enabled_locales=zh-CN,en`。
- 文章沿用 `article_version.locale`；页面/企业信息新增翻译表；公开读统一带 locale。
- URL：默认语言不带前缀，英文用 `/en/**`（如 `/en/news/entry-visa`）。

优点：一份站点配置、一份导航、一份发布记录；SEO 能正确配对；内容只翻译一次；后续加第三语言只是加 locale 行。
缺点：需要改数据模型和读链路，工作量集中在前端路由、后端读口与后台。

### 方案 B：两种语言各建一个站点

- 一个 `site` 中文站，另一个 `site` 英文站；语言切换跳到另一套域名/子域。

优点：复用现有多站点能力，几乎不动数据模型。
缺点：导航、页面、栏目、企业信息、主题全部要维护两份；内容和发布状态双份漂移；同一个域名无法同时服务两种语言；hreflang 仍需另做；长期维护成本最高。

**结论：采用方案 A。** 方案 B 只适合「两种语言是两个独立品牌」的场景，不适合同一个站点的中英切换。

---

## 6. 目标设计（方案 A）

### 6.1 数据模型

1. **站点**
   - 沿用 `site.default_locale` / `site.enabled_locales`。
   - 约束：`default_locale` 必须在 `enabled_locales` 里；只允许受支持的语言码（首期 `zh-CN`、`en`）。
   - 新增读口返回 `enabledLocales`（见 6.3）。

2. **文章**
   - `article.source_locale` 改为真实源语言（生成时取 `site.default_locale`，不再硬编码）。
   - `article_version.locale` 保持；增加唯一约束 `(article_id, locale)`。
   - `translation_status` 词表扩展：`source / draft / translated / reviewed / failed`。
   - 新增 `content_hash`（可选）：同一源版本重复翻译时幂等更新，不插重复行。
   - slug 首期共用 `article.slug`（不做本地化 slug，列为 P2）。

3. **页面（页面即栏目）**
   - 新表 `portal_page_translation`：`id, tenant_id, site_id, page_id, locale, title, nav_title, layout_json, seo_title, seo_description, seo_keywords, status(draft/ready), translated_at`。
   - 页面身份仍归 `portal_page`：`slug / page_kind / nav_visible / nav_sort / status / version` 不按语言复制。
   - 版本：`portal_page_version` 增加 `locale`（或新增 `portal_page_translation_version`），唯一键 `(page_id, locale, version_no)`。
   - 默认语言那一份可以直接落 `portal_page` 现有字段，也可以统一落翻译表；**建议统一落翻译表**，读口只走一个来源，避免「中文看主表、英文看附表」两种真相。

4. **企业信息**
   - 新表 `portal_company_info_translation`：`company_id, locale, company_name, description, address, copyright, ...`；联系方式（电话/邮箱）可共用。

5. **其他门户内容（P1）**
   - `operation_case_translation`、`portal_job_translation`、横幅/展示内容同理。

6. **术语表（P2）**
   - `portal_glossary_term`：`tenant_id, site_id, source_term, locale, target_term`，翻译提示词强制注入。

### 6.2 公开读链路

统一入口：**每个公开请求都带「这一请求想看哪种语言」**。

- 首期用 query 参数 `locale`（由前端从 URL 前缀解析后附加）；后端不接受任意值，只接受 `enabled_locales` 内的码。
- 缺省 = `site.default_locale`。
- 响应统一带：
  - `locale`：这次实际出的语言（可能因回落不等于请求语言）；
  - `defaultLocale`；
  - `enabledLocales`（含显示名与切换 URL）；
  - `alternates`：这一内容的各语言地址（用于 switcher 与 hreflang）。
- 文章选择规则（新增 `ArticleVersions.forLocale(versions, requested, defaultLocale)`）：
  1. 精确匹配 `requested` 且 `translation_status` 在可发布集合内 → 用它；
  2. 否则回落到 `defaultLocale`；
  3. 再否则回落源语言；
  4. 一条都没有 → 404。
- 页面渲染：`PortalPageService.renderPublished(access, slug, locale)` 先把默认页面与 `portal_page_translation` 合并，再解析区块；导航、面包屑、页脚都读同一份合并结果。
- 企业信息、案例、招聘按照同一 `locale` 取翻译行；没有翻译行按默认语言回落。
- `PortalHeadService`、`PortalPageDocument`、`GeoSeoFilesRenderer` 都要接受 `locale`，保证 JSON、HTML 壳、sitemap、llms 同一份结果。

### 6.3 门户前端

1. **路由**
   - 默认语言（中文）：保持现有路径 `/`、`/news/:slug`、`/p/:slug`。
   - 英文：新增 `/en` 前缀路由（`/en`、`/en/news/:slug`、`/en/p/:slug`、`/en/about` 等）。
   - 不做 `?lang=` 作为主入口（可保留为调试参数）；SEO 只认路径前缀。
   - 统一 `localePath(path, locale)` 工具，替换各组件里手拼链接。

2. **语言切换器**
   - 放在 `SiteHeaderBlock` 右侧（导航栏内），显示「中文 / EN」。
   - URL 优先：切换就是跳到同一路径另一语言；
   - 目标语言没有这一页 → 显示默认语言内容并在页头提示「此页暂无英文版」，或直接隐藏该语言入口（由 `alternates` 驱动，推荐默认隐藏不可用项）；
   - 记忆偏好到 `localStorage`，但 URL 永远覆盖记忆。

3. **界面文案**
   - `portalCopy(locale)` 改为 `portalCopy(activeLocale)`；`applyDocumentLocale(activeLocale)`。
   - 新增留资表单、预算档位、错误提示等缺失的 copy key（中英各一套）。

4. **内容**
   - 列表/详情/上一篇/下一篇都按 `activeLocale` 请求；
   - 导航与页面文案来自后端合并后的翻译；
   - 日期按 `Intl.DateTimeFormat(activeLocale)`。

### 6.4 SEO / GEO

| 项 | 目标 |
|---|---|
| `<html lang>` | 按实际出内容的语言（现在只跟默认语言） |
| canonical | 每种语言各自一条，指向自己的语言 URL |
| hreflang | `zh-CN` ↔ `en` 成对出现；缺翻译时不输出该语言，避免 404/hreflang 断链 |
| `og:locale` / `og:locale:alternate` | 与 hreflang 同源 |
| sitemap.xml | 默认语言一套 URL + `/en` 一套；每条带 `xhtml:link rel="alternate" hreflang` |
| llms.txt / llms-full.txt | 默认语言一份；另出英文一份（`/en/llms.txt`），或主文件里标注语言分节（评审决定） |
| 404 | 请求语言没有内容时回落到默认语言，不要 404；页面本身不存在才 404 |

### 6.5 生成与翻译链

1. **生成语言**
   - `BuildPromptStep` 已按 `site.default_locale` 要求输出语言（`BuildPromptStep.java:120-134`），保留。
   - `SaveStep` / `ArticleController` 的 `sourceLocale` 改为 `site.default_locale`，`version.locale` 同步。

2. **翻译触发**
   - 生成完成后，`targetLocales = enabled_locales - 源语言`，由 `ArticleGenerationService` 组装进 `context.params`。
   - 翻译方向用真实源语言，不再写死「请将中文翻译为…」。

3. **翻译字段**
   必须翻：`title / summary / contentMd / seoTitle / seoDescription / keywords / llmsSummary / geoCitationSummary`。
   结构化字段：`faqJson` 与正文 FAQ 对齐后按语言重建；`schemaJson` 只翻人类可读字段，结构键不动。
   图片：复用同一批 `featuredMediaId` 与正文图片 URL，不重复生成。
   内链：按目标语言的 URL 规则重写。

4. **门禁**
   - 译文先过 `ContentSafety`（内容安全）；
   - 再过 `ArticleContentStandards`（8 段结构；中文/英文标题都认）；
   - 记录 `translation_status` 与失败原因；失败不落「可发布」状态。
   - 重跑按 `(article_id, locale)` 幂等更新。

5. **成本**
   - 沿用 `AiCallLogService` 留痕；批量任务给 token/费用预估，受 `TokenQuotaService` 配额约束。

### 6.6 后台（租户视角）

| 页面 | 改动 |
|---|---|
| 站点设置（租户，`portal/site-info`） | 增加「语言设置」：默认语言、启用语言；校验默认必须在启用内；提示改默认语言会改变生成语言与门户界面语言 |
| 文章详情 | 语言档已存在；新增「生成/重新翻译到 X」按钮、译稿状态、质量门禁结果、可编辑全部字段（含 SEO/FAQ） |
| 页面搭建 / 栏目页 | 增加语言 tab；每个语言一份标题/导航名/区块文案/页面 SEO；「翻译当前页」生成草稿供人工确认；版本历史按语言 |
| 企业信息 | 增加语言 tab（站名、简介、地址、版权等） |
| 批量翻译中心（P1） | 选内容 → 预估成本 → 排队 → 进度/失败原因 → 取消/重试 |
| 术语表（P2） | 维护核心词的中英对照，注入翻译提示词 |

> 权限：语言设置归 `portal:siteinfo:manage`（租户已有）；翻译动作归 `article:manage` / `portal:page:manage`；发布仍归 `site:publish`。不新建权限码。

---

## 7. 现有内容迁移（站点 1146）

> 目标：**先让语言元数据说真话，再补中文，最后切默认语言**；全程不改变现有英文 URL。

| 步骤 | 操作 | 验收 |
|---|---|---|
| 1 | 备份 `article`、`article_version`（按 site 1146） | 可回滚 |
| 2 | 把 1146 现有 135 条 version 的 `locale` 从 `zh-CN` 改为 `en`；`article.source_locale` 改为 `en`；`translation_status` 保持 `source` | 库里语言与内容一致；门户仍出英文 |
| 3 | 给 `article_version` 加唯一键 `(article_id, locale)`（先查重） | 迁移成功，无重复 |
| 4 | 先翻已发布的 77 篇（或全量 135 篇）为 `zh-CN`，生成 `translationStatus=translated`，过质检/安全 | 中文稿可读、可改；英文站不受影响 |
| 5 | 人工抽检/批量审中文稿 | 抽样通过；错误可单篇重译 |
| 6 | 站点改为 `default_locale=zh-CN`、`enabled_locales=zh-CN,en`；开语言切换 | `/` 出中文、`/en` 出英文 |
| 7 | 生成 canonical / hreflang / sitemap 并用爬虫工具核对 | 两套 URL 成对、无 404 |

> 第 4 步之前不要把默认语言切到中文，否则会短时间出现「中文界面 + 英文正文」。

---

## 8. 分阶段落地

| 阶段 | 内容 | 退出条件 |
|---|---|---|
| S0 决策 | 本文第 9 节全部拍板 | 决策记录写回本文 |
| S1 数据底座 | 唯一键、翻译表、语言元数据修正迁移、`enabled_locales` 真正生效 | 迁移脚本在测试库/生产副本跑通 |
| S2 读链路 | 公开读按 locale、页面/企业信息合并、shell 返回可用语言、`ArticleVersions.forLocale` | 接口级用例：同一 URL + 两种 locale 返回两套内容 |
| S3 前端 | `/en` 路由、语言切换器、`localePath`、copy 补全、日期格式 | 浏览器：`/` 与 `/en` 互切、链接不丢语言 |
| S4 SEO | canonical/hreflang/og/sitemap/llms | 爬虫视角验收；无重复 canonical |
| S5 后台 | 租户语言设置、文章翻译动作、页面语言 tab、企业信息语言 tab | 租户可自助开英文、可审译稿 |
| S6 内容迁移 | 1146 的 135 篇 | 抽样通过，切换默认语言 |
| S7 门禁与批量化 | 译文质检失败可见、批量任务、成本预估 | 失败可重试、可取消、有费用记录 |

---

## 9. 需要拍板的决策点（已拍板 2026-11-17）

> 客户答复：问题一「默认中文」；问题二「补中英翻译」；问题三「按你推荐的来」；问题四「全部都做」。

| 决策 | 结果 |
|---|---|
| 默认语言 | `zh-CN`，英文为第二语言 |
| 英文内容定位 | 现有英文稿保留为 `en` 源稿，补中文翻译；不按中文重写 |
| URL 方案 | 默认语言不带前缀；英文 `/en/**`；不做 `?lang=` 主入口 |
| 首期范围 | 全部做：文章、栏目页/页面、企业信息、案例、招聘、横幅/展示内容、门户 UI 与留资表单 |
| 发布策略 | 各语言各自就绪、各自可发布；缺译文回落到默认语言，不 404 |
| 翻译生产 | 生成后自动翻译 + 后台按需「翻译/重译」，先审后发 |
| 语言设置权限 | 租户管理员可改默认/启用语言（`portal:siteinfo:manage`） |
| 切换入口 | 页头右侧「中文 / EN」 |
| 缺失翻译的页面 | 回落到默认语言并在页面提示；语言入口由 `alternates` 决定显隐 |
| 第三语言 | 数据模型按 N 语言设计，首期只启用中英 |

---

## 10. 风险与注意事项

- **SEO 风险**：默认语言从 en 切到 zh，现有英文 URL 的首页/文章内容语言会变；必须在切换前完成英文 `/en` 映射与 hreflang，否则已收录页面会短期掉排名。建议切换时保留旧英文 URL 的 301 到 `/en` 对应页（需与决策 3 一起定）。
- **内容成本**：135 篇 × 翻译 + 质检是真实模型费用；建议先做 77 篇已发布，草稿按需翻译。
- **数据正确性**：不先把 `source_locale` 修正就直接翻译，会把英文当中文「翻译」成英文，产生同语言重复行。
- **门禁一致性**：译文不能绕过 `ContentSafety` / `ArticleContentStandards`，否则会出现「中文能发、英文不能发」或反向的双标。
- **缓存**：站点解析缓存按域名，语言不参与；文章生成缓存 key 要包含语言参数，避免切换后命中旧语言结果。
- **后台权限**：语言设置放进租户「站点设置」后，必须与 `portal:siteinfo:manage` 的后端注解一致，不能只藏菜单。

---

## 11. 验收清单（上线前逐条打勾）

- [ ] `/` 返回中文首页、中文导航、中文文章；`/en` 返回英文对应页。
- [ ] 页头语言切换保留当前路径；没有译稿的页面按第 9 节决策处理。
- [ ] 文章列表、详情、上一篇/下一篇、栏目筛选都按当前语言。
- [ ] 页面区块文案、导航名、页脚、企业信息按当前语言。
- [ ] 留资表单标签、预算档位按当前语言。
- [ ] `<html lang>`、canonical、hreflang、og:locale 成对且正确。
- [ ] sitemap 同时包含两种语言 URL，且带 alternate。
- [ ] 未发布/未翻译内容不对外；译文过安全与 8 段校验后才可发布。
- [ ] 租户管理员能自助修改默认/启用语言，越权账号不能。
- [ ] 1146 的 135 篇文章语言元数据与内容一致；中文稿抽样通过。
- [ ] 翻译可重跑且不产生重复行；失败可见、可重试。
- [ ] 回滚：页面/文章按语言回滚不影响另一语言。

---

## 12. 代码证据索引

- 站点语言字段：`src/main/java/com/chinaguide/backend/site/Site.java:32-33`
- 语言覆盖校验：`src/main/java/com/chinaguide/backend/site/SiteService.java:155-175`
- 源语言硬编码：`src/main/java/com/chinaguide/backend/article/pipeline/steps/SaveStep.java:228,257`、`src/main/java/com/chinaguide/backend/article/ArticleController.java:143,149`
- 翻译步骤：`src/main/java/com/chinaguide/backend/article/pipeline/steps/TranslationStep.java:37-95,144-173`
- 版本选择（只认源语言）：`src/main/java/com/chinaguide/backend/article/ArticleVersions.java:36-63`
- 公开读无语言参数：`src/main/java/com/chinaguide/backend/portal/PortalPublicController.java:82-115,174-207`
- 文章取数：`src/main/java/com/chinaguide/backend/portal/PortalContentService.java:113-142,150-178,688-690`
- 站点壳只回默认语言：`src/main/java/com/chinaguide/backend/portal/PortalContentService.java:85-106`、`src/main/java/com/chinaguide/backend/dto/PortalContentDTO.java:37-54`
- 页面模型无语言：`src/main/java/com/chinaguide/backend/portal/page/PortalPage.java:24-61`、`PortalPageVersion.java:14-22`
- 门户 copy 中英两套：`src/portal/copy.ts:179-199`
- 语言切换缺失：`src/portal/blocks/SiteHeaderBlock.vue`（只有导航，无语言入口）
- 路由无语言前缀：`src/router/index.ts:179-247`
- 后台语言设置仅超管：`src/router/index.ts:1029-1033`、`src/views/workspace/SitesView.vue:788-803`
- 文章语言档：`src/views/article/ArticleDetailView.vue:79-118`
- 建站只取主语言：`src/main/java/com/chinaguide/backend/siteproposal/SiteProposalOrchestrator.java:1525-1533`、`src/main/java/com/chinaguide/backend/sitebrief/SiteBriefVocabulary.java:272-282`
- 留资表单中文：`src/portal/blocks/InquiryFormBlock.vue:15-86`、`src/main/java/com/chinaguide/backend/portal/inquiry/InquiryBudgets.java:33-40`
- sitemap/llms 单语：`src/main/java/com/chinaguide/backend/geoseo/GeoSeoFilesRenderer.java:153-230`
- 需求文档原始口径（单语/二期多语言）：`docs/china-survival-guide/中国生存指南-需求文档.md:247-255,568`

---

## 13. 落地与迁移记录（2026-11-17）

### 13.1 后端

- 语言词表与 URL 口径：`PortalLocales`、`PortalUrls`（默认语言不带前缀，其余 `/{code}`）。
- 读口：`/api/portal/public/**` 全部接受可选 `locale`；文章版本按「目标语言 → 默认语言 → 最新」回落（`ArticleVersions.forLocale/pickAllForLocale`）。
- 翻译表：`V221__bilingual_portal.sql` 建 7 张表（页面 / 企业 / 案例 / 招聘 / 横幅 / 展示内容 / 术语表）。
- 翻译服务：`PortalTranslationService`、`PortalCopyTranslationService`（版式 JSON 只翻人读字符串）、`PortalLocaleOverlayService`（聚合数据按请求语言覆盖，含页脚链接）。
- 写口：`/api/portal/translations/{type}/{id}/translate`（page/company/case/job/banner/showcase）；文章 `POST /api/articles/{id}/translate`。
- 生成链：`BuildPromptStep`/`SaveStep` 按站点默认语言取源；`ArticleGenerationService` 把「启用语言 - 默认语言」写入 `targetLocales`，`TranslationStep` 真正执行翻译并复用内容安全与 8 段校验。
- 整篇翻译的 AI 预算单独一档：`app.ai.translation-chat-timeout-seconds`（默认 600s）。实测单篇 174–300s，通用 300s 会打穿；通用档不动。
- SEO：`PortalPageDocument` 输出 `og:locale`、hreflang（含 `x-default`）；`GeoSeoFilesRenderer` 的 sitemap 按语言输出 URL 与 `xhtml:link`。

### 13.2 前端

- 路由：默认语言无前缀；英文 `/en`、`/en/about`、`/en/news`、`/en/news/:idOrSlug` 等。
- 页头语言切换 `PortalLanguageSwitch`：保留 `?site=` 与预览令牌，默认语言回 `/`，英文回 `/en`。
- 留资表单、预算档位、成功/失败/必填提示按当前语言出中英两套。
- 后台：站点设置「语言设置」；文章详情「生成/重译启用语言」；页面编辑器「翻译此页」；企业信息、横幅、展示内容均有「翻译」入口。

### 13.3 站点 1146 数据迁移（China Survival Guide）

1. `V221` 只改语言标签：135 条 `article`/`article_version` 从 `zh-CN` 改正为 `en`（正文不动）。
2. 启用语言先改为 `zh-CN,en`（默认仍 `en`），通过翻译接口生成中文：
   - 页面 25/25（含首页、关于、服务、文章、联系与 12 个栏目页、8 个自定义页）；
   - 展示内容 22/22；
   - 已发布文章 77/77。
3. 一次性切换脚本 `E:\qoder\scratch\2026-11\csg-bilingual\swap-default-zh.sql`：把中文译文提升到原表，把英文原文存为 `locale='en'` 译文行，删除多余 `zh-CN` 译文行，`article.source_locale` 改 `zh-CN`，站点改为 `default_locale=zh-CN, enabled_locales=zh-CN,en`。
   - 该脚本依赖运行时生成的译文，未做成 Flyway 迁移（其余环境空库不会误切）。

### 13.4 验收结果

- 站点壳：默认 `zh-CN`，导航 `首页=>/`、`关于我们=>/about`；`locale=en` 时 `Home=>/en/`、`About Us=>/en/about`。
- 文章：中文 `/news/{slug}`、英文 `/en/news/{slug}`，`alternates` 两侧均 `available=true`。
- 页头：中文标题/描述、`og:locale=zh_CN`、`canonical=/about`、`hreflang` 含 `zh-CN/x-default/en`。
- sitemap（Host=chinasurevivalguide.com）：页面与文章均输出默认语言 + `/en` 两条，并带 `xhtml:link`。
- 浏览器：`/?site=brief-1690-a2-c2` 中文站 PASS；`/en/?site=brief-1690-a2-c2` 英文站 PASS（含语言切换与页脚英文链接）。
- 测试：后端全量回归 3827 条 0 失败 0 错误（第 13.6/13.7 节修复后再次全绿）；前端门户/后台/路由相关 vitest 982 条通过（首次全量因与后端回归并发导致 1 条 5s 超时，单文件重跑 35/35 通过）。

### 13.5 已知边界

- `pending_review` 5 篇没有 `verified_at`，翻译门禁按设计拒绝（未审稿不生成可发布译稿）；审核通过后再翻译即可。
- `offline` 36 篇与已删除内容不在前台展示，本次未翻译；重新上线时按需翻译。
- 站点 1146 的两条横幅 `del_flag='1'`（已删除且前台不展示），本次无横幅需要翻译。

### 13.6 中文站「残留英文」修复（第二轮，2026-11-17）

首轮切换后用户实测中文站仍有大量英文，扫描后定位到两类结构性根因：

1. **文章段落标题被提示词强制成英文**：`TranslationStep` 对中文目标也要求 TL;DR / Who this is for / Step by step 等英文 H2，77/77 篇中文稿都带着英文小标题。
   - 改为中文稿必须使用：太长不看、适用人群、分步骤、成本与时间、常见错误、常见问题、来源、最后核验（判据 `ArticleContentStandards` 早已同时认这套中文标题）。
   - 用 `{sourceLocale:'en', locale:'zh-CN'}` 重译全部 77 篇已发布文章；结果为 77/77 `translated`，`TL;DR` 残留 0 篇。
2. **企业简介是租户级、且取了别站那一行**：`portal_company_info` 有 `site_id`，但 `loadCompanyInfo` 只按 tenant 取，拿到的永远是站点 1132（占位站）的英文简介；站点切换默认语言后，中文站首页/关于页继续显示 `Practical, source-backed guides...`。
   - `PortalContentService`、`PortalAggregationService`、`PortalLocaleOverlayService` 统一改为「本站点行优先，其次租户级（site_id IS NULL）」。
   - `PortalLocaleOverlayService` 对企业资料不再跳过默认语言（企业资料是租户/site 级，不属于「原表 = 默认语言」那套）。
   - 为站点 1146 建站点级企业资料（中文简介、地址「北京，中国」），并补 `locale='en'` 译文（English intro、Beijing, China）。
3. **重译入口**：`POST /api/articles/{id}/translate` 支持可选 `{sourceLocale}`。默认语言切到中文后，「最近一版」是中文；不点名源语言会把中文再翻成英文。
4. **验收**：中文首页/关于/服务/文章/联系扫描后只剩品牌名、专有名词与邮箱/电话；中文文章页 H2 全部为中文（太长不看/适用人群/分步骤…），不含 `TL;DR` / `Step by step`。
5. **品牌名也按语言出**：中文站页头/首屏/页脚改为「中国生存指南」，英文站保持「China Survival Guide」；中文页面版式与 SEO 里的品牌串同步替换。
6. **最终审计（真实浏览器）**：首页 3 行、其他页面 0 行；3 行均为中文句子，只夹带 `ATM`、`CNY`、`Alipay / WeChat Pay`、邮箱等专有名词/标识，不存在整段英文。

### 13.7 语言纯度门禁与「不再复发」机制（2026-11-17）

**为什么首轮会漏**：首轮把「双语」验收成了「有一行对应语言的译文」，没有验收「这一行到底是不是目标语言」；而翻译是模型自由发挥，提示词又只约束字段、不约束语言风格。于是「状态=translated、正文整行英文」的稿子可以一路通过并上台。

已经落地的四道闸：

1. **译稿落库前**：`TranslationStep` 调 `LocaleTextQuality.problems(contentMd, locale)`。中文稿里出现「整行没有汉字、且有 ≥2 个英文单词」的段落（URL/邮箱/图片/品牌白名单除外）就落 `failed`，不冒充可发布译稿。
2. **门户短文案落库前**：页面/企业/案例/招聘/横幅/展示内容的翻译走 `PortalCopyTranslationService`，同一判据不通过就抛 `PORTAL_TRANSLATION_MIXED_LANGUAGE`，不写库。
3. **发布口**：`PublishExecutor` 对要发布的版本再跑同一条语言纯度判据，整行英文的中文版本直接拒绝发布，并给出具体行。
4. **翻译提示词按目标语言分风格**：
   - 中文：8 个 H2 固定中文标题；专有名词用中文名，不写拼音、不加英文括注；Sources 用 `[中文标题](URL)`，不贴裸 URL。
   - 英文：保持英文标题与英文正文。

**审计工具（每次改版/切语言必跑）**：

- `E:\qoder\scratch\2026-11\csg-bilingual\audit-zh.mjs`：走公开读口扫全部页面 + 全部已发布文章，报告「整行无汉字且有英文单词」的残留。
- `E:\qoder\scratch\2026-11\csg-bilingual\audit-dom.mjs`：用真实浏览器抓中文首页/栏目/文章/联系页的可见文本，按同一判据报告。
- 判定标准：除品牌名、产品/机构专有名词、邮箱/电话/URL 外，0 条整行英文。

**流程约束（后续新建/切换站点）**：

- 切默认语言前必须先做「目标语言内容就绪」：页面、企业资料、案例、招聘、横幅、展示内容、全部已发布文章都有目标语言版本，并通过上面的审计。
- 翻译后必须看审计结果，不看「translated 数量」。
- 新增可见文案的数据源（例如新的企业/站点字段）时，必须同时确认它是否有目标语言来源；没有就纳入翻译表或明确加入白名单，不能默认它「应该会自动翻」。

### 13.8 译文过期状态与发布前重译提示（2026-11-18）

**为什么需要**：13.7 的四道闸只保证「落库的译文是目标语言」，不保证「译文跟得上源稿」。源稿改完后不重译，旧译文仍然是目标语言、仍然能通过纯度闸，却会静默发布给访客。缺的不是校验，是「过期」这个状态本身和发布前的确认。

**过期判据（文章）**：`ArticleTranslationFreshness`

- 逐语言比较「同语言最新版 `updatedAt`」与「源语言最新版 `updatedAt`」，译文早于源稿 1 秒以上即 `stale`。
- `failed` 的版本不算 `present`（失败稿不是可发布译稿）；整档缺译文不算 `stale`——「缺」与「过期」是两种问题，不能混成一句提示。
- 入口：`GET /api/articles/{id}/translation-freshness`（`article:manage`），返回 `sourceLocale / staleLocales / staleLabels / entries`。

**过期判据（页面）**：`PortalPageController#pageFreshness`

- `portal_page.updated_at` 比该语言 `portal_page_translation.translated_at` 新 1 秒以上即 `stale`；`failed` 同样不算 `present`。
- 入口：`GET /api/portal/pages/{id}/translation-freshness`（`portal:page:manage`）。

**发布拦截（后端，缺一不允许发布）**：

- 文章：`PUT /api/articles/{id}/publish`、`POST /api/workspace/publish/{articleId}`、`POST /api/workspace/articles/batch-publish`（逐篇）。未确认时返回 `ARTICLE_TRANSLATIONS_STALE`，错误文案点名过期语言并给出 `confirmStaleTranslations=true`。
- 页面：`POST /api/portal/pages/{id}/publish`，未确认时返回 `PAGE_TRANSLATIONS_STALE`。
- 确认只是一次显式放行，不改变译文本身；发布后过期状态仍在，直到重译。

**界面（状态可见 + 发布前确认）**：

1. 文章详情：每个语言档带橙色「译文过期」标签，页面上方一条 warning 说清哪几种语言过期；`translateArticle` 成功后刷新状态。
2. 发布入口：文章详情、文章编辑、工作台单篇发布、工作台批量发布、发布中心单篇/定时发布，统一先调 `confirmStaleBeforePublish`。有过期时弹「仍然按旧译文发布 / 先去重译」，选后者直接中止并提示去重译。
3. 页面搭建器：动作条上方一条 warning（「页面译文已过期：English（en）」），`publish()` 前调 `confirmStalePageBeforePublish`，确认后才带 `confirmStaleTranslations=true`；「翻译此页」成功后刷新过期标记。
4. 读失败是错误：新鲜度读不到时暂停发布并报出 HTTP 原因，不静默当成「没有过期」。

**验收（2026-11-18）**：

- 文章 329 基线 `stale=0`；把 zh 版本 `updated_at` 改新后接口返回 `staleLocales=[en]`、`staleLabels=English（en）`；此时 `PUT /publish` 返回 `ARTICLE_TRANSLATIONS_STALE`；恢复数据后回到 0。
- 页面实测：7910 返回 `staleLabels=English（en）`；对仍过期的 7913 直接 `POST /publish` 被拒，返回 `PAGE_TRANSLATIONS_STALE` 与同一句提示。
- 数据对齐：13.6 的版式/品牌更新发生在译文生成之后，站点 1146 有 9 个页面（about/news/contact/disclaimer/updates/transport-trains/accommodation/health-medical/safety-emergencies）被新状态判为过期；2026-11-18 已逐页重译 en，复核 27 个页面 `stale=0`，抽查 `/en/contact` 为英文内容、`/contact` 为中文内容。
- 77 篇已发布文章的 en 版本 `updated_at` 已与 zh 版本对齐，初始无过期。
- `ArticleTranslationFreshnessTest` 4 例、`PortalPagePermissionGateTest` 4 例通过；后端全量回归 3831 条 0 失败 0 错误（2 跳过）；前端 `vue-tsc -b` 通过，全量 vitest 244 个文件 3108 条通过。

**已知边界**：

- 批量定时发布（发布中心批量排期）没有逐篇弹窗，只靠后端批量口逐篇拦截；定时到点后的自动发布不经过上述人工发布口，译文过期不会拦——后续应把同一判据接进 `PublishExecutor`/定时任务，否则「排期时确认过」会变成「到点后静默发旧译文」。
- 过期判定只看「源稿版本更新时间 vs 译文生成时间」，不比较内容差异：源稿改完又改回原文、或只改了标点，也会显示过期并需要一次确认（宁可多问一次，不可漏发一次）。

### 13.9 栏目页「页脚掉到中间」修复（2026-11-18）

**现象**：`/p/entry-visa` 及同批 11 个栏目页的版权页脚出现在正文中间，文章列表排在页脚之后。

**根因**：这 12 个页面的 `layout_json` 里 `news-list` 被追加到数组末尾，顺序成了 `faq-accordion → cta-band → site-footer → news-list`。页脚是页面壳而不是内容，排在正文中间就会被访客先看到。`portal_page_translation`（en）与最新 `portal_page_version` 快照里都是同一份错误顺序。

**修复**：
1. 数据：把 12 页的 `news-list` 移到 `cta-band` 之前，顺序改为 `… → faq-accordion → news-list → cta-band → site-footer`；同步修正 en 译文版式与最新版本快照。只调整数组顺序、不改任何文案，`updated_at` / `translated_at` 保持原值，因此译文不会因此被判过期。
2. 门禁：`LayoutValidator` 曾新增「有 `site-footer` 时必须是最后一个区块」；13.10 起升级为页面壳外置，壳区块不再进页面版式，这条顺序判据由「结构上不可能错」取代。`LayoutValidatorTest#footerMustBeLastBlock` 已相应退场，新增 `shellBlocksAreIgnoredByContentValidation` 与 `PageShellTest`。
3. 验收：`/p/entry-visa` 与 `/en/entry-visa` 的区块顺序均为 header → breadcrumb → page-hero → text-band → faq-accordion → news-list → cta-band → footer；真实浏览器按坐标复核页脚底边与文档底边对齐、页脚之后无元素；故意提交错误顺序被 400 拒绝；修复后全站无「页脚不在最后」的页面，站点 27 页译文 `stale=0`。

### 13.10 页面壳外置：从「校验顺序」升级为「结构上不可能错」（2026-11-18）

13.9 只是把页脚顺序拦住，根因仍在：页面壳和正文放在同一个可自由排序的数组里。13.10 按产品决定把页面壳从页面模型里彻底拿出去。

**模型**
- `portal_page.layout_json` 只装正文区块；页头、页脚、辅助条不再属于页面版式。
- 访客页与后台预览由 `PortalPageResolver` 统一拼成「页头 → 正文 → 页脚」；页头绑定 `companyInfo.name/logo`，页脚绑定 `companyInfo.copyright/footerLinks`，两者本来就是站点级数据源，改一次全站生效，并按当前语言由语言覆盖层出文案。
- 页面译文只翻正文；壳的本地化由现有覆盖层处理，不再需要每页存一份页头页脚译文。

**写入口**
- 新建页面、保存版式、版本回滚、保存/生成页面译文、骨架沉淀等路径统一先 `PageShell.strip`（只移壳，不改文案），再走原有校验。
- `LayoutValidator` 不再把壳区块当正文：不计数、不校验 props；参考站/历史模板带壳不会让整份方案失败。
- `BlockDefView` 新增 `shellBlock`，搭建器与需求单的区块库直接隐藏页头/页脚/辅助条；搭建器注明「页头页脚由站点统一渲染，不在区块序列里」。
- 访客渲染对历史数据做兜底：版式里若仍残留壳块会被过滤，再按固定顺序拼装，保证任何旧快照/旧数据都不会把页脚放回中间。

**数据迁移**
- 启动期幂等迁移 `PageShellMigrationRunner`：从 `portal_page`、`portal_page_translation`、`portal_page_version`、`portal_skeleton_page` 移除壳区块；显式保持 `updated_at` / `translated_at` 不变，因此不会把已有译文误判为过期。
- 迁移前已备份四张表；迁移后四张表残留壳区块计数均为 0。

**验收（2026-11-18）**
- `/p/entry-visa`（zh）与 `/en/entry-visa` 区块顺序均为 header → breadcrumb → page-hero → text-band → faq-accordion → news-list → cta-band → footer；中文页头为「中国生存指南」、英文为「China Survival Guide」，页脚链接按语言出 3 条。
- 站点 1146 的 27 个页面译文 `stale=0`（壳迁移没有改动翻译时间）。
- 后端全量回归 3836 条 0 失败 0 错误（2 跳过）；前端 `vue-tsc -b` 通过，全量 vitest 244 个文件 3108 条通过。

### 13.11 配图提示词按客户与文章接地（2026-11-19）

**现象**：生成的图片与客户行业、页面主题、文章内容都对不上，像通用图库图。

**根因**：
1. 文章封面/正文配图把「China survival guide + 中国街头/地铁/银行」写死在代码里：换一个客户（如口腔诊所）就与行业完全无关；同一客户内也只给文章标题/小节标题，图与正文主题对不上。
2. 建站候选页配图只用了行业大词 + 气质 + 候选侧重，没有品牌名、业务、目标读者、价值主张与本页文案；平台默认模板也只有这几格，模型只能画泛化行业图。

**修复**：
- 新增 `ImageGrounding`（文章流水线）：从站点绑定的需求单 → 站点档案读取品牌、行业、目标读者、业务、价值主张、内容范围与品牌色（只认 HEX，`ai` 哨兵值不进提示词）。
- 文章封面：提示词改为「这是谁家的什么业务 → 这篇文章具体讲什么（标题/摘要/关键词）→ 场景/构图约束」；删除中国场景清单与固定客户名，并明确要求「读者一眼能对上主题，不要泛化图库画面」。
- 文章正文配图：在「小节标题 + 文章标题」之外，追加这一节首段正文摘要（最多 180 字），场景由正文内容驱动；同样禁止泛化图库画面。
- 建站候选页：提示词变量新增 `brandName / businessScope / audienceNote / uvp / pageContext / brandPalette`；模板渲染后由代码追加一段「客户与本页上下文」（品牌、行业、业务、读者、价值主张、本页文案），即使模板被改窄也不会脱离主题。默认措辞同步带上客户业务与本页内容。
- 出图路径只有三处（文章封面/正文、建站候选页），全部覆盖；已有历史图片不会自动变化，重新生成/补图时走新提示词。

**验收**：
- `ArticleImagePromptTest`：用「小山口腔 + 种植牙文章」断言提示词含品牌/行业/摘要/小节正文，且不含 `China survival guide`/`metro station` 等旧硬编码。
- `ImageGroundingTest`：需求单字段与站点档案的取值优先级、`ai` 色值哨兵过滤。
- `SiteProposalImagePromptTest`：模板措辞仍原样进入供应商请求，且请求里追加了客户与本页上下文。
- 后端全量回归 3840 条 0 失败 0 错误（2 跳过）。

### 13.12 导航分组、站点名与离线页标题的语言收口（2026-11-19）

**现象**：中文站一级导航下拉仍露出 `Guides / Cities / About`；英文站 `/en` 导航 24 条平铺（分组失效）；中文站页头站名仍是 `China Survival Guide`；`/p/cases`、`/p/jobs` 的页面标题与 SEO 标题是英文。

**根因**：
1. 分组键当初直接拿英文单词 `Guides/Cities/About` 当显示名，前端把 `item.group` 原样画出来——「分组身份」与「显示语言」没有分开。
2. 英文导航地址是 `/en/...`，分组判据按 `/p/` 前缀匹配，不先剥语言前缀就一条都归不进组（现场英文 nav 24 条平铺）。
3. `siteShell.siteName` 只取 `site.name`，没有走当前语言的企业名。
4. 两个离线页（案例、招聘）的 `title` 与 `seo_title` 是建站时留下的英文。

**修复**：
- 分组只出稳定键 `guides / cities / about`；显示名 `groupLabel` 由 `PortalLocales` 按当前语言给（zh：指南 / 城市 / 关于；其余语言回落英文）。
- `groupNavItems` 先 `PortalUrls.stripLocalePrefix(url, locale)` 再判组，英文 `/en` 导航恢复三组。
- `siteShell.siteName` 优先当前语言企业名（企业译名 → 企业名 → 站点名）。
- 前端 `NavItem` 加 `groupLabel`，页头按 `item.groupLabel || group` 渲染；新增单测「中文站不露出 Guides/Cities/About」。
- 首包（`/p/{slug}/head`）的 JSON-LD 与 `og:site_name` 同步按语言：`SiteDocContext` 增加企业译名与显示名（译名 → 登记名 → 品牌名 → 站点名），`Organization.name/description`、`WebSite.name`、`og:site_name` 共用这一份。
- 企业资料取数改为「先认 `site_id` 绑定的那一行，没有才回落租户级」：此前 `peekInfo(tenantId)` 按租户取第一行，1146 拿到的是同租户另一站（1132）的英文登记名，导致中文首包仍是 `China Survival Guide`。
- 数据：`portal_page` 7912（`/p/cases`）→「案例展示 / 案例与参考资料 | 中国生存指南」；7915（`/p/jobs`）→「加入我们 / 加入我们 | 中国生存指南」。

**验收（2026-11-19）**：
- `GET /api/portal/public/nav`（Host=`chinasurevivalguide.com`）：24 条导航中 21 条归入三组，`groupLabel=关于 / 指南 / 城市`，其余单条保持一级。
- `GET /api/portal/public/nav?locale=en`：分组恢复，`/en/...` 路径正确归组，`groupLabel=About / Guides / Cities`。
- `GET /api/portal/public/site`：zh `siteName=中国生存指南`；en `China Survival Guide`。
- `GET /api/portal/public/p/entry-visa/head`：zh `og:site_name=中国生存指南`、`Organization.name=中国生存指南`、`description` 为中文；en 三项均为英文，`inLanguage` 分别是 `zh-CN` / `en`。
- 中文站 25 个已发布页标题全部含中文；`portal_page` 无纯英文标题。
- 后端相关测试（PortalContentService / PortalPublicController / PortalPageDocument / PortalHeadService / PortalDetailFirstPacket / BreadcrumbTrail / 企业资料 / 三条出图提示词）通过；前端导航单测 6 条通过，全量 vitest 244 个文件 3109 条通过，`vue-tsc` 通过。

**剩余边界（`audit-zh.mjs` 全量审计结果）**：
- 中文正文里的品牌名与工具名（`Alipay`、`WeChat Pay`、`Didi`、`eSIM`、`CNY` / `USD`）保留原文：它们是专有名词，不是未翻译文案。
- 首页联系邮箱仍是 `test@chinasurevivalguide.com`（建站占位值），属于站点资料而非语言问题，需运营在「企业信息」改真实邮箱。
- 文章级「纯英文行」命中全部是 `![](/uploads/…)` 图片 markdown，属于审计脚本误报。
- 栏目页 CTA 链接 `/news?category=…` 被脚本误判为英文行（脚本未排除带查询串的站内路径）。

### 13.13 定时/批量发布接入译文过期门禁（2026-11-19）

**现象**：人工单篇/批量发布有「译文过期先确认」的拦截，但定时发布到点执行、队列「立即发布」、日更自动发布都不经过人工点击——排期时确认过一次，到点后仍会把旧译文静默发出去。

**根因**：过期判据只写在控制器里（三个发布端点各写一遍），发布执行器 `PublishExecutor` 本身不知道译文新旧。任何绕过 HTTP 的路径（调度线程、日更）都天然漏掉。

**修复（平台级，不是这一次的租户数据）**：
- 新增 `PublishTranslationGate`：译文新鲜度的唯一判据，供发布执行器调用。
- `PublishExecutor` 的**每条路径**都过同一道闸：立即发布、入队、队列到点执行（`executeQueueItem`）、日更（`DailyOutputService` 调 `publishNow`）。默认严格，只有人工端点显式确认 `confirmStaleTranslations=true` 才走放行重载。
- 到点被拦时队列落 `validation_failed` 并写中文原因（「以下语言的译文已过期：…」），文章退回 `approved`，编辑重译后可重新排期；不会出现「排期时确认过、到点静默发旧稿」。
- 入队口（`PublishQueueController#create`）同样过闸，排期时就给原因，不等到点才失败。

**验收**：
- `PublishExecutorTest` 新增 3 条：定时到点遇过期译文不发布、确认后可按旧译文发布、未确认的立即发布被拦。
- 发布/队列/日更相关测试通过。

### 13.14 反向审计：英文站中文残留（2026-11-19）

**工具（可复用，换租户只改参数）**：`scripts/audit/audit-locale.mjs`

```bash
node scripts/audit/audit-locale.mjs --site=<站点 code> --locale=en
node scripts/audit/audit-locale.mjs --site=<站点 code> --locale=zh-CN --strict
```

- 自动按站点 code 取租户与页面/文章清单，逐页请求 `/api/portal/public/p/{slug}` 与 `/head`、逐篇请求 `/articles/{id}`。
- 判据：目标语言=en 时，汉字占比 ≥50% 记 `untranslated`、≥20% 且长度 ≥20 记 `mixed`；目标语言=zh 时，整行无汉字且 ≥3 个英文单词记 `untranslated`。
- 白名单：语言切换器的母语自称、品牌英文别名（`alternateName`）、内容自带 JSON-LD、URL/邮箱。
- `--strict` 有发现时退出码 1，可直接进 CI。

**本轮结果（站点 1146，英文档）**：初扫 25 页 + 77 篇，发现两类真实残留；修复后复扫 **页面 0 条、文章 0 条**；中文档同样 0/0。

1. **首页/新闻页文章列表的栏目名仍是中文**（「文化与礼仪」「长期生活」）。聚合只读 `portal_page.title`（默认语言），语言覆盖层只翻了文章标题/摘要，漏了栏目名。
   修复：`PortalLocaleOverlayService.overlayArticles` 按文章所属 `column_page_id` 取页面译文，覆盖 `NewsItem.category`；缺译文逐项回落。新增 `PortalLocaleOverlayServiceTest` 两条（有译名 → 英文、缺译名 → 回落中文）。
2. **英文首包 JSON-LD 地址是中文**（`streetAddress: 北京，中国`）。`postalAddress` 只读企业原表。
   修复：`PortalPageDocument.postalAddress(company, translation)` 优先企业译名地址/城市/省份，缺失再回落原表；`PortalPageDocumentTest` 断言英文首包 `streetAddress: Beijing, China`。

**验收接口**：
- `/api/portal/public/p/news?locale=en` 的 `news-list` 条目 `category=Culture & Etiquette / Emergency Toolkit …`。
- `/api/portal/public/p/about/head?locale=en` 的 JSON-LD 为 `{"@type":"PostalAddress","streetAddress":"Beijing, China"}`。
- `/api/portal/public/articles/{id}` 正文无中文残留（77 篇全扫）。

### 13.15 站点下拉只留「客户交付的那一套」（2026-11-19）

**现象**：一个客户只有一套站，但「栏目开通」的站点下拉列出 7 行：正式站 ×2、测试候选站、已归档候选 ×3、另一个客户的归档候选 ×1。

**根因**：
1. 内容管理类页面统一读 `GET /api/admin/sites`，那个口对超管回全平台所有站点——候选、归档、停用占位站全在。
2. 一次交付会在同一租户下留下「占位站 + 交付站」，两行都 `status=enabled`；只按状态筛还会剩两行同名站。
3. 上述两类口径散落在十几个页面里各自 `siteApi.list()`，没有一处统一收口。

**修复（平台级，换租户直接生效）**：
- 后端 `GET /api/admin/sites?scope=content`：只回对访客开放的正式站，并且「一家有转正交付站（`promoted_at`）时只留交付站」，占位站不再出现；判据与 `PrimarySitePicker` 同一口径。站点清单页（`SitesView`）仍走不带 scope 的全量口。
- 前端 `contentSitesOf` / `openSitesOf` 两个纯函数（`src/utils/portalSites.ts`）统一定义租户侧两种口径：
  - 内容维护类下拉（栏目开通、骨架套用、参考站、主题、巡检、引用探测、GEO、案例、上线检查）→ `contentSitesOf`（只留 primary）。
  - 页面搭建要能看「全部站点」的页面清单 → `openSitesOf`（只筛停用，不收敛 primary）。
- 租户侧页面（`PageBuilderView`、`ShowcaseManageView`、`PortalLaunchView`）同步改用上述口径，不再各自过滤。

**验收**：
- `SiteListStatusGateTest` 新增 3 条：候选/归档/停用不进内容清单；有交付站时占位站不出现；没交付记录的租户保留全部公开站。
- 前端新增 `utils/__tests__/portalSites.spec.ts` 4 条；受影响页面测试 10 个文件 150 条全绿；`vue-tsc` 通过。
- 站点 1146 所属租户的 `scope=content` 结果只剩交付站 `brief-1690-a2-c2`，`placeholder.chinasurevivalguide.com` 与 5 套候选/归档不再出现在下拉。

### 13.16 新建客户就能看出「中文站 / 英文站 / 中英双语」（2026-11-19）

**现象**：新建客户页没有任何语言选项，开出来的默认站一律是中文；平台上看不出哪个客户做中文、哪个做双语。

**修复**：
- 新建客户弹窗新增「站点语言方案」四个选项：中文站 / 英文站 / 中英双语（中文为主）/ 中英双语（英文为主），并写明含义（默认语言不带前缀、第二种语言多一条路径、文章自动翻译而页面需逐页翻译、建好后可在站点清单改）。
- 后端 `POST /admin/tenants` 接收 `defaultLocale / enabledLocales`，落到开通时自动创建的默认站；不传时保持历史口径中文站；默认语言若不在启用语言里会自动补到第一位。
- 站点清单新增「语言」列、栏目开通的站点下拉追加语言方案，三处读的是同一个 `localePlanLabel`（`src/utils/portalSites.ts`）。

**验收**：
- `TenantDefaultSiteStatusTest` 新增 3 条：双语方案落库、不传保持中文、漏默认语言自动补齐；租户相关测试全绿。
- 前端 `utils/__tests__/portalSites.spec.ts` 新增语言方案断言；站点清单/栏目开通/工作台相关 92 条测试通过；`vue-tsc` 通过。

**流程审查：从新建客户到内容发布，语言链路上的已知缺口（未在本轮修改，需产品拍板）**
1. **建站流水线仍是单语**：需求单 `languages` 是单选题（`SiteBriefService` 明确「本期只选一种，自动翻译不做」），`createCandidateSite` 落库时 `enabled_locales = 需求单主语言`。所以「新建客户选双语」只影响开通时的默认站；由需求单生成的候选站/交付站仍是单语，双语要在交付后到站点清单改。→ 建议：把语言方案设为租户级并在候选站创建时继承，或需求单增加「是否双语」。
2. **页面译文只能逐页翻译**：页面没有批量翻译口，启用第二种语言后 20+ 页要一页页点「翻译此页」；文章在生成时按 `enabled_locales` 自动翻译。→ 建议：增加「全站翻译/翻译所有缺失页」批量动作，并在启用语言时提示。
3. **发布门禁只拦「译文过期」，不拦「整档译文缺失」**：双语站可以把没有英文版本的页面/文章直接发布，英文 URL 会回落中文。→ 建议：发布前对每个启用语言校验 `present`，缺失即拒绝并给出去翻译的入口（与 13.13 的过期门禁同一形状）。
4. **切换默认语言/后补语言不会迁移存量内容**：默认语言决定 URL 前缀与 `hreflang` 基准，已发布内容的旧地址不会自动重定向。→ 建议：切换前弹确认并列出影响页数，必要时提供 301 映射。
5. **已就绪的部分**：语言切换器、`/en` 路径、hreflang 只输出有译文的语言、导航分组与站点名/JSON-LD 按语言、文章译文过期与定时发布门禁（13.12 / 13.13）。

### 13.17 多语言建站调研 + 语言链路三项补齐（2026-11-20）

**调研：国外建站工具怎么做多语言**（2026-11-20 查的官方文档）
- Webflow：主语言之外加 secondary locale；二级语言**继承主语言内容**，可 AI 翻译、逐元素/整页翻译；**每个 locale 有独立发布状态**，主语言发布不影响二级语言草稿；URL 默认 `/<locale>` 子目录。[Localization overview](https://help.webflow.com/hc/en-us/articles/33961240752147-Localization-overview)、[Translate your site content](https://help.webflow.com/hc/en-us/articles/53682881962643-Translate-your-site-content)
- Wix：默认用**子目录**（同域名共享权重）；支持「Auto-translate Site」一次性整站翻译，再逐页复核；默认访客语言可单独设置。[URL structure](https://support.wix.com/en/article/wix-multilingual-editing-your-multilingual-sites-url-structure)、[Auto-translating your site](https://support.wix.com/en/article/wix-multilingual-auto-translating-your-site)
- WPML（WordPress）：可设成「有译文用译文，没有则**回落默认语言**」；新内容可自动翻译，批量在 Translations Dashboard 处理。[Fallback untranslated content](https://wpml.org/documentation/translating-your-contents/displaying-untranslated-content-on-pages-in-secondary-languages/)
- Shopify Markets：每个市场可设默认语言；**切换商店默认语言会删除该语言现有译文**（需先导出）。[Localization and translation](https://help.shopify.com/en/manual/international/localization-and-translation)
- Squarespace：原生只支持单一域名下的语言版本；多语言子域（`es.example.com`）靠 Weglot，自动加 hreflang。[Multilingual with Weglot](https://support.squarespace.com/hc/en-us/articles/205809778-Creating-a-multilingual-site-with-Weglot)

**结论/取舍**：行业共识是「一套站点 + 主语言 + 二级语言 + 子目录 + 批量翻译」，二级语言缺内容通常回落主语言；发布控制要么按 locale 独立发布（Webflow），要么回落（WPML）。本项目取 Webflow 的「子目录 + 批量翻译」和 WPML 的「回落可用」，同时在**发布口要求显式确认**——不发「看起来是英文、其实是中文」的内容，但保留可操作的补译路径。

**本轮落地三项（对应 13.16 的第 1–3 条）**：
1. **候选站继承客户语言方案**：`createCandidateSite` 读同租户已有站（同需求单优先，其次开通时的默认站）的 `enabled_locales`，候选站 `default_locale = 需求单主语言`、`enabled_locales = 主语言 + 方案里的其它语言`。新建客户选的双语不再在建站流水线里丢掉。
2. **全站补译**：`POST /api/portal/translations/site/{siteId}/translate-missing` 逐页翻已发布页面缺的第二语言；一次最多 25 页，返回 `translated/failed/skipped/remaining`。站点清单双语站行新增「翻译缺失页」按钮（二次确认，剩多少再点一次）。
3. **缺整档译文的发布门禁**：文章 `PublishTranslationGate.missingError` + 页面 `PAGE_TRANSLATIONS_MISSING`。第二语言没有可用版本时拒绝发布（不可用 `confirmStaleTranslations` 绕过；演示页保有例外），报错里直接给出补译入口。

**验收**：
- 后端 `PublishExecutorTest` 新增「缺译文即使用过期确认也拦住」通过；建站流水线测试通过。
- 前端 `vue-tsc` 通过；站点清单 / 语言方案 45 条测试通过。

### 13.18 切换默认语言时的 URL 迁移（2026-11-20）

**问题**（对应 13.16 第 4 条的「建议：切换前弹确认，必要时提供 301 映射」）：
- 前端只会认 `/en`：`resolvePortalLocale`、`slugOfPath`、语言切换器、页头 logo 都按 `/en` 硬判断。把默认语言从中文换成英文后，中文地址变成 `/zh-cn/**`，路由里没有这条 → 中文用户打开旧前缀地址或点语言切换直接 404/错拼。
- 后端 HTML 壳只注册了无前缀路径，免鉴权白名单也只登记无前缀；即使补了壳路由，`/en`、`/zh-cn` 仍会在 JWT 过滤器拿 401，默认语言的旧前缀地址根本走不到 301，非默认语言的首包也拿不到 meta。
- 保存站点时不区分「改默认语言」与普通保存，没有确认；`SiteResolver` 缓存只在状态变化时清理，改语言后同一进程仍可能读到旧默认语言。

**规则**（与 `PortalUrls.localePrefix` / `PortalLocales.defaultLocale` 同一口径）：
- 默认语言不带前缀；其余启用语言带 `/{canonical}`（`zh-CN → zh-cn`，`en → en`）。
- 无前缀地址是默认语言的规范地址；双语及以上站点在访客带明确语言依据时按访问者语言 302 到对应前缀（规则见下文「按访问者语言猜测」）；猜不中或猜中默认语言时仍展示默认语言。
- **默认语言却带前缀的地址**（旧 `/zh-cn/**` 或旧 `/en/**`）→ 301 到无前缀规范地址，query 原样保留；中文 slug 的 Location 仍是编码档（取 `rawPath`，避免 `URI.create` 遇非 ASCII 抛错变 500）。
- 保存时默认语言变更必须显式 `confirmLocaleSwitch=true`，否则报 `SITE_DEFAULT_LOCALE_SWITCH_UNCONFIRMED` 并说明迁移结果。

**落地**：
- 前端新增 `src/portal/localePath.ts`：唯一语言前缀词表 `PORTAL_LOCALE_PREFIXES`、`splitPortalLocale`（只认词表前缀，避免 `/news` 误判）、`withPortalLocale`、`redirectOffDefaultLocalePrefix`。`slugOfPath`、`resolvePortalLocale`、语言切换器、页头 logo 全部改读它。
- 路由由 `enPortalRoutes` 扩为 `localizedPortalRoutes`（`:lang(PORTAL_LOCALE_ROUTE_PARAM)` 动态段），覆盖首页、内置栏目、`/p/:slug`、文章与案例详情；`PortalPageShell` / `PortalDynamicPage` 拿到站点壳后调用 `redirectOffDefaultLocalePrefix(defaultLocale)` 做客户端兜底规范化。
- 后端 `PortalLocales.URL_PREFIXES` 成为唯一前缀词表；`PortalShellRoutes` 按它注册前缀路由，并在**可见性判断之前**对「默认语言却带前缀」返回 301（`PortalUrls.stripLocalePrefix` + 原 query）；`PublicPaths` 从同一份壳清单派生前缀白名单（`/en`、`/zh-cn/p`、`/en/news`…），否则 401 会挡在 301 之前。
- `SiteService.update` 重载 `confirmLocaleSwitch`；`localeSignature`（默认语言 canonical + 启用语言规范排序）变化时 `siteResolver.evictAll()`，不只盯状态。`SiteController` 接收 `?confirmLocaleSwitch=true`。
- 站点清单保存时若默认语言变化，`Modal.confirm` 说明「无前缀展示新默认语言 / 原默认语言迁到 `/{旧canonical}` / 旧前缀地址 301」，确认后才带参保存（`siteApi.update(id, data, { confirmLocaleSwitch })`）。

**验收**：
- 前端：`src/portal/__tests__` 28 文件 268 条、工作台与 API 66 文件 745 条全绿；`vue-tsc --noEmit` 通过。
- 后端：`PortalShellRoutesTest` 新增 3 条（默认语言前缀 301 且保留 query、中文 slug 的 Location 为编码档、非默认语言前缀照常 200）；`PublicPathsTest` / `SiteShellVisibilityTest` 随前缀白名单与 3 参 `PortalHeadService` 桩更新后全绿；站点/发布/页面/租户 15 个测试类全绿。
- 真实 HTTP（dev + 壳开启，站点 1146 默认 zh-CN，切换后还原）：
  - `/zh-cn/about?site=…` → `301 Location: /about?site=…`；`/en/about` → 200。
  - 切默认语言为 en 后：公开 `/api/portal/public/site` 立即返回 `defaultLocale=en`；`/en/about` → 301、`/zh-cn/about` → 200。
  - 还原 zh-CN 后：`/en/about` → 200、`/zh-cn/about` → 301。
  - 默认语言为 en 的站点 1132：`/en?site=…` → `301 Location: /?site=…`。

**按访问者语言猜测（2026-11-20 追加）**

目标：同一个无前缀链接分享给不同语言的人时，各自看到自己语言的版本，而不是永远默认语言。

规则（后端壳与纯 SPA 托管同一套）：
- 只对**站点启用了两种及以上语言**的门户 HTML 请求生效；单语站一律不猜。
- 只对**无前缀地址**生效；已带语言前缀的地址（`/en/...`、`/zh-cn/...`）是访客明确打开的，不再按浏览器语言改道。
- 依据优先级：**手动切换留下的 cookie `portal_locale`** > `Accept-Language`（按 q 值降序、支持 `de-AT → de` 主语言回退）。
- 猜中非默认语言 → **302 Found** 到 `/{canonical}{原路径}{?原 query}`，并带 `Vary: Accept-Language, Cookie`；猜中默认语言或没有依据 → 照常出默认语言的壳。
- 用 302（不是 301）：这是「这个人这次想看什么」，不是地址永久搬家。不做 UA 嗅探，所以**没有 `Accept-Language` 的爬虫不会被跳走**，默认语言的无前缀地址照旧可被收录。
- 语言切换器在原有点击行为上额外写入 `portal_locale`（有效期一年，`path=/`、`SameSite=Lax`）；选默认语言也写，表示「别再替我猜」。

落地：
- 后端 `PortalLocalePreference`（`site` 包）：cookie 优先、`Accept-Language` q 值排序与主语言回退；猜不到/单语站返回 null。
- `PortalShellRoutes.respond` 在默认语言旧前缀 301 之后、可见性判断之前做偏好 302；根路径 `/` 跳到 `/{canonical}` 而不是 `/{canonical}/`。
- 前端 `localePath.ts` 新增 `PORTAL_LOCALE_COOKIE`、`rememberLocalePreference`、`readLocalePreference`、`preferredLocale`、`applyPortalLocaleRedirect`；`PortalPageShell` / `PortalDynamicPage` 在拿到站点壳后调用后者（纯 SPA 托管时的等价实现，无 302 状态码）；`PortalLanguageSwitch` 点击时写偏好。

验证：
- 后端 `PortalLocalePreferenceTest` 8 条：单语不猜、浏览器命中、首选默认不跳、q 值排序、区域回退、cookie 优先、无依据不猜、头部解析排序。
- `PortalShellRoutesTest` 新增 4 条：双语站无前缀按浏览器语言 302（保留 query + Vary）、偏好 cookie 优先、带前缀不再改道、单语站不跳；壳/白名单/可见性测试全绿。
- 前端 `locale-path.spec.ts` 12 条通过；`src/portal/__tests__` 28 文件 274 条全绿；`vue-tsc` 通过。
- 真实 HTTP（dev + 壳开启，站点 1146 默认 zh-CN、启用 zh-CN,en）：`Accept-Language: en-US` 请求 `/about?site=…` → `302 Location: /en/about?site=…` 且 `Vary: Accept-Language, Cookie`；带 `portal_locale=zh-CN` 的同一请求 → 200；不带 `Accept-Language` → 200；`/en/about` 带 `Accept-Language: zh-CN` → 200。

**限制（保留在说明里）**：
- 无前缀地址在双语站上会被浏览器语言带跳一次：链接分享给不同语言的人时，对方看到的是自己语言的版本；想固定看默认语言可用语言切换器（写入偏好 cookie 后不再猜）。
- 301（旧默认语言前缀）与 302（偏好猜测）只在开启 HTML 壳（`app.portal.shell.enabled=true`）时由后端发出；纯 SPA 托管由前端 `applyPortalLocaleRedirect` 做同一套客户端规范化（不产生状态码）。
- 未生成 301 映射表：旧前缀地址靠规则实时换算，不需要逐条落库；但如果将来允许「一次性换域名 + 换语言」，仍需单独评估。
- 偏好猜测不记忆「这次猜的结果」：未手动切换过的访客每次打开无前缀地址都按当前浏览器语言重新猜；这是有意为之，避免一次语言环境变化被 cookie 永久锁死（手动切换的那一次才写 cookie）。

### 13.19 埋点覆盖第二语言与页面首包（2026-11-20）

**问题**（审计实测）：
- 非默认语言的页面埋点被静默丢弃：后端路径白名单只认无前缀地址，`/en/about`、`/zh-cn/news/278` 接口回 ok 但零落库；连带英文文章卡片浏览量恒为 0（`articleUrlVariants` 只有无前缀两档）。
- 「AI 抓取」只含 SEO 文件与门户公开 API：壳开启时后端真的经手门户 HTML 首包，但采集清单没包含页面路径，模型读文章页不算。

**规则 / 落地**：
- `PortalTrackingService` 按 `PortalLocales.URL_PREFIXES` 剥前缀后过白名单，**落库保留原始地址**（报表可按语言分看）；`pageType` / `articleId` 按去前缀后的路径判。
- `PortalUrls.articleUrlVariants` 增加各语言前缀档；报表与文章卡片同源归并，「英文页被看了几次」不再只在报表出现、卡片写 0。
- `BotTrafficFilter` 在壳开启时纳入门户 HTML 路径（无前缀 + 各语言前缀同一批，内置页来自 `BuiltInPages`），新增 `page-fetch` 事件；**只记 2xx**——默认语言旧前缀的 301、不存在页的 404 都不算「读到了」。
- 访问统计页文案与 `AnalyticsController` 口径同步：「SEO 文件 / 门户接口 / 页面首包」三类各报各的，仍不与真人 pageview 相加。
- 壳关闭（SPA 由 Vite/静态站/网关托管）时不采页面请求：后端看不到，记下来就是假数据。

**验收**：
- 后端：`PortalTrackingServiceTest` 新增 3 条（前缀埋点保留原地址、前缀不放宽白名单、页面首包记 `page-fetch`）；`BotTrafficFilterTest` 新增 4 条（采集范围、壳开关、非 GET 与非门户路径、只记 2xx）；`PortalUrlsTest` / `ArticleViewCountReadSideTest` 各新增 1 条；含统计/壳/发布相关 12 个测试类全绿。
- 前端 analytics 相关 7 条通过；`vue-tsc` 通过。
- 真实 HTTP（dev + 壳开启，租户 1070）：
  - 上报 `/en/about`、`/zh-cn/news/278`、`/en/jobs` → 报表三条都在，pageType 分别 `about` / `article` / `jobs`；
  - GPTBot 请求 `/en/services` → 200，bot 报表 `ai-crawler` 新增 `/en/services (services)`；
  - GPTBot 请求 `/zh-cn/about` → 301，**未记录**（只记 2xx）。
- 验证后已恢复 dev 默认（壳关闭）。

**限制**：
- 壳关闭时页面级爬虫抓取仍为 0：这是部署结构决定的（请求根本不经过后端），要么开启壳，要么在网关/静态站日志侧另做采集，不能在这里编一个数。
- `page_view_log` 的 `page_url` 没有站点维度：同一租户下两个站若有同名 slug，按地址归并会混在一起。这是既有口径，本次未改；租户隔离仍成立。

### 13.20 存量 GEO 字段补齐 + 可抓取性体检首次实测（2026-11-20）

**问题**（审计实测）：
- GEO 增强只挂在生成流水线（`GeoEnhanceStep`），存量文章没有机会再补；体检实测 `schema_coverage = 2/77`（约 3%），GEO 看板 `aiCitability = 20%`。
- 可抓取性体检从没跑过（六项都是「未跑过」），GEO 引用探测 0 轮、战役 0 轮。

**落地**：
- `GeoSeoEnhanceService.backfillMissingSchema(tenantId, siteId, limit)`：只从已有 summary/contentMd 生成 schema / FAQ / llmsSummary / citationSummary，**一次模型都不调**；只补 `schema_json` 为空的行，已有值不覆盖；`translationStatus=failed` 跳过；**不盖 `updated_at`**（避免全站「最后更新」集体变成今天）。
- `POST /api/geoseo/crawlability/backfill-schema?siteId=&limit=`，挂 `seo:audit:run`（平台侧动作，租户只读点不动），返回 `scanned/updated/skipped/remaining`。
- 可抓取性体检页新增「补齐结构化数据」按钮（`seo:audit:run` 才可用）：确认框写明不调模型不花配额、只补空值，补完自动再跑一次体检；有剩余可再点一次。

**验收**：
- 后端 `GeoSeoEnhanceBackfillTest` 3 条（补空行/跳过失败译稿/无租户拒写）+ 体检相关测试全绿；前端 `views/geoseo/__tests__` 43 条通过，`vue-tsc` 通过。
- 真实执行（租户 1070、站点 1146）：`backfill = {scanned:150, updated:150, skipped:0, remaining:0}`。
- 补后重跑体检：`schema_coverage = 77/77（约 100%）PASS`，其余五项仍是 `PASS ×4 / FAIL ×1（SSR 首包，壳未开）/ WARN ×0`；GEO 看板 `aiCitability 97 / schemaCompleteness 97 / metaCompleteness 100 / contentQuality 100`。
- 引用探测真跑（2026-11-21，用户授权测试不计成本）：probeId=2 `done`，6 次调用 0 失败；1 次回答提到品牌，产出 1 条命中（站点 `China Survival Guide`）。`/api/portal/citations/summary` = `probeCount 1 / callCount 6 / citedCallCount 1 / citedTargets 1 / coveredTargets 103`。实际 token `376 + 26,973`（预估 4,560 只是下界）。
- GEO 诊断首个真实轮次：品牌档案 id=2；自建可判定题 id=14（核心词 `China Survival Guide`）；计划 id=2、轮次 id=2 `SUCCEEDED`，1 次提问 + 1 次判定，提及率 `1/1`，机会清单 1 条。
- 壳开启后再跑体检：SSR 首包由 `FAIL` → `WARN`（「这一层在跑，但只注入 head，正文仍由浏览器渲染」），其余五项 `PASS`。
- 发现（未改）：探测过程中 `TenantUsageService` 打出 `Tenant 1070 exceeded api_call limit: 125/50`，但只告警、不阻断。套餐的 api_call 额度目前是提示/告警口径，不参与停用；是否改成硬闸是产品决定，本轮未动。

**限制 / 待确认**：
- SSR 正文级首包仍是 WARN/FAIL：壳只注入 `<head>` 的 meta，正文仍由 SPA 渲染；Spec-F Q12 明确挂着，本轮没有假装修好。
- 引用探测预估是下界：6 次调用实际 27,349 tokens（预估 4,560）；上线按真实账单看，不要把预估当上限。
- 套餐 `api_call` 超额只告警不阻断（上一条发现）。

