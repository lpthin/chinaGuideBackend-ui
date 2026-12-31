<script setup lang="ts">
/**
 * 报告品牌设置：默认展示我方品牌与联系方式（顾问式售前报告）；开启白标后，
 * 对外报告不再出现我方品牌信息，仅保留免责声明与水印。
 */
import { onMounted, reactive, ref } from 'vue'
import message from 'ant-design-vue/es/message'
import { describeHttpError } from '../../api/http'
import { diagnosticApi } from '../../api/diagnostic'

const loading = ref(false)
const saving = ref(false)
const loadError = ref<string | null>(null)
const defaultDisclaimer = ref('')
const uploadingSlot = ref<'logo' | 'wechat-qr' | null>(null)
const BRAND_IMAGE_MAX_BYTES = 3 * 1024 * 1024

const form = reactive({
  logoUrl: '',
  companyName: '',
  contactName: '',
  phone: '',
  email: '',
  wechatQrUrl: '',
  footerDisclaimer: '',
  watermarkText: '',
  whiteLabelEnabled: false
})

async function load() {
  loading.value = true
  loadError.value = null
  try {
    const data = await diagnosticApi.brandConfig()
    form.logoUrl = data.logoUrl || ''
    form.companyName = data.companyName || ''
    form.contactName = data.contactName || ''
    form.phone = data.phone || ''
    form.email = data.email || ''
    form.wechatQrUrl = data.wechatQrUrl || ''
    form.footerDisclaimer = data.footerDisclaimer || ''
    form.watermarkText = data.watermarkText || ''
    form.whiteLabelEnabled = data.whiteLabelEnabled === true
    defaultDisclaimer.value = (data as any).defaultDisclaimer || ''
  } catch (e) {
    loadError.value = describeHttpError(e)
  } finally {
    loading.value = false
  }
}

async function save() {
  saving.value = true
  try {
    const saved = await diagnosticApi.saveBrandConfig({
      logoUrl: form.logoUrl,
      companyName: form.companyName,
      contactName: form.contactName,
      phone: form.phone,
      email: form.email,
      wechatQrUrl: form.wechatQrUrl,
      footerDisclaimer: form.footerDisclaimer,
      watermarkText: form.watermarkText,
      whiteLabelEnabled: form.whiteLabelEnabled
    })
    form.footerDisclaimer = saved.footerDisclaimer || form.footerDisclaimer
    message.success('品牌设置已保存；之后新生成的报告会使用最新设置')
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    saving.value = false
  }
}

function resetDisclaimer() {
  if (defaultDisclaimer.value) form.footerDisclaimer = defaultDisclaimer.value
}

async function uploadBrandImage(slot: 'logo' | 'wechat-qr', file: File) {
  if (!file) return
  if (!/\.(png|jpe?g|gif|bmp)$/i.test(file.name)) {
    message.warning('只支持 PNG、JPG、GIF、BMP 图片（要嵌入 PDF，不支持 SVG / WebP）')
    return
  }
  if (file.size > BRAND_IMAGE_MAX_BYTES) {
    message.warning('图片不能超过 3MB，请压缩后再上传')
    return
  }
  uploadingSlot.value = slot
  try {
    const result = await diagnosticApi.uploadBrandImage(slot, file)
    const url = result?.url
    if (!url) {
      message.error('上传成功了但没有返回图片地址，请再试一次')
      return
    }
    if (slot === 'logo') form.logoUrl = url
    else form.wechatQrUrl = url
    message.success('图片已上传，点「保存设置」后生效')
  } catch (e) {
    message.error(describeHttpError(e))
  } finally {
    uploadingSlot.value = null
  }
}

onMounted(load)
</script>

