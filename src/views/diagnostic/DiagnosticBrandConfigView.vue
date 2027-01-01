<script setup lang="ts">
/**
 * 报告品牌设置：默认展示我方品牌与联系方式（顾问式售前报告）；开启白标后，
 * 对外报告不再出现我方品牌信息，仅保留免责声明与水印。
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import message from 'ant-design-vue/es/message'
import { CheckOutlined } from '@ant-design/icons-vue'
import { describeHttpError } from '../../api/http'
import { diagnosticApi } from '../../api/diagnostic'
import { UiCard, UiSheet } from '../../components/ui'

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

// ===== 纯展示层状态：保存对勾、封面预览淡更新与说明 Sheet，不参与任何取数与保存口径 =====
/** 本次会话里保存成功过（右上保存按钮的对勾淡入用） */
const savedAt = ref(false)
/** 保存成功那一刻的表单快照：只用来算「保存后又改过没有」，业务逻辑不读它 */
const savedSnapshot = ref('')
/** 左侧封面预览输入时 0.15s 淡更新的过渡态 */
const previewUpdating = ref(false)
/** 生效说明 / 历史版本 Sheet 开关 */
const noteSheetOpen = ref(false)
let previewTimer: ReturnType<typeof setTimeout> | undefined

/** 对勾只对着「与已保存内容一致」的表单亮：保存后又改过就收起来 */
const showSavedCheck = computed(() => savedAt.value && JSON.stringify(form) === savedSnapshot.value)

/** 预览里有没有可展示的联系方式（顾问 / 电话 / 邮箱任一） */
const hasContact = computed(() => Boolean(form.contactName || form.phone || form.email))

watch(
  () => JSON.stringify(form),
  () => {
    previewUpdating.value = true
    if (previewTimer) clearTimeout(previewTimer)
    previewTimer = setTimeout(() => {
      previewUpdating.value = false
    }, 150)
  }
)

