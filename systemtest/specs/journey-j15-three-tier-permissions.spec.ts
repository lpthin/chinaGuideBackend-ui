import { test } from '@playwright/test';
import { Api } from '../lib/api';
import { Db } from '../lib/db';
import { Journal } from '../lib/journal';
import { probeUser, provisionTenant, retireTenant, residue } from '../lib/seed';
import { env } from '../lib/env';

/**
 * SYS-J15 三档权限对关键写口（TEST-E2E-06 / SEC-01、SEC-04 的浏览器外验收）
 *
 * 三档：只读普通成员（VIEWER）、内容编辑（CONTENT_EDITOR）、租户管理员（SITE_ADMIN）+ 超管对照。
 * 四个写口：用户管理（POST /api/admin/users）、案例（POST /api/operation/cases）、
 * 站内信/待办（POST /api/notifications）、发布（POST /api/workspace/publish/{id}）。
 *
 * 判「拒」一律比 code（PERMISSION_DENIED / FORBIDDEN），不拿 status 当唯一判据——
 * 权限注解走 403，业务层 requireTenantAdmin 走 200+FORBIDDEN（README 里那条纪律）。
 * 发布的「有权限正常」用不存在的文章号探：过了权限闸之后应回业务错误（文章不存在），
 * 真发布一次成功的正向链在 SYS-J02 已单独验（那里 POST /publish 一次即回 success）。
 */

interface MatrixRow {
  接口: string;
  角色: string;
  期望: '拒' | '放行';
  实际码: string;
  实际状态: number;
  判定: '该拒的拒' | '该给的给' | '不符';
}

const DENIED = (status: number, code: string) => status === 403 || code === 'FORBIDDEN' || code === 'PERMISSION_DENIED';

function verdict(expectedDenied: boolean, denied: boolean): MatrixRow['判定'] {
  if (expectedDenied) return denied ? '该拒的拒' : '不符';
  return denied ? '不符' : '该给的给';
}

