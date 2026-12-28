# Spec-K 系统测试 runner（P0 骨架，2026-10-03 已过门禁）

`docs/SYSTEM_TEST_SPEC.md` §8 的 P0 出口：runner + 种子 + §5 用例格式 + 矩阵模板，跑通 J-01 与 J-12。
**门禁结果与打分矩阵**在 `E:\qoder\docs\SYSTEM_TEST_REPORT.md`（B-5a 那张表）；证据目录 `E:\qoder\docs\evidence\system-2026-10-03\p0\`。
这套东西**不是** `src/**` 的组件测试，走 `@playwright/test`。
两个 runner 的分界是**显式**的，不是靠文件名猜的：`vitest.config.ts` 里 `exclude: ['systemtest/**']`。
（原先写的是「vitest 只吃 `src/**/*.spec.ts`，所以互不污染」—— 实测是假的：vitest 默认 include 会把
`systemtest/specs/journey-*.spec.ts` 捡走，2 档因缺 `E2E_RUN_ID` 直接收集失败。加了 exclude 之后 `npx vitest run` = 110 档 1440 例全绿。）

## 跑法（dev 后端 + 专用探针租户）

先按 `systemtest/.env.example` 建一份 `.env`（不进仓库），把这一轮的变量填进去；PowerShell 里逐条 `$env:...=...`，
bash 里 `export ...`。最少要这五个：`E2E_RUN_ID` / `E2E_EVIDENCE_DIR` / `E2E_ADMIN_PASSWORD` / `DB_PASSWORD` /
`E2E_UI_BASE`（vite 只监听 `::1`，所以写 `http://localhost:5190`，不是 127.0.0.1）。

```sh
npx playwright install chromium                        # 或 npm run test:e2e:prepare；二进制缺失时六屏会 0s 红
export E2E_RUN_ID="$(date +%m%d-%H%M%S)"             # 数据前缀 E2E-<runId>，一轮一个，不跟上一轮撞唯一索引
export E2E_EVIDENCE_DIR="E:/qoder/docs/evidence/system-2026-12-11/b5"
cd /e/qoder/chinaGuideBackend-ui/systemtest
npx playwright test specs/journey-j02-content-loop.spec.ts   # 或一把跑：npx playwright test
```

E2E 必须跑「当前代码」：后端代码改动后要用新进程（可另起 `--server.port=8081`，E2E_API_BASE 指过去），
不要拿一个几天前启动的 dev 实例当被测对象——本轮 J02 就吃过一次「源码修了、8080 还是旧构建」的亏。

## 专项环境矩阵（2026-12-28 拍板，补齐 clean-skip 覆盖）

6 类环境门控用例的前置条件互相冲突（不能与主门禁同一后端进程/同一次全量同时满足），按档位分开跑，
脚本 `systemtest/scripts/gate-matrix.ps1` 把环境变量与证据目录收口到 `systemtest/out/gate-<runId>/`：

| 档位 | 额外前置 | 跑什么 |
|---|---|---|
| `geo` | 后端 `GEO_CAMPAIGN_ENABLED=true` | `journey-j05b-geo-loop.spec.ts`（真调模型，约 1h+） |
| `quota` | 后端 `AI_DEFAULT_MONTHLY_QUOTA=1`，租户 15 delivered 且无 ACTIVE 套餐 | `journey-j09b-quota-gate.spec.ts` |
| `fault-online` | `E2E_ALLOW_DB_FAULT=1` + sidecar 7071 在线 | `journey-w07-faults.spec.ts`、`screen-w07b-publish-ui.spec.ts`（在线组跑、离线组 skip） |
| `fault-offline` | `E2E_ALLOW_DB_FAULT=1` + 先停 sidecar 7071 | 同上（离线/例外发布组跑、在线组 skip） |
| `real-domain` | prod-like staging + `E2E_REAL_DOMAIN` / `E2E_REAL_DOMAIN_BASE` | `screen-j06-real-domain.spec.ts` |
| `resume` | 传 `-J05BriefId/-J05TenantId/-J05TenantCode`（J05 跑完留下的需求单） | `journey-j05-resume.spec.ts` |

