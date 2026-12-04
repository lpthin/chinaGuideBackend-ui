# SPEC-门户首包正文快照（Prerendered Body Fragment）

| 项 | 内容 |
| --- | --- |
| 版本 | v1.0（评审稿） |
| 日期 | 2026-11-21 |
| 产品负责人 | 待定 |
| 关联 Spec | Spec-F Q12（SSR 首包长期挂着项）、Spec §13.3-2（首包 meta）、SPEC-中英双语站点改造 13.20（可抓取性体检） |
| 状态 | 待评审，未排期 |

---

## 0. 一句话

在**发布时**把页面正文渲染成一段可直接阅读的 HTML 片段存起来；访客和爬虫请求时，后端把这份片段连同现有 `<head>` 一起套进当前的 `index.html` 返回。目标是让 AI 引擎/搜索引擎在**第一个字节**里就读到正文，而不是等浏览器执行 JS。

---

## 1. 背景与问题

### 1.1 现状

门户是 SPA：`dist/index.html` 的 body 只有一个 `<div id="app"></div>`，正文由 Vue 在浏览器里渲染。

后端已有第一层补丁 `PortalShellRoutes`（`app.portal.shell.enabled=true` 时生效）：

- 读 `index.html`；
- 用 `PortalHeadService` 算出 title/description/canonical/hreflang/JSON-LD；
- 用 `PortalPageDocument.inject` 把这段 meta 插进 `<head>`；
- body 原样返回（还是空的 `#app`）。

### 1.2 问题（已验证）

- 可抓取性体检 `ssr_first_packet` 实测：壳开启时是 **WARN**——「服务端出 HTML 的这一层在跑，但它注入的是 `<head>` 里那份 meta，正文仍由浏览器渲染」；壳关闭时是 **FAIL**。
- 2026-11-20 的真实 curl 验证：首包 HTML 里有 title/description/canonical/JSON-LD，**没有文章正文**。
- AI 爬虫（GPTBot / ClaudeBot / PerplexityBot 等）普遍不执行 JS，或只读首包。结果：`sitemap.xml`/`llms.txt` 告诉引擎「这里有一篇讲签证的文章」，抓过去只读到一句描述，**正文对引擎不存在**。
- 这也是「品牌引用数长期为 0」的两个原因之一（另一个是引用探测从未运行，已于 2026-11-21 补跑）。

### 1.3 机会

页面正文本来就在服务端算好了：`PortalPageService.renderPublished` 产出 `RenderedPage`（区块 + 已解析的数据），文章的 `contentMd` 也在 `article_version` 里。**内容并不是拿不到，只是没有在发布时固化成 HTML**。

---

## 2. 目标与成功指标

### 2.1 业务目标

1. 让 AI 引擎/搜索引擎在首包读到可引用的正文，提升被提及与被引用的概率。
2. 让无 JS 环境（部分爬虫、部分低端设备、隐私模式）也能读完整页。
3. 为「下一个租户」提供可复制的平台能力：新站发布即拥有首包正文，不靠人工补。

### 2.2 成功指标

> 当前没有生产环境，只有测试环境。所以退出标准以**测试环境可验证的事实**为准；
> 「搜索引擎收录 / 引用趋势」属于上线后观察项，不作为本期验收门槛。

**测试环境验收（本期退出标准）**

| 指标 | 定义 | 目标 |
| --- | --- | --- |
| 首包正文覆盖率 | 已发布页面/文章中「有有效正文快照」的比例 | ≥ 95% |
| 快照命中率 | 门户 HTML 请求中命中有效快照的比例 | ≥ 90%（不含候选/预览） |
| 可抓取性体检 | `ssr_first_packet` 项 | 从 WARN/FAIL → PASS |
| AI 抓取页面首包 | `page_view_log` 中 `event_type=page-fetch` 的 AI 爬虫请求 | 模拟 GPTBot 抓页面能稳定记录 |
| 生成失败率 | 发布时快照生成失败 / 总发布数 | < 1%，且可一键重建 |
| 无 JS 可读 | 禁用 JS 打开页面 | 标题、正文、列表、链接可读 |

