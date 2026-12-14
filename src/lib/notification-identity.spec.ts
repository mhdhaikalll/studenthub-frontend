import { describe, expect, it } from 'vitest'
import { userIdFromToken } from '@/lib/notifications-api'

const token = (claims: Record<string, unknown>) =>
  `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`

describe('userIdFromToken', () => {
  it('reads the subject claim', () => {
    expect(userIdFromToken(token({ sub: 'u-42', email: 'a@b.c' }))).toBe('u-42')
  })

  it('accepts the other shapes a payload may use', () => {
    expect(userIdFromToken(token({ userId: 'u-1' }))).toBe('u-1')
    expect(userIdFromToken(token({ id: 'u-2' }))).toBe('u-2')
  })

  it('returns null rather than throwing on anything unreadable', () => {
    expect(userIdFromToken(null)).toBeNull()
    expect(userIdFromToken('')).toBeNull()
    expect(userIdFromToken('not-a-jwt')).toBeNull()
    expect(userIdFromToken('h.%%%.s')).toBeNull()
    expect(userIdFromToken(token({ email: 'no-subject@b.c' }))).toBeNull()
  })
})
