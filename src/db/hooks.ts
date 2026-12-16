import { useLiveQuery } from 'dexie-react-hooks'
import { referenceData } from '@/data'
import { examTasks } from '@/domain/examTasks'
import { db, type AppSettings, type Club, type ClubEvent, type CourseOverride, type StoredSession, type Task } from './schema'

export interface UserData {
  settings?: AppSettings
  sessions: StoredSession[]
  overrides: CourseOverride[]
  tasks: Task[]
  clubEvents: ClubEvent[]
  clubs: Club[]
}

export { examTaskId, examTasks } from '@/domain/examTasks'

/** Everything the user has stored, kept live. Undefined until the first read finishes. */
export function useUserData(): UserData | undefined {
  return useLiveQuery(async () => {
    const [settings, sessions, overrides, tasks, clubEvents, clubs] = await Promise.all([
      db.settings.get('app'),
      db.sessions.toArray(),
      db.courseOverrides.toArray(),
      db.tasks.toArray(),
      db.clubEvents.toArray(),
      db.clubs.toArray(),
    ])
    const fromMail = examTasks(referenceData.exams, tasks)
    const mailIds = new Set(fromMail.map((t) => t.id))
    return { settings, sessions, overrides, tasks: [...tasks.filter((t) => !mailIds.has(t.id)), ...fromMail], clubEvents, clubs }
  })
}
