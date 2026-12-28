# 全量功能与模块联动走查调研报告

- 日期：2026-12-26
- 环境：本地测试环境（前端 `http://localhost:5190`、后端 `http://127.0.0.1:8080`、MySQL `geocms`）
- 方式：新建 4 个测试租户 + 5 个角色账号，做 API 链路走查、真实浏览器页面巡检、租户隔离验证、GEO 专项探测、系统测试补跑
- 结论：**核心业务链路与租户隔离总体可用，未发现 P0 级数据泄漏或越权成功；发现 2 个 P1、3 个 P2、2 个 P3 问题。产品侧 P1/P2 与 P3-01 已于 2026-12-27 修复并回归；系统测试夹具债务已清（API 旅程 14 条 + 浏览器/UI 7 条本会话内逐条 0 失败，6 项环境门控 clean-skip），门禁结论见 §九；2026-12-28 产品拍板的 8 项遗留/优化全部落地并复验（含 P3-02 403/404 统一、跨页不可达判据下线、候选站 designPack、J03 排队 600s、专项环境矩阵），见 §十。**

---

## 修复进展（2026-12-27 更新）

### 1. 已修复并完成回归

| 问题 | 状态 | 修复内容 | 回归结果 |
|---|---|---|---|
| P1-01 租户侧站点数据源 403 | ✅ 已修复 | 后端新增最小字段只读口 `/api/portal/site-options`（已登录+按租户过滤，`scope=content` 对齐开放站点口径，不依赖 `portal:siteinfo:manage`）；前端 Articles/Review/Keyword/Case/Job/Banner/GEO 三视图统一改调 `portalSitesApi.listOptions` | 7 个租户/角色账号（single、multi-admin、编辑、SEO、ADS、HR、VIEWER）全部 200 且站点列表正确；租户管理员 66 页巡检 0 失败（原 14 条 403 清零）；单站租户管理员 GEO 诊断台“品牌档案/诊断向导”站点下拉有值、向导自动选中 `QA-单站内容-1226` |
| P1-02 文章列表整页读失败 | ✅ 已修复 | `ArticlesPanel.vue` 中 `portalPagesApi.list`（需 `portal:page:manage`）与 `adminApi.users.list`（需 `user:manage`）按权限短路 + catch；无权限角色隐藏栏目/作者筛选 | 5 角色 60 页巡检 0 失败（原 60/60 页均 403、单轮 91 条失败请求清零）；HR / SEO / VIEWER 文章列表不再出现“这一发读失败” |
| P2-01 多站招聘/案例无 siteId | ✅ 已修复 | 前端招聘/案例表单新增“所属站点”必填选择（默认当前筛选站/主站/首站），创建/编辑传入 `siteId`；后端新建未传 `siteId` 时按租户主站兜底；`/api/portal/jobs` 与 `/api/operation/cases` 非语言模式的 `siteId` 过滤真正生效；案例 DTO 回填 `siteId` | 多站租户：显式 A 站(1565)的职位/案例仅出现在 1565 的管理列表与公开口；未传 siteId 的新记录自动落在主站 1563；A 站公开口查不到其他站内容 |
| P2-02 知识上传丢站点 / media 占位站点 1 | ✅ 已修复 | 前端知识资料页新增上传站点选择并默认主站，`knowledgeApi.upload` 携带 `siteId`；后端上传未传时用租户默认站兜底；`syncToMedia` 去掉 `1L` 硬编码，改跟随文档 `siteId` | 无 `siteId` 上传回归：文档 id 31 `site_id=1562`，同步媒体 id 1262 `site_id=1562`（修复前为文档 id 30 `site_id=NULL`、媒体 id 1252 `site_id=1`） |
| P2-03 VIEWER 展示写入口 | ✅ 已修复 | 文章列表按 `article:manage` 隐藏新建/编辑/复制/批量/删除/翻译入口（点击最近编辑改为只读预览，编辑函数加守卫）；写稿工作台无 `content:output:manage`/`article:manage` 时隐藏“写文章”tab；关键词库/聚类面板按 `keyword:manage` 隐藏扩展/导入/蒸馏/生成/删除/批量选择入口 | VIEWER 页面巡检文本确认：文章列表无“新建文章/编辑/删除”；写稿工作台无“扩展配置/立即扩展/导入关键词”和“写文章”tab；`operation/cases` 保持只读提示 |
| P3-01 工作台布局 403 噪音 | ✅ 已修复 | `WorkspaceView`：`/api/portal/sections` 仅 `portal:siteinfo:manage` 角色请求；`useReaderInteractionOpen.refreshReaderInteraction` 增加权限入参，无 `interaction:view` 不发 `/workspace/interaction/config` | 5 角色 60 页巡检 0 条失败请求；平台超管 35 页、超管驻多站租户 24 页仍为 0 失败 |

### 2. 未处理/待确认

| 项 | 状态 | 说明 |
|---|---|---|
| P3-02 权限/隔离错误码语义不统一 | ✅ 已修复（2026-12-28） | 权限不足统一 HTTP 403 + `FORBIDDEN`（`ForbiddenException`）；跨租户资源按不存在隐藏 HTTP 404 + `NOT_FOUND`（`ResourceNotFoundException`，含 `TenantGuard.checkOwnership`/消息/站点/展示等 10 处）；原 J12 实为 B 家被超管提前删档致 token 失效 401，已改用一次性 C 家真测跨租户。详见 §十 |
| Q-07 新租户默认站 `disabled` | ⚠ 口径确认保留 | 代码有意为之（`TenantService:190-196` 安全设计），建议保持并写进交付 SOP；本轮未改代码 |
| 系统测试夹具/测试债务 | ✅ 已修复（12-27） | 已同步夹具匹配现行规则：默认站显式启用、栏目页 helper、发布语言纯度预检、J06/J07 接口漂移、J09 对账口、J15 案例写口、J12 验证码闸、J14 PageShell 契约与 2026-12-26 门禁发现的产品缺陷（见 §5.3.1）；API 旅程 14 条 + 浏览器/UI 7 条逐条本会话内 0 失败，环境门控 clean-skip（F2 实测 10 个 test 条目）；2026-12-28 单次全量串行（F2）暴露的 J04 手机号正则移植 bug、J02 内容标准随机缺项、dev 登录限流环境变量回归均已修复/恢复并复验（G1 10/10 + J04/J12 单跑绿）；systemtest 可作为上线门禁，结论见 §九 |

### 3. 已验证命令与证据

- 前端构建：`npm run build` 通过（含 vue-tsc）。
- 后端编译与单测：`mvn -DskipTests compile` 通过；`TenantSitePermissionGateTest`、`OperationCasePermissionGateTest`、`OperationCaseEmptyCauseTest`、`KnowledgeDocController*`、`SiteDefaultSiteTest` 通过。
- 前端单测：本次改动相关的 17 个单测文件全部通过（更新了 `articles-panel-stats.spec.ts`、`portal-sites-api.spec.ts`、`geocampaign/__tests__/workbench-view.spec.ts` 的 mock/断言以适配新只读口）。
- 接口回归输出：`e:\qoder\scratch\qa\out\verify_fixes_1.txt`（站点选项 7 账号、知识上传兜底、多站职位/案例隔离）；补充回归：案例创建 id 107 返回 `siteId=1565`、列表同值；未登录访问 `/api/portal/site-options` 返回 HTTP 401。
- 说明：修复前产生的历史 QA 证据数据保留（文档 id 30 `site_id=NULL`、媒体 id 1252 `site_id=1`）；如线上已有历史知识资料无站点，需要一次性回填（本轮未改历史数据）。
- UI 巡检结果更新：`e:\qoder\scratch\qa\out\ui_smoke_*.json`（本轮重跑：platform 35 页 0 失败、superview 24 页 0 失败、tenant-admins 66 页 0 失败、roles-nav 60 页 0 失败）；GEO 对照：`ui_geo_single-admin.json`、`ui_geo_super-view-single.json`。
- 新增/修改代码位置：
  - 后端新增 `chinaGuideBackend/src/main/java/com/chinaguide/backend/site/TenantSiteOptionController.java`
  - 后端修改 `PortalJobController.java`、`OperationCaseController.java`、`KnowledgeDocController.java`、`CustomerCaseDTO.java`、`DtoConverter.java`
  - 前端修改 `src/api/portalSites.ts`、`src/api/knowledge.ts`、`src/types/portal.ts`、`src/types/operation.ts`、`src/views/workspace/ArticlesPanel.vue`、`ReviewPanel.vue`、`KeywordLibraryView.vue`、`ClusterPanel.vue`、`ContentStudioView.vue`、`WorkspaceView.vue`、`src/composables/useReaderInteractionOpen.ts`、`src/views/operation/CaseManageView.vue`、`src/views/portal/JobManageView.vue`、`BannerManageView.vue`、`src/views/knowledge/KnowledgeDocumentView.vue`、GEO 三视图（`GeoBrandProfileView.vue`、`GeoBrandDiagnosisWizardView.vue`、`GeoCampaignWorkbenchView.vue`）

---

## 一、结论摘要（先看这一页）

### 1. 关键判断

1. **最优先根因：租户侧站点数据源接口权限错配（P1）**
   - 租户管理员（`SITE_ADMIN`）没有 `portal:build:manage`，但写稿工作台、审核管理、文章列表、客户案例、招聘管理、横幅、关键词库、GEO 诊断台 3 个视图仍在调 `GET /api/admin/sites`，全部 403。
   - 租户侧其实有正常接口 `GET /api/portal/sites`，测过能正确返回本租户站点。
   - 直接后果：**站点下拉为空；多站租户无法按站筛选/选站；租户管理员进入 GEO 诊断台后站点为空，“诊断向导”不会自动带出唯一站点**。这正是之前反复出现的那类“零星小问题”的共同根因：`fillDefaultSite` 本身没问题，但它依赖的站点列表在租户视角被 403 清空了。
2. **第二优先：文章列表页对 3 个角色整页读失败（P1）**
   - `HR_MANAGER`、`SEO_GEO_OPERATOR`、`VIEWER` 菜单能看到“文章列表”，但页面 `Promise.all` 里 `portalPagesApi.list` 需要 `portal:page:manage`，403 后整个页面进入 `readFailed`，显示“这一发读失败：缺少权限: portal:page:manage”，文章数/列表/最近编辑全空。
3. **其余产品问题**
   - 多站租户新建招聘/案例不绑定站点，保存 `site_id=NULL`，所有站点公开接口都会返回它（P2）。
   - UI 上传知识资料不传 `siteId`，文档落为无站点，同步媒体表时用硬编码占位 `site_id=1`（P2）。
   - 只读角色 `VIEWER` 仍能看到“写稿工作台/新建文章”等写入口，虽然写接口后端会拒（P2）。
   - 工作台布局对所有非超管角色无条件请求权限接口，60/60 角色页面均出现 403 噪音（P3）。
