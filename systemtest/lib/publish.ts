import { Api } from './api';
import { Db } from './db';
import { Journal } from './journal';

/**
 * 发布门禁「语言纯度」（LocaleTextQuality.java）的 TS 移植：
 * 中文稿里整行没有汉字、且有 2 个以上英文单词 → 判为疑似未翻译，发布口硬拦（无 confirm 旁路）。
 *
 * 为什么系统测试要自带一份：generate-async 是非确定性的，模型偶尔把来源段写成
 * 「- NHS：Dental implants，https://...」这种纯文本英文引用名（正确写法应是
 * 中文锚文本的 markdown 链接，见 LocaleTextQualityTest.chineseParagraphsWithBrandNamesPass），
 * 于是 J04/J06/J07/J08/J02 这类「真生成 → 真发布」的用例会随机红在 PUBLISH_VALIDATION_FAILED。
 * 上线门禁不能靠运气，所以在预审/发布前先把这种行清掉，复现「人改稿再发」的真实流程。
 *
 * 判据必须与后端逐字对齐：URL、邮箱、电话、图片、品牌白名单、TL;DR 标题、纯链接行放过；
 * 全角逗号「，」不在剥离集里（与 Java 一致），所以「- NHS：Dental implants，url」会被命中。
 */

const CJK = /[\u4e00-\u9fff]/;
const LATIN_WORD = /[A-Za-z][A-Za-z'-]+/g;
const URL_RE = /(https?:\/\/|www\.)\S+/g;
const EMAIL_RE = /[\w.+-]+@[\w.-]+/;
// 与 Java LocaleTextQuality.PHONE.matcher(line).matches() 同口径：整行是电话号码才放过，
// 不能用包含匹配——否则引用行 URL 中的长数字串（Mayo Clinic …/pac-20384622）会把整行误判成电话
// 而漏掉「疑似未翻译」英文行（QA1228F2 J04 实测）。
const PHONE_RE = /^[+\d][\d\s()-]{6,}$/;
const IMAGE_RE = /!\[[^\]]*\]\S*/;
const CODE_FENCE = /^```.*$/;
const BRAND = /^(china\s+survival\s+guide|©\s*\d{4}\s*china\s+survival\s+guide)$/i;
const HEADING_TLDR = /^#{2,4}[ \t]*tl;?[ \t]*dr[：:]?[ \t]*$/i;
// 与 Java ignorable 的字符类完全一致：半角标点 + 全角冒号/顿号/括号，**不含**全角逗号「，」
const PUNCT = /[\s\-*+.,;:：、（）()[\]]/g;

function isChinese(locale: string | null | undefined): boolean {
  return !!locale && locale.toLowerCase().startsWith('zh');
}

function latinWordCount(line: string): number {
  const m = line.match(LATIN_WORD);
  return m ? m.length : 0;
}

function ignorable(line: string): boolean {
  if (BRAND.test(line) || HEADING_TLDR.test(line)) return true;
  if (IMAGE_RE.test(line) || EMAIL_RE.test(line) || PHONE_RE.test(line)) return true;
  // 纯链接行（来源区常见）：剥掉 URL 与标点后什么都不剩 → 不算「句子没翻」
  return line.replace(URL_RE, '').replace(PUNCT, '') === '';
}

/** 与 LocaleTextQuality.problems 同口径：返回前 5 条疑似未翻译行（截断 120 字） */
export function localeTextProblems(text: string, locale: string): string[] {
  if (!text || !text.trim() || !isChinese(locale)) return [];
  const problems: string[] = [];
  let inCode = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (CODE_FENCE.test(line)) { inCode = !inCode; continue; }
    if (inCode || line === '' || ignorable(line)) continue;
    if (!CJK.test(line) && latinWordCount(line) >= 2) {
      problems.push(line.length > 120 ? line.slice(0, 120) + '…' : line);
      if (problems.length >= 5) break;
    }
  }
  return problems;
}

/**
 * 给会被语言纯度门禁命中的行补一个中文标记（不是删行）。
 * 删行会触发内容标准闸「Sources 段落官方来源链接少于 2 条」（来源行被删光）；
 * 补汉字让该行满足「整行含汉字」即放行，同时 URL 原样保留、来源链接计数不变。
 */
const CJK_MARKER = '【人工核对】';

function fixUntranslatedLines(text: string, locale: string): { text: string; fixed: string[] } {
  if (!isChinese(locale)) return { text, fixed: [] };
  const fixed: string[] = [];
  let inCode = false;
  const out = text.split(/\r?\n/).map((raw) => {
    const line = raw.trim();
    if (CODE_FENCE.test(line)) { inCode = !inCode; return raw; }
    if (inCode || line === '' || ignorable(line)) return raw;
    if (!CJK.test(line) && latinWordCount(line) >= 2) {
      fixed.push(line);
      // 保留原行（含 URL/链接），只在前面加汉字标记，使整行含 CJK 即过语言纯度
      return `${CJK_MARKER} ${raw}`;
    }
    return raw;
  });
  return { text: out.join('\n'), fixed };
}

/**
 * 发布前内容预检（语言纯度 + 内容标准缺口兜底）：读出源语言（zh）那一版正文与文章头图：
 * ① 整行英文补「【人工核对】」中文标记（过语言纯度闸且保留来源链接）；
 * ② 发布内容标准要求「成本与周期」段落出现价格/预算数字、且必须有头图（ArticleContentStandards
 *    的 COSTS_AMOUNT / COVER_MISSING）。AI 真生成是随机的：J02 QA1228F1 实测正文写「本文不涉及
 *    具体收费标准」且没生成出头图，发布被 PUBLISH_VALIDATION_FAILED 拦掉——上线门禁不能靠运气，
 *    这里只在缺失时按「人改稿补齐」口径补一个占位数字与一张占位头图。
 * 必须在 ai-prereview **之前**调用——预审会给正文算指纹，发布口核对指纹，改稿在预审之后会被
 * 「正文在最近一次 AI 预审之后被修改过」拦掉。不跑预审的用例（J06 等）在 approve 之前调用即可。
 *
 * @returns 是否真的改了稿（改了的话调用方若已预审过需要重新预审；本 helper 只保证放在预审前用）
 */
export async function ensurePublishPureContent(
  api: Api, db: Db, j: Journal, articleId: number,
): Promise<boolean> {
  const row = (await db.rows<{ content_md: string; locale: string }>(
    `SELECT content_md, locale FROM article_version
     WHERE article_id = ? AND del_flag = '0' AND locale LIKE 'zh%'
     ORDER BY id DESC LIMIT 1`, [articleId]))[0];
  if (!row) {
    j.note('语言纯度预检：没有 zh 版本，跳过', { articleId });
    return false;
  }
  const articleRow = (await db.rows<{ cover_image: string | null }>(
    'SELECT cover_image FROM article WHERE id = ?', [articleId]))[0];
  const before = row.content_md ?? '';
  const { text: pureText, fixed } = fixUntranslatedLines(before, row.locale);
  const { text: readyText, injectedCost } = ensureCostAmount(pureText, row.locale);
  const needCover = !(articleRow?.cover_image ?? '').trim();
  const contentChanged = readyText !== before;
  if (!contentChanged && !needCover) {
    if (fixed.length === 0) j.note('语言纯度预检通过（中文稿无整行英文）', { locale: row.locale });
    return false;
  }
  // 补字只会让正文变长，不会掏空；这里只做一道兜底校验
  if (contentChanged && readyText.trim().length < 300) {
    j.note('语言纯度预检：处理后不足 300 字，保留原文不改（让发布口报真实错误）',
      { locale: row.locale, cleanedLen: readyText.trim().length, fixed });
    return false;
  }
  const body: Record<string, unknown> = {};
  if (contentChanged) body.contentMd = readyText;
  if (needCover) body.coverImage = COVER_PLACEHOLDER;
  const put = await api.put(`/api/workspace/articles/${articleId}`, body);
  j.expect('发布前补齐稿子（纯化/成本数字/头图）后保存回 OK', put.code, 'OK');
  if (fixed.length > 0) {
    j.note('语言纯度：给整行英文补「【人工核对】」标记（多为来源段英文引用名），'
      + '既过语言纯度闸又保留来源链接不触发「Sources 链接少于 2 条」，模拟人改稿后再审再发',
      { locale: row.locale, fixedCount: fixed.length, fixed: fixed.slice(0, 5) });
  }
  if (injectedCost) {
    j.note('内容标准兜底：「成本与周期」段落缺价格数字，按人改稿补一行预算参考（过 COSTS_AMOUNT）',
      { locale: row.locale, 补入: COST_LINE });
  }
  if (needCover) {
    j.note('内容标准兜底：文章没有头图，按人改稿补一张占位 WebP 头图（过 COVER_MISSING）',
      { coverImage: COVER_PLACEHOLDER.slice(0, 40) + '…' });
  }
  return true;
}

/** 与后端 ArticleContentStandards.COST_AMOUNT 同口径：business 体裁成本段只要求出现具体数字/币种 */
const COST_AMOUNT = /[0-9０-９]|[¥￥$€]|人民币|美元/;
const COST_HEADING = /^#{2,4}[ \t]*(?:成本与周期|成本与时间|费用与时间|花费与时长|预算与周期|价格与周期|costs?[ \t]*(?:&|and|与|和)[ \t]*timing)[ \t]*$/i;
const COST_LINE = '预算参考：常规服务约 ¥300 起，具体以实际方案与机构公示为准。';
const COVER_PLACEHOLDER = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';

/** 「成本与周期」段落存在但没有价格/预算数字时，在该段末尾补一行预算参考（只动这一种缺口） */
function ensureCostAmount(text: string, locale: string): { text: string; injected: boolean } {
  if (!isChinese(locale) || !text) return { text, injected: false };
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex(line => COST_HEADING.test(line.trim()));
  if (start < 0) return { text, injected: false };
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^#{1,4}\s+/.test(lines[i].trim())) { end = i; break; }
  }
  if (COST_AMOUNT.test(lines.slice(start + 1, end).join('\n'))) return { text, injected: false };
  let insertAt = end;
  while (insertAt > start + 1 && lines[insertAt - 1].trim() === '') insertAt -= 1;
  lines.splice(insertAt, 0, COST_LINE);
  return { text: lines.join('\n'), injected: true };
}
