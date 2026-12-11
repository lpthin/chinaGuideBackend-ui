import { test } from '@playwright/test';
import { Api } from '../lib/api';
import { Db } from '../lib/db';
import { Journal } from '../lib/journal';
import { env } from '../lib/env';

/**
 * SYS-J05R 建站交付链续跑（TEST-E2E-03 的后半段）
 *
 * 生成三套候选是真实 AI 长跑（单套 25~40 分钟，三套串行），完整一条 j05 用例会超过 90 分钟。
 * 这一条在同一张需求单生成完成后接手，把「候选→客户决策→转正交棒→公开 URL→首页 200」
 * 这一段跑成一个可重放的绿档；生成阶段的行由本档逐表复核（brief / candidate / site / demo 内容）。
 *
 * 只在显式给了 E2E_J05_BRIEF_ID / E2E_J05_TENANT_ID / E2E_J05_TENANT_CODE 时才跑，
 * 一把跑全量时自动 skip，避免去碰一张不知道是谁的单。
 */

const BRIEF_ID = Number(process.env.E2E_J05_BRIEF_ID ?? 0);
const TENANT_ID = Number(process.env.E2E_J05_TENANT_ID ?? 0);
const TENANT_CODE = String(process.env.E2E_J05_TENANT_CODE ?? '');

type Rec = Record<string, unknown>;
const asArray = (v: unknown): Rec[] => (Array.isArray(v) ? v as Rec[] : []);
const num = (v: unknown): number => Number(v ?? 0);
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

test.skip(BRIEF_ID <= 0 || TENANT_ID <= 0 || TENANT_CODE === '', '需要 E2E_J05_BRIEF_ID / E2E_J05_TENANT_ID / E2E_J05_TENANT_CODE');