**上线后观察（不设本期门槛）**：搜索引擎收录、AI 引用提及率、真实爬虫流量。引用量受模型、题库、竞争环境影响，本 Spec **不承诺**「做了就涨引用」；只承诺「引擎读得到正文」这一事实。

### 2.3 非目标

- 不做运行时 SSR（不在每个请求里跑 Vue 渲染）。
- 不追求首包与 SPA 的**像素级一致**；只要求「内容完整、可读、语义正确」。
- 不改变现有 SPA 的交互、路由、埋点、语言切换逻辑。
- 不为候选站/归档站生成或公开快照。
- 不做按 UA 分流的「给爬虫看 A、给人看 B」（避免 cloaking）。
- 不在本期做客户端 hydration 对齐（SPA 挂载直接替换 `#app` 内容即可）。

---

## 3. 用户与场景

| 角色 | 场景 | 期望 |
| --- | --- | --- |
| AI 引擎/搜索引擎 | 抓取 `/`、`/p/x`、`/news/x` 首包 | 第一包就能读到标题、正文段落、FAQ、内链 |
| 无 JS 访客 | 网络差/脚本被拦/隐私模式 | 至少能读正文，不是空白页 |
| 普通访客 | 正常浏览器 | 先看到正文，JS 起来后进入正常 SPA 体验，不应卡顿或闪烁严重 |
| 租户运营 | 发布/改稿 | 发布成功即代表线上首包已更新；不需要额外按钮 |
| 平台运营 | 体检/排障 | 能看到覆盖率、缺失清单、失败原因，并能一键重建 |
| 下一个租户 | 开通新站 | 默认继承这套能力，不需要重新开发 |

---

## 4. 产品方案

### 4.1 核心设计：发布时生成「正文片段」，请求时套当前壳

```text
发布动作
  ├─ 现有发布校验（SEO/译文/可见性不变）
  ├─ 生成 headFragment（已有 PortalHeadService）
  ├─ 生成 bodyFragment（新：RenderedPage / contentMd → 语义 HTML）
  └─ 存 portal_render_snapshot（site + locale + path + 两个片段 + 版本哈希）

门户 HTML 请求（壳开启）
  ├─ 按 Host/预览令牌解析站点
  ├─ 按 path + locale 查快照
  ├─ 命中且未过期 → 读当前 index.html，注入 headFragment，把 bodyFragment 放进 <div id="app">
  ├─ 未命中/过期 → 退回今天的行为（只注入 head），记 miss 指标
  └─ 返回同一份 HTML 给所有访客（不做 UA 分流）
```

### 4.2 为什么存「片段」而不是整页 HTML

- `dist/index.html` 的 JS/CSS 文件名带哈希，每次前端发版都会变；存整页 HTML 会在发版后引用旧资源、整站坏掉。
- 只存 head/body 片段，请求时套**当前**的 `index.html`：发版不需要重建快照，资源永远是最新的。
- 片段是纯内容，天然与资源版本解耦，重建成本也低。

### 4.3 为什么不做运行时 SSR

| 方案 | 优点 | 代价 | 结论 |
| --- | --- | --- | --- |
| 运行时 SSR | 永远最新 | 每请求渲染、缓存、多租户数据隔离、hydration 全部重做 | 不做 |
| 发布时整页快照 | 简单 | 发版后资源哈希失效，需全站重建 | 不做 |
| **发布时片段 + 请求时套壳** | 内容固化、资源不失效、请求便宜 | 需要一套与前端区块语义一致的渲染器 | **采用** |
| body 内塞纯文本降级 | 最省 | 重复内容、闪烁、样式差 | 只作为兜底，不作为主方案 |

### 4.4 首包内容契约（同一份 HTML 给所有人）