```powershell
# 在 chinaGuideBackend-ui 目录
powershell -File systemtest/scripts/gate-matrix.ps1 -Mode geo
powershell -File systemtest/scripts/gate-matrix.ps1 -Mode quota
powershell -File systemtest/scripts/gate-matrix.ps1 -Mode fault-online
# 人工停 sidecar 7071 后：
powershell -File systemtest/scripts/gate-matrix.ps1 -Mode fault-offline
powershell -File systemtest/scripts/gate-matrix.ps1 -Mode real-domain
powershell -File systemtest/scripts/gate-matrix.ps1 -Mode resume -J05BriefId 123 -J05TenantId 45 -J05TenantCode E2E-xxx
```

常规主门禁仍需在启动 dev 后端时带 `APP_SECURITY_LOGIN_RATELIMIT_PERMINUTE=500`（否则 J12 与同分钟后续登录用例级联 `LOGIN_LOCKED`）。

## 目录

| 路径 | 干什么 |
|---|---|
| `playwright.config.ts` | 两个 project：`journey-*.spec.ts` 走 API（不开浏览器），`screen-*.spec.ts` 走 chromium（Q-3=3b 那 6 屏） |
| `lib/env.ts` | 唯一读 env 的地方；口令类一律 required()，缺就停 |
| `lib/api.ts` | 带租户声明头的 HTTP 客户端；每条请求/响应落进证据 JSONL；`password/token/secret` 字段进文件前打码 |
| `lib/db.ts` | **只读** SQL 断言与残留清点。写一律走业务接口 —— 直改库等于把「接口放不放人」测成假的 |
| `lib/journal.ts` | §5 那张统一用例卡（`card()`）+ 断言即落盘（`check()`/`expect()`），失败清单在 `assertClean()` 抛出 |
| `lib/seed.ts` | 探针租户/探针账号按业务接口开通与下线；角色 id 现场按 code 查，不写死 |
| `specs/journey-j01-provision.spec.ts` | SYS-J01 开通一家企业并跑到可交付（G-02、G-13） |
| `specs/journey-j12-isolation.spec.ts` | SYS-J12 隔离/鉴权/留痕 12 个高危口矩阵 |
| `specs/journey-j02-content-loop.spec.ts` | SYS-J02 内容生产闭环：关键词→蒸馏→AI 候选→人改→审核→门户读得到（G-03） |
| `specs/journey-j03-daily-output.spec.ts` | SYS-J03 每日产出：一次点 5 篇能不能都成 + 完全不动它会不会自己长出稿子（G-04） |
| `specs/journey-j04-review-i18n.spec.ts` | SYS-J04 两级审核与多语言：AI 预审不越权推状态、翻译按参数出稿、门户那一篇是谁（G-05、G-06） |
| `specs/journey-j10-ai-trace.spec.ts` | SYS-J10 AI 留痕与失败面：四要素、坏模型不吞错、生成那一跳的留痕缺口（G-12） |
| `specs/journey-j11-modules.spec.ts` | SYS-J11 官网六模块通用能力：后台写一行→自己的读口点得到→删了就读不到（G-13） |
| `specs/journey-j09-billing-reconcile.spec.ts` | SYS-J09 计费对账：一笔真扣费三方同源 + 四条现账普查（G-02「能计费」） |
| `specs/journey-j09b-quota-gate.spec.ts` | SYS-J09b 水位闸与两池分账：429 零留痕、GEO 池与通用池同屏并存（N-02） |
| `specs/journey-j05-site-build-delivery.spec.ts` | SYS-J05 建站交付链：前采→三套候选→预览令牌→客户选定→转正交棒→交付后运营与计费（G-02「能交付」、N-03） |
| `specs/journey-j05b-geo-loop.spec.ts` | SYS-J05b GEO 诊断闭环：品牌档案→计划→轮次→判定→机会→四动作各真落一次→发布后机会自己变已发布→SOV 翻得动（N-01） |
| `specs/screen-j13-screens.spec.ts` | SYS-J13 后台六屏浏览器重放：真实控件点到底、控制台不许报错（N-04、N-05） |

## 数据纪律（spec §7）

真实租户（1、15 等）只读；本轮所有写都在 `E2E-<runId>` 前缀的探针租户与探针账号里。
收尾用业务口 `DELETE /api/admin/tenants/{id}` 软删 —— 软删行继续占 `code`/`username` 唯一索引，
所以**重跑必须换 `E2E_RUN_ID`**；每轮结尾会报一次逐表残留数，那个数进报告不进沉默。