test('SYS-J05R 建站交付链续跑：候选→客户选定→转正交棒→公开 URL→首页 200', async () => {
  // 若第三套还在跑，这里要等它进终态（最长 45 分钟），所以整档预算给 60 分钟
  test.info().setTimeout(3_600_000);
  const j = new Journal('SYS-J05R');
  const db = new Db(j);

  try {
    j.card({
      用例号: 'SYS-J05R-01',
      判据: 'G-02（能交付）、N-03（TEST-E2E-03）',
      层级: 'API',
      前置: `需求单 #${BRIEF_ID}（租户 ${TENANT_ID}）已跑完出方案；本档从候选结果接手`,
      步骤: [
        '1 复核生成阶段：brief 已进 awaiting_client/decided，candidate 每行进终态，至少一套成功',
        '2 候选清单口读回成功套的 siteId/siteCode（失败套只留原因，不拿来交付）',
        '3 签发预览令牌 → 免鉴权读选择页 → 匿名提交客户选定',
        '4 POST /{id}/promote 空 body：按最近一条客户选定转正',
        '5 库里对账：选中 enabled+promoted_at、其余 archived、brief.site_id 回填、tenant.delivery_state=delivered',
        '6 公开口：?site={交付站码} 读得到；门户首页路由 200',
      ],
      期望: [
        '至少一套候选 succeeded，交付只从成功套里选',
        '客户选定落 site_build_decision 且 brief 进 decided',
        '转正回执 publicUrl 非空（临时域名），briefStatusLabel=已转正交付',
        '交付站 enabled；公开站信息接口 200；门户首页 /?site= 200',
      ],
      反例: ['拿失败套去交付', '转正后 brief 没回填 site_id', '交付站不是 enabled'],
      收尾: '探针租户走 DELETE /api/admin/tenants/{id} 软删；残留按前缀清点',
    });

    const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password);
    const tenantScoped = sa.api.withTenant(TENANT_ID, TENANT_CODE);

    // 生成阶段可能还有一套在跑：等它进终态（brief 进 awaiting_client/decided）再接手，
    // 不能拿「部分候选还在 running」的中间态去让客户选定。
    let briefStatus = '';
    for (let i = 0; i < 270; i += 1) {
      const rows = await db.rows<{ status: string }>('SELECT status FROM site_build_brief WHERE id = ?', [BRIEF_ID]);
      briefStatus = str(rows[0]?.status);
      if (['awaiting_client', 'decided'].includes(briefStatus)) break;
      if (i % 6 === 0) j.note(`等待生成收口 +${i * 10}s`, { 状态: briefStatus });
      await new Promise(r => setTimeout(r, 10_000));
    }
    j.note('接手时需求单状态', { 状态: briefStatus });

    const briefRows = await db.rows<Rec>('SELECT id, tenant_id, status, site_id, candidate_count FROM site_build_brief WHERE id = ?', [BRIEF_ID]);
    j.check('需求单存在且归属这一家', { 行数: briefRows.length, 状态: briefRows[0]?.status ?? null, 归属: briefRows[0]?.tenant_id ?? null },
      briefRows.length === 1 && num(briefRows[0]?.tenant_id) === TENANT_ID);
    j.check('需求单已跑完出方案（awaiting_client 或 decided）', str(briefRows[0]?.status),
      ['awaiting_client', 'decided'].includes(str(briefRows[0]?.status)));

    const candRows = await db.rows<Rec>(
      'SELECT candidate_no, candidate_site_id, skeleton_key, focus, tone, stage, status, LEFT(error_message, 160) err FROM site_proposal_candidate WHERE brief_id = ? ORDER BY candidate_no',
      [BRIEF_ID]);
    const succeededRows = candRows.filter(r => str(r.status) === 'succeeded');
    j.check('候选每行进终态，且至少一套 succeeded（失败套逐条带原因）', {
      总行: candRows.length,
      成功: succeededRows.map(r => ({ 第几套: r.candidate_no, 站: r.candidate_site_id, 骨架: r.skeleton_key })),
      失败: candRows.filter(r => str(r.status) !== 'succeeded').map(r => ({ 第几套: r.candidate_no, 状态: r.status, 阶段: r.stage, 错误: str(r.err).slice(0, 80) })),
    }, candRows.every(r => ['succeeded', 'failed'].includes(str(r.status))) && succeededRows.length >= 1);

    const succeededSiteIds = new Set(succeededRows.map(r => num(r.candidate_site_id)));
    const siteRows = await db.rows<Rec>('SELECT id, tenant_id, code, status, domain, candidate_no FROM site WHERE build_brief_id = ? ORDER BY candidate_no', [BRIEF_ID]);
    j.check('候选站行都在这一家、status=candidate（预览阶段不占域名）', {
      行数: siteRows.length,
      每套: siteRows.map(s => ({ 站: s.id, 第几套: s.candidate_no, 状态: s.status, 域名: s.domain ?? null })),
    }, siteRows.every(s => num(s.tenant_id) === TENANT_ID && str(s.status) === 'candidate'));

    const candsRes = await tenantScoped.get(`/api/admin/site-briefs/${BRIEF_ID}/candidates`);
    const candList = asArray(candsRes.data);
    const chosen = candList.find(c => succeededSiteIds.has(num(c.siteId)));
    j.check('候选清单读回成功套的 siteId/siteCode', {
      条数: candList.length,
      选中: chosen ? { siteId: num(chosen.siteId), siteCode: str(chosen.siteCode), 第几套: chosen.candidateNo } : null,
    }, candsRes.success && chosen !== undefined);
    const chosenSiteId = num(chosen?.siteId);
    const chosenSiteCode = str(chosen?.siteCode);
    const chosenNo = num(chosen?.candidateNo);

    // 预览令牌：令牌即准入，公开选择页与客户答复都靠它
    const link = await tenantScoped.post(`/api/admin/sites/${chosenSiteId}/preview-links?label=J05R-客户选定`);
    const plainToken = str((link.data as Rec)?.previewToken);
    j.check('签发预览令牌（明文只在签发回执出现一次）', { 长度: plainToken.length }, plainToken.length >= 20);
    const anon = Api.anonymous(env.apiBase, j);
    const page = await anon.get(`/api/portal/public/brief/${plainToken}`);
    const P = page.data as Rec;
    j.check('免鉴权选择页读得到本单与成功套', {
      需求单: P?.briefId ?? null, 候选数: asArray(P?.candidates).length,
      每套: asArray(P?.candidates).map(c => ({ 站: c.siteId, 第几套: c.candidateNo, 骨架: c.skeletonKey })),
    }, page.success && num(P?.briefId) === BRIEF_ID && asArray(P?.candidates).some(c => num(c.siteId) === chosenSiteId));

    const real = await anon.post(`/api/portal/public/brief/${plainToken}/decide`, {
      chosenSiteId, clientNote: `就要第 ${chosenNo} 套，案例想放首页第一屏`,
    });
    j.check('客户选定提交成功（对外 200）', { status: real.status, code: real.code }, real.status === 200);
    const decisionRows = await db.rows<Rec>(
      'SELECT id, chosen_site_id, client_note FROM site_build_decision WHERE brief_id = ? AND chosen_site_id = ? ORDER BY id DESC LIMIT 1',
      [BRIEF_ID, chosenSiteId]);
    j.check('选定落库：chosen_site_id 就是成功套', { 行数: decisionRows.length, 选定: decisionRows[0]?.chosen_site_id ?? null },
      decisionRows.length === 1 && num(decisionRows[0]?.chosen_site_id) === chosenSiteId);
    const decided = await db.rows<{ status: string }>('SELECT status FROM site_build_brief WHERE id = ?', [BRIEF_ID]);
    j.expect('需求单进 decided', decided[0]?.status, 'decided');

    // 转正闸要企业信息里有一条联系方式（电话/邮箱/地址任一）；探针站先补一格，
    // 否则回 SITE_BRIEF_COMPANY_CONTACT_MISSING。
    const contact = await tenantScoped.put('/api/company/contact', {
      phone: '13800138000', email: 'e2e-j05r@example.invalid', address: 'E2E 建站交付探针地址',
    });
    j.check('转正前补企业联系方式（联系我们那一页的空白闸）', { code: contact.code }, contact.success);

    // 转正交棒
    const promote = await tenantScoped.post(`/api/admin/site-briefs/${BRIEF_ID}/promote`, {});
    const R = promote.data as Rec;
    const publicUrl = str(R?.publicUrl);
    j.check('转正回执：状态、站点、公开地址、归档数', {
      code: promote.code, briefStatus: R?.briefStatus, 标签: R?.briefStatusLabel,
      siteId: R?.siteId, publicUrl, 临时: R?.publicUrlTemporary, 归档: asArray(R?.archivedSiteIds).length,
    }, promote.success && str(R?.briefStatus) === 'promoted' && str(R?.briefStatusLabel) === '已转正交付'
      && num(R?.siteId) === chosenSiteId && publicUrl.startsWith('http') && R?.publicUrlTemporary === true);

    const siteAfter = await db.rows<Rec>('SELECT id, status, promoted_at, domain FROM site WHERE build_brief_id = ? ORDER BY candidate_no', [BRIEF_ID]);
    const chosenRow = siteAfter.find(s => num(s.id) === chosenSiteId);
    j.check('选中那套 enabled + promoted_at，其余 archived（一行不删）', {
      选中: chosenRow ? { 状态: chosenRow.status, 转正于: chosenRow.promoted_at, 域名: chosenRow.domain ?? null } : null,
      其余: siteAfter.filter(s => num(s.id) !== chosenSiteId).map(s => ({ 站: s.id, 状态: s.status })),
    }, chosenRow !== undefined && str(chosenRow.status) === 'enabled' && chosenRow.promoted_at !== null
      && siteAfter.filter(s => num(s.id) !== chosenSiteId).every(s => str(s.status) === 'archived'));

    const briefAfter = await db.rows<Rec>('SELECT status, site_id FROM site_build_brief WHERE id = ?', [BRIEF_ID]);
    j.check('需求单回填 site_id 并置 promoted', { 状态: briefAfter[0]?.status ?? null, 站: briefAfter[0]?.site_id ?? null },
      str(briefAfter[0]?.status) === 'promoted' && num(briefAfter[0]?.site_id) === chosenSiteId);

    const tenantAfter = await db.rows<Rec>('SELECT delivery_state FROM tenant WHERE id = ?', [TENANT_ID]);
    j.expect('转正这一刻租户进 delivered（计费起点）', str(tenantAfter[0]?.delivery_state), 'delivered');

    // 公开面：交付站 200 + 门户首页路由 200（BUILD-01 的「转正后无需手工配置即可访问」）
    const deliveredCode = chosenSiteCode || str(siteRows.find(s => num(s.id) === chosenSiteId)?.code);
    const publicSite = await anon.get(`/api/portal/public/site?site=${deliveredCode}`);
    j.check('交付站公开口 200（dev 档 ?site= 认站）', { 站号: deliveredCode, code: publicSite.code, 站名: str((publicSite.data as Rec)?.name).slice(0, 30) },
      publicSite.success);
    const homePage = await fetch(`${env.uiBase}/?site=${deliveredCode}`);
    const homeHtml = await homePage.text();
    j.check('交付站首页路由 200（门户壳能接住公开地址）', { 状态: homePage.status, 有挂载点: homeHtml.includes('id="app"') },
      homePage.status === 200 && homeHtml.includes('id="app"'));
    j.note('转正回执的公开地址与交付站码', { publicUrl, deliveredCode });
  } finally {
    await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password)
      .then(x => x.api.del(`/api/admin/tenants/${TENANT_ID}`))
      .catch(() => undefined);
    const left = await db.rows<Rec>('SELECT COUNT(*) AS n FROM tenant WHERE id = ? AND del_flag = ?', [TENANT_ID, '0']);
    j.expect('收尾后探针租户已软删', num(left[0]?.n), 0);
    await db.close();
  }
  j.assertClean();
});
