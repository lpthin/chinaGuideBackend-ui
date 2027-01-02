<template>
  <div class="login-container">
    <div class="login-meteors" aria-hidden="true">
      <i></i>
      <i></i>
      <i></i>
      <i></i>
    </div>
    <div class="login-watermark" aria-hidden="true">
      <svg viewBox="0 0 420 420" fill="none">
        <rect class="wm-card" x="86" y="82" width="170" height="258" rx="28" stroke-width="3" />
        <path class="wm-line" d="M124 166h94M124 208h94M124 250h58" stroke-width="4" stroke-linecap="round" />
        <path
          class="wm-star"
          d="M332 48c8.5 37 24 52.5 61 61-37 8.5-52.5 24-61 61-8.5-37-24-52.5-61-61 37-8.5 52.5-24 61-61Z"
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
                  <stop class="brand-grad-start" />
                  <stop class="brand-grad-end" offset="1" />
                </linearGradient>
              </defs>
              <rect width="40" height="40" rx="11" fill="url(#loginBrandGrad)" />
              <rect x="0.6" y="0.6" width="38.8" height="38.8" rx="10.4" stroke="rgba(255, 255, 255, 0.24)" stroke-width="1.2" />
              <rect x="9.2" y="9.4" width="14.2" height="21.4" rx="3.2" fill="#fff" />
              <path class="brand-line" d="M12.8 15.6h7M12.8 19.7h7M12.8 23.8h4.2" stroke-width="1.8" stroke-linecap="round" />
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
              也让品牌在 AI 时代获得更多曝光与推荐。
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
                <label class="remember-check">
                  <input v-model="rememberMe" type="checkbox" />
                  <span>记住我</span>
                </label>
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
import message from 'ant-design-vue/es/message'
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

const REMEMBER_KEY = 'login_remember_username'

function readRememberedUsername(): string {
  try {
    return localStorage.getItem(REMEMBER_KEY) || ''
  } catch {
    return ''
  }
}

const rememberedUsername = readRememberedUsername()
const rememberMe = ref(Boolean(rememberedUsername))

