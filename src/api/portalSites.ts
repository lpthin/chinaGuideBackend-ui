import http from './http'

/**
 * 租户侧读自己的站点（后端 `TenantSiteController`，`/api/portal/sites`，码 `portal:siteinfo:manage`）。
 *
 * <p>为什么不直接用 `siteApi.list()`：那一个是 `/api/admin/sites`，整棵挂在
 * `portal:build:manage` 上（V93 的边界：租户做内容与基础信息，不做建站）。上线检查表以前读的
 * 就是那一个口，403 被界面翻译成了「该租户还没有站点」——站点一直在，读的人没权限（全站普查 §3）。</p>
 *
 * <p>这里只有五列：`id / code / name / domain / status`。竞争域名、种子关键词那份经营账留在管理侧。</p>
 */

/** 一行本站站点（后端 TenantSiteController.TenantSiteView） */
export interface MySite {
  id: number
  code: string
  name: string
  /** 访客地址用的域名；null / 空串 = 还没绑定 */
  domain: string | null
  /**
   * 站点状态（enabled / disabled 等，词表在后端 SiteStatuses）。
   * 停用的站门户公开面整站 404——拿编码去数「访客能看到几条」之前先看这一位，
   * 别对着一个已经关门的站发请求，给控制台留一对没人能处理的红色 404。
   */
  status: string
  /**
   * 这一家该维护/该对外看的那一套站（后端 `PrimarySitePicker`：转正交付过的那套优先，
   * 多套取最近转正，一家都没转正才退回 id 最小）。一次交付会留下占位站 + 选中站 + 归档候选，
   * 「查看前端」不能按 id 最小或第一条 enabled 取，否则会打开客户没在维护的空壳占位站。
   */
  primary: boolean
}

/**
 * 站点选择器选项（后端 `TenantSiteOptionController`，`/api/portal/site-options`）。
 *
 * <p>只带下拉需要的字段与语言方案；任何已登录的租户成员都可读自己租户的站点，
 * 不需要 `portal:siteinfo:manage`（内容/案例/招聘/知识库/GEO 等页面的角色不一定有该码）。</p>
 */
export interface SiteOption {
  id: number
  code: string
  name: string
  status: string
  primary: boolean
  defaultLocale: string | null
  enabledLocales: string | null
}

export const portalSitesApi = {
  /** 当前租户可见的那几套站点（候选与归档站后端已经过滤，这里不传任何参数） */
  listMine: () => http.get<MySite[]>('/portal/sites'),
  /**
   * 站点下拉选项（最小字段只读口）。
   * @param params.scope 传 `content` 时只返回对访客开放且交付口径内的站点（与旧 admin/sites?scope=content 对齐）
   */
  listOptions: (params?: { scope?: 'content' }) =>
    http.get<SiteOption[]>('/portal/site-options', { params }),
}
