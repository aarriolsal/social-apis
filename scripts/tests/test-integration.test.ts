import { expect, test } from 'bun:test'
import { totalCoverage } from '../test-integration'

test("the total share of functions and lines, from bun's report", () => {
  const report = [
    '----------------------------------------|---------|---------|-------------------',
    'File                                    | % Funcs | % Lines | Uncovered Line #s',
    '----------------------------------------|---------|---------|-------------------',
    'All files                               |   66.75 |   77.29 |',
    ' apps/api/src/access.ts                 |  100.00 |  100.00 | ',
  ].join('\n')
  expect(totalCoverage(report)).toEqual({ functions: 66.75, lines: 77.29 })
  expect(totalCoverage('no table here')).toBeNull()
})
