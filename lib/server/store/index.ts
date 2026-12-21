// Picks the data-access adapter for the custom backend. Server only.
//   CUSTOM_DB_DRIVER=sqlite   (default) file at CUSTOM_DB_PATH, built into Node
//   CUSTOM_DB_DRIVER=postgres connection string in CUSTOM_DB_URL
import type { Store } from './types'
import { sqliteStore } from './sqlite'
import { postgresStore } from './postgres'

export type { Store, StoreOps } from './types'

export type DbDriver = 'sqlite' | 'postgres'

export function getDbDriver(): DbDriver {
  const value = (process.env.CUSTOM_DB_DRIVER || 'sqlite').trim().toLowerCase()
  if (value === 'sqlite' || value === 'postgres') return value
  throw new Error('CUSTOM_DB_DRIVER must be "sqlite" or "postgres"')
}

export function getStore(): Store {
  return getDbDriver() === 'postgres' ? postgresStore : sqliteStore
}
