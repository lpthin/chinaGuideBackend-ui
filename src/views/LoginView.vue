<template>
  <div class="login-container">
    <div class="login-watermark" aria-hidden="true">
      <svg viewBox="0 0 420 420" fill="none">
        <rect x="86" y="82" width="170" height="258" rx="28" fill="rgba(36, 91, 255, 0.035)" stroke="rgba(36, 91, 255, 0.13)" stroke-width="3" />
        <path d="M124 166h94M124 208h94M124 250h58" stroke="rgba(36, 91, 255, 0.14)" stroke-width="4" stroke-linecap="round" />
        <path
          d="M332 48c8.5 37 24 52.5 61 61-37 8.5-52.5 24-61 61-8.5-37-24-52.5-61-61 37-8.5 52.5-24 61-61Z"
          fill="rgba(36, 91, 255, 0.05)"
          stroke="rgba(36, 91, 255, 0.15)"
          stroke-width="3"
          stroke-linejoin="round"
        />
      </svg>
    </div>
    <div class="login-shell">
      <header class="login-topbar">
        <div class="login-brand">
          <span class="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 40 40" fill="none">
              <defs>
                <linearGradient id="loginBrandGrad" x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#2f68ff" />
                  <stop offset="1" stop-color="#1844e6" />
                </linearGradient>
              </defs>
              <rect width="40" height="40" rx="11" fill="url(#loginBrandGrad)" />
              <rect x="0.6" y="0.6" width="38.8" height="38.8" rx="10.4" stroke="rgba(255, 255, 255, 0.24)" stroke-width="1.2" />
              <rect x="9.2" y="9.4" width="14.2" height="21.4" rx="3.2" fill="#fff" />
              <path d="M12.8 15.6h7M12.8 19.7h7M12.8 23.8h4.2" stroke="#245bff" stroke-width="1.8" stroke-linecap="round" />
              <path
                d="M30 6.2c.65 3.35 2.45 5.15 5.8 5.8-3.35.65-5.15 2.45-5.8 5.8-.65-3.35-2.45-5.15-5.8-5.8 3.35-.65 5.15-2.45 5.8-5.8Z"
                fill="#fff"
              />
            </svg>
          </span>
          <div class="brand-copy">
            <strong>{{ APP_NAME }}</strong>
            <span>ENTERPRISE WEBSITE AI</span>
          </div>
        </div>
        <div class="top-note"><i></i>企业官网 AI 工作台 · 仅限授权成员</div>
      </header>

      <main class="login-main">
        <section class="login-left" aria-label="产品介绍">
          <div class="login-hero">
            <div class="hero-kicker">企业官网 · AI 内容增长工作台</div>
            <h1>
              <span class="hero-lead">让企业</span>
              <span class="hero-line">在搜索里被找到</span>
              <span class="hero-line">在 AI 里被<em>推荐</em></span>
            </h1>
            <p class="hero-desc">
              自动出稿、AI 审核、SEO / GEO 优化，<br>
              让品牌内容进入搜索与 AI 答案，<br>
              <span class="hero-outcome">让品牌在 AI 时代获得更多曝光与推荐。</span>
            </p>
            <div class="loop-wrap">
              <div class="loop-head">AI 时代品牌增长全链路</div>
              <div class="loop-row" aria-label="AI 时代品牌增长全链路">
                <div class="loop-item">
                  <i>01</i>
                  <b>品牌诊断</b>
                  <span>找准方向</span>
                </div>
                <div class="loop-item">
                  <i>02</i>
                  <b>企业知识库</b>
                  <span>有据可依</span>
                </div>
                <div class="loop-item">
                  <i>03</i>
                  <b>内容生产</b>
                  <span>持续更新</span>
                </div>
                <div class="loop-item">
                  <i>04</i>
                  <b>媒体对接</b>
                  <span>扩大触达</span>
                </div>
                <div class="loop-item">
                  <i>05</i>
                  <b>检查复盘</b>
                  <span>持续优化</span>
                </div>
              </div>
            </div>
          </div>
          <div class="hero-foot">
            <span>ENTERPRISE WEBSITE · AI</span>
            <span class="foot-dot"><i></i>安全连接</span>
          </div>
        </section>

        <section class="login-right" aria-label="登录">
          <div class="login-card">
            <div class="card-head">
              <h2>欢迎回来</h2>
              <span class="card-code">WELCOME BACK</span>
            </div>
            <p class="card-sub">登录企业官网工作台，继续创作、审核与发布。</p>

            <a-form
              ref="formRef"
              :model="formState"
              :rules="rules"
              layout="vertical"
              class="login-form"
              @finish="handleLogin"
            >
              <a-form-item name="username" class="login-field">
                <label class="field-label" for="login-username">用户名</label>
                <a-input
                  id="login-username"
                  v-model:value="formState.username"
                  placeholder="用户名"
                  size="large"
                  autocomplete="username"
                />
              </a-form-item>

              <a-form-item name="password" class="login-field">
                <label class="field-label" for="login-password">密码</label>
                <a-input-password
                  id="login-password"
                  v-model:value="formState.password"
                  placeholder="密码"
                  size="large"
                  autocomplete="current-password"
                />
              </a-form-item>

              <!-- 登录风控触发后才出现的图形验证码：点击图片或「换一张」刷新 -->
              <a-form-item v-if="captchaRequired" name="captchaCode" class="login-field captcha-form-item">
                <label class="field-label" for="login-captcha">安全验证</label>
                <div class="captcha-row">
                  <a-input
                    id="login-captcha"
                    ref="captchaInputRef"
                    v-model:value="formState.captchaCode"
                    placeholder="验证码"
                    size="large"
                    :maxlength="4"
                    autocomplete="off"
                    @input="captchaError = ''"
                    @press-enter="handleLogin"
                  />
                  <button
                    type="button"
                    class="captcha-image-button"
                    :disabled="captchaLoading"
                    title="看不清？点击换一张"
                    @click="refreshCaptcha"
                  >
                    <img v-if="captchaImage" :src="captchaImage" alt="登录验证码" class="captcha-image" />
                    <span v-else class="captcha-placeholder">{{ captchaLoading ? '加载中...' : '点击加载' }}</span>
                  </button>
                </div>
                <div class="captcha-meta">
                  <span v-if="captchaError" class="captcha-error">{{ captchaError }}</span>
                  <span v-else class="captcha-hint">验证码不区分大小写，2 分钟内有效</span>
                  <a-button
                    type="link"
                    size="small"
                    class="captcha-refresh"
                    :disabled="captchaLoading"
                    @click="refreshCaptcha"
                  >
                    看不清？换一张
                  </a-button>
                </div>
              </a-form-item>

              <div class="forgot-row">
                <span>忘记密码？请联系平台管理员</span>
              </div>

              <a-form-item class="submit-item">
                <a-button
                  type="primary"
                  html-type="submit"
                  size="large"
                  block
                  :loading="loading"
                  :disabled="lockSeconds > 0"
                  class="login-button"
                >
                  <span>{{ buttonText }}</span>
                  <ArrowRightOutlined v-if="!loading && lockSeconds <= 0" class="submit-arrow" />
                </a-button>
              </a-form-item>

              <div v-if="lockSeconds > 0" class="lock-hint" role="alert">
                登录尝试过于频繁，请 {{ formattedLock }} 后再试
                <div class="lock-hint-sub">如账号被锁定请联系平台管理员解锁</div>
              </div>

              <p class="security-hint">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                  <path d="M12 3 5 6v5c0 4.4 2.9 8.3 7 10 4.1-1.7 7-5.6 7-10V6l-7-3Z" />
                  <path d="m9.2 12.1 1.9 1.9 3.7-4" />
                </svg>
                仅限授权成员访问 · 登录行为受安全保护
              </p>
            </a-form>
          </div>
          <div class="login-credit">© 2026 内容管理工作台 · 企业官网智能内容平台</div>
        </section>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, nextTick, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { ArrowRightOutlined } from '@ant-design/icons-vue'
