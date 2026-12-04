import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:5190';
const SITE = 'brief-1690-a2-c2';
const OUT = 'E:/qoder/chinaGuideBackend-ui/docs/china-survival-guide/evidence';

const result = {};

const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
}

// ---------- desktop ----------
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
const page = await ctx.newPage();
const consoleErrors = [];
page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });
page.on('pageerror', e => consoleErrors.push('pageerror: ' + String(e).slice(0, 200)));

await page.goto(`${BASE}/?site=${SITE}`, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(1500);
result.home = {
  lang: await page.evaluate(() => document.documentElement.lang),
  title: await page.title(),
  overflow: await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })),
  navLinks: await page.evaluate(() => Array.from(document.querySelectorAll('header a')).map(a => a.textContent.trim()).filter(Boolean).slice(0, 12)),
};
await shot(page, 'visual-home-desktop');

// news list
await page.goto(`${BASE}/news?site=${SITE}`, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(1500);
result.news = await page.evaluate(() => {
  const cards = Array.from(document.querySelectorAll('a[href*="/news/"]'));
  return {
    cardCount: new Set(cards.map(c => c.getAttribute('href'))).size,
    firstCards: cards.slice(0, 6).map(a => a.textContent.trim().replace(/\s+/g, ' ').slice(0, 90)),
    emptyState: document.body.innerText.includes('No ') && document.body.innerText.includes('yet'),
    lang: document.documentElement.lang,
    overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  };
});
await shot(page, 'visual-news-desktop');

// article detail
const firstHref = await page.evaluate(() => {
  const a = document.querySelector('a[href*="/news/"]');
  return a ? a.getAttribute('href') : null;
});
result.articleHref = firstHref;
if (firstHref) {
  const url = firstHref.startsWith('http') ? firstHref : `${BASE}${firstHref}${firstHref.includes('?') ? '&' : '?'}site=${SITE}`;
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(1500);
  result.article = await page.evaluate(() => {
    const h1 = document.querySelector('h1');
    const body = document.querySelector('article') || document.querySelector('main') || document.body;
    const text = body.innerText.replace(/\s+/g, ' ');
    const chinese = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
    return {
      title: h1 ? h1.textContent.trim() : null,
      bodyChars: text.length,
      chineseChars: chinese,
      lang: document.documentElement.lang,
      overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
    };
  });
  await shot(page, 'visual-article-desktop');
}

// ---------- mobile ----------
const mctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  locale: 'en-US',
});
const mpage = await mctx.newPage();
await mpage.goto(`${BASE}/news?site=${SITE}`, { waitUntil: 'networkidle', timeout: 60000 });
await mpage.waitForTimeout(1500);
result.mobileNews = await mpage.evaluate(() => ({
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  cardCount: new Set(Array.from(document.querySelectorAll('a[href*="/news/"]')).map(a => a.getAttribute('href'))).size,
  lang: document.documentElement.lang,
  hamburgerVisible: !!document.querySelector('[aria-expanded]'),
}));
await mpage.screenshot({ path: `${OUT}/visual-news-mobile.png`, fullPage: true });

if (firstHref) {
  const url = firstHref.startsWith('http') ? firstHref : `${BASE}${firstHref}${firstHref.includes('?') ? '&' : '?'}site=${SITE}`;
  await mpage.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await mpage.waitForTimeout(1500);
  result.mobileArticle = await mpage.evaluate(() => {
    const h1 = document.querySelector('h1');
    return {
      title: h1 ? h1.textContent.trim() : null,
      overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
    };
  });
  await mpage.screenshot({ path: `${OUT}/visual-article-mobile.png`, fullPage: true });
}

result.consoleErrors = consoleErrors.slice(0, 8);
await browser.close();
console.log(JSON.stringify(result, null, 2));
