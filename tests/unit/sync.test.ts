import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bundled, referenceData } from '@/data'
import { CampusDB, type StoredSession } from '@/db/schema'
import { examTasks } from '@/db/hooks'
import { decodeBase64, encodeBase64 } from '@/sync/github'
import { mergeRecords } from '@/sync/merge'
import { buildReference } from '@/sync/reference'
import { loadCachedReference, syncNow } from '@/sync/engine'

const s = (id: string, status: StoredSession['status'], updatedAt?: string): StoredSession => {
  const [date, , course] = id.split('_') as [string, string, string]
  return { id, date, start: '10:15', course, kind: 'regular', status, updatedAt }
}
const order = (a: StoredSession, b: StoredSession) => a.id.localeCompare(b.id)

describe('mergeRecords', () => {
  it('takes the newer copy of each record and keeps records only one side has', () => {
    const local = [s('2026-12-16_II_MPI', 'present', '2026-12-16T06:00:00Z'), s('2026-12-15_II_ODC', 'absent', '2026-12-15T06:00:00Z')]
    const remote = [s('2026-12-16_II_MPI', 'absent', '2026-12-16T07:00:00Z'), s('2026-12-14_V_MEP', 'cancelled', '2026-12-14T03:00:00Z')]
    const r = mergeRecords(local, remote, order)
    expect(r.merged.map((x) => x.status)).toEqual(['cancelled', 'absent', 'absent'])
    expect(r.toLocal.map((x) => x.id)).toEqual(['2026-12-16_II_MPI', '2026-12-14_V_MEP'])
    expect(r.remoteChanged).toBe(true) // ODC is only on the phone
  })

  it('reports nothing to push when the repo already matches', () => {
    const both = [s('2026-12-16_II_MPI', 'present', '2026-12-16T06:00:00Z')]
    const r = mergeRecords(both, structuredClone(both), order)
    expect(r.remoteChanged).toBe(false)
    expect(r.toLocal).toEqual([])
  })

  it('lets an old phone mark with no stamp lose to a stamped repo copy', () => {
    const r = mergeRecords([s('2026-12-16_II_MPI', 'present')], [s('2026-12-16_II_MPI', 'absent', '2026-12-16T07:00:00Z')], order)
    expect(r.merged[0]!.status).toBe('absent')
    expect(r.remoteChanged).toBe(false)
  })
})

describe('base64', () => {
  it('round-trips non-ASCII text', () => {
    const t = 'Café · ₹120 — दाल'
    expect(decodeBase64(encodeBase64(t))).toBe(t)
  })
})

describe('buildReference', () => {
  it('uses a valid remote file over the built-in one and skips an invalid one', () => {
    const menu = structuredClone(bundled.menus[0]!)
    menu.days.mon.lunch = ['Remote dal']
    const ref = buildReference([
      { path: `menus/${menu.valid_from.slice(0, 7)}.json`, sha: 'a', json: menu },
      { path: 'timetables/term-II.json', sha: 'b', json: { broken: true } },
      { path: 'exams.json', sha: 'c', json: { schema_version: 1, items: [{ id: 'q1', type: 'quiz', title: 'MAC quiz', course: 'MAC', date: '2026-12-18' }] } },
    ])
    expect(ref.menus.find((m) => m.valid_from === menu.valid_from)!.days.mon.lunch).toEqual(['Remote dal'])
    expect(ref.menus).toHaveLength(bundled.menus.length)
    expect(ref.timetables).toEqual(bundled.timetables)
    expect(ref.exams.map((e) => e.id)).toEqual(['q1'])
  })

  it('turns exam items into tasks that keep a tick made on the phone', () => {
    const tasks = examTasks([{ id: 'q1', type: 'quiz', title: 'MAC quiz', course: 'MAC', date: '2026-12-18', time: '10:15' }], [
      { id: 'mail:q1', title: 'x', type: 'quiz', createdAt: '', doneAt: '2026-12-18T05:00:00Z' },
    ])
    expect(tasks[0]).toMatchObject({ id: 'mail:q1', type: 'quiz', due: '2026-12-18', dueTime: '10:15', doneAt: '2026-12-18T05:00:00Z' })
  })
})

