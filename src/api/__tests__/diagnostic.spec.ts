import { describe, expect, it } from 'vitest'
import {
  DIAGNOSTIC_FOLLOW_UP_STATUSES,
  blobErrorMessage,
  diagnosticDigestChannelLabel,
  diagnosticPublicPdfUrl,
  diagnosticShareUrl,
  diagnosticTemplateTypeLabel,
  followUpStatusMeta,
  formatCompetitorDelta,
  resolveQuestionTemplate,
  whiteLabelOverrideValue
} from '../diagnostic'

/**
 * 售前诊断前端纯函数（Spec-品牌SEO与GEO售前诊断报告-V1）：
 * 分享外链拼装、公开 PDF 地址编码、PDF 导出失败时把 JSON 报错读回人话。
 */
describe('售前诊断外链工具', () => {
  it('分享地址按站点源拼完整外链，已经是绝对地址就原样返回', () => {
    expect(diagnosticShareUrl('/diagnostic-report/abc', 'https://geo.example.com')).toBe(
      'https://geo.example.com/diagnostic-report/abc'
    )
    expect(diagnosticShareUrl('diagnostic-report/abc', 'https://geo.example.com/')).toBe(
      'https://geo.example.com/diagnostic-report/abc'
    )
    expect(diagnosticShareUrl('https://other.example.com/r/abc', 'https://geo.example.com')).toBe(
      'https://other.example.com/r/abc'
    )
    expect(diagnosticShareUrl(null)).toBe('')
    expect(diagnosticShareUrl('   ')).toBe('')
  })

  it('公开 PDF 地址对 token 做编码，不把特殊字符带进路径', () => {
    expect(diagnosticPublicPdfUrl('a/b+c')).toBe('/api/diagnostic/public/a%2Fb%2Bc/export.pdf')
  })

  it('PDF 是正常二进制时不当作报错；是 JSON 时读回后端那句原因', async () => {
    expect(await blobErrorMessage(new Blob(['%PDF-1.4'], { type: 'application/pdf' }))).toBeNull()
    expect(
      await blobErrorMessage(
        new Blob([JSON.stringify({ success: false, code: 'DIAGNOSTIC_WEBSITE_REQUIRED', message: '请先补齐官网地址' })], {
          type: 'application/json'
        })
      )
    ).toBe('请先补齐官网地址')
    expect(await blobErrorMessage(new Blob(['not-json'], { type: 'application/json' }))).toBe('导出失败，请稍后重试')
  })
})

describe('售前诊断 P1：销售跟进与单项目白标', () => {
  it('跟进阶段按值取标签与颜色，未知值回退为待跟进', () => {
    expect(followUpStatusMeta('contacted')).toMatchObject({ label: '已联系', color: 'blue' })
    expect(followUpStatusMeta('won')).toMatchObject({ label: '已签约', closed: true })
    expect(followUpStatusMeta(undefined)).toMatchObject({ value: 'new', label: '待跟进' })
    expect(followUpStatusMeta('legacy-unknown').value).toBe('new')
    expect(DIAGNOSTIC_FOLLOW_UP_STATUSES.map((item) => item.value)).toEqual([
      'new',
      'contacted',
      'meeting',
      'proposal',
      'negotiating',
      'won',
      'lost',
      'paused'
    ])
  })

  it('单项目白标覆盖：null 跟随、1 强制白标、0 强制露出，且能还原成下拉选项值', () => {
    expect(whiteLabelOverrideValue(null)).toBe('inherit')
    expect(whiteLabelOverrideValue(undefined)).toBe('inherit')
    expect(whiteLabelOverrideValue(1)).toBe('white')
    expect(whiteLabelOverrideValue(0)).toBe('brand')
  })
})

describe('售前诊断 P1 第二批：模板占位符、竞品差异与摘要标签', () => {
  it('问题模板按品牌/行业/地区/关键词替换占位符并去重', () => {
    expect(
      resolveQuestionTemplate(
        ['{region}有哪些靠谱的{industry}公司？', '{brand}怎么样？', '{brand}怎么样？', '找{keyword}哪家好？'],
        { brandName: 'ACME', industry: '机器人集成', region: '深圳', keyword: '焊接机器人' }
      )
    ).toEqual(['深圳有哪些靠谱的机器人集成公司？', 'ACME怎么样？', '找焊接机器人哪家好？'])
  })

  it('问题模板缺少上下文时用中性占位，不出现裸露花括号', () => {
    const result = resolveQuestionTemplate(['{region}{industry}哪家好？{brand}{keyword}'], {})
    expect(result[0]).toBe('本地相关行业哪家好？该品牌相关行业')
    expect(result[0]).not.toContain('{')
  })

  it('竞品差异：缺失/未测显示未测，正负号与一位小数正确', () => {
    expect(formatCompetitorDelta(null)).toBe('未测')
    expect(formatCompetitorDelta(undefined)).toBe('未测')
    expect(formatCompetitorDelta(Number.NaN)).toBe('未测')
    expect(formatCompetitorDelta(-0.25)).toBe('-25 个百分点')
    expect(formatCompetitorDelta(0.125)).toBe('+12.5 个百分点')
    expect(formatCompetitorDelta(0)).toBe('0 个百分点')
  })

  it('摘要渠道与报告模板标签映射', () => {
    expect(diagnosticDigestChannelLabel('wechat')).toBe('微信版')
    expect(diagnosticDigestChannelLabel('email')).toBe('邮件版')
    expect(diagnosticTemplateTypeLabel('one_page')).toBe('一页速诊')
    expect(diagnosticTemplateTypeLabel('full')).toBe('完整诊断')
    expect(diagnosticTemplateTypeLabel(null)).toBe('完整诊断')
  })
})