onBeforeUnmount(() => {
  if (previewTimer) clearTimeout(previewTimer)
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
  savedAt.value = false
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
    // 写回去的就是屏上这一份：基线跟着换掉，保存按钮的对勾淡入一次
    savedSnapshot.value = JSON.stringify(form)
    savedAt.value = true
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
      <div class="brand-head__intro">
        <h1>报告品牌设置</h1>
        <p class="brand-sub">
          售前诊断报告默认以我方品牌（Logo、公司名、顾问联系方式、二维码与口径声明）对外展示；
          若由渠道/合作伙伴以自己的名义交付，可开启白标模式隐藏我方品牌。
          新生成的报告会套用此处设置；单个项目可在工作台「本报告品牌露出」里单独覆盖白标开关。
        </p>
      </div>
      <div class="brand-actions">
        <a-button @click="noteSheetOpen = true">生效说明</a-button>
        <a-button @click="load">重新加载</a-button>
        <!-- 这一屏唯一的蓝色实心主按钮：保存中转圈，保存成功后对勾淡入 -->
        <a-button type="primary" :loading="saving" :disabled="saving" @click="save">
          <template #icon>
            <Transition name="fade-check">
              <CheckOutlined v-if="showSavedCheck" class="brand-actions__check" />
            </Transition>
          </template>
          保存设置
        </a-button>
      </div>
    </header>

    <div v-if="loadError" class="brand-error">
      <span>{{ loadError }}</span>
      <a-button size="small" @click="load">重试</a-button>
    </div>

    <a-spin v-else :spinning="loading">
      <!-- 双栏（E 配置表单）：左 320px 纯白卡片 = 报告封面实时预览；右 = 分组配置卡 -->
      <div class="brand-layout">
        <aside class="cover-panel">
          <div class="cover-panel__head">
            <h2 class="cover-panel__title">报告封面实时预览</h2>
            <span class="cover-panel__hint">随输入更新</span>
          </div>
          <!-- 输入时整张封面 0.15s 淡更新（动效清单④：只做透明度过渡，不位移） -->
          <div class="cover" :class="{ 'is-updating': previewUpdating }">
            <div class="cover__paper">
              <span class="cover__eyebrow">售前诊断报告</span>
              <div class="cover__logo">
                <img v-if="form.logoUrl" :src="form.logoUrl" alt="Logo 预览" />
                <span v-else class="cover__placeholder">未上传 Logo</span>
              </div>
              <div class="cover__name">{{ form.companyName || '未填写公司名称' }}</div>
              <div class="cover__contacts">
                <div v-if="form.contactName" class="cover__row">
                  <span class="cover__key">顾问</span>
                  <span class="cover__val">{{ form.contactName }}</span>
                </div>
                <div v-if="form.phone" class="cover__row">
                  <span class="cover__key">电话</span>
                  <span class="cover__val">{{ form.phone }}</span>
                </div>
                <div v-if="form.email" class="cover__row">
                  <span class="cover__key">邮箱</span>
                  <span class="cover__val">{{ form.email }}</span>
                </div>
                <div v-if="!hasContact" class="cover__row cover__row--empty">未填写联系方式</div>
              </div>
              <div class="cover__qr">
                <div class="cover__qr-box">
                  <img v-if="form.wechatQrUrl" :src="form.wechatQrUrl" alt="微信二维码预览" />
                  <span v-else class="cover__placeholder">未上传二维码</span>
                </div>
                <span class="cover__qr-label">微信二维码</span>
              </div>
              <p class="cover__disclaimer">{{ form.footerDisclaimer || '页脚免责声明 / 口径声明' }}</p>
              <span v-if="form.watermarkText" class="cover__watermark" aria-hidden="true">{{ form.watermarkText }}</span>
            </div>
            <p class="cover__white-label">
              {{ form.whiteLabelEnabled ? '已开启：报告不展示我方品牌、Logo、联系方式与二维码' : '未开启：报告底部展示我方品牌与联系方式' }}
            </p>
          </div>
        </aside>

        <div class="brand-config">
          <UiCard class="brand-card" padding="none">
            <template #header>
              <div class="panel-title-group">
                <h3 class="panel-title">展示品牌</h3>
                <p class="panel-sub">改完点右上角「保存设置」才会写回去；之后新生成的报告会套用这一份。</p>
              </div>
            </template>

            <!-- 分组一：品牌信息 -->
            <section class="config-section">
              <h4 class="config-section__title">品牌信息</h4>
              <div class="field-row">
                <label class="field-row__label" for="brand-company-name">公司名称</label>
                <div class="field-row__control">
                  <a-input
                    id="brand-company-name"
                    v-model:value="form.companyName"
                    placeholder="如：某某数字营销有限公司"
                    :maxlength="120"
                  />
                </div>
              </div>
              <div class="field-row">
                <div class="field-row__label">Logo 图片（会嵌入 PDF 封面）</div>
                <div class="field-row__control">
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
                </div>
              </div>
            </section>

            <!-- 分组二：联系方式 -->
            <section class="config-section">
              <h4 class="config-section__title">联系方式</h4>
              <div class="field-row">
                <label class="field-row__label" for="brand-contact-name">顾问姓名</label>
                <div class="field-row__control">
                  <a-input id="brand-contact-name" v-model:value="form.contactName" placeholder="如：张顾问" :maxlength="60" />
                </div>
              </div>
              <div class="field-row">
                <label class="field-row__label" for="brand-phone">联系电话</label>
                <div class="field-row__control">
                  <a-input id="brand-phone" v-model:value="form.phone" placeholder="如：13800000000" :maxlength="60" />
                </div>
              </div>
              <div class="field-row">
                <label class="field-row__label" for="brand-email">邮箱</label>
                <div class="field-row__control">
                  <a-input id="brand-email" v-model:value="form.email" placeholder="如：advisor@example.com" :maxlength="120" />
                </div>
              </div>
              <div class="field-row">
                <div class="field-row__label">微信二维码图片（会嵌入 PDF 封面/页脚）</div>
                <div class="field-row__control">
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
                </div>
              </div>
            </section>

            <!-- 分组三：页脚声明 -->
            <section class="config-section">
              <h4 class="config-section__title">页脚声明</h4>
              <div class="field-row">
                <div class="field-row__label">
                  <span>页脚免责声明 / 口径声明（每条一行）</span>
                  <a class="reset-link" @click.prevent="resetDisclaimer">恢复默认</a>
                </div>
                <div class="field-row__control">
                  <a-textarea v-model:value="form.footerDisclaimer" :rows="4" :maxlength="1200" show-count />
                </div>
              </div>
            </section>

            <!-- 高级 PDF 选项折叠：水印与白标平时收起，不让整页变成字段平铺 -->
            <details class="config-fold">
              <summary class="config-fold__summary">高级 PDF 选项（水印文案 / 白标模式）</summary>
              <div class="config-fold__body">
                <div class="field-row">
                  <div class="field-row__label">水印文案（PDF 页面背景水印，留空不加）</div>
                  <div class="field-row__control">
                    <a-input v-model:value="form.watermarkText" placeholder="如：对外保密 / 售前诊断样稿" :maxlength="60" />
                  </div>
                </div>
                <div class="field-row">
                  <div class="field-row__label">白标模式</div>
                  <div class="field-row__control">
                    <div class="switch-row">
                      <a-switch v-model:checked="form.whiteLabelEnabled" />
                      <span class="switch-hint">
                        {{ form.whiteLabelEnabled ? '已开启：报告不展示我方品牌、Logo、联系方式与二维码' : '未开启：报告底部展示我方品牌与联系方式' }}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </details>
          </UiCard>
        </div>
      </div>

      <!-- 第 3 层：生效说明与历史版本收进玻璃 Sheet（后端没有历史版本接口，这里只展示当前配置摘要） -->
      <UiSheet
        v-model:open="noteSheetOpen"
        title="生效说明与历史版本"
        :width="480"
        confirm-text="关闭"
        :show-cancel="false"
      >
        <section class="sheet-block">
          <h4 class="sheet-block__title">历史版本</h4>
          <p class="sheet-block__text">
            报告品牌这一族接口目前只有读取、保存与图片上传三支，没有历史版本记录；这里不造版本列表，只列出当前表单内容，方便保存前对照。
          </p>
          <ul class="sheet-meta">
            <li><span>公司名称</span><b>{{ form.companyName || '（未填写）' }}</b></li>
            <li><span>Logo 图片</span><b>{{ form.logoUrl ? '已上传' : '（未上传）' }}</b></li>
            <li><span>顾问姓名</span><b>{{ form.contactName || '（未填写）' }}</b></li>
            <li><span>联系电话</span><b>{{ form.phone || '（未填写）' }}</b></li>
            <li><span>邮箱</span><b>{{ form.email || '（未填写）' }}</b></li>
            <li><span>微信二维码</span><b>{{ form.wechatQrUrl ? '已上传' : '（未上传）' }}</b></li>
            <li><span>水印文案</span><b>{{ form.watermarkText || '（留空不加）' }}</b></li>
            <li><span>白标模式</span><b>{{ form.whiteLabelEnabled ? '已开启' : '未开启' }}</b></li>
          </ul>
        </section>

        <section class="sheet-block">
          <h4 class="sheet-block__title">生效说明</h4>
          <ul class="rules">
            <li>品牌设置由平台统一保存；所有售前诊断报告共用（不绑定任何客户租户）。</li>
            <li>修改只影响之后新生成的报告版本；已生成的报告保留当时快照。</li>
            <li>白标开启时，报告与 PDF 不出现我方品牌信息，仍保留免责声明与水印。</li>
            <li>对外分享页与 PDF 只展示外发编辑后的结论，不会带出任何内部备注与批注。</li>
          </ul>
        </section>
      </UiSheet>
    </a-spin>
  </div>
</template>

<style scoped lang="less">
/* 这一屏只读 --ui-* 令牌：内容卡片纯白不透明，玻璃只出现在 Sheet 上 */
.brand-page {
  display: flex;
  flex-direction: column;
  gap: var(--ui-gap);
  width: 100%;
  padding-bottom: var(--ui-content-y);
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);
}

/* ── 页头：标题 + 右侧操作（唯一蓝色主按钮「保存设置」） ── */
.brand-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;

  &__intro {
    min-width: 0;
  }

  h1 {
    margin: 0 0 4px;
    font-family: var(--ui-font-family);
    font-size: var(--ui-font-page-title);
    font-weight: var(--ui-font-page-title-weight);
    line-height: var(--ui-font-page-title-line);
    letter-spacing: -0.03em;
    color: var(--ui-label);
  }
}

