import { expect, test } from 'bun:test'
import { wrongName } from '../check-names'

test('modules in camelCase, also their tests and templates', () => {
  for (const file of [
    'apps/api/src/mediaArchive.ts',
    'apps/api/tests/mediaArchive.test.ts',
    'apps/users/tests/serve.integration.test.ts',
    'packages/x/src/apiTypes.ts',
    'scripts/network-template/package/src/apiTypes.ts.tpl',
    'packages/db/src/types.d.ts',
  ])
    expect(wrongName(file)).toBeNull()
  expect(wrongName('packages/x/src/account-graphql.ts')).toContain('camelCase')
  expect(wrongName('apps/api/src/media_archive.ts')).toContain('camelCase')
})

test('components in PascalCase; index and main are entry points', () => {
  for (const file of ['apps/web/src/components/FeedPost.tsx', 'apps/web/src/networks/x/index.tsx', 'apps/web/src/main.tsx'])
    expect(wrongName(file)).toBeNull()
  expect(wrongName('apps/web/src/components/feedPost.tsx')).toContain('PascalCase')
})

test('programs in scripts/ in kebab-case, like the commands they are', () => {
  expect(wrongName('scripts/nats-setup.ts')).toBeNull()
  expect(wrongName('scripts/lint-baseline.ts')).toBeNull()
  expect(wrongName('scripts/natsSetup.ts')).toContain('kebab-case')
  // Their tests, like the program they test.
  expect(wrongName('scripts/tests/lint-baseline.test.ts')).toBeNull()
  expect(wrongName('scripts/network-template/package/src/apiTypes.ts.tpl')).toBeNull()
})

test("a tool's configuration, as the tool asks", () => {
  expect(wrongName('apps/web/vite.config.ts')).toBeNull()
  expect(wrongName('packages/db/drizzle.config.ts')).toBeNull()
})

test('only TypeScript is checked', () => {
  expect(wrongName('apps/web/src/locales/es.json')).toBeNull()
  expect(wrongName('packages/db/drizzle/0001_some-migration.sql')).toBeNull()
})
