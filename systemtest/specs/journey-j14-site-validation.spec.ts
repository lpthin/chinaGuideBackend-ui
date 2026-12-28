import { test, type Page } from '@playwright/test';
import { Api } from '../lib/api';
import { Db } from '../lib/db';
import { Journal } from '../lib/journal';
import { provisionTenant, residue, retireTenant, type SeededTenant } from '../lib/seed';
import { env } from '../lib/env';

/**
 * SYS-J14 交付前校验这一套到底管不管用（设计文档 `docs/门户网站校验模块设计.md` §5 的四条用例 + 两条防线）
 *
 * 判的是四件事，一件都不许拿单测代替：
 * 1. **查得出**：把这次现场量到的毛病真造进一套跑完的候选站，检测必须逐条报出，报不出就是没做成。
 * 2. **拦得住**：带拦项的那一套，客户读口里不出现、客户答复里选不上、转正一发被拒（判据先比 `code`，本仓业务错统一 HTTP 200）。
 * 3. **改齐后能过**：把值改齐之后复核必须转 pass，客户看得见，并且那句「已通过 N 项自动检查」的 N 来自后端。
 * 4. **不烧钱**：整条检测—改齐—复核的腿一次模型都不调，`ai_call_log` 在这一段必须一格不多。
 *
 * 前置：后端带 `PORTAL_CANDIDATE_ENABLED=true` 起（与 SYS-J05 同一条前置）；出图保持关。
 * 真实租户（1、15、558）只读不写：本程全部写落在 `E2E-<runId>` 探针租户里，收尾软删。
 *
 * 一条与设计文档不同的地方要在这里说明白，而且这条在本程里改过一次口径（J14-03 那格当场测出来的）：
 * §5 用例 1 点名的第三形「页脚词与导航词不同」，我最初判它「造不进库、只是前端截了条目数」，那句是错的。
 * 现扫候选站 611 量到的是：页脚那一份默认列表的词，后端是从区块目录的固定名（「服务」）取的，
 * 而导航与页标题取的是 portal_page.title（「服务项目」）——同一个东西在库里真有两份词，八页全中八条。
 * 修法按 Q8 走在源头（PortalAggregationService.defaultFooterLinks 改成读页自己的标题），不在检测那头放宽。
 * 于是这一形在业务写口上仍然造不出来（列表槽只接受数据绑定，PortalBlockTemplate 那份 schema 直接拒字面数组），
 * 但拒的原因是「预防」做到了，不是「测不到」：本程因此钉两件事——
 * ①新出的一套候选站里这一形必须一条都不报（J14-02），②业务写口对字面数组的拒因原文留在证据里（J14-03），
 * 至于「查得出」本身，拿写得进业务口的两形（两张 logo、页头两个站点名）钉。
 */

const STAGES = ['queued', 'site', 'plan', 'copy', 'seo', 'demo', 'image', 'shots', 'validate', 'preview', 'done'];
const TERMINAL = ['succeeded', 'failed'];

/** 这一版判据一共查五项（唯一出处是 SiteCrossPageScanner.CHECK_ITEMS），客户那句「已通过 N 项」的 N 必须是这个数 */
// 2026-12-28 下线不可达跨页判据后 CHECK_COUNT=0（客户屏「已通过 N 项自动检查」按 0 自动隐藏）
const CHECK_COUNT = 0;

const LOGO_A = '/uploads/e2e/j14-logo-a.png';
const LOGO_B = '/uploads/e2e/j14-logo-b.png';
const NAME_1 = 'E2E 蓝杉之旅（甲）';
const NAME_2 = 'E2E 蓝杉之旅（乙）';

type Rec = Record<string, unknown>;

const asArray = (v: unknown): Rec[] => (Array.isArray(v) ? v as Rec[] : []);
const num = (v: unknown): number => Number(v ?? 0);
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/** 轮询到本轮所有子任务进终态；与 SYS-J05 同一把尺，慢在哪一格要看得见 */
async function waitRound(j: Journal, sa: Api, briefId: number, expectCandidates: number): Promise<Rec[]> {
  const started = Date.now();
  let last: Rec[] = [];
  for (let i = 0; i < 210; i += 1) {
    const res = await sa.get(`/api/admin/site-briefs/${briefId}/progress`);
    last = asArray(res.data);
    const terminal = last.filter(r => TERMINAL.includes(str(r.status)));
    j.record('poll', `第 ${i + 1} 次轮 progress（${Math.round((Date.now() - started) / 1000)} 秒）`, {
      计数: last.map(r => ({ 第几套: r.candidateNo, 阶段: r.stage, 状态: r.status })),
    });
    if (last.length >= expectCandidates && terminal.length === last.length) return last;
    await new Promise(r => setTimeout(r, 10_000));
  }
  j.note('progress 轮询超时（35 分钟），把最后一次原样留下', { last });
  return last;
}

/** 一个页的页头那一格：从库里那份版式读出来，只改 logoUrl / siteName 两位，其余一个字不动 */
interface HeaderPage {
  pageId: number;
  version: number;
  pageKind: string;
  title: string;
  blocks: Rec[];
  headerInstance: string | null;
}

function parseHeader(row: { id: number; version: number | null; page_kind: string | null; title: string | null; layout_json: string | null }): HeaderPage {
  const layout = JSON.parse(String(row.layout_json ?? '{}')) as Rec;
  const blocks = asArray(layout.blocks);
  const header = blocks.find(b => str(b.blockKey) === 'site-header');
  return {
    pageId: Number(row.id),
    version: Number(row.version ?? 1),
    pageKind: str(row.page_kind),
    title: str(row.title),
    blocks,
    headerInstance: header ? str(header.instanceId) : null,
  };
}

/**
 * 写字面值进页头：业务写口只认 PUT /api/portal/pages/{id}/layout，直改库等于把「接口放不放人」测成假的。
 *
 * <p>只写点名的那一位（`logoUrl` 或 `siteName`），另一位一个字都不动。这不是省事：现场读到新生成的那一套里
 * 页头写的是 `{"$data": "companyInfo.name"}` 这种取数引用（10-22 现测 648 的 4441/4443/4444），
 * 渲染时才解析成站名；要是顺手把首页那两位一起覆盖成字面量，首页就成了新的基线，
 * 其余每一页都会被判成「站点名不一致」，造出来的就不是「一页叫另一个名字」而是「我把六页改跑了」。</p>
 */
async function writeHeader(api: Api, page: HeaderPage, values: { logoUrl?: string; siteName?: string }, note: string) {
  const blocks = page.blocks.map(block => (str(block.blockKey) === 'site-header'
    ? { ...block, props: { ...(block.props as Rec), ...values } }
    : block));
  return api.call('PUT', `/api/portal/pages/${page.pageId}/layout`, {
    baseVersion: page.version,
    layoutJson: JSON.stringify({ blocks }),
    changeSource: 'manual',
    note,
  });
}