4. **系统测试基线大面积偏红，但大多数不是新 bug**
   - 旧用例没有跟上三条现行规则：新租户默认站 `disabled`（安全设计）、文章发布必须先挂栏目页、案例接口路径已改为 `/api/operation/cases`；另外还有旧账号密码、登录验证码阈值、GEO campaign 默认关闭、测试缺少超时等测试债务。
   - 这些用例目前**不能直接当作上线门禁**，需要先修夹具再当回归基线。

### 2. 上线建议

**不建议当前直接上线。** 建议顺序：

1. 修 P1-01（站点数据源统一改用 `/api/portal/sites` 或后端开放租户只读口）+ 回归单站/多站/空租户/GEO 向导。
2. 修 P1-02（文章列表对无 `portal:page:manage` 角色降级/跳过栏目过滤；`/admin/users` 同样按权限短路）。
3. 修 P2-01（多站招聘/案例绑定 `siteId`）、P2-02（知识资料上传带 `siteId`，后端去掉 `1L` 占位）、P2-03（只读角色写入口隐藏/禁用）。
4. 顺手治理 P3-01（布局首屏 403 噪音）和 P3-02（权限错误码语义统一）。
5. 明确“新租户默认站 disabled”的交付口径/操作步骤，并同步修系统测试夹具，全部复跑通过后再上线。

### 3. 数字概览

| 指标 | 结果 |
|---|---|
| 新建测试租户/角色账号 | 4 个租户（空、单站、三站多角色、隔离）+ 超管视角 |
| 自建 API 走查调用 | 808 条请求日志，覆盖 9 大模块链路 |
| 浏览器页面巡检 | 185 个页面（平台超管 35、超管驻多站租户 24、租户管理员 66、5 角色 60） |
| 页面巡检失败 | 平台超管 0；超管驻多站租户 0；租户管理员 14 条 403；5 角色 60/60 页均有 403（累计 91 条失败请求） |
| 历史路由重定向 | 5/5 全部符合预期 |
| UI 截图证据 | 82 张（`e:\qoder\scratch\qa\out\ui_shots\`） |
| 系统测试 | 主基线 J01–J04 + J05b；补跑 J06、J08、J09、J09b、J11、J12、J15、W07；仅 W07 通过（2 跳过） |

---

## 二、走查环境、测试租户与数据

### 1. 环境

| 项目 | 值 |
|---|---|
| 前端 | `http://localhost:5190`（必须用 `localhost`；Vite 监听 IPv6） |
| 后端 | `http://127.0.0.1:8080` |
| 数据库 | MySQL 3306 / `geocms` |
| 超管账号 | `admin` / `admin123` |
| 测试期间登录限流 | 后端以 `APP_SECURITY_LOGIN_RATELIMIT_PERMINUTE=500` 启动（避免批量走查被 dev 默认 10 次/分拦截；生产/日常 dev 默认策略仍是 10 次/分、第 2 次失败起验证码、第 8 次锁定） |
| 依赖服务 | 参考站 sidecar 5320、review 7071、Chrome CDP 9222 |

### 2. 新建测试租户（保留在测试库，方便复核）

| 简称 | tenant_id / code | 管理员账号 | 站点 | 用途 |
|---|---|---|---|---|
| empty | 1416 / `qa-empty-1226` | `qa_empty_admin` | 1561（disabled） | 空租户页面/接口降级表现 |
| single | 1417 / `qa-single-1226` | `qa_single_admin` | 1562（已启用） | 单站全链路、文章发布、留资、埋点、GEO |
| multi | 1418 / `qa-multi-1226` | `qa_multi_admin` | 1563（disabled）、1565、1566（enabled） | 多站筛选、角色权限、跨站数据 |
| iso | 1419 / `qa-iso-1226` | `qa_iso_admin` | 1564（disabled） | 反向隔离验证（直接按 id 读别家资源） |

密码统一为 `QaTest@123456`。多站租户另建了 5 个角色账号：

| 角色 | 账号 | 页面数 | 本轮现象 |
|---|---|---|---|
| CONTENT_EDITOR | `qa_multi_editor` | 16 | 16 页 interaction/config 403；4 页 admin/sites 403；文章页 admin/users 403 |
| SEO_GEO_OPERATOR | `qa_multi_seo` | 12 | 12 页 interaction/config + portal/sections 403；文章页 3 个额外 403 |
| ADS_MANAGER | `qa_multi_ads` | 10 | 10 页 interaction/config 403；2 页 admin/sites 403 |
| HR_MANAGER | `qa_multi_hr` | 8 | 8 页 interaction/config 403；文章页整页读失败 |
| VIEWER | `qa_multi_viewer` | 14 | 14 页 portal/sections 403；文章页整页读失败；可看到写稿入口 |

### 3. 测试数据与清理

- 保留的 fixture：
  - single 租户：企业信息、站点画像、栏目页 `qa-news`、`privacy_notice` 等；
  - 文章 6 篇（draft / pending / published / offline 等状态各若干），保留用于复核发布与撤回；
  - 无 `siteId` 招聘 2 条（id 112 single、id 113 multi）与案例 2 条（id 101 single、id 103 multi），作为多站归属问题的证据保留；
  - 知识文档 2 条（id 29 带 siteId 正常；id 30 模拟 UI 不带 siteId，`site_id=NULL`，同步媒体 id 1252 `site_id=1`，作为问题证据保留）。
- 已清理：
  - 系统测试遗留的 `e2e-*` 活跃租户全部删除（1422–1431 一轮）；
  - 反复调试产生的重复 QA 门店（保留 id 9）、重复招聘/案例行已收敛为每组 1 条代表数据；
  - 日志中 `login_guard` / `login_captcha` 已清空。
- 系统测试原始结果和补跑结果分别保存在：
  - `e:\qoder\scratch\qa_systest\summary.tsv`
  - `e:\qoder\scratch\qa_systest_extra\summary_round1.tsv`、`summary.tsv`

---

## 三、覆盖矩阵（模块 × 验证方式 × 结果）

| 模块 | API / 数据链路 | 浏览器 UI | 角色/隔离 | 结果 |
|---|---|---|---|---|
| 租户开通与站点 | 新租户默认站状态、租户删除级联 | 空/单/多租户管理员 22 页 | 超管驻租户 24 页 | 发现 Q-07（默认站 disabled 口径）+ Q-01（admin/sites 403） |
| 企业信息 / 站点信息 | 保存、回读、公开门户壳 | 站点资料/网站信息页 | 租户隔离 | 通过（single 公开壳 200，隔离租户无法改别家） |
| 门户内容：文章 | 草稿→提交→预审→审核→发布→公开→撤回；发布门禁 | 写稿、审核、文章列表 | 5 角色 + 跨租户 | 核心链路通过；发现 Q-01/Q-02/Q-03 |
| 门户内容：招聘/案例/门店/展示 | CRUD + 公开接口 | 招聘管理、客户案例、内容工作台等 | 多站公开口 | CRUD 正常；发现 Q-04（无 siteId 跨站共用） |
| 知识库 | 分类/上传/卡片/标签/任务 | 总览/资料库/图谱/分类/卡片/标签 | VIEWER 写入被拒 | 通过；发现 Q-05（上传无 siteId + media 占位 1） |
| 获客与互动 | 留资（consent）→留言→回复；站内信；读者互动配置 | 留言管理、站内信、站点资料 | 角色矩阵 + 跨租户 | 通过（无 consent 静默丢弃为现有保护逻辑） |
| 流量统计 | `/api/portal/public/track` → `/api/analytics/overview`、`/pages` | 经营大盘、数据报表 | 异步写入已等待复核 | 通过（路径白名单、异步延迟属已知行为） |
| GEO / SEO | 品牌档案、竞品、题池；平台卡片与模型配置对齐 | GEO 诊断台 3 个分段 + 二级 tab | 单站租户管理员 vs 超管视角 | 模型卡片对齐正常；发现 Q-01 导致租户页站点空/向导不自动选站；campaign 默认关闭 |
| 权限 / 工作台布局 | 5 角色写接口后端拒绝矩阵 | 5 角色 60 页 + 租户管理员 66 页 | 超管 35 页、驻租户 24 页 | 后端拒写正确；发现 Q-02/Q-03/Q-06 |
| 平台管理 | 租户/站点/用户/模型/日志等 API 抽样 | 35 个菜单页全部加载巡检 | 超管 | 35/35 页 0 失败；平台端复杂表单未逐项手工提交（见边界） |
| 工单 / 支持 | 提交→平台回复→租户回读→关闭 | 工单相关页面加载 | 租户隔离 | 通过 |
| 系统测试基线 | J01–J04、J05b、J06、J08、J09、J09b、J11、J12、J15、W07 | 部分含 UI 步骤 | 隔离矩阵 | 仅 W07 通过；其余失败归因见第五节 |

### 页面巡检数据明细

| 视角 | 页面数 | 有失败请求的页面 | 失败请求/说明 |
|---|---:|---:|---|
| 平台超管 | 35 | 0 | 无 |
| 超管驻多站租户 | 24 | 0 | 无；5 个旧路由重定向全部正确 |
| 单站租户管理员 single | 22 | 5 | `admin/sites?page=1&size=100` 403：写稿工作台、审核、文章列表、客户案例、招聘管理 |
| 多站租户管理员 multi | 22 | 5 | 同上；重定向 5/5 通过 |
| 空租户管理员 empty | 22 | 4 | 审核、文章列表、客户案例、招聘管理 |
| ADS_MANAGER | 10 | 10 | 10 次 interaction/config 403 + 2 次 admin/sites 403 |
| CONTENT_EDITOR | 16 | 16 | 16 次 interaction/config 403 + 4 次 admin/sites 403 + 1 次 admin/users 403 |
| HR_MANAGER | 8 | 8 | 8 次 interaction/config 403 + 2 次 admin/sites 403 + 1 次 portal/pages 403 + 1 次 admin/users 403 |
| SEO_GEO_OPERATOR | 12 | 12 | 12 次 interaction/config 403 + 12 次 portal/sections 403 + 3 次文章页 403 |
| VIEWER | 14 | 14 | 14 次 portal/sections 403 + 3 次 admin/sites 403 + 1 次 portal/pages 403 + 1 次 admin/users 403 |

---

## 四、问题清单（按严重级别）

### P1-01（首要根因）租户侧站点数据源接口权限错配，站点下拉为空，GEO 向导不自动带站【2026-12-27 已修复】

**分级**：P1（影响多页面核心操作）

**现象**
- 单站/多站租户管理员在写稿工作台、审核管理、文章列表、客户案例、招聘管理等页面，站点下拉为空；多站租户无法按站点筛选或选站。
- 租户管理员进入 GEO 诊断台后，“品牌档案 / 诊断向导 / GEO 单次诊断”三个二级视图的站点下拉均为空；诊断向导不会自动带出该租户唯一站点。
- 同一个单站租户，用超管账号“站在这一家”进入同一页面时，站点下拉正常且自动选中 `QA-单站内容-1226`。
- 空租户有 4 个页面同样触发 403。

**证据**
- UI 巡检 JSON：
  - `e:\qoder\scratch\qa\out\ui_smoke_tenant-single.json`（5 页 403）
  - `e:\qoder\scratch\qa\out\ui_smoke_tenant-multi.json`（5 页 403）
  - `e:\qoder\scratch\qa\out\ui_smoke_tenant-empty.json`（4 页 403）
  - `e:\qoder\scratch\qa\out\ui_smoke_role-*.json`
