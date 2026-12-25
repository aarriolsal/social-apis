import { expect, test } from 'bun:test'
import { parsePastedCookies } from '../src/cookies'

const NOW = 1_800_000_000

test('a cookie header: only names and values, for the network’s site', () => {
  const cookies = parsePastedCookies('cookie: guest_id=v1%3A1; auth_token=aaa; ct0=bbb; bad name=1; empty=', 'x.com', NOW)
  expect(cookies.map((cookie) => [cookie.name, cookie.value, cookie.domain])).toEqual([
    ['guest_id', 'v1%3A1', 'x.com'],
    ['auth_token', 'aaa', 'x.com'],
    ['ct0', 'bbb', 'x.com'],
  ])
  // Without an expiry they get a year (or Chrome wouldn't keep them).
  expect(cookies[0].expires).toBe(NOW + 365 * 24 * 60 * 60)
})

test('an extension’s JSON: other sites and expired ones go', () => {
  const json = JSON.stringify([
    {
      name: 'sessionid',
      value: 's',
      domain: '.instagram.com',
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'no_restriction',
      expirationDate: NOW + 100,
    },
    { name: 'old', value: 'o', domain: '.instagram.com', expirationDate: NOW - 1 },
    { name: 'c_user', value: 'f', domain: '.facebook.com' },
    { name: 'csrftoken', value: 't', domain: 'www.instagram.com' },
  ])
  expect(parsePastedCookies(json, 'instagram.com', NOW)).toEqual([
    {
      name: 'sessionid',
      value: 's',
      domain: 'instagram.com',
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'None',
      expires: NOW + 100,
    },
    {
      name: 'csrftoken',
      value: 't',
      domain: 'www.instagram.com',
      path: '/',
      secure: true,
      httpOnly: false,
      sameSite: undefined,
      expires: NOW + 365 * 24 * 60 * 60,
    },
  ])
})

test('cookies.txt, with its HttpOnly lines', () => {
  const text = [
    '# Netscape HTTP Cookie File',
    `#HttpOnly_.tiktok.com\tTRUE\t/\tTRUE\t${NOW + 50}\tsessionid\tabc`,
    `.example.com\tTRUE\t/\tFALSE\t0\tother\tx`,
  ].join('\n')
  expect(parsePastedCookies(text, 'tiktok.com', NOW)).toEqual([
    { name: 'sessionid', value: 'abc', domain: 'tiktok.com', path: '/', secure: true, httpOnly: true, expires: NOW + 50 },
  ])
})

test('nothing usable is an empty list', () => {
  expect(parsePastedCookies('hola', 'x.com', NOW)).toEqual([])
  expect(parsePastedCookies('{not json', 'x.com', NOW)).toEqual([])
})
