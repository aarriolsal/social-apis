// The keys of the texts, from the Spanish catalog: one that doesn't exist doesn't compile.
import 'i18next'
import type es from './locales/es.json'

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: typeof es }
  }
}
