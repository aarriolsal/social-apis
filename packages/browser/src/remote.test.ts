import { expect, test } from 'bun:test'
import { ACCOUNT_NETWORKS } from './networks'
import { allowedUrl } from './remote'

test('allowedUrl: the login of X and its providers, nothing else', () => {
  const hosts = ACCOUNT_NETWORKS.x.loginHosts
  for (const url of [
    'https://x.com/i/flow/login',
    'https://x.com/i/jf/onboarding/web',
    'https://x.com/home',
    'https://x.com/',
    'https://x.com/account/access',
    'https://accounts.google.com/v3/signin/identifier',
    'https://appleid.apple.com/auth/authorize',
    'about:blank',
  ]) {
    expect([url, allowedUrl(url, hosts)]).toEqual([url, true])
  }
  for (const url of [
    'https://x.com/es/tos',
    'https://x.com/tos',
    'https://x.com/privacy',
    'https://x.com/elonmusk',
    'https://help.x.com/es',
    'https://support.google.com/accounts',
    'https://evil.com/x.com',
    'https://x.com.evil.com/i/flow/login',
    'http://x.com/i/flow/login',
    'javascript:alert(1)',
  ]) {
    expect([url, allowedUrl(url, hosts)]).toEqual([url, false])
  }
})
