import type { ElementPosition, PositionKey } from './types'

export type Positions = Partial<Record<PositionKey, ElementPosition>>

// Removes undefined fields and empty entries. Firestore rejects undefined values and
// the compile API validates every field it receives.
export function cleanPositions(positions: Positions | undefined | null): Positions {
  const out: Positions = {}
  if (!positions) return out
  for (const [key, pos] of Object.entries(positions)) {
    if (!pos) continue
    const entry: Record<string, unknown> = {}
    for (const [field, value] of Object.entries(pos)) {
      if (value !== undefined && value !== null && value !== '') entry[field] = value
    }
    if (Object.keys(entry).length > 0) out[key as PositionKey] = entry as ElementPosition
  }
  return out
}

// Template defaults first, then the user's overrides for their own copy.
export function mergePositions(base: Positions | undefined, overrides: Positions | undefined): Positions {
  const merged: Positions = { ...cleanPositions(base) }
  for (const [key, pos] of Object.entries(cleanPositions(overrides))) {
    merged[key as PositionKey] = { ...merged[key as PositionKey], ...pos }
  }
  return merged
}