<template>
  <div class="brand-page">
    <header class="brand-head">
      <div>
        <h1>报告品牌设置</h1>
        <p class="brand-sub">
          售前诊断报告默认以我方品牌（Logo、公司名、顾问联系方式、二维码与口径声明）对外展示；
          若由渠道/合作伙伴以自己的名义交付，可开启白标模式隐藏我方品牌。
          新生成的报告会套用此处设置；单个项目可在工作台「本报告品牌露出」里单独覆盖白标开关。
        </p>
      </div>
      <div class="brand-actions">
        <a-button @click="load">重新加载</a-button>
        <a-button type="primary" :loading="saving" @click="save">保存设置</a-button>
      </div>
    </header>

    <div v-if="loadError" class="brand-error">
      <span>{{ loadError }}</span>
      <a-button size="small" @click="load">重试</a-button>
    </div>

    <a-spin v-else :spinning="loading">
      <a-card title="展示品牌" class="brand-card">
        <a-form layout="vertical" class="brand-form">
          <div class="brand-grid">
            <a-form-item label="公司名称">
              <a-input v-model:value="form.companyName" placeholder="如：某某数字营销有限公司" :maxlength="120" />
            </a-form-item>
            <a-form-item label="Logo 图片（会嵌入 PDF 封面）">
              <div class="brand-image-field">
                <div v-if="form.logoUrl" class="brand-image-preview brand-image-preview--logo">
                  <img :src="form.logoUrl" alt="Logo 预览" />
                </div>
                <div class="brand-image-actions">
                  <a-upload
                    :show-upload-list="false"
                    accept=".png,.jpg,.jpeg,.gif,.bmp,image/png,image/jpeg,image/gif,image/bmp"
                    :custom-request="({ file }: any) => uploadBrandImage('logo', file)"
                  >
                    <a-button :loading="uploadingSlot === 'logo'">
                      {{ form.logoUrl ? '更换 Logo' : '上传 Logo' }}
                    </a-button>
                  </a-upload>
                  <a-button v-if="form.logoUrl" type="link" @click="form.logoUrl = ''">清空</a-button>
                </div>
                <p class="brand-image-hint">支持 PNG / JPG / GIF / BMP，不超过 3MB；上传后点右上角「保存设置」生效。</p>
              </div>
            </a-form-item>
            <a-form-item label="顾问姓名">
              <a-input v-model:value="form.contactName" placeholder="如：张顾问" :maxlength="60" />
            </a-form-item>
            <a-form-item label="联系电话">
              <a-input v-model:value="form.phone" placeholder="如：13800000000" :maxlength="60" />
            </a-form-item>
            <a-form-item label="邮箱">
              <a-input v-model:value="form.email" placeholder="如：advisor@example.com" :maxlength="120" />
            </a-form-item>
            <a-form-item label="微信二维码图片（会嵌入 PDF 封面/页脚）">
              <div class="brand-image-field">
                <div v-if="form.wechatQrUrl" class="brand-image-preview brand-image-preview--qr">
                  <img :src="form.wechatQrUrl" alt="微信二维码预览" />
                </div>
                <div class="brand-image-actions">
                  <a-upload
                    :show-upload-list="false"
                    accept=".png,.jpg,.jpeg,.gif,.bmp,image/png,image/jpeg,image/gif,image/bmp"
                    :custom-request="({ file }: any) => uploadBrandImage('wechat-qr', file)"
                  >
                    <a-button :loading="uploadingSlot === 'wechat-qr'">
                      {{ form.wechatQrUrl ? '更换二维码' : '上传二维码' }}
                    </a-button>
                  </a-upload>
                  <a-button v-if="form.wechatQrUrl" type="link" @click="form.wechatQrUrl = ''">清空</a-button>
                </div>
                <p class="brand-image-hint">建议上传微信二维码原图，不超过 3MB；上传后点右上角「保存设置」生效。</p>
              </div>
            </a-form-item>
            <a-form-item label="水印文案（PDF 页面背景水印，留空不加）">
              <a-input v-model:value="form.watermarkText" placeholder="如：对外保密 / 售前诊断样稿" :maxlength="60" />
            </a-form-item>
            <a-form-item label="白标模式">
              <div class="switch-row">
                <a-switch v-model:checked="form.whiteLabelEnabled" />
                <span class="switch-hint">
                  {{ form.whiteLabelEnabled ? '已开启：报告不展示我方品牌、Logo、联系方式与二维码' : '未开启：报告底部展示我方品牌与联系方式' }}
                </span>
              </div>
            </a-form-item>
          </div>
          <a-form-item>
            <template #label>
              <span>页脚免责声明 / 口径声明（每条一行）</span>
              <a class="reset-link" @click.prevent="resetDisclaimer">恢复默认</a>
            </template>
            <a-textarea v-model:value="form.footerDisclaimer" :rows="4" :maxlength="1200" show-count />
          </a-form-item>
        </a-form>
      </a-card>

      <a-card title="生效说明" class="brand-card">
        <ul class="rules">
          <li>品牌设置由平台统一保存；所有售前诊断报告共用（不绑定任何客户租户）。</li>
          <li>修改只影响之后新生成的报告版本；已生成的报告保留当时快照。</li>
          <li>白标开启时，报告与 PDF 不出现我方品牌信息，仍保留免责声明与水印。</li>
          <li>对外分享页与 PDF 只展示外发编辑后的结论，不会带出任何内部备注与批注。</li>
        </ul>
      </a-card>
    </a-spin>
  </div>
</template>

<style scoped lang="less">
.brand-page {
  padding: 0 0 32px;
}

.brand-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 16px;

  h1 {
    font-family: var(--admin-font-family);
    font-size: var(--admin-font-size-page);
    font-weight: 600;
    line-height: 28px;
    letter-spacing: 0;
    color: var(--admin-text-primary);
    margin: 0 0 4px;
  }
}

.brand-sub {
  color: var(--admin-text-secondary);
  font-size: var(--admin-font-size-dense);
  max-width: 720px;
  line-height: 20px;
  margin: 0;
}

.brand-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

.brand-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border: 1px solid #fecaca;
  background: #fef2f2;
  color: #b91c1c;
  border-radius: 8px;
  padding: 10px 14px;
  margin-bottom: 14px;
  font-size: 13px;
}

.brand-card {
  margin-bottom: 16px;
}

.brand-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 18px;
}

.brand-image-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.brand-image-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  width: fit-content;
  padding: 8px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  background: #f8fafc;

  img {
    display: block;
    max-width: 200px;
    object-fit: contain;
  }
}

.brand-image-preview--logo img {
  max-height: 64px;
}

.brand-image-preview--qr img {
  width: 96px;
  height: 96px;
}

.brand-image-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.brand-image-hint {
  margin: 0;
  color: #94a3b8;
  font-size: 12px;
  line-height: 1.6;
}

.switch-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 32px;
}

.switch-hint {
  font-size: 12.5px;
  color: #64748b;
}

.reset-link {
  margin-left: 10px;
  font-size: 12px;
  color: #1d4ed8;
}

.rules {
  margin: 0;
  padding-left: 18px;
  color: #475569;
  font-size: 13px;
  line-height: 1.9;
}

@media (max-width: 760px) {
  .brand-head {
    flex-direction: column;
  }

  .brand-grid {
    grid-template-columns: 1fr;
  }
}
</style>
