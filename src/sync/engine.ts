// Silent two-way sync with the data repo: reference files down, attendance and course edits both ways.
// Runs on open, when the app comes back to the front, every 30 minutes, and a moment after each mark.
import { setReferenceData } from '@/data'
import { db, getSettings, updateSettings, type CampusDB, type CourseOverride, type StoredSession } from '@/db/schema'
import { now } from '@/lib/clock'
import { DATA_BRANCH, DATA_REPO, RECORD_FILES, isReferencePath, token as tokenStore } from './config'
import { GitHubError, getBlobText, getTree, putFile, type TreeEntry } from './github'
import { mergeRecords } from './merge'
import { buildReference } from './reference'

export type SyncOutcome = { state: 'off' } | { state: 'ok'; changed: boolean } | { state: 'error'; message: string }

/** Loads the last downloaded reference data so the app opens with it, online or not. */
export async function loadCachedReference(database: CampusDB = db): Promise<void> {
  const files = await database.remoteFiles.toArray()
  const ref = files.filter((f) => isReferencePath(f.path))
  if (ref.length) setReferenceData(buildReference(ref))
}

const bySession = (a: StoredSession, b: StoredSession) => (a.date + a.start + a.id).localeCompare(b.date + b.start + b.id)
const byOverride = (a: CourseOverride, b: CourseOverride) => (a.course + a.effectiveFrom + a.id).localeCompare(b.course + b.effectiveFrom + b.id)

async function readRemote(tok: string, entry: TreeEntry | undefined, database: CampusDB) {
  if (!entry) return undefined
  const cached = await database.remoteFiles.get(entry.path)
  if (cached?.sha === entry.sha) return cached
  const row = { path: entry.path, sha: entry.sha, json: JSON.parse(await getBlobText(tok, DATA_REPO, entry.sha)) as unknown }
  await database.remoteFiles.put(row)
  return row
}

async function syncRecords<T extends StoredSession | CourseOverride>(
  tok: string,
  tree: TreeEntry[],
  path: string,
  key: 'sessions' | 'overrides',
  table: 'sessions' | 'courseOverrides',
  order: (a: T, b: T) => number,
  database: CampusDB,
): Promise<boolean> {
  const entry = tree.find((t) => t.path === path)
  const remote = await readRemote(tok, entry, database)
  const remoteItems = ((remote?.json as Record<string, unknown> | undefined)?.[key] as T[] | undefined) ?? []
  const local = (await database.table(table).toArray()) as T[]
  const { toLocal, merged, remoteChanged } = mergeRecords(local, remoteItems, order)
  if (toLocal.length) await database.table(table).bulkPut(toLocal)
  if (remoteChanged) {
    const json = { schema_version: 1, [key]: merged }
    const text = JSON.stringify(json, null, 1) + '\n'
    const sha = await putFile(tok, DATA_REPO, DATA_BRANCH, path, text, entry?.sha, `app: update ${path}`)
    await database.remoteFiles.put({ path, sha, json })
  }
  return toLocal.length > 0
}

async function runOnce(tok: string, database: CampusDB): Promise<boolean> {
  const tree = await getTree(tok, DATA_REPO, DATA_BRANCH)
  const seen = new Set(tree.map((t) => t.path))
  const cached = await database.remoteFiles.toArray()
  let refChanged = false
  for (const c of cached) {
    if (!seen.has(c.path)) {
      await database.remoteFiles.delete(c.path)
      if (isReferencePath(c.path)) refChanged = true
    }
  }
  const shaOf = new Map(cached.map((c) => [c.path, c.sha]))
  for (const entry of tree.filter((t) => isReferencePath(t.path))) {
    if (shaOf.get(entry.path) === entry.sha) continue
    try {
      await readRemote(tok, entry, database)
      refChanged = true
    } catch (e) {
      if (e instanceof SyntaxError) continue // not JSON: skip it, keep the built-in copy
      throw e
    }
  }
  if (refChanged) await loadCachedReference(database)
  const a = await syncRecords<StoredSession>(tok, tree, RECORD_FILES.sessions, 'sessions', 'sessions', bySession, database)
  const b = await syncRecords<CourseOverride>(tok, tree, RECORD_FILES.overrides, 'overrides', 'courseOverrides', byOverride, database)
  return refChanged || a || b
}

let running: Promise<SyncOutcome> | null = null

export function syncNow(database: CampusDB = db): Promise<SyncOutcome> {
  if (running) return running
  running = (async (): Promise<SyncOutcome> => {
    const tok = tokenStore.get()
    if (!tok) return { state: 'off' }
    try {
      let changed: boolean
      try {
        changed = await runOnce(tok, database)
      } catch (e) {
        // Someone else committed between our read and write: read again and retry once.
        if (e instanceof GitHubError && (e.status === 409 || e.status === 422)) changed = await runOnce(tok, database)
        else throw e
      }
      await getSettings(database)
      await updateSettings({ lastSyncAt: now().toISOString(), syncError: undefined }, database)
      return { state: 'ok', changed }
    } catch (e) {
      const message = describe(e)
      await getSettings(database)
      await updateSettings({ syncError: message }, database)
      return { state: 'error', message }
    }
  })().finally(() => {
    running = null
  })
  return running
}

function describe(e: unknown): string {
  if (e instanceof GitHubError) {
    if (e.status === 401) return 'The token was refused. Paste a new one.'
    if (e.status === 403) return 'The token can’t write to the data repo.'
    if (e.status === 404) return 'The data repo wasn’t found, or the token can’t see it.'
    return `GitHub said: ${e.message}`
  }
  return 'Offline. Changes will sync when you’re back online.'
}

let timer: ReturnType<typeof setTimeout> | undefined

/** Syncs a moment after a change, so a run of taps becomes one commit. */
export function requestSync(delayMs = 2500) {
  if (typeof window === 'undefined' || !tokenStore.get()) return
  clearTimeout(timer)
  timer = setTimeout(() => void syncNow(), delayMs)
}