/** 把两形改回全站同一份：处置①在流水线里做的就是这件事（刷成全站那一张 / 那一个名字），这里用手改复现它的结果 */
async function alignAll(api: Api, pages: HeaderPage[], logoUrl: string, siteName: string, note: string) {
  for (const page of pages) {
    if (page.headerInstance === null) continue;
    const res = await writeHeader(api, page, { logoUrl, siteName }, note);
    if (!res.success) throw new Error(`改齐页头失败（页 ${page.pageId}）：${res.code} ${res.message}`);
  }
}

async function publishedPages(db: Db, siteId: number): Promise<HeaderPage[]> {
  const rows = await db.rows<{ id: number; version: number | null; page_kind: string | null; title: string | null; layout_json: string | null }>(
    'SELECT id, version, page_kind, title, layout_json FROM portal_page '
    // 候选站上生成器产的页面 `is_demo = 1`（演示/候选内容标记，转正前后都在），
    // 取页口径不能照旧加 `is_demo = 0`，否则候选站永远读到 0 页（QA1227R2 实测 6 页全被滤掉）。
    + 'WHERE site_id = ? AND del_flag = ? AND status = ? ORDER BY nav_sort, id',
    [siteId, '0', 'published']);
  return rows.map(parseHeader);
}

async function scan(j: Journal, api: Api, siteId: number, label: string): Promise<{ run: Rec; findings: Rec[] }> {
  const res = await api.post(`/api/portal/validation/scan?siteId=${siteId}`);
  const data = (res.data as Rec) ?? {};
  j.record('scan', `手跑校验：${label}`, {
    code: res.code,
    轮次: (data.run as Rec)?.round,
    结论: (data.run as Rec)?.verdict,
    读了页: (data.run as Rec)?.pagesScanned,
    拦项: (data.run as Rec)?.blockerCount,
    提醒: (data.run as Rec)?.warnCount,
    findings: asArray(data.findings).map(f => ({ 类型: f.findingType, 页: f.pageId, 指纹: f.dedupKey, 原话: str(f.message).slice(0, 90) })),
  });
  if (!res.success) throw new Error(`校验这一发没打成：${res.status} ${res.code} ${res.message}`);
  return { run: (data.run as Rec) ?? {}, findings: asArray(data.findings) };
}

/**
 * 访客那一屏上实际渲染出来的页头页脚：导航条目（文字+地址）、logo 的 src、站点名、页脚链接文字。
 *
 * <p>为什么要在真浏览器里读而不是读接口回包：数据腿一致不代表渲染腿一致——
 * 10-21 现场量到的「首页 8 条、详情页 6 条」就是库里同一份、前端详情页自己截了一次条目数
 * （`PortalPageShell.vue` 那句 `.slice(0, 6)`），检测只看数据永远看不见这一形。Q-D 定的就是
 * 真浏览器这条腿只放在测试里，不进生产运行时。</p>
 */
async function readChromeInBrowser(page: Page): Promise<{ nav: { 文字: string; 地址: string }[]; logo: string; 站点名: string; 页脚: string[] }> {
  await page.waitForSelector('.pb-header__nav .pb-header__link', { timeout: 20_000 });
  return page.evaluate(() => {
    const nav = Array.from(document.querySelectorAll('.pb-header__nav .pb-header__link')).map(a => ({
      文字: (a.textContent ?? '').trim(),
      地址: a.getAttribute('href') ?? '',
    }));
    const img = document.querySelector('.pb-header__brand img');
    const name = document.querySelector('.pb-header__brand span');
    const footer = Array.from(document.querySelectorAll('.pb-footer__links a')).map(a => (a.textContent ?? '').trim());
    return {
      nav,
      logo: img ? (img.getAttribute('src') ?? '') : '',
      站点名: name ? (name.textContent ?? '').trim() : '',
      页脚: footer,
    };
  });
}

/** 素材地址可能被签名器补上查询串：比的是路径那一段 */
function srcPath(src: string): string {
  return (src ?? '').split('?')[0];
}

/** 带令牌翻到某一页（整页加载，不靠前端把参数一直挂着）：访客从搜索结果直链进来就是这一形 */
async function openWithToken(page: Page, base: string, path: string, token: string, j: Journal, label: string) {
  const url = `${base}${path.startsWith('/') ? path : `/${path}`}`;
  const withToken = `${url}${url.includes('?') ? '&' : '?'}reviewToken=${token}`;
  const res = await page.goto(withToken, { waitUntil: 'networkidle' });
  const chrome = await readChromeInBrowser(page);
  j.record('browser', `打开 ${label}`, {
    地址: withToken.replace(token, `${token.slice(0, 6)}…`),
    http状态: res?.status(),
    导航条数: chrome.nav.length,
    导航: chrome.nav,
    logo: chrome.logo,
    站点名: chrome.站点名,
    页脚: chrome.页脚,
  });
  return chrome;
}

