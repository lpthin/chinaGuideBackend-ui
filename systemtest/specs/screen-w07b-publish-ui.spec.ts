import { expect, test, type Page } from '@playwright/test';
import { Api } from '../lib/api';
import { Db } from '../lib/db';
import { Journal } from '../lib/journal';
import { env } from '../lib/env';
import {
  cleanupPage, createDraftPage, createSnapshotBlockTrigger, dropSnapshotBlockTrigger, rawConnection,
  resolveSnapshotAlertsCreatedAfter, sidecarUp,
} from '../lib/portalFaults';

/**
 * W-07 补屏（浏览器层）：发布链两条故障路径的人眼可见面。
 *
 * 之前只有 API 级 journey（W-07B1/B2）+ 前端单测，没在浏览器里真点过：
 * ① 快照写失败时，发布仍成功、但 toast 必须念「已发布，但…首包快照重试后仍失败」；
 * ② sidecar 停机时，超管在抽屉里填原因走后门发布，toast 要念「已例外发布，原因已写入审核留痕」。
 *
 * 两条要求的 sidecar 状态相反，各自 skip：①要在线，②要停机。故障注入仍只在
 * E2E_ALLOW_DB_FAULT=1 且 finally 必 drop；页面清理带租户头。
 */

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.locator('.ant-spin-spinning').last().waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => undefined);
  await page.waitForTimeout(600);
}

async function switchScope(page: Page, label: '平台' | '客户'): Promise<void> {
  await page.locator('[data-test="scope-mode"] .ant-segmented-item', { hasText: label }).first().click();
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(1_500);
}

async function pickTenant(page: Page, tenantName: string): Promise<void> {
  await page.locator('.tenant-switcher').first().click();
  await page.locator('.ant-select-dropdown .ant-select-item-option', { hasText: tenantName }).first().click();
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(1_500);
}

async function loginAndEnterTenant(page: Page): Promise<void> {
  await page.goto(`${env.uiBase}/login`, { waitUntil: 'domcontentloaded' });
  await page.getByPlaceholder('用户名').fill(env.superAdmin.username);
  await page.getByPlaceholder('密码').fill(env.superAdmin.password);
  await page.locator('.login-button').click();
  await page.waitForURL(/\/workspace/, { timeout: 30_000 });
  await settle(page);
  await switchScope(page, '客户');
  await pickTenant(page, 'China Survival Guide');
}

async function openPublishDrawer(page: Page, title: string): Promise<void> {
  await page.goto(`${env.uiBase}/workspace/portal/pages`, { waitUntil: 'domcontentloaded' });
  await settle(page);
  const item = page.locator('.ant-list-item', { hasText: title }).first();
  await expect(item).toBeVisible({ timeout: 20_000 });
  await item.click();
  await settle(page);
  // antd 会给「两个汉字」的按钮自动插空格（页面上念「发 布」），精确名字匹配不到
  const publish = page.locator('.page-builder__footer button').filter({ hasText: /^\s*发\s*布\s*$/ }).first();
  await expect(publish).toBeEnabled({ timeout: 20_000 });
  await publish.click();
  await expect(page.locator('.ant-drawer-content')).toBeVisible({ timeout: 20_000 });
}