import { useAuthStore } from '../stores/auth'
import { authApi } from '../api'
import type { LoginRequest } from '../types'
import { logWarn } from '../utils/errorLog'
import { safeInternalPath } from '../utils/redirect'
import { APP_NAME } from '../copy/brand'

interface LoginErrorMeta {
  captchaRequired?: boolean
  retryAfterSeconds?: number
}

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()

const formRef = ref()
const captchaInputRef = ref()
const loading = ref(false)

const captchaRequired = ref(false)
const captchaId = ref('')
const captchaImage = ref('')
const captchaLoading = ref(false)
const captchaError = ref('')

const lockSeconds = ref(0)
let lockDeadline = 0
let lockTimer: number | null = null

const formState = reactive<LoginRequest>({
  username: '',
  password: '',
  captchaId: '',
  captchaCode: '',
})

const rules = computed(() => {
  const base: Record<string, any[]> = {
    username: [
      { required: true, message: '请输入用户名', trigger: 'blur' },
      // 上限对齐 admin_user.username VARCHAR(64)：租户引导账号由「客户代码_admin」自动生成，
      // 客户代码最长 50 位，登录页卡 20 位会把合法的租户管理员挡在门外
      { min: 3, max: 64, message: '用户名长度为 3-64 个字符', trigger: 'blur' },
    ],
    password: [
      { required: true, message: '请输入密码', trigger: 'blur' },
      { min: 6, max: 32, message: '密码长度为 6-32 个字符', trigger: 'blur' },
    ],
  }
  if (captchaRequired.value) {
    base.captchaCode = [
      { required: true, message: '请输入验证码', trigger: 'blur' },
      { min: 4, max: 4, message: '请输入 4 位验证码', trigger: 'blur' },
    ]
  }
  return base
})

