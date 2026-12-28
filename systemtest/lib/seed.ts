import { Api } from './api';
import { Db } from './db';
import { Journal } from './journal';
import { env, seedName, seedUsername } from './env';

/** 角色码 → sys 里的 role.id 不写死，现场按 code 查（V93 那批码是数据，不是常量） */
export async function roleIdByCode(db: Db, code: string): Promise<number> {
  const rows = await db.rows<{ id: number }>('SELECT id FROM role WHERE code = ? LIMIT 1', [code]);
  if (rows.length !== 1) throw new Error(`角色 ${code} 在库里查不到唯一行（命中 ${rows.length} 行）`);
  return Number(rows[0].id);
}

function throwawayPassword(): string {
  return `E2e!${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 6)}`;
}

export interface SeededTenant {
  tenantId: number;
  code: string;
  name: string;
  siteId: number;
  siteCode: string;
  adminUsername: string;
  adminPassword: string;
  admin: Api;
  adminPrincipal: ReturnType<Api['principal']>;
}

export interface ProvisionOptions {
  /**
   * 是否把默认站切到 enabled，默认 true。
   * 新租户默认站按安全设计是 disabled（TenantService.provisionTenant 有注释：
   * 没填域名就能访问空壳站的口子已堵），公开面要读必须先显式启用；
   * 需要「停用态」做反例的用例（如 J06 的候选站）传 false 自己走状态流转。
   */
  enableSite?: boolean;
}

/** §7.2：一家专用测试租户，站点/栏目/骨架页/管理员账号都由业务接口自己长出来，不手改库 */
export async function provisionTenant(
  superAdmin: Api, db: Db, journal: Journal, tag: string, options: ProvisionOptions = {},
): Promise<SeededTenant> {
  const code = seedName(tag).toLowerCase();
  const name = `E2E-${env.runId}-${tag}`;
  const adminUsername = seedUsername(`t${tag}`);
  const adminPassword = throwawayPassword();

  const created = await superAdmin.post('/api/admin/tenants', {
    name, code, adminUsername, adminPassword,
    contactEmail: `${adminUsername}@e2e.invalid`,
    description: '系统测试专用租户（Spec-K P0）',
  });
  if (!created.success) throw new Error(`建租户 ${code} 失败：${created.status} ${created.code} ${created.message}`);
  const data = created.data as Record<string, unknown>;
  const tenantId = Number(data.id);

  const site = await db.rows<{ id: number; code: string; status: string }>(
    'SELECT id, code, status FROM site WHERE tenant_id = ? ORDER BY id LIMIT 1', [tenantId],
  );
  if (site.length === 0) throw new Error(`租户 ${tenantId} 建出来了但没有站点行 —— 开通链自己断了`);

  const siteId = Number(site[0].id);
  const siteCode = site[0].code;
  if (options.enableSite !== false && site[0].status !== 'enabled') {
    // 超管动别家必须「站到这一家」：平台档直接改别家站点会被 TenantGuard 判无权限操作该站点
    const enabled = await superAdmin.withTenant(tenantId, code)
      .put(`/api/admin/sites/${siteId}`, { status: 'enabled' });
    if (!enabled.success) {
      throw new Error(`启用探针租户默认站 ${siteId} 失败：${enabled.status} ${enabled.code} ${enabled.message}`);
    }
    journal.record('setup', `探针站 ${siteId} 置为 enabled（公开面可读前置）`, { code: enabled.code });
  }

  const login = await Api.login(env.apiBase, journal, adminUsername, adminPassword);
  return {
    tenantId, code, name,
    siteId, siteCode,
    adminUsername, adminPassword,
    admin: login.api,
    adminPrincipal: login.api.principal(login.res),
  };
}

/**
 * 补站点业务画像：发布口的相关性闸要求行业 + 简介 + 核心产品/种子关键词至少一项，
 * 新开通的探针站是空的，不补就会把「上传/发布」测成「资料没填全」。
 */
export async function configureSiteProfile(
  superAdmin: Api, journal: Journal, tenant: SeededTenant,
  profile: { industry: string; description: string; coreProducts?: string; seedKeywords?: string },
): Promise<void> {
  const body: Record<string, unknown> = {
    industry: profile.industry,
    description: profile.description,
  };
  if (profile.coreProducts) body.coreProducts = profile.coreProducts;
  if (profile.seedKeywords) body.seedKeywords = profile.seedKeywords;
  const res = await superAdmin.withTenant(tenant.tenantId, tenant.code)
    .put(`/api/admin/sites/${tenant.siteId}`, body);
  if (!res.success) {
    throw new Error(`补站点画像失败：${res.status} ${res.code} ${res.message}`);
  }
  journal.record('setup', `探针站 ${tenant.siteId} 业务画像补齐`, { code: res.code, profile });
}

