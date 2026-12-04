import { chromium } from 'playwright'
const BASE = 'http://127.0.0.1:5190'
const SITE = 'brief-1690-a2-c2'
const browser = await chromium.launch({ headless: true, channel: 'chrome' })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
await page.goto(`${BASE}/?site=${SITE}`, { waitUntil: 'networkidle', timeout: 60000 })
await page.waitForTimeout(1000)
const info = await page.evaluate(() => ({
  heroButtons: Array.from(document.querySelectorAll('.pb-hero__btn')).map(b => ({ text: b.textContent.trim(), href: b.getAttribute('href') })),
  emptyStates: Array.from(document.querySelectorAll('.pb-block-state--empty')).map(p => p.textContent.trim()),
  sections: Array.from(document.querySelectorAll('section')).map(s => (s.querySelector('h2')?.textContent || '').trim()).filter(Boolean)
}))
console.log(JSON.stringify(info, null, 2))
await browser.close()
