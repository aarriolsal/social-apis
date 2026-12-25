import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { inlineScriptHashes, securityHeaders } from '../src/headers'

describe('security headers', () => {
  test('the inline scripts by their hash, not the ones with src', () => {
    const code = '\n  document.documentElement.dataset.theme = "dark"\n'
    const html = `<head><script>${code}</script><script type="module" src="/assets/x.js"></script></head>`
    expect(inlineScriptHashes(html)).toEqual([`'sha256-${createHash('sha256').update(code).digest('base64')}'`])
  })

  test('on every answer; HSTS only over HTTPS; what a route set stays', async () => {
    const add = securityHeaders(null)
    const plain = add(new Request('http://localhost/api/me'), new Response('{}'))
    const csp = plain.headers.get('content-security-policy') ?? ''
    expect(csp).toContain("script-src 'self'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("connect-src 'self'")
    expect(csp).not.toContain('unsafe-eval')
    expect(plain.headers.get('x-content-type-options')).toBe('nosniff')
    expect(plain.headers.get('strict-transport-security')).toBeNull()
    const proxied = add(new Request('http://gateway/', { headers: { 'x-forwarded-proto': 'https' } }), new Response(''))
    expect(proxied.headers.get('strict-transport-security')).toContain('max-age=31536000')
    const own = add(new Request('http://localhost/x'), new Response('', { headers: { 'referrer-policy': 'no-referrer' } }))
    expect(own.headers.get('referrer-policy')).toBe('no-referrer')
    expect(await add(new Request('http://localhost/x'), new Response('body', { status: 201 })).text()).toBe('body')
  })
})