/** A tiny in-memory GitHub: a tree of blobs, and PUT that checks the sha it replaces. */
function fakeGitHub(files: Record<string, unknown>) {
  const blobs = new Map<string, string>()
  const tree = new Map<string, string>()
  let n = 0
  const put = (path: string, text: string) => {
    const sha = `sha${++n}`
    blobs.set(sha, text)
    tree.set(path, sha)
    return sha
  }
  for (const [p, j] of Object.entries(files)) put(p, JSON.stringify(j))
  const puts: string[] = []
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const u = new URL(url)
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
    if (u.pathname.includes('/git/trees/')) return json({ tree: [...tree].map(([path, sha]) => ({ path, sha, type: 'blob' })) })
    const blob = u.pathname.match(/\/git\/blobs\/(.+)$/)
    if (blob) return json({ content: encodeBase64(blobs.get(blob[1]!)!) })
    const file = u.pathname.match(/\/contents\/(.+)$/)
    if (file && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body)) as { content: string; sha?: string }
      if (tree.get(file[1]!) !== body.sha) return json({ message: 'sha mismatch' }, 409)
      puts.push(file[1]!)
      return json({ content: { sha: put(file[1]!, decodeBase64(body.content)) } })
    }
    return json({ message: 'Not Found' }, 404)
  })
  return { fetchMock, puts, read: (p: string) => JSON.parse(blobs.get(tree.get(p)!)!) as Record<string, unknown> }
}

describe('syncNow', () => {
  beforeEach(() => {
    const store = new Map<string, string>([['campus-data-token', 'tok']])
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('pushes phone marks, pulls chat marks and new exams, and is quiet on a second run', async () => {
    const gh = fakeGitHub({
      'exams.json': { schema_version: 1, items: [{ id: 'q1', type: 'quiz', title: 'MAC quiz', course: 'MAC', date: '2026-12-18' }] },
      'sessions.json': { schema_version: 1, sessions: [{ ...s('2026-12-15_II_ODC', 'absent', '2026-12-15T09:00:00Z'), source: { by: 'chat' } }] },
      'overrides.json': { schema_version: 1, overrides: [] },
    })
    vi.stubGlobal('fetch', gh.fetchMock)
    const db = new CampusDB(`s-${crypto.randomUUID()}`)
    await db.sessions.put(s('2026-12-16_II_MPI', 'present', '2026-12-16T06:00:00Z'))

    expect(await syncNow(db)).toEqual({ state: 'ok', changed: true })
    expect(gh.puts).toEqual(['sessions.json'])
    expect((gh.read('sessions.json').sessions as StoredSession[]).map((x) => x.id)).toEqual(['2026-12-15_II_ODC', '2026-12-16_II_MPI'])
    expect((await db.sessions.get('2026-12-15_II_ODC'))?.status).toBe('absent')
    expect(referenceData.exams.map((e) => e.id)).toEqual(['q1'])
    expect((await db.settings.get('app'))?.lastSyncAt).toBeTruthy()

    expect(await syncNow(db)).toEqual({ state: 'ok', changed: false })
    expect(gh.puts).toHaveLength(1)

    // A fresh start offline opens with the downloaded exams.
    referenceData.exams = []
    await loadCachedReference(db)
    expect(referenceData.exams).toHaveLength(1)
  })

  it('records a readable error and keeps local data when offline', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    const db = new CampusDB(`s-${crypto.randomUUID()}`)
    await db.sessions.put(s('2026-12-16_II_MPI', 'present', '2026-12-16T06:00:00Z'))
    const r = await syncNow(db)
    expect(r.state).toBe('error')
    expect((await db.settings.get('app'))?.syncError).toMatch(/Offline/)
    expect(await db.sessions.count()).toBe(1)
  })

  it('does nothing without a token', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
    expect(await syncNow(new CampusDB(`s-${crypto.randomUUID()}`))).toEqual({ state: 'off' })
  })
})
