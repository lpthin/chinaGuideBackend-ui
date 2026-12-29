<script setup lang="ts">
/**
 * 售前诊断报告公开只读页：/diagnostic-report/:token。
 * 无需登录，令牌即凭证；页面只渲染后端公开视图（已剥离内部备注/批注），
 * 过期、撤销或不存在时给出明确状态，不泄露任何内部信息。
 */
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import message from 'ant-design-vue/es/message'
import Modal from 'ant-design-vue/es/modal'
import QRCode from 'qrcode'
import { describeHttpError } from '../../api/http'
import {
  blobErrorMessage,
  diagnosticApi,
  diagnosticPublicPdfUrl,
  saveBlobAsFile,
  type DiagnosticPublicPayload
} from '../../api/diagnostic'
import DiagnosticReportBody from './components/DiagnosticReportBody.vue'

const route = useRoute()
const token = computed(() => String(route.params.token || ''))

const loading = ref(true)
const payload = ref<DiagnosticPublicPayload | null>(null)
const errorTitle = ref('报告无法打开')
const errorDetail = ref('')
const downloading = ref(false)
const qrDataUrl = ref('')

const shareUrl = computed(() => (typeof window !== 'undefined' ? window.location.href : ''))
const reportTitle = computed(() => {
  const name = payload.value?.view?.brand?.name
  return name ? `${name} · 品牌 SEO 与 GEO 诊断报告` : '品牌 SEO 与 GEO 诊断报告'
})

function describeShareError(e: unknown): { title: string; detail: string } {
  const code = String((e as any)?.code || '')
  switch (code) {
    case 'DIAGNOSTIC_SHARE_NOT_FOUND':
      return { title: '分享链接不存在', detail: '该链接可能输入有误或已被删除，请向发送方确认后重试。' }
    case 'DIAGNOSTIC_SHARE_REVOKED':
      return { title: '分享链接已停用', detail: '发送方已撤回这份报告的分享权限；如需查看请向发送方重新获取链接。' }
    case 'DIAGNOSTIC_SHARE_EXPIRED':
      return { title: '分享链接已过期', detail: '这份报告的查看有效期已结束；如需查看请向发送方重新获取链接。' }
    default:
      return { title: '报告无法打开', detail: describeHttpError(e) }
  }
}

async function load() {
  if (!token.value) {
    loading.value = false
    errorTitle.value = '分享链接无效'
    errorDetail.value = '地址中缺少分享令牌，请向发送方确认链接是否完整。'
    return
  }
  loading.value = true
  try {
    payload.value = await diagnosticApi.publicReport(token.value)
    document.title = reportTitle.value
  } catch (e) {
    const info = describeShareError(e)
    errorTitle.value = info.title
    errorDetail.value = info.detail
  } finally {
    loading.value = false
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(shareUrl.value)
    message.success('链接已复制')
  } catch (e) {
    message.warning('当前浏览器不支持自动复制，请手动复制地址栏链接')
  }
}

async function showQr() {
  if (!qrDataUrl.value) {
    try {
      qrDataUrl.value = await QRCode.toDataURL(shareUrl.value, { width: 240, margin: 1 })
    } catch (e) {
      message.error('二维码生成失败，请直接复制链接')
      return
    }
  }
  Modal.info({
    title: '扫码在手机上查看',
    content: qrDataUrl.value
      ? `扫码打开本报告：${shareUrl.value}`
      : shareUrl.value,
    width: 360
  })
}

async function downloadPdf() {
  if (!token.value) return
  downloading.value = true
  try {
    const response = await fetch(diagnosticPublicPdfUrl(token.value))
    const contentType = String(response.headers.get('content-type') || '')
    if (/json/i.test(contentType)) {
      const text = await response.text()
      let msg = '导出失败，请稍后重试'
      try {
        const parsed = JSON.parse(text)
        msg = String(parsed?.message || parsed?.code || msg)
      } catch (e) {
        // 保留兜底文案
      }
      message.error(msg)
      return
    }
    const blob = await response.blob()
    const errText = await blobErrorMessage(blob)
    if (errText) {
      message.error(errText)
      return
    }
    const brandName = String(payload.value?.view?.brand?.name || '品牌')
    const version = payload.value?.meta?.version ?? 1
    saveBlobAsFile(blob, `${brandName}-SEO与GEO诊断报告-V${version}.pdf`)
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    downloading.value = false
  }
}