.brand-sub {
  max-width: 760px;
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
}

.brand-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;

  .ant-btn {
    border-radius: var(--ui-radius-btn);
  }

  &__check {
    color: var(--ui-green-text);
  }
}

/* 保存成功的对勾：淡入 + 轻微放大（动效清单 ④） */
.fade-check-enter-active,
.fade-check-leave-active {
  transition:
    opacity var(--ui-dur-fast) ease,
    transform var(--ui-dur-fast) var(--ui-ease-spring);
}

.fade-check-enter-from,
.fade-check-leave-to {
  opacity: 0;
  transform: scale(0.86);
}

.brand-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface);
  box-shadow: var(--ui-shadow-card);
  color: var(--ui-danger-text);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
}

/* ── 双栏：左 320px 封面预览卡 + 右分组配置卡 ── */
.brand-layout {
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  align-items: start;
  gap: var(--ui-gap);
}

/* 左栏：纯白封面预览卡（不透明、不模糊） */
.cover-panel {
  position: sticky;
  top: 0;
  min-width: 0;
  padding: 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);

  &__head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 10px;
  }

  &__title {
    margin: 0;
    font-size: var(--ui-font-body);
    font-weight: 600;
    color: var(--ui-label);
  }

  &__hint {
    flex: none;
    font-size: var(--ui-font-micro);
    font-weight: 500;
    color: var(--ui-label-3);
  }
}

