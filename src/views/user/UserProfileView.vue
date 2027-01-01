<template>
  <div class="user-profile-page">
    <!-- 「资料怎么改、何时生效」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
    <PageTitle />

    <div class="profile-work">
      <!-- 左侧 280px 个人卡：头像 / 昵称 / 角色 / 所属客户；纯白不透明，不做毛玻璃 -->
      <aside class="user-card">
        <div class="avatar-section">
          <a-avatar
            :size="88"
            :src="avatarUrl"
            :icon="!avatarUrl ? h(UserOutlined) : undefined"
            class="user-avatar"
          />
          <div class="user-name">{{ profile.nickname || profile.username }}</div>
          <div class="user-role">{{ profile.username }}</div>
          <a-button size="small" class="edit-profile-btn" @click="openEditSheet">
            <EditOutlined />
            编辑头像与昵称
          </a-button>
        </div>

        <div class="info-list">
          <div class="info-item">
            <MailOutlined class="info-icon" />
            <span class="info-label">邮箱</span>
            <span class="info-value">{{ profile.email || '未设置' }}</span>
          </div>
          <div class="info-item">
            <PhoneOutlined class="info-icon" />
            <span class="info-label">手机</span>
            <span class="info-value">{{ profile.phone || '未设置' }}</span>
          </div>
          <div class="info-item">
            <TeamOutlined class="info-icon" />
            <span class="info-label">客户编号</span>
            <span class="info-value">{{ profile.tenantId }}</span>
          </div>
          <div class="info-item">
            <ClockCircleOutlined class="info-icon" />
            <span class="info-label">最后登录</span>
            <span class="info-value">{{ formatDateTime(profile.lastLoginAt, true) }}</span>
          </div>
        </div>
      </aside>

      <!-- 右侧一张纯白分组卡：基本资料 / 联系方式 / 偏好设置（折叠）/ 账号与安全（折叠） -->
      <section class="content-card">
        <header class="content-card__head">
          <div class="content-card__titles">
            <h3 class="content-card__title">账户资料</h3>
          </div>
          <a-button
            type="primary"
            class="save-btn"
            :loading="saving"
            :disabled="saving"
            @click="saveProfile"
          >
            <Transition name="save-tick" mode="out-in">
              <span v-if="justSaved" key="saved" class="save-btn__label">
                <CheckOutlined />
                已保存
              </span>
              <span v-else key="idle" class="save-btn__label">
                <SaveOutlined />
                保存修改
              </span>
            </Transition>
          </a-button>
        </header>

        <div class="content-card__body">
          <a-form :model="profileForm" layout="vertical" class="profile-form">
            <!-- 基本资料 -->
            <section class="section-block">
              <div class="section-title">
                <IdcardOutlined />
                基本资料
              </div>
              <div class="field-row">
                <label class="field-row__label" for="profile-field-nickname">昵称</label>
                <div class="field-row__control">
                  <a-input
                    id="profile-field-nickname"
                    v-model:value="profileForm.nickname"
                    placeholder="请输入昵称"
                    allow-clear
                  >
                    <template #prefix><UserOutlined /></template>
                  </a-input>
                </div>
              </div>
              <div class="field-row">
                <span class="field-row__label">用户名</span>
                <div class="field-row__control field-row__control--readonly">{{ profile.username || '未设置' }}</div>
              </div>
            </section>

            <!-- 联系方式 -->
            <section class="section-block">
              <div class="section-title">
                <MailOutlined />
                联系方式
              </div>
              <div class="field-row">
                <label class="field-row__label" for="profile-field-email">邮箱</label>
                <div class="field-row__control">
                  <a-input
                    id="profile-field-email"
                    v-model:value="profileForm.email"
                    placeholder="请输入邮箱"
                    allow-clear
                  >
                    <template #prefix><MailOutlined /></template>
                  </a-input>
                </div>
              </div>
              <div class="field-row">
                <label class="field-row__label" for="profile-field-phone">手机号</label>
                <div class="field-row__control">
                  <a-input
                    id="profile-field-phone"
                    v-model:value="profileForm.phone"
                    placeholder="请输入手机号"
                    allow-clear
                  >
                    <template #prefix><PhoneOutlined /></template>
                  </a-input>
                </div>
              </div>
            </section>
          </a-form>

          <!-- 偏好设置：语言 / 时区这类低频项折叠；后端没有对应字段，只说明现状，不摆假控件 -->
          <section class="section-block">
            <button type="button" class="fold-head" :aria-expanded="prefsOpen" @click="prefsOpen = !prefsOpen">
              <span class="section-title">
                <SettingOutlined />
                偏好设置
              </span>
              <span class="fold-head__meta">语言 / 时区等低频项</span>
              <DownOutlined class="fold-head__chevron" :class="{ 'is-open': prefsOpen }" />
            </button>
            <div v-show="prefsOpen" class="fold-body">
              <p class="fold-note">语言、时区等偏好项目前由平台统一设定，个人中心还没有对应的后端字段，暂不提供修改。</p>
            </div>
          </section>

          <!-- 账号与安全：修改密码与登录日志（登录设备）收进折叠区；不改密时这一栏不动主卡 -->
          <section class="section-block">
            <button type="button" class="fold-head" :aria-expanded="securityOpen" @click="securityOpen = !securityOpen">
              <span class="section-title">
                <SafetyOutlined />
                账号与安全
              </span>
              <span class="fold-head__meta">修改密码 · 登录日志</span>
              <DownOutlined class="fold-head__chevron" :class="{ 'is-open': securityOpen }" />
            </button>
            <div v-show="securityOpen" class="fold-body">
              <!-- 修改密码 -->
              <div class="security-head">
                <div class="section-title section-title--sub">
                  <LockOutlined />
                  修改密码
                </div>
                <!-- 账号安全那一屏只对超管开放（路由 requiresSuperAdmin）；其余角色仍在本页改密 -->
                <a-button v-if="isSuperAdmin" type="text" size="small" @click="goAccountSecurity">
                  账号安全
                  <ArrowRightOutlined />
                </a-button>
              </div>
              <a-form :model="passwordForm" layout="vertical" class="security-form">
                <a-form-item label="当前密码">
                  <a-input-password v-model:value="passwordForm.oldPassword" placeholder="请输入当前密码" />
                </a-form-item>
                <a-form-item label="新密码" extra="8-32 位，需同时包含字母和数字，不能与用户名相同或包含用户名">
                  <a-input-password
                    v-model:value="passwordForm.newPassword"
                    placeholder="请输入新密码"
                    autocomplete="new-password"
                  />
                </a-form-item>
                <a-form-item label="确认新密码">
                  <a-input-password v-model:value="passwordForm.confirmPassword" placeholder="请再次输入新密码" />
                </a-form-item>
                <a-form-item>
                  <a-button @click="changePassword" :loading="changingPassword" :disabled="changingPassword">
                    修改密码
                  </a-button>
                </a-form-item>
              </a-form>

              <!-- 登录日志：读失败原因与重试仍由 DataTable 接（页面这边只负责接线） -->
              <div class="section-title section-title--sub log-title">
                <HistoryOutlined />
                登录日志
              </div>
              <DataTable
                :scroll="{ x: 'max-content' }"
                :columns="logColumns"
                :data-source="loginLogs"
                :pagination="pagination"
                :loading="logsLoading"
                :error="logsError"
                :retry="loadLoginLogs"
                empty-line="这一栏还没有内容。"
                size="middle"
              />
            </div>
          </section>
        </div>
      </section>
    </div>

    <!-- 头像与昵称编辑进居中玻璃 Sheet（淡入缩放由 UiSheet 自带；确认复用同一发保存） -->
    <UiSheet
      v-model:open="editSheetOpen"
      title="编辑头像与昵称"
      :width="420"
      :loading="saving"
      confirm-text="保存"
      @confirm="saveProfile"
    >
      <div class="edit-sheet">
        <div class="edit-sheet__avatar">
          <a-avatar
            :size="72"
            :src="avatarUrl"
            :icon="!avatarUrl ? h(UserOutlined) : undefined"
            class="user-avatar user-avatar--sheet"
          />
          <div class="edit-sheet__avatar-side">
            <a-upload
              :show-upload-list="false"
              :before-upload="beforeUpload"
              :custom-request="customUpload"
            >
              <a-button size="small" class="change-avatar-btn">
                <CameraOutlined />
                更换头像
              </a-button>
            </a-upload>
            <p class="edit-sheet__hint">支持 JPG / PNG，大小不超过 2MB</p>
          </div>
        </div>
        <div class="edit-sheet__field">
          <label class="edit-sheet__label" for="profile-sheet-nickname">昵称</label>
          <a-input
            id="profile-sheet-nickname"
            v-model:value="profileForm.nickname"
            placeholder="请输入昵称"
            allow-clear
          >
            <template #prefix><UserOutlined /></template>
          </a-input>
        </div>
      </div>
    </UiSheet>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, onBeforeUnmount, computed, h } from 'vue'
