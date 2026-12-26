// Persisted Relay queries used by threads.com (logged-out web client).
//
// Meta rotates `docId` values and the list of `providers` (Relay "provided
// variables", sent as `__relay_internal__pv__<Name>relayprovider`) whenever the
// web client is redeployed. When a query starts failing with
// `missing_required_variable_value` or a GraphQLError, refresh both values
// from the `<friendlyName>.threads.graphql` module in the threads.com JS bundles
// (`params.id` -> `<friendlyName>_threadsRelayOperation`, `providedVariables`).
//
// Last verified: 2026-12-21.

// Split by area (queries<Area>.ts) so each list stays readable; together, every query.
import { POST_QUERIES } from './queriesPost'
import { PROFILE_QUERIES } from './queriesProfile'
import { PROFILE_TAB_QUERIES } from './queriesProfileTabs'
import { SEARCH_QUERIES } from './queriesSearch'

export type ThreadsQuery = {
  friendlyName: string
  docId: string
  providers: readonly string[]
}

export const QUERIES = { ...PROFILE_QUERIES, ...PROFILE_TAB_QUERIES, ...POST_QUERIES, ...SEARCH_QUERIES } as const