/**
 * 打开探针站的「资讯」栏目（sitemap / llms / 公开资讯读口收录文章的前置）：
 * 新开通的站一条 site_section 都没开，真实交付里由转正交棒/建站步骤打开，这里走业务口补上。
 */
export async function enableNewsSection(
  superAdmin: Api, journal: Journal, tenant: SeededTenant,
): Promise<void> {
  const scoped = superAdmin.withTenant(tenant.tenantId, tenant.code);
  const sectionsRes = await scoped.get(`/api/admin/sites/${tenant.siteId}/sections`);
  const states = (sectionsRes.data as Array<Record<string, unknown>>) ?? [];
  const news = states.find(s => String(s.pageKind ?? '') === 'news');
  const key = String(news?.key ?? '');
  if (!key) {
    throw new Error(`探针站 ${tenant.siteId} 的栏目表里读不到资讯栏目：${JSON.stringify(states).slice(0, 200)}`);
  }
  if (news?.enabled === true) return;
  const res = await scoped.put(`/api/admin/sites/${tenant.siteId}/sections/${key}`, { enabled: true, navVisible: true });
  if (!res.success) throw new Error(`打开资讯栏目失败：${res.status} ${res.code} ${res.message}`);
  journal.record('setup', `探针站 ${tenant.siteId} 打开资讯栏目（sitemap/公开资讯收录前置）`, { code: res.code });
}

/**
 * 取一个可挂文章的已发布内容页（页面即栏目）。
 *
 * <p>新租户的骨架页里有已发布的 custom 页（隐私政策/服务条款），业务规则允许文章挂到 custom/column 页；
 * 没有时走公开业口 POST /api/portal/pages/columns 建一个栏目页，不手改库。</p>
 */
export async function pickColumnPage(
  api: Api, tenant: SeededTenant, journal: Journal,
): Promise<{ id: number; title: string }> {
  const readPages = async (): Promise<Array<Record<string, unknown>>> => {
    const res = await api.get(`/api/portal/pages?siteId=${tenant.siteId}`);
    return (res.data as { records?: Array<Record<string, unknown>> })?.records
      ?? (res.data as Array<Record<string, unknown>>) ?? [];
  };
  const pick = (rows: Array<Record<string, unknown>>) => rows.find(p => {
    const kind = String(p.pageKind ?? p.page_kind ?? '').toLowerCase();
    const status = String(p.status ?? '').toLowerCase();
    return (kind === 'custom' || kind === 'column') && status === 'published';
  });
  const first = pick(await readPages());
  if (first && Number(first.id ?? 0) > 0) {
    return { id: Number(first.id), title: String(first.title ?? '') };
  }
  const slug = `e2e-col-${tenant.tenantId}`;
  const created = await api.post(`/api/portal/pages/columns?siteId=${tenant.siteId}`, {
    columns: [{ slug, title: 'E2E 内容栏目', description: '系统测试用栏目页' }],
  });
  if (!created.success) {
    throw new Error(`建栏目页失败：${created.status} ${created.code} ${created.message}`);
  }
  const rows = await readPages();
  const found = rows.find(p => String(p.slug ?? '') === slug);
  if (!found || Number(found.id ?? 0) <= 0) throw new Error('栏目页建出来了但页面列表里找不到');
  const page = { id: Number(found.id), title: String(found.title ?? '') };
  journal.record('setup', `探针站建栏目页 ${slug}`, page);
  return page;
}

/**
 * 超管把探针租户切到 delivered（官方受控口 PUT /api/admin/tenants/{id}/delivery-state）：
 * 计费金径那类用例只认交付态，探针租户默认 presale 不计费。
 */
export async function markTenantDelivered(
  superAdmin: Api, journal: Journal, tenant: { tenantId: number; code: string }, reason: string,
): Promise<void> {
  const qs = `state=delivered&expectedCode=${encodeURIComponent(tenant.code)}`
    + `&reason=${encodeURIComponent(reason)}&confirm=SET-TENANT-DELIVERY-STATE`;
  const res = await superAdmin.call('PUT', `/api/admin/tenants/${tenant.tenantId}/delivery-state?${qs}`);
  if (!res.success) {
    throw new Error(`切交付态 delivered 失败：${res.status} ${res.code} ${res.message}`);
  }
  journal.record('setup', `探针租户 ${tenant.tenantId} 交付态切到 delivered`, { code: res.code });
}

