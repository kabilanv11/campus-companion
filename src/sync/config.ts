// Where the live data lives. The app reads and writes this private repo with a token you paste once.
export const DATA_REPO = 'kabilanv11/campus-data'
export const DATA_BRANCH = 'main'

/** Files the app syncs both ways. Everything else in the repo is read-only reference data. */
export const RECORD_FILES = { sessions: 'sessions.json', overrides: 'overrides.json' } as const

/** Reference data the app reads from the repo; a valid remote file wins over the copy built into the app. */
export function isReferencePath(path: string): boolean {
  return path === 'calendar.json' || path === 'exams.json' || /^timetables\/[^/]+\.json$/.test(path) || /^menus\/[^/]+\.json$/.test(path)
}

const TOKEN_KEY = 'campus-data-token'

/** The token is kept out of the database so it never lands in a backup file. */
export const token = {
  get: (): string | null => {
    try {
      return localStorage.getItem(TOKEN_KEY)
    } catch {
      return null
    }
  },
  set: (v: string | null) => (v ? localStorage.setItem(TOKEN_KEY, v.trim()) : localStorage.removeItem(TOKEN_KEY)),
}
