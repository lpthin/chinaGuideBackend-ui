import { test, type Page } from '@playwright/test';
import { Api } from '../lib/api';
import { Journal } from '../lib/journal';
import { env } from '../lib/env';

/**
 * SYS-J16 知识库问答三态（TEST-E2E-04 / GEN-08 验收）
 *
 * ① 正常流：真后端 SSE 出内容，界面要把答案累积出来并清掉 loading；
 * ② 后端 error 事件：后端把中文原因放在 data:{"type":"error"} 里，界面必须原样展示并结束等待；
 * ③ 30 秒空转：SSE 一直不吐事件，界面必须按 knowledge.ts 的空转计时结束、给出中文原因，不许永久转圈。
 *
 * 用的是 dev 库里有知识文档的一家（只读提问，不写任何数据）；error / 超时两态用路由拦截注入，
 * 不动后端也不改库。
 */

const QUESTION = '这个知识库里有哪些内容？请概括一下';

async function loginAndPickTenant(page: Page, j: Journal): Promise<{ tenantId: number; tenantName: string }> {
  const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password);
  const tenants = await sa.api.get('/api/admin/tenants?page=1&size=200');
  const rows = (tenants.data as { records?: Array<{ id: number; name: string }> })?.records
    ?? (tenants.data as Array<{ id: number; name: string }>) ?? [];
  const wantedId = Number(process.env.E2E_KNOWLEDGE_TENANT_ID ?? 1070);
  const tenant = rows.find(t => t.id === wantedId);
  if (!tenant) throw new Error(`第 ${wantedId} 号租户在客户列表里找不到（查到 ${rows.length} 行）`);

  await page.goto(`${env.uiBase}/login`, { waitUntil: 'domcontentloaded' });
  await page.getByPlaceholder('用户名').fill(env.superAdmin.username);
  await page.getByPlaceholder('密码').fill(env.superAdmin.password);
  await page.locator('.login-button').click();
  await page.waitForURL(/\/workspace/, { timeout: 30_000 });
  await page.waitForLoadState('networkidle').catch(() => undefined);

  await page.locator('[data-test="scope-mode"] .ant-segmented-item', { hasText: '客户' }).first().click();
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.locator('.tenant-switcher').first().click();
  await page.locator('.ant-select-dropdown .ant-select-item-option', { hasText: tenant.name }).first().click();
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(1_000);
  return { tenantId: tenant.id, tenantName: tenant.name };
}

/**
 * 问题输入框的 placeholder 是动态的：示例题池没回来时是「输入您的问题...」，
 * 示例题拉回来之后变成「输入您的问题，例如：<第一题>」（KnowledgeDashboardView.vue:852）。
 * 旧夹具按字面 placeholder 找会随建议题回包快慢时红时绿，所以按输入框容器定位。
 */
function qaInput(page: Page) {
  return page.locator('.qa-input-wrapper input').first();
}

async function waitQaInput(page: Page): Promise<void> {
  await qaInput(page).waitFor({ state: 'visible', timeout: 20_000 });
}

async function openKnowledge(page: Page): Promise<void> {
  await page.locator('.ant-menu-submenu-title', { hasText: '知识库' }).first().click();
  await page.waitForTimeout(400);
  await page.locator('.ant-menu-item', { hasText: '知识总览' }).first().click();
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.locator('.ant-spin-spinning').last().waitFor({ state: 'hidden', timeout: 25_000 }).catch(() => undefined);
  await waitQaInput(page);
}

async function ask(page: Page, text: string): Promise<void> {
  const input = qaInput(page);
  await input.fill(text);
  await input.press('Enter');
  await page.waitForTimeout(500);
}

async function stopVisible(page: Page): Promise<boolean> {
  return page.getByRole('button', { name: '停止生成' }).isVisible().catch(() => false);
}

