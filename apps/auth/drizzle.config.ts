import { defineConfig } from 'drizzle-kit'

// `bun run generate` compares src/schema.ts with the last migration and writes the next.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './drizzle',
})
