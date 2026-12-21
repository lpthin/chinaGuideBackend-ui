import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, nextTick } from 'vue'
import { Button, Input, message } from 'ant-design-vue'
import LoginView from '../LoginView.vue'

/**
 * 登录防撞库 P0（Spec §4.6 / §4.7，AC-01~AC-12）前端交互：
 * 1. 首次失败后后端回 LOGIN_FAILED + data.captchaRequired=true → 展开验证码并自动取图，首次请求不带验证码字段；
 * 2. 验证码为空时前端拦截，不发登录请求，表单内提示「请输入验证码」；
 * 3. CAPTCHA_INVALID / CAPTCHA_EXPIRED → 提示后自动换图并聚焦；
 * 4. LOGIN_LOCKED → 展示倒计时、按钮禁用，倒计时结束恢复可点；
 * 5. 验证码通过后登录请求带上 captchaId / captchaCode，成功后跳转。
 *
 * 真 Input / Button（读 DOM 的 disabled、value），a-form 换成只负责派发 finish 的真表单壳，
 * 因为全局 setup 把 a-form 桩成空壳，emit 不出 finish。
 */

const apiMock = vi.hoisted(() => ({
  login: vi.fn(),
  getCaptcha: vi.fn()
}))
vi.mock('../../api', () => ({ authApi: apiMock }))

const routerPush = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPush }),
  useRoute: () => ({ query: {} })
}))

const authMock = vi.hoisted(() => ({
  accessToken: '',
  user: null as any,
  fetchCurrentUser: vi.fn()
}))
vi.mock('../../stores/auth', () => ({ useAuthStore: () => authMock }))

vi.mock('ant-design-vue', async () => {
  const actual = await vi.importActual<Record<string, any>>('ant-design-vue')
  return {
    ...actual,
    message: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
  }
})

const FORM_STUB = defineComponent({
  name: 'AForm',
  emits: ['finish'],
  template: `<form @submit.prevent="$emit('finish')"><slot /></form>`
})
const SLOT_STUB = { template: '<div><slot /></div>' }

function loginFailure(code: string, errMessage: string, data?: Record<string, any>) {
  return Object.assign(new Error(errMessage), { code, data })
}

function mountLogin() {
  return mount(LoginView, {
    attachTo: document.body,
    global: {
      stubs: {
        'a-form': FORM_STUB,
        'a-form-item': SLOT_STUB,
        'a-space': SLOT_STUB,
        'a-input': Input,
        'a-input-password': Input.Password,
        'a-button': Button
      }
    }
  })
}

async function fillCredentials(wrapper: ReturnType<typeof mountLogin>, username = 'alice', password = 'secret1') {
  await wrapper.find('input[placeholder="用户名"]').setValue(username)
  await wrapper.find('input[placeholder="密码"]').setValue(password)
}

async function submitForm(wrapper: ReturnType<typeof mountLogin>) {
  await wrapper.find('form').trigger('submit')
  await flushPromises()
  await nextTick()
}

let captchaSeq = 0

