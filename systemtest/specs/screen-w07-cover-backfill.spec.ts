import { expect, test } from '@playwright/test';
import { Api } from '../lib/api';
import { Db } from '../lib/db';
import { Journal } from '../lib/journal';
import { env } from '../lib/env';
import { provisionTenant, retireTenant, type SeededTenant } from '../lib/seed';

/**
 * W-07 补屏（三）：缺封面文章的「AI 补封面」入口真跑一次。
 *
 * 之前只有源码扫描式单测与 CoverImageStep 的 service 级用例，接口与浏览器都没跑过。
 * 这条用一次性探针租户造一篇无封面草稿（封面为空时接口才会真调模型；已有封面会直接回原值），
 * 在文章编辑页点「AI 补封面」，断言回写封面、提示、DB 的 cover_image / reject_reason 与 media 行。
 *
 * 前置：dev 档（application-dev.yml 已把 app.ai.image.enabled 设 true）+ 平台有一行可用图像模型。
 * 真调一次模型要 10~15 秒，用例超时给 300 秒；失败就按产品语义留空 + 标「待补封面」，不写占位图。
 */
test('W-07C 缺封面补图：编辑页入口真调 AI，回写封面并摘掉待补标记', async ({ page }, testInfo) => {
  testInfo.setTimeout(300_000);
  const j = new Journal('SYS-W07C');
  const db = new Db(j);
  let seeded: SeededTenant | null = null;
  let articleId: number | null = null;

  try {
    const imageModels = await db.count(
      "SELECT COUNT(*) AS n FROM ai_model_config WHERE tenant_id = 1 AND is_active = 1 AND del_flag = '0' AND model_type LIKE '%image%'");
    test.skip(imageModels === 0, '平台没有可用的图像模型：补图入口无法真跑，不拿假成功冒充');

    const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password);
    seeded = await provisionTenant(sa.api, db, j, 'W07C');
    const tenant = seeded;

    // 造一篇无封面草稿：不传 coverImage → 落 NULL；创建时同时会写一条内容版本
    const created = await tenant.admin.post('/api/articles', {
      title: `E2E ${env.runId} 缺封面补图`,
      summary: '系统测试专用：验证 AI 补封面入口',
      content: '这是一篇用于验证补封面入口的测试正文，内容只需满足有版本。',
    });
    expect(created.success, `建文章失败：${created.code} ${created.message}`).toBe(true);
    articleId = Number((created.data as Record<string, unknown>).id);
    const emptyCover = String((created.data as Record<string, unknown>).coverImage ?? '');
    j.check('新文章封面为空（接口才会真调 AI）', { articleId, coverImage: emptyCover }, emptyCover === '');

    // 界面登录租户管理员（非超管，编辑页不会因平台档禁用补图按钮）
    await page.goto(`${env.uiBase}/login`, { waitUntil: 'domcontentloaded' });
    await page.getByPlaceholder('用户名').fill(tenant.adminUsername);
    await page.getByPlaceholder('密码').fill(tenant.adminPassword);
    await page.locator('.login-button').click();
    await page.waitForURL(/\/workspace/, { timeout: 30_000 });
    await page.waitForLoadState('networkidle').catch(() => undefined);

    await page.goto(`${env.uiBase}/workspace/articles/edit/${articleId}`, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await expect(page.locator('body')).toContainText('这篇还没有封面', { timeout: 20_000 });
    const backfill = page.getByText('AI 补封面', { exact: true });
    await expect(backfill).toBeVisible();
    await expect(backfill).toBeEnabled();

    const respPromise = page.waitForResponse(
      r => r.url().includes(`/api/workspace/articles/${articleId}/cover-image`) && r.request().method() === 'POST',
      { timeout: 180_000 },
    );
    await backfill.click();
    const resp = await respPromise;
    const payload = await resp.json();
    const data = payload?.data ?? {};
    j.check('补封面接口真的调用了模型并回写地址',
      { status: resp.status(), success: payload?.success, coverImage: data.coverImage, coverMissing: data.coverMissing },
      payload?.success === true && typeof data.coverImage === 'string' && data.coverImage.length > 0);

    await expect(page.locator('.ant-message')).toContainText('封面已补上，保存后生效', { timeout: 20_000 });
    await expect(page.locator('img[alt="封面"]').first()).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: `${env.evidenceDir}/w07c-cover-backfilled.png`, fullPage: true });

    // DB 硬证据：封面回写、待补标记摘掉、media 多一行 ai-generated
    const articleRows = await db.rows<{ cover_image: string | null; reject_reason: string | null }>(
      'SELECT cover_image, reject_reason FROM article WHERE id = ?', [articleId]);
    const coverUrl = String(data.coverImage);
    j.check('DB cover_image 已回写且待补标记被摘掉',
      { coverImage: articleRows[0]?.cover_image, rejectReason: articleRows[0]?.reject_reason },
      articleRows[0]?.cover_image === coverUrl
        && !String(articleRows[0]?.reject_reason ?? '').includes('【待补封面】'));

    const mediaRows = await db.rows<{ id: number; category: string; mime_type: string; original_name: string }>(
      'SELECT id, category, mime_type, original_name FROM media WHERE tenant_id = ? AND category = ? ORDER BY id DESC LIMIT 1',
      [tenant.tenantId, 'ai-generated']);
    j.check('素材库多了一行 ai-generated 的 WebP（AI 真跑的证据）',
      mediaRows[0] ?? null,
      mediaRows.length === 1 && mediaRows[0].mime_type === 'image/webp'
        && String(mediaRows[0].original_name).includes('article_cover'));

    if (mediaRows.length === 1) {
      await tenant.admin.del(`/api/media/${mediaRows[0].id}`);
    }
    j.assertClean();
  } finally {
    if (articleId !== null && seeded !== null) {
      await seeded.admin.del(`/api/articles/${articleId}`).catch(() => undefined);
    }
    if (seeded !== null) {
      const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password).catch(() => null);
      if (sa) await retireTenant(sa.api, j, seeded);
    }
    await db.close();
  }
});