import message from 'ant-design-vue/es/message'
// eslint-disable-next-line @typescript-eslint/no-explicit-any
interface UploadRequestOption {
  file: File
  onSuccess?: (response: any) => void
  onError?: (error: any) => void
  onProgress?: (event: { percent: number }) => void
}
import { profileApi } from '../../api/auth'
import { formatDateTime } from '../../utils/format'
import { useAuthStore } from '../../stores/auth'
import { useRouter } from 'vue-router'
import { validatePasswordPolicy, PASSWORD_SAME_AS_OLD_MESSAGE } from '../../utils/passwordPolicy'
import { logWarn } from '../../utils/errorLog'
import {
  UserOutlined,
  CameraOutlined,
  MailOutlined,
  PhoneOutlined,
  TeamOutlined,
  ClockCircleOutlined,
  IdcardOutlined,
  SafetyOutlined,
  LockOutlined,
  HistoryOutlined,
  SaveOutlined,
  CheckOutlined,
  EditOutlined,
  SettingOutlined,
  ArrowRightOutlined,
  DownOutlined,
} from '@ant-design/icons-vue'
import PageTitle from '../../components/PageTitle.vue'
import DataTable from '../../components/DataTable.vue'
import { UiSheet } from '../../components/ui'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

const auth = useAuthStore()
const router = useRouter()

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

