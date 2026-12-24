{
  "name": "@social-apis/__ID__",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./src/index.ts",
    "./api-types": "./src/api-types.ts"
  },
  "scripts": {
    "start": "bun run src/server.ts",
    "typecheck": "tsc --noEmit -p .",
    "test": "bun test"
  },
  "dependencies": {
    "@social-apis/accounts": "workspace:*",
    "@social-apis/core": "workspace:*",
    "@social-apis/db": "workspace:*",
    "hono": "^3.3.0"
  },
  "devDependencies": {
    "bun-types": "latest",
    "typescript": "~7.1.2"
  }
}