test('SYS-J15 三档权限：普通成员/内容编辑/租户管理员/超管 对四个关键写口', async () => {
  test.info().setTimeout(300_000);
  const j = new Journal('SYS-J15');
  const db = new Db(j);
  const stamp = Date.now();
  let A: Awaited<ReturnType<typeof provisionTenant>> | undefined;

  try {
    j.card({
      用例号: 'SYS-J15-01',
      判据: 'SEC-01、SEC-04（TEST-E2E-06）',
      层级: 'API',
      前置: `后端 ${env.apiBase}；探针租户 A 由 POST /api/admin/tenants 现开；三个探针账号现场建（VIEWER / CONTENT_EDITOR / SITE_ADMIN）`,
      步骤: [
        '1 开探针租户 A（SITE_ADMIN 就是这一家的管理员）',
        '2 建只读成员 VIEWER 与内容编辑 CONTENT_EDITOR',
        '3 用户管理：四档各发一次 POST /api/admin/users',
        '4 案例写口：四档各发一次 POST /api/operation/cases（最小合法体；案例写口已从旧 /api/cases 迁到这里，权限码 operation:case:manage）',
        '5 站内信/待办：四档各发一次 POST /api/notifications',
        '6 发布：四档各发一次 POST /api/workspace/publish/{不存在的文章号}',
        '7 逐行比 code，不拿 status 当唯一判据',
      ],
      期望: [
        '用户管理与站内信：VIEWER / CONTENT_EDITOR 一律拒，SITE_ADMIN / 超管放行',
        '案例：VIEWER 与 CONTENT_EDITOR 拒（现行写码 operation:case:manage 只授 SITE_ADMIN/超管），SITE_ADMIN / 超管放行',
        '发布：VIEWER / CONTENT_EDITOR 拒（缺 site:publish），SITE_ADMIN / 超管过权限闸后回业务错误（不是 403）',
        '正链「一次点击发布成功」由 SYS-J02 的 POST /publish 回 success 覆盖，这里只判权限闸',
      ],
      反例: ['只读账号能建人 = SEC-01 复发', '内容编辑能发布文章 = SEC 权限矩阵漏了 site:publish'],
      收尾: '探针租户走 DELETE /api/admin/tenants/{id} 软删；残留按前缀清点',
    });

    const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password);
    A = await provisionTenant(sa.api, db, j, 'J15');
    const viewer = await probeUser(sa.api, db, A, 'VIEWER', 'j15vw', j);
    const editor = await probeUser(sa.api, db, A, 'CONTENT_EDITOR', 'j15ed', j);
    const tenantAdmin = A.admin;
    const superInA = sa.api.withTenant(A.tenantId, A.code);
    const rows: MatrixRow[] = [];
    const record = (row: MatrixRow) => { rows.push(row); j.record('matrix-row', `${row.接口} × ${row.角色}`, row); };

    const roles = [
      { name: 'VIEWER（只读成员）', api: viewer.api },
      { name: 'CONTENT_EDITOR（内容编辑）', api: editor.api },
      { name: 'SITE_ADMIN（租户管理员）', api: tenantAdmin },
      { name: 'SUPER_ADMIN（超管）', api: superInA },
    ] as const;

    // ── 1 用户管理：只有平台/租户管理员能建人 ──────────────────────────────
    for (const role of roles) {
      const username = `e2e_j15_${stamp}_${role.name.slice(0, 3).toLowerCase()}`;
      const res = await role.api.post(`/api/admin/users?tenantId=${A.tenantId}`, {
        username, password: 'E2e!Pass123', nickname: `J15 ${role.name} 建的号`, email: `${username}@e2e.invalid`,
      });
      const expectDenied = role.name.startsWith('VIEWER') || role.name.startsWith('CONTENT_EDITOR');
      record({
        接口: 'POST /api/admin/users', 角色: role.name,
        期望: expectDenied ? '拒' : '放行', 实际码: res.code, 实际状态: res.status,
        判定: verdict(expectDenied, DENIED(res.status, res.code)),
      });
      if (expectDenied) {
        j.check(`用户管理：${role.name} 建人必须被拒（SEC-01）`, { 码: res.code, 状态: res.status }, DENIED(res.status, res.code));
      } else {
        j.expect(`用户管理：${role.name} 能建本租户普通成员`, res.code, 'OK');
      }
    }

    // ── 2 案例写口：operation:case:manage 这一码决定谁能写 ──────────────────
    // 旧路径 /api/cases 已下线（旧用例在这里得 NOT_FOUND），写口统一在 /api/operation/cases；
    // 现行权限码只授 SITE_ADMIN 与超管，CONTENT_EDITOR 只有读码 operation:case:view。
    for (const role of roles) {
      const res = await role.api.post(`/api/operation/cases?tenantId=${A.tenantId}`, {
        siteId: A.siteId,
        title: `E2E-${env.runId}-${stamp}-${role.name} 案例`,
        summary: '三档权限矩阵探针案例', content: '只用于权限验收，收尾随租户软删。',
        customerName: 'E2E 探针客户', industry: '软件服务',
      });
      const expectDenied = role.name.startsWith('VIEWER') || role.name.startsWith('CONTENT_EDITOR');
      record({
        接口: 'POST /api/operation/cases', 角色: role.name,
        期望: expectDenied ? '拒' : '放行', 实际码: res.code, 实际状态: res.status,
        判定: verdict(expectDenied, DENIED(res.status, res.code)),
      });
      if (expectDenied) {
        j.check(`案例写口：${role.name} 必须被拒（SEC-04）`, { 码: res.code, 状态: res.status }, DENIED(res.status, res.code));
      } else {
        j.expect(`案例写口：${role.name} 能写案例`, res.code, 'OK');
      }
    }

    // ── 3 站内信/待办：平台或租户管理员专属 ─────────────────────────────────
    for (const role of roles) {
      const res = await role.api.post('/api/notifications', {
        tenantId: A.tenantId, title: `E2E-${env.runId}-${stamp}-${role.name} 待办`,
        content: '三档权限矩阵探针待办', type: 'system',
      });
      const expectDenied = role.name.startsWith('VIEWER') || role.name.startsWith('CONTENT_EDITOR');
      record({
        接口: 'POST /api/notifications', 角色: role.name,
        期望: expectDenied ? '拒' : '放行', 实际码: res.code, 实际状态: res.status,
        判定: verdict(expectDenied, DENIED(res.status, res.code)),
      });
      if (expectDenied) {
        j.check(`站内信：${role.name} 建待办必须被拒（SEC-04）`, { 码: res.code, 状态: res.status }, DENIED(res.status, res.code));
      } else {
        j.expect(`站内信：${role.name} 能建待办`, res.code, 'OK');
      }
    }

    // ── 4 发布：site:publish 决定权限闸；有权限者应走到「文章不存在」 ────────
    for (const role of roles) {
      const res = await role.api.post('/api/workspace/publish/999999999');
      const expectDenied = role.name.startsWith('VIEWER') || role.name.startsWith('CONTENT_EDITOR');
      const denied = DENIED(res.status, res.code);
      record({
        接口: 'POST /api/workspace/publish/{id}', 角色: role.name,
        期望: expectDenied ? '拒' : '放行', 实际码: res.code, 实际状态: res.status,
        判定: verdict(expectDenied, denied),
      });
      if (expectDenied) {
        j.check(`发布：${role.name} 缺 site:publish 必须被拒`, { 码: res.code, 状态: res.status }, denied);
      } else {
        j.check(`发布：${role.name} 过权限闸后回业务错误（不是被权限拒）`, { 码: res.code, 状态: res.status }, !denied);
      }
    }

    const deniedRows = rows.filter(r => r.判定 === '该拒的拒');
    const allowedRows = rows.filter(r => r.判定 === '该给的给');
    j.check('矩阵行数 = 4 个写口 × 4 档身份', rows.length, rows.length === 16);
    j.note('三档权限矩阵全量', rows);
    j.note('拒/放行计数', { 拒: deniedRows.length, 放行: allowedRows.length });
  } finally {
    if (A) await retireTenant(await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password).then(x => x.api), j, A);
    const left = await residue(db);
    j.expect('收尾后本轮活租户残留 = 0', left.tenants, 0);
    j.expect('收尾后本轮活账号残留 = 0', left.users, 0);
    j.note('残留清点', left);
    await db.close();
  }
  j.assertClean();
});
