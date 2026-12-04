# Round 7：发布/栏目生命周期、权限与安全、深水区只读验收（2026-11-17）

环境：后端 8080（dev）、前端 5190、租户 1070、站点 1146（公开码 `brief-1690-a2-c2`）。
所有脚本都用临时数据（唯一 slug/用户名/标签），跑完即删除；脚本只用系统接口，不手写页面、不改正式内容。

## 结果总览

| 脚本 | 覆盖 | 结果 |
|---|---|---|
| `publish-lifecycle.mjs` | 建稿→送审→通过→定时入队（缺发布时间被拒）→队列可见→改优先级→取消（文章退回 approved）→再入队→publish-now→公开可见→撤回→公开 404→删除 | **13/13 PASS** |
| `scheduled-fire.mjs` | 排期 +1 分钟，等待调度器自己发（不点 publish-now）→ 文章 published、队列 success、公开 200 | **7/7 PASS**（等待 92 秒） |
| `column-lifecycle.mjs` | 建临时栏目→公开/导航/sitemap/llms 可见→改 slug（旧地址 404、新地址 200、全站链接换新）→改版式生成 v2→回滚 v1→下线（公开/全站撤下）→重新发布→已发布直接删被拒→下线后删除→列表消失 | **26/26 PASS** |
| `permissions-security.mjs` | 建 VIEWER 用户→读文章/门户页→写文章/建栏目/传素材→非超管重置密码→未登录→跨租户读写→重置密码/旧密码失效/新密码可登录→自重置被拒→禁用后登录被拒→11 次失败锁定→内容编辑建稿/读栏目/传图不误伤 | **28/28 PASS** |
| `portal-content-deep-smoke.mjs` | Banner 新建/详情/编辑/停用/启用/排序/删除；知识标签新建/删除；30 个深水区读口（知识卡片/图谱/分类/任务/检索、区块/骨架/皮肤/装配/参考站/引用探测/引用统计、运营案例、GEO 活动/词表、通知、报警规则/记录、审计、AI 模型配置、提示词模板、钱包/发票/流水、存储配置、巡检、工单、客服） | **40/40 PASS** |
| `load-idempotency.mjs` | 公开文章列表 200 次并发 10、工作台统计 100 次并发 5；补图接口对已有图文章连调两次 | **4/4 PASS**：公开读 avg 97ms / p95 180ms；工作台 avg 499ms / p95 799ms；两次补图均 added=0 且正文长度不变 |
| `upload-security.mjs` | SVG/HTML/TXT 伪素材、路径穿越文件名、正常 PNG | **修复前 2/7，修复后 6/6 PASS** |

## 发现（按严重度）

### P0-1 只读角色可以写文章（已修）
- 修复前：VIEWER 权限码为 0，登录后 `POST /api/articles` 返回 200，实际建出文章。
- 修复：① `V220__round7_role_permissions.sql` 幂等补齐角色矩阵——CONTENT_EDITOR 增加 `article:manage`/`content:output:manage|view`/`keyword:manage|view`/`media:manage`/`portal:page:manage`，VIEWER 增加 10 个只读码；② `ArticleController`、`WorkspaceController`（生成/审核/发布/关键词/簇/建议）、`MediaController`、`WorkspaceMediaController` 的写口统一加 `@RequirePermission`。
- 验证：VIEWER 写文章/建栏目页/传素材 **403 PERMISSION_DENIED**；内容编辑建稿/读栏目/传图正常；`permissions-security.mjs` **28/28 PASS**，接口烟雾 **49/49 PASS**。

