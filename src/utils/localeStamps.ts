/**
 * 语言印章的公共口径：内容工作台与文章管理两页都按这三档念译文状态。
 *
 * 约定（改之前先看这里）：
 * - 后端只认 `ok` / `stale` / `miss` 三档；陌生值一律按「缺译」处理，
 *   宁可让人去核一遍，也不把没读懂的状态演成已译。
 * - 这里只决定印章怎么念、怎么上色，不参与任何统计或判定。
 */

export type StampLevel = 'ok' | 'stale' | 'miss' | 'failed'

/** 语言码 → 中文名：只用于提示文案，不参与判定 */
const LANG_NAMES: Record<string, string> = {
  zh: '中文',
  en: '英文',
  ja: '日文',
  ko: '韩文',
  ru: '俄文',
  ar: '阿拉伯文',
  fr: '法文',
  de: '德文',
  es: '西班牙文',
  pt: '葡萄牙文',
  it: '意大利文',
  th: '泰文',
  vi: '越南文',
  id: '印尼文',
  ms: '马来文',
  hi: '印地文'
}

/** 三档印章的用词，与后端的 localeStatuses 一一对应，不多认一档 */
export const STAMP_TEXT: Record<StampLevel, string> = {
  ok: '已译',
  stale: '过期',
  miss: '缺译',
  failed: '失败'
}

/** 四态文案：文章列表/译文筛选与后端 translationState 一一对应 */
export const LOCALE_STATE_TEXT: Record<string, string> = {
  ok: '可用',
  stale: '过期',
  missing: '缺译',
  failed: '失败',
  all: '全部'
}

export function localeStateText(state: string | undefined): string {
  return LOCALE_STATE_TEXT[String(state || '')] ?? '缺译'
}

/** 把后端四态收敛成印章档位（missing 归到 miss，failed 单独一档） */
export function stateToStampLevel(state: string | undefined): StampLevel {
  if (state === 'ok' || state === 'stale' || state === 'failed') return state
  return 'miss'
}

export function langBase(locale: string): string {
  return String(locale || '').split('-')[0].toLowerCase()
}

/** 印章上只放两位短码（en → EN），完整名字留给提示文案 */
export function langCode(locale: string): string {
  return langBase(locale).slice(0, 2).toUpperCase()
}

export function langName(locale: string): string {
  return LANG_NAMES[langBase(locale)] ?? locale
}

/** 后端状态只认 ok / stale / miss；陌生值按「缺译」处理，不演成已译 */
export function stampLevel(status: string | undefined): StampLevel {
  return stateToStampLevel(status)
}

/**
 * 文章译文的新鲜度是 present/stale 两个布尔（ArticleTranslationFreshness 的口径），
 * 落到印章上同一套三档：没译稿是缺译，译稿比源稿旧是过期，其余是已译。
 */
export function entryStampLevel(present: boolean | undefined, stale: boolean | undefined): StampLevel {
  if (!present) return 'miss'
  return stale ? 'stale' : 'ok'
}

/** 一行印章的提示：语言名 + 这一档的说法；有译稿标题时并排补一句 */
export function stampTip(locale: string, level: StampLevel, title?: string | null): string {
  const base = `${langName(locale)} · ${STAMP_TEXT[level]}`
  return title ? `${base}：《${title}》` : base
}
