/**
 * 后台唯一主题出处（Spec-F §9.2-1）。
 *
 * 2026-11-25 视觉方向拍板（墨蓝仪表台）：主色从 antd 默认蓝 #1890ff 换成品牌蓝 #245bff，
 * 控件圆角 6 → 8。这两处是**有意**改动，不是又造了第二支蓝：
 * 页面里 112 处硬编码 #1890ff 仍按计划分批迁到 --admin-primary，令牌先定成新值，
 * 迁一处就少一处旧蓝；theme.spec.ts 里的圆角断言同步改成 8。
 * - colorPrimary #245bff：更深、更沉，与深墨蓝侧栏同一色系；
 * - colorSuccess #52c41a（75 处）、colorWarning #faad14（23 处；#fa8c16 那 46 处是装饰橙不算警告语义）、
 *   colorError #ff4d4f（37 处）；
 * - colorTextPlaceholder #bfbfbf、fontSize 14 / controlHeight 32 保持不变，控件尺寸不跳动。
 * - colorInfo 必须显式写：antd 的 seed 里 `colorInfo: '#1677ff'` 是**独立的一支**，
 *   不跟 colorPrimary 走（`es/theme/themes/seed.js` 定 seed，`shared/genColorMapToken.js`
 *   再按它单独生成 info 色板）。浏览器 UI 验收量到的事实：诊断工作台 14 处、品牌档案 2 处、
 *   关键词 2 处、诊断报告 6 处计算色是 rgb(22, 119, 255)，而主按钮与链接是 rgb(24, 144, 255)
 *   ⇒ 同一屏两支蓝。并到主色之后全站只剩一支。
 */
/**
 * 中文字体栈（Spec-Q P0）。
 *
 * 为什么放在主题令牌里而不是全局样式：ant-design-vue 4 的 CSS-in-JS 是**按组件元素**写 font-family 的
 * （th / .ant-btn / label / td 各来一条），所以 `body { font-family: ... }` 那一条对整片后台样式是无效的。
 * 2026-11-06 实量：挂上 body 规则之后，门店页 9 个采样点的计算字体仍然全是 antd 默认那支
 * `-apple-system … Arial, Noto Sans, sans-serif, 表情符号`，里面**一个中文字体都没有**
 * ⇒ 中文一律落到浏览器最后的 `sans-serif` 兜底，客户机上装了什么字体就显示什么。
 * 只有把 fontFamily 交进 token，antd 生成的那一片规则才会跟着换。
 *
 * 与 styles/admin-tokens.less 的 `--admin-font-family` 同值（同 SPACING 那对的处理办法：
 * TS 这份是给 antd 的，less 那份是给页面自己写的裸元素用的，改一处要同时改另一处）。
 */
export const ADMIN_FONT_FAMILY =
  "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'PingFang SC', 'Hiragino Sans GB', 'Helvetica Neue', 'Microsoft YaHei', system-ui, sans-serif"

export const ADMIN_THEME_TOKEN = {
  colorPrimary: '#0071ec',
  colorInfo: '#0071ec',
  colorLink: '#0062ce',
  colorSuccess: '#1f7a36',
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

/**
 * 三套品牌设计语言皮肤（2026-12-19）的 antd 令牌覆盖。
 * 与 admin-tokens.less 里 html[data-admin-skin='stripe' | 'linear' | 'notion'] 的主色同一支：
 * less 那族喂页面自己写的样式，这里喂 antd 组件（按钮 / 单选框 / 分页 / 链接），两处必须同值，
 * 否则又会出现「同一屏两支主色」。其它四套旧肤仍沿用 ADMIN_THEME_TOKEN 的默认值。
 */
export type AdminSkinName = 'stripe' | 'linear' | 'notion'

export interface AdminSkinThemeToken {
  colorPrimary?: string
  colorInfo?: string
  colorLink?: string
  colorSuccess?: string
  colorWarning?: string
  colorError?: string
  colorText?: string
  colorTextSecondary?: string
  colorTextTertiary?: string
  colorTextPlaceholder?: string
  colorBgContainer?: string
  colorBgElevated?: string
  colorBorder?: string
  colorBorderSecondary?: string
  borderRadius?: number
}

export const ADMIN_SKIN_THEME_TOKENS: Record<AdminSkinName, AdminSkinThemeToken> = {
  stripe: {
    colorPrimary: '#533afd',
    colorInfo: '#533afd',
    colorLink: '#533afd',
    colorSuccess: '#0e9f6e',
    colorWarning: '#d97706',
    colorError: '#df1b41',
    colorTextPlaceholder: '#8792a2',
    borderRadius: 8,
  },
  linear: {
    colorPrimary: '#5e6ad2',
    colorInfo: '#5e6ad2',
    colorLink: '#828fff',
    colorSuccess: '#27a644',
    colorWarning: '#f2c94c',
    colorError: '#ff6369',
    colorText: '#f7f8f8',
    colorTextSecondary: '#d0d6e0',
    colorTextTertiary: '#8a8f98',
    colorTextPlaceholder: '#62666d',
    colorBgContainer: '#0f1011',
    colorBgElevated: '#141516',
    colorBorder: '#23252a',
    colorBorderSecondary: '#23252a',
    borderRadius: 6,
  },
  notion: {
    colorPrimary: '#5645d4',
    colorInfo: '#5645d4',
    colorLink: '#5645d4',
    colorSuccess: '#1aae39',
    colorWarning: '#dd5b00',
    colorError: '#e03131',
    colorTextPlaceholder: '#a4a097',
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