const saving = ref(false)
const changingPassword = ref(false)
const logsLoading = ref(false)
const logsError = ref<string | null>(null)

/** 头像与昵称编辑 Sheet（规范：这两件进 Sheet，不在主卡上摊开） */
const editSheetOpen = ref(false)
/** 低频折叠区：偏好设置（语言 / 时区暂无后端字段）、账号与安全（改密 + 登录日志） */
const prefsOpen = ref(false)
const securityOpen = ref(false)
/** 保存成功后右上按钮从加载切「对勾 + 已保存」，短暂停留再回常态 */
const justSaved = ref(false)
let savedTickTimer: ReturnType<typeof setTimeout> | undefined

/** 「账号安全」那一屏只对超管开放（router meta requiresSuperAdmin），其余角色仍在本页改密 */
const isSuperAdmin = computed(() => auth.isSuperAdmin === true)

const profile = reactive({
  id: 0,
  username: '',
  nickname: '',
  email: '',
  phone: '',
  avatar: '',
  tenantId: 0,
  lastLoginAt: '',
})

const avatarUrl = computed(() => {
  const av = profile.avatar
  if (!av || av === 'null' || av === 'undefined') return ''
  if (av.startsWith('http')) return av
  // 相对路径，拼接为完整URL
  return av
})

const profileForm = reactive({
  nickname: '',
  email: '',
  phone: '',
})

const passwordForm = reactive({
  oldPassword: '',
  newPassword: '',
  confirmPassword: '',
})

const loginLogs = ref<any[]>([])

const pagination = reactive({
  current: 1,
  pageSize: 10,
  total: 0,
  showSizeChanger: true,
  showQuickJumper: true,
  showTotal: (total: number) => `共 ${total} 条`,
})

