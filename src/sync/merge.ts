// Two-way merge of records that both the phone and Claude edit. Each record carries updatedAt;
// per id, the newer copy wins. Nothing is ever deleted: an undone mark is a record with no status.

export interface Stamped {
  id: string
  updatedAt?: string
  markedAt?: string
}

export const stamp = (r: Stamped): string => r.updatedAt ?? r.markedAt ?? ''

export interface MergeResult<T> {
  /** Remote copies that are newer than the phone's, to write locally. */
  toLocal: T[]
  /** The full merged list, sorted, for the repo. */
  merged: T[]
  /** True when the repo is missing something the phone has. */
  remoteChanged: boolean
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function mergeRecords<T extends Stamped>(local: T[], remote: T[], order: (a: T, b: T) => number): MergeResult<T> {
  const remoteById = new Map(remote.map((r) => [r.id, r]))
  const localById = new Map(local.map((l) => [l.id, l]))
  const toLocal: T[] = []
  const merged: T[] = []
  let remoteChanged = false
  for (const id of new Set([...remoteById.keys(), ...localById.keys()])) {
    const r = remoteById.get(id)
    const l = localById.get(id)
    if (r && (!l || stamp(r) >= stamp(l))) {
      merged.push(r)
      if (!l || !same(l, r)) toLocal.push(r)
    } else if (l) {
      merged.push(l)
      if (!r || !same(l, r)) remoteChanged = true
    }
  }
  merged.sort(order)
  return { toLocal, merged, remoteChanged }
}