### P0-2 人工上传可落 SVG/HTML 并当活动内容服务（已修）
- 修复前：`POST /api/media/upload` 接受 `image/svg+xml`、`text/html`、`text/plain`，落盘后 `/uploads/...` 以同类型 Content-Type 返回（SVG 为 `image/svg+xml`、HTML 为 `text/html`），构成存储型 XSS/钓鱼入口。
- 修复：`MediaController.saveFile` 增加人工上传类型闸（只收 JPG/PNG/WebP/GIF/PDF），拒绝 `MEDIA_TYPE_NOT_ALLOWED`；`MediaControllerTest` 新增用例（当前 18/18 通过）。
- 验证：SVG/HTML/TXT 全部被拒；正常 PNG 仍可上传并返回 `image/png`。
- 路径穿越文件名已被随机 UUID + 安全扩展名消解（`../../qa-traversal.svg` → `/uploads/1070/<uuid>.svg`），无需修复。

### P1-1 新建栏目页直接 published，绕过 SEO 描述门禁（已修）
- 修复：`ensureColumnPages` 建页后用栏目描述自动补齐 `seoDescription`；创建阶段即满足发布门禁的 SEO 项，交付链仍保持建页即发布。
- 验证：栏目页生命周期脚本「建页自动补 SEO 描述」通过，整体 **30/30 PASS**。

### P1-2 素材删除没有后端引用保护（已修）
- `DELETE /api/media/{id}` 现在同时校验封面/截图/引用表（`MediaUsageQuery`）与正文 `content_md` 文件名（`inlineUsageOf`），被引用时回 `MEDIA_IN_USE`。
- 验证：文章 329 正文引用的素材 247 删除被拒；临时上传 PNG 可正常删除（**3/3 PASS**）；`MediaControllerTest` 18/18。

### P1-3 文章/页面 slug 改名后旧地址无重定向（已修）
- 已发布页面/文章禁止直接改 slug，必须先下线：`PORTAL_PAGE_SLUG_IMMUTABLE` / `ARTICLE_SLUG_IMMUTABLE`。
- 验证：栏目页改名流程改为「下线→改名→重新发布」，旧地址 404、新地址 200、sitemap/llms 同步（**30/30 PASS**）；定时发布脚本加验文章改名闸（**10/10 PASS**）。

## 不可执行 / 环境受限（本轮未造数据硬测）

| 项 | 原因 | 建议 |
|---|---|---|
| 钱包/充值/发票/退款/订阅 | 无支付渠道与钱包数据；真实扣款不可逆 | 用沙箱/测试支付账号单独验收 |
| 通知中心、报警渠道投递 | 当前租户通知 0 条、报警规则 0 条；渠道投递需外部短信/邮件 | 配测试渠道后验一次真实送达 |
| GEO 活动、引用探测、站点装配的写/跑 | 会真实调外部模型与抓取，本轮只做读口；成本与时间不可控 | 单独立项跑 1 次最小活动 |
| 页面区块/骨架/皮肤的写 | 会改真实站点结构 | 用临时站 1188 或新建测试站再验 |
| 翻译链路 | 本期站点为单语，翻译步骤未启用 | 需要双语租户时单验 |
| 真实域名 DNS/HTTPS | 本机无 `chinasurevivalguide.com` 解析 | 上线环境复验 |
| 多站点压测 | `generate-async` 无 siteId 参数，固定打交付站 | 设计上如此；压测改用另一租户 |
| 无障碍/兼容性 | 只有 375×667 一档与 Chromium | 补 axe + Firefox/Safari 冒烟 |

## 复跑命令

```powershell
cd E:\qoder\chinaGuideBackend-ui
D:\tools\nodejs\node.exe docs/china-survival-guide/evidence/round7/publish-lifecycle.mjs
D:\tools\nodejs\node.exe docs/china-survival-guide/evidence/round7/scheduled-fire.mjs
D:\tools\nodejs\node.exe docs/china-survival-guide/evidence/round7/column-lifecycle.mjs
D:\tools\nodejs\node.exe docs/china-survival-guide/evidence/round7/permissions-security.mjs
D:\tools\nodejs\node.exe docs/china-survival-guide/evidence/round7/portal-content-deep-smoke.mjs
D:\tools\nodejs\node.exe docs/china-survival-guide/evidence/round7/load-idempotency.mjs
D:\tools\nodejs\node.exe docs/china-survival-guide/evidence/round7/upload-security.mjs
```
