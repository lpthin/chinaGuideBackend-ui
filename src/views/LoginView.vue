<template>
  <div class="login-container">
    <UiAmbient fixed />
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
        <section class="login-card" aria-label="登录">
          <div class="card-head">
            <span class="card-kicker">WELCOME BACK</span>
            <h2>欢迎回来</h2>
            <p class="card-sub">企业官网 AI 内容增长工作台，登录后继续创作、审核与发布。</p>
          </div>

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

            <div class="login-options">
              <label class="remember-check">
                <input v-model="rememberMe" type="checkbox" />
                <span>记住我</span>
              </label>
              <span class="forgot-hint">忘记密码？请联系平台管理员</span>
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
        </section>
        <p class="login-credit">© 2026 内容管理工作台 · 企业官网智能内容平台</p>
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
import { UiAmbient } from '../components/ui'

interface LoginErrorMeta {
  captchaRequired?: boolean
  retryAfterSeconds?: number
}

const REMEMBER_KEY = 'login_remember_username'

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
  position: relative;
  min-height: 100vh;
  overflow: hidden;
  color: var(--ui-label, #1d1d1f);
  font-family: var(--ui-font-family, inherit);
  font-size: var(--ui-font-body, 13px);
  line-height: 1.45;
  background: var(--ui-page-bg, #f1f4fa);
}

.login-shell {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1280px;
  min-height: 100vh;
  margin: 0 auto;
  padding: 0 clamp(20px, 4vw, 48px);
}

.login-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 22px 0 8px;
}

.login-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.brand-mark {
  display: block;
  flex: 0 0 36px;
  width: 36px;
  height: 36px;
  overflow: hidden;
  border-radius: 10px;
  box-shadow: 0 8px 18px -10px rgba(0, 113, 236, 0.6), 0 1px 2px rgba(12, 26, 52, 0.12);

  svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .brand-grad-start {
    stop-color: var(--ui-accent, #0071ec);
  }

  .brand-grad-end {
    stop-color: var(--ui-accent-pressed, #005fc9);
  }

  .brand-line {
    stroke: var(--ui-surface, #ffffff);
  }
}

.brand-copy {
  strong {
    display: block;
    color: var(--ui-label, #1d1d1f);
    font-size: 14px;
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: 0.02em;
  }

  span {
    display: block;
    margin-top: 3px;
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
    font-family: 'SFMono-Regular', Consolas, monospace;
    font-size: 9px;
    letter-spacing: 0.16em;
  }
}

.top-note {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 7px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);

  i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--ui-accent, #0071ec);
    box-shadow: 0 0 0 3px var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
  }
}

.login-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding: 24px 0 28px;
}

/* 纯白登录卡：内容层不套玻璃，16px 圆角、360px 宽 */
.login-card {
  width: min(360px, 100%);
  padding: 26px 28px 20px;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-card, 16px);
  box-shadow: var(--ui-shadow-card);
}

.card-head {
  margin-bottom: 20px;
}

.card-kicker {
  display: block;
  margin-bottom: 7px;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-family: 'SFMono-Regular', Consolas, monospace;
  font-size: 9.5px;
  letter-spacing: 0.16em;
}

