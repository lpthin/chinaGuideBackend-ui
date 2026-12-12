import { expect } from '@playwright/test';
import mysql, { type Connection } from 'mysql2/promise';
import { Api } from './api';
import { Db } from './db';
import { env } from './env';

/**
 * W-07 发布故障路径的公共夹具（API 级 journey 与浏览器级 screen 共用）。
 *
 * 纪律：故障注入只在 E2E_ALLOW_DB_FAULT=1 且 dev/E2E 库执行，触发器只拦「指定站点 + /p/e2e-」，
 * 调用方必须在 finally 里 drop；页面下线/删除必须带租户头（平台档会 FORBIDDEN）。
 */

export async function sidecarUp(): Promise<boolean> {
  try {
    const resp = await fetch('http://127.0.0.1:7071/health', { signal: AbortSignal.timeout(3_000) });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function rawConnection(): Promise<Connection> {
  return mysql.createConnection({
    host: env.db.host, port: env.db.port, user: env.db.user, password: env.db.password,
    database: env.db.schema, charset: 'utf8mb4',
  });
}

/** 造一张有正文区块、SEO 与 en 译文的草稿页；站点 1146 启用 zh-CN + en，缺译文会被发布闸拦下 */
export async function createDraftPage(api: Api, siteId: number, tag: string): Promise<number> {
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
  const translated = await api.put(`/api/portal/pages/${pageId}/translations/en`, {
    title: `E2E ${env.runId} ${tag} EN`,
    navTitle: `E2E ${env.runId} ${tag} EN`,
    seoTitle: `E2E ${env.runId} ${tag} EN`,
    seoDescription: 'System test page for publish fault paths.',
  });
  expect(translated.success, `写 en 译文失败：${translated.code} ${translated.message}`).toBe(true);
  return pageId;
}

/** 下线 + 删除；两者都过 TenantGuard，所以按站点现场取租户头 */
export async function cleanupPage(db: Db, sa: Api, siteId: number, pageId: number): Promise<void> {
  const rows = await db.rows<{ tenant_id: number; code: string }>(
    'SELECT tenant_id, code FROM site WHERE id = ?', [siteId]);
  const api = rows.length > 0 ? sa.withTenant(rows[0].tenant_id, rows[0].code) : sa;
  const offline = await api.post(`/api/portal/pages/${pageId}/offline`, {});
  if (!offline.success && !['PAGE_STATUS_INVALID', 'PAGE_NOT_FOUND'].includes(offline.code)) {
    throw new Error(`下线页面 ${pageId} 失败：${offline.code} ${offline.message}`);
  }
  const removed = await api.del(`/api/portal/pages/${pageId}`);
  if (!removed.success && removed.code !== 'PAGE_NOT_FOUND') {
    throw new Error(`删除页面 ${pageId} 失败：${removed.code} ${removed.message}`);
  }
}

/** 只拦「这个站点的新测试路径」，别的站/页不受影响；DROP 放在 finally */
export async function createSnapshotBlockTrigger(conn: Connection, siteId: number, trigger: string): Promise<void> {
  await conn.query(`DROP TRIGGER IF EXISTS ${trigger}`);
  await conn.query(
    `CREATE TRIGGER ${trigger} BEFORE INSERT ON portal_render_snapshot FOR EACH ROW
     BEGIN
       IF NEW.site_id = ${siteId} AND NEW.path LIKE '/p/e2e-%' THEN
         SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E2E 注入：首包快照写入被拒绝';
       END IF;
     END`);
}

export async function dropSnapshotBlockTrigger(conn: Connection, trigger: string): Promise<void> {
  await conn.query(`DROP TRIGGER IF EXISTS ${trigger}`);
}