`bodyFragment` 至少包含：

1. 一个 `<h1>`（页面标题；文章用文章标题）。
2. 正文段落：页面区块里的标题/描述/富文本；文章 `contentMd` 渲染后的标题、段落、列表、引用、代码块。
3. 内链：导航、面包屑、相关文章/案例链接（来自现有 `RenderedPage`/`PortalContentService`）。
4. 图片：`<img>` 带 `alt`；懒加载图仍给 `src` 或可读的 `data-src`。
5. FAQ：页面/文章的问答（`faq_json` 已有内容）以可读 Q&A 形式出现。
6. 联系信息与表单字段的**可读标签**（表单控件可保留，但必须有文字说明）。

`bodyFragment` 不允许包含：

- 任何 `<script>`、事件处理属性（`onclick` 等）；
- 未经转义的用户/模型文本（全部走 HTML 转义）；
- 其他租户的数据（渲染时只读当前站点 + 当前语言）；
- 预览令牌或后台地址。

> 同一份 HTML 给所有访客，是刻意设计：避免 cloaking，也避免「人看到 A、爬虫看到 B」的第二套真相。SPA 挂载时会替换 `#app` 里的预渲染内容。

---

## 5. 功能需求

### FR-01 发布时生成快照（页面模型）

- 触发：`PortalPageService.publish(id)` 成功提交后（同一事务内或事务提交后同步执行）。
- 内容：对该页的**每个启用语言**生成一份 bodyFragment + headFragment；默认语言路径不带前缀。
- 规则：发布失败不生成；生成失败不回滚发布，但必须落 `snapshot_status=error` 与原因，线上继续用上一份有效快照或退回只 head。
- 验收：发布 `/about` 后 5 秒内，`curl /about` 首包出现 `<h1>关于我们</h1>`。

### FR-02 发布时生成快照（文章）

- 触发：文章发布（`PublishExecutor` 的 dynamic-portal 驱动 / 定时发布）成功。
- 内容：`article_version.contentMd` → 安全 HTML（标题、段落、列表、链接、图片 alt、FAQ）。
- 多语言：源语言与已生成译稿各一份；没有译文的语言不生成，保持 404/回落逻辑不变。
- 验收：发布一篇带 3 个 `##` 小标题的文章后，首包能看到 3 个小标题与首段正文。

### FR-03 发布时生成快照（案例）

- 触发：案例发布/更新。
- 内容：案例标题、简介、正文（若有）、图片 alt、相关链接。
- 验收：`/cases/{id}` 首包有案例标题与正文首段。

### FR-04 列表页与首页的快照联动

- 首页、`/news`、`/cases`、栏目页会聚合最新内容；文章/案例发布必须**级联重建**这些页的快照。
- 级联集合由**页面布局**决定，不写死数量：
  1. 固定包含首页、`/news`、`/cases`；
  2. 扫描本站 `portal_page.layout_json`，凡是含 `newsList` / `caseGrid` / `caseList` / `relatedContent` 区块的已发布页，一并重建；
  3. 单次发布级联上限 **20 页**；超出的页标记 `stale`，由「重建本站快照」或下一次全量重建补上，体检页可见。
- 规则：级联失败不回滚发布；失败页标 `error` 并在体检页显示。
- 验收：发布新文章后，`/` 与 `/news` 首包列表出现该文章标题（无需等定时任务）；含 newsList 的自定义页也同步更新。

### FR-05 站点级变更触发重建

| 变更 | 是否重建 | 范围 |
| --- | --- | --- |
| 页面发布/下线/删除 | 是 | 该页 |
| 文章/案例发布/下线 | 是 | 该条 + 首页/列表页 |
| 企业信息/导航/联系方式变更 | 是 | 全站页面 + 文章/案例模板外壳（如生成时含公司信息） |
| 切换默认语言/启用的语言 | 是 | 全站全部语言 |
| 主题变更 | 否（请求时注入主题变量） | — |
| 前端发版（资源哈希变化） | 否 | — |

