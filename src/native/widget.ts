// The bridge to the Android home-screen widget (android/.../CampusWidget*.java).
// The app hands the widget a snapshot of the next few days and the data-repo token. Taps on the
// widget's Present and Absent pills are queued on the phone (and pushed to the data repo by the
// widget itself when it can); the app takes the queue on open and writes those marks here too.
import { registerPlugin } from '@capacitor/core'
import { referenceData } from '@/data'
import { examTasks } from '@/db/hooks'
import { db, type CampusDB, type SessionKind, type SessionStatus, type StoredSession } from '@/db/schema'
import { now } from '@/lib/clock'
import { requestSync } from '@/sync/engine'
import { token } from '@/sync/config'
import { isNative } from './updater'
import { buildWidgetSnapshot } from './widgetSnapshot'

export interface WidgetMark {
  id: string
  date: string
  start: string
  course: string
  kind: SessionKind
  status: Extract<SessionStatus, 'present' | 'absent'>
  markedAt: string
}

interface CampusWidgetPlugin {
  update(o: { snapshot: string; token: string | null; doneTasks: string[] }): Promise<void>
  takeMarks(): Promise<{ marks: WidgetMark[] }>
}

const plugin = registerPlugin<CampusWidgetPlugin>('CampusWidget')

/** Writes the widget's taps into the app's records. A newer record already here wins. */
export async function applyWidgetMarks(marks: WidgetMark[], database: CampusDB = db): Promise<number> {
  let applied = 0
  for (const m of marks) {
    const before = await database.sessions.get(m.id)
    if (before?.updatedAt && before.updatedAt > m.markedAt) continue
    const next: StoredSession = {
      ...(before ?? { id: m.id, date: m.date, start: m.start, course: m.course, kind: m.kind }),
      status: m.status,
      markedAt: m.markedAt,
      updatedAt: m.markedAt,
      source: undefined,
    }
    await database.sessions.put(next)
    applied++
  }
  return applied
}

/** Takes the widget's queued taps, then gives it a fresh snapshot. Does nothing outside the Android app. */
export async function refreshWidget(database: CampusDB = db): Promise<void> {
  if (!isNative()) return
  try {
    const { marks } = await plugin.takeMarks()
    if (marks.length && (await applyWidgetMarks(marks, database))) requestSync()
    const [stored, overrides, settings, local] = await Promise.all([database.sessions.toArray(), database.courseOverrides.toArray(), database.settings.get('app'), database.tasks.toArray()])
    const fromMail = examTasks(referenceData.exams, local)
    const mailIds = new Set(fromMail.map((t) => t.id))
    const tasks = [...local.filter((t) => !mailIds.has(t.id)), ...fromMail]
    const snapshot = buildWidgetSnapshot({ now: now(), data: referenceData, stored, overrides, tasks, theme: settings?.theme ?? 'system' })
    await plugin.update({ snapshot: JSON.stringify(snapshot), token: token.get(), doneTasks: tasks.filter((t) => t.doneAt).map((t) => t.id) })
  } catch {
    // An older APK without the widget, or the widget isn't placed: nothing to do.
  }
}
