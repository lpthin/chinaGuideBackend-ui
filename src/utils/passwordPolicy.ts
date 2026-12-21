/**
 * 统一密码策略（与后端 PasswordPolicy 文案逐字一致）。
 *
 * 规则：8-32 位、同时包含字母和数字、不能与用户名相同或包含用户名（忽略大小写）；
 * 自助改密另外校验新密码不能与旧密码相同。
 */
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 32
export const PASSWORD_RULE_HINT = '8-32 位，需同时包含字母和数字，不能与用户名相同或包含用户名'

export const PASSWORD_LENGTH_MESSAGE = '密码长度需为 8-32 位'
export const PASSWORD_COMPLEXITY_MESSAGE = '密码需同时包含字母和数字'
export const PASSWORD_CONTAINS_USERNAME_MESSAGE = '密码不能与用户名相同或包含用户名'
export const PASSWORD_SAME_AS_OLD_MESSAGE = '新密码不能与旧密码相同'

/** 返回第一条不满足的规则文案；全部通过返回空串 */
export function validatePasswordPolicy(password: string, username?: string): string {
  const value = password || ''
  if (value.length < PASSWORD_MIN_LENGTH || value.length > PASSWORD_MAX_LENGTH) {
    return PASSWORD_LENGTH_MESSAGE
  }
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) {
    return PASSWORD_COMPLEXITY_MESSAGE
  }
  const name = (username || '').trim().toLowerCase()
  if (name && value.toLowerCase().includes(name)) {
    return PASSWORD_CONTAINS_USERNAME_MESSAGE
  }
  return ''
}