/* 封面本体：输入时 0.15s 淡更新（只做透明度过渡，不位移） */
.cover {
  transition: opacity 0.15s ease;

  &.is-updating {
    opacity: 0.55;
  }
}

.cover__paper {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 20px 16px 18px;
  overflow: hidden;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);
  background: var(--ui-surface-subtle);
  text-align: center;
}

.cover__eyebrow {
  font-size: var(--ui-font-micro);
  font-weight: 500;
  letter-spacing: 0.08em;
  color: var(--ui-label-3);
}

.cover__logo {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 56px;

  img {
    display: block;
    max-width: 100%;
    max-height: 56px;
    object-fit: contain;
  }

  .cover__placeholder {
    padding: 10px 16px;
    border: 1px dashed var(--ui-separator);
    border-radius: var(--ui-radius-sm);
  }
}

.cover__placeholder {
  font-size: var(--ui-font-caption);
  color: var(--ui-label-3);
}

.cover__name {
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.35;
  color: var(--ui-label);
  word-break: break-word;
}

.cover__contacts {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  padding-top: 10px;
  border-top: 1px solid var(--ui-hairline);
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  font-variant-numeric: tabular-nums;
}

.cover__row {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 8px;
  min-width: 0;

  &--empty {
    color: var(--ui-label-3);
  }
}

.cover__key {
  flex: none;
  color: var(--ui-label-3);
}

.cover__val {
  min-width: 0;
  color: var(--ui-label);
  word-break: break-all;
  text-align: left;
}

.cover__qr {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.cover__qr-box {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 92px;
  height: 92px;
  overflow: hidden;
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-sm);
  background: var(--ui-surface);

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .cover__placeholder {
    padding: 0 8px;
    font-size: var(--ui-font-micro);
  }
}

.cover__qr-label {
  font-size: var(--ui-font-micro);
  color: var(--ui-label-3);
}

.cover__disclaimer {
  width: 100%;
  margin: 0;
  padding-top: 10px;
  border-top: 1px solid var(--ui-hairline);
  font-size: var(--ui-font-micro);
  line-height: 1.6;
  color: var(--ui-label-2);
  white-space: pre-wrap;
  word-break: break-word;
  text-align: left;
}

.cover__watermark {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%) rotate(-24deg);
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  white-space: nowrap;
  color: var(--ui-label-3);
  opacity: 0.16;
  pointer-events: none;
}

