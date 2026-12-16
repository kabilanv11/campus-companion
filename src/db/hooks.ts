import { useLiveQuery } from 'dexie-react-hooks'
import { referenceData } from '@/data'
import type { ExamItem } from '@/data/types'
import { db, type AppSettings, type Club, type ClubEvent, type CourseOverride, type StoredSession, type Task } from './schema'

export interface UserData {
  settings?: AppSettings
  sessions: StoredSession[]
  overrides: CourseOverride[]
  tasks: Task[]
  clubEvents: ClubEvent[]
  clubs: Club[]
}

export const examTaskId = (id: string) => `mail:${id}`

/** Quizzes and exams from the data repo, as tasks. A tick is kept on this phone only. */
export function examTasks(items: ExamItem[], local: Task[]): Task[] {
  const done = new Map(local.map((t) => [t.id, t.doneAt]))
  return items.map((i) => ({
    id: examTaskId(i.id),
    title: i.title,
    course: i.course,
    type: i.type,
    due: i.date,
    dueTime: i.time,
    doneAt: done.get(examTaskId(i.id)),
    createdAt: i.updatedAt ?? `${i.date}T00:00:00.000Z`,
  }))
}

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