四条用一把跑法跑出来的规矩（违反的代价都实测过，别改回去）：

1. **一条 journey 的种子 tag 要带用例号**（`J01A` / `J12A`，不是 `A`）。一次 `playwright test` 里多条旅程共用同一个
   `E2E_RUN_ID`，而 `TENANT_CODE_EXISTS` 连软删行一起算 —— 共用 `A` 时第二条会在建租户那步撞死（run 1003-111011 实测）。
2. **逐轮留档，别只留最后一次**。`assertClean()` 会把本轮日志另存成 `SYS-J<nn>.<runId>.jsonl` 并往 `runs.log` 加一行；
   「可重放」是门禁（Q-8=8a）的原话，只留最后一轮等于没证明重放过。
3. **超管动别家的账号要先站到那一家**：`AdminUserController.requireUser` 比的是行归属，平台档身份直接 `?tenantId=` 指过去，
   创建能过、授角色会被判「无权限操作该用户」（J-12 run 3 就是这么红的）。`lib/seed.ts` 里那两处 `withTenant()` 就是界面右上角切租户做的事。
4. **判「这一发被拒了」一律比 `code`，不许拿 `status` 当判据**（Q-P6b，2026-10-06 拍板「不动代码，写死纪律」）。
   同一个「拒」在四个地方是四种 HTTP 形状，`status` 只反映抛的是哪一类异常，不反映拒没拒：

   | 形状 | 哪一路 | 实测出处 |
   | --- | --- | --- |
   | `403` + `PERMISSION_DENIED` | 权限闸（`GeoCampaignService` 的 `@RequiresPermission` 那一路先拦） | `system-2026-10-04/p6/SYS-J09b.1004-112408.jsonl:41`（`POST /api/geo/campaign/12/run`，「缺少权限: geo:campaign:run」） |
   | `403` + `FORBIDDEN` | 权限不足统一口径（2026-12-28 P3-02 拍板：`ForbiddenException` / `AdminAuthUtils.checkSuperAdmin` 等；响应体形状不变） | `SYS-J12` #1 租户开通、#2 删档、#3 审计日志等 |
   | `404` + `NOT_FOUND` | 跨租户资源按不存在隐藏（2026-12-28 P3-02 拍板：`ResourceNotFoundException`，不暴露别家资源是否存在） | `SYS-J12` #10/#11 跨租户标已读/删信、`TenantGuard.checkOwnership` |
   | `200` + `GEO_CAMPAIGN_GATE_DENIED` / `GEO_OPPORTUNITY_GATE_DENIED` | GEO 两池水位闸（`gateNotice` 排在 `checkQuota` 之前，自己拼拒词） | 本轮 `p9f/SYS-J09b.1006-120831-p9f.jsonl:48`；机会那路 `system-2026-10-04/p7/SYS-J05b.1004-152827.jsonl` |
   | `429` + `QUOTA_EXCEEDED` | 通用池水位闸（`QuotaExceededException` 走全局异常处理器） | `p9f/SYS-J09b.1006-120831-p9f.jsonl:18`、`:64` |
   | `401` + `UNAUTHORIZED` | 没带 token | `p9f-reconcile/J-anon.json`（2026-10-06） |
   | `400` + `MISSING_PARAM` | 必填 query 参数缺失/空串（Spring 参数绑定先拦，业务层那条同款判据在 HTTP 面轮不到） | `p9f-reconcile/D-empty-tenantId.json`、`E-missing-tenantId.json` |


   反面代价：J09b 里「GEO 池拒」与「通用池拒」断言同一次「钱不够」，若都写成 `expect(status, 429)`，
   GEO 那一条会假绿或假红（它回的是 200）。业务码 `code` 两边都稳定，所以判据只认它 + 拒词原文。
   （2026-10-06 现场：`429/QUOTA_EXCEEDED` 与 `200/GEO_CAMPAIGN_GATE_DENIED` 各一条，两形并存于同一轮同一租户。）

证据文件里不落明文：`lib/api.ts` 的 `reqHeaders` / `reqBody` / `data` 三处都过 `redact()`（键名命中 `password|token|secret` 即遮）。
这两条都曾实测打穿过一次 —— 接线前 run 111632/111743 的证据里有过口令与 JWT，`docs/SYSTEM_TEST_REPORT.md` §0 与 §3 第 8 条留了痕迹。
