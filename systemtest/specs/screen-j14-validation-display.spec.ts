import { test, type Page } from '@playwright/test';
import mysql from 'mysql2/promise';
import { Api } from '../lib/api';
import { Db } from '../lib/db';
import { Journal } from '../lib/journal';
import { provisionTenant, retireTenant, type SeededTenant } from '../lib/seed';
import { env } from '../lib/env';

/**
 * SYS-J14-UI 交付前自检在「页面巡检」那一屏上的两条念法（设计文档 §6 层 2 的界面落点）
 *
 * 判两件事，都必须是浏览器里真读到的字，不是单测里拼出来的字符串：
 * 1. 顶部那一条「交付前自检」念的结论与库里 `site_validation_run` 最新那一行一致
 *    （blocked 就说有几条拦项、pass 就说 0 条拦项，从没跑过就说「还没跑过」）；
 * 2. 「按页面看这一套」那一句归的堆与 `portal_health_finding` 里 open 那批逐页条数一致
 *    ——归堆只改呈现不改计数，屏上每一页的条数加起来必须等于表里 open 的总条数。
 *
 * 样本：库里已经有「有 open 拦项、且已发布页不少于 2 页」的活站就直接只读用它；
 * 没有（干净库、跑到前面轮次把巡检行清掉了）就现场造一套 `E2E-<runId>-J14UI` 探针租户：
 * 开通 → 默认站启用 → 再建第二站并启用（巡检屏「站点」筛选只在多家站时出现，选站那一步要真实可走）
 * → 对默认站各跑一次「手动巡检」与「交付前自检」（只读页面与内容表，零模型调用）。
 * 收尾软删探针租户，并把探针站落在 portal_health_finding / site_validation_run 的行删干净。
 */

interface GroupRow {
  page_id: number | null;
  n: number;
}

interface Target {
  siteId: number;
  siteName: string;
  tenantId: number;
  tenantName: string;
}

async function bodyText(page: Page): Promise<string> {
  return page.locator('body').innerText().catch(() => '');
}

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.locator('.ant-spin-spinning').last()
    .waitFor({ state: 'hidden', timeout: 25_000 }).catch(() => undefined);
  await page.waitForTimeout(800);
}

/** 顶栏「平台 / 客户」分段控件：切档必然整页刷新（TenantSwitcher 里那三处 location.reload） */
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

