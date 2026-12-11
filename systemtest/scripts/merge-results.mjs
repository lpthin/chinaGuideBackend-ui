// E2E 结果自动聚合（W-09）：把多份 Playwright JSON 结果并成一份 out/results.json。
// 之前六条旅程分三把跑，results.json 是手工拼的；拼错一次，报告里的执行数就不是真跑出来的数。
//
// 用法：node systemtest/scripts/merge-results.mjs out/results-a.json out/results-b.json [...]
// 输出：out/results.json（suites 拼接、stats 求和、startTime 取最早、endTime 取最晚）
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('至少给一份 results JSON：node merge-results.mjs a.json b.json');
  process.exit(1);
}

const merged = {
  config: {},
  suites: [],
  errors: [],
  stats: { startTime: null, endTime: null, duration: 0, expected: 0, skipped: 0, unexpected: 0, flaky: 0 },
};

for (const file of files) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  merged.config = merged.config && Object.keys(merged.config).length ? merged.config : (data.config ?? {});
  merged.suites.push(...(data.suites ?? []));
  merged.errors.push(...(data.errors ?? []));
  const s = data.stats ?? {};
  merged.stats.duration += Number(s.duration ?? 0);
  merged.stats.expected += Number(s.expected ?? 0);
  merged.stats.skipped += Number(s.skipped ?? 0);
  merged.stats.unexpected += Number(s.unexpected ?? 0);
  merged.stats.flaky += Number(s.flaky ?? 0);
  if (s.startTime && (!merged.stats.startTime || s.startTime < merged.stats.startTime)) {
    merged.stats.startTime = s.startTime;
  }
  if (s.endTime && (!merged.stats.endTime || s.endTime > merged.stats.endTime)) {
    merged.stats.endTime = s.endTime;
  }
}

// 每条 spec 的最终态：ok + status；flaky 单独统计（同一 spec 有过失败后重试通过的）
const specs = merged.suites.flatMap(suite => suite.specs ?? []);
const summary = {
  suites: files.length,
  specs: specs.length,
  expected: merged.stats.expected,
  unexpected: merged.stats.unexpected,
  skipped: merged.stats.skipped,
  flaky: merged.stats.flaky,
  ok: merged.stats.unexpected === 0 && merged.errors.length === 0,
};

writeFileSync('systemtest/out/results.json', JSON.stringify(merged, null, 2));
// W-09 flaky 趋势：每跑一轮追加一行，不覆盖。看「最近 N 轮里 flaky 是否在涨」直接读这份 jsonl，
// 不必再翻每轮的 results-*.json。
mkdirSync('systemtest/out', { recursive: true });
appendFileSync('systemtest/out/nightly-trend.jsonl', JSON.stringify({
  at: new Date().toISOString(),
  ...summary,
  files: files.map(file => file.split(/[\\/]/).pop()),
}) + '\n');
console.log(JSON.stringify(summary, null, 2));
if (!summary.ok) process.exit(1);