function metaText(): string {
  const meta = payload.value?.meta
  if (!meta) return ''
  const parts: string[] = []
  if (meta.reportDate) parts.push(`报告日期 ${meta.reportDate}`)
  parts.push(`版本 V${meta.version}`)
  if (meta.expiresAt) parts.push(`链接有效期至 ${String(meta.expiresAt).replace('T', ' ').slice(0, 16)}`)
  return parts.join(' · ')
}

onMounted(load)
</script>

<template>
  <div class="pub-page">
    <header class="pub-bar">
      <div class="pub-bar-title">
        <span class="pub-eyebrow">售前诊断报告</span>
        <strong>{{ loading ? '正在打开报告…' : (payload ? reportTitle : errorTitle) }}</strong>
      </div>
      <div v-if="payload" class="pub-bar-actions">
        <a-button size="small" @click="copyLink">复制链接</a-button>
        <a-button size="small" @click="showQr">二维码</a-button>
        <a-button size="small" type="primary" :loading="downloading" @click="downloadPdf">下载 PDF</a-button>
      </div>
    </header>

    <main class="pub-main">
      <a-spin v-if="loading" :spinning="true" tip="正在加载报告…">
        <div class="pub-placeholder"></div>
      </a-spin>

      <div v-else-if="!payload" class="pub-state">
        <div class="pub-state-icon">!</div>
        <h2>{{ errorTitle }}</h2>
        <p>{{ errorDetail }}</p>
        <a-button @click="load">重新尝试</a-button>
      </div>

      <template v-else>
        <p class="pub-meta">{{ metaText() }}</p>
        <DiagnosticReportBody :view="payload.view" />
        <p class="pub-footnote">
          本页面仅展示经外发编辑后的报告内容；如链接失效或需要更新版本，请联系发送方重新分享。
        </p>
      </template>
    </main>
  </div>
</template>

<style scoped lang="less">
.pub-page {
  min-height: 100vh;
  background: #f1f5f9;
  color: #1f2937;
  padding-bottom: 36px;
}

.pub-bar {
  position: sticky;
  top: 0;
  z-index: 10;
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid #e2e8f0;
  padding: 10px 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.pub-bar-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  strong {
    font-size: 14.5px;
    color: #0f172a;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.pub-eyebrow {
  font-size: 11px;
  letter-spacing: 1.5px;
  color: #1d4ed8;
  font-weight: 600;
}

.pub-bar-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

.pub-main {
  max-width: 920px;
  margin: 0 auto;
  padding: 18px 16px 0;
}

.pub-meta {
  font-size: 12px;
  color: #64748b;
  margin: 0 0 10px;
  text-align: right;
}

.pub-placeholder {
  height: 60vh;
  border-radius: 10px;
  background: #fff;
  border: 1px solid #e5e7eb;
}

.pub-state {
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  padding: 40px 28px;
  text-align: center;
  max-width: 520px;
  margin: 48px auto 0;

  h2 {
    font-size: 18px;
    margin: 12px 0 8px;
    color: #0f172a;
  }

  p {
    color: #64748b;
    font-size: 13px;
    line-height: 1.8;
    margin-bottom: 16px;
  }
}

.pub-state-icon {
  width: 44px;
  height: 44px;
  line-height: 44px;
  border-radius: 50%;
  background: #fef2f2;
  color: #dc2626;
  font-weight: 800;
  font-size: 22px;
  margin: 0 auto;
}

.pub-footnote {
  text-align: center;
  color: #94a3b8;
  font-size: 12px;
  margin: 16px 0 0;
  line-height: 1.7;
}

@media (max-width: 640px) {
  .pub-bar {
    padding: 10px 14px;
  }

  .pub-main {
    padding: 12px 8px 0;
  }

  .pub-meta {
    text-align: left;
    padding: 0 6px;
  }
}
</style>
