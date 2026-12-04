# SPEC-UI-6 列表状态闭环 · 本轮修复总结报告

> 项目：chinaGuideBackend-ui（Vue 3.5 + Vite + TypeScript + Ant Design Vue 4）
> 范围：Q1~Q6 全部按建议 A 执行
> 状态：代码改完、真测通过、SPEC 已回填；**未提交**
> 日期：2026-11-08

## 1. 一句话结论

读失败从「白屏 / 一句 "Network Error" / 假装没有数据」变成：**有话说（人话标题）、有路走（重试）、不丢已有数据、不把权限问题说成网络问题**；并加了静态闸门防止新页面再退回原样。

## 2. 拍板项与落地

| 编号 | 决策 | 落地情况 |
| --- | --- | --- |
| Q1 | 重试按钮由 DataTable 内置、页面可覆盖 | DataTable 新增 `retry`；页面传自己的主加载函数，不传则不显示按钮 |
| Q2 | 失败时保留旧数据 + 顶部提示 | 新增 `keepStaleOnError`；已用于组装详情表，GEO 轮次页代码确认不清数据 |
| Q3 | 401/403 全站统一分流 | DataTable / StateBlock 按人话文案分流：权限→找管理员，登录失效→重新登录 |
| Q4 | 静态校验进 CI | 新增 `npm run check:table-states`，已写入 `regression.yml` |
| Q5 | 人话做标题、原文折叠可复制 | 新增错误原文台账 + StateBlock / EmptyListHint 折叠区（可展开、可复制） |
| Q6 | T4 分页视觉、T5 表宽策略收尾 | 归档结论写入 SPEC §9.5：本轮不改分页结构；表宽维持「`scroll.x` 自适应、列宽归列定义」 |

## 3. 改了哪些东西

### 3.1 组件层（一次改、全站生效）

- **DataTable**：新增 `retry`、`keepStaleOnError`；错误块出「重试」；失败且有旧数据时保留旧行 + 顶部一条提示；`next` 文案按权限/登录分流。
- **EmptyListHint**：新增 `retry` —— 这是覆盖面积最大的一处（约 43 页的读失败都从这里出），并承载 Q5 的原文折叠。
- **RecordListPage**：透传 `retry`，8 个业务列表页因此受益。
- **StateBlock**：未显式给 `next` 时自动做权限/登录分流；错误态折叠原文。

### 3.2 错误原文（Q5）

- 新增 `src/utils/errorRaw.ts`：按人话文案记最近 60 条原文（方法/地址/HTTP 状态/code/后端原始壳）。
- `describeHttpError` 返回值不变（仍是对用户说的人话），同时把原文记进台账；错误块按人话回查。
- 局限：进程内 Map，刷新即丢；同一句人话对应多个原文只留最近一条——够排查，不当日志。

### 3.3 静态闸门（Q4）

`scripts/check-table-states.mjs` 递归扫描所有 `<DataTable>`：

1. 绑了 `:error` 却没有 `:retry` → 报错（豁免本地 JSON 解析场景的 1 个组件）；
2. 错误态被 `v-if` 挡死（条件含 `.length` 且不含 `Error`）→ 报错。

已接入 GitHub Actions，PR 上跑红即拦住。

### 3.4 页面接线与话术

- `:retry=` 共 **80 处**，覆盖 **66 个 `.vue`**；改动文件 **74 个 + 新增 2 个**。
- 13 页空态话术按真实动作改写（如骨架库「还没有骨架，先在上方生成一版。」、提示词模板「这一份模板还没有可占的位。」）。
- 提示收敛（T7）：`OrdersView` 去掉与表内错误块重复的 toast；`PromptTemplatesView` 正文档/覆盖行改由带重试的页面级提示承载，删掉与之重复且不可达的 `:error`；`AssembleJobView` 清掉两处重复 alert。

## 4. 真测（Playwright + 真实前后端）

注入方式：登录后 `page.route` 只拦 `/api/`，避免误伤前端模块。

