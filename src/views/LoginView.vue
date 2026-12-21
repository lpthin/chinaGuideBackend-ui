<template>
  <div class="login-container">
    <div class="login-wrapper">
      <div class="login-header">
        <div class="logo">
          <component :is="RobotOutlined" class="logo-icon" />
        </div>
        <h1 class="title">{{ APP_NAME }}</h1>
        <p class="subtitle">登录您的账户以继续</p>
      </div>

      <a-form
        ref="formRef"
        :model="formState"
        :rules="rules"
        layout="vertical"
        class="login-form"
        @finish="handleLogin"
      >
        <a-form-item name="username">
          <a-input
            v-model:value="formState.username"
            placeholder="用户名"
            size="large"
            autocomplete="username"
          >
            <template #prefix>
              <UserOutlined />
            </template>
          </a-input>
        </a-form-item>

        <a-form-item name="password">
          <a-input-password
            v-model:value="formState.password"
            placeholder="密码"
            size="large"
            autocomplete="current-password"
          >
            <template #prefix>
              <LockOutlined />
            </template>
          </a-input-password>
        </a-form-item>

        <!-- 登录风控触发后才出现的图形验证码：点击图片或「换一张」刷新 -->
        <a-form-item v-if="captchaRequired" name="captchaCode" class="captcha-form-item">
          <div class="captcha-row">
            <a-input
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
            <a-button type="link" size="small" :disabled="captchaLoading" @click="refreshCaptcha">
              看不清？换一张
            </a-button>
          </div>
        </a-form-item>

        <a-form-item>
          <a-space class="form-options" :size="16">
            <span class="form-hint">忘记密码请联系平台管理员在「用户管理」里重置</span>
          </a-space>
        </a-form-item>

        <a-form-item>
          <a-button
            type="primary"
            html-type="submit"
            size="large"
            block
            :loading="loading"
            :disabled="lockSeconds > 0"
            class="login-button"
          >
            {{ buttonText }}
          </a-button>
        </a-form-item>

        <div v-if="lockSeconds > 0" class="lock-hint" role="alert">
          登录尝试过于频繁，请 {{ formattedLock }} 后再试
          <div class="lock-hint-sub">如账号被锁定请联系平台管理员解锁</div>
        </div>
      </a-form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, nextTick, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import {
  RobotOutlined,
  UserOutlined,
  LockOutlined,
} from '@ant-design/icons-vue'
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
  return '登录'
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
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  /* 与工作台同一支底色：登录页是同一产品的第一屏，不该是另一套紫蓝渐变（Spec-UI-1 §3.2） */
  background: var(--admin-page-bg);
  padding: 20px;
}

.login-wrapper {
  width: 100%;
  max-width: 440px;
  background: var(--admin-surface);
  border-radius: var(--admin-radius-card);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);
  padding: 48px 40px;
}

.login-header {
  text-align: center;
  margin-bottom: 40px;

  .logo {
    margin-bottom: 16px;

    .logo-icon {
      font-size: 56px;
      color: var(--admin-primary);
    }
  }

  .title {
    font-size: var(--admin-font-size-display-lg);
    font-weight: 600;
    color: var(--admin-text-primary);
    margin: 0 0 8px 0;
  }

  .subtitle {
    font-size: var(--admin-font-size-body);
    color: var(--admin-text-secondary);
    margin: 0;
  }
}

.login-form {
  .form-options {
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
}

.login-button {
  height: 48px;
  font-size: var(--admin-font-size-title);
  font-weight: 500;
}

.form-hint {
  font-size: var(--admin-font-size-body);
  color: var(--admin-text-secondary);
}

.captcha-form-item {
  margin-bottom: 16px;
}

.captcha-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.captcha-image-button {
  flex: 0 0 120px;
  width: 120px;
  height: 40px;
  padding: 0;
  border: 1px solid var(--admin-border-color, #d9d9d9);
  border-radius: 6px;
  background: var(--admin-surface, #fff);
  cursor: pointer;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;

  &:disabled {
    cursor: wait;
  }
}

.captcha-image {
  width: 100%;
  height: 100%;
  display: block;
}

.captcha-placeholder {
  font-size: 12px;
  color: var(--admin-text-secondary, #999);
}

.captcha-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 24px;
  margin-top: 4px;
}

.captcha-hint,
.captcha-error {
  font-size: 12px;
  line-height: 20px;
}

.captcha-hint {
  color: var(--admin-text-secondary);
}

.captcha-error {
  color: #ff4d4f;
}

.lock-hint {
  margin-top: -8px;
  text-align: center;
  font-size: var(--admin-font-size-body);
  color: #ff4d4f;
}

.lock-hint-sub {
  margin-top: 4px;
  font-size: 12px;
  color: var(--admin-text-secondary, #8c8c8c);
}
</style>
