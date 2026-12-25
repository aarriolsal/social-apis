import { expect, test } from 'bun:test'
import { RECIPIENT } from '../src/dump'

const bech = (length: number) => 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'.repeat(100).slice(0, length)

test('the public keys age makes, classic and post-quantum; nothing else', () => {
  expect(RECIPIENT.test(`age1${bech(58)}`)).toBe(true)
  expect(RECIPIENT.test(`age1pq1${bech(1952)}`)).toBe(true)
  // A private key, a short one, characters bech32 doesn't use, spaces: never.
  for (const wrong of [
    `AGE-SECRET-KEY-1${bech(58).toUpperCase()}`,
    `age1${bech(57)}`,
    `age1${bech(57)}b`,
    `age1 ${bech(58)}`,
    'age1pq1short',
  ])
    expect(RECIPIENT.test(wrong)).toBe(false)
})
