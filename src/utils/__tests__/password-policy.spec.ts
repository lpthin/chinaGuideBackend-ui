import { describe, expect, it } from 'vitest'
import {
  PASSWORD_COMPLEXITY_MESSAGE,
  PASSWORD_CONTAINS_USERNAME_MESSAGE,
  PASSWORD_LENGTH_MESSAGE,
  validatePasswordPolicy
} from '../passwordPolicy'

describe('validatePasswordPolicy', () => {
  it('合法密码返回空串', () => {
    expect(validatePasswordPolicy('Abcdef12', 'ops-platform')).toBe('')
    expect(validatePasswordPolicy('a'.repeat(30) + '12', 'ops-platform')).toBe('')
  })

  it('长度不在 8-32 位之间时报长度错误', () => {
    expect(validatePasswordPolicy('Abc1234', 'admin')).toBe(PASSWORD_LENGTH_MESSAGE)
    expect(validatePasswordPolicy('a'.repeat(32) + '1', 'admin')).toBe(PASSWORD_LENGTH_MESSAGE)
  })

  it('缺少字母或数字时报复杂度错误', () => {
    expect(validatePasswordPolicy('12345678', 'admin')).toBe(PASSWORD_COMPLEXITY_MESSAGE)
    expect(validatePasswordPolicy('abcdefgh', 'admin')).toBe(PASSWORD_COMPLEXITY_MESSAGE)
  })

  it('与用户名相同或包含用户名（忽略大小写）时报错', () => {
    expect(validatePasswordPolicy('Ops-Platform1', 'ops-platform')).toBe(
      PASSWORD_CONTAINS_USERNAME_MESSAGE
    )
    expect(validatePasswordPolicy('AdminUser1', 'admin')).toBe(PASSWORD_CONTAINS_USERNAME_MESSAGE)
    expect(validatePasswordPolicy('myadmin123', 'Admin')).toBe(PASSWORD_CONTAINS_USERNAME_MESSAGE)
  })
})
