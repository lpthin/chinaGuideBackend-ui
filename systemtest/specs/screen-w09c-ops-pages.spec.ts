import { expect, test, type Page } from '@playwright/test';
import { Api } from '../lib/api';
import { Journal } from '../lib/journal';
import { env } from '../lib/env';

/**
 * W-09C 运营页浏览器补屏：合同台账与报警中心（规则/渠道两 tab）。
 *
 * 之前这两页只有接口/单测，没有在浏览器里真装配过。这条同时验证 W-12 合同台账与
 * W-11 的 V256 两级质量阈值规则真的长在「报警中心 → 规则」屏上。
 */

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.locator('.ant-spin-spinning').last().waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => undefined);
  await page.waitForTimeout(600);
}

test('W-09C 合同台账与报警中心可用，质量阈值两级规则在列', async ({ page }, testInfo) => {
  testInfo.setTimeout(240_000);
  const j = new Journal('SYS-W09C');
  const contractNo = `E2E-${env.runId}-C`;
  const channelName = `E2E ${env.runId} 渠道`;
  let contractId: number | null = null;
  let channelId: number | null = null;

  try {
    const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password);

    const contract = await sa.api.post('/api/admin/contracts', {
      tenantId: 1070,
      contractNo,
      signedDate: '2026-12-01',
      expiresAt: '2027-12-01',
      renewalStatus: 'active',
      owner: 'E2E',
      note: '系统测试台账，跑完即删',
    });
    expect(contract.success, `建合同失败：${contract.code} ${contract.message}`).toBe(true);
    contractId = Number((contract.data as Record<string, unknown>).id);

    // 登录回体带 X-Tenant-Id=0（平台档），而渠道创建要 TenantGuard 归属比对；
    // 不带租户头时 config 里的 tenantId=1 才是唯一声明，调用才通过。
    const channel = await sa.api.noTenant().post('/api/admin/alert/channels', {
      tenantId: 1,
      channelType: 'webhook',
      name: channelName,
      config: '{"url":"http://127.0.0.1:18097/hook","format":"feishu"}',
      isDefault: 0,
    });
    expect(channel.success, `建通知渠道失败：${channel.code} ${channel.message}`).toBe(true);
    channelId = Number((channel.data as Record<string, unknown>).id);

    await page.goto(`${env.uiBase}/login`, { waitUntil: 'domcontentloaded' });
    await page.getByPlaceholder('用户名').fill(env.superAdmin.username);
    await page.getByPlaceholder('密码').fill(env.superAdmin.password);
    await page.locator('.login-button').click();
    await page.waitForURL(/\/workspace/, { timeout: 30_000 });
    await settle(page);

    await page.goto(`${env.uiBase}/workspace/contracts`, { waitUntil: 'domcontentloaded' });
    await settle(page);
    const contractText = await page.locator('body').innerText();
    j.check('合同台账页装配出三条汇总与新建入口',
      { hasTotal: contractText.includes('合同数'), hasCreate: contractText.includes('新增台账'), row: contractText.includes(contractNo) },
      contractText.includes('合同数') && contractText.includes('新增台账') && contractText.includes(contractNo));
    await page.screenshot({ path: `${env.evidenceDir}/w09c-contracts.png`, fullPage: true });

    await page.goto(`${env.uiBase}/workspace/alert/center?tab=rules`, { waitUntil: 'domcontentloaded' });
    await settle(page);
    // 规则表按新→旧排、每页 10 条，库里累计 62 条（含历史各租户的「每日产出未完成」），
    // 两条 V256 质量阈值规则（id 19/20）落在后面页 —— 用屏上自带的规则名称筛选把它们捞到第一页再判。
    await page.getByPlaceholder('请输入规则名称').fill('质量阈值');
    await page.getByRole('button', { name: '搜索' }).first().click();
    await settle(page);
    const rulesText = await page.locator('body').innerText();
    j.check('报警中心规则页装配出 V256 两级质量阈值规则',
      { warning: rulesText.includes('质量阈值初级告警'), critical: rulesText.includes('质量阈值高级告警') },
      rulesText.includes('质量阈值初级告警') && rulesText.includes('质量阈值高级告警'));
    await page.screenshot({ path: `${env.evidenceDir}/w09c-alert-rules.png`, fullPage: true });

    await page.goto(`${env.uiBase}/workspace/alert/center?tab=channels`, { waitUntil: 'domcontentloaded' });
    await settle(page);
    const channelsText = await page.locator('body').innerText();
    j.check('通知渠道页装配出刚建的渠道，且无读取失败态',
      { row: channelsText.includes(channelName), failed: channelsText.includes('读取失败') },
      channelsText.includes(channelName) && !channelsText.includes('读取失败'));
    await page.screenshot({ path: `${env.evidenceDir}/w09c-alert-channels.png`, fullPage: true });

    j.assertClean();
  } finally {
    if (channelId !== null) {
      const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password).catch(() => null);
      if (sa) await sa.api.noTenant().del(`/api/admin/alert/channels/${channelId}`).catch(() => undefined);
    }
    if (contractId !== null) {
      const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password).catch(() => null);
      if (sa) await sa.api.del(`/api/admin/contracts/${contractId}`).catch(() => undefined);
    }
  }
});
