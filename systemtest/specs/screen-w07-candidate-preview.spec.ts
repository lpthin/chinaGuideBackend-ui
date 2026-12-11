import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { Api } from '../lib/api';
import { Db } from '../lib/db';
import { Journal } from '../lib/journal';
import { env } from '../lib/env';

/**
 * W-07 补屏（一）：候选站整站预览令牌 + 引用探测 stage=candidate 全链路。
 *
 * 之前只有接口级测试（PortalPublicCandidateSiteTest / journey-j05），浏览器里从没真正用
 * `?reviewToken=` 打开过候选站，引用探测也从未在 systemtest 里创建过一轮。这里把三件事钉在一起：
 * ① 令牌只存哈希、签发即事件；② 浏览器带令牌能看、去掉令牌立刻 404；
 * ③ 候选站建的探测轮次写 stage=candidate，且不进租户正式引用统计（probeCount=0）。
 *
 * 前置：8080 当前代码、5190 前端、DB 可读。候选站复用库里 tenant 1070 的 candidate 站，
 * 不新建候选（新建要真跑 AI 出方案，代价与时长都不该由 E2E 承担）。
 */

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.locator('.ant-spin-spinning').last().waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => undefined);
  await page.waitForTimeout(600);
}

test('W-07A 候选站预览令牌与引用探测：签发/浏览器可见/撤销即失效/不进正式统计', async ({ page }, testInfo) => {
  testInfo.setTimeout(600_000);
  const j = new Journal('SYS-W07A');
  const db = new Db(j);
  const noise: string[] = [];
  page.on('pageerror', (e) => noise.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') noise.push(`console.error: ${m.text().slice(0, 200)}`);
  });

  try {
    const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password);
    const tenantId = Number(process.env.E2E_SCREEN_TENANT_ID ?? 1070);

    // 候选站现场找，不写死 id；本机 1143/1144/1145 都在，优先 E2E_CANDIDATE_SITE_ID
    const wantedSiteId = Number(process.env.E2E_CANDIDATE_SITE_ID ?? 0);
    const candidates = wantedSiteId > 0
      ? await db.rows<{ id: number; name: string; code: string; status: string; tenant_id: number }>(
          'SELECT id, name, code, status, tenant_id FROM site WHERE id = ? AND del_flag = ?', [wantedSiteId, '0'])
      : await db.rows<{ id: number; name: string; code: string; status: string; tenant_id: number }>(
          'SELECT id, name, code, status, tenant_id FROM site WHERE tenant_id = ? AND status = ? AND del_flag = ? ORDER BY id LIMIT 1',
          [tenantId, 'candidate', '0']);
    expect(candidates.length, `租户 ${tenantId} 名下没有 candidate 站，先造一套候选再跑这条`).toBeGreaterThan(0);
    const site = candidates[0];
    j.check('候选站样本可用（status=candidate）', { id: site.id, name: site.name, tenantId: site.tenant_id }, site.status === 'candidate');

    // 签发：令牌明文只回这一次，库里存 SHA-256
    const issued = await sa.api.post(`/api/admin/sites/${site.id}/preview-links?label=W07-E2E`, {});
    expect(issued.success, `签发预览链接失败：${issued.code} ${issued.message}`).toBe(true);
    const link = issued.data as { siteId: number; previewToken: string; previewUrl: string; expiresAt: string };
    j.check('签发回体带 32 字节级预览令牌与地址', link, link.previewToken.length >= 20 && link.previewUrl.includes('reviewToken='));

    const hash = createHash('sha256').update(link.previewToken).digest('hex');
    const sessions = await db.rows<{ id: number; token_hash: string; scopes: string; revoked_at: string | null }>(
      'SELECT id, token_hash, scopes, revoked_at FROM portal_review_session WHERE site_id = ? AND token_hash = ? ORDER BY id DESC LIMIT 1',
      [site.id, hash]);
    expect(sessions.length, '库里没有这次签发的会话行').toBe(1);
    const session = sessions[0];
    j.check('库里只存哈希，不落明文；作用域指向本站点',
      { tokenHashPrefix: session.token_hash.slice(0, 12), scopes: session.scopes, revokedAt: session.revoked_at },
      session.token_hash !== link.previewToken && String(session.scopes).includes(`site:${site.id}`));

    const anon = Api.anonymous(env.apiBase, j);

    // JSON 链路：带令牌 200，不带/假令牌 404
    const siteRes = await anon.get(`/api/portal/public/site?reviewToken=${encodeURIComponent(link.previewToken)}`);
    j.check('公开站点接口带合法令牌可读候选站', { status: siteRes.status, code: siteRes.code }, siteRes.success);
    const contextRes = await anon.get(`/api/portal/public/review/${encodeURIComponent(link.previewToken)}/context`);
    const ctx = contextRes.data as { scope?: string; ticketWritable?: boolean } ?? {};
    j.check('预览上下文声明 scope=site 且不开放提交', ctx, ctx.scope === 'site' && ctx.ticketWritable === false);

    const noToken = await anon.get('/api/portal/public/site');
    const fakeToken = await anon.get('/api/portal/public/site?reviewToken=deadbeefdeadbeefdeadbeefdeadbeef');
    j.check('不带令牌的候选站是 404', { status: noToken.status, code: noToken.code }, noToken.status === 404);
    j.check('假令牌同样是 404', { status: fakeToken.status, code: fakeToken.code }, fakeToken.status === 404);

    // 引用探测：只建轮次不跑模型，stage 必须由后端判成 candidate
    const models = await sa.api.get(`/api/admin/portal/citation-probes/models?siteId=${site.id}`);
    const modelRows = (models.data as Array<Record<string, unknown>>) ?? [];
    let probeId: number | null = null;
    if (models.success && modelRows.length > 0) {
      const modelIds = modelRows.map(m => Number(m.id ?? m.modelId)).filter(n => Number.isFinite(n) && n > 0);
      const createdProbe = await sa.api.post('/api/admin/portal/citation-probes', { siteId: site.id, modelIds });
      if (createdProbe.success) {
        const probe = createdProbe.data as Record<string, unknown>;
        probeId = Number(probe.id);
        j.check('候选站创建的探测轮次 stage=candidate（不进正式统计）',
          { id: probeId, stage: probe.stage, targetCount: probe.targetCount, questionCount: probe.questionCount },
          String(probe.stage) === 'candidate');
      } else {
        j.note('候选站引用探测创建被拒（模型/题库前置不满足），本条记为未覆盖', createdProbe);
      }
    } else {
      j.note('没有可探模型，跳过候选探测创建（不拿正式统计冒充）', models);
    }

    // 候选探测不进租户正式统计口径
    const tenantApi = sa.api.withTenant(site.tenant_id, site.code);
    const summary = await tenantApi.get(`/api/portal/citations/summary?siteId=${site.id}`);
    const summaryData = summary.data as { probeCount?: number } ?? {};
    j.check('租户正式引用统计不含候选轮次（probeCount=0）', summaryData, Number(summaryData.probeCount ?? -1) === 0);
    if (probeId !== null) {
      // 这张表没有 del_flag 列（V102 的探测轮次是流水，不做逻辑删）
      const candidateProbes = await db.count(
        "SELECT COUNT(*) AS n FROM portal_citation_probe WHERE site_id = ? AND stage = 'candidate'",
        [site.id]);
      j.check('库里确有候选探测行（与正式统计口径对照）', candidateProbes, candidateProbes >= 1);
    }

    // 浏览器：带令牌能看，导航仍续带令牌
    await page.goto(`${env.uiBase}/?reviewToken=${encodeURIComponent(link.previewToken)}`, { waitUntil: 'domcontentloaded' });
    await settle(page);
    const body = await page.locator('body').innerText();
    j.check('浏览器带令牌打开了候选站（不是 404 页）',
      { chars: body.length, head: body.slice(0, 160) },
      body.length > 80 && !body.includes('无法访问该站点') && !body.includes('页面不存在'));
    await page.screenshot({ path: `${env.evidenceDir}/w07a-candidate-preview-home.png`, fullPage: true });

    await page.goto(`${env.uiBase}/p/home?reviewToken=${encodeURIComponent(link.previewToken)}`, { waitUntil: 'domcontentloaded' });
    await settle(page);
    j.check('翻页后地址仍带同一枚预览令牌（路由守卫续带）', page.url(), page.url().includes('reviewToken='));
    await page.screenshot({ path: `${env.evidenceDir}/w07a-candidate-preview-page.png`, fullPage: true });

    // 撤销：同一地址立刻 404。这一口要过 TenantGuard 的归属比对，平台档直接打会被判 FORBIDDEN，
    // 所以用「站到这家租户」的那份 Api（与上面正式统计同一份头）。
    const revoked = await tenantApi.post(`/api/portal/review-sessions/${session.id}/revoke`, {});
    j.check('按会话 id 精确撤销成功', { sessionId: session.id, code: revoked.code }, revoked.success);
    const afterRevoke = await anon.get(`/api/portal/public/site?reviewToken=${encodeURIComponent(link.previewToken)}`);
    j.check('撤销后同一令牌立刻 404', { status: afterRevoke.status, code: afterRevoke.code }, afterRevoke.status === 404);

    expect(noise, `控制台噪声：${noise.join(' | ')}`).toEqual([]);
    j.assertClean();
  } finally {
    await db.close();
  }
});