### FR-06 请求命中与过期

- 命中条件：`site_id + locale + path` 精确匹配，且 `content_hash` 与当前发布版本一致。
- 过期（`stale`）：内容已变但新快照没生成成功 → 请求时**不使用**过期正文，退回只 head，并记 miss（避免「正文是旧版本」）。
- 无快照：退回现状（只 head），不影响现有访问。
- 验收：改稿但重建失败时，首包不会出现旧正文；体检页显示该页 `stale`。

### FR-07 安全与隔离

- 只对 `status=enabled` 的站点生成和命中；候选/归档/停用站不生成。
- 带有效预览令牌的请求**不命中公开快照**（预览仍走 SPA + JSON，避免把候选内容固化到公开面）。
- 所有文本必须 HTML 转义；**Markdown 中的原始 HTML 一律禁用**（2026-11-21 拍板）：遇到标签按纯文本转义展示或直接剔除，不执行、不解析。
- 快照表按 `tenant_id + site_id` 隔离，任何查询不得跨租户。

### FR-08 可观测性与运营入口

在「可抓取性体检」页新增：

- 首包正文覆盖率（已发布内容中有有效快照的比例）；
- 缺失清单（按路径列出 `missing/stale/error`，最多 50 条 + 总数）；
- 「重建本站快照」按钮（平台侧 `seo:audit:run`，只对已上线站）；
- 重建结果：`scanned/updated/failed/remaining`。
- 体检 `ssr_first_packet` 判据升级：壳在跑且**命中有效正文快照**才算 PASS；只 head = WARN；壳关 = FAIL。

### FR-09 开关与灰度

- 新开关 `app.portal.snapshot.enabled`（默认 `false`），与 `app.portal.shell.enabled` 独立：
  - 壳关 + 快照开：无意义，启动时告警；
  - 壳开 + 快照关：现状（只 head）；
  - 两者都开：目标态。
- 支持按站点灰度：先站点 1146，再全量。

### FR-10 重建与一致性

- 提供 `POST /api/portal/render-snapshots/site/{siteId}/rebuild`（平台权限），可指定 `locale`、`path`、`limit`。
- 重建幂等：同一版本重复执行不产生重复行；`content_hash` 不变则跳过。
- 发布写入与重建并发时，以最新发布版本为准（乐观锁/版本号）。

---

## 6. 数据与状态设计

### 6.1 表 `portal_render_snapshot`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| id | bigint PK | — |
| tenant_id | bigint | 隔离必填 |
| site_id | bigint | 站点 |
| locale | varchar(16) | 原样语言码（`zh-CN`/`en`） |
| path | varchar(512) | 对外路径（默认语言无前缀） |
| content_type | varchar(16) | page/article/case/list |
| content_id | bigint | 页面/文章/案例 id |
| content_hash | varchar(64) | 正文+head 来源字段的哈希，判过期 |
| head_fragment | mediumtext | 已有 PortalHeadService 输出 |
| body_fragment | mediumtext | 新：语义 HTML |
| status | varchar(16) | ok/missing/stale/error |
| error_message | varchar(512) | 生成失败原因 |
| size_bytes | int | body 片段大小 |
| generated_at | datetime | — |
| updated_at | datetime | — |

唯一键：`(site_id, locale, path)`。

### 6.2 快照状态机

```text
missing ──发布成功──> ok ──内容变更──> stale ──重建成功──> ok
   │                    │                 │
   └──发布失败/无内容──> error <──生成异常─┘
```

- `ok` 才可命中；`stale`/`error`/`missing` 一律退回只 head。

### 6.3 片段与资源的关系

- 不存整页 HTML，不存 JS/CSS 地址；
- 请求时读当前 `index.html`，注入 `head_fragment`，把 `body_fragment` 放进 `#app`；
- 前端发版只改资源，不影响快照。

---

## 7. 关键流程

### 7.1 发布

