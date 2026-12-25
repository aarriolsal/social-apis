// Security headers on every answer (pages, files and the API). The page may only run its own
// scripts (and the inline one that sets the theme before drawing, by its hash), talk to its own
// server, and not be framed; pictures and videos come from the networks' servers over HTTPS.
// HSTS only when the request came over HTTPS (behind a proxy): over plain http it means nothing.

import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

// The hashes of the inline scripts of the built index.html.
export const inlineScriptHashes = (html: string) =>
  [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
    ([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`,
  )

export const contentSecurityPolicy = (scriptHashes: string[]) =>
  [
    "default-src 'self'",
    `script-src 'self' ${scriptHashes.join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    "connect-src 'self'",
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')

export const securityHeaders = (indexPath: string | null) => {
  const hashes = indexPath && existsSync(indexPath) ? inlineScriptHashes(readFileSync(indexPath, 'utf8')) : []
  const csp = contentSecurityPolicy(hashes)
  return (request: Request, response: Response) => {
    // Some answers (a file served as is) can't be changed: a copy that can.
    const answer = new Response(response.body, response)
    const set = (name: string, value: string) => {
      if (!answer.headers.has(name)) answer.headers.set(name, value)
    }
    set('content-security-policy', csp)
    set('x-content-type-options', 'nosniff')
    set('x-frame-options', 'DENY')
    set('referrer-policy', 'same-origin')
    set('cross-origin-opener-policy', 'same-origin')
    set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')
    const https = new URL(request.url).protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https'
    if (https) set('strict-transport-security', 'max-age=31536000; includeSubDomains')
    return answer
  }
}