const logColumns = [
  { title: '登录时间', dataIndex: 'createTime', key: 'createTime', width: 180 },
  { title: 'IP地址', dataIndex: 'loginIp', key: 'loginIp', width: 140 },
  { title: '登录方式', dataIndex: 'loginType', key: 'loginType', width: 120 },
  { title: '设备/浏览器', dataIndex: 'userAgent', key: 'userAgent', ellipsis: true },
  {
    title: '状态',
    dataIndex: 'status',
    key: 'status',
    width: 100,
    customRender: ({ text }: { text: string }) => {
      const isSuccess = text === 'success' || text === 'SUCCESS'
      return h('span', {
        style: {
          color: isSuccess ? 'var(--ui-green-text)' : 'var(--ui-danger-text)',
          fontWeight: 500,
        }
      }, isSuccess ? '成功' : '失败')
    }
  },
]

const openEditSheet = () => {
  editSheetOpen.value = true
}

const goAccountSecurity = () => {
  router?.push('/workspace/account-security')
}

const loadProfile = async () => {
  try {
    const data = await profileApi.getProfile() as any
    Object.assign(profile, data)
    profileForm.nickname = data.nickname || ''
    profileForm.email = data.email || ''
    profileForm.phone = data.phone || ''
  } catch (error) {
    logWarn('user/user-profile-view', '获取个人信息失败:', error)
  }
}

const saveProfile = async () => {
  saving.value = true
  try {
    await profileApi.updateProfile(profileForm)
    message.success('个人信息已更新')
    await loadProfile()
    // 同步更新全局用户信息
    auth.updateUserInfo({
      nickname: profileForm.nickname,
      email: profileForm.email,
      phone: profileForm.phone,
    })
    // 从 Sheet 里点保存：存完就收起来，回到个人卡上看结果
    editSheetOpen.value = false
    // 保存按钮从加载态切成对勾，短暂停留后回常态（不阻塞后续操作）
    justSaved.value = true
    if (savedTickTimer) clearTimeout(savedTickTimer)
    savedTickTimer = setTimeout(() => {
      justSaved.value = false
    }, 1600)
  } catch (error: any) {
    message.error(error.message || '保存失败')
  } finally {
    saving.value = false
  }
}

const changePassword = async () => {
  if (!passwordForm.oldPassword || !passwordForm.newPassword || !passwordForm.confirmPassword) {
    message.warning('请填写完整密码信息')
    return
  }
  if (passwordForm.newPassword !== passwordForm.confirmPassword) {
    message.warning('两次输入的新密码不一致')
    return
  }
  const username = profile.username || auth.user?.username || ''
  const policyError = validatePasswordPolicy(passwordForm.newPassword, username)
  if (policyError) {
    message.warning(policyError)
    return
  }
  if (passwordForm.newPassword === passwordForm.oldPassword) {
    message.warning(PASSWORD_SAME_AS_OLD_MESSAGE)
    return
  }
  changingPassword.value = true
  try {
    await profileApi.changePassword({
      oldPassword: passwordForm.oldPassword,
      newPassword: passwordForm.newPassword,
      confirmPassword: passwordForm.confirmPassword,
    })
    passwordForm.oldPassword = ''
    passwordForm.newPassword = ''
    passwordForm.confirmPassword = ''
    // 改密后后端已吊销旧令牌：清理本地登录态并回到登录页重新登录
    message.success('密码修改成功，请重新登录')
    auth.clearSession?.()
    router?.replace('/login')
  } catch (error: any) {
    message.error(error.message || '密码修改失败')
  } finally {
    changingPassword.value = false
  }
}

const loadLoginLogs = async () => {
  logsLoading.value = true
  logsError.value = null
  try {
    const data = await profileApi.getLoginLogs({ page: pagination.current, size: pagination.pageSize }) as any
    loginLogs.value = (data.records || []).map((log: any) => ({
      ...log,
      createTime: formatDateTime(log.createTime, true)
    }))
    pagination.total = data.total || 0
  } catch (error) {
    logsError.value = (error as { message?: string })?.message || '加载登录日志失败'
    logWarn('user/user-profile-view', '获取登录日志失败:', error)
  } finally {
    logsLoading.value = false
  }
}

const beforeUpload = (file: File) => {
  const isJpgOrPng = file.type === 'image/jpeg' || file.type === 'image/png'
  if (!isJpgOrPng) {
    message.error('只支持 JPG/PNG 格式的图片')
  }
  const isLt2M = file.size / 1024 / 1024 < 2
  if (!isLt2M) {
    message.error('图片大小不能超过 2MB')
  }
  return isJpgOrPng && isLt2M
}