1. 现有发布校验（SEO、译文、可见性）不变；
2. 发布事务成功；
3. 计算 `content_hash`；
4. 渲染 head + body；
5. 写入/覆盖快照 `status=ok`；
6. 触发级联（首页/列表页）；
7. 任一步失败：发布不回滚，快照标 `error`，记日志与指标。

### 7.2 请求（壳开启）

1. 解析站点（域名 / 预览令牌 / `?site=`）；
2. 校验站点对公众开放；带预览令牌 → 不命中快照；
3. 解析语言前缀，得到 `locale + path`；
4. 查 `(site, locale, path)`；
5. `status=ok` 且 hash 匹配 → 组装 `index.html + head + body`；
6. 否则 → 当前只 head 行为，响应头记 `X-Snapshot: miss`（便于排障）；
7. 响应缓存：`CDN-Cache-Control: no-store` 或按站点配置，先在灰度期禁用共享缓存。

### 7.3 重建

1. 平台在体检页点「重建」；
2. 后端按站点/语言/路径枚举已发布内容；
3. 逐条渲染并 upsert；
4. 返回四个数；
5. 页面自动刷新覆盖率行。

### 7.4 失败回退

- 快照查询异常：捕获后走只 head，不能让门户 500。
- 渲染超时：单页 3 秒上限，超时标 error，继续下一页。
- 片段体积超过 200KB：仍可存储，但记 `oversize` 告警并在体检页提示。

---

## 8. 接口与页面

### 8.1 后端接口（平台侧）

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/portal/render-snapshots/site/{siteId}` | `seo:audit:view` | 覆盖率 + 缺失清单（只读） |
| POST | `/api/portal/render-snapshots/site/{siteId}/rebuild` | `seo:audit:run` | 重建；参数 `locale/path/limit` |
| GET | `/api/portal/render-snapshots/site/{siteId}/status` | `seo:audit:view` | 单页状态（排障） |

### 8.2 请求侧行为

- 仍由 `PortalShellRoutes` 输出 HTML，不新增对外 URL。
- 响应头新增 `X-Portal-Snapshot: hit|miss|stale`，便于 curl 与排障（不暴露内容）。

### 8.3 运营页面

在「可抓取性体检」页：

- 新增一行「首包正文覆盖率」与六个原项并列/独立卡片；
- 缺失清单表（路径、类型、语言、状态、原因、最后成功时间）；
- 「重建本站快照」按钮 + 二次确认（说明不含 AI 调用、不花配额）；
- 重建后自动刷新体检结果。

---

## 9. 验收标准

### 9.1 功能验收（GWT）

1. **Given** 站点已上线、壳与快照开关均打开 **When** 发布 `/about` **Then** `curl -s /about` 的首包出现 `<h1>` 与该页正文，且 `X-Portal-Snapshot: hit`。
2. **Given** 一篇文章有 3 个 `##` 小标题 **When** 发布 **Then** 首包出现 3 个小标题和每段首句，`ssr_first_packet` 体检为 PASS。
3. **Given** 发布新文章 **When** 打开 `/` **Then** 首页首包列表出现新文章标题。
4. **Given** 改稿后重建失败 **When** 打开文章页 **Then** 首包不出现旧正文，响应头 `X-Portal-Snapshot: stale`，体检页显示 stale。
5. **Given** 候选站或带预览令牌 **When** 打开页面 **Then** 不命中公开快照，预览内容仍可用。
6. **Given** 壳关闭 **When** 打开任意门户路径 **Then** 行为与今天一致（只 head/或 404），不因新功能报错。
7. **Given** 前端重新发版 **When** 打开旧页面 **Then** 首包正文仍正常，资源引用指向新哈希。
8. **Given** 站点切换默认语言 **When** 重建 **Then** 每个语言一份快照，旧前缀地址仍 301 到新规范地址。

### 9.2 安全检查