test('W-07B-UI 快照写失败：浏览器 toast 念出「已发布但快照失败」与语言明细', async ({ page }, testInfo) => {
  testInfo.setTimeout(300_000);
  const j = new Journal('SYS-W07B-UI1');
  const db = new Db(j);
  let pageId: number | null = null;
  let siteIdForCleanup: number | null = null;
  let beforeAlertId = 0;
  let conn: Awaited<ReturnType<typeof rawConnection>> | null = null;
  const trigger = 'e2e_w07_ui_snapshot_block';

  try {
    test.skip(!(await sidecarUp()), 'sidecar 未启动：快照用例需要审核服务在线');
    test.skip(process.env.E2E_ALLOW_DB_FAULT !== '1', '未开 E2E_ALLOW_DB_FAULT=1：不向共享库注入故障');
    const siteId = Number(process.env.E2E_SNAPSHOT_SITE_ID ?? 1146);
    siteIdForCleanup = siteId;

    const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password);
    const siteRows = await db.rows<{ tenant_id: number; code: string }>(
      'SELECT tenant_id, code FROM site WHERE id = ?', [siteId]);
    expect(siteRows.length, `站点 ${siteId} 不存在`).toBe(1);
    const tenantApi = sa.api.withTenant(siteRows[0].tenant_id, siteRows[0].code);

    pageId = await createDraftPage(tenantApi, siteId, 'ui-snap');
    const started = await tenantApi.post(`/api/portal/pages/${pageId}/review/start`, {});
    expect(started.success, `发起审核失败：${started.code} ${started.message}`).toBe(true);
    let review: Record<string, unknown> | null = null;
    for (let i = 0; i < 60; i++) {
      const latest = await tenantApi.get(`/api/portal/pages/${pageId}/review/latest`);
      review = ((latest.data as Record<string, unknown>)?.review as Record<string, unknown>) ?? null;
      if (review && String(review.status) === 'completed') break;
      await new Promise(r => setTimeout(r, 2_000));
    }
    expect(String(review?.decision ?? ''), `审核未通过：${JSON.stringify(review)}`).toBe('pass');

    conn = await rawConnection();
    beforeAlertId = await db.count(
      "SELECT COALESCE(MAX(id), 0) AS n FROM alert_record WHERE trigger_type = 'snapshot_error'");
    await createSnapshotBlockTrigger(conn, siteId, trigger);

    await loginAndEnterTenant(page);
    await openPublishDrawer(page, `E2E ${env.runId} ui-snap`);
    await expect(page.locator('.ant-drawer-content')).toContainText('审核通过', { timeout: 60_000 });
    await page.getByRole('button', { name: /确\s*认\s*发\s*布/ }).click();

    const toast = page.locator('.ant-message');
    await expect(toast).toContainText('已发布，但', { timeout: 30_000 });
    await expect(toast).toContainText('首包快照重试后仍失败', { timeout: 30_000 });
    await expect(toast).toContainText('zh-CN', { timeout: 30_000 });
    await page.screenshot({ path: `${env.evidenceDir}/w07b-ui-snapshot-toast.png`, fullPage: true });

    const status = await db.rows<{ status: string }>('SELECT status FROM portal_page WHERE id = ?', [pageId]);
    j.check('页面本身已发布（快照失败不回滚发布）', status[0]?.status, status[0]?.status === 'published');
    j.assertClean();
  } finally {
    if (conn) {
      await dropSnapshotBlockTrigger(conn, trigger).catch(() => undefined);
      await conn.end().catch(() => undefined);
    }
    if (pageId !== null && siteIdForCleanup !== null) {
      const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password).catch(() => null);
      if (sa) {
        await cleanupPage(db, sa.api, siteIdForCleanup, pageId).catch(() => undefined);
        await resolveSnapshotAlertsCreatedAfter(db, sa.api, beforeAlertId, siteIdForCleanup).catch(() => undefined);
      }
    }
    await db.close();
  }
});

test('W-07B-UI 例外发布：sidecar 停机时超管填原因，toast 与留痕都对得上', async ({ page }, testInfo) => {
  testInfo.setTimeout(240_000);
  const j = new Journal('SYS-W07B-UI2');
  const db = new Db(j);
  let pageId: number | null = null;
  let siteIdForCleanup: number | null = null;
  let beforeAlertId = 0;

  try {
    test.skip(await sidecarUp(), 'sidecar 还在线：例外发布入口不会打开');
    const siteId = Number(process.env.E2E_SNAPSHOT_SITE_ID ?? 1146);
    siteIdForCleanup = siteId;
    const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password);
    const siteRows = await db.rows<{ tenant_id: number; code: string }>(
      'SELECT tenant_id, code FROM site WHERE id = ?', [siteId]);
    const tenantApi = sa.api.withTenant(siteRows[0].tenant_id, siteRows[0].code);
    pageId = await createDraftPage(tenantApi, siteId, 'ui-override');

    await loginAndEnterTenant(page);
    await openPublishDrawer(page, `E2E ${env.runId} ui-override`);
    const drawer = page.locator('.ant-drawer-content');
    await expect(drawer).toContainText('审核服务不可用时的超管例外发布', { timeout: 30_000 });
    const reason = `E2E ${env.runId}：审核服务停机演练，超管确认发布`;
    await page.getByPlaceholder(/必填：说明为什么必须在审核服务不可用时发布/).fill(reason);
    await page.getByRole('button', { name: /填写原因并例外发布/ }).click();
    await expect(page.locator('.ant-message')).toContainText('已例外发布，原因已写入审核留痕', { timeout: 30_000 });
    await page.screenshot({ path: `${env.evidenceDir}/w07b-ui-override-toast.png`, fullPage: true });

    const rows = await db.rows<{ failure_reason: string | null }>(
      'SELECT failure_reason FROM portal_page_review WHERE page_id = ? ORDER BY id DESC LIMIT 1', [pageId]);
    j.check('原因与操作人写进审核留痕',
      rows[0]?.failure_reason ?? null,
      String(rows[0]?.failure_reason ?? '').includes(reason) && String(rows[0]?.failure_reason ?? '').includes('超管'));
    j.assertClean();
  } finally {
    if (pageId !== null && siteIdForCleanup !== null) {
      const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password).catch(() => null);
      if (sa) {
        await cleanupPage(db, sa.api, siteIdForCleanup, pageId).catch(() => undefined);
        await resolveSnapshotAlertsCreatedAfter(db, sa.api, beforeAlertId, siteIdForCleanup).catch(() => undefined);
      }
    }
    await db.close();
  }
});