/** 造一个指定角色的探针账号（跑完随租户一起清，绝不碰真实账号） */
export async function probeUser(
  superAdmin: Api, db: Db, tenant: SeededTenant, roleCode: string, tag: string, journal: Journal,
): Promise<{ username: string; password: string; api: Api; userId: number; principal: ReturnType<Api['principal']> }> {
  const username = seedUsername(`${tag}`);
  const password = throwawayPassword();
  // 超管动别家的人之前必须先「站到那一家」：读写用户都过 TenantGuard 的归属比对（AdminUserController.requireUser），
  // 站在平台档直接 ?tenantId= 指过去，创建能过、授角色会被「无权限操作该用户」拒 —— 界面右上角切租户做的就是这件事
  const inTenant = superAdmin.withTenant(tenant.tenantId, tenant.code);
  const created = await inTenant.post(`/api/admin/users?tenantId=${tenant.tenantId}`, {
    username, password, nickname: `E2E ${tag} ${roleCode}`, email: `${username}@e2e.invalid`,
  });
  if (!created.success) throw new Error(`建探针账号 ${username} 失败：${created.status} ${created.code} ${created.message}`);
  const userId = Number((created.data as Record<string, unknown>).id);
  const rid = await roleIdByCode(db, roleCode);
  // 挂角色同样要站到那一家里去：requireUser(id, tenantId) 比的是「这一行属于哪家」，
  // 平台档身份直接 ?tenantId= 指过去也会被判「无权限操作该用户」（J-12 首轮就是这么红的）
  const assigned = await inTenant.post(`/api/admin/users/${userId}/roles?tenantId=${tenant.tenantId}`, { roleIds: [rid] });
  if (!assigned.success) throw new Error(`给 ${username} 挂角色 ${roleCode} 失败：${assigned.code} ${assigned.message}`);
  const login = await Api.login(env.apiBase, journal, username, password);
  return { username, password, api: login.api, userId, principal: login.api.principal(login.res) };
}

/** 收尾：软删本轮建的租户（业务口），账号与站点随它一起失去归属 */
export async function retireTenant(superAdmin: Api, journal: Journal, tenant: SeededTenant): Promise<void> {
  const res = await superAdmin.del(`/api/admin/tenants/${tenant.tenantId}`);
  journal.record('teardown', `DELETE /api/admin/tenants/${tenant.tenantId}`, {
    code: res.code, success: res.success, message: res.message,
  });
}

/**
 * 残留清点：本轮造的东西还剩几行活着的 —— 报告里必须出现的数。
 * 两个口径分开报：只看本轮 runId 前缀的，和不带 runId 的全量 e2e 前缀（历史上每一轮跑过的都算），
 * 以及「行存在」与「行还活着」两档 —— 探针信是本轮自己软删的，标题仍带前缀，混成一个数就是谎报。
 */
export async function residue(db: Db): Promise<Record<string, number>> {
  const runTag = env.runId.replace(/[^A-Za-z0-9]/g, '');
  const prefix = `E2E-${env.runId}`;
  return {
    tenants: await db.count('SELECT COUNT(*) AS n FROM tenant WHERE code LIKE ? AND del_flag = ?', [`%${runTag}%`, '0']),
    sites: await db.count('SELECT COUNT(*) AS n FROM site WHERE code LIKE ? AND del_flag = ?', [`%${runTag.toLowerCase()}%`, '0']),
    users: await db.count('SELECT COUNT(*) AS n FROM admin_user WHERE username LIKE ? AND del_flag = ?', [`e2e_${runTag}_%`, '0']),
    // 全量口径：不限本轮，只要有 e2e 前缀的活账号活着就是上一轮没收干净
    users_all_runs: await db.count('SELECT COUNT(*) AS n FROM admin_user WHERE username LIKE ? AND del_flag = ?', ['e2e_%', '0']),
    messages: await db.count('SELECT COUNT(*) AS n FROM portal_message WHERE title LIKE ?', [`${prefix}%`]),
    messages_live: await db.count('SELECT COUNT(*) AS n FROM portal_message WHERE title LIKE ? AND is_deleted = 0', [`${prefix}%`]),
  };
}