| 模式 | 覆盖 | 结果 |
| --- | --- | --- |
| 断网（abort） | 24 页 | **24/24**：错误块出现、重试可见、点后恢复 |
| HTTP 500 | 6 页 | **6/6** 恢复 |
| HTTP 403 | 4 页 | **4/4** 出「找管理员」，错误块内无「稍后重试」 |
| Q5 原文折叠 | 2 种宿主 | StateBlock、EmptyListHint 均可展开、可复制 |

24 页分组：配置 8（sites / audit-log / tenant / system-prompt / ai/models / ai/embedding / publish-config / reference-sites）、权限 4（users / permissions / roles / account-security）、审核 4（review / interaction / portal-tickets / support-queue）、金额 4（billing-manage / invoices / orders / wallet）、只读 4（portal-health / citations / geoseo-dashboard / user-profile）。

前置条件已处理：超管先选客户（金额 4 页才会发请求）、profile 先点「登录日志」、向量化配置点「管理连接」进弹窗、发布配置切「发布平台配置」页签。

## 5. 真测当场揪出并修掉的 7 个问题

| # | 页面 | 症状 | 修法 |
| --- | --- | --- | --- |
| 1 | SpecVersionDiff | 版本读失败时表被 `v-if` 撤掉，错误态永远看不到 | 条件改为 `versionsError \|\| versions?.versions.length` |
| 2 | AuditLogView | 表已恢复，「三格统计」那发仍留失败提示且无重试 | 提示行补「重试」直连 `fetchStats` |
| 3 | SupportTicketView | 错误有话说、没有重试 | 补 `:retry="loadData"` |
| 4 | AccountSecurityView | 客户名单重试是裸 `<a>`，键盘不可达 | 换成 `a-button` |
| 5 | PortalCitationView | 初始化失败无重试；下方「流量来源」同时念「调整筛选条件」——读失败却说「没有数据」 | 补初始化重试；失败时整卡不渲染 |
| 6 | OrdersView | 同一次故障说两遍（toast + 表内错误块） | 去掉 toast |
| 7 | PromptTemplatesView | 正文档/覆盖行提示重复且 `:error` 不可达 | 统一到带重试的页面级提示 |

> 其中 #5 是典型的「空态谎报」：它比白屏更糟——用户会当成业务真的没数据。

## 6. 验证结果

- `npm run build`（含 `vue-tsc -b`）：通过。
- `npm run check:table-states`：通过。
- 相关 4 个单测文件共 **47 例**：全绿（DataTable 19、EmptyListHint 13、StateBlock 4、http-error 11）。
- 全量 85 个 spec 未再跑（此前全量仅 3 例资源性超时、单跑通过）。

## 7. 遗留与风险（如实说明）

1. **旧数据保留未全量铺开**：仅组装详情表显式开启；GEO 轮次两处只做了代码确认、未真测。多租户切换下留旧数据有串号风险，需逐页判断。
2. **提示去重只做了 3 页**：其余页面未逐页扫「表内错误 + toast + alert」三连。
3. **6 个无 spec 页未补测**：ReferenceTaskDrawer 四 Tab、UserProfileView、PermissionsPanel。
4. **Q5 原文台账是进程内**：刷新即丢、按人话回查可能有覆盖，定位为排查材料而非日志。
5. **分页/表宽未动**：Q6 只做归档，避免动服务端分页数据流。

## 8. 下一步建议

- 优先级 1：按租户维度逐页判断并铺开 `keepStaleOnError`（先金额与审核两类）。
- 优先级 2：补 6 个页面的错误态 spec，让 CI 从“静态形态”升级为“行为回归”。
- 优先级 3：把提示去重扩到剩余页面（可先写一个 grep 清单再逐页改）。

## 9. 变更清单速览

- 组件：`DataTable.vue`、`EmptyListHint.vue`、`RecordListPage.vue`、`StateBlock.vue`
- 工具/接口：`src/utils/errorRaw.ts`（新）、`src/api/http.ts`
- 脚本/CI：`scripts/check-table-states.mjs`（新）、`package.json`、`.github/workflows/regression.yml`
- 页面：66 个 `.vue`（含 portal/reference 四 Tab、audit-log、account-security、billing 四页等）
- 文档：`SPEC-UI-6-列表状态闭环.md` §9 实施记录

> 本轮改动**尚未提交**，按要求保持工作区原样。
