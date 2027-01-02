/**
 * 后台唯一主题出处（Spec-F §9.2-1）。
 *
 * 2026-11-25 视觉方向拍板（墨蓝仪表台）：主色从 antd 默认蓝 #1890ff 换成品牌蓝；
 * 2027-01-02 全站 UI 升级后统一收成 #0071ec（Spec v1.1）。控件圆角 7、正文 13、控件高 32。
 * - colorInfo 必须显式写：antd 的 seed 里 `colorInfo: '#1677ff'` 是**独立的一支**，
 *   不跟 colorPrimary 走（`es/theme/themes/seed.js` 定 seed，`shared/genColorMapToken.js`
 *   再按它单独生成 info 色板）。不钉上就会出现「同一屏两支蓝」。
 *
 * 七套皮肤（霜白 / 宣纸 / 青石 / 墨蓝 / Stripe / Linear / Notion）各自在
 * ADMIN_SKIN_THEME_TOKENS 里给出 antd 覆盖项；与 styles/admin-tokens.less 的
 * html[data-admin-skin='…'] 主色（--ui-accent）同值，两处必须一起改（theme.spec.ts 逐套比对）。
 * 深色皮肤（墨蓝 / Linear）带 `dark: true`，由 main.ts 切换成 antd 深色算法。
 */
/**
 * 中文字体栈（Spec-Q P0）。
 *
 * 为什么放在主题令牌里而不是全局样式：ant-design-vue 4 的 CSS-in-JS 是**按组件元素**写 font-family 的
 * （th / .ant-btn / label / td 各来一条），所以 `body { font-family: ... }` 那一条对整片后台样式是无效的。
 * 只有把 fontFamily 交进 token，antd 生成的那一片规则才会跟着换。
 *
 * 与 styles/admin-tokens.less 的 `--ui-font-family` 同值（less 侧的 `--admin-font-family` 是它的别名）。
 */
export const ADMIN_FONT_FAMILY =
  "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'PingFang SC', 'Hiragino Sans GB', 'Helvetica Neue', 'Microsoft YaHei', system-ui, sans-serif"

export const ADMIN_THEME_TOKEN = {
  colorPrimary: '#0071ec',
  colorInfo: '#0071ec',
  colorLink: '#0062ce',
  colorSuccess: '#1f7a36',
  // 2027-01-02：antd 用 colorSuccess 当色板基准反推浅底色，深绿种子会被算成灰绿（如 rgb(175,186,176)）；
  // 这里直接钉住成功的浅底与边框，保证「审核通过」等 success 标签是干净的浅绿而不是灰绿。
  colorSuccessBg: '#e7f5ec',
  colorSuccessBorder: '#b6dfc5',
  colorWarning: '#b76300',
  colorError: '#d70015',
  colorText: '#1d1d1f',
  colorTextSecondary: 'rgba(60, 60, 67, 0.73)',
  colorTextPlaceholder: 'rgba(60, 60, 67, 0.62)',
  colorBorder: 'rgba(60, 60, 67, 0.18)',
  colorBorderSecondary: 'rgba(60, 60, 67, 0.12)',
  colorBgContainer: '#ffffff',
  colorBgLayout: '#f1f4fa',
  borderRadius: 7,
  fontSize: 13,
  controlHeight: 32,
  fontFamily: ADMIN_FONT_FAMILY,
} as const

export type AdminThemeToken = typeof ADMIN_THEME_TOKEN

export type AdminSkinName = 'frost' | 'xuan' | 'stone' | 'ink' | 'stripe' | 'linear' | 'notion'

export interface AdminSkinThemeToken {
  /** 深色皮肤：main.ts 用它切 antd darkAlgorithm */
  dark?: boolean
  colorPrimary: string
  colorInfo: string
  colorLink: string
  colorSuccess: string
  colorSuccessBg?: string
  colorSuccessBorder?: string
  colorWarning: string
  colorError: string
  colorText: string
  colorTextSecondary: string
  colorTextTertiary?: string
  colorTextPlaceholder: string
  colorBgContainer: string
  colorBgElevated?: string
  colorBgLayout: string
  colorBorder: string
  colorBorderSecondary: string
  borderRadius: number
}

