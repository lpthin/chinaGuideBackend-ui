import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:5190';
const SITE = 'brief-1690-a2-c2';
const OUT = 'E:/qoder/chinaGuideBackend-ui/docs/china-survival-guide/evidence/round3';
const API = 'http://127.0.0.1:8080';

const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function check(slug, viewport, tag) {
  const ctx = await browser.newContext({ viewport, locale: 'en-US' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e).slice(0, 160)));
  await page.goto(`${BASE}/p/${slug}?site=${SITE}`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(1200);
  const info = await page.evaluate(() => {
    const h1 = document.querySelector('h1')?.textContent?.trim() || null;
    const bands = Array.from(document.querySelectorAll('section')).map(s => s.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean);
    return {
      lang: document.documentElement.lang,
      h1,
      sectionCount: bands.length,
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
      hasLiability: document.body.innerText.includes('Liability and corrections') || document.body.innerText.includes('How this log works'),
      bodyChars: document.body.innerText.length
    };
  });
  await page.screenshot({ path: `${OUT}/P0-04-${slug}-${tag}.png`, fullPage: true });
  await ctx.close();
  return { ...info, consoleErrors: errors };
}

const out = {};
for (const slug of ['disclaimer', 'updates', 'toolkit']) {
  out[slug] = {
    desktop: await check(slug, { width: 1440, height: 900 }, 'desktop'),
    mobile: await check(slug, { width: 375, height: 667 }, 'mobile-375')
  };
}

const api = {};
for (const slug of ['disclaimer', 'updates', 'toolkit']) {
  const r = await fetch(`${API}/api/portal/public/p/${slug}?site=${SITE}`);
  const j = await r.json();
  api[slug] = { http: r.status, success: j.success, blocks: (j.data.blocks || []).map(b => b.rendererKey) };
}

const fs = await import('fs');
fs.writeFileSync(`${OUT}/P0-04-builtin-pages.json`, JSON.stringify({ ui: out, api }, null, 2));
console.log(JSON.stringify({ ui: out, api }, null, 2));
await browser.close();