.cover__white-label {
  margin: 10px 0 0;
  font-size: var(--ui-font-micro);
  line-height: 1.6;
  color: var(--ui-label-2);
}

/* ── 右侧分组配置卡：纯白、不透明、不模糊 ── */
.brand-config {
  min-width: 0;
}

.brand-card {
  overflow: hidden;

  :deep(.ui-card__header) {
    padding: 13px 18px 11px;
    margin-bottom: 0;
  }
}

.panel-title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.panel-title {
  margin: 0;
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  color: var(--ui-label);
}

.panel-sub {
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
}

.config-section {
  padding: 14px 18px 16px;
  border-top: 1px solid var(--ui-hairline);

  &__title {
    margin: 0 0 6px;
    font-size: var(--ui-font-body);
    font-weight: 600;
    line-height: 1.4;
    color: var(--ui-label);
  }
}

/* 设置行：label 左 / 控件右，说明只用辅助文字 */
.field-row {
  display: grid;
  grid-template-columns: 196px minmax(0, 1fr);
  align-items: start;
  gap: 12px;
  padding: 10px 0;

  & + & {
    border-top: 1px solid var(--ui-hairline);
  }

  &__label {
    padding-top: 7px;
    font-size: var(--ui-font-body);
    line-height: 1.45;
    color: var(--ui-label);
    word-break: break-word;
  }

  &__control {
    min-width: 0;
  }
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
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-field);
  background: var(--ui-surface-subtle);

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

  .ant-btn {
    border-radius: var(--ui-radius-btn);
  }
}

.brand-image-hint {
  margin: 0;
  font-size: var(--ui-font-micro);
  line-height: 1.6;
  color: var(--ui-label-2);
}

.switch-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 32px;
}

.switch-hint {
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
}

.reset-link {
  display: block;
  margin-top: 2px;
  font-size: var(--ui-font-caption);
  color: var(--ui-accent-text);
}

/* ── 高级 PDF 选项折叠（原生 details，收起时不占首屏） ── */
.config-fold {
  padding: 12px 18px 4px;
  border-top: 1px solid var(--ui-hairline);

  &__summary {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: var(--ui-font-body);
    font-weight: 600;
    color: var(--ui-label);
    cursor: pointer;
    list-style: none;

    &::-webkit-details-marker {
      display: none;
    }

    &::before {
      content: '';
      width: 6px;
      height: 6px;
      border-right: 1.5px solid var(--ui-label-3);
      border-bottom: 1.5px solid var(--ui-label-3);
      transform: rotate(-45deg);
      transition: transform var(--ui-dur-fast) ease;
    }

    &:focus-visible {
      outline: none;
      border-radius: var(--ui-radius-sm);
      box-shadow: var(--ui-shadow-focus);
    }
  }

  &[open] .config-fold__summary::before {
    transform: rotate(45deg);
  }

  &__body {
    padding-top: 2px;
  }
}

/* ── 生效说明 / 历史版本 Sheet ── */
.sheet-block {
  & + & {
    padding-top: 14px;
    border-top: 1px solid var(--ui-hairline);
  }

  &__title {
    margin: 0 0 6px;
    font-size: var(--ui-font-body);
    font-weight: 600;
    color: var(--ui-label);
  }

  &__text {
    margin: 0;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-2);
  }
}

.sheet-meta {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
  }

  span {
    flex: none;
    color: var(--ui-label-2);
  }

  b {
    min-width: 0;
    font-weight: 500;
    color: var(--ui-label);
    text-align: right;
    word-break: break-word;
  }
}

.rules {
  margin: 0;
  padding-left: 18px;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.9;
}

@media (max-width: 1100px) {
  .brand-layout {
    grid-template-columns: 288px minmax(0, 1fr);
  }
}

@media (max-width: 900px) {
  .brand-head {
    flex-direction: column;
  }

  .brand-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .cover-panel {
    position: static;
  }

  .field-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }

  .field-row__label {
    padding-top: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .cover,
  .fade-check-enter-active,
  .fade-check-leave-active,
  .config-fold__summary::before {
    transition: none;
  }
}
</style>