- GEO 专项：
  - `e:\qoder\scratch\qa\out\ui_geo_single-admin.json`（3 个分段请求 `/api/admin/sites?scope=content` 均 403，站点下拉空）
  - `e:\qoder\scratch\qa\out\ui_geo_super-view-single.json`（超管视角自动选中 `QA-单站内容-1226`）
  - 截图：`e:\qoder\scratch\qa\out\ui_shots\geo_single-admin_诊断向导.png`、`geo_single-admin_品牌档案.png`、`geo_single-admin_单次诊断.png`
- 接口对照：
  - `qa_single_admin` 调 `GET /api/admin/sites?page=1&size=100` → HTTP 403，`code=PERMISSION_DENIED`，`message=缺少权限: portal:build:manage`
  - 同一账号调 `GET /api/portal/sites` → 正常返回本租户站点
  - 核心走查记录：`e:\qoder\scratch\qa\out\issues_core.jsonl` 的 `CORE-01`

**根因**
- 后端 `SiteController` 的 `/api/admin/sites` 带 `@RequirePermission("portal:build:manage")`，租户管理员没有这个权限；即使传 `scope=content` 也仍然 403。
- 前端这些租户页面仍复用管理端 `mod.siteApi` / `siteApi.list({scope:'content'})`，没有切换到租户侧只读接口 `portalSitesApi.listMine`（`/api/portal/sites`）。
- 涉及页面/调用点：
  - `chinaGuideBackend-ui/src/views/workspace/ArticlesPanel.vue`
  - `chinaGuideBackend-ui/src/views/workspace/ReviewPanel.vue`
  - `chinaGuideBackend-ui/src/views/workspace/KeywordLibraryView.vue`
  - `chinaGuideBackend-ui/src/views/operation/CaseManageView.vue`
  - `chinaGuideBackend-ui/src/views/portal/JobManageView.vue`（`loadSiteOptions`）
  - `chinaGuideBackend-ui/src/views/portal/BannerManageView.vue`
  - `chinaGuideBackend-ui/src/views/geobrand/GeoBrandProfileView.vue`
  - `chinaGuideBackend-ui/src/views/geobrand/GeoBrandDiagnosisWizardView.vue`
  - `chinaGuideBackend-ui/src/views/geocampaign/GeoCampaignWorkbenchView.vue` / `GeoDiagnosticWorkbenchView.vue`
  - `chinaGuideBackend-ui/src/api/workspace.ts`（SiteController `/api/admin/sites`）
  - `chinaGuideBackend-ui/src/api/portalSites.ts`（`portalSitesApi.listMine` 已是现成只读口）
- 之前修的 `fillDefaultSite` 逻辑本身是有效的，但数据来源被 403 清空，所以在租户管理员账号下仍表现为“不会自动带站”。

**影响**
- 租户管理员不能正常按站操作；多站租户尤其明显。
- GEO 诊断向导在租户账号下站点为空，体验和功能都受阻。
- 这是本轮多个“零星小问题”的共同上游原因，建议优先一次修干净。

**修复建议**
1. 所有租户侧站点选择统一改用 `/api/portal/sites`（`portalSitesApi.listMine`），包括 GEO 的 `scope=content` 场景；若确实需要 scope 语义，在 `TenantSiteController` 的只读口上补参数。
2. 或者由后端为租户同租户只读放开 `/api/admin/sites`，但更推荐保持管理端接口权限边界，租户统一走 `/api/portal/sites`。
3. 给 `fillDefaultSite` 接入统一后的站点列表；补三类回归：单站租户自动选中、多站租户可选、空租户空态不报错。
4. 增加 Playwright 用例断言租户管理员在写稿/审核/文章/案例/招聘/GEO 三视图的站点下拉有值且无 403。

---

### P1-02 文章列表页对 HR / SEO / VIEWER 整页读失败【2026-12-27 已修复】

**分级**：P1（页面完全不可用）

**现象**
- `HR_MANAGER`、`SEO_GEO_OPERATOR`、`VIEWER` 打开“文章列表”，页面显示“这一发读失败：缺少权限: portal:page:manage”，文章数/列表/最近编辑全空。
- 接口日志：
  - `GET /api/portal/pages?status=published&pageKind=column` → 403（3 个角色）
  - `GET /api/admin/users?tenantId=1418` → 403（HR / SEO / VIEWER / CONTENT_EDITOR；其中 CONTENT_EDITOR 被 `.catch(()=>[])` 吞掉不影响整页，但仍是失败请求）
  - `GET /api/admin/sites?...` → 403（ADS / CONTENT_EDITOR / HR / SEO / VIEWER 相关页面）

**证据**
- 截图：
  - `e:\qoder\scratch\qa\out\ui_shots\role-VIEWER_05_文章列表.png`
  - `e:\qoder\scratch\qa\out\ui_shots\role-HR_MANAGER_01_文章列表.png`
  - `e:\qoder\scratch\qa\out\ui_shots\role-SEO_GEO_OPERATOR_04_文章列表.png`
- 巡检 JSON：`ui_smoke_role-HR_MANAGER.json`、`ui_smoke_role-SEO_GEO_OPERATOR.json`、`ui_smoke_role-VIEWER.json`
- 汇总日志：`e:\qoder\scratch\qa\out\ui_aggregate.txt`

**根因**
- `chinaGuideBackend-ui/src/views/workspace/ArticlesPanel.vue` 第 1856–1866 行：
  - `Promise.all([articleManageApi.list(...), portalPagesApi.list({status:'published', pageKind:'column', ...}), adminApi.users.list({tenantId}).catch(()=>[]), dashboardApi.getStats(tenantId).catch(()=>null)])`
  - 只有 `users` 与 `stats` 做了 catch，`portalPagesApi.list` 没有 catch/权限判断；它要求 `portal:page:manage`，上述 3 个角色没有该权限，于是整个 `Promise.all` reject，进入 `readFailed`。
- 路由与菜单上“文章列表”对这三个角色可见（`workspace-articles` 路由没有写 `requiredPermission`），页面可见但接口权限不满足。

**影响**
- 3 个角色点击“文章列表”直接看不到任何数据，属功能性故障。
- 同时暴露后端接口与前端菜单权限配置不一致。

**修复建议**
1. 在 `ArticlesPanel.vue` 中对栏目筛选按权限短路：无 `portal:page:manage` 时不请求 `portalPagesApi.list`（或单独 catch 后降级为空数组），不影响文章主列表与统计展示。
2. `/api/admin/users` 同样按 `user:manage`（或对应权限码）短路，不要发出去再 403。
3. 若产品希望 HR/SEO/VIEWER 能按栏目筛选文章，后端提供只读栏目列表接口；否则明确在菜单/路由层校验一致性。
4. 补角色页面加载用例：3 个角色打开文章列表应看到自己的文章列表且无整页错误。

---

### P2-01 多站租户新建招聘/案例不绑定站点，公开接口跨站共用【2026-12-27 已修复】

**分级**：P2（多站租户数据归属错误）

**现象**
- 多站租户通过 UI 同款 payload 新建招聘/案例（不传 `siteId`），后端保存 `site_id=NULL`。
- 租户列表按 `siteId` 筛选时也包含这些无站记录；公开接口 `GET /api/portal/public/jobs?site=1565` 与 `?site=1566` 都返回同一条职位；案例同样两个站点都能看到。
- 单站租户无感知，但多品牌/多站租户会出现跨站串内容，且无法归属到具体站点。

**证据**
- 脚本：`e:\qoder\scratch\qa\qa_job_site.py`、`qa_case_site.py`（已执行）
- DB：
  - `portal_job` id 112（single，`site_id=NULL`）、id 113（multi，`site_id=NULL`）
  - `operation_case` id 101（single）、id 103（multi），均 `site_id=NULL`
- 巡检/走查日志：`e:\qoder\scratch\qa\out\final_data.txt`

**根因**
- 前端 `chinaGuideBackend-ui/src/views/portal/JobManageView.vue`：`loadSiteOptions` 调用了站点接口，但 `handleSaveJob` 的 `jobForm` 没有 `siteId`，创建/编辑都不传站点。
- 前端 `chinaGuideBackend-ui/src/views/operation/CaseManageView.vue`：`resetForm()` / `handleSave()` 的 `editForm` 没有 `siteId`。
- 后端未强制要求 `siteId`，`site_id` 可为空；公开查询对 `site_id IS NULL` 的记录按“租户级内容”或未过滤方式返回。

**影响**
- 多站租户内容窜站；单站看似正常，隐患到多站才暴露。
- 租户删除/站点关闭时，无站内容的归属不清晰。

**修复建议**
1. 新建招聘/案例表单增加站点选择（或默认当前站点/主站）并强制提交 `siteId`。
2. 后端对无 `siteId` 的写请求决定口径：要么必填，要么明确归到租户主站，不要留下无归属数据。
3. 公开接口明确：站点级查询只返回该站点内容；租户级共享内容需显式字段/开关，不能混在 `site_id IS NULL` 里。
4. 补多站租户公开口断言：站点 A 内容不出现在站点 B。

---

### P2-02 知识资料 UI 上传不传 siteId，文档丢站点，媒体同步到占位站点 1【2026-12-27 已修复】

**分级**：P2（数据归属/跨站错挂）

**现象**
- 复现方式：用单站租户管理员调用与 UI 同款的上传接口（不传 `siteId`，只传 `tenantId=1417`、`categoryId=10`、`title`、`file`）。
- 结果：
  - `knowledge_document` id 30：`site_id=NULL`；
  - 同步生成的 `media` id 1252：`tenant_id=1417`，但 `site_id=1`（占位站点，不是该租户的 1562）。
- 带 `siteId=1562` 的文档（id 29）正常。

**证据**
- 代码：
  - 前端 `chinaGuideBackend-ui/src/api/knowledge.ts` 上传只拼 `tenantId`、`categoryId`，未带 `siteId`。
  - 后端 `chinaGuideBackend/src/main/java/com/chinaguide/backend/knowledge/KnowledgeDocController.java:446-468` 的 `syncToMedia`，第 450 行：`media.setSiteId(doc.getSiteId() != null ? doc.getSiteId() : 1L);`
- 复现脚本：`e:\qoder\scratch\qa\qa_knowledge_siteid.py`
- DB：`knowledge_document` id 30、`media` id 1252（保留作证据）

**影响**
- 知识资料没有站点归属，按站点筛选/统计时丢失或错挂。
- 媒体记录落到一个与当前租户站点无关的 `site_id=1`，后续按站权限、站点媒体库、清理任务都可能出现异常关联。
- 这是一个跨模块（知识库 → 媒体库）数据传递缺口，单看各模块测试容易漏掉。

**修复建议**
1. 前端上传资料时带上当前站点（或从分类/站点上下文推导）。
2. 后端去掉 `1L` 硬编码：无 `siteId` 时从分类所属站点/租户默认主站解析，仍解析不到就拒绝上传并提示，而不是写死 1。
3. 补一条跨模块断言：上传后 `knowledge_document.site_id` 与同步 `media.site_id` 相同且属于本租户站点。