const buttonText = computed(() => {
  if (loading.value) return '登录中...'
  if (lockSeconds.value > 0) return '请稍后再试'
  return '进入工作台'
})

const formattedLock = computed(() => {
  const total = Math.max(0, lockSeconds.value)
  const minutes = String(Math.floor(total / 60)).padStart(2, '0')
  const seconds = String(total % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
})

watch(() => formState.captchaCode, (value) => {
  if (value && captchaError.value) {
    captchaError.value = ''
  }
})

function focusCaptchaInput() {
  nextTick(() => {
    const input = captchaInputRef.value
    if (input && typeof input.focus === 'function') {
      input.focus()
    }
  })
}

async function loadCaptcha() {
  captchaLoading.value = true
  formState.captchaCode = ''
  captchaError.value = ''
  try {
    const res: any = await authApi.getCaptcha()
    captchaId.value = res?.captchaId || ''
    captchaImage.value = res?.imageBase64 || ''
    if (!captchaId.value || !captchaImage.value) {
      throw new Error('验证码数据为空')
    }
  } catch (e) {
    captchaId.value = ''
    captchaImage.value = ''
    message.error('验证码加载失败，请点击重试')
  } finally {
    captchaLoading.value = false
  }
}

async function showCaptcha() {
  captchaRequired.value = true
  await loadCaptcha()
  focusCaptchaInput()
}

async function refreshCaptcha() {
  if (captchaLoading.value) return
  await loadCaptcha()
  focusCaptchaInput()
}

function stopLockTimer() {
  if (lockTimer !== null) {
    window.clearInterval(lockTimer)
    lockTimer = null
  }
}

function updateLockRemaining() {
  lockSeconds.value = Math.max(0, Math.ceil((lockDeadline - Date.now()) / 1000))
}

function startLockCountdown(seconds: number) {
  const safeSeconds = Math.max(1, Math.ceil(seconds))
  lockDeadline = Date.now() + safeSeconds * 1000
  stopLockTimer()
  updateLockRemaining()
  lockTimer = window.setInterval(() => {
    updateLockRemaining()
    if (lockSeconds.value <= 0) {
      stopLockTimer()
      if (captchaRequired.value) {
        loadCaptcha()
      }
    }
  }, 1000)
}

function normalizeRetrySeconds(raw: unknown): number {
  const value = Number(raw)
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.max(1, Math.ceil(value))
}

async function handleLoginFailure(error: any) {
  const code = error?.code as string | undefined
  const data = (error?.data || {}) as LoginErrorMeta

  if (code === 'LOGIN_LOCKED') {
    const seconds = normalizeRetrySeconds(data.retryAfterSeconds)
    if (seconds > 0) {
      startLockCountdown(seconds)
    }
    message.error(error?.message || '登录尝试过于频繁，请稍后再试；如账号被锁定请联系平台管理员解锁')
    return
  }

  if (code === 'CAPTCHA_INVALID' || code === 'CAPTCHA_EXPIRED') {
    message.error(error?.message || (code === 'CAPTCHA_EXPIRED' ? '验证码已过期，请点击刷新' : '验证码不正确，请重新输入'))
    // 校验一次即作废：清空输入并自动换一张
    await loadCaptcha()
    focusCaptchaInput()
    return
  }

  if (code === 'CAPTCHA_REQUIRED') {
    if (!captchaRequired.value || !captchaImage.value) {
      await showCaptcha()
    }
    message.warning(error?.message || '请先完成验证码验证')
    focusCaptchaInput()
    return
  }

  if (code === 'LOGIN_FAILED') {
    message.error(error?.message || '用户名或密码错误')
    if (data.captchaRequired === true) {
      // 下一次必须带验证码：展开验证码区域并自动取图
      await showCaptcha()
    } else if (captchaRequired.value) {
      // 已展示验证码但这次密码错：验证码已作废，换一张，密码保留
      await loadCaptcha()
    } else {
      // 未要求验证码：保留用户名、清空密码
      formState.password = ''
    }
    return
  }

  message.error(error?.message || '登录失败，请重试')
}

async function handleLogin() {
  if (lockSeconds.value > 0) return
  if (captchaRequired.value && !(formState.captchaCode || '').trim()) {
    captchaError.value = '请输入验证码'
    focusCaptchaInput()
    return
  }
  try {
    loading.value = true

    // 调用真实后端登录API
    // 后端返回 { token, userId, username, nickname, tenantId, tenantCode }
    // http拦截器返回 body.data，所以这里拿到的是 { token, userId, ... }
    const payload: LoginRequest = {
      username: formState.username,
      password: formState.password,
    }
    // 未触发验证码时不携带验证码字段（老流程保持原样）
    if (captchaRequired.value) {
      payload.captchaId = captchaId.value
      payload.captchaCode = (formState.captchaCode || '').trim()
    }
    const resp: any = await authApi.login(payload)

    // 映射后端响应到前端 LoginResponse 格式
    const accessToken = resp?.token || resp?.accessToken || ''
    if (!accessToken) {
      throw new Error('登录失败：未获取到有效 Token')
    }

    // 平台账号（Spec FR-P1-1）：登录响应租户维度是 0/__platform__ 占位。
    // 「自家租户码」不能存占位串——普通用户的 X-Tenant-Code 头读它，
    // 平台账号不属任何租户，这个头本来就不该发。
    const isPlatformAccount = !resp?.tenantId

    // 用 login 响应构造基础 userInfo（作为 fallback）
    const baseUserInfo = {
      id: resp?.userId || 0,
      username: resp?.username || formState.username,
      nickname: resp?.nickname || '',
      email: '',
      phone: '',
      avatar: '',
      tenantId: resp?.tenantId ?? 0,
      tenantName: isPlatformAccount ? '' : (resp?.tenantCode || ''),
      roles: resp?.roles || [],
      permissions: resp?.permissions || [],
      status: 'enabled' as const,
    }

    // 先保存 token，再调用 /me 接口拉取真实用户信息（含 avatar/roles/permissions）
    authStore.accessToken = accessToken
    authStore.user = baseUserInfo as any
    localStorage.setItem('access_token', accessToken)
    localStorage.setItem('user_info', JSON.stringify(baseUserInfo))

    // 同步更新 geocms 旧版 key（兼容 v1 代码）：令牌、用户、自家租户码。
    // 租户「范围」不再落 geocms_tenant_id——普通用户的租户以 store 的 tenantId 为唯一来源（#233）。
    localStorage.setItem('geocms_token', accessToken)
    localStorage.setItem('geocms_user', JSON.stringify(baseUserInfo))
    // 平台账号不落「自家租户码」：geocms_tenant_code 是普通用户发 X-Tenant-Code 头的来源，
    // 平台账号没有自家租户，落占位串等于让每个请求替平台撒谎（Spec FR-P1-1）
    if (baseUserInfo.tenantName) {
      localStorage.setItem('geocms_tenant_code', baseUserInfo.tenantName)
    }

    // 拉取真实用户信息（含 avatar/email/phone/roles/permissions）
    let userInfo: any = baseUserInfo
    try {
      const me = await authStore.fetchCurrentUser()
      if (me) {
        userInfo = {
          ...baseUserInfo,
          ...me,
          tenantName: (me as any).tenantName || baseUserInfo.tenantName,
        }
        // 持久化到 localStorage，确保刷新后头像仍生效
        localStorage.setItem('user_info', JSON.stringify(userInfo))
        localStorage.setItem('geocms_user', JSON.stringify(userInfo))
        // 自家租户码同步一份（普通用户的 X-Tenant-Code 读它）；
        // 租户号本身以 store 的 user.tenantId 为唯一来源，不再另存 geocms_tenant_id。
        if (userInfo.tenantCode) {
          localStorage.setItem('geocms_tenant_code', userInfo.tenantCode)
        }
      }
    } catch (e) {
      logWarn('login-view', '获取当前用户信息失败，使用基础信息:', e)
    }

    stopLockTimer()
    message.success('登录成功！')
    // 401 之后从错误块点「重新登录」进来时回原页；只放行站内路径（SPEC-UI-7 U2）
    router.push(safeInternalPath(route.query.redirect))
    loading.value = false
  } catch (error: any) {
    await handleLoginFailure(error)
    loading.value = false
  }
}

onUnmounted(() => {
  stopLockTimer()
})
</script>

<style scoped lang="less">
.login-container {
  position: relative;
  display: flex;
  min-height: 100vh;
  overflow: hidden;
  color: #0d1b36;
  font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Source Han Sans SC", sans-serif;
  background:
    radial-gradient(circle at 50% 36%, #ffffff 0%, rgba(255, 255, 255, 0.72) 34%, rgba(255, 255, 255, 0) 64%),
    linear-gradient(180deg, #f9fbff 0%, #f4f8ff 100%);

  &::before {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    background-image:
      linear-gradient(rgba(36, 91, 255, 0.055) 1px, transparent 1px),
      linear-gradient(90deg, rgba(36, 91, 255, 0.055) 1px, transparent 1px);
    background-size: 56px 56px;
    -webkit-mask-image: radial-gradient(ellipse 82% 78% at 50% 48%, #000 22%, transparent 100%);
    mask-image: radial-gradient(ellipse 82% 78% at 50% 48%, #000 22%, transparent 100%);
  }
}

.login-watermark {
  position: absolute;
  top: 48%;
  left: 49.5%;
  width: clamp(170px, 14.5vw, 220px);
  aspect-ratio: 1;
  transform: translate(-50%, -50%) rotate(-6deg);
  pointer-events: none;
  user-select: none;
  -webkit-mask-image: linear-gradient(180deg, #000 0%, #000 58%, transparent 100%);
  mask-image: linear-gradient(180deg, #000 0%, #000 58%, transparent 100%);

  svg {
    display: block;
    width: 100%;
    height: 100%;
  }
}

.login-shell {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1440px;
  min-height: 100vh;
  margin: 0 auto;
  padding: 0 clamp(24px, 4.4vw, 64px);
}

.login-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 26px 0 10px;
}

.login-brand {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

.brand-mark {
  display: block;
  flex: 0 0 36px;
  width: 36px;
  height: 36px;
  overflow: hidden;
  border-radius: 10px;
  box-shadow:
    0 9px 18px -9px rgba(24, 68, 230, 0.7),
    0 1px 2px rgba(12, 26, 52, 0.12);

  svg {
    display: block;
    width: 100%;
    height: 100%;
  }
}

.brand-copy {
  strong {
    display: block;
    color: #0d1b36;
    font-size: 14px;
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: 0.02em;
  }

  span {
    display: block;
    margin-top: 3px;
    color: #8192ad;
    font-family: "SFMono-Regular", Consolas, monospace;
    font-size: 8.5px;
    letter-spacing: 0.16em;
  }
}

.top-note {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 7px;
  color: #8c9bb3;
  font-family: "SFMono-Regular", Consolas, monospace;
  font-size: 10px;
  letter-spacing: 0.1em;

  i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #245bff;
    box-shadow: 0 0 0 3px rgba(36, 91, 255, 0.12);
  }
}

.login-main {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1.08fr) minmax(0, 0.92fr);
  gap: clamp(32px, 5vw, 80px);
  align-items: stretch;
  padding: clamp(18px, 3vh, 34px) 0;
}

.login-left {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 28px;
  padding: clamp(18px, 4vh, 44px) 0 26px clamp(8px, 1.2vw, 18px);
}

.login-hero {
  margin: auto 0;

  h1 {
    margin: 0;
    color: #0c1a34;
    font-size: clamp(36px, 3.9vw, 54px);
    font-weight: 700;
    line-height: 1.18;
    letter-spacing: -0.03em;

    em {
      color: #245bff;
      font-style: normal;
      white-space: nowrap;
    }
  }

  .hero-lead {
    display: block;
    margin-bottom: 8px;
    color: #245bff;
    font-size: clamp(16px, 1.6vw, 24px);
    font-weight: 700;
    line-height: 1.3;
    letter-spacing: 0.14em;
  }

  .hero-line {
    display: block;
  }
}

.hero-kicker {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 22px;
  color: #3568e8;
  font-family: "SFMono-Regular", Consolas, monospace;
  font-size: 11px;
  letter-spacing: 0.16em;

  &::before {
    content: "";
    width: 28px;
    height: 1px;
    background: rgba(36, 91, 255, 0.45);
  }
}

.hero-desc {
  max-width: 430px;
  margin: 26px 0 0;
  color: #64748d;
  font-size: 15px;
  line-height: 1.9;
  letter-spacing: 0.02em;

  .hero-outcome {
    color: #33415c;
    font-weight: 500;
  }
}

.loop-wrap {
  width: 100%;
  max-width: 620px;
  margin-top: 26px;
}

.loop-head {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #245bff;
  font-family: "SFMono-Regular", Consolas, monospace;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.12em;

  &::after {
    content: "";
    width: 28px;
    height: 1px;
    background: rgba(36, 91, 255, 0.35);
  }
}

.loop-row {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  margin-top: 12px;
  padding-top: 14px;
  border-top: 1px solid rgba(36, 91, 255, 0.18);
}

.loop-item {
  padding: 0 12px;
  border-left: 1px solid rgba(36, 91, 255, 0.14);

  &:first-child {
    padding-left: 0;
    border-left: none;
  }

  i {
    display: block;
    margin-bottom: 5px;
    color: #245bff;
    font-family: "SFMono-Regular", Consolas, monospace;
    font-size: 9px;
    font-style: normal;
    letter-spacing: 0.12em;
    opacity: 0.75;
  }

  b {
    display: block;
    color: #13264a;
    font-size: 12.5px;
    font-weight: 650;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }

  span {
    display: block;
    margin-top: 3px;
    color: #7a8ba5;
    font-size: 11px;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }
}

.hero-foot {
  display: flex;
  align-items: center;
  gap: 18px;
  color: #93a3bb;
  font-family: "SFMono-Regular", Consolas, monospace;
  font-size: 10px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.foot-dot {
  display: inline-flex;
  align-items: center;
  gap: 7px;

  i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #245bff;
    box-shadow: 0 0 0 3px rgba(36, 91, 255, 0.12);
  }
}

.login-right {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 0;
  padding: 12px 0 34px;
}

.login-card {
  position: relative;
  width: 100%;
  max-width: 436px;
  padding: 28px 32px 22px;
  border: 1px solid rgba(36, 91, 255, 0.16);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.93);
  box-shadow:
    0 30px 70px -36px rgba(16, 44, 104, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(8px);

  &::before,
  &::after {
    content: "";
    position: absolute;
    width: 26px;
    height: 26px;
    pointer-events: none;
  }

  &::before {
    top: -1px;
    left: -1px;
    border-top: 2px solid #245bff;
    border-left: 2px solid #245bff;
    border-top-left-radius: 18px;
  }

  &::after {
    right: -1px;
    bottom: -1px;
    border-right: 2px solid #245bff;
    border-bottom: 2px solid #245bff;
    border-bottom-right-radius: 18px;
  }
}

.card-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;

  h2 {
    margin: 0;
    color: #0e1d38;
    font-size: 24px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
}

.card-code {
  flex: 0 0 auto;
  color: #8fa1bd;
  font-family: "SFMono-Regular", Consolas, monospace;
  font-size: 9px;
  letter-spacing: 0.14em;
}

.card-sub {
  margin: 6px 0 22px;
  color: #7788a1;
  font-size: 12.5px;
  line-height: 1.6;
}

.login-form {
  :deep(.ant-form-item) {
    margin-bottom: 16px;
  }

  :deep(.ant-form-item-control-input) {
    min-height: 0;
  }

  :deep(.ant-form-item-explain) {
    margin-top: 4px;
    font-size: 12px;
  }

  :deep(.ant-form-item-explain-error) {
    color: #e5484d;
  }
}

.field-label {
  display: block;
  margin-bottom: 7px;
  color: #435675;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0.02em;
}

.login-field {
  :deep(.ant-input) {
    height: 44px;
    padding: 0 14px;
    border: 1px solid #dbe5f4;
    border-radius: 10px;
    background: #f8fbff;
    color: #0d1b36;
    font-size: 14px;
    box-shadow: none;
    transition: border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;

    &::placeholder {
      color: #9dabc1;
    }

    &:hover {
      border-color: #9fb9ff;
      background: #fff;
    }

    &:focus,
    &.ant-input-focused {
      border-color: #245bff;
      background: #fff;
      box-shadow: 0 0 0 4px rgba(36, 91, 255, 0.1);
    }
  }

  :deep(.ant-input-affix-wrapper) {
    min-height: 44px;
    padding: 0 12px 0 14px;
    border: 1px solid #dbe5f4;
    border-radius: 10px;
    background: #f8fbff;
    box-shadow: none;
    transition: border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;

    &:hover {
      border-color: #9fb9ff;
      background: #fff;
    }

    &.ant-input-affix-wrapper-focused,
    &:focus-within {
      border-color: #245bff;
      background: #fff;
      box-shadow: 0 0 0 4px rgba(36, 91, 255, 0.1);
    }

    input.ant-input {
      height: 42px;
      padding: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
    }
  }

  :deep(.ant-input-password-icon) {
    color: #8c9bb3;
    transition: color 0.2s ease;

    &:hover {
      color: #245bff;
    }
  }
}

.login-field.ant-form-item-has-error {
  :deep(.ant-input),
  :deep(.ant-input-affix-wrapper) {
    border-color: #e5484d;
  }
}

.forgot-row {
  display: flex;
  justify-content: flex-end;
  margin: -2px 0 18px;
  color: #3f6fd8;
  font-size: 12px;
  line-height: 1.5;

  span {
    cursor: default;
  }
}

.captcha-form-item {
  margin-bottom: 16px;
}

.captcha-row {
  display: flex;
  align-items: center;
  gap: 10px;

  :deep(.ant-input) {
    flex: 1;
    min-width: 0;
  }
}

.captcha-image-button {
  display: flex;
  flex: 0 0 112px;
  align-items: center;
  justify-content: center;
  width: 112px;
  height: 44px;
  padding: 0;
  overflow: hidden;
  border: 1px solid #c9d9f5;
  border-radius: 10px;
  background:
    repeating-linear-gradient(-30deg, transparent 0 8px, rgba(36, 91, 255, 0.1) 8px 9px),
    linear-gradient(135deg, #eef4ff, #e2edff);
  cursor: pointer;
  transition: border-color 0.2s ease;

  &:hover {
    border-color: #8fb0ff;
  }

  &:disabled {
    cursor: wait;
  }
}

.captcha-image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.captcha-placeholder {
  color: #7386a3;
  font-size: 11px;
}

.captcha-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 22px;
  margin-top: 4px;
}

.captcha-hint,
.captcha-error {
  font-size: 11px;
  line-height: 20px;
}

.captcha-hint {
  color: #8a99b0;
}

.captcha-error {
  color: #e5484d;
}

.captcha-refresh.ant-btn-link {
  height: 22px;
  padding: 0;
  color: #3568e8;
  font-size: 11px;
  white-space: nowrap;

  &:hover {
    color: #1a4ceb;
  }
}

.submit-item {
  margin-bottom: 0 !important;
}

.login-button.ant-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 48px;
  border: 0 !important;
  border-radius: 10px;
  background: #245bff !important;
  color: #fff !important;
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
  box-shadow:
    0 14px 28px -14px rgba(36, 91, 255, 0.75),
    inset 0 1px 0 rgba(255, 255, 255, 0.2);
  transition: background 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;

  &:hover,
  &:focus {
    background: #1a4ceb !important;
    color: #fff !important;
    transform: translateY(-1px);
    box-shadow: 0 18px 32px -14px rgba(36, 91, 255, 0.85);
  }

  &:active {
    transform: translateY(0);
  }

  &:disabled,
  &.ant-btn-disabled {
    background: #b9c8f4 !important;
    color: #fff !important;
    box-shadow: none;
    transform: none;
  }

  :deep(.ant-btn-loading-icon) {
    color: #fff;
  }
}

.submit-arrow {
  font-size: 14px;
  transition: transform 0.2s ease;
}

.login-button:hover .submit-arrow {
  transform: translateX(3px);
}

.lock-hint {
  margin-top: 14px;
  color: #e5484d;
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
}

.lock-hint-sub {
  margin-top: 4px;
  color: #8a99b0;
  font-size: 11px;
}

.security-hint {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: 18px 0 0;
  color: #8a99b0;
  font-size: 11px;
  line-height: 1.5;

  svg {
    flex: 0 0 auto;
    width: 13px;
    height: 13px;
    color: #5b8cff;
  }
}

.login-credit {
  position: absolute;
  right: 0;
  bottom: 4px;
  left: 0;
  color: #93a3bb;
  font-family: "SFMono-Regular", Consolas, monospace;
  font-size: 9.5px;
  letter-spacing: 0.08em;
  text-align: center;
}

@media (max-width: 1080px) {
  .login-main {
    gap: 36px;
  }

  .login-hero h1 {
    font-size: clamp(38px, 4.6vw, 58px);
  }

  .login-card {
    padding: 26px 26px 22px;
  }

  .login-watermark {
    display: none;
  }
}

@media (max-width: 880px) {
  .login-shell {
    padding: 0 20px;
  }

  .login-topbar {
    padding: 18px 0 8px;
  }

  .login-main {
    grid-template-columns: 1fr;
    gap: 26px;
    padding: 16px 0 28px;
  }

  .login-left {
    gap: 18px;
    padding: 4px 0 0;
  }

  .login-hero {
    margin: 0;

    h1 {
      font-size: clamp(28px, 7.6vw, 42px);
    }
  }

  .hero-kicker {
    margin-bottom: 14px;
    font-size: 10px;
  }

  .hero-desc {
    max-width: none;
    margin-top: 16px;
    font-size: 13.5px;
    line-height: 1.8;
  }

  .loop-wrap {
    margin-top: 20px;
  }

  .loop-head {
    gap: 6px;
    font-size: 9px;
    letter-spacing: 0.1em;

    &::after {
      width: 20px;
    }
  }

  .loop-row {
    margin-top: 10px;
    padding-top: 12px;
  }

  .loop-item {
    padding: 0 4px;

    i {
      margin-bottom: 4px;
      font-size: 8px;
    }

    b {
      font-size: clamp(9.5px, 2.7vw, 10.5px);
    }

    span {
      margin-top: 2px;
      font-size: 9.5px;
    }
  }

  .hero-foot {
    display: none;
  }

  .login-right {
    padding: 0;
  }

  .login-card {
    max-width: 436px;
    padding: 24px 22px 20px;
  }

  .login-credit {
    position: static;
    margin-top: 18px;
  }
}

@media (max-width: 560px) {
  .top-note {
    display: none;
  }
}
</style>