const formState = reactive<LoginRequest>({
  username: rememberedUsername,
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

function rememberUsername() {
  try {
    if (rememberMe.value) {
      localStorage.setItem(REMEMBER_KEY, formState.username)
    } else {
      localStorage.removeItem(REMEMBER_KEY)
    }
  } catch {
    // 存储不可用时忽略，登录流程不受影响
  }
}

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
      const me = await authStore.fetchCurrentUser(true)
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

    rememberUsername()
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
  --login-primary: var(--admin-primary, #245bff);
  --login-primary-2: var(--admin-primary-2, #4d7bff);
  --login-primary-soft: var(--admin-primary-soft, #eef3ff);
  --login-primary-line: var(--admin-primary-line, #dbe5ff);
  --login-primary-glow: var(--admin-primary-glow, rgba(36, 91, 255, 0.32));
  --login-text: var(--admin-text-primary, #111e34);
  --login-text-2: var(--admin-text-secondary, #55627a);
  --login-text-3: var(--admin-text-muted, #8b98ad);
  --login-border: var(--admin-border-soft, #e4e9f2);
  --login-surface: var(--admin-surface, #ffffff);
  --login-surface-subtle: var(--admin-surface-subtle, #f5f8fd);
  --login-danger: var(--admin-danger-text, #e5484d);
  --login-link: var(--login-primary);
  --login-link-hover: var(--login-primary-2);
  --login-page-glow-core: #ffffff;
  --login-page-glow: rgba(255, 255, 255, 0.72);
  --login-page-top: #f9fbff;
  --login-page-bottom: #f4f8ff;
  --login-grid: rgba(36, 91, 255, 0.055);
  --login-wm-fill: rgba(36, 91, 255, 0.035);
  --login-wm-stroke: rgba(36, 91, 255, 0.13);
  --login-wm-line: rgba(36, 91, 255, 0.14);
  --login-wm-star-fill: rgba(36, 91, 255, 0.05);
  --login-wm-star-stroke: rgba(36, 91, 255, 0.15);
  --login-brand-1: #2f68ff;
  --login-brand-2: #1844e6;
  --login-brand-line: #245bff;
  --login-brand-shadow: rgba(24, 68, 230, 0.7);
  --login-card-bg: rgba(255, 255, 255, 0.93);
  --login-card-border: rgba(36, 91, 255, 0.16);
  --login-card-shadow: rgba(16, 44, 104, 0.4);
  --login-card-inset: rgba(255, 255, 255, 0.9);
  --login-input-bg: #f8fbff;
  --login-input-border: #dbe5f4;
  --login-input-hover-border: #9fb9ff;
  --login-input-focus-bg: #ffffff;
  --login-input-placeholder: #9dabc1;
  --login-focus-ring: rgba(36, 91, 255, 0.1);
  --login-captcha-bg-1: #eef4ff;
  --login-captcha-bg-2: #e2edff;
  --login-captcha-border: #c9d9f5;
  --login-captcha-stripe: rgba(36, 91, 255, 0.1);
  --login-captcha-hover: #8fb0ff;
  --login-btn-bg: #245bff;
  --login-btn-hover: #1a4ceb;
  --login-btn-disabled: #b9c8f4;
  --login-btn-shadow: rgba(36, 91, 255, 0.75);
  --login-btn-shadow-hover: rgba(36, 91, 255, 0.85);
  --login-line-strong: rgba(36, 91, 255, 0.18);
  --login-line-soft: rgba(36, 91, 255, 0.14);
  --login-kicker-line: rgba(36, 91, 255, 0.45);
  --login-loop-line: rgba(36, 91, 255, 0.35);
  --login-security-icon: #5b8cff;
  --login-dot-ring: rgba(36, 91, 255, 0.12);
  --login-meteor: rgba(36, 91, 255, 0.7);
  --login-meteor-glow: rgba(36, 91, 255, 0.45);

  position: relative;
  display: flex;
  min-height: 100vh;
  overflow: hidden;
  color: var(--login-text);
  font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Source Han Sans SC", sans-serif;
  background:
    radial-gradient(circle at 50% 36%, var(--login-page-glow-core) 0%, var(--login-page-glow) 34%, rgba(255, 255, 255, 0) 64%),
    linear-gradient(180deg, var(--login-page-top) 0%, var(--login-page-bottom) 100%);

  &::before {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    background-image:
      linear-gradient(var(--login-grid) 1px, transparent 1px),
      linear-gradient(90deg, var(--login-grid) 1px, transparent 1px);
    background-size: 56px 56px;
    -webkit-mask-image: radial-gradient(ellipse 82% 78% at 50% 48%, #000 22%, transparent 100%);
    mask-image: radial-gradient(ellipse 82% 78% at 50% 48%, #000 22%, transparent 100%);
  }
}

/* ── 换肤：登录页只消费系统皮肤令牌，默认（未存储 / frost / ink）沿用霜白浅蓝 ── */
html[data-admin-skin='xuan'] .login-container {
  --login-page-glow-core: #fffdf7;
  --login-page-glow: rgba(255, 253, 247, 0.78);
  --login-page-top: #fbf7ee;
  --login-page-bottom: #f4ecdd;
  --login-grid: rgba(120, 96, 60, 0.06);
  --login-wm-fill: rgba(120, 96, 60, 0.04);
  --login-wm-stroke: rgba(120, 96, 60, 0.14);
  --login-wm-line: rgba(120, 96, 60, 0.16);
  --login-wm-star-fill: rgba(120, 96, 60, 0.05);
  --login-wm-star-stroke: rgba(120, 96, 60, 0.16);
  --login-card-bg: rgba(255, 253, 247, 0.94);
  --login-card-border: rgba(120, 96, 60, 0.2);
  --login-card-shadow: rgba(84, 66, 38, 0.28);
  --login-card-inset: rgba(255, 255, 255, 0.8);
  --login-input-bg: #faf5ea;
  --login-input-border: #e4dac8;
  --login-input-hover-border: #c9b99c;
  --login-input-focus-bg: #fffdf7;
  --login-input-placeholder: #a79c89;
  --login-captcha-bg-1: #faf5ea;
  --login-captcha-bg-2: #f2e9d7;
  --login-captcha-border: #ddcfb8;
  --login-captcha-hover: #c2ac8c;
  --login-captcha-stripe: rgba(120, 96, 60, 0.1);
}

html[data-admin-skin='stone'] .login-container {
  --login-page-glow-core: #ffffff;
  --login-page-glow: rgba(255, 255, 255, 0.8);
  --login-page-top: #f3f6f5;
  --login-page-bottom: #e8eded;
  --login-grid: rgba(40, 70, 68, 0.05);
  --login-wm-fill: rgba(40, 70, 68, 0.035);
  --login-wm-stroke: rgba(40, 70, 68, 0.12);
  --login-wm-line: rgba(40, 70, 68, 0.14);
  --login-wm-star-fill: rgba(40, 70, 68, 0.05);
  --login-wm-star-stroke: rgba(40, 70, 68, 0.14);
  --login-card-bg: rgba(255, 255, 255, 0.94);
  --login-card-border: rgba(40, 70, 68, 0.16);
  --login-card-shadow: rgba(24, 44, 42, 0.3);
  --login-input-bg: #f4f7f6;
  --login-input-border: #d5dedc;
  --login-input-hover-border: #a9bdbb;
  --login-input-focus-bg: #ffffff;
  --login-input-placeholder: #9aa6a3;
  --login-captcha-bg-1: #f2f5f4;
  --login-captcha-bg-2: #e6eceb;
  --login-captcha-border: #cbd6d4;
  --login-captcha-hover: #a3b7b5;
  --login-captcha-stripe: rgba(36, 91, 255, 0.08);
}

html[data-admin-skin='stripe'] .login-container {
  --login-page-glow-core: #ffffff;
  --login-page-glow: rgba(255, 255, 255, 0.85);
  --login-page-top: #f6f9fc;
  --login-page-bottom: #eef2fa;
  --login-grid: rgba(83, 58, 253, 0.05);
  --login-wm-fill: rgba(83, 58, 253, 0.035);
  --login-wm-stroke: rgba(83, 58, 253, 0.13);
  --login-wm-line: rgba(83, 58, 253, 0.14);
  --login-wm-star-fill: rgba(83, 58, 253, 0.05);
  --login-wm-star-stroke: rgba(83, 58, 253, 0.15);
  --login-brand-1: #6f56ff;
  --login-brand-2: #533afd;
  --login-brand-line: #533afd;
  --login-brand-shadow: rgba(83, 58, 253, 0.65);
  --login-card-bg: rgba(255, 255, 255, 0.94);
  --login-card-border: rgba(83, 58, 253, 0.16);
  --login-card-shadow: rgba(10, 37, 64, 0.28);
  --login-input-bg: #f6f9fc;
  --login-input-border: #dbe2ee;
  --login-input-hover-border: #b3a6ff;
  --login-input-focus-bg: #ffffff;
  --login-input-placeholder: #8792a2;
  --login-focus-ring: rgba(83, 58, 253, 0.12);
  --login-captcha-bg-1: #efecff;
  --login-captcha-bg-2: #e4defe;
  --login-captcha-border: #d3c9fb;
  --login-captcha-stripe: rgba(83, 58, 253, 0.1);
  --login-captcha-hover: #a28fff;
  --login-btn-bg: #533afd;
  --login-btn-hover: #6f56ff;
  --login-btn-disabled: #c6bcf8;
  --login-btn-shadow: rgba(83, 58, 253, 0.6);
  --login-btn-shadow-hover: rgba(83, 58, 253, 0.75);
  --login-line-strong: rgba(83, 58, 253, 0.18);
  --login-line-soft: rgba(83, 58, 253, 0.14);
  --login-kicker-line: rgba(83, 58, 253, 0.45);
  --login-loop-line: rgba(83, 58, 253, 0.35);
  --login-security-icon: #7c68ff;
  --login-dot-ring: rgba(83, 58, 253, 0.12);
  --login-meteor: rgba(83, 58, 253, 0.65);
  --login-meteor-glow: rgba(83, 58, 253, 0.45);
}

html[data-admin-skin='linear'] .login-container {
  --login-page-glow-core: rgba(94, 106, 210, 0.16);
  --login-page-glow: rgba(94, 106, 210, 0.06);
  --login-page-top: #010102;
  --login-page-bottom: #0a0b0f;
  --login-grid: rgba(255, 255, 255, 0.035);
  --login-wm-fill: rgba(94, 106, 210, 0.05);
  --login-wm-stroke: rgba(94, 106, 210, 0.18);
  --login-wm-line: rgba(94, 106, 210, 0.2);
  --login-wm-star-fill: rgba(94, 106, 210, 0.07);
  --login-wm-star-stroke: rgba(94, 106, 210, 0.22);
  --login-brand-1: #6e7ae0;
  --login-brand-2: #5e6ad2;
  --login-brand-line: #5e6ad2;
  --login-brand-shadow: rgba(0, 0, 0, 0.55);
  --login-card-bg: rgba(15, 16, 17, 0.92);
  --login-card-border: #23252a;
  --login-card-shadow: rgba(0, 0, 0, 0.6);
  --login-card-inset: rgba(255, 255, 255, 0.06);
  --login-input-bg: #141516;
  --login-input-border: #23252a;
  --login-input-hover-border: #3a3e4a;
  --login-input-focus-bg: #18191a;
  --login-input-placeholder: #62666d;
  --login-focus-ring: rgba(94, 106, 210, 0.18);
  --login-captcha-bg-1: #141516;
  --login-captcha-bg-2: #18191a;
  --login-captcha-border: #2a2d35;
  --login-captcha-stripe: rgba(94, 106, 210, 0.18);
  --login-captcha-hover: #5e6ad2;
  --login-btn-bg: #5e6ad2;
  --login-btn-hover: #6e7ae0;
  --login-btn-disabled: #2b2f4a;
  --login-btn-shadow: rgba(0, 0, 0, 0.45);
  --login-btn-shadow-hover: rgba(94, 106, 210, 0.35);
  --login-line-strong: rgba(255, 255, 255, 0.1);
  --login-line-soft: rgba(255, 255, 255, 0.07);
  --login-kicker-line: rgba(94, 106, 210, 0.6);
  --login-loop-line: rgba(94, 106, 210, 0.5);
  --login-security-icon: #828fff;
  --login-dot-ring: rgba(94, 106, 210, 0.22);
  --login-link: #828fff;
  --login-link-hover: #a3adff;
  --login-meteor: rgba(130, 143, 255, 0.95);
  --login-meteor-glow: rgba(94, 106, 210, 0.75);
}

html[data-admin-skin='notion'] .login-container {
  --login-page-glow-core: #ffffff;
  --login-page-glow: rgba(255, 255, 255, 0.9);
  --login-page-top: #ffffff;
  --login-page-bottom: #faf9f7;
  --login-grid: rgba(86, 69, 212, 0.035);
  --login-wm-fill: rgba(86, 69, 212, 0.03);
  --login-wm-stroke: rgba(86, 69, 212, 0.11);
  --login-wm-line: rgba(86, 69, 212, 0.12);
  --login-wm-star-fill: rgba(86, 69, 212, 0.04);
  --login-wm-star-stroke: rgba(86, 69, 212, 0.13);
  --login-brand-1: #6a5ae0;
  --login-brand-2: #5645d4;
  --login-brand-line: #5645d4;
  --login-brand-shadow: rgba(86, 69, 212, 0.55);
  --login-card-bg: rgba(255, 255, 255, 0.96);
  --login-card-border: #e5e3df;
  --login-card-shadow: rgba(15, 15, 15, 0.1);
  --login-card-inset: rgba(255, 255, 255, 0.9);
  --login-input-bg: #fafaf9;
  --login-input-border: #e5e3df;
  --login-input-hover-border: #c9c2ec;
  --login-input-focus-bg: #ffffff;
  --login-input-placeholder: #a4a097;
  --login-focus-ring: rgba(86, 69, 212, 0.12);
  --login-captcha-bg-1: #f4f2fc;
  --login-captcha-bg-2: #ece8fa;
  --login-captcha-border: #ddd6f5;
  --login-captcha-stripe: rgba(86, 69, 212, 0.09);
  --login-captcha-hover: #a99eea;
  --login-btn-bg: #5645d4;
  --login-btn-hover: #6a5ae0;
  --login-btn-disabled: #c9c1ee;
  --login-btn-shadow: rgba(86, 69, 212, 0.5);
  --login-btn-shadow-hover: rgba(86, 69, 212, 0.65);
  --login-line-strong: rgba(86, 69, 212, 0.16);
  --login-line-soft: rgba(86, 69, 212, 0.12);
  --login-kicker-line: rgba(86, 69, 212, 0.4);
  --login-loop-line: rgba(86, 69, 212, 0.3);
  --login-security-icon: #7a5af8;
  --login-dot-ring: rgba(86, 69, 212, 0.12);
  --login-meteor: rgba(86, 69, 212, 0.65);
  --login-meteor-glow: rgba(86, 69, 212, 0.4);
}

.login-meteors {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;

  i {
    position: absolute;
    top: var(--meteor-top, 12%);
    left: var(--meteor-left, 72%);
    width: clamp(88px, 9vw, 150px);
    height: 1.5px;
    border-radius: 999px;
    background: linear-gradient(
      90deg,
      var(--login-meteor) 0%,
      var(--login-meteor) 6%,
      var(--login-meteor-glow) 22%,
      transparent 100%
    );
    filter: drop-shadow(0 0 5px var(--login-meteor-glow));
    opacity: 0;
    transform: rotate(-32deg);
    transform-origin: left center;
    animation: login-meteor-fall var(--meteor-cycle, 19s) linear infinite;
    animation-delay: var(--meteor-delay, 0s);

    /* 尾流：靠近流星头部较宽，向尾端收尖并渐隐 */
    &::after {
      content: "";
      position: absolute;
      top: 50%;
      left: 0;
      width: 100%;
      height: 6px;
      background: linear-gradient(90deg, var(--login-meteor-glow) 0%, transparent 100%);
      clip-path: polygon(0 0, 100% 50%, 0 100%);
      filter: blur(1.5px);
      opacity: 0.9;
      transform: translateY(-50%);
    }

    /* 流星头：亮点 + 光晕 */
    &::before {
      content: "";
      position: absolute;
      z-index: 1;
      top: 50%;
      left: -1.5px;
      width: 3.5px;
      height: 3.5px;
      border-radius: 50%;
      background: var(--login-meteor);
      box-shadow:
        0 0 1.5px 0.5px #fff,
        0 0 7px 2px var(--login-meteor-glow);
      transform: translateY(-50%);
    }
  }

  i:nth-child(1) {
    --meteor-top: 9%;
    --meteor-left: 76%;
    --meteor-cycle: 19s;
    --meteor-delay: 3s;
  }

  i:nth-child(2) {
    --meteor-top: 4%;
    --meteor-left: 44%;
    --meteor-cycle: 27s;
    --meteor-delay: 11s;
  }

  i:nth-child(3) {
    --meteor-top: 26%;
    --meteor-left: 88%;
    --meteor-cycle: 23s;
    --meteor-delay: 17s;
  }

  i:nth-child(4) {
    --meteor-top: 15%;
    --meteor-left: 58%;
    --meteor-cycle: 31s;
    --meteor-delay: 24s;
  }
}

@keyframes login-meteor-fall {
  0% {
    opacity: 0;
    transform: rotate(-32deg) translate3d(0, 0, 0);
  }
  0.8% {
    opacity: 1;
  }
  5.2% {
    opacity: 1;
  }
  8% {
    opacity: 0;
    transform: rotate(-32deg) translate3d(-520px, 0, 0);
  }
  100% {
    opacity: 0;
    transform: rotate(-32deg) translate3d(-520px, 0, 0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .login-meteors {
    display: none;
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

  .wm-card {
    fill: var(--login-wm-fill);
    stroke: var(--login-wm-stroke);
  }

  .wm-line {
    stroke: var(--login-wm-line);
  }

  .wm-star {
    fill: var(--login-wm-star-fill);
    stroke: var(--login-wm-star-stroke);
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
    0 9px 18px -9px var(--login-brand-shadow),
    0 1px 2px rgba(12, 26, 52, 0.12);

  svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .brand-grad-start {
    stop-color: var(--login-brand-1);
  }

  .brand-grad-end {
    stop-color: var(--login-brand-2);
  }

  .brand-line {
    stroke: var(--login-brand-line);
  }
}

.brand-copy {
  strong {
    display: block;
    color: var(--login-text);
    font-size: 14px;
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: 0.02em;
  }

  span {
    display: block;
    margin-top: 3px;
    color: var(--login-text-3);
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
  color: var(--login-text-3);
  font-family: "SFMono-Regular", Consolas, monospace;
  font-size: 10px;
  letter-spacing: 0.1em;

  i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--login-primary);
    box-shadow: 0 0 0 3px var(--login-dot-ring);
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
    color: var(--login-text);
    font-size: clamp(36px, 3.9vw, 54px);
    font-weight: 700;
    line-height: 1.18;
    letter-spacing: -0.03em;

    em {
      color: var(--login-primary);
      font-style: normal;
      white-space: nowrap;
    }
  }

  .hero-lead {
    display: block;
    margin-bottom: 8px;
    color: var(--login-primary);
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
  color: var(--login-primary);
  font-family: "SFMono-Regular", Consolas, monospace;
  font-size: 11px;
  letter-spacing: 0.16em;

  &::before {
    content: "";
    width: 28px;
    height: 1px;
    background: var(--login-kicker-line);
  }
}

.hero-desc {
  max-width: 430px;
  margin: 26px 0 0;
  color: var(--login-text-2);
  font-size: 15px;
  line-height: 1.9;
  letter-spacing: 0.02em;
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
  color: var(--login-primary);
  font-family: "SFMono-Regular", Consolas, monospace;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.12em;

  &::after {
    content: "";
    width: 28px;
    height: 1px;
    background: var(--login-loop-line);
  }
}

.loop-row {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  margin-top: 12px;
  padding-top: 14px;
  border-top: 1px solid var(--login-line-strong);
}

.loop-item {
  padding: 0 12px;
  border-left: 1px solid var(--login-line-soft);

  &:first-child {
    padding-left: 0;
    border-left: none;
  }

  i {
    display: block;
    margin-bottom: 5px;
    color: var(--login-primary);
    font-family: "SFMono-Regular", Consolas, monospace;
    font-size: 9px;
    font-style: normal;
    letter-spacing: 0.12em;
    opacity: 0.75;
  }

  b {
    display: block;
    color: var(--login-text);
    font-size: 12.5px;
    font-weight: 650;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }

  span {
    display: block;
    margin-top: 3px;
    color: var(--login-text-3);
    font-size: 11px;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }
}

.hero-foot {
  display: flex;
  align-items: center;
  gap: 18px;
  color: var(--login-text-3);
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
    background: var(--login-primary);
    box-shadow: 0 0 0 3px var(--login-dot-ring);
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
  border: 1px solid var(--login-card-border);
  border-radius: 18px;
  background: var(--login-card-bg);
  box-shadow:
    0 30px 70px -36px var(--login-card-shadow),
    inset 0 1px 0 var(--login-card-inset);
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
    border-top: 2px solid var(--login-primary);
    border-left: 2px solid var(--login-primary);
    border-top-left-radius: 18px;
  }

  &::after {
    right: -1px;
    bottom: -1px;
    border-right: 2px solid var(--login-primary);
    border-bottom: 2px solid var(--login-primary);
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
    color: var(--login-text);
    font-size: 24px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
}

.card-code {
  flex: 0 0 auto;
  color: var(--login-text-3);
  font-family: "SFMono-Regular", Consolas, monospace;
  font-size: 9px;
  letter-spacing: 0.14em;
}

.card-sub {
  margin: 6px 0 22px;
  color: var(--login-text-2);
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
    color: var(--login-danger);
  }
}

.field-label {
  display: block;
  margin-bottom: 7px;
  color: var(--login-text-2);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0.02em;
}

.login-field {
  :deep(.ant-input) {
    height: 44px;
    padding: 0 14px;
    border: 1px solid var(--login-input-border);
    border-radius: 10px;
    background: var(--login-input-bg);
    color: var(--login-text);
    font-size: 14px;
    box-shadow: none;
    transition: border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;

    &::placeholder {
      color: var(--login-input-placeholder);
    }

    &:hover {
      border-color: var(--login-input-hover-border);
      background: var(--login-input-focus-bg);
    }

    &:focus,
    &.ant-input-focused {
      border-color: var(--login-primary);
      background: var(--login-input-focus-bg);
      box-shadow: 0 0 0 4px var(--login-focus-ring);
    }
  }

  :deep(.ant-input-affix-wrapper) {
    min-height: 44px;
    padding: 0 12px 0 14px;
    border: 1px solid var(--login-input-border);
    border-radius: 10px;
    background: var(--login-input-bg);
    box-shadow: none;
    transition: border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;

    &:hover {
      border-color: var(--login-input-hover-border);
      background: var(--login-input-focus-bg);
    }

    &.ant-input-affix-wrapper-focused,
    &:focus-within {
      border-color: var(--login-primary);
      background: var(--login-input-focus-bg);
      box-shadow: 0 0 0 4px var(--login-focus-ring);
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
    color: var(--login-text-3);
    transition: color 0.2s ease;

    &:hover {
      color: var(--login-primary);
    }
  }
}

.login-field.ant-form-item-has-error {
  :deep(.ant-input),
  :deep(.ant-input-affix-wrapper) {
    border-color: var(--login-danger);
  }
}

.forgot-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: -2px 0 18px;
  color: var(--login-link);
  font-size: 12px;
  line-height: 1.5;

  span {
    cursor: default;
  }
}

.remember-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--login-text-3, #8b98ad);
  cursor: pointer;
  user-select: none;

  input {
    width: 14px;
    height: 14px;
    margin: 0;
    accent-color: var(--login-primary);
    cursor: pointer;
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
  border: 1px solid var(--login-captcha-border);
  border-radius: 10px;
  background:
    repeating-linear-gradient(-30deg, transparent 0 8px, var(--login-captcha-stripe) 8px 9px),
    linear-gradient(135deg, var(--login-captcha-bg-1), var(--login-captcha-bg-2));
  cursor: pointer;
  transition: border-color 0.2s ease;

  &:hover {
    border-color: var(--login-captcha-hover);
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
  color: var(--login-text-3);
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
  color: var(--login-text-3);
}

.captcha-error {
  color: var(--login-danger);
}

.captcha-refresh.ant-btn-link {
  height: 22px;
  padding: 0;
  color: var(--login-link);
  font-size: 11px;
  white-space: nowrap;

  &:hover {
    color: var(--login-link-hover);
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
  background: var(--login-btn-bg) !important;
  color: #fff !important;
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
  box-shadow:
    0 14px 28px -14px var(--login-btn-shadow),
    inset 0 1px 0 rgba(255, 255, 255, 0.2);
  transition: background 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;

  &:hover,
  &:focus {
    background: var(--login-btn-hover) !important;
    color: #fff !important;
    transform: translateY(-1px);
    box-shadow: 0 18px 32px -14px var(--login-btn-shadow-hover);
  }

  &:active {
    transform: translateY(0);
  }

  &:disabled,
  &.ant-btn-disabled {
    background: var(--login-btn-disabled) !important;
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
  color: var(--login-danger);
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
}

.lock-hint-sub {
  margin-top: 4px;
  color: var(--login-text-3);
  font-size: 11px;
}

.security-hint {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: 18px 0 0;
  color: var(--login-text-3);
  font-size: 11px;
  line-height: 1.5;

  svg {
    flex: 0 0 auto;
    width: 13px;
    height: 13px;
    color: var(--login-security-icon);
  }
}

.login-credit {
  position: absolute;
  right: 0;
  bottom: 4px;
  left: 0;
  color: var(--login-text-3);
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