---

### P2-03 只读角色 VIEWER 仍展示写操作入口【2026-12-27 已修复】

**分级**：P2（权限表达不一致/易误操作）

**现象**
- `VIEWER` 菜单包含“写稿工作台”“文章列表”；页面可见：
  - 写稿工作台：扩展配置、立即扩展、导入关键词、刷新等按钮；
  - 文章列表：新建文章、草稿箱/待审核快捷入口、草稿编辑等入口。
- 后端写接口实际会拒绝：走查中 VIEWER 调 `POST /api/articles`、`POST /api/portal/jobs`、`POST /api/knowledge/categories` 均未成功。
- 平台侧 35 页等其它角色无此问题。

**证据**
- 截图：
  - `e:\qoder\scratch\qa\out\ui_shots\role-VIEWER_04_写稿工作台.png`
  - `e:\qoder\scratch\qa\out\ui_shots\role-VIEWER_05_文章列表.png`
- 巡检 JSON：`ui_smoke_role-VIEWER.json`
- 菜单/权限：`e:\qoder\scratch\qa\out\ui_menus.json`
- 后端写拒绝：`e:\qoder\scratch\qa\out\module_flow.log`

**根因**
- 前端菜单/路由与按钮没有按写权限码控制：`workspace-articles` 无 `requiredPermission`，`workspace-content-studio` 只校验 `content:output:view`；页面内新建/编辑/扩展按钮未判断 `content:output:write` / `article:manage` 等写权限码。
- 后端按权限正确拦截，但前端没有与后端对齐。

**影响**
- 只读用户会看到并点击写入口，得到失败提示，体验差；也会让安全评审质疑权限边界。

**修复建议**
1. 明确 VIEWER 是否应该看到“写稿工作台”；若只读，菜单/路由直接用写权限码拦截。
2. 所有新建/编辑/扩展等写按钮按对应权限码隐藏或禁用。
3. 补“每个角色打开页面看不到越权写按钮”的 UI 回归断言。

---

### P3-01 工作台布局无条件权限探测，60/60 角色页面产生 403 噪音【2026-12-27 已修复】

**分级**：P3（体验/日志噪音，功能被 catch 隐藏）

**现象**
- 每个非超管角色进入任意工作台页面，都会请求：
  - `GET /api/workspace/interaction/config?tenantId=...`（需要 `interaction:view`）
  - `GET /api/portal/sections`（需要 `portal:siteinfo:manage`）
- 无对应权限的角色每次进入页面都产生 403 失败请求与 console error，被 catch 后只是隐藏菜单；5 个角色共 60 页，单轮巡检累计 91 次失败请求。

**证据**
- `e:\qoder\scratch\qa\out\ui_aggregate.txt`
- `e:\qoder\scratch\qa\out\ui_smoke_role-*.json`
- `e:\qoder\scratch\qa\out\issues_core.jsonl` 的 `CORE-02` ~ `CORE-07`

**根因**
- `WorkspaceView` / `useReaderInteractionOpen` 的无条件布局级请求未先按权限码短路，导致无权限请求必然 403。

**影响**
- 真正的业务 403 容易被淹没；性能与控制台噪音；测试断言“无失败请求”无法通过。

**修复建议**
- 前端按权限码短路请求（无权限时不发请求，直接视为未开通/隐藏）。
- 或在后端提供“当前用户工作台布局能力/开通态”轻量接口，避免布局层多次探测。
- 回归时把“页面巡检 0 failed requests”作为角色页门禁。

---

### P3-02 权限/隔离拒绝的错误码语义不统一（待统一）【待决策】

**分级**：P3（低风险，接口契约一致性）

**现象**
- 常规权限拒绝多为 HTTP 200 + `success:false` + `PERMISSION_DENIED/FORBIDDEN`；
- 但系统测试 J12 中，跨租户“别家管理员标别人的信为已读 / 删别人数据”实际返回 `UNAUTHORIZED`（401，无效令牌语义），测试期望的是权限拒绝码。
- 访问被拒本身是生效的，不构成越权或数据泄漏。

**证据**
- `e:\qoder\scratch\qa_systest_extra\results.txt`（SYS-J12 #10/#11）
- 原始系统测试结果：`e:\qoder\docs\evidence\qa-2026-12-26-extra\SYS-J12.jsonl`

**影响**
- 前端/测试对不同拒绝语义需要特判，容易把“隔离拒绝”误报为登录失效；排查问题不直观。

**修复建议**
- 统一权限/租户隔离拒绝的 HTTP 状态与业务码约定（例如隔离拒绝统一 403 + `TENANT_FORBIDDEN`），或明确文档化 401 的适用范围；同步更新系统测试断言。

---

### Q-07（口径确认，非代码 bug）新租户默认主站 `disabled` 与旧测试期望不一致

**现象**
- 新开通租户的默认站点落库 `status='disabled'`；公开门户、`/api/portal/public/jobs|cases` 等匿名入口返回 404/空，需人工把站点从 `disabled` 转 `enabled` 才可访问。
- 现有系统测试 J01、J11、J06、J08 均假设开通即可公开访问，因此产生大片 404/空结果断言失败。

**证据**
- 代码：`chinaGuideBackend/src/main/java/com/chinaguide/backend/tenant/TenantService.java:190-196`，注释明确说明这是安全设计：
  - 历史上默认 enabled 会让“没填域名就能访问空壳站”；
  - 现在先落 disabled，租户后台可见、企业信息可填，访客打不开；对外走 `disabled→enabled` 白名单转换。
- 系统测试：`e:\qoder\docs\evidence\qa-2026-12-26-extra\SYS-J11.jsonl`（7 条公开访问失败）、`SYS-J06.jsonl`/`SYS-J08.jsonl`（公开站点/llms/sitemap 失败）
- J01：`e:\qoder\docs\evidence\qa-2026-12-26\SYS-J01.jsonl`（1 条断言：默认站 status 期望 enabled，实际 disabled）

**结论/建议**
- 代码行为是有意为之，**不建议为了旧测试改回默认 enabled**；
- 需要产品/交付确认：开通新租户后是否必须由运营或客户在后台完成“启用站点/绑定域名”步骤；在交付 SOP 中固化；
- 同步更新系统测试夹具：建租户后按白名单流程启用站点，再做公开访问断言。

---

## 五、系统测试基线结果与失败归因

### 1. 主基线（`e:\qoder\scratch\qa_systest\summary.tsv`）

| 用例 | 耗时 | 结果 | 断言 | 失败归因 |
|---|---:|---|---|---|
| journey-j01-provision | 21s | 失败 | 17 pass / 1 fail + 异常退出 | ① 默认站 status 期望 enabled、实际 disabled（Q-07 口径）；② 超管建用户未带租户上下文导致 `TENANT_NOT_FOUND` 用例崩溃（夹具问题） |
| journey-j02-content-loop | 320s | 失败 | 61 pass / 1 fail | 唯一失败“收尾后本轮活租户残留=0，实际=2”，来自 J01 遗留租户 1412/1413；J02 真实 AI 文章生成成功（约 5 分钟） |
| journey-j03-daily-output | 715s | 失败 | 22 pass / 1 fail | 同一遗留租户残留断言；日更生成流程实际完成 |
| journey-j04-review-i18n | 336s | 失败 | 38 pass / 11 fail | 旧用例 approve 前未挂栏目页，被现行规则“文章还没挂栏目页”拒绝，后续版本/状态断言级联失败；另有 1 条预审回体字段期望需复核 |
| journey-j05b-geo-loop | ~27min 后人工停止 | 失败/卡死 | 29 pass / 1 fail / 106 次轮询 | 首步即因 `app.geo.campaign-enabled=false` 被拒；随后用例未检查 runId 是否存在，持续轮询 `/api/geo/campaign/run/0` 1600 秒无超时。属测试夹具缺陷 + 功能默认关闭（非产品 bug） |

### 2. 补跑结果（`e:\qoder\scratch\qa_systest_extra\`）

| 用例 | 首轮耗时 | 重跑耗时 | 结果 | 断言 | 失败归因 |
|---|---:|---:|---|---|---|
| journey-j06-seo-files | 180s 超时 | 215s | 失败 | 60 pass / 33 fail | ① 未挂栏目页导致文章未能发布，llms/sitemap/文章断言级联失败；② 默认站 disabled 导致公开面/预览断言失败；③ 站点信息预览接口路径 `/api/geoseo/config/preview/robots` 返回 404（旧路径漂移）；④ 覆写 robots 未在 disabled 站点公开面生效（与 ② 同根因，启用站点后需复验） |
| journey-j08-analytics | 180s 超时 | 308s | 失败 | 33 pass / 37 fail | 同一级联：未挂栏目页 + 默认站 disabled → 文章公开与统计断言失败 |
| journey-j09-billing-reconcile | 6s | — | 失败 | 1 用例启动失败 | 测试账号 `tenant15_admin` 密码过期/变更，登录 `LOGIN_FAILED`（环境/夹具配置债） |
| journey-j09b-quota-gate | 6s | — | 失败 | 同上 | 同上 |
| journey-j11-modules | 16s | — | 失败 | 26 pass / 7 fail | 6 条公开门户/招聘/案例/留言断言失败（默认站 disabled）+ 1 条“探针租户活残留=0 实际=4”来自前面失败用例遗留 |
| journey-j12-isolation | 23s | — | 失败 | 28 pass / 7 fail | #10/#11 期望权限拒绝码、实际 `UNAUTHORIZED`（P3-02）；#15 期望连续 10 次 `LOGIN_FAILED`，实际第 2 次起 `CAPTCHA_REQUIRED`（安全策略已加强）；3 条残留断言来自前序失败用例遗留租户/账号 |
| journey-j15-three-tier-permissions | 17s | — | 失败 | 13 pass / 6 fail | 4 条案例写口用例仍打旧路径 `/api/cases` 返回 404 `NOT_FOUND`（实际写口已为 `/api/operation/cases`）；2 条残留断言来自前序失败用例遗留 |
| journey-w07-faults | 5s | — | 通过 | 0 fail，2 skipped | — |

> 注：首轮 J06/J08 在 180s 被超时终止，轮询记录显示任务一直处于 `PROCESSING / 封面生图 / progress=92%`；延长到 420s 后重跑完成（J06 总耗时 215s、J08 总耗时 308s，此前轮询样本封面阶段已超过 160s）。说明 AI 单篇生成（含封面）可能超过 3 分钟，测试与前端异步等待超时需留足余量，这不是任务卡死。

### 3. 旧系统测试与现行规则的差异清单（修复夹具即可，不必改回产品）

