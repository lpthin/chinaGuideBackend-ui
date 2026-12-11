import { expect, test } from '@playwright/test';
import { env } from '../lib/env';

/**
 * W-06 门户真 URL / 真渲染：地址栏是 `{site_code}.{root}` 的真实子域名，Host 头也是子域名，
 * 等价于生产泛域名解析。本机不改 hosts：用 Chromium 的 host-resolver-rules 把子域名映射到 127.0.0.1；
 * 本机系统代理会把非 loopback 域名转给代理回 502，所以显式 `--proxy-server=direct://`。
 *
 * 前置（prod-like staging，见 Spec 的 W-02 记录）：后端 `PORTAL_SHELL_ENABLED=true`、
 * `PORTAL_ALLOW_SITE_PARAM=false`、`PORTAL_ROOT_DOMAIN` 设为 REAL_DOMAIN；dist 资产同源供给
 * （生产由 nginx 提供，本地由 18091 同源代理：/assets 读 dist、其余转发后端）。
 * 缺 E2E_REAL_DOMAIN / E2E_REAL_DOMAIN_BASE 时整条跳过，不拿壳 200 冒充「公开可见」。
 */

const REAL_DOMAIN = process.env.E2E_REAL_DOMAIN;
const REAL_BASE = process.env.E2E_REAL_DOMAIN_BASE;
const ARTICLE_PATH = process.env.E2E_REAL_DOMAIN_ARTICLE_PATH
  ?? '/news/social-norms-in-china-for-foreigners-a-practical-guide-to-queuing-photos-tipping-and-public-behavior';
const PAGE_PATH = process.env.E2E_REAL_DOMAIN_PAGE_PATH ?? '/p/city-yiwu';
const HOME_TEXT = process.env.E2E_REAL_DOMAIN_HOME_TEXT ?? '中国生存指南';
const ARTICLE_TEXT = process.env.E2E_REAL_DOMAIN_ARTICLE_TEXT ?? '排队';

test.skip(
  !REAL_DOMAIN || !REAL_BASE,
  '缺少 E2E_REAL_DOMAIN / E2E_REAL_DOMAIN_BASE：prod-like staging 没起，不跑真域名渲染'
);

test.use({
  // 浏览器默认 Accept-Language 是 en-US，站点会 302 到 /en/（这是「按访客语言猜」的正确行为）；
  // 这条用例判的是默认语言那一份，所以显式 zh-CN，避免把语言跳转当成渲染失败。
  locale: 'zh-CN',
  launchOptions: {
    args: [
      '--proxy-server=direct://',
      `--host-resolver-rules=MAP *.${REAL_DOMAIN} 127.0.0.1, MAP ${REAL_DOMAIN} 127.0.0.1`,
    ],
  },
});

function unboundBase(): string {
  const url = new URL(REAL_BASE!);
  url.hostname = `nope.${REAL_DOMAIN}`;
  return url.toString();
}

/** Playwright 的 request 不受 Chromium 的 host-resolver-rules 影响：改打 127.0.0.1 + Host 头 */
function originWithHost(): { origin: string; host: string } {
  const url = new URL(REAL_BASE!);
  return { origin: `${url.protocol}//127.0.0.1:${url.port}`, host: url.host };
}

test('W-06 真域名：首页/文章页/页面首包与 SPA 渲染都正确', async ({ page }) => {
  const home = await page.goto(REAL_BASE!, { waitUntil: 'networkidle' });
  expect(home?.status()).toBe(200);
  await expect.poll(() => page.title()).not.toBe('');
  await expect(page.locator('body')).toContainText(HOME_TEXT);
  await page.screenshot({ path: `${env.evidenceDir}/real-domain-home.png`, fullPage: true });

  const article = await page.goto(`${REAL_BASE}${ARTICLE_PATH}`, { waitUntil: 'networkidle' });
  expect(article?.status()).toBe(200);
  await expect(page.locator('body')).toContainText(ARTICLE_TEXT);
  await page.screenshot({ path: `${env.evidenceDir}/real-domain-article.png`, fullPage: true });

  const pageResp = await page.goto(`${REAL_BASE}${PAGE_PATH}`, { waitUntil: 'networkidle' });
  expect(pageResp?.status()).toBe(200);
});

test('W-06 真域名：未绑定域与关闭 site 参数都给中文 404', async ({ page }) => {
  const unbound = await page.goto(unboundBase(), { waitUntil: 'networkidle' });
  expect(unbound?.status()).toBe(404);
  await expect(page.locator('body')).toContainText('访问域名未绑定站点');

  const off = await page.goto(`${unboundBase()}?site=${encodeURIComponent(REAL_DOMAIN!)}`, { waitUntil: 'networkidle' });
  expect(off?.status()).toBe(404);
  await expect(page.locator('body')).toContainText('当前环境未开启 site 参数访问');
});

test('W-06 真域名：爬虫首包不 302，公开入口直出 200', async ({ request }) => {
  const { origin, host } = originWithHost();
  const bot = await request.get(`${origin}/`, {
    headers: { host, 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
    maxRedirects: 0,
  });
  expect(bot.status()).toBe(200);
  const human = await request.get(`${origin}/`, { headers: { host }, maxRedirects: 0 });
  expect(human.status()).toBe(200);
  for (const path of ['/sitemap.xml', '/robots.txt', '/llms.txt', '/rss.xml']) {
    const resp = await request.get(`${origin}${path}`, { headers: { host }, maxRedirects: 0 });
    expect(resp.status(), path).toBe(200);
  }
});
