import type { RenderedPage } from '../api/portalPublic'

/**
 * theme_json → CSS 变量的唯一一处映射。
 *
 * 允许的键由后端 LayoutValidator 白名单化（决策 D4：运行时换肤只动这些旋钮），
 * 前端只搬运不解释；访客页、搭建器预览、AI 草稿比对框都用这一份，
 * 抄第二处的话「预览里的效果」和「线上效果」就会不一致。
 *
 * theme 本身在进这里之前已经合成过一次（后端 PortalPageResolver：站级打底、页级逐键覆盖），
 * 所以这一层拿到的就是「这一页最终该长什么样」，不再区分它来自站还是来自页。
 */
export const THEME_VARS: Record<string, string> = {
  colorPrimary: '--portal-color-primary',
  colorAccent: '--portal-color-accent',
  colorAccentSoft: '--portal-color-accent-soft',
  colorBg: '--portal-color-bg',
  colorSurface: '--portal-color-surface',
  colorText: '--portal-color-text',
  colorHeading: '--portal-color-heading',
  colorMuted: '--portal-color-muted',
  colorBorder: '--portal-color-border',
  colorOnPrimary: '--portal-color-on-primary',
  colorInverseBg: '--portal-color-inverse-bg',
  colorInverseText: '--portal-color-inverse-text',
  colorLink: '--portal-color-link',
  colorDanger: '--portal-color-danger',
  radius: '--portal-radius',
  radiusSmall: '--portal-radius-small',
  radiusLarge: '--portal-radius-large',
  radiusPill: '--portal-radius-pill',
  borderWidth: '--portal-border-width',
  sectionPadding: '--portal-section-padding',
  contentGap: '--portal-content-gap',
  proseMaxWidth: '--portal-prose-max-width',
  sectionMaxWidth: '--portal-section-max-width',
  fontScale: '--portal-font-scale',
  headingScale: '--portal-heading-scale',
  lineHeightScale: '--portal-line-height-scale',
  spacingScale: '--portal-spacing-scale',
  fontHeading: '--portal-font-heading',
  fontBody: '--portal-font-body'
}

/**
 * 枚举类旋钮 → CSS 值（字体之外的三档都收在这里）。
 *
 * 和字体一样，theme_json 只存标识；值最后会进 CSS，所以翻译只在这份表里做。
 * 认不出的标识一律不下发（回落到 portal-tokens.less 的默认），绝不把原始字符串拼进样式。
 */
const SHADOW_VALUES: Record<string, string> = {
  none: 'none',
  soft: '0 10px 30px -14px rgba(15, 23, 42, 0.18)',
  strong: '0 24px 60px -18px rgba(15, 23, 42, 0.32)'
}

const IMAGE_RATIO_VALUES: Record<string, string> = {
  wide: '16 / 9',
  standard: '4 / 3',
  portrait: '3 / 4'
}

const HEADING_WEIGHT_VALUES: Record<string, string> = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700'
}

/**
 * 整站设计包 → 根节点 class 的唯一映射（与后端 DESIGN_PACK_OPTIONS 逐字对齐）。
 *
 * 设计包不改 CSS 变量，而是换一整套版式语法：首屏构图、页头形态、区块节奏、卡片质感、
 * 动效语气全部由 `portal-design-packs.less` 里对应的 `.pb-style-*` 分支接管。
 * 认不出的值一律不挂 class —— 回落到默认皮肤，绝不把 theme_json 的原文拼进选择器。
 */
const DESIGN_PACKS = [
  'soft-album',
  'clean-clinic',
  'newsroom',
  'route-map',
  'tech-manual',
  'storybook',
  'care-calm',
  'workshop',
  'bright-pet',
  'flight-path'
] as const

export function designPackClass(theme: RenderedPage['theme'] | undefined): string {
  const value = theme?.designPack
  if (typeof value !== 'string') {
    return ''
  }
  return (DESIGN_PACKS as readonly string[]).includes(value) ? `pb-style-${value}` : ''
}

/**
 * 动效档位 → 两个 CSS 变量：时长系数与循环动画的播放状态。
 *
 * none 的系数是 0、循环动画 paused：一次性入场动画立刻落到终态，循环的缩放/走马灯停在第一帧——
 * 也就是「页面静止但仍完整」，而不是把元素藏起来或让它们闪。subtle 只缩短时长，不接管缓动曲线。
 */
const MOTION_VALUES: Record<string, Record<string, string>> = {
  none: { '--portal-motion-speed': '0', '--portal-motion-play': 'paused' },
  subtle: { '--portal-motion-speed': '0.55', '--portal-motion-play': 'running' },
  cinematic: { '--portal-motion-speed': '1', '--portal-motion-play': 'running' }
}

/**
 * 字体标识 → CSS 字体栈（Spec-M D6：白名单只放枚举标识，栈只写这一处）。
 *
 * 为什么不把栈交给后端下发：theme_json 的值最后会变成 font-family，收自由文本等于把
 * 「不许产出任意样式」那条红线从侧面撕开。标识由后端校验器认，栈由这里翻译，
 * 两边各自封闭——后端那份 FONT_OPTIONS 的 value 必须在这一份里出现（有对账用例钉着）。
 */
export const FONT_STACKS: Record<string, string> = {
  'system-sans': '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif',
  'source-han-sans': '"Source Han Sans SC", "Noto Sans SC", "Microsoft YaHei", sans-serif',
  pingfang: '"PingFang SC", "Microsoft YaHei", sans-serif',
  'system-serif': 'Georgia, "Times New Roman", "Songti SC", serif',
  songti: '"SimSun", "Songti SC", "STSong", serif'
}

export function themeVars(theme: RenderedPage['theme'] | undefined): Record<string, string> {
  const style: Record<string, string> = {}
  if (!theme) {
    return style
  }
  Object.entries(THEME_VARS).forEach(([token, cssVar]) => {
    const value = theme[token]
    if (value === undefined || value === null || value === '') {
      return
    }
    if (token === 'fontHeading' || token === 'fontBody') {
      // 认不出的标识宁可这一格不下发（回落到 :root 的默认栈），也不原样拼进 font-family
      const stack = FONT_STACKS[String(value)]
      if (stack) {
        style[cssVar] = stack
      }
      return
    }
    style[cssVar] = String(value)
  })
  // 枚举类旋钮单独翻译：它们不满足「一个键一个变量」的形状，认不出就不下发
  const motion = theme.motion === undefined ? undefined : MOTION_VALUES[String(theme.motion)]
  if (motion) {
    Object.assign(style, motion)
  }
  const shadow = theme.shadow === undefined ? undefined : SHADOW_VALUES[String(theme.shadow)]
  if (shadow) {
    style['--portal-shadow-card'] = shadow
  }
  const ratio = theme.imageRatio === undefined ? undefined : IMAGE_RATIO_VALUES[String(theme.imageRatio)]
  if (ratio) {
    style['--portal-image-ratio'] = ratio
  }
  const weight = theme.headingWeight === undefined
    ? undefined
    : HEADING_WEIGHT_VALUES[String(theme.headingWeight)]
  if (weight) {
    style['--portal-font-heading-weight'] = weight
  }
  return style
}