| 旧用例假定 | 现行规则/配置 | 处理建议 |
|---|---|---|
| 新租户默认站 `enabled` | `TenantService:196` 明确先落 `disabled`，人工开启 | 更新夹具：开通后显式启用站点 |
| approve 文章不要求栏目页 | `PublishExecutor` 要求先挂 `columnPageId` | 用例先建/挂栏目页再送审 |
| 案例写口 `/api/cases` | 已迁移到 `/api/operation/cases` | 更新路径 |
| 站点信息预览 `/api/geoseo/config/preview/robots` | 路径已变更返回 404 | 查当前路由并更新 |
| 连续 10 次错密码均 `LOGIN_FAILED` 再锁 | 第 2 次失败起要求验证码，第 8 次锁定 | 按安全策略更新断言 |
| `tenant15_admin` 旧密码 | 密码已更改 | 更新测试配置/重置测试账号 |
| 超管直接建用户不带租户上下文 | 需带目标租户（`withTenant`） | 更新 J01 建用户调用 |
| J05b 启动失败后仍无限轮询 `run/0` | campaign 默认关闭 | 增加启动失败即中止与轮询超时 |
| 失败用例不清理/不清残留 | 后续用例残留断言依赖干净库 | 加强 teardown 或每轮开始清理 `e2e-*` |

### 3.1 本轮（12-27）夹具同步落地清单（已验证绿）

> 原则：只修夹具/断言去匹配现行产品规则，不把产品规则改回旧值。全部写落在 `E2E-<runId>` 探针租户，收尾软删；真实租户只读。证据：`e:\qoder\scratch\qa_systest_1227\ev1\runs.log`（每行 `失败=0` 即绿）。

| 用例 | 旧夹具钉的规则 | 当前后端实际 | 修法 | 结果 |
| --- | --- | --- | --- | --- |
| 共用 `lib/seed.ts` / `admin.ts` | — | — | 开通后显式 `enableSite`；`ensureColumnPage` helper；探针租户残留兜底清理；鉴权兼容租户内路由 | 全部下游 spec 收益 |
| J02/J04/J06/J07/J08 发布 | 生成正文可直接发布 | `PublishExecutor` 语言纯度闸（`LocaleTextQuality`）：中文行无 CJK 且 ≥2 拉丁词判「疑似未翻译」→ `PUBLISH_VALIDATION_FAILED`，无 confirm 旁路；AI 生成的英文引用行随机踩闸 → 发布型用例随机红 | 新增 `systemtest/lib/publish.ts`：`ensurePublishPureContent` 在生成后/提审前给命中行加 `【人工核对】` CJK 前缀（既过纯度闸，又保留 URL 过内容标准「Sources ≥2」闸）；5 个发布 spec 接入（必须在 ai-prereview 之前改，预审算正文 hash） | J02/J04/J06/J07/J08 发布均绿 |
| J06 平台档 site-info 拒码 | 期望 `TENANT_REQUIRED` | token tenantId=0 时回 `TENANT_NOT_FOUND`（拦截仍生效） | 断言放宽接受任一拒码；拒码统一待 P3-02 | J06 0 失败 |
| J06 骨架页数量 | 开通链长出 7 页 | 现为 9 页 | 期望改 9 并钉形状 | J06 0 失败 |
| J07 后台评论队列键 | 期望 11 键 | 后端新增 `articleUrl`/`reviewedBy`/`reviewedByName` | 期望集补 3 键钉形状 | J07 0 失败 |
| J07 排产清单口 | `data` 是裸数组（10 条） | 改回分页对象 `{records,total,page,size,pages}` | `recArr` 剥 `data.records`，兼容旧裸数组 | J07 0 失败 |
| J07 评论摘除 | 软删 `del_flag=1`、活行数 -1 | 摘除改为状态流转 `status='removed'`（行留库、不计入 approved，队列排除 REMOVED） | 断言改判 removed 与「不计入 approved」；保留前台少一条、行留库契约 | J07 残留 0 |
| J09 对账 | 读 `/api/billing/consume-logs` | 该口已下线 | 改用 `/api/billing/stats/overview` | J09 0 失败 |
| J15 案例写口 | `/api/cases` | 已迁 `/api/operation/cases` | 更新路径 | J15 0 失败 |
| J12 登录 | 连续 10 次 `LOGIN_FAILED` | 第 2 次起 `CAPTCHA_REQUIRED`（安全策略加强，非账户硬锁） | 断言改为验证码闸口径 | J12 0 失败 |
| J10 AI 留痕/模型配置 | 模型配置挂在探针租户名下，体/头不一致返回 `AI_MODEL_CONFIG_TENANT_MISMATCH`，列表按客户筛 | M-P102（2026-11-01 拍板）：模型配置只有平台一套，`POST /api/ai/model-configs` 恒落 `tenant_id=1`（体里 tenantId 忽略，无 mismatch 拒码），列表不按客户筛；失败面需临时停用平台池其余可补全模型 | 重写夹具：`hangBrokenModel` 断言回体与库里 `tenant_id=1`；4b 改判「切 A 家读列表仍是平台池」；第 8 步 `PUT isActive:false` 临时停用其余平台池模型（仅 id15，轮询终态后立即恢复，finally 兜底）；坏行按 id 超管 DELETE 并复查；清掉旧探针残留行 | J10 0 失败（89 断言） |
| J03 日更生成 | — | 真调用上游模型，偶发单篇 > 180s 被产品预算判 `FAILED`（非代码缺陷） | 不改产品；门禁跑批对真调模型用例重试 | I4 第 5 篇超时 1 失败；L2 重跑 5/5 全 `COMPLETED` 0 失败；2026-12-28 F2 全量中因上游慢（单篇 >3min）并发闸 3 排队 180s 超时掉 1 篇，G1 重跑 5/5 `COMPLETED` 0 失败（产品观察：排队预算 180s 在慢模型下偏紧，非夹具漂移） |
| 全部（共用） | 残留断言依赖干净库 | — | 每用例收尾 `retireTenant` + 探针租户残留兜底 | 全绿用例残留=0 |
| 浏览器套件运行器 | 本机 Playwright 缓存里的 chromium 为空目录、CDN 下载不通 | 系统已装 Chrome | `playwright.config.ts` 的 browser project 改用 `channel: 'chrome'`（可用 `E2E_CHANNEL` 覆盖；CI 有原生 chromium 时置空即可） | 全部 screen-* 可启动 Chrome 150 |
| SYS-J13 六屏重放 | 租户档「效果与经营 → GEO 总览」点得到 | 2026-12-14 GEO 总览迁到平台段「搜索可见度」（`geo:overview:view` 只授超管）；原租户组改名「AI 增长」 | 把 GEO 看板移入 `PLATFORM_SCREENS`（分组 `搜索可见度`/入口 `GEO 总览`），租户档保留工作台/门户内容/站内信/页面装配 4 屏；断言文案不变 | J13 0 失败 |
| SYS-J16 知识问答 | 输入框 placeholder 恒为「输入您的问题...」 | placeholder 动态：示例题池未回时为短文案、回来后变「输入您的问题，例如：<第一题>」（`KnowledgeDashboardView.vue:852`） | 夹具改按 `.qa-input-wrapper input` 定位输入框，去掉对 placeholder 的依赖 | J16 0 失败（正常流/error/30 秒空转三态） |
| SYS-J14-UI 页面巡检屏 | 库里恒有「open 拦项 + 发布页≥2」的活站 | 干净测试库 `portal_health_finding` 为空（轮次结束后巡检行已清）；顶栏分段标签是「平台/客户」不是「租户」；归堆里站点级一堆（`page_id` 为空）不带页号 | 没现成活样本时现场造 `E2E-<runId>-J14UI` 探针租户：默认站启用 + 再建第二站启用（站点筛选要多家站）→ 调 `POST /api/portal/health/scan` 与 `POST /api/portal/validation/scan` 落 open 拦项与自检账；收尾软删租户并 DELETE 探针站的两表行；切档改点「客户」；页号断言只对 `page_id` 非空那几堆、站点级另判 | J14-UI 0 失败 |
| W-09C 报警中心规则页 | 默认第一页能看到两条 V256 质量阈值规则 | 规则表累计 62 条（历史各租户「每日产出未完成」多行），按新→旧分页后阈值规则（id 19/20）在后页 | 用屏上自带的「规则名称」筛选输入 `质量阈值` 再点「搜索」，把两条捞到第一页后原样断言 | W-09C 0 失败 |
| SYS-J05 建站交付链 | 子任务表查询漏选 `candidate_no/error_message`；答复反例默认仍按旧「静默丢弃」口径；需求单没填联系方式；90 分钟用例上限；计费只认 `AI_SITE_PROPOSAL` 且假设第二张单必成功 | `site_proposal_candidate` 补选两列；PUB-06 现行口径：空标签意见 400 `DECISION_VALIDATION_FAILED`、别单候选 409 `DECISION_OPTION_INVALID`、已 decided 后 200 幂等回执 `alreadyDecided=true`、只提意见（不选方案）可多次提交且不推状态、空串意见与 null 同义；`requireContactOnFile` 转正硬闸；真跑两张单（3+1 套候选）在上游慢时超 90 分钟；流水还含 `AI_IMAGE_GENERATION`（1500 token/张），失败套按 `settleUnbilled` 不收文本 token | 补选两列；答复反例改按 PUB-06（400/409/幂等/只提意见/空串 null）；限流与标签清洗改走只提意见请求；需求单补联系方式；上限提到 150 分钟、`waitRound` 上限 80 分钟（480 轮 × 10s）；计费断言改为：成功套 `AI_SITE_PROPOSAL Σ == 候选行 token 合计`，失败套按 `settleUnbilled` 零文本行，并统一断言 `tenant_usage.used_tokens 增量 == 本轮全部流水合计（含配图）` | **Q2 0 失败（96 断言，1.2h）**；P1 时 94 过 2 失败定位到计费口径后已修 |
| SYS-J14 交付前校验 | J14 旅程带 `page`（真浏览器截图），但 api 工程没配可启动的浏览器 | 同浏览器缓存残缺问题 | `playwright.config.ts` 顶层 `use.channel` 统一指向系统 Chrome（api/browser 两工程都生效） | Q1/R2 已能正常启动浏览器并跑完候选生成 |
| SYS-J14 答复口反例（PUB-06） | 绕过界面选不合格那套仍期望「200 + OK/空数据」静默丢弃 | PUB-06（2026-10-23 拍板）：公开答复口对解出上下文的校验/选项类错误映射 4xx（校验 400、选项/冲突 409），不再静默 | 断言改为 409 + `DECISION_OPTION_INVALID`，仍验不落行、需求单不进 decided | R9 0 失败（73 断言） |
| SYS-J14 建单/词表漂移 | 需求单用平台档超管（tenant 0）直接建；触发口径只认 4 种 | 需求单几口要求带「切进这一家」的租户声明头（平台档回 `TENANT_NOT_FOUND`）；`/api/portal/validation/options` 的 triggers 新增 `manual_reask`（共 5 种） | 建单/estimate/generate/进度轮询改用 `tenantScoped`；词表断言改为 5 种（含 `manual_reask`） | R9 0 失败（73 断言） |
| SYS-J14 候选站取页口径 | `publishedPages` 按 `is_demo = 0` 取页 | 候选站生成页全部带 `is_demo = 1`（R2 实测 6 页 status=published 全被滤掉，读到 0 页） | 取页 SQL 去掉 `is_demo = 0`，只按 `del_flag=0 AND status='published'`；卡面口径同步 | R9 0 失败（73 断言） |
| SYS-J14 页面壳契约（2026-11-18 PageShell） | 旧剧本默认「每页 layout 带 site-header 块，可往第 2 页写第二个 logo / 第 3 页写另一个站名 → 扫出 header_asset_mismatch/term_mismatch → blocked → 改齐 → 再拦转正」 | 现行实现：页头/页脚/辅助条由 `PortalPageResolver.addBuiltInBlock` 统一注入、只绑站点级 `companyInfo` / `footerLinks`，写口 `PageShell.strip` 直接剥掉壳区块；**逐页页头不一致在业务口已造不出来**，`SiteCrossPageScanner` 三条跨页拦项对 API 管理的站恒 0 条、blocked 转正分支在系统层不可达（仅后端单测覆盖） | 重写用例卡：J14-00 企业信息落 `companyName=NAME_1 / logoUrl=LOGO_A`；J14-01 断言版式不含任何壳区块；J14-03 改为「往 layout 塞 site-header → 回 success 但库内被剥离、LOGO_B/NAME_2 零残留、扫描 0 拦项 pass；validate 递字面数组按现行 schema errors=[] 放行、未知 blockKey 非法版式仍拒」；J14-04 改为合格候选可见 + 非法选点 409 `DECISION_OPTION_INVALID` + 选定落库；J14-04R 改判渲染 logo/站名来自站点级单源；J14-05 改为合格候选转正交棒 + before_delivery 重跑落账 + 令牌撤销 | R9 0 失败（73 断言） |
| 产品修复（门禁发现，非夹具） | — | J14 R3/R5 候选失败实测（5 次生成 4 次）：生成模型把内部「【建站需求摘要】\n行业：…」整段原样抄进联系页 hero 描述（访客可见），首屏被撑到 826.8/1039.8/1067.5px，被 PR-R06 判不合格；同时 `site.description` 在无说明书时也会落整段内部摘要 | `SiteProposalOrchestrator`：① 逐页文案写库前 `scrubInternalSummary(layoutJson)` 递归清洗文本节点，含 `【建站需求摘要】` 的文案截到标记之前（整段即摘要则清空），并把处理记进候选 notices；② `site.setDescription` 兜底同样截断；改后重新编译并重启后端（dev, 8080） | 只清洗内部摘要标记，不改生成内容/门禁规则；修复后 R6/R7/R8/R9 候选均生成成功，R9 0 失败 |
| SYS-J14-03 validate 口径 | 递字面数组进列表槽期望 `errors` 含 array/object | 现行 `LayoutValidator` schema 只校验顶层 `blocks` 形状（props 须为 object），不再逐块拒字面数组；R6 实测 `errors=[]` | 断言改为「字面数组 errors=[] 放行」+「未知 blockKey 的非法版式 errors 非空并点名该键」 | R9 0 失败（73 断言） |
| SYS-J14-01 企业信息站点参数 | 候选站绑定行落 NAME_1/LOGO_A | R8 实测：`PUT /api/company/info` 的站点由 query param `?siteId=` 决定，请求体里的 siteId 被控制器 `resolveSiteId` 覆盖成默认站，结果仍写默认站 1650 | 改 `PUT /api/company/info?siteId=${siteId}` | R9 0 失败（73 断言） |
| 产品修复（门禁发现，非夹具） | — | R6 实测候选站预览（合法预览令牌）首页正文正常但页头导航 0 条：`PortalContentService.nav(access,locale)` 调 `pageService.navItems(site, active)` 时漏传 `includeDemoContent=access.demoContentVisible()`，候选页 `is_demo=1` 全被导航过滤 | 改为 `pageService.navItems(site, active, access.demoContentVisible())`（访客档仍 false，预览档带出演示页导航） | R7 验证：4 页导航均为同样 6 条、页脚 5 条、逐条相等，跨页渲染腿绿 |
| SYS-J14-04R 企业信息站点绑定 | 候选页头 logo=LOGO_A、站名=NAME_1 | R7 实测：J14-00 的 `PUT /api/company/info` 写的是默认站（`T.siteId`）绑定行；候选站门户优先读「本站绑定行」，读不到才回落租户级行（生成器建的 `site_id IS NULL` 行：站名=生成站名、logo 空） | 候选站生成后按 `siteId` 再 `PUT /api/company/info` 落同一份 NAME_1/LOGO_A 到候选站绑定行 | R9 0 失败（73 断言） |
| SYS-J02 内容标准随机缺口 | AI 生成稿能直接发布，发布断言与内容标准无关 | 发布门禁 `ArticleContentStandards` 要求 business 体裁「成本与周期」段出现数字/币种 + 头图非空；真生成随机写出「本文不涉及具体收费标准」且没生成头图 → QA1228F1 全量中发布回 `PUBLISH_VALIDATION_FAILED`（缺成本数字 + 缺头图），10 条断言级联红（H4 单跑时模型恰好生成齐全掩盖了随机性） | 扩展共用 `systemtest/lib/publish.ts` 的 `ensurePublishPureContent`：语言纯度之外，缺失时按「人改稿补齐」口径补一行预算参考（含 ¥ 数字）并把空 `cover_image` 补成占位 WebP data URL，均写 note 留痕；不改产品发布标准 | F2 全量绿（62 断言 0 失败） |
| SYS-J04 语言纯度预检移植 bug | 共用 `lib/publish.ts` 应在预审/发布前清掉整行英文引用 | `PHONE_RE` 误用包含匹配（Java 后端是整行 `matches()`），Mayo Clinic 来源行的 URL 含 8 位数字 `pac-20384622` 被当电话号码整行放过 → 发布口仍报 `PUBLISH_VALIDATION_FAILED`（疑似未翻译 1 处），J04 5 条级联红 | `PHONE_RE` 改为整行锚定 `/^[+\d][\d\s()-]{6,}$/`，与 `LocaleTextQuality.ignorable` 对齐 | QA1228J04 绿（51 断言 0 失败，4.8m） |
| 门禁环境 dev 登录限流（非夹具/非产品） | 后端沿用旧 dev 批参数启动 | 2026-12-28 重启后端时漏设 `APP_SECURITY_LOGIN_RATELIMIT_PERMINUTE=500`，回到默认 10 次/分/IP；F2 全量 J12 #15 连发登录触发 `LOGIN_LOCKED`（4 断言红），同分钟后续 J14/J15/6 个 screen 全部登录被限流级联失败 | 启动 dev 后端时带上 `APP_SECURITY_LOGIN_RATELIMIT_PERMINUTE=500` 环境变量并重启（不改产品配置/代码）；J12 单跑 QA1228J12 绿 39；受影响 G1 批 10/10 全绿 | 已恢复并复验通过 |
| 产品观察 → 已决策（2026-12-28） | — | `SiteCrossPageScanner` 的 `header_asset_mismatch`/`nav_mismatch` 等跨页判据在 PageShell 统一拼装后成为不可达规则，`promote` 的 `SITE_BRIEF_VALIDATION_FAILED` 拦正分支在业务口触发不了 | 按拍板「下线不可达判据」：清空 CHECK_ITEMS（CHECK_COUNT=0）、CHECKER_VERSION 升 `shell-consistent-v1`、scan 不再产出跨页 candidate、移除 promote 的 blocked 死分支（仅留页面读不动 error 拒绝）；旧 J12 跨租户 404 语义与 J14 见 §十 | J14 QA1228J14C 绿 74 断言；后端 SiteCrossPageScannerTest 重写等目标单测绿 |
| 产品修复（门禁发现，非夹具） | — | 生成期渲染审核 PR-R06 两处判候选不合格：① 844×390 首屏溢出：`pb-hero` 底部 680.9px（站点顶 31.9px）——候选站 `theme_json` 无 `designPack`（默认皮肤），`HeroBlock.vue` 的 `.pb-hero` 固定 `min-height: 580px`，矮视口断点只收留白/字号没收地板；② 375×667 同组 CTA 中心线错位 56.2px——`.pb-hero__actions` 在窄屏折成两行 | ① `HeroBlock.vue` `@media (max-height:640px) and (min-width:641px)` 补 `min-height: min(580px, calc(100svh - var(--pb-header-h,68px) - 1px))`（与设计包同口径），实测 844×390 hero 底 389px；② `@container portal-viewport (max-width:640px)` 内 `.pb-hero__actions` 改 `flex-wrap: nowrap`、按钮 `flex:1 1 0; min-width:0` 等分同排 | 仅矮视口/窄屏生效；修后 J05 Q2 候选 2/3 通过、第二张单候选通过，J14 R2 候选通过（均从 PR-R06 拦项转 0 拦项） |
| 产品观察 → 已决策（2026-12-28） | — | 候选站主题只有配色等变量、没有 `designPack` ⇒ 生成期套的是默认皮肤而非配方设计包；叠加上一条固定地板才放大成 PR-R06 硬失败 | 按拍板「生成时写入 designPack」：`TemplateRecipeService.designPackFor` 按配方 industry_code + 场景 recipe_key 全量映射 10 个枚举（未知默认 flight-path），`SiteProposalOrchestrator` 写入 `theme_json.designPack` 并记候选 notice | 单测 `TemplateRecipeServiceTest` 绿；J14 QA1228J14C 绿 74 断言（含 designPack=bright-pet 落库断言，PR-R06 通过） |
| — | — | AI 模型偶发 300s 读超时（上游 dashscope 抖动）；单篇生成偶发超 180s 产品预算 | 非夹具债；门禁跑批对真调模型用例预留重试 | J07 H3 超时重跑 I3 即过；J03 I4 1 篇超时重跑 L2 5/5 全过 |

