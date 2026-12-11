import { expect, test, type Page, type Response } from '@playwright/test';
import { Api } from '../lib/api';
import { Journal } from '../lib/journal';
import { env } from '../lib/env';

/**
 * W-07 遗漏场景 E2E（第一批）：四屏浏览器重放。
 *
 * 覆盖：AI 调用日志（GEN-18 的只读页，平台档）、素材库（GEN-17 合并后的分类/统计）、
 * 站点资料（展示内容/门店/企业信息/法务文本四 tab，租户档）。四屏都判「屏上确有该有的文案 +
 * 没有失败态 + 无 pageerror」，并把整页截图留证据目录。
 *
 * 素材库与站点资料在平台档没有租户上下文（/api 会回 TENANT_REQUIRED），所以先切「客户」档
 * 再进——这不是绕过，正是租户管理员真实的使用姿势。
 *
 * 未纳入本批的 W-07 场景（已有单测/接口档，缺浏览器强制复现手段）：
 * - 候选站引用探测（需要一套 candidate 站 + preview token 的完整前采链路）；
 * - 超管例外发布 / 快照失败提示（需要先人为让 sidecar 或快照写入失败）；
 * - 补图入口（需要一篇缺封面文章并由 AI 补图真跑）。
 * 这三条记在 Spec 的 W-07 剩余项里，不在这条用例里假装覆盖。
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

test('W-07 遗漏场景：AI 日志 / 素材库 / 站点资料可用且无失败态', async ({ page }, testInfo) => {
  testInfo.setTimeout(300_000);
  const j = new Journal('SYS-W07');
  const noise: string[] = [];
  const failedApi: string[] = [];
  page.on('pageerror', (e) => noise.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') noise.push(`console.error: ${m.text().slice(0, 200)}`);
  });
  page.on('response', (r: Response) => {
    if (r.url().includes('/api/') && r.status() >= 400) {
      failedApi.push(`${r.status()} ${r.url().replace(env.uiBase, '').replace(env.apiBase, '')}`);
    }
  });

  // 选哪一家：与 SYS-J13 同口径，E2E_SCREEN_TENANT_ID 指定本机有内容的一家
  const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password);
  const tenants = await sa.api.get('/api/admin/tenants?page=1&size=200');
  const rows = (tenants.data as { records?: Array<{ id: number; name: string }> })?.records
    ?? (tenants.data as Array<{ id: number; name: string }>) ?? [];
  const wantedId = Number(process.env.E2E_SCREEN_TENANT_ID ?? 1070);
  const tenant = rows.find(t => t.id === wantedId);
  expect(tenant, `第 ${wantedId} 号租户在 /api/admin/tenants 返回里找不到`).toBeTruthy();

  // 界面登录：与 SYS-J13 同一条纪律，不用 localStorage 塞 token
  await page.goto(`${env.uiBase}/login`, { waitUntil: 'domcontentloaded' });
  await page.getByPlaceholder('用户名').fill(env.superAdmin.username);
  await page.getByPlaceholder('密码').fill(env.superAdmin.password);
  await page.locator('.login-button').click();
  await page.waitForURL(/\/workspace/, { timeout: 30_000 });
  await settle(page);

  // ── 平台档：AI 日志（AI 配置组 → AI 日志） ────────────────────────────────
  const group = page.locator('.ant-menu-submenu-title', { hasText: 'AI 配置' }).first();
  expect(await group.isVisible().catch(() => false), '平台档侧栏缺「AI 配置」分组').toBe(true);
  const leaf = page.locator('.ant-menu-item', { hasText: 'AI 日志' }).first();
  if (!(await leaf.isVisible().catch(() => false))) {
    await group.click();
    await page.waitForTimeout(500);
  }
  await page.locator('.ant-menu-item', { hasText: 'AI 日志' }).first().click();
  await settle(page);
  const aiText = await page.locator('body').innerText();
  for (const needle of ['调用数', '失败率', '平均耗时']) {
    expect(aiText, `AI 日志缺「${needle}」`).toContain(needle);
  }
  expect(aiText).not.toContain('读取失败');
  await page.screenshot({ path: `${env.evidenceDir}/w07-ai-logs.png`, fullPage: true });

  // ── 租户档：素材库 + 站点资料（两个口都需要租户上下文） ───────────────────
  await switchScope(page, '客户');
  await pickTenant(page, tenant!.name);

  for (const p of [
    { name: '素材库', path: '/workspace/media/library', must: ['素材'], deny: ['加载失败', '读取失败'] },
    { name: '站点资料', path: '/workspace/portal/materials', must: ['展示内容', '门店', '企业信息', '法务文本'], deny: ['加载失败', '读取失败'] },
  ]) {
    await page.goto(`${env.uiBase}${p.path}`, { waitUntil: 'domcontentloaded' });
    await settle(page);
    await expect(page.locator('body')).toContainText(p.must[0], { timeout: 20_000 });
    const text = await page.locator('body').innerText();
    for (const needle of p.must) {
      expect(text, `${p.name} 缺「${needle}」`).toContain(needle);
    }
    for (const needle of p.deny) {
      expect(text, `${p.name} 出现失败态「${needle}」`).not.toContain(needle);
    }
    await page.screenshot({ path: `${env.evidenceDir}/w07-${p.path.replaceAll('/', '-')}.png`, fullPage: true });
  }

  expect(noise, `控制台噪声：${noise.join(' | ')}`).toEqual([]);
  j.note('W-07 这一趟 /api 的 4xx·5xx 清单（不是硬断言，报告里单看）', failedApi);
});
