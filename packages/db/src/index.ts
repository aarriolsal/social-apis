// The app's database (PostgreSQL): users, what they follow and their history. Only the
// gateway (apps/api) uses it.
export { databaseConfigured, openDatabase, type Database } from './client'
export * from './library'
export * from './users'
export * as schema from './schema'