.card-head h2 {
  margin: 0;
  color: var(--ui-label, #1d1d1f);
  font-size: var(--ui-font-page-title, 24px);
  font-weight: var(--ui-font-page-title-weight, 700);
  line-height: var(--ui-font-page-title-line, 28px);
  letter-spacing: -0.03em;
}

.card-sub {
  margin: 6px 0 0;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.55;
}

.login-form {
  :deep(.ant-form-item) {
    margin-bottom: 14px;
  }

  :deep(.ant-form-item-control-input) {
    min-height: 0;
  }

  :deep(.ant-form-item-explain) {
    margin-top: 4px;
    font-size: 11.5px;
  }

  :deep(.ant-form-item-explain-error) {
    color: var(--ui-danger-text, #d70015);
  }
}

.field-label {
  display: block;
  margin-bottom: 6px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-micro, 11.5px);
  font-weight: 600;
  line-height: 1.2;
}

.login-field {
  :deep(.ant-input) {
    height: 40px;
    padding: 0 12px;
    color: var(--ui-label, #1d1d1f);
    font-size: var(--ui-font-body, 13px);
    background: var(--ui-surface-subtle, #f7f8fb);
    border: 1px solid var(--ui-control-border, rgba(60, 60, 67, 0.16));
    border-radius: var(--ui-radius-field, 9px);
    box-shadow: none;
    transition:
      border-color var(--ui-dur-fast, 0.16s) ease,
      box-shadow var(--ui-dur-fast, 0.16s) ease,
      background var(--ui-dur-fast, 0.16s) ease;

    &::placeholder {
      color: var(--ui-placeholder, rgba(60, 60, 67, 0.62));
    }

    &:hover {
      border-color: var(--ui-accent, #0071ec);
    }

    &:focus,
    &.ant-input-focused {
      background: var(--ui-control-bg, #ffffff);
      border-color: var(--ui-accent, #0071ec);
      box-shadow: var(--ui-shadow-focus);
    }
  }

  :deep(.ant-input-affix-wrapper) {
    min-height: 40px;
    padding: 0 11px 0 12px;
    background: var(--ui-surface-subtle, #f7f8fb);
    border: 1px solid var(--ui-control-border, rgba(60, 60, 67, 0.16));
    border-radius: var(--ui-radius-field, 9px);
    box-shadow: none;
    transition:
      border-color var(--ui-dur-fast, 0.16s) ease,
      box-shadow var(--ui-dur-fast, 0.16s) ease,
      background var(--ui-dur-fast, 0.16s) ease;

    &:hover {
      border-color: var(--ui-accent, #0071ec);
    }

    &.ant-input-affix-wrapper-focused,
    &:focus-within {
      background: var(--ui-control-bg, #ffffff);
      border-color: var(--ui-accent, #0071ec);
      box-shadow: var(--ui-shadow-focus);
    }

    input.ant-input {
      height: 38px;
      padding: 0;
      background: transparent;
      border: 0;
      border-radius: 0;
      box-shadow: none;
    }
  }

  :deep(.ant-input-password-icon) {
    color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
    transition: color var(--ui-dur-fast, 0.16s) ease;

    &:hover {
      color: var(--ui-accent, #0071ec);
    }
  }
}

/* 错误输入框轻微脉冲（就近提示 + 动效反馈） */
.login-field.ant-form-item-has-error {
  :deep(.ant-input),
  :deep(.ant-input-affix-wrapper) {
    border-color: var(--ui-danger-text, #d70015);
    animation: login-field-pulse 0.42s var(--ui-ease-spring, cubic-bezier(0.32, 0.72, 0, 1));
  }
}

@keyframes login-field-pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(215, 0, 21, 0.28);
  }

  100% {
    box-shadow: 0 0 0 7px rgba(215, 0, 21, 0);
  }
}

.login-options {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: -2px 0 16px;
}

.remember-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.4;
  cursor: pointer;
  user-select: none;

  input {
    width: 14px;
    height: 14px;
    margin: 0;
    accent-color: var(--ui-accent, #0071ec);
    cursor: pointer;
  }

  &:hover {
    color: var(--ui-label, #1d1d1f);
  }
}

.forgot-hint {
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-size: 11.5px;
  line-height: 1.4;
  white-space: nowrap;
}

.captcha-form-item {
  margin-bottom: 14px;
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
  height: 40px;
  padding: 0;
  overflow: hidden;
  background:
    repeating-linear-gradient(-30deg, transparent 0 8px, var(--ui-accent-soft) 8px 9px),
    var(--ui-surface-subtle);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-field, 9px);
  cursor: pointer;
  transition: border-color var(--ui-dur-fast) ease;

  &:hover {
    border-color: var(--ui-accent);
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
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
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
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
}

.captcha-error {
  color: var(--ui-danger-text, #d70015);
}

.captcha-refresh.ant-btn-link {
  height: 22px;
  padding: 0;
  color: var(--ui-accent-text, #0062ce);
  font-size: 11px;
  white-space: nowrap;

  &:hover {
    color: var(--ui-accent, #0071ec);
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
  height: 40px;
  color: #ffffff !important;
  font-size: var(--ui-font-body, 13px);
  font-weight: 600;
  letter-spacing: 0.04em;
  background: var(--ui-accent-fill, #0071ec) !important;
  border: 0 !important;
  border-radius: var(--ui-radius-btn, 7px);
  box-shadow: 0 8px 18px -10px rgba(0, 113, 236, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.2);
  transition:
    background var(--ui-dur-fast, 0.16s) ease,
    transform var(--ui-dur-press, 0.12s) var(--ui-ease-press, cubic-bezier(0.2, 0.8, 0.2, 1)),
    box-shadow var(--ui-dur-fast, 0.16s) ease;

  &:hover,
  &:focus {
    color: #ffffff !important;
    background: var(--ui-accent-hover, #0068dc) !important;
  }

  &:active {
    background: var(--ui-accent-pressed, #005fc9) !important;
    transform: scale(0.985);
  }

  &:disabled,
  &.ant-btn-disabled {
    color: #ffffff !important;
    background: var(--ui-accent-fill, #0071ec) !important;
    box-shadow: none;
    opacity: 0.55;
    transform: none;
  }

  :deep(.ant-btn-loading-icon) {
    color: #ffffff;
  }
}

.submit-arrow {
  font-size: 13px;
  transition: transform var(--ui-dur-fast, 0.16s) ease;
}

.login-button:hover .submit-arrow {
  transform: translateX(3px);
}

.lock-hint {
  margin-top: 12px;
  color: var(--ui-danger-text, #d70015);
  font-size: var(--ui-font-caption, 12.5px);
  line-height: 1.6;
  text-align: center;
}

.lock-hint-sub {
  margin-top: 4px;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-size: 11px;
}

.security-hint {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: 16px 0 0;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-size: 11px;
  line-height: 1.5;

  svg {
    flex: 0 0 auto;
    width: 13px;
    height: 13px;
    color: var(--ui-accent, #0071ec);
  }
}

.login-credit {
  margin: 0;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-size: 11px;
  letter-spacing: 0.04em;
  text-align: center;
}

@media (max-width: 640px) {
  .login-topbar {
    padding: 16px 0 4px;
  }

  .top-note {
    display: none;
  }

  .login-main {
    padding: 16px 0 22px;
  }

  .login-card {
    padding: 22px 20px 18px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .login-field.ant-form-item-has-error :deep(.ant-input),
  .login-field.ant-form-item-has-error :deep(.ant-input-affix-wrapper) {
    animation: none;
  }

  .submit-arrow,
  .login-button.ant-btn {
    transition: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .login-card {
    background: var(--ui-surface, #ffffff);
  }
}
</style>
