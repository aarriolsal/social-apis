import { expect, test } from 'bun:test'
import { usernameCandidates } from '../src/search'

test('usernameCandidates: as typed, joined and with underscores, only valid @names', () => {
  expect(usernameCandidates('@MiduDev')).toEqual(['midudev'])
  expect(usernameCandidates('elon musk')).toEqual(['elonmusk', 'elon_musk'])
  expect(usernameCandidates('inteligencia artificial generativa')).toEqual([])
})
