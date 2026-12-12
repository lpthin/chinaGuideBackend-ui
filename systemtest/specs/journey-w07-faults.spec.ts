import { expect, test } from '@playwright/test';
import mysql, { type Connection } from 'mysql2/promise';
import { Api } from '../lib/api';
import { Db } from '../lib/db';
import { Journal } from '../lib/journal';
import { env } from '../lib/env';

/**
 * W-07 补屏（二）：发布链的两条故障路径（接口级真跑，不 mock）。
 *
 * B1 快照失败：给新页注入一个只拦「本站 + /p/e2e- 前缀」的 BEFORE INSERT 触发器，
 *    让首包快照两次重试都写不进去。断言发布本身仍成功、响应带 snapshotStatus=failed 与
 *    语言/原因（前端 toast 的文案来自同一份数据），并落一条 snapshot_error 告警。
 * B2 超管例外发布：sidecar 停机时普通发布闸判 PAGE_REVIEW_SERVICE_ERROR，超管带原因可放行；
 *    断言原因写进审核留痕 portal_page_review.failure_reason。
 *
 * 两条各自要求相反的 sidecar 状态，所以各自 skip：B1 要 sidecar 在线，B2 要 sidecar 停机。
 * 故障注入只在 dev/E2E 库、且必须 E2E_ALLOW_DB_FAULT=1 才执行；finally 无条件 DROP TRIGGER。
 */

async function sidecarUp(): Promise<boolean> {
  try {
    const resp = await fetch('http://127.0.0.1:7071/health', { signal: AbortSignal.timeout(3_000) });
    return resp.ok;
  } catch {
    return false;
  }
}

async function rawConnection() {
  return mysql.createConnection({
    host: env.db.host, port: env.db.port, user: env.db.user, password: env.db.password,
    database: env.db.schema, charset: 'utf8mb4',
  });
}

async function createDraftPage(api: Api, siteId: number, tag: string): Promise<number> {
  const created = await api.post(`/api/portal/pages?siteId=${siteId}`, {
    title: `E2E ${env.runId} ${tag}`,
    slug: `e2e-${env.runId.replace(/[^A-Za-z0-9]/g, '').toLowerCase()}-${tag}-${Date.now() % 100000}`,
    pageKind: 'custom',
  });
  expect(created.success, `建页失败：${created.code} ${created.message}`).toBe(true);
  const page = created.data as Record<string, unknown>;
  const pageId = Number(page.id);
  const layout = await api.put(`/api/portal/pages/${pageId}/layout`, {
    baseVersion: Number(page.version ?? 1),
    layoutJson: JSON.stringify({
      blocks: [{ instanceId: 'band-1', blockKey: 'text-band', props: { heading: `E2E ${tag}`, text: '系统测试正文区块，用于让发布闸有内容可判。' } }],
    }),
    themeJson: null,
  });
  expect(layout.success, `写版式失败：${layout.code} ${layout.message}`).toBe(true);
  const meta = await api.put(`/api/portal/pages/${pageId}`, {
    seoTitle: `E2E ${env.runId} ${tag}`,
    seoDescription: '系统测试页面：验证发布链故障路径，不用于真实内容。',
  });
  expect(meta.success, `写 SEO 失败：${meta.code} ${meta.message}`).toBe(true);
  // 站点 1146 启用 zh-CN + en：缺 en 译文会被 PAGE_TRANSLATIONS_MISSING 拦下
  const translated = await api.put(`/api/portal/pages/${pageId}/translations/en`, {
    title: `E2E ${env.runId} ${tag} EN`,
    navTitle: `E2E ${env.runId} ${tag} EN`,
    seoTitle: `E2E ${env.runId} ${tag} EN`,
    seoDescription: 'System test page for publish fault paths.',
  });
  expect(translated.success, `写 en 译文失败：${translated.code} ${translated.message}`).toBe(true);
  return pageId;
}

/**
 * 页面下线/删除都过 TenantGuard 归属比对：平台档的 Api 直接打会 FORBIDDEN，
 * 之前这里传的是 sa.api，导致 3 张 E2E 页发布后没删掉。现在按站点现场取租户头。
 */
async function cleanupPage(db: Db, sa: Api, siteId: number, pageId: number): Promise<void> {
  const rows = await db.rows<{ tenant_id: number; code: string }>(
    'SELECT tenant_id, code FROM site WHERE id = ?', [siteId]);
  const api = rows.length > 0 ? sa.withTenant(rows[0].tenant_id, rows[0].code) : sa;
  const offline = await api.post(`/api/portal/pages/${pageId}/offline`, {});
  if (!offline.success) {
    // 已经下线/已删除都算收尾成功；其它原因留给 Journal 记一笔
    if (!['PAGE_STATUS_INVALID', 'PAGE_NOT_FOUND'].includes(offline.code)) {
      throw new Error(`下线页面 ${pageId} 失败：${offline.code} ${offline.message}`);
    }
  }
  const removed = await api.del(`/api/portal/pages/${pageId}`);
  if (!removed.success && removed.code !== 'PAGE_NOT_FOUND') {
    throw new Error(`删除页面 ${pageId} 失败：${removed.code} ${removed.message}`);
  }
}