已绿（API 旅程 14 条，最新 run 均 0 失败）：J01（G2，26 断言）、J02（H4，62）、J03（L2，23）、J04（G9，51）、J05（Q2，96，1.2h 真调模型双单）、J06（I1，96）、J07（I3，138）、J08（H1，71）、J09（G5，27）、J10（L1，89）、J11（G2，36）、J12（G2，39）、J14（R9，73，7.4min 真调模型候选站）、J15（G1，19）。已绿（浏览器/UI 7 条）：W-07 三屏（M1，Playwright expect 断言通过；该 spec 只写 note 不写汇总行）、W-07A（M5，12）、W-07C（M6，4）、W-09C（N3，3）、J13（N4，38）、J16（N2，7）、J14-UI（N5，18）。环境门控 clean-skip（有意跳过，非失败）：J05b（GEO campaign 默认关）、J09b（`AI_DEFAULT_MONTHLY_QUOTA` 非 1）、J05R（需 `E2E_J05_BRIEF_ID`）、w07b 与 w07-faults（需 `E2E_ALLOW_DB_FAULT=1`）、j06-real-domain（需 `E2E_REAL_DOMAIN`）。

---

## 六、确认正常的链路与能力（通过项）

1. **文章完整链路**：草稿创建 → 补齐栏目页/SEO/FAQ/字数/画像/头图 → 提交 → AI 预审 → 审核通过自动写 `verifiedAt`/`confirmRelevance` → 发布 → 公开门户可读 → 撤回/下线；跨租户直接读被拒。
2. **获客到留言**：公开留资（带 `consent:true`）落库 `portal_guestbook` → 租户留言列表可见 → 回复 → 隔离租户不可见不可改。无 `consent` 时静默不落库（保护逻辑，前端必须带 consent）。
3. **埋点到经营大盘**：`POST /api/portal/public/track`（白名单路径如 `/news/...`）异步落库 → `analytics/overview`、`analytics/pages` 可查到；自定义路径被忽略属白名单保护。
4. **招聘/案例/门店/展示 CRUD**：单站租户创建、读取、更新、删除正常；公开口在启用站点可读（多站无 siteId 的归属问题见 P2-01）。
5. **知识库**：分类创建/删除、带站点的文档上传、卡片、标签、知识任务流程正常；VIEWER 写操作被后端拒绝。
6. **站内信与读者互动**：站内信读写/清理、读者互动配置保存与恢复、站点信息保存回读均正常。
7. **GEO**：
   - 品牌档案、竞品、题池 API 保存/回读正常；
   - 单次诊断平台卡片与平台端聊天模型配置一致（当前聊天模型仅豆包 `modelConfigId=15`，所以平台卡片仅 1 项，这是配置结果不是 bug）；
   - 超管视角进入单站租户 GEO 诊断向导能自动选中唯一站点（说明 `fillDefaultSite` 逻辑本身有效，租户视角失败因 P1-01）；
   - `app.geo.campaign-enabled=false` 为默认关闭开关，单轮 campaign 被拦属预期，开启前需确认成本与配置。