- 正文中不含 `<script>`、事件属性、`javascript:` 链接；
- Markdown 中的原始 HTML 一律不执行、不解析（按纯文本转义或剔除）；
- 跨租户数据不出现在片段里；
- 片段拼接后 HTML 结构合法（无未闭合标签，`</head>` 前不出现 body 内容）。

### 9.3 性能验收

- 首包响应 p95 增加 ≤ 50ms（片段是查库 + 字符串拼接，不做渲染）。
- 单页快照生成 p95 ≤ 500ms（页面模型）；文章 ≤ 1s（Markdown 渲染）。
- 快照表单站行数 ≤ 页面数 × 语言数；支持 10 万行不影响查询。

### 9.4 回归

- 现有 `PortalShellRoutesTest`、`PortalPageDocumentTest`、`SiteShellVisibilityTest`、`PublicPathsTest` 全绿；
- 门户前端 `src/portal/__tests__` 全绿（SPA 行为不变）；
- 真实浏览器：JS 正常时先显示正文，随后 SPA 接管，交互/语言切换/埋点不受影响。

---

## 10. 埋点与指标

| 指标 | 来源 | 用途 |
| --- | --- | --- |
| 快照覆盖率 | 快照表/已发布内容表 | 体检页展示、发布健康度 |
| 快照命中率 | 响应头/访问日志 | 判断是否真的在用 |
| 生成失败率/耗时 | 发布日志 + 指标表 | 排障 |
| `page-fetch` AI 抓取 | page_view_log（13.19 已实现） | 观察引擎是否开始读正文 |
| 引用提及率 | 品牌引用探测 | 观察 GEO 效果（非承诺） |

---

## 11. 分期与里程碑

### Phase 0：技术验证（1 个迭代）

- 选 3 个代表区块（hero / about-rich / textBand）+ 1 篇文章，做「语义 HTML 渲染」原型；
- 与前端组件做**文本一致性**比对（不比对像素）：同一份 props，渲染出的标题/段落文字必须一致；
- 产出渲染器契约与测试夹具。

### Phase 1：页面模型（MVP）

- 首页、内置页、`/p/{slug}`；
- 发布时生成 + 请求命中 + 体检页覆盖率 + 重建按钮；
- 只对站点 1146 灰度。
- **退出标准（测试环境即可判定）**：站点 1146 已发布页面覆盖率 ≥ 95%、无 `error/stale` 残留、`ssr_first_packet` 体检 PASS、`curl` 首包断言通过、无 JS 可读。

### Phase 2：文章与案例

- `contentMd` → HTML（标题/段落/列表/链接/FAQ/图片 alt）；
- 首页/列表页级联重建（D3 的确定性集合）；
- 全测试站打开。
- **退出标准**：全部测试站已发布内容覆盖率 ≥ 95%；发布新文章后首页/列表首包 ≤ 5 秒内出现新标题；无 `error` 残留。

### Phase 3：多语言与运营闭环

- 每语言一份快照、切换默认语言重建；
- 覆盖率看板、缺失清单运营闭环；
- **上线后观察**：搜索引擎收录、AI 引用趋势、真实爬虫 `page-fetch` 数据；再决定是否把 `ssr_first_packet` 变成发布硬门禁。

---

## 12. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| 两套渲染器（Vue vs 后端）漂移 | 首包内容与页面不一致 | Phase 0 建立「文本一致性」契约测试；渲染器只取区块 props 的文本字段，不复制交互 |
| 首页/列表页级联失败 | 首页正文旧 | 发布后异步重试 + 体检页 stale 可见 + 一键重建 |
| 文章 Markdown 含原始 HTML | XSS | 一律禁用原始 HTML，按纯文本转义或剔除（已拍板） |
| 快照体积过大 | 首包变慢 | 单页 200KB 上限 + 告警；超限只保留正文摘要与关键段落 |
| 发布变慢 | 运营体验 | 页面同步生成（轻量）；文章生成放发布事务后，失败不回滚发布 |
| 发版资源哈希 | 旧快照引用旧 JS | 不存整页 HTML，只存片段（本 Spec 核心设计） |
| 两套内容引发 SEO 重复 | 收录异常 | 首包与 SPA 是同一份内容；canonical 已统一；禁止 UA 分流 |
| 预览/候选站泄漏 | 未交付方案被收录 | 不为候选站生成；带预览令牌不命中 |
| 缓存误命中他人语言 | 语言错乱 | 灰度期禁用共享缓存/CDN；响应带明确语言标记 |

