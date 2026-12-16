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
            class="login-button"
          >
            {{ loading ? '登录中...' : '登录' }}
          </a-button>
        </a-form-item>
      </a-form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive } from 'vue'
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

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()

const formRef = ref()
const loading = ref(false)

const formState = reactive<LoginRequest>({
  username: '',
  password: '',
})

const rules = {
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

async function handleLogin() {
  try {
    loading.value = true

    // 调用真实后端登录API
    // 后端返回 { token, userId, username, nickname, tenantId, tenantCode }
    // http拦截器返回 body.data，所以这里拿到的是 { token, userId, ... }
    const resp: any = await authApi.login(formState)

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

    message.success('登录成功！')
    // 401 之后从错误块点「重新登录」进来时回原页；只放行站内路径（SPEC-UI-7 U2）
    router.push(safeInternalPath(route.query.redirect))
    loading.value = false
  } catch (error: any) {
    message.error(error.message || '登录失败，请重试')
    loading.value = false
  }
}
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
</style>