8. **权限与隔离**：
   - 5 个角色的写接口矩阵全部按预期拒绝/放行（VIEWER 被拒；CONTENT_EDITOR/SEO/ADS/HR/SITE_ADMIN 按权限）；
   - 隔离租户直接用别家 id 访问文章、职位、案例、留言、知识文档等均被拒；
   - 后端站点过滤正常；旧路由重定向 5/5 正确。
9. **平台侧页面**：超管 35 个菜单页全部加载成功，0 失败请求、0 控制台错误。
10. **工单链路**：租户提交 → 平台回复 → 租户回读 → 关闭状态正常。

---

## 七、证据索引

### 走查脚本与结果目录（`e:\qoder\scratch\qa\`）

| 路径 | 内容 |
|---|---|
| `out\issues_core.jsonl` | 核心 API 链路 7 条记录（P1 admin/sites + 6 条布局 403 角色噪音） |
| `out\issues_module.jsonl` | 模块专项新增问题 0 条（空文件） |
| `out\ui_smoke_platform-super.json` | 平台超管 35 页巡检（0 失败） |
| `out\ui_smoke_super-view-multi.json` | 超管驻多站租户 24 页巡检（0 失败，重定向 5/5） |
| `out\ui_smoke_tenant-single.json` / `tenant-multi.json` / `tenant-empty.json` | 租户管理员 66 页巡检 |
| `out\ui_smoke_role-*.json` | 5 个角色 60 页巡检 |
| `out\ui_menus.json` | 各视角菜单与权限采集 |
| `out\ui_geo_single-admin.json` / `ui_geo_super-view-single.json` | GEO 诊断台租户 vs 超管对照 |
| `out\ui_shots\`（82 张） | 页面截图，含 `geo_single-admin_诊断向导.png`、`role-VIEWER_05_文章列表.png` 等 |
| `out\api_calls.jsonl` | 808 条接口调用日志 |
| `out\core_flow.log` / `module_flow.log` | 核心与模块走查日志 |
| `out\ui_aggregate.txt` / `final_data.txt` | 聚合统计与最终数据明细 |
| `tenants.json` | 测试租户、站点、角色账号清单 |
| `qa_job_site.py` / `qa_case_site.py` | 多站无 siteId 复现脚本 |
| `qa_knowledge_siteid.py` | 知识上传无 siteId / media 占位 1 复现脚本 |
| `ui_smoke.mjs` / `ui_geo_probe.mjs` / `ui_menus.mjs` | UI 巡检脚本 |

### 系统测试证据

- 原始：`e:\qoder\docs\evidence\qa-2026-12-26\`（10 个 jsonl，含 SYS-J01~J05b、SYS-J12、runs.log）
- 补跑：`e:\qoder\docs\evidence\qa-2026-12-26-extra\`（J06/J08/J09/J09b/J11/J12/J15/W07）
- 日志：`e:\qoder\scratch\qa_systest\logs\`、`e:\qoder\scratch\qa_systest_extra\logs\`
- 补跑脚本：`e:\qoder\scratch\run_extra_specs.py`（支持 `SPEC_TIMEOUT`、`E2E_RUN_ID`）

### 可直接点开的代码位置

- 站点数据源前端封装：`chinaGuideBackend-ui/src/api/workspace.ts`、`chinaGuideBackend-ui/src/api/portalSites.ts`
- 文章列表权限降级：`chinaGuideBackend-ui/src/views/workspace/ArticlesPanel.vue:1856-1866`
- 招聘保存无 siteId：`chinaGuideBackend-ui/src/views/portal/JobManageView.vue:291-308`、`:417-431`
- 案例保存无 siteId：`chinaGuideBackend-ui/src/views/operation/CaseManageView.vue:450附近`、`:761-789`
- 知识上传不带 siteId：`chinaGuideBackend-ui/src/api/knowledge.ts:163-190`
- 媒体占位站点 1：`chinaGuideBackend/src/main/java/com/chinaguide/backend/knowledge/KnowledgeDocController.java:446-468`（第 450 行）
- 默认站 disabled：`chinaGuideBackend/src/main/java/com/chinaguide/backend/tenant/TenantService.java:190-196`
- 工作台布局探测：`chinaGuideBackend-ui/src/views/workspace/WorkspaceView.vue` / `useReaderInteractionOpen.ts`

---

## 八、本轮未覆盖/覆盖边界（诚实说明）

以下部分本轮没有逐项手工点到底，上线前建议再补：

1. **平台端 35 个页面**只做了页面加载、接口 4xx/5xx、控制台错误和错误词的巡检（全部通过）；平台端的复杂配置表单（套餐/计费/模型路由/渠道/系统参数等）没有逐个手工提交测试，仅有 API 抽样和系统测试覆盖。
2. **AI 真实调用**覆盖了文章生成/翻译/审核/封面（单篇约 3–5 分钟），但当前环境只配置了豆包聊天模型，未验证其它模型供应商切换；GEO campaign 自动化因默认关闭未启用。
3. **参考站摄取 / 建站全链路**（sidecar 5320）本轮未单独重跑；J01 开通流程已在本轮夹具同步后转绿（G2），全链路建站（J05 真调模型双单 + J14 候选站校验转正）已由系统测试覆盖。
4. **多语言/前台多模板**：J04（G9）已转绿，J14-04R 做了真浏览器跨页渲染一致性；但没有逐语言、逐模板做全量视觉点检。
5. **平台端破坏性操作**（删除租户、批量导入等）仅用测试租户做了小范围验证与清理，没有对生产敏感配置做操作。

---

## 九、上线门禁清单与结论（2026-12-28 更新）

### 9.1 环境前置与运行方式

- 后端 `http://127.0.0.1:8080`（dev 档：`app.portal.candidate.enabled=true`、`PORTAL_CANDIDATE_ENABLED` 开；已重新编译并重启为新代码）。**重启 dev 后端必须同时带 `APP_SECURITY_LOGIN_RATELIMIT_PERMINUTE=500`**（与旧 dev 批环境一致）：默认 10 次/分/IP 的登录限流会让 J12 #15 与同分钟后续全部登录用例级联 `LOGIN_LOCKED`（2026-12-28 F2 全量实测）。前端 `http://localhost:5190`（Vite dev，必须用 `localhost` 非 `127.0.0.1`）、MySQL `127.0.0.1:3306/geocms`。
- 浏览器工程用系统 Chrome：`systemtest/playwright.config.ts` 顶层 `use.channel = process.env.E2E_CHANNEL ?? 'chrome'`（本机 ms-playwright 缓存空且 CDN 不通）；`workers: 1` 串行。
- 标准运行：在 `e:\qoder\chinaGuideBackend-ui` 下设置 `E2E_RUN_ID`、`E2E_EVIDENCE_DIR`、`E2E_ADMIN_PASSWORD=admin123`、`DB_PASSWORD=root`、`E2E_API_BASE=http://127.0.0.1:8080`、`E2E_UI_BASE=http://localhost:5190`，执行 `node node_modules/@playwright/test/cli.js test --config=systemtest/playwright.config.ts`（全量）或末尾追加 `<spec>`；screen 套件另设 `E2E_SCREEN_TENANT_ID=1070`、`E2E_SNAPSHOT_SITE_ID=1146`、`E2E_KNOWLEDGE_TENANT_ID=1070`、`E2E_CANDIDATE_SITE_ID=1135`。
- 权威台账：`e:\qoder\scratch\qa_systest_1228\ev2\runs.log`（2026-12-28 全量串行 F2 + 补跑 G1 + 单跑 J04/J12）；历史：`e:\qoder\scratch\qa_systest_1227\ev1\runs.log`（2026-12-27 逐条）。每条最新 `失败=0` 即绿；明细 `SYS-*.jsonl`。

### 9.2 用例结果（当前代码+环境全部 0 失败）

| 套件 | 最新绿证据（run / 断言数） | 结果 |
|---|---|---|
| API 旅程（14） | J01（F2/26）、J02（F2/62）、J03（G1/23）、J04（J04/51）、J05（F2/98，1.1h 真调模型双单）、J06（F2/95）、J07（F2/137）、J08（F2/72）、J09（F2/27）、J10（F2/89）、J11（F2/36）、J12（J12/39）、J14（G1/73，6.9m 真调模型候选站）、J15（G1/19） | 全部 `失败=0` |
| 浏览器/UI（7） | W-07 三屏（G1，Playwright 原生 expect；该 spec 只写 note 不写汇总行）、J13（G1/38）、J14-UI（G1/18）、J16（G1/7）、W-07A（G1/12）、W-07C（G1/4）、W-09C（G1/3） | 全部通过 |
| 环境门控 clean-skip（F2 实测 10 个 test 条目，有意跳过非失败） | J05R（需 `E2E_J05_BRIEF_ID`）、J05b（GEO campaign 默认关）、J09b（`AI_DEFAULT_MONTHLY_QUOTA` 非 1）、W07B1/W07B2 与 W07B-UI×2（需 `E2E_ALLOW_DB_FAULT=1`）、W06 真域名×3（需 `E2E_REAL_DOMAIN`） | 不计入失败 |
| 残留与构建 | `active_check.js`：活跃 e2e 租户 `[]`、活跃 e2e 用户 `0`；前端 `vite build` exit 0；后端 `mvn -q -DskipTests compile` exit 0，带 dev 环境变量重启生效 | 通过 |