test('SYS-J14-UI 自检那一条与按页面分组：屏上每个数都对得上库里的账', async ({ page }, testInfo) => {
  testInfo.setTimeout(300_000);
  const j = new Journal('SYS-J14-UI');

  const noise: string[] = [];
  page.on('pageerror', e => noise.push(`pageerror: ${e.message}`));
  page.on('console', m => {
    if (m.type() === 'error') noise.push(`console.error: ${m.text().slice(0, 300)}`);
  });

  const db = new Db(j);

  /** 从库里现场挑「有 open 拦项、且已发布的页不少于 2 页」的活站（del_flag=0 的站） */
  const findTarget = async (): Promise<Target | null> => {
    const candidates = await db.rows<{ site_id: number; open_rows: number }>(
      `SELECT site_id, COUNT(*) AS open_rows FROM portal_health_finding
        WHERE status = 'open' GROUP BY site_id HAVING open_rows > 0 ORDER BY open_rows DESC LIMIT 8`);
    const named = await db.rows<{ id: number; name: string; tenant_id: number; status: string }>(
      `SELECT s.id, s.name, s.tenant_id, s.status FROM site s WHERE s.del_flag = 0`);
    for (const row of candidates) {
      const site = named.find(s => s.id === Number(row.site_id));
      if (!site) continue;
      const pages = await db.count(
        `SELECT COUNT(*) AS n FROM portal_page WHERE site_id = ? AND status = 'published' AND del_flag = 0`,
        [site.id]);
      if (pages < 2) continue;
      const tenantRows = await db.rows<{ name: string }>(`SELECT name FROM tenant WHERE id = ?`, [site.tenant_id]);
      return {
        siteId: site.id, siteName: site.name, tenantId: site.tenant_id,
        tenantName: tenantRows[0]?.name ?? '',
      };
    }
    return null;
  };

  let seeded: SeededTenant | undefined;
  let probeSiteId = 0;
  let probeConn: mysql.Connection | null = null;
  const sa = await Api.login(env.apiBase, j, env.superAdmin.username, env.superAdmin.password);

  try {
    // ── 0 先只读库：挑一家有 open 拦项的站，屏上要看的就是它 ──────────────────
    let target = await findTarget();
    if (!target) {
      // 干净库/无现成样本：造一套探针租户，现场把 open 拦项与自检查出来（全部走业务接口，零模型调用）
      seeded = await provisionTenant(sa.api, db, j, 'J14UI');
      probeSiteId = seeded.siteId;
      const scoped = sa.api.withTenant(seeded.tenantId, seeded.code);
      // 第二站：巡检屏「站点」筛选只在多家站时摆，且选站那一步要真实可走
      const second = await scoped.post('/api/admin/sites', { name: 'E2E 第二站', code: `${seeded.code}-b` });
      j.expect('探针租户建第二站回 OK', second.code, 'OK');
      const secondId = Number((second.data as Record<string, unknown>)?.id ?? 0);
      const enabledSecond = await scoped.put(`/api/admin/sites/${secondId}`, { status: 'enabled' });
      j.expect('探针租户第二站启用回 OK', enabledSecond.code, 'OK');
      // 默认站手动巡检（只读页面与内容表，产 finding）+ 交付前自检（落一行 site_validation_run）
      const health = await scoped.post(`/api/portal/health/scan?siteId=${seeded.siteId}`);
      j.expect('探针站手动巡检回 OK', health.code, 'OK');
      const validation = await scoped.post(`/api/portal/validation/scan?siteId=${seeded.siteId}`);
      j.expect('探针站交付前自检回 OK', validation.code, 'OK');
      j.note('库里没有现成的「open 拦项 + 发布页≥2」活样本 ⇒ 本轮造探针租户并现场扫一遍（收尾软删租户并删探针巡检行）',
        { tenantId: seeded.tenantId, siteId: seeded.siteId, health: health.data, validation: validation.data });
      target = await findTarget();
    }
    j.expect('库里挑得出一家有 open 拦项、且发布页不少于 2 页的站（这一屏要有活样本）', target !== null, true);
    if (!target) {
      j.assertClean();
      return;
    }
    const picked: Target = target;
    j.note('这一轮浏览器站在哪家租户、哪一站上看自检那一条（只读/screen 只点不改）', picked);

    const groups = await db.rows<GroupRow>(
      `SELECT page_id, COUNT(*) AS n FROM portal_health_finding
        WHERE site_id = ? AND status = 'open' GROUP BY page_id ORDER BY page_id`, [picked.siteId]);
    const totalOpen = groups.reduce((sum, g) => sum + Number(g.n), 0);
    j.note('库里这一站 open 那批的逐页条数（屏上那一句要与此逐字对上）', {
      归堆: groups.map(g => ({ 页: g.page_id, 条数: Number(g.n) })), 合计: totalOpen,
    });

    const latest = await db.rows<{ verdict: string | null; blocker_count: number | null; round: number | null }>(
      `SELECT verdict, blocker_count, round FROM site_validation_run WHERE site_id = ? ORDER BY id DESC LIMIT 1`,
      [picked.siteId]);
    j.note('库里这一站最新那一跑自检（顶部那一条念的就是它）', latest[0] ?? null);

    // ── 1 走界面：登录（表单）→ 切客户档 → 站到那一家 → 点进「页面巡检」 ──────
    const principals = sa.api.principal(sa.res);
    j.expect('这一屏用的身份确有 SUPER_ADMIN（候选站只超管看得见）',
      principals.roles.includes('SUPER_ADMIN'), true);

    await page.goto(`${env.uiBase}/login`, { waitUntil: 'domcontentloaded' });
    await page.getByPlaceholder('用户名').fill(env.superAdmin.username);
    await page.getByPlaceholder('密码').fill(env.superAdmin.password);
    await page.locator('.login-button').click();
    await page.waitForURL(/\/workspace/, { timeout: 30_000 });
    await settle(page);

    await switchScope(page, '客户');
    await pickTenant(page, picked.tenantName);
    const chosenTenant = await page.evaluate(() => localStorage.getItem('selected_tenant_id'));
    j.expect('顶栏选了租户之后前端记下的租户号就是这一站那一家', Number(chosenTenant), picked.tenantId);

    // 菜单里那一条现读在「平台质量」组（workspaceMenu.ts:103 label、:199 归属），这一轮要的是
    // 「站到这一家、看这一站的账」，所以直接用路由进这一屏（守卫只认 portal:build:health 那一枚码，超管有）。
    const menuLeaf = page.locator('.ant-menu-item', { hasText: '页面巡检' }).first();
    j.note('当前这一档侧栏里「页面巡检」这一项在不在（不在只是入口归到平台那一档，不是这一屏打不开）',
      { 可见: await menuLeaf.isVisible().catch(() => false) });

    await page.goto(`${env.uiBase}/workspace/portal/health`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.body.innerText.includes('交付前自检'), undefined,
      { timeout: 25_000, polling: 500 }).catch(() => undefined);
    await settle(page);
    j.expect('这一屏停在页面巡检那一屏（屏上念得到「交付前自检」那一句）',
      [page.url().includes('/workspace/portal/health'), (await bodyText(page)).includes('交付前自检')], [true, true]);

    // ── 2 站点下拉里选到这一站（多家站时才有这颗筛选；只有一家的活站本来就自动按这一家看） ──
    const siteLabel = page.locator('.portal-health-page__filter-label', { hasText: '站点' }).first();
    const hasSiteSelect = await page.locator('.portal-health-page__filter-label', { hasText: '站点' }).count();
    if (hasSiteSelect > 0) {
      // 那颗下拉与「站点」这颗标签是兄弟节点，不嵌在标签里（PortalHealthView.vue:23-24）
      const siteSelect = siteLabel.locator('xpath=following-sibling::div[contains(@class,"ant-select")][1]');
      await siteSelect.click();
      await page.locator('.ant-select-dropdown .ant-select-item-option', { hasText: picked.siteName }).first().click();
      await settle(page);
    }
    j.note('这一屏有没有摆「站点」筛选（多家站才摆）', { hasSiteSelect: hasSiteSelect > 0, siteId: picked.siteId });
    const screenText = await bodyText(page);
    j.record('screen-body', '页面巡检', { url: page.url(), 字数: screenText.length, 正文: screenText.slice(0, 1_500) });
    await page.screenshot({ path: `${env.evidenceDir}/screen-portal-health.${env.runId}.png`, fullPage: true });

    // ── 3 顶部那一条自检：念的句子必须与库里最新那一行同档、同数 ──────────────
    const stripText = (await page.locator('.site-validation__text').first().innerText().catch(() => '')).trim();
    j.note('屏上「交付前自检」那一句的原话', stripText);
    const run = latest[0];
    if (run) {
      j.check('屏上念出了「交付前自检」那一句（选站后自检条不是空态）', stripText.length, stripText.length > 0);
    }
    if (run && stripText) {
      if (run.verdict === 'blocked') {
        j.expect('库里那一跑是 blocked ⇒ 屏上照实念有几条拦项，不演成通过',
          [stripText.includes('拦项'), stripText.includes(String(run.blocker_count))], [true, true]);
      } else if (run.verdict === 'pass') {
        j.expect('库里那一跑是 pass ⇒ 屏上念「通过」与 0 条拦项',
          [stripText.includes('通过'), stripText.includes('0 条拦项')], [true, true]);
      } else if (run.verdict === 'error') {
        j.expect('库里那一跑是 error ⇒ 屏上念「没能看全」，不念「没查出问题」',
          stripText.includes('没能看全'), true);
      }
    }

    // ── 4 按页面分组那一句：逐页条数与库里对平，加总等于总条数 ────────────────
    const grouping = page.locator('.portal-health-page__grouping');
    j.expect('屏上有「按页面看这一套」那一句', await grouping.count(), 1);
    const groupItems = await page.locator('.portal-health-page__group-item').allInnerTexts();
    const parsed = groupItems.map(t => {
      const m = /(\d+)\s*条/.exec(t.replace(/\s+/g, ' '));
      return { 原文: t.replace(/\s+/g, ' ').trim(), 条数: m ? Number(m[1]) : null };
    });
    j.note('屏上归堆那几项的原样', parsed);
    j.expect('归堆项的条数加起来等于库里这一站 open 的总条数（归堆不改计数）',
      parsed.reduce((sum, p) => sum + (p.条数 ?? 0), 0), totalOpen);
    j.expect('归堆的项数等于库里不同的页数（含站点级那一堆）',
      parsed.length, groups.length);
    const screenCounts = parsed.map(p => p.条数).sort((a, b) => (a ?? 0) - (b ?? 0));
    const dbCounts = groups.map(g => Number(g.n)).sort((a, b) => a - b);
    j.expect('逐页条数一份不差（屏上那串数与库里 GROUP BY 的结果逐个相等）', screenCounts, dbCounts);

    // 站点级那一堆（page_id 为空）屏上不念页号，念成「站点级（不针对单页）」；逐页那几堆才带 #页号。
    const siteLevelGroups = groups.filter(g => g.page_id === null);
    if (siteLevelGroups.length > 0) {
      j.expect('站点级那一堆（库里 page_id 为空）在屏上念成「站点级」那一堆',
        parsed.filter(p => p.原文.includes('站点级')).length, siteLevelGroups.length);
    }

    // 光对条数不够：归堆那句还得把「哪一页」念对。上一跑就是靠这条抓到我把页号截掉了一位
    // （4178 念成 178，条数全对、页号全错，界面照样一片绿）。
    const pageTitles = await db.rows<{ id: number; title: string }>(
      `SELECT id, title FROM portal_page WHERE site_id = ? AND status = 'published' AND del_flag = 0`, [picked.siteId]);
    const labelIds = parsed.map(p => Number(/#(\d+)/.exec(p.原文)?.[1] ?? NaN));
    const dbPageIds = groups.filter(g => g.page_id !== null).map(g => Number(g.page_id)).sort((a, b) => a - b);
    j.expect('归堆那几项念的页号，与库里 GROUP BY 的那几个 page_id 逐个相等',
      labelIds.filter(n => !Number.isNaN(n)).sort((a, b) => a - b), dbPageIds);
    const namedOk = dbPageIds.every(id => {
      const title = pageTitles.find(p => Number(p.id) === id)?.title ?? '';
      return parsed.some(p => p.原文.includes(`#${id}`) && (!title || p.原文.includes(title)));
    });
    j.expect('每一堆都带得上那一页的名字（不是只念一个裸号）', namedOk, true);

    // ── 5 噪声：这一趟不许有 console error / pageerror ────────────────────────
    j.note('控制台噪声清单', noise);
    j.expect('这一屏全程没有 console error / pageerror', noise, []);

    j.assertClean();
  } finally {
    // 探针站落在两张巡检表里的行清掉（业务口没有删除接口；只删本轮探针站的行，不碰别人的）
    if (probeSiteId > 0) {
      try {
        probeConn = await mysql.createConnection({
          host: env.db.host, port: env.db.port, user: env.db.user,
          password: env.db.password, database: env.db.schema, charset: 'utf8mb4',
        });
        const [f] = await probeConn.execute('DELETE FROM portal_health_finding WHERE site_id = ?', [probeSiteId]);
        const [r] = await probeConn.execute('DELETE FROM site_validation_run WHERE site_id = ?', [probeSiteId]);
        await probeConn.end();
        probeConn = null;
        j.note('收尾：删掉探针站的巡检行与自检账（只删本轮探针站 site_id）',
          { siteId: probeSiteId, findingRows: (f as { affectedRows?: number }).affectedRows, runRows: (r as { affectedRows?: number }).affectedRows });
      } catch (error) {
        j.note('收尾清探针巡检行失败（不影响夹具判定，探针站已随租户软删）', { siteId: probeSiteId, error: String(error).slice(0, 200) });
        if (probeConn) await probeConn.end().catch(() => undefined);
      }
    }
    if (seeded) await retireTenant(sa.api, j, seeded).catch(() => undefined);
  }
});
