// Turns the data repo's reference files into ReferenceData. A file that fails validation is skipped,
// so a bad commit can never blank the app: the built-in copy stays in its place.
import { bundled, type ReferenceData } from '@/data'
import type { AcademicCalendar, ExamsFile, Menu, Timetable } from '@/data/types'
import { validateCalendar, validateExams, validateMenu, validateTimetable } from '@/data/validate'

export interface RemoteFile {
  path: string
  sha: string
  json: unknown
}

export function errorsFor(path: string, json: unknown): string[] {
  if (path === 'calendar.json') return validateCalendar(json)
  if (path === 'exams.json') return validateExams(json)
  if (path.startsWith('timetables/')) return validateTimetable(json)
  if (path.startsWith('menus/')) return validateMenu(json)
  return []
}

/** Built-in data, with each valid remote file replacing its built-in match (same term, same month). */
export function buildReference(files: RemoteFile[]): ReferenceData {
  const ok = files.filter((f) => errorsFor(f.path, f.json).length === 0)
  const timetables = new Map(bundled.timetables.map((t) => [t.term, t]))
  const menus = new Map(bundled.menus.map((m) => [m.valid_from, m]))
  let calendar = bundled.calendar
  let exams: ExamsFile['items'] = []
  for (const f of ok) {
    if (f.path === 'calendar.json') calendar = f.json as AcademicCalendar
    else if (f.path === 'exams.json') exams = (f.json as ExamsFile).items
    else if (f.path.startsWith('timetables/')) timetables.set((f.json as Timetable).term, f.json as Timetable)
    else if (f.path.startsWith('menus/')) menus.set((f.json as Menu).valid_from, f.json as Menu)
  }
  const sortedMenus = [...menus.values()].sort((a, b) => a.valid_from.localeCompare(b.valid_from))
  const sortedTerms = [...timetables.values()].sort((a, b) => termRank(a.term) - termRank(b.term))
  return { calendar, timetables: sortedTerms, menus: sortedMenus, exams: [...exams].sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? ''))) }
}

const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 }
const termRank = (t: string) => ROMAN[t] ?? 99
