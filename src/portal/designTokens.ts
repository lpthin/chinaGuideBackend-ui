import type { ThemeTokenField } from '../api/themePresets'

/**
 * design token 的界面词表：只放中文标签与示例值。
 *
 * 键名、种类（颜色/长度/比例/字体/枚举档）与比例类的合法区间的唯一真相在后端 `LayoutValidator`，
 * 由 `GET /portal/theme-presets/tokens` 回传，搭建器照那份清单渲输入框；下拉选项同样来自
 * 那一份（`options`），这里绝不列字体名或字重/动效档位——否则后端加一档，界面还是那几句老话。
 * 这里曾经是一份 8 个旋钮的完整声明——服务端哪天加第 9 个，界面不会报错，只会安静少一个输入框。
 * 值域判定也从来不在前端：界面上出现的是校验器回传的中文原因。
 */

const LABEL_BY_KEY: Record<string, string> = {
  // 颜色（14）
  colorPrimary: '主色',
  colorAccent: '强调色',
  colorAccentSoft: '淡强调色',
  colorBg: '背景色',
  colorSurface: '卡片底色',
  colorText: '正文色',
  colorHeading: '标题色',
  colorMuted: '次要文字色',
  colorBorder: '描边色',
  colorOnPrimary: '主色上的字',
  colorInverseBg: '深色反底',
  colorInverseText: '反底文字',
  colorLink: '链接色',
  colorDanger: '危险色',
  // 长度（9）
  radius: '圆角',
  radiusSmall: '小圆角',
  radiusLarge: '大圆角',
  radiusPill: '胶囊圆角',
  borderWidth: '描边宽度',
  sectionPadding: '区块上下留白',
  contentGap: '元素间距',
  proseMaxWidth: '长文行宽',
  sectionMaxWidth: '区块最大宽度',
  // 比例（4）
  fontScale: '字号比例',
  headingScale: '标题字号比例',
  lineHeightScale: '行高比例',
  spacingScale: '间距比例',
  // 字体与枚举（7）
  fontHeading: '标题字体',
  fontBody: '正文字体',
  headingWeight: '标题字重',
  motion: '动效档位',
  shadow: '卡片阴影',
  imageRatio: '图片比例',
  designPack: '设计包'
}

const PLACEHOLDER_BY_KEY: Record<string, string> = {
  colorPrimary: '#1677ff',
  colorAccent: '#ff6b35',
  colorAccentSoft: '#fff0ea',
  colorBg: '#ffffff',
  colorSurface: '#f7f8fa',
  colorText: '#1f1f1f',
  colorHeading: '#111827',
  colorMuted: '#666666',
  colorBorder: '#e5e7eb',
  colorOnPrimary: '#ffffff',
  colorInverseBg: '#111827',
  colorInverseText: '#f9fafb',
  colorLink: '#1677ff',
  colorDanger: '#d92d20',
  radius: '12px',
  radiusSmall: '8px',
  radiusLarge: '20px',
  radiusPill: '999px',
  borderWidth: '1px',
  sectionPadding: '96px',
  contentGap: '24px',
  proseMaxWidth: '760px',
  sectionMaxWidth: '1120px'
}

/** 后端有、这里没配中文名的键退回显示原始键名：难看，但看得见，不会变成「少了一个输入框」 */
export function designTokenLabel(key: string): string {
  return LABEL_BY_KEY[key] ?? key
}

export function designTokenPlaceholder(key: string): string | undefined {
  return PLACEHOLDER_BY_KEY[key]
}

/** 预览页风格摘要只挑这几支颜色画色卡（键名只在这份声明里出现） */
const PREVIEW_SWATCH_KEYS = ['colorBg', 'colorPrimary', 'colorText', 'colorBorder', 'colorSurface']

export interface ThemeSwatch {
  label: string
  color: string
}

/**
 * 从骨架自带的 tokensJson 里取可展示的色卡（非颜色值、非法 JSON 一律跳过）。
 * 视图只调这一处，不在页面里再抄一份 token 键名白名单。
 */
export function themeSwatchesFromJson(raw: string | null | undefined): ThemeSwatch[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return []
    const tokens = parsed as Record<string, unknown>
    return PREVIEW_SWATCH_KEYS
      .map(key => ({ label: designTokenLabel(key), color: tokens[key] }))
      .filter((item): item is ThemeSwatch => typeof item.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(item.color))
  } catch {
    return []
  }
}

/** 列表封面取主色：键名只在这份声明里出现，视图不再抄第二份 */
export function themePrimaryFromJson(raw: string | null | undefined): string | null {
  try {
    const parsed = JSON.parse(raw || '')
    const value = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>).colorPrimary : undefined
    return typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(value) ? value : null
  } catch {
    return null
  }
}

export type { ThemeTokenField }
