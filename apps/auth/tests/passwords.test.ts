import { describe, expect, test } from 'bun:test'
import { checkNothing, checkPassword, hashPassword, passwordProblem } from '../src/passwords'

describe('passwords', () => {
  test('long enough, not common, not the username, no rules about symbols', () => {
    expect(passwordProblem('corto123', 'ana')).toBe('too_short')
    expect(passwordProblem('a'.repeat(257), 'ana')).toBe('too_long')
    expect(passwordProblem('qwertyuiop123', 'ana')).toBe('too_common')
    expect(passwordProblem('QWERTYUIOP123', 'ana')).toBe('too_common')
    expect(passwordProblem('aaaaaaaaaaaaaa', 'ana')).toBe('too_common')
    expect(passwordProblem('ababababababab', 'ana')).toBe('too_common')
    expect(passwordProblem('soy-maria-garcia-2026', 'maria-garcia')).toBe('like_username')
    expect(passwordProblem('caballo bateria grapa correcta', 'ana')).toBeNull()
    expect(passwordProblem('ñandú en la montaña', 'ana')).toBeNull()
  })

  test('Argon2id, checked; a missing user takes the same work', async () => {
    const hash = await hashPassword('caballo bateria grapa correcta')
    expect(hash).toStartWith('$argon2id$')
    expect(await checkPassword('caballo bateria grapa correcta', hash)).toBe(true)
    expect(await checkPassword('caballo bateria grapa correctA', hash)).toBe(false)
    expect(await checkNothing('anything')).toBe(false)
  })
})