beforeEach(() => {
  captchaSeq = 0
  apiMock.login.mockReset()
  apiMock.getCaptcha.mockReset()
  apiMock.getCaptcha.mockImplementation(async () => {
    captchaSeq += 1
    return {
      captchaId: `cid-${captchaSeq}`,
      imageBase64: `data:image/png;base64,IMG${captchaSeq}`,
      expiresInSeconds: 120
    }
  })
  authMock.accessToken = ''
  authMock.user = null
  authMock.fetchCurrentUser.mockReset()
  authMock.fetchCurrentUser.mockResolvedValue({
    id: 1,
    username: 'alice',
    tenantId: 7,
    tenantCode: 't7',
    tenantName: 'T7'
  })
  routerPush.mockReset()
  ;(message.success as any).mockReset()
  ;(message.error as any).mockReset()
  ;(message.warning as any).mockReset()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('LoginView 登录防撞库交互', () => {
  it('首次失败回 LOGIN_FAILED(captchaRequired=true) 后展开验证码，首次请求不带验证码字段', async () => {
    apiMock.login.mockRejectedValueOnce(
      loginFailure('LOGIN_FAILED', '用户名或密码错误，请完成验证码后重试', { captchaRequired: true })
    )
    const wrapper = mountLogin()
    await fillCredentials(wrapper)
    await submitForm(wrapper)

    expect(apiMock.login).toHaveBeenCalledTimes(1)
    expect(apiMock.login).toHaveBeenCalledWith({ username: 'alice', password: 'secret1' })
    expect(apiMock.getCaptcha).toHaveBeenCalledTimes(1)
    expect(wrapper.find('input[placeholder="验证码"]').exists()).toBe(true)
    const img = wrapper.find('img.captcha-image')
    expect(img.exists()).toBe(true)
    expect(img.attributes('src')).toBe('data:image/png;base64,IMG1')
    expect(message.error).toHaveBeenCalledWith('用户名或密码错误，请完成验证码后重试')
    wrapper.unmount()
  })

  it('验证码为空时前端拦截，不发登录请求，并提示「请输入验证码」', async () => {
    apiMock.login.mockRejectedValueOnce(
      loginFailure('LOGIN_FAILED', '用户名或密码错误，请完成验证码后重试', { captchaRequired: true })
    )
    const wrapper = mountLogin()
    await fillCredentials(wrapper)
    await submitForm(wrapper)
    expect(apiMock.login).toHaveBeenCalledTimes(1)

    await submitForm(wrapper)
    expect(apiMock.login).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.captcha-error').text()).toBe('请输入验证码')
    wrapper.unmount()
  })

  it('CAPTCHA_INVALID 提示后自动换图、清空输入并保持验证码区域', async () => {
    apiMock.login
      .mockRejectedValueOnce(
        loginFailure('LOGIN_FAILED', '用户名或密码错误，请完成验证码后重试', { captchaRequired: true })
      )
      .mockRejectedValueOnce(loginFailure('CAPTCHA_INVALID', '验证码不正确，请重新输入'))
    const wrapper = mountLogin()
    await fillCredentials(wrapper)
    await submitForm(wrapper)
    expect(apiMock.getCaptcha).toHaveBeenCalledTimes(1)

    const captchaInput = wrapper.find('input[placeholder="验证码"]')
    await captchaInput.setValue('zz99')
    await submitForm(wrapper)

    expect(apiMock.login).toHaveBeenLastCalledWith({
      username: 'alice',
      password: 'secret1',
      captchaId: 'cid-1',
      captchaCode: 'zz99'
    })
    expect(apiMock.getCaptcha).toHaveBeenCalledTimes(2)
    expect((wrapper.find('input[placeholder="验证码"]').element as HTMLInputElement).value).toBe('')
    expect(wrapper.find('img.captcha-image').attributes('src')).toBe('data:image/png;base64,IMG2')
    expect(message.error).toHaveBeenLastCalledWith('验证码不正确，请重新输入')
    wrapper.unmount()
  })

  it('CAPTCHA_EXPIRED 提示「验证码已过期，请点击刷新」并自动换图', async () => {
    apiMock.login
      .mockRejectedValueOnce(
        loginFailure('LOGIN_FAILED', '用户名或密码错误，请完成验证码后重试', { captchaRequired: true })
      )
      .mockRejectedValueOnce(loginFailure('CAPTCHA_EXPIRED', '验证码已过期，请点击刷新'))
    const wrapper = mountLogin()
    await fillCredentials(wrapper)
    await submitForm(wrapper)
    await wrapper.find('input[placeholder="验证码"]').setValue('ab12')
    await submitForm(wrapper)

    expect(apiMock.getCaptcha).toHaveBeenCalledTimes(2)
    expect(wrapper.find('img.captcha-image').attributes('src')).toBe('data:image/png;base64,IMG2')
    expect(message.error).toHaveBeenLastCalledWith('验证码已过期，请点击刷新')
    wrapper.unmount()
  })

  it('LOGIN_LOCKED 展示倒计时并禁用按钮，倒计时结束恢复可点', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    apiMock.login.mockRejectedValueOnce(
      loginFailure('LOGIN_LOCKED', '登录尝试过于频繁，请稍后再试', { captchaRequired: false, retryAfterSeconds: 5 })
    )
    const wrapper = mountLogin()
    await fillCredentials(wrapper)
    await submitForm(wrapper)

    const button = wrapper.find('button.login-button')
    expect(button.attributes('disabled')).toBeDefined()
    expect(wrapper.find('.lock-hint').text()).toContain('00:05')
    expect(message.error).toHaveBeenCalledWith('登录尝试过于频繁，请稍后再试')

    // 倒计时期间点击不会发请求
    await submitForm(wrapper)
    expect(apiMock.login).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(5000)
    await nextTick()
    expect(wrapper.find('button.login-button').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('.lock-hint').exists()).toBe(false)
    wrapper.unmount()
  })

  it('验证码通过后携带 captchaId/captchaCode 登录成功并跳转', async () => {
    apiMock.login
      .mockRejectedValueOnce(
        loginFailure('LOGIN_FAILED', '用户名或密码错误，请完成验证码后重试', { captchaRequired: true })
      )
      .mockResolvedValueOnce({ token: 'jwt-token', userId: 1, username: 'alice', tenantId: 7, tenantCode: 't7' })
    const wrapper = mountLogin()
    await fillCredentials(wrapper)
    await submitForm(wrapper)

    expect(wrapper.find('img.captcha-image').attributes('src')).toBe('data:image/png;base64,IMG1')
    await wrapper.find('input[placeholder="验证码"]').setValue('AB12')
    await submitForm(wrapper)

    expect(apiMock.login).toHaveBeenLastCalledWith({
      username: 'alice',
      password: 'secret1',
      captchaId: 'cid-1',
      captchaCode: 'AB12'
    })
    expect(authMock.accessToken).toBe('jwt-token')
    expect(authMock.fetchCurrentUser).toHaveBeenCalledTimes(1)
    expect(routerPush).toHaveBeenCalledTimes(1)
    expect(message.success).toHaveBeenCalledWith('登录成功！')
    wrapper.unmount()
  })
})