---

## 13. 决策记录与剩余待定

### 13.1 已拍板（2026-11-21）

| 编号 | 决策 | 说明 |
| --- | --- | --- |
| D1 | **渲染器：纯 Java 语义渲染器** | 不引入 Node 运行时；只读 `RenderedPage` 区块 props 的文本字段，输出语义 HTML；用「文本一致性」契约测试对齐前端 Vue 组件，不复制交互与像素样式 |
| D2 | **Markdown 原始 HTML：一律禁用** | 不执行、不解析；按纯文本转义或剔除；需要富文本时走区块/结构化字段，不靠内嵌 HTML |
| D3 | **首页级联范围：按布局扫描的确定性集合** | 首页 + `/news` + `/cases` + 含 `newsList/caseGrid/caseList/relatedContent` 的已发布页；单次上限 20 页，超出标 `stale` 由全量重建补 |
| D4 | **无 JS 样式：只做可读基线** | 标题/正文/列表/链接/图片 alt/FAQ 可读即可；不做完整主题复刻，不追求与 SPA 像素一致 |
| D5 | **验收方式：测试环境自动验收，不设线上观察期** | 本期没有生产环境，退出标准用覆盖率、命中率、curl 断言、体检 PASS、无 JS 可读、模拟 AI 爬虫记录；收录与引用趋势留到上线后再看 |
| D6 | **存储：本期 MySQL `mediumtext`** | 单站超过 5 万页或平均片段 > 100KB 时再评估对象存储；本期不引入新中间件 |
| D7 | **开关默认关、按站点灰度** | `app.portal.snapshot.enabled` 默认 false；先站点 1146，再全测试站 |

### 13.2 剩余待定（不阻塞 Phase 0）

1. 是否把 `ssr_first_packet` 从「体检项」升级为「发布硬门禁」——等 Phase 2 覆盖率稳定后再定。
2. 片段超 200KB 时的具体裁剪策略（保留哪些段落）——由实现期用真实样本定。
3. 生产上线后的 CDN 缓存策略（灰度期明确禁用共享缓存）。

---

## 14. 与现有代码的触点

| 代码 | 作用 |
| --- | --- |
| `PortalShellRoutes` | 请求时套壳、命中快照、回退 |
| `PortalPageDocument` | 现有 head 注入；新增 body 注入 |
| `PortalHeadService` | 复用现有 head 生成 |
| `PortalPageService.publish` | 页面发布钩子 |
| `PublishExecutor` / 发布流水线 | 文章/案例发布钩子与级联 |
| `RenderedPage` / `PortalUrls` | 页面结构与对外路径唯一来源 |
| `GeoCrawlabilityController` / `CrawlabilityAuditService` | 覆盖率、缺失清单、重建入口、体检判据升级 |
| 前端 `blocks/registry.ts` | 区块 rendererKey 清单，Phase 0 契约测试的对照面 |
| `dist/index.html` | 请求时读取的模板；不存整页 |

---

## 15. 变更记录

| 日期 | 版本 | 变更 |
| --- | --- | --- |
| 2026-11-21 | v1.0 | 首版：发布时正文片段 + 请求时套壳；分期、验收、风险与未决问题 |
| 2026-11-21 | v1.1 | 评审结论落地：Java 渲染器、Markdown 原始 HTML 禁用、级联按布局扫描（上限 20）、只做可读基线、测试环境自动验收；新增决策记录 |