const customUpload = async (options: UploadRequestOption) => {
  const file = options.file as File
  try {
    const result = await profileApi.uploadAvatar(file) as any
    const avatarUrl = result?.url || result?.thumbnail
    if (!avatarUrl) {
      throw new Error('上传失败：未获取到头像地址')
    }

    // 更新用户头像
    await profileApi.updateProfile({ avatar: avatarUrl })

    profile.avatar = avatarUrl
    // 同步更新全局用户信息，右上角头像实时刷新
    auth.updateUserInfo({ avatar: avatarUrl })
    message.success('头像上传成功')
    if (typeof options.onSuccess === 'function') {
      options.onSuccess(result)
    }
  } catch (error: any) {
    message.error(error.message || '头像上传失败')
    if (typeof options.onError === 'function') {
      options.onError(error)
    }
  }
}

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['user.profile.intro']
  robot.announce(
    { key: 'user.profile.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  loadProfile()
  loadLoginLogs()
})

onBeforeUnmount(() => {
  if (savedTickTimer) clearTimeout(savedTickTimer)
})
</script>

<style scoped lang="less">
/* 全站 UI 升级 Spec v1.1：本页只用 --ui-* 令牌（styles/admin-tokens.less）。
   内容卡片（左侧个人卡 / 右侧分组卡）一律纯白不透明；玻璃只出现在上面的 Sheet 浮层。 */
.user-profile-page {
  width: 100%;
  font-family: var(--ui-font-family);
  font-size: var(--ui-font-body);
  line-height: var(--ui-font-body-line);
  color: var(--ui-label);
}

.profile-work {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: start;
}

/* ── 左侧 280px 个人卡（纯白、不透明） ── */
.user-card {
  min-width: 0;
  padding: 18px 16px 14px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}

.avatar-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--ui-hairline);
}

.user-avatar {
  box-shadow: 0 0 0 1px var(--ui-hairline), var(--ui-shadow-control);
  transition: box-shadow var(--ui-dur-fast) ease;

  &:hover {
    box-shadow: 0 0 0 1px var(--ui-hairline), var(--ui-shadow-card-hover);
  }
}

.user-avatar--sheet {
  flex: none;
  box-shadow: 0 0 0 1px var(--ui-hairline), var(--ui-shadow-control);
}

.user-name {
  max-width: 100%;
  margin-top: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  color: var(--ui-label);
}

.user-role {
  max-width: 100%;
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
}

.edit-profile-btn {
  margin-top: 12px;
  border-radius: var(--ui-radius-btn);
  color: var(--ui-label-2);
}

.info-list {
  padding-top: 4px;

  .info-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 9px 0;
    border-bottom: 1px solid var(--ui-hairline);

    &:last-child {
      padding-bottom: 2px;
      border-bottom: none;
    }
  }

  .info-icon {
    flex: none;
    width: 14px;
    font-size: 13px;
    color: var(--ui-label-3);
  }

  .info-label {
    flex: none;
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
  }

  .info-value {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: right;
    font-size: var(--ui-font-caption);
    color: var(--ui-label);
    font-variant-numeric: tabular-nums;
  }
}

/* ── 右侧一张纯白分组卡（不透明、不模糊） ── */
.content-card {
  min-width: 0;
  background: var(--ui-surface);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}

.content-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 15px 20px 13px;
  border-bottom: 1px solid var(--ui-hairline);
}

.content-card__titles {
  min-width: 0;
}

.content-card__title {
  margin: 0;
  font-size: var(--ui-font-section-title);
  font-weight: var(--ui-font-section-title-weight);
  line-height: 1.3;
  color: var(--ui-label);
}

/* 唯一的蓝色实心主按钮：保存；加载 → 对勾替换 */
.save-btn {
  flex: none;
  border-radius: var(--ui-radius-btn);
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:active:not(:disabled) {
    transform: scale(0.97);
  }
}