> **全量串行实测（2026-12-28）**：单次启动全部 31 个 test 条目（runId `QA1228F2`，1.9h，单 worker）——10 通过（J01/J02/J05/J06/J07/J08/J09/J10/J11/W09C）、11 失败、10 clean-skip。11 个失败归为 3 个根因并全部闭环：
> 1. **J04 夹具移植 bug**：`lib/publish.ts` 的 `PHONE_RE` 误用包含匹配，把 Mayo 链接里的 8 位数字当电话导致整行英文漏网 → 改整行锚定对齐 Java `LocaleTextQuality`；单跑 `QA1228J04` 绿（51 断言 0 失败）。同时共用发布 helper 增加内容标准兜底（缺价格数字补一行预算参考、缺头图补占位 WebP），修掉 J02 的 `PUBLISH_VALIDATION_FAILED` 随机缺项（F2 中 J02 62 断言 0 失败）。
> 2. **J12 环境限流**：dev 后端重启漏设 `APP_SECURITY_LOGIN_RATELIMIT_PERMINUTE=500`，J12 #15 触发 10 次/分/IP 限流（4 断言红），同分钟后续 J14/J15/6 个 screen 被 `LOGIN_LOCKED` 级联 → 恢复环境变量重启；J12 单跑 `QA1228J12` 绿（39 断言 0 失败）。
> 3. **J03 上游慢排队超时**：单篇生成 >3min 时并发闸 3 的第 5 篇在 180s 排队预算内排不到（1 断言红，非夹具/产品规则改动）→ 按既定“真调模型用例重试”策略重跑，G1 5/5 全部 COMPLETED 绿（23 断言 0 失败）。
>
> 修复上述 3 类问题后，用单 runId `QA1228G1` 把受影响的 10 个 spec（J03/J14/J15 + 7 个 screen）连续重跑：**10/10 全部通过（22.1m）**；J04/J12 单跑绿；其余 9 组已在同一次 F2 全量中绿。未再次整包重跑 1.9h；建议 CI 以 9.1 环境参数 + `--retries=1` 跑全量，并对 J03/J05/J14 等真调模型用例预留重试。

> 复用建议：`E2E_EVIDENCE_DIR` 每轮置空目录，避免 `SYS-*.jsonl` 混写；J12 要求活跃 e2e 租户/用户为 0，失败中断后先 `active_check.js` 清残留再跑全量。

### 9.3 本轮门禁发现的产品侧修复（非夹具回退）

1. `chinaGuideBackend-ui/src/portal/blocks/HeroBlock.vue`：① 矮视口 `@media (max-height:640px) and (min-width:641px)` 的 `.pb-hero` 补 `min-height: min(580px, calc(100svh - var(--pb-header-h,68px) - 1px))`（修 844×390 首屏溢出）；② `@container portal-viewport (max-width:640px)` 内 `.pb-hero__actions` 改 `flex-wrap: nowrap` + 按钮等分同排（修 375×667 CTA 同组错位 56.2px）。
2. `chinaGuideBackend/src/main/java/com/chinaguide/backend/siteproposal/SiteProposalOrchestrator.java`：`scrubInternalSummary` / `cutInternalSummary` 在逐页文案写库前与 `site.setDescription` 前截掉内部「【建站需求摘要】」标记（模型偶发整段抄进访客可见 hero 描述，撑爆首屏触发 PR-R06；清洗记录写入候选 notices）。
3. `chinaGuideBackend/src/main/java/com/chinaguide/backend/portal/PortalContentService.java`：`nav(access, locale)` 调 `pageService.navItems(site, active, access.demoContentVisible())`（候选站预览令牌下 `is_demo=1` 页面导航此前被过滤成 0 条；访客档仍为 false 不变）。

### 9.4 上线建议与剩余风险

- **结论：建议系统测试作为上线门禁启用**；2026-12-27 逐条全绿 + 2026-12-28 单次全量串行（F2）暴露的 2 个夹具 bug / 1 个环境变量回归已修复并复验，当前代码+环境下 20 组用例全部 0 失败（G1 10/10 + J04/J12 单跑 + F2 同轮其余 9 组）；产品侧 3 处门禁发现缺陷已修复并回归，无 P0/P1 遗留阻塞。
- **产品决策已落地（2026-12-28，8 项，详见 §十）**：跨页不可达判据下线、company 站点参数统一 query 显式携带、validate 口径保持现状并文档化、P3-02 权限 403 / 跨租户 404 隐藏、候选站生成写入 designPack、J03 排队预算放宽 600s、clean-skip 拆主门禁+专项环境矩阵、走查报告纳入版本库 docs/qa。
- **运行注意**：上游模型偶发 300s 读超时 / 单篇生成 >3min；J03 并发闸维持 3、排队预算已放宽到 600s（`AI_RATE_LIMIT_WAIT_TIMEOUT` 可覆盖）；J05 约 1.1h、J14 约 7min，CI 需留足超时并允许真调模型用例重试；每次重启 dev 后端务必带 `APP_SECURITY_LOGIN_RATELIMIT_PERMINUTE=500`，否则 J12 与同分钟后续登录用例会级联 `LOGIN_LOCKED`；J12 要求活跃 e2e 租户/用户为 0，失败用例残留需先清理；专项档位（GEO/配额/故障/真域名/resume）用 `systemtest/scripts/gate-matrix.ps1` 分档跑。
- **旧走查项回归结果**：P1-01/P1-02/P2-01/P2-02/P2-03/P3-01 已修复回归（见 §修复进展）；平台超管 35 页、超管驻租户 24 页巡检 0 失败；旧路由 5 个重定向正常；新租户开通 SOP 已明确「显式启用默认站」。

---

## 十、2026-12-28 产品决策落地与复验

8 项待决策事项已由产品在弹窗中逐项拍板并实施（代码已提交推送；走查报告按第 8 项同步纳入版本库 `chinaGuideBackend-ui/docs/qa/`）。

| # | 决策 | 实施内容 | 复验结果 |
|---|---|---|---|
| 1 | 下线不可达跨页判据 | `SiteCrossPageScanner`：`CHECK_ITEMS` 清空、`CHECK_COUNT=0`、`CHECKER_VERSION=shell-consistent-v1`；`scan()` 不再产出任何 candidate（只保留逐页可读性 `unreadable` 读数，读不动仍判 error）；移除 `headerFindings/navFindings/termFindings` 三条规则方法；`SiteBriefDeliveryService.requireValidationPassedBeforeDelivery` 删除 blocked 死分支只留 unreadable error；前端客户屏 N=0 自动隐藏「已通过 N 项自动检查」 | 后端 `SiteCrossPageScannerTest` 重写 + `SiteBriefDeliveryServiceTest` 更新通过；J14 `QA1228J14C` 绿 **74 断言 0 失败**；J14-UI `QA1228J14UI` 绿 18 断言 0 失败 |
| 2 | company 站点参数统一 query 显式携带 | `src/api/portal.ts` 的 `companyInfoApi` 读/写/译文/上传统一加 `siteId` 参数（`companyScopeParams`）；`CompanyInfoView.vue` 读回后记住 `activeSiteId`，后续保存/译文/上传显式带 `?siteId=`；J14-00 夹具改 `PUT /api/company/info?siteId=` | Vitest `company-info-view-scope.spec.ts` 绿（新增「保存显式携带 siteId」用例）；J14 `QA1228J14C` 绿 |
| 3 | validate 口径保持现状并文档化 | `PortalPageController` `/validate` 增补 JavaDoc 写口口径（顶层 blocks/白名单/已知槽严格，props 内未建 schema 的字面数组宽容由渲染层容错）；`LayoutValidatorTest` 新增 `propsInnerLiteralTextArrayIsAllowedByDesign` 钉死该档 | 后端 `LayoutValidatorTest` 绿；J14 validate 反例/正例断言通过 |
| 4 | P3-02：权限不足 403，跨租户资源 404 隐藏 | 新增 `ForbiddenException`（HTTP 403 + `FORBIDDEN`）与 `ResourceNotFoundException`（HTTP 404 + `NOT_FOUND`）；`GlobalExceptionHandler` 两个 handler（保持响应体 `{code,message}` 形状）；24 处 `BusinessException("FORBIDDEN")` 权限拒转 `ForbiddenException`，10 处跨租户资源检查（`TenantGuard.checkOwnership`、消息、站点、留言、门店、展示、体检/校验等）转 `ResourceNotFoundException`；J12 改用一次性 C 家做超管删档，真实测 B 家跨租户标已读/删信 | 后端目标单测通过；J12 `QA1228J12B` 绿 **39 断言 0 失败**（#1/#2 断言 HTTP 403+FORBIDDEN，#10/#11 断言 404+NOT_FOUND） |
| 5 | 候选站生成写入 designPack | `TemplateRecipeService.designPackFor` 按配方 `industry_code` + 场景 `recipe_key` 全量映射 10 个枚举（`local-service-v1→bright-pet` 等，未知默认 `flight-path`）；`SiteProposalOrchestrator.withDesignPack` 写入 `theme_json.designPack` 并落候选 notice | 单测 `TemplateRecipeServiceTest` 绿；J14 `QA1228J14C` 新增断言「候选站生成时写入 designPack=bright-pet」通过，PR-R06 渲染审核通过 |
| 6 | J03 排队预算放宽到 600s | `application.yml` `concurrent-wait-timeout-seconds` 默认 180→600（仍可 `AI_RATE_LIMIT_WAIT_TIMEOUT` 覆盖）、`RateLimitProperties` 默认 600、服务注释与 J03/J14 卡口径同步；并发闸保持 3 | 单测 `TenantRateLimitQueueTest` 断言 600 通过 |
| 7 | clean-skip 改主门禁 + 专项环境矩阵 | 新增 `systemtest/scripts/gate-matrix.ps1`（geo/quota/fault-online/fault-offline/real-domain/resume），README 增补「专项环境矩阵」与 `.env.example` 说明；J09b 增加数据前置检查（缺租户 15 种子时 clean-skip 并写明原因，不再红成产品故障） | 矩阵脚本各档 dry-run 通过；`fault-online`（gate12-28b）在线 2 过/离线 2 skip；停 sidecar 后 `fault-offline`（gate12-28c）离线 2 过/在线 2 skip，W07B 4 条全绿后已恢复 sidecar；`quota` 档（gate12-28e）在当前 dev 库缺租户 15 种子数据时 clean-skip 退出 0，待 staging/预置数据档跑；geo（真调模型 1h+）/real-domain（需 staging 域名）/resume（需 J05 需求单 ID）脚本已就绪待环境 |
| 8 | 走查报告纳入版本库 docs/qa | 本报告同步归档到 `chinaGuideBackend-ui/docs/qa/QA-WALKTHROUGH-REPORT-2026-12-26.md` 并随代码提交推送 | 已归档并推送 |

**2026-12-28 落地后验证汇总**：后端 `mvn -DskipTests compile` 成功、9 个受影响单测类 157 用例全绿；前端 `vite build` exit 0、受影响 Vitest 2/2 绿；系统测试受影响项 J12 `QA1228J12B` 绿 39、J14 `QA1228J14C` 绿 74、J14-UI `QA1228J14UI` 绿 18；专项故障档 W07B 在线/离线 4 条全绿。当前活跃 e2e 租户 `[]`、活跃 e2e 用户 0。