test('W-07B1 快照写入失败：发布成功但响应带 failed 语言与原因，告警入库', async () => {
  test.setTimeout(300_000);
  const j = new Journal('SYS-W07B1');
  const db = new Db(j);
  let pageId: number | null = null;
  let siteIdForCleanup: number | null = null;
  let conn: Connection | null = null;
  const trigger = 'e2e_w07_snapshot_block';

  try {
    test.skip(!(await sidecarUp()), 'sidecar 未启动：发布闸过不了，B1 需要审核服务在线');
    test.skip(process.env.E2E_ALLOW_DB_FAULT !== '1', '未开 E2E_ALLOW_DB_FAULT=1：不向共享库注入故障');
    const siteId = Number(process.env.E2E_SNAPSHOT_SITE_ID ?? 1146);
    siteIdForCleanup = siteId;

    const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password);
    const siteRows = await db.rows<{ tenant_id: number; code: string }>(
      'SELECT tenant_id, code FROM site WHERE id = ?', [siteId]);
    expect(siteRows.length, `站点 ${siteId} 不存在`).toBe(1);
    const tenantApi = sa.api.withTenant(siteRows[0].tenant_id, siteRows[0].code);

    pageId = await createDraftPage(tenantApi, siteId, 'snap');
    // 先审核：sidecar 在线时完成一轮 pass，发布闸才放行
    const started = await tenantApi.post(`/api/portal/pages/${pageId}/review/start`, {});
    expect(started.success, `发起审核失败：${started.code} ${started.message}`).toBe(true);
    let review: Record<string, unknown> | null = null;
    for (let i = 0; i < 60; i++) {
      const latest = await tenantApi.get(`/api/portal/pages/${pageId}/review/latest`);
      const display = latest.data as Record<string, unknown> ?? {};
      review = display.review as Record<string, unknown> ?? null;
      if (review && String(review.status) === 'completed') break;
      await new Promise(r => setTimeout(r, 2_000));
    }
    expect(String(review?.decision ?? ''), `审核未通过：${JSON.stringify(review)}`).toBe('pass');

    const before = await db.count("SELECT COUNT(*) AS n FROM alert_record WHERE trigger_type = 'snapshot_error'");
    conn = await rawConnection();
    await conn.query(`DROP TRIGGER IF EXISTS ${trigger}`);
    await conn.query(
      `CREATE TRIGGER ${trigger} BEFORE INSERT ON portal_render_snapshot FOR EACH ROW
       BEGIN
         IF NEW.site_id = ${siteId} AND NEW.path LIKE '/p/e2e-%' THEN
           SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E2E 注入：首包快照写入被拒绝';
         END IF;
       END`);

    const published = await tenantApi.post(`/api/portal/pages/${pageId}/publish`, { confirmStaleTranslations: true });
    expect(published.success, `发布失败：${published.code} ${published.message}`).toBe(true);
    const result = published.data as Record<string, unknown>;
    const failures = (result.snapshotFailures as Array<Record<string, unknown>>) ?? [];
    j.check('发布成功但快照状态为 failed', { snapshotStatus: result.snapshotStatus, failures },
      result.snapshotStatus === 'failed' && failures.length >= 1);
    j.check('失败明细带语言与注入原因（前端 toast 直接读这两格）',
      failures[0] ?? null,
      String(failures[0]?.locale) === 'zh-CN' && String(failures[0]?.reason ?? '').includes('E2E 注入'));

    const after = await db.count("SELECT COUNT(*) AS n FROM alert_record WHERE trigger_type = 'snapshot_error'");
    j.check('快照失败落了一条 snapshot_error 告警', { before, after }, after > before);
    j.assertClean();
  } finally {
    if (conn) {
      await conn.query(`DROP TRIGGER IF EXISTS ${trigger}`).catch(() => undefined);
      await conn.end().catch(() => undefined);
    }
    if (pageId !== null && siteIdForCleanup !== null) {
      const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password).catch(() => null);
      if (sa) await cleanupPage(db, sa.api, siteIdForCleanup, pageId).catch(() => undefined);
    }
    await db.close();
  }
});

test('W-07B2 超管例外发布：sidecar 停机 + 必填原因，原因写进审核留痕', async () => {
  test.setTimeout(180_000);
  const j = new Journal('SYS-W07B2');
  const db = new Db(j);
  let pageId: number | null = null;
  let siteIdForCleanup: number | null = null;

  try {
    test.skip(await sidecarUp(), 'sidecar 还在线：普通审核闸会放行，例外发布链路不会被触发');
    const siteId = Number(process.env.E2E_SNAPSHOT_SITE_ID ?? 1146);
    siteIdForCleanup = siteId;
    const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password);
    const siteRows = await db.rows<{ tenant_id: number; code: string }>(
      'SELECT tenant_id, code FROM site WHERE id = ?', [siteId]);
    const tenantApi = sa.api.withTenant(siteRows[0].tenant_id, siteRows[0].code);

    pageId = await createDraftPage(tenantApi, siteId, 'override');
    const reason = `E2E ${env.runId}：审核服务停机演练，超管确认发布`;
    const published = await tenantApi.post(`/api/portal/pages/${pageId}/publish`, {
      confirmStaleTranslations: true,
      overrideReviewServiceFailure: true,
      overrideReason: reason,
    });
    expect(published.success, `例外发布失败：${published.code} ${published.message}`).toBe(true);
    j.check('sidecar 停机时超管带原因仍能发布', { pageId, code: published.code }, published.success);

    const rows = await db.rows<{ failure_reason: string | null }>(
      'SELECT failure_reason FROM portal_page_review WHERE page_id = ? ORDER BY id DESC LIMIT 1', [pageId]);
    j.check('原因与操作人写进审核留痕',
      { failureReason: rows[0]?.failure_reason ?? null },
      String(rows[0]?.failure_reason ?? '').includes(reason) && String(rows[0]?.failure_reason ?? '').includes('超管'));
    j.assertClean();
  } finally {
    if (pageId !== null && siteIdForCleanup !== null) {
      const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password).catch(() => null);
      if (sa) await cleanupPage(db, sa.api, siteIdForCleanup, pageId).catch(() => undefined);
    }
    await db.close();
  }
});