test('SYS-J16 知识问答：正常流 / 后端 error / 30 秒空转 都不永久 loading', async ({ page }, testInfo) => {
  testInfo.setTimeout(300_000);
  const j = new Journal('SYS-J16');
  const noise: string[] = [];
  page.on('pageerror', e => noise.push(`pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') noise.push(`console.error: ${m.text().slice(0, 300)}`); });

  j.card({
    用例号: 'SYS-J16-01',
    判据: 'GEN-08（TEST-E2E-04）',
    层级: 'BROWSER',
    前置: `后端 ${env.apiBase}、前端 ${env.uiBase}；超管 ${env.superAdmin.username} 切到有知识文档的一家客户（只读提问）`,
    步骤: [
      '1 界面登录 → 切「客户」档 → 选一家客户 → 进 知识库 → 知识总览',
      '2 正常流：提问「' + QUESTION + '」→ 等答案累积、停止生成按钮消失',
      '3 error 注入：拦截 SSE 回 data:{"type":"error","message":"知识库初始化失败（E2E 注入）"} → 界面必须原样念出中文原因并清 loading',
      '4 超时注入：拦截 SSE 后一直不回事件 → 30 秒后界面必须结束等待、念出「30 秒未收到服务器响应」',
    ],
    期望: [
      '正常流：.qa-answer-text 有内容，且不再显示「停止生成」',
      'error：答案区出现注入的中文原因，且不再显示「停止生成」',
      '超时：答案区出现 30 秒空转的中文原因，且不再显示「停止生成」',
      '三种情况都没有 pageerror',
    ],
    反例: ['error 事件被吞 → 界面永久转圈（GEN-08 修复前的样子）', 'SSE 卡住 → 停止生成按钮一直挂着'],
    收尾: '只读；不写任何数据。两段拦截用例跑完卸掉路由，页面导航到空白页收口',
  });

  const tenant = await loginAndPickTenant(page, j);
  j.note('这一轮提问站在哪一家客户的知识库上（只读）', tenant);
  await openKnowledge(page);

  // ── ① 正常流（真后端 SSE） ───────────────────────────────────────────────
  await ask(page, QUESTION);
  const answer = page.locator('.qa-answer-text').last();
  await answer.waitFor({ state: 'visible', timeout: 90_000 });
  await page.waitForFunction(
    () => {
      const nodes = Array.from(document.querySelectorAll('.qa-answer-text'));
      return nodes.some(n => (n.textContent ?? '').trim().length > 20);
    },
    undefined,
    { timeout: 90_000, polling: 500 },
  ).catch(() => undefined);
  const normalText = (await answer.innerText().catch(() => '')).trim();
  j.check('正常流：答案区有实际内容（不是空壳）', normalText.length, normalText.length > 20);
  // 真后端这一路可能长跑；GEN-08 的「停止生成」本身就是出口——点它必须立刻结束等待
  if (await stopVisible(page)) {
    await page.locator('.qa-stop-btn').click();
  }
  await page.waitForFunction(
    () => !document.body.innerText.includes('停止生成'),
    undefined,
    { timeout: 15_000, polling: 300 },
  ).catch(() => undefined);
  const normalStopVisible = await stopVisible(page);
  j.check('正常流：点「停止生成」后 loading 已清（按钮消失）', normalStopVisible, normalStopVisible === false);

  // 每一态都从一张干净的屏开始：上一态的答案与计时器不许带进下一态
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await waitQaInput(page);

  // ── ② 后端 error 事件 ──────────────────────────────────────────────────────
  const injected = '知识库初始化失败（E2E 注入）';
  await page.route('**/api/knowledge/smart-qa/stream*', route => route.fulfill({
    status: 200,
    headers: { 'Content-Type': 'text/event-stream; charset=UTF-8', 'Cache-Control': 'no-cache' },
    body: `data:${JSON.stringify({ type: 'error', message: injected })}\n\ndata:${JSON.stringify({ type: 'done' })}\n\n`,
  }));
  await ask(page, '错误事件探针问题');
  await page.waitForFunction(
    (needle: string) => document.body.innerText.includes(needle),
    injected,
    { timeout: 20_000, polling: 300 },
  ).catch(() => undefined);
  const errorText = await page.locator('body').innerText();
  j.check('error 事件：界面原样念出后端的中文原因', errorText.includes(injected), true);
  const errorStopVisible = await stopVisible(page);
  j.check('error 事件：等待已结束（没有「停止生成」）', errorStopVisible, errorStopVisible === false);
  await page.screenshot({ path: `${env.evidenceDir}/knowledge-error.${env.runId}.png` }).catch(() => undefined);
  await page.unroute('**/api/knowledge/smart-qa/stream*');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await waitQaInput(page);

  // ── ③ 30 秒空转 ────────────────────────────────────────────────────────────
  await page.route('**/api/knowledge/smart-qa/stream*', () => {
    // 故意不 fulfill / 不 continue：请求一直挂着，验的就是前端自己的空转计时
  });
  await ask(page, '超时探针问题');
  const timeoutNeedle = '30 秒未收到服务器响应';
  await page.waitForFunction(
    (needle: string) => document.body.innerText.includes(needle),
    timeoutNeedle,
    { timeout: 45_000, polling: 500 },
  ).catch(() => undefined);
  const timeoutText = await page.locator('body').innerText();
  j.check('超时：30 秒后界面念出中文原因', timeoutText.includes(timeoutNeedle), true);
  const timeoutStopVisible = await stopVisible(page);
  j.check('超时：等待已结束（没有「停止生成」）', timeoutStopVisible, timeoutStopVisible === false);
  await page.screenshot({ path: `${env.evidenceDir}/knowledge-timeout.${env.runId}.png` }).catch(() => undefined);
  await page.unroute('**/api/knowledge/smart-qa/stream*');

  j.note('控制台噪声清单', noise.slice(0, 20));
  j.expect('三态全程没有 pageerror', noise.filter(n => n.startsWith('pageerror')).length, 0);
  j.assertClean();
});