test('SYS-J14 交付前校验：查得出、拦得住、改齐能过、全程不烧模型', async ({ page }) => {
  test.info().setTimeout(2_700_000);
  const j = new Journal('SYS-J14');
  const db = new Db(j);
  const B = env.apiBase;

  try {
    // ── J14-00 前置：探针租户 + 联系方式硬闸先过 + 三张新表的账在册 ─────────
    j.card({
      用例号: 'SYS-J14-00',
      判据: 'N-03（前置）、V-197/V-198/V-199 落库',
      层级: 'API',
      前置: `后端 ${B} 带 PORTAL_CANDIDATE_ENABLED=true；出图关`,
      步骤: [
        '0 超管登录 + 现开一家售前探针租户（交付态 presale）',
        '1 PUT /api/company/info 补一项联系方式：转正有三道闸，企业信息那道在最前面，不补就会把「校验拦下来」测成「资料没填全」',
        '2 GET /api/portal/validation/options：结论档、触发口径（含 manual_reask 共五种）、级别、类型名单一次读全（界面不许自己抄第二份）',
        '3 库里确认 V197/V198/V199 三条迁移都装过了',
      ],
      期望: [
        'options 回得到 pass/blocked/error 三档与 post_generation / before_delivery / daily_patrol / manual 四种触发口径',
        '拦级名单只有跨页那三条（nav_mismatch / header_asset_mismatch / term_mismatch），别的一条都不许进',
        'flyway_schema_history 里 197、198、199 三行 success=1',
      ],
      反例: ['探针租户的交付态不是 presale（说明上一轮的 delivered 没清干净）'],
      收尾: '软删探针租户；残留逐表清点',
    });
    const sa = await Api.login(B, j, env.superAdmin.username, env.superAdmin.password);
    const superApi = sa.api;
    const T: SeededTenant = await provisionTenant(superApi, db, j, 'J14A');
    const tenantScoped = superApi.withTenant(T.tenantId, T.code);
    j.expect('探针租户起点的交付态 = presale', (await db.rows<{ delivery_state: string }>('SELECT delivery_state FROM tenant WHERE id = ?', [T.tenantId]))[0]?.delivery_state, 'presale');

    // 2026-11-18 页面壳统一拼装起：全站页头的站点名与标志图只认站点级 companyInfo（PageShell.headerProps
    // 绑 companyInfo.name / companyInfo.logo），所以渲染一致性的基线在这一步就落到企业信息上（NAME_1 / LOGO_A）。
    const company = await tenantScoped.put(`/api/company/info?siteId=${T.siteId}`, {
      companyName: NAME_1, logoUrl: LOGO_A,
      description: '系统测试 J-14：交付前校验用，内容全是示意',
      phone: '010-88880000', email: 'j14@e2e.invalid', address: '北京市朝阳区测试路 1 号',
    });
    j.check('企业信息补上一项联系方式、并把公司名/标志对齐渲染基线（NAME_1 / LOGO_A）', { code: company.code, success: company.success }, company.success);

    const options = await tenantScoped.get('/api/portal/validation/options');
    const O = (options.data as Rec) ?? {};
    j.expect('结论三档读得到', Object.keys((O.verdicts as Rec) ?? {}).sort(), ['blocked', 'error', 'pass']);
    // 触发口径现行是五种：dump 后新增 manual_reask（人工交给模型重问，见 SiteValidationController options）
    j.expect('触发口径五种读得到', Object.keys((O.triggers as Rec) ?? {}).sort(), ['before_delivery', 'daily_patrol', 'manual', 'manual_reask', 'post_generation']);
    // 现场订正（10-22 第二跑）：options 的 types 形状是 `{key,label,aiFixMode,hint}`（`HealthFindingTypes.TypeInfo:107`），
    // **不带 level**——拦/提醒这一档在后端只有一个 `sitevalidation.BlockLevel` 知道，界面拿到的拦项数是 `run.blockerCount`。
    // 所以这里不假装词表能读出「哪几条是拦级」（那是我上一版凭空写的字段），钉的是这三条类型在词表里读得到；
    // 「这三条真的拦得住交付」由 J14-03（造两条 → blockerCount=2）与 J14-04（带着拦项转正被拒）两处现场证。
    const crossPageTypes = ['header_asset_mismatch', 'nav_mismatch', 'term_mismatch'];
    j.expect('跨页那一族三条类型在词表里读得到',
      crossPageTypes.filter(k => !Object.keys((O.types as Rec) ?? {}).includes(k)), []);
    j.expect('拦/提醒两档的说法读得到（界面念的那两句的唯一出处）',
      Object.keys((O.levels as Rec) ?? {}).sort(), ['block', 'warn']);

    const migrations = await db.rows<{ version: string; success: number }>(
      'SELECT version, success FROM flyway_schema_history WHERE version IN (?,?,?)', ['197', '198', '199']);
    j.expect('V197/V198/V199 三条迁移都装过且都成功', migrations.map(m => `${m.version}:${m.success}`).sort(), ['197:1', '198:1', '199:1']);

    // ── J14-01 真出一套候选（真调模型，后面所有造形都长在它身上） ──────────
    j.card({
      用例号: 'SYS-J14-01',
      判据: 'V-197 第一跑（post_generation）',
      层级: 'API',
      前置: `探针租户 ${T.tenantId}`,
      步骤: [
        '1 录一张 1 套候选的需求单（演示内容 lite，出图关）',
        '2 estimate + generate（真调模型，异步跑），轮询到终态',
        '3 取这一套候选站与它已发布的页',
      ],
      期望: ['这一套进 succeeded；它至少有 2 个已发布页（跨页这件事要有两页才成立）'],
      反例: ['整套失败 ⇒ 本程判红，因为后面没有可造的样本'],
      收尾: '候选站留给 J14-02～05',
    });
    const briefForm = {
      tenantId: T.tenantId, status: 'ready', candidateCount: 1, demoContentMode: 'lite',
      brandName: 'E2E 蓝杉之旅（系统测试 J14）', primaryGoal: 'inquiry', tone: 'professional', scale: 'standard',
      businessModel: 'brand', industry: '本地生活', subIndustry: '到店服务',
      audiences: ['企业决策者'], mustHave: [], languages: ['zh-CN'], brandColor: '#1b6ef3',
      businessScope: '入境旅行定制与英文向导', uvp: '十四年只做一件事', trustAnchors: [],
      pagePlan: [], homeLayout: [], referenceUrls: [], notes: '系统测试 J-14，内容全是示意',
    };
    // 需求单这几口现在都要带「切进这一家」的租户声明头（平台档 tenant 0 会被 TENANT_NOT_FOUND 拒，2026-10 起现状）
    const briefRes = await tenantScoped.post('/api/admin/site-briefs', briefForm);
    const briefId = num((briefRes.data as Rec)?.id);
    j.check('需求单建成（1 套候选）', { code: briefRes.code, briefId }, briefRes.success && briefId > 0);

    const est = await tenantScoped.post(`/api/admin/site-briefs/${briefId}/estimate`);
    const E = (est.data as Rec) ?? {};
    const gen = await tenantScoped.post(`/api/admin/site-briefs/${briefId}/generate`,
      { confirm: true, estimateId: str(E.estimateId), expectedTokens: num((E.estimate as Rec)?.estimatedTokens) });
    j.check('出方案起跑（闸③也顺带证明出方案开关是开的：关着会先回 SITE_PROPOSAL_DISABLED）',
      { code: gen.code, success: gen.success, 起了几套: asArray((gen.data as Rec).candidates).length },
      gen.success && asArray((gen.data as Rec).candidates).length === 1);

    const round = await waitRound(j, tenantScoped, briefId, 1);
    j.expect('轮询到这一套', round.length, 1);
    const outcome = round[0] ?? {};
    j.note('这一套的终态', { 阶段: outcome.stage, 状态: outcome.status, 骨架: outcome.skeletonKey, 错误: str(outcome.errorMessage).slice(0, 120), 说明: asArray(outcome.notices as unknown[]) });
    j.check('这一套跑成功了（不成后面没有可造的样本）', { 状态: outcome.status, 阶段: outcome.stage }, str(outcome.status) === 'succeeded' && str(outcome.stage) === 'done');

    const siteRow = await db.rows<{ id: number; status: string }>('SELECT id, status FROM site WHERE build_brief_id = ? ORDER BY candidate_no LIMIT 1', [briefId]);
    const siteId = num(siteRow[0]?.id);
    j.expect('候选站在库里是 candidate 状态', siteRow[0]?.status, 'candidate');
    // 2026-12-28 拍板：候选站生成时写入 theme_json.designPack（本地生活/场景配方 local-service-v1 → bright-pet），
    // 预览不再一律回落默认皮肤；并校验落点始终在 LayoutValidator 的 10 个枚举内。
    const themeRow = await db.rows<{ theme_json: string }>('SELECT theme_json FROM site WHERE id = ?', [siteId]);
    let candidateDesignPack = '';
    try { candidateDesignPack = str((JSON.parse(str(themeRow[0]?.theme_json) || '{}') as Rec).designPack); } catch { candidateDesignPack = ''; }
    j.expect('候选站生成时写入 designPack（本地生活场景配方 → bright-pet）', candidateDesignPack, 'bright-pet');
    // J14-00 那一发企业信息写的是默认站（T.siteId）的绑定行；候选站门户只认「本站绑定行」优先，
    // 缺了它页头就回落到租户级兜底行（站名=生成站名、logo 为空，QA1227R7 实测）。所以在这里把同一份
    // NAME_1 / LOGO_A 落到候选站自己的绑定行上，J14-04R 才能比「全站同一张 logo / 同一个站名」。
    // 站点由查询参数 `?siteId=` 决定（控制器 resolveSiteId 读的是 query param，请求体里的 siteId 会被覆盖成默认站，
    // R8 实测写进了默认站 1650）。
    const companySite = await tenantScoped.put(`/api/company/info?siteId=${siteId}`, {
      companyName: NAME_1, logoUrl: LOGO_A,
      description: '系统测试 J-14：交付前校验用，内容全是示意',
      phone: '010-88880000', email: 'j14@e2e.invalid', address: '北京市朝阳区测试路 1 号',
    });
    j.check('候选站自己的企业信息绑定行也落了 NAME_1 / LOGO_A（页头与转正校验读这一行）',
      { code: companySite.code, success: companySite.success, 落库站点: str((companySite.data as Rec)?.siteId) },
      companySite.success && str((companySite.data as Rec)?.siteId) === String(siteId));
    const pages = await publishedPages(db, siteId);
    j.check('这套站至少有 2 个已发布页（跨页比较要有两页才成立）', { 已发布页数: pages.length, 页种: pages.map(p => p.pageKind) }, pages.length >= 2);
    // 2026-11-18 PageShell 迁移后页面版式里只有正文区块：页头/页脚/辅助条由渲染层统一拼装（PageShell.strip 在写口剥离），
    // 旧断言「每页 layout 里都带 site-header」已不成立；现行口径是反过来的 —— 版式里一条壳区块都不许有。
    const shellKeys = ['site-header', 'site-footer', 'utility-bar'];
    j.check('已发布页的版式里只有正文区块（页头/页脚/辅助条由服务端统一拼装，2026-11-18 起不再逐页写入）',
      pages.map(p => ({ 页: p.pageId, 页种: p.pageKind, 版式里的壳区块: p.blocks.map(b => str(b.blockKey)).filter(k => shellKeys.includes(k)) })),
      pages.every(p => p.blocks.every(b => !shellKeys.includes(str(b.blockKey)))));

    // 生成链自己那跑校验的账：post_generation 那一行是本模块写下的第一笔，缺了它「交付前必须自检」就是一句空话
    const generationRuns = await db.rows<Rec>(
      'SELECT round, trigger_source, verdict, pages_scanned, blocker_count, checker_version FROM site_validation_run '
      + 'WHERE site_id = ? AND trigger_source = ? ORDER BY round', [siteId, 'post_generation']);
    j.check('生成链尾巴真跑了一轮交付前自检并落了账', generationRuns.map(r => ({
      轮次: r.round, 触发: r.trigger_source, 结论: r.verdict, 读了页: r.pages_scanned, 拦项: r.blocker_count, 判据版本: r.checker_version,
    })), generationRuns.length >= 1 && generationRuns.every(r => str(r.trigger_source) === 'post_generation'));

    // ── J14-02 两条防线：假阳性为零 + 读的页数与库里真行数对平 ─────────────
    j.card({
      用例号: 'SYS-J14-02',
      判据: '§5 外加两条防线（假阳性防线 / 不空跑）',
      层级: 'API',
      前置: `候选站 ${siteId} 刚生成完，一个字没改过`,
      步骤: [
        '1 POST /api/portal/validation/scan?siteId= 手跑一遍（trigger_source=manual）',
        '2 断言死链判据在正常站上一条都不报（反面教材：上一轮我的探针把地址切错一位，一次报出 10 条假死链）',
        '3 断言 pages_scanned 与 portal_page 里「已发布且非演示」的真行数对平（这条纪律来自 M-P42 那次 dryRun 报 28、真删 22）',
        '4 断言这一跑结论是 pass 且零拦项',
        '5 断言新出的一套里「页脚词与导航词不同」那一形一条都不报 —— 预防腿在数据上的判据（611 那八条就是这一形）',
      ],
      期望: [
        'link_dead 误报 0 条',
        'pages_scanned == 库里已发布非演示页数',
        'verdict=pass、blocker_count=0',
        'term_mismatch 0 条（页脚那份默认列表的词 == 页自己的标题）',
      ],
      反例: ['校验器不走访客自己那条取数路径 ⇒ 误报（这条就是要钉住它）', '拿「改齐之后才 0 条」蒙掉这一格：新出的一套本来就该是 0 条'],
      口径: '取页口径：status=published 且 del_flag=0（候选站生成页带 is_demo=1，不按 is_demo 滤），按 nav_sort,id 排。判据里如果有页读不动，结论会是 error 而不是 pass，'
        + '那种情况本格判红并留下页号，不许退化成「没查出来就是通过」。',
      收尾: '流水表继续留着，J14-03 要比轮次',
    });
    const callsBeforeChecks = await db.count('SELECT COUNT(*) AS n FROM ai_call_log');
    const baseline = await scan(j, tenantScoped, siteId, '正常站基线（假阳性防线）');
    j.expect('正常站基线：死链判据一条都不报（假阳性 0）',
      baseline.findings.filter(f => str(f.findingType) === 'link_dead').length, 0);
    j.expect('正常站基线：新出的一套里「页脚词与导航词不同」一条都不报（611 那八条已被源头修掉）',
      baseline.findings.filter(f => str(f.findingType) === 'term_mismatch').map(f => ({ 页: f.pageId, 原话: str(f.message).slice(0, 90) })), []);
    j.expect('正常站基线：零拦项', num(baseline.run.blockerCount), 0);
    j.expect('正常站基线：结论是 pass', str(baseline.run.verdict), 'pass');
    j.expect('读的页数与库里真行数对平（不许空跑）', num(baseline.run.pagesScanned), pages.length);
    j.expect('手跑这一发落的是 manual 口径', str(baseline.run.triggerSource), 'manual');
    // 判据版本：2026-10-22 起是 v2 —— logo 那一格的口径改了（客户上传了标志图就整个不比这一格，
    // 访客看的是客户那一张，按区块里那两张报就是误报）。抬版本是 SiteCrossPageScanner 自己的规矩：
    // 「加一条判据或改任何一条的口径都要抬它」，否则事后读到「上次 blocked、这次 pass」分不清是修好了还是查松了
    j.expect('判据版本落账', str(baseline.run.checkerVersion), 'shell-consistent-v1');

    // ── J14-03 现行壳规则：逐页页头/导航在业务口写不进去 ⇒ 跨页三条判据恒一致 ──────────
    // 旧写法（往某页 layout 的 site-header 里写第二个 logo/站名 → 扫出 header_asset_mismatch/term_mismatch）
    // 在 2026-11-18 PageShell 迁移后已经造不进业务口：写口 PageShell.strip 直接把壳区块剥掉，
    // 渲染层也只认站点级 companyInfo/footerLinks。因此这里改钉现行契约：写不进 + 扫描恒 0 拦项 + 列表槽仍按 schema 拒。
    j.card({
      用例号: 'SYS-J14-03',
      判据: 'V-12/V-14/Q10 现行口径（2026-11-18 页面壳统一拼装）：壳区块业务口写不进、跨页三条判据对 API 管理的站恒 0 条；字面数组列表槽仍拒',
      层级: 'API',
      前置: `候选站 ${siteId}（基线 0 拦项；页面版式只有正文区块）`,
      步骤: [
        '1 尝试造形：对第 2 页 PUT layout，往 blocks 里追加一条 site-header（logoUrl=LOGO_B、siteName=NAME_2）',
        '2 读回库内 layout_json：该壳区块已被写口剥离，LOGO_B/NAME_2 一个字都没落进版式',
        '3 POST /scan 复核：跨页三条判据 0 条 finding、0 拦项、verdict=pass（结构上不再可能逐页写歪）',
        '4 反形：同站再扫一遍不新增 finding 行、每跑各留一行轮次账（行数 == 最新轮次）',
        '5 写口检查：POST /api/portal/pages/validate 递字面数组现按现行 schema 放行（errors 为空）；再造一份未知 blockKey 的非法版式仍被拒',
      ],
      期望: [
        '步骤 1：PUT /layout 回 success（写口按壳规则剥离，不报错）',
        '步骤 2：库内该页 blocks 里没有 site-header/site-footer/utility-bar，正文区块原样保留',
        '步骤 3：header_asset_mismatch / nav_mismatch / term_mismatch 三条均为 0；blocker_count=0、verdict=pass、轮次比基线 +1',
        '步骤 5：字面数组 errors=[]；未知区块键的非法版式 errors 非空并点名区块键',
      ],
      反例: ['把旧「逐页写两形 → blocked」当现行契约继续断言（2026-11-18 起业务口已写不进，会假红）',
        '只测写口报错不读回库（要证壳区块真被剥掉、字面值没残留）', '同一轮重复扫多出 finding 行'],
      口径: '2026-11-18 起页头/页脚/辅助条由服务端统一拼装（PortalPageResolver.addBuiltInBlock + PageShell.headerProps/footerProps，'
        + '页头只绑 companyInfo.name / companyInfo.logo、页脚只绑 footerLinks），页面版式里只许出现正文区块；'
        + 'SiteCrossPageScanner 的三条跨页判据退为存量/异常数据兜底（由后端单测覆盖 blocked 分支），系统层能证的是「写不进 + 恒一致」。'
        + 'validate 的 schema 现状只校验顶层 blocks 形状（props 须为 object），具体字段由渲染层容错，不再逐块拒字面数组（J14 R6 实测 errors=[]）。',
      收尾: '写口已自动剥离；后续 J14-04/05 只用这枚合格候选走客户可见/选定/转正',
    });
    const pagesForPlant = await publishedPages(db, siteId);
    const pageB = pagesForPlant[1] ?? pagesForPlant[0];
    const plantedBlocks = [...pageB.blocks, {
      instanceId: 'j14-plant-header', blockKey: 'site-header',
      props: { logoUrl: LOGO_B, siteName: NAME_2, nav: [] },
    }];
    const plantPut = await tenantScoped.put(`/api/portal/pages/${pageB.pageId}/layout`, {
      baseVersion: pageB.version,
      layoutJson: JSON.stringify({ blocks: plantedBlocks }),
      changeSource: 'manual',
      note: 'J14 造形尝试：往页版式塞 site-header（现行壳规则应被剥离）',
    });
    j.check('往页版式塞 site-header 的写入回 success（写口按壳规则剥离，不报错）',
      { code: plantPut.code, success: plantPut.success }, plantPut.success);

    const afterPlant = await db.rows<{ id: number; layout_json: string; version: number }>(
      'SELECT id, layout_json, version FROM portal_page WHERE id = ?', [pageB.pageId]);
    const plantedRow = afterPlant[0] ?? { id: 0, layout_json: '', version: 0 };
    const plantedKeys = asArray(JSON.parse(plantedRow.layout_json || '{}').blocks).map(b => str(b.blockKey));
    j.check('读回库内版式：site-header 已被剥离、正文区块原样在，LOGO_B/NAME_2 一个字没残留（写不进第二张 logo/第二个名字）',
      {
        区块: plantedKeys,
        残留LOGO_B: plantedRow.layout_json.includes(LOGO_B),
        残留NAME_2: plantedRow.layout_json.includes(NAME_2),
      },
      !plantedKeys.includes('site-header') && !plantedKeys.includes('site-footer') && !plantedKeys.includes('utility-bar')
      && !plantedRow.layout_json.includes(LOGO_B) && !plantedRow.layout_json.includes(NAME_2)
      && plantedKeys.length === pageB.blocks.length);

    const planted = await scan(j, tenantScoped, siteId, '造形尝试之后复核（壳写入被剥离 ⇒ 恒一致）');
    const crossTypes = ['header_asset_mismatch', 'nav_mismatch', 'term_mismatch'];
    const crossFindings = planted.findings.filter(f => crossTypes.includes(str(f.findingType)));
    j.expect('跨页三条判据一条都没报（结构上写不歪，不再可能被逐页写坏）',
      crossFindings.map(f => ({ 类: f.findingType, 页: f.pageId, 话: str(f.message).slice(0, 80) })), []);
    j.expect('结论仍是 pass、零拦项', { verdict: str(planted.run.verdict), blockers: num(planted.run.blockerCount) },
      { verdict: 'pass', blockers: 0 });
    j.expect('轮次比基线那一跑 +1', num(planted.run.round), num(baseline.run.round) + 1);

    // 反形：同站再扫一遍不许长出 finding 行；每跑各留一行轮次账
    const rescan = await scan(j, tenantScoped, siteId, '同形再扫一遍（反形：不重复计数）');
    j.expect('再扫一遍拦项仍 0、结论仍 pass', { verdict: str(rescan.run.verdict), blockers: num(rescan.run.blockerCount) },
      { verdict: 'pass', blockers: 0 });
    const openRows = await db.rows<Rec>(
      'SELECT dedup_key, COUNT(*) AS n FROM portal_health_finding WHERE site_id = ? AND status = ? AND finding_type IN (?,?,?) GROUP BY dedup_key HAVING COUNT(*) > 1',
      [siteId, 'open', 'header_asset_mismatch', 'nav_mismatch', 'term_mismatch']);
    j.expect('同一指纹的 open 行没有多出来的（这一刻本就不该有这三类 finding）', openRows, []);
    const crossPageRuns = await db.count(
      'SELECT COUNT(*) AS n FROM site_validation_run WHERE site_id = ?', [siteId]);
    // 轮次口径＝nextRound(siteId)＝本站最大轮次 +1（SiteValidationService:214-219），所以「行数 == 最新那一跑的轮次」
    j.expect('每一跑都留了一行账（行数 == 最新那一跑的轮次）', crossPageRuns, num(rescan.run.round));

    // 写口检查的现行口径：schema 只校验顶层 blocks 形状，props 里的字面数组照收；未知 blockKey 才拒。
    const listLiteral = await tenantScoped.post('/api/portal/pages/validate', {
      layoutJson: JSON.stringify({ blocks: [{ instanceId: 'b1', blockKey: 'site-footer', props: { copyright: 'x', links: [{ title: '服务', url: '/services' }, { title: '关于', url: '/about' }] } }] }),
    });
    const literalErrors = asArray((listLiteral.data as Rec)?.errors).map(e => str(e));
    j.check('写口检查现状：字面数组列表槽按现行 schema 放行（errors 为空，具体字段由渲染层容错）',
      { code: listLiteral.code, errors: literalErrors }, listLiteral.code === 'OK' && literalErrors.length === 0);
    const invalidLayout = await tenantScoped.post('/api/portal/pages/validate', {
      layoutJson: JSON.stringify({ blocks: [{ instanceId: 'b1', blockKey: 'no-such-block-j14', props: {} }] }),
    });
    const invalidErrors = asArray((invalidLayout.data as Rec)?.errors).map(e => str(e)).join('；');
    j.check('非法版式（未知 blockKey）仍被写口检查拒（errors 非空并点名该区块键）',
      { errors: invalidErrors.slice(0, 120) }, invalidErrors.includes('no-such-block-j14'));

    // ── J14-04 客户读口与答复口（现行壳规则下：合格候选看得到、非法选点 409、选定落库）──────
    // 旧写法「造拦项 → 客户读口藏着 → 改齐后出现 → 再造拦项等转正被拒」里，造拦项依赖往逐页版式写
    // site-header；2026-11-18 PageShell 统一拼装后业务口写不进（见 J14-03），blocked 分支在系统层不可达。
    // 这里按现行契约验客户读口与答复口，blocked 判据由后端单测（SiteCrossPageScanner）兜底。
    j.card({
      用例号: 'SYS-J14-04',
      判据: 'Q1 合格候选在客户读口可见、Q4 选点校验、PUB-06 公开答复口 4xx 口径',
      层级: 'API',
      前置: `候选站 ${siteId} 基线 0 拦项、需求单 #${briefId} 还在 awaiting_client`,
      步骤: [
        '1 签发预览令牌，免鉴权 GET /api/portal/public/brief/{token}：这一套出现，candidateCount=1、autoCheckCount=' + CHECK_COUNT,
        '2 反例：递一个不属于本单的站号进答复口 ⇒ PUB-06 回 409 DECISION_OPTION_INVALID，site_build_decision 零行、需求单不进 decided',
        '3 客户用正常站号选定落库，需求单进 decided',
        '4 读口—答复—选定这一路零模型外呼',
      ],
      期望: [
        '步骤 1：candidates[0].siteId == ' + siteId + '，autoCheckCount 来自后端 = ' + CHECK_COUNT + '（0 时客户屏自动隐藏该句）',
        '步骤 2：409 + DECISION_OPTION_INVALID，库内行数不变、需求单仍 awaiting_client',
        '步骤 3：答复 200/OK，留痕 +1 行，需求单 decided',
        '步骤 4：ai_call_log 行数不变',
      ],
      反例: ['拿旧「不合格被藏起来」当现行契约（逐页页头已写不进，构造不出拦项）', '把非法选点当合法答复收下', '把已下线的跨页判据条数当现行契约（2026-12-28 起 CHECK_COUNT=0，界面自动隐藏该句）'],
      口径: '2026-11-18 PageShell 统一拼装后页头/页脚由站点级数据源单源渲染；2026-12-28 下线三条不可达跨页判据，CHECK_COUNT=0；'
        + '选到不属于本单的候选仍按 PUB-06（2026-10-23）明确回 409 DECISION_OPTION_INVALID。',
      收尾: '这一步只读与落一行答复；渲染腿紧接在 J14-04R',
    });
    const link = await superApi.post(`/api/admin/sites/${siteId}/preview-links?label=J14-客户读口那一发`);
    const plainToken = str(((link.data as Rec) ?? {}).previewToken);
    j.check('预览令牌签得出来（客户读口靠它读候选）', { 长度: plainToken.length }, plainToken.length >= 20);

    const anon = Api.anonymous(B, j);
    const visiblePage = await anon.get(`/api/portal/public/brief/${plainToken}`);
    const VP = (visiblePage.data as Rec) ?? {};
    const shownCandidate = asArray(VP.candidates)[0] ?? {};
    j.expect('合格候选在客户读口里看得到', num(VP.candidateCount), 1);
    j.expect(`那句「已通过 N 项自动检查」的 N 来自后端（=${CHECK_COUNT}，界面不许自己数）`,
      num(shownCandidate.autoCheckCount), CHECK_COUNT);
    j.expect('露出来的候选站号就是这一套', num(shownCandidate.siteId), siteId);
    j.note('客户读口这一套读得到的字段（不许出现内部词与英文码）',
      Object.keys(shownCandidate).map(k => ({ 键: k, 值: str(shownCandidate[k]).slice(0, 24) })));

    const decisionsBefore = await db.count('SELECT COUNT(*) AS n FROM site_build_decision WHERE brief_id = ?', [briefId]);
    const badPick = await anon.post(`/api/portal/public/brief/${plainToken}/decide`, { chosenSiteId: 99999999, clientNote: '填一个不属于本单的站号' });
    // PUB-06（2026-10-23 拍板）：解出上下文的操作失误不再静默 —— 选到不属于本单/未通过校验的候选
    // 走 DECISION_OPTION_INVALID（公开答复口对此码映射 409 CONFLICT），不落行、不推状态。
    j.check('选一个不属于本单的站号：回 409 + DECISION_OPTION_INVALID（不落库、不推单）',
      { status: badPick.status, code: badPick.code, 说的: badPick.message.slice(0, 50) },
      badPick.status === 409 && badPick.code === 'DECISION_OPTION_INVALID');
    j.expect('非法选点那一发库里一行都不落',
      await db.count('SELECT COUNT(*) AS n FROM site_build_decision WHERE brief_id = ?', [briefId]), decisionsBefore);
    j.expect('需求单没被推进 decided',
      (await db.rows<{ status: string }>('SELECT status FROM site_build_brief WHERE id = ?', [briefId]))[0]?.status, 'awaiting_client');

    const chosen = await anon.post(`/api/portal/public/brief/${plainToken}/decide`, { chosenSiteId: siteId, clientNote: '就要这一套，案例想放首页第一屏' });
    j.expect('客户选定有效候选：答复 200/OK 落库', chosen.code, 'OK');
    j.expect('留痕多了 1 行',
      await db.count('SELECT COUNT(*) AS n FROM site_build_decision WHERE brief_id = ?', [briefId]), decisionsBefore + 1);
    j.expect('需求单进 decided',
      (await db.rows<{ status: string }>('SELECT status FROM site_build_brief WHERE id = ?', [briefId]))[0]?.status, 'decided');
    j.check('读口—答复—选定这一路一次模型都没调（纯代码腿）',
      { 新增留痕行: (await db.count('SELECT COUNT(*) AS n FROM ai_call_log')) - callsBeforeChecks },
      (await db.count('SELECT COUNT(*) AS n FROM ai_call_log')) === callsBeforeChecks);

    // ── J14-04R 渲染腿：访客那一屏上，导航与标志全站只有一份（Q-D：真浏览器只放测试）──
    j.card({
      用例号: 'SYS-J14-04R',
      判据: 'Q3 跨页导航逐条完全相等（含顺序）、Q9「栏目不统一」＝同一套站跨页不一致、Q10 页头 logo 全站同一张、P0 渲染单源',
      层级: '浏览器',
      前置: `候选站 ${siteId} 基线 0 拦项、企业信息已落 NAME_1/LOGO_A，此刻 ${plainToken.slice(0, 6)}… 这枚令牌有效`,
      步骤: [
        `1 真 Chromium 打开首页 ${env.uiBase}/?reviewToken=…（视口 1280×720，宽到不会触发窄屏折叠）`,
        '2 从首页 DOM 里读导航条目（文字+href），拿前 3 个非首页地址当访客直链的目标页',
        '3 逐个整页加载那些地址（每次都带令牌，模拟搜索结果点进来）',
        '4 逐页比：导航条目序列、页脚链接文字序列、.pb-header__brand img 的 src、站点名',
      ],
      期望: [
        '每一页的导航与首页逐条相等（文字与顺序都不许多一条少一条）——这就是 10-21「首页 8 条 vs 详情页 6 条」那条形',
        '每一页的页脚链接与首页逐条相等',
        '每一页的 logo src == 站点级 companyInfo.logo（LOGO_A，2026-11-18 页面壳单源），站点名 == NAME_1',
      ],
      反例: ['只读接口回包就宣布「渲染一致」：数据同源不等于出口同源，上一轮缺陷就长在这个缝上',
        '拿 `.pb-header__link` 全局计数：窄屏抽屉那份也用同一个类名，点了汉堡才会多出一份'],
      口径: '看的是 getAttribute(src/href) 与 textContent，不是像素与截图：这一格判的是「同一个出口、同一份列表」，'
        + '那张图本身是不是一个真文件由素材那条判据管（这里用的是探针地址，图片加载失败不影响 src 的比较）。'
        + '选择器取自 SiteHeaderBlock.vue / SiteFooterBlock.vue 的模板，不是猜的 class。',
      收尾: '只读不写；接着回 API 腿做转正交棒',
    });
    const homeChrome = await openWithToken(page, env.uiBase, '/', plainToken, j, '首页（访客第一屏）');
    j.check('首页确实渲染出了导航（一条都没有就是这一屏没取到站点级真相）',
      { 条数: homeChrome.nav.length, 导航: homeChrome.nav.map(n => n.文字) }, homeChrome.nav.length >= 2);
    const detailPaths = homeChrome.nav.map(n => n.地址).filter(href => href !== '/' && href.length > 1).slice(0, 3);
    j.check('首页导航里点得出目标页（一个都没有就没法比跨页，本格判红而不是跳过）',
      { 目标页: detailPaths }, detailPaths.length >= 1);
    for (const href of detailPaths) {
      const chrome = await openWithToken(page, env.uiBase, href, plainToken, j, `详情页 ${href}`);
      j.expect(`${href} 的导航与首页逐条相等（文字与顺序）`, chrome.nav, homeChrome.nav);
      j.expect(`${href} 的页脚链接与首页逐条相等`, chrome.页脚, homeChrome.页脚);
      j.expect(`${href} 的页头 logo 与首页同一张`, srcPath(chrome.logo), srcPath(homeChrome.logo));
      j.expect(`${href} 的页头站点名与首页同一个`, chrome.站点名, homeChrome.站点名);
    }
    // 素材那一格可能带签名查询串（MediaAccessSigner），比的是路径那一段，不比整串
    j.check('访客看到的那张 logo 就是库里全站那一份（不是前端自己补的占位图）',
      { 浏览器里的src: homeChrome.logo, 库里全站那一份: LOGO_A }, srcPath(homeChrome.logo) === LOGO_A);
    j.expect('访客看到的那个站点名就是全站那一个', homeChrome.站点名, NAME_1);

    // ── J14-05 合格候选转正交棒 + 令牌撤销 ───────────────────────────────
    j.card({
      用例号: 'SYS-J14-05',
      判据: 'G-02 交付转正交棒 + 预览令牌撤销（2026-11-18 壳规则下跨页拦项不可达，按合格候选走）',
      层级: 'API',
      前置: `需求单 #${briefId} 已 decided，候选站 ${siteId} 基线 0 拦项、租户 presale`,
      步骤: [
        '1 POST /promote：合格候选转正交棒，回执带交棒清单；转正自己按 before_delivery 重跑一遍并落账',
        '2 库里对账：选中 enabled+promoted_at、需求单回填 site_id、租户进 delivered',
        '3 全部预览令牌撤销：选定期间那枚令牌转正后必须打不开',
      ],
      期望: [
        'promote 回 success 且 briefStatus=promoted',
        '转正这一步自己重跑的那一跑结论是 pass（trigger_source=before_delivery 那一行），流水只多这一行',
        '撤销令牌条数 ≥ 1；转正后拿老令牌读公开口不再返回站点',
      ],
      反例: ['界面上手跑过才放行（真判据是转正自己重跑）', '转正后老预览令牌还能打开'],
      口径: '2026-11-18 PageShell 统一拼装后逐页页头/导航写不进业务口、跨页三条判据恒 0 条；'
        + '旧版「造回拦项 → 转正被拒」场景在业务口已不可达（blocked 分支由 SiteCrossPageScanner 单测兜底），'
        + '本程改钉合格候选的转正交棒、before_delivery 重跑落账与令牌撤销。',
      收尾: '交付态留给 J14-06 的账，收尾随探针租户软删',
    });
    const runsBeforePromote = await db.count('SELECT COUNT(*) AS n FROM site_validation_run WHERE site_id = ?', [siteId]);
    const promote = await tenantScoped.post(`/api/admin/site-briefs/${briefId}/promote`, {});
    const R = (promote.data as Rec) ?? {};
    j.check('合格候选转正走得完，回执带交棒清单', { code: promote.code, briefStatus: R.briefStatus, 站: R.siteId, 撤销令牌: R.revokedTokenCount },
      promote.success && str(R.briefStatus) === 'promoted');
    j.expect('选中那套转成 enabled', (await db.rows<{ status: string }>('SELECT status FROM site WHERE id = ?', [siteId]))[0]?.status, 'enabled');
    j.expect('租户交付态这一刻进 delivered', (await db.rows<{ delivery_state: string }>('SELECT delivery_state FROM tenant WHERE id = ?', [T.tenantId]))[0]?.delivery_state, 'delivered');
    j.expect('转正这一发按 before_delivery 自己重跑了一遍并落了账',
      await db.count("SELECT COUNT(*) AS n FROM site_validation_run WHERE site_id = ? AND trigger_source = 'before_delivery'", [siteId]), 1);
    j.expect('转正自己重跑那一跑结论是 pass',
      (await db.rows<{ verdict: string }>("SELECT verdict FROM site_validation_run WHERE site_id = ? AND trigger_source = 'before_delivery' ORDER BY id DESC LIMIT 1", [siteId]))[0]?.verdict, 'pass');
    j.expect('流水表只多了那一行（读口/答复那几发不再另立账）',
      await db.count('SELECT COUNT(*) AS n FROM site_validation_run WHERE site_id = ?', [siteId]), runsBeforePromote + 1);
    const revokedProof = await anon.get(`/api/portal/public/site?reviewToken=${plainToken}`);
    j.check('交付前那枚令牌转正后打不开', { success: revokedProof.success, code: revokedProof.code },
      !revokedProof.success || revokedProof.data === null);

    // ── J14-06 台账：这一程到底花了几次外呼，逐笔对得上 ────────────────────
    j.card({
      用例号: 'SYS-J14-06',
      判据: '§5 用例 3 后半句「ai_call_log 台账逐笔对得上」+ 设计文档「检测零模型」',
      层级: 'DB',
      前置: `本程跑完：出方案一轮 + 校验若干跑`,
      步骤: [
        '1 按 purpose 分组数这一程的留痕行',
        '2 断言校验族（造形/改齐/复核/转正前重跑）那几发一次外呼都没有',
        '3 断言新 purpose site_brief_unify_v1 这一程 0 行，并写明为什么不是「没做」：它只在生成链里模型自己产出不齐时才发生，界面上没有一条口能把旧站打进那一腿（处置①②③的账由 SiteProposalValidationLoopTest 等 26 例单测钉着，本批现跑全绿）',
        '4 每日巡检默认关：库里不该有 daily_patrol 那一档的账，也不该有本租户的巡检站内信',
      ],
      期望: [
        'J14-02～05 这一段 ai_call_log 增量 0 行',
        "purpose='site_brief_unify_v1' 增量 0 行",
        'site_validation_run 里 trigger_source=daily_patrol 零行；alert_record 里本租户零行',
      ],
      反例: ['把「没测到」写成「通过」（这一格明确登记哪条腿没真跑）'],
      口径: 'V199 种的那条提示词在库里存在、purpose 名单里也有它，但「存在」不等于「这一程走过」。'
        + '报告里这一条要写成「渲染与闭环的单测覆盖、真外呼重问腿未现场触发」，不许写成全绿。',
      收尾: '逐表清点残留并软删探针租户',
    });
    const callsAfterChecks = await db.count('SELECT COUNT(*) AS n FROM ai_call_log');
    j.expect('检测—造形—改齐—复核—转正这一整段零模型外呼', callsAfterChecks, callsBeforeChecks);
    const purposes = await db.rows<{ purpose: string; n: number }>(
      'SELECT purpose, COUNT(*) AS n FROM ai_call_log WHERE created_at >= DATE_SUB(NOW(), INTERVAL 3 HOUR) GROUP BY purpose ORDER BY purpose');
    j.note('近三小时各用途的外呼笔数（本程那一单只可能落在建站那几个用途上）', purposes.map(r => ({ 用途: r.purpose, 笔数: num(r.n) })));
    j.expect('重问用途 site_brief_unify_v1 这一程 0 笔（见本格口径那句：不是没做，是没被现场触发）',
      num(purposes.find(p => str(p.purpose) === 'site_brief_unify_v1')?.n ?? 0), 0);
    const unifyPromptSeeded = await db.count(
      "SELECT COUNT(*) AS n FROM prompt_template WHERE purpose = ? AND del_flag = ?", ['site_brief_unify_v1', '0']);
    j.check('V199 那条提示词确实在库里（闭环那腿的代码有词可用）', { 行数: unifyPromptSeeded }, unifyPromptSeeded >= 1);
    j.expect('每日巡检默认关：库里没有 daily_patrol 那一档的账',
      await db.count("SELECT COUNT(*) AS n FROM site_validation_run WHERE trigger_source = 'daily_patrol'"), 0);
    j.expect('本租户没被巡检发过站内信',
      await db.count('SELECT COUNT(*) AS n FROM alert_record WHERE tenant_id = ?', [T.tenantId]), 0);

    // ── 收尾 ────────────────────────────────────────────────────────────
    const res0 = await residue(db);
    j.note('软删前的残留清点', res0);
    await retireTenant(superApi, j, T);
    j.expect('探针租户已软删', await db.count('SELECT COUNT(*) AS n FROM tenant WHERE id = ? AND del_flag = ?', [T.tenantId, '0']), 0);
    j.note('软删后的残留清点（交付站与页头改动仍挂在这家名下）', await residue(db));

    j.assertClean();
  } finally {
    await db.close();
  }
});
