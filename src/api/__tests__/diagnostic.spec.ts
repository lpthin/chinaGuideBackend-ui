import { describe, expect, it } from 'vitest'
import { blobErrorMessage, diagnosticPublicPdfUrl, diagnosticShareUrl } from '../diagnostic'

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
