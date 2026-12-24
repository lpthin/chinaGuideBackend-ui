<script setup lang="ts">
/**
 * 报告品牌设置：默认展示我方品牌与联系方式（顾问式售前报告）；开启白标后，
 * 对外报告不再出现我方品牌信息，仅保留免责声明与水印。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { describeHttpError } from '../../api/http'
import { diagnosticApi } from '../../api/diagnostic'
import { useAuthStore } from '../../stores/auth'

const auth = useAuthStore()
const needsTenant = computed(() => auth.isSuperAdmin && auth.selectedTenantId === null)

const loading = ref(false)
const saving = ref(false)
const loadError = ref<string | null>(null)
const defaultDisclaimer = ref('')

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
  if (needsTenant.value) {
    loading.value = false
    loadError.value = null
    return
  }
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
        <a-button :disabled="needsTenant" @click="load">重新加载</a-button>
        <a-button type="primary" :loading="saving" :disabled="needsTenant" @click="save">保存设置</a-button>
      </div>
    </header>

    <a-alert
      v-if="needsTenant"
      type="info"
      show-icon
      message="请先选择要服务的客户"
      description="报告品牌设置按客户保存：请先在右上角「客户」中选中客户；选中后左侧「平台管理 → 诊断报告」仍会保留，返回本页即可配置。"
    />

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
            <a-form-item label="Logo 图片地址（URL，会嵌入 PDF 封面）">
              <a-input v-model:value="form.logoUrl" placeholder="https://...png（建议 PNG/JPG 直链）" :maxlength="400" />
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
            <a-form-item label="微信二维码图片地址（URL，会嵌入 PDF 封面/页脚）">
              <a-input v-model:value="form.wechatQrUrl" placeholder="https://...png（建议 PNG/JPG 直链）" :maxlength="400" />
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
          <li>品牌设置按租户保存；同租户下所有售前诊断报告共用。</li>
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
  padding: 20px 24px 32px;
}

.brand-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 18px;
  margin-bottom: 16px;

  h1 {
    font-size: 20px;
    font-weight: 700;
    color: #0f172a;
    margin: 0 0 6px;
  }
}

.brand-sub {
  color: #64748b;
  font-size: 13px;
  max-width: 720px;
  line-height: 1.7;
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