.save-btn__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.save-tick-enter-active,
.save-tick-leave-active {
  transition:
    opacity var(--ui-dur-fast) ease,
    transform var(--ui-dur-fast) var(--ui-ease-spring);
}

.save-tick-enter-from {
  opacity: 0;
  transform: translateY(3px) scale(0.9);
}

.save-tick-leave-to {
  opacity: 0;
  transform: scale(0.9);
}

.content-card__body {
  padding: 16px 20px 18px;
}

.section-block {
  padding-bottom: 16px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--ui-hairline);

  &:last-child {
    padding-bottom: 0;
    margin-bottom: 0;
    border-bottom: none;
  }
}

.section-title {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 12px;
  font-size: var(--ui-font-body);
  font-weight: 600;
  color: var(--ui-label);

  .anticon {
    color: var(--ui-accent-text);
  }

  &--sub {
    margin-bottom: 10px;
    color: var(--ui-label-2);
  }
}

/* 每行 label 左 / 控件右 */
.field-row {
  display: flex;
  align-items: center;
  gap: 16px;
  max-width: 640px;

  & + .field-row {
    margin-top: 10px;
  }
}

.field-row__label {
  flex: none;
  width: 88px;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.field-row__control {
  flex: 1;
  min-width: 0;
}

.field-row__control--readonly {
  font-size: var(--ui-font-body);
  color: var(--ui-label);
}

.profile-form {
  :deep(.ant-input-affix-wrapper) {
    border-radius: var(--ui-radius-field);
  }

  :deep(.ant-input-prefix) {
    color: var(--ui-label-3);
  }
}

/* ── 低频项折叠区（偏好设置 / 账号与安全） ── */
.fold-head {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 2px 0;
  font: inherit;
  text-align: left;
  color: inherit;
  background: none;
  border: 0;
  border-radius: var(--ui-radius-sm);
  cursor: pointer;

  &:focus-visible {
    outline: none;
    box-shadow: var(--ui-shadow-focus);
  }

  .section-title {
    margin-bottom: 0;
  }
}

.fold-head__meta {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--ui-font-caption);
  color: var(--ui-label-3);
}

.fold-head__chevron {
  flex: none;
  font-size: 11px;
  color: var(--ui-label-3);
  transition: transform var(--ui-dur-fast) var(--ui-ease-spring);

  &.is-open {
    transform: rotate(180deg);
  }
}

.fold-body {
  padding-top: 14px;
}

.fold-note {
  max-width: 640px;
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-2);
}

.security-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  max-width: 640px;
}

.security-form {
  max-width: 420px;

  :deep(.ant-form-item) {
    margin-bottom: 12px;
  }

  :deep(.ant-form-item-label > label) {
    font-size: var(--ui-font-caption);
    color: var(--ui-label-2);
  }

  :deep(.ant-form-item-extra) {
    font-size: var(--ui-font-caption);
    line-height: var(--ui-font-caption-line);
    color: var(--ui-label-3);
  }

  :deep(.ant-btn) {
    border-radius: var(--ui-radius-btn);
  }
}

.log-title {
  margin-top: 16px;
}

/* ── 头像与昵称编辑 Sheet 的内层布局（玻璃壳由 UiSheet 自己给） ── */
.edit-sheet {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.edit-sheet__avatar {
  display: flex;
  align-items: center;
  gap: 14px;
}

.edit-sheet__avatar-side {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
}

.change-avatar-btn {
  border-radius: var(--ui-radius-btn);
}

.edit-sheet__hint {
  margin: 0;
  font-size: var(--ui-font-caption);
  line-height: var(--ui-font-caption-line);
  color: var(--ui-label-3);
}

.edit-sheet__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.edit-sheet__label {
  font-size: var(--ui-font-caption);
  color: var(--ui-label-2);
}

.edit-sheet__field :deep(.ant-input-affix-wrapper) {
  border-radius: var(--ui-radius-field);
}

@media (max-width: 1080px) {
  .profile-work {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .user-avatar,
  .save-btn,
  .save-tick-enter-active,
  .save-tick-leave-active,
  .fold-head__chevron {
    transition: none;
  }

  .save-btn:active:not(:disabled) {
    transform: none;
  }
}
</style>