export const ADMIN_SKIN_THEME_TOKENS: Record<AdminSkinName, AdminSkinThemeToken> = {
  frost: {
    colorPrimary: '#0071ec',
    colorInfo: '#0071ec',
    colorLink: '#0062ce',
    colorSuccess: '#1f7a36',
    colorSuccessBg: '#e7f5ec',
    colorSuccessBorder: '#b6dfc5',
    colorWarning: '#b76300',
    colorError: '#d70015',
    colorText: '#1d1d1f',
    colorTextSecondary: 'rgba(60, 60, 67, 0.73)',
    colorTextPlaceholder: 'rgba(60, 60, 67, 0.62)',
    colorBgContainer: '#ffffff',
    colorBgLayout: '#f1f4fa',
    colorBorder: 'rgba(60, 60, 67, 0.18)',
    colorBorderSecondary: 'rgba(60, 60, 67, 0.12)',
    borderRadius: 7,
  },
  xuan: {
    colorPrimary: '#b4462f',
    colorInfo: '#b4462f',
    colorLink: '#9a3a25',
    colorSuccess: '#2f7d46',
    colorSuccessBg: '#eaf4ec',
    colorSuccessBorder: '#bfdcc8',
    colorWarning: '#b76300',
    colorError: '#c0261c',
    colorText: '#2b2620',
    colorTextSecondary: '#6d6557',
    colorTextPlaceholder: '#a79c89',
    colorBgContainer: '#fffdf7',
    colorBgElevated: '#fffdf7',
    colorBgLayout: '#f6f1e7',
    colorBorder: 'rgba(84, 66, 38, 0.2)',
    colorBorderSecondary: 'rgba(84, 66, 38, 0.12)',
    borderRadius: 6,
  },
  stone: {
    colorPrimary: '#0f766e',
    colorInfo: '#0f766e',
    colorLink: '#0b665e',
    colorSuccess: '#1f7a36',
    colorSuccessBg: '#e6f4ee',
    colorSuccessBorder: '#b3dcc9',
    colorWarning: '#b76300',
    colorError: '#c0261c',
    colorText: '#1b2423',
    colorTextSecondary: '#55615e',
    colorTextPlaceholder: '#97a29f',
    colorBgContainer: '#ffffff',
    colorBgLayout: '#eceff0',
    colorBorder: 'rgba(27, 36, 35, 0.18)',
    colorBorderSecondary: 'rgba(27, 36, 35, 0.1)',
    borderRadius: 5,
  },
  ink: {
    dark: true,
    colorPrimary: '#2f6bf0',
    colorInfo: '#2f6bf0',
    colorLink: '#8ab4ff',
    colorSuccess: '#4fd16b',
    colorSuccessBg: 'rgba(79, 209, 107, 0.16)',
    colorSuccessBorder: 'rgba(79, 209, 107, 0.36)',
    colorWarning: '#ff9f0a',
    colorError: '#ff6961',
    colorText: '#eef3fb',
    colorTextSecondary: 'rgba(214, 226, 244, 0.74)',
    colorTextTertiary: 'rgba(168, 190, 222, 0.56)',
    colorTextPlaceholder: 'rgba(168, 190, 222, 0.62)',
    colorBgContainer: '#121b2e',
    colorBgElevated: '#18233a',
    colorBgLayout: '#0b1220',
    colorBorder: 'rgba(148, 176, 214, 0.22)',
    colorBorderSecondary: 'rgba(148, 176, 214, 0.14)',
    borderRadius: 7,
  },
  stripe: {
    colorPrimary: '#533afd',
    colorInfo: '#533afd',
    colorLink: '#4b34e0',
    colorSuccess: '#0e9f6e',
    colorSuccessBg: '#e6f6f1',
    colorSuccessBorder: '#a7dccb',
    colorWarning: '#d97706',
    colorError: '#df1b41',
    colorText: '#0a2540',
    colorTextSecondary: '#425466',
    colorTextTertiary: '#6b7c93',
    colorTextPlaceholder: '#8792a2',
    colorBgContainer: '#ffffff',
    colorBgLayout: '#f6f9fc',
    colorBorder: 'rgba(10, 37, 64, 0.18)',
    colorBorderSecondary: 'rgba(10, 37, 64, 0.12)',
    borderRadius: 8,
  },
  linear: {
    dark: true,
    colorPrimary: '#5e6ad2',
    colorInfo: '#5e6ad2',
    colorLink: '#828fff',
    colorSuccess: '#27a644',
    colorSuccessBg: 'rgba(39, 166, 68, 0.18)',
    colorSuccessBorder: 'rgba(39, 166, 68, 0.38)',
    colorWarning: '#f2c94c',
    colorError: '#ff6369',
    colorText: '#f7f8f8',
    colorTextSecondary: '#d0d6e0',
    colorTextTertiary: '#8a8f98',
    colorTextPlaceholder: '#62666d',
    colorBgContainer: '#141516',
    colorBgElevated: '#1a1b1e',
    colorBgLayout: '#0f1011',
    colorBorder: '#2a2d33',
    colorBorderSecondary: '#23252a',
    borderRadius: 6,
  },
  notion: {
    colorPrimary: '#5645d4',
    colorInfo: '#5645d4',
    colorLink: '#4c3dc4',
    colorSuccess: '#1aae39',
    colorSuccessBg: '#e9f7ec',
    colorSuccessBorder: '#b9e3c2',
    colorWarning: '#dd5b00',
    colorError: '#e03131',
    colorText: '#37352f',
    colorTextSecondary: '#6b6a64',
    colorTextTertiary: '#9b9a94',
    colorTextPlaceholder: '#a4a097',
    colorBgContainer: '#ffffff',
    colorBgLayout: '#ffffff',
    colorBorder: 'rgba(15, 15, 15, 0.16)',
    colorBorderSecondary: '#e9e9e7',
    borderRadius: 8,
  },
}

/** 间距只允许 8 的倍数（Spec-F §9.5）。less 侧同名变量见 styles/admin-tokens.less。 */
export const SPACING = {
  xs: 8,
  sm: 16,
  md: 24,
  lg: 32,
  xl: 40,
} as const

export type SpacingKey = keyof typeof SPACING
