// The single loader for bundled reference data. New files dropped into data/timetables/ or
// data/menus/ are picked up automatically; nothing else needs editing.
import type { AcademicCalendar, ExamItem, Menu, Term, Timetable } from './types'
import calendarJson from '@data/calendar.json'

const timetableFiles = import.meta.glob<Timetable>('/data/timetables/*.json', { eager: true, import: 'default' })
const menuFiles = import.meta.glob<Menu>('/data/menus/*.json', { eager: true, import: 'default' })

export const bundled = {
  calendar: calendarJson as AcademicCalendar,
  timetables: Object.values(timetableFiles),
  menus: Object.values(menuFiles),
}
export const rawFiles = { timetables: timetableFiles, menus: menuFiles }

export interface ReferenceData {
  calendar: AcademicCalendar
  timetables: Timetable[]
  menus: Menu[]
  /** Quizzes and exams from the data repo; none are bundled. */
  exams: ExamItem[]
}

// Live bindings: setReferenceData swaps in what the data repo holds, and every importer sees it.
export let calendar: AcademicCalendar = bundled.calendar
export let timetables: Timetable[] = bundled.timetables
export let menus: Menu[] = bundled.menus

export const referenceData: ReferenceData = { calendar, timetables, menus, exams: [] }

let version = 0
const listeners = new Set<() => void>()

/** Replaces the live reference data (one object, mutated in place) and tells subscribers. */
export function setReferenceData(next: ReferenceData) {
  Object.assign(referenceData, next)
  calendar = next.calendar
  timetables = next.timetables
  menus = next.menus
  version++
  for (const l of listeners) l()
}

export const dataVersion = {
  get: () => version,
  subscribe: (l: () => void) => {
    listeners.add(l)
    return () => listeners.delete(l)
  },
}

/** The term whose start–end contains the date. */
export function termFor(date: string, data: ReferenceData = referenceData): Term | undefined {
  return data.calendar.terms.find((t) => date >= t.start && date <= t.end)
}

/** The timetable for the term containing the date. */
export function timetableFor(date: string, data: ReferenceData = referenceData): Timetable | undefined {
  const term = termFor(date, data)
  return term && data.timetables.find((t) => t.term === term.id)
}

/** The menu whose valid_from–valid_to contains the date. */
export function menuFor(date: string, data: ReferenceData = referenceData): Menu | undefined {
  return data.menus.find((m) => date >= m.valid_from && date <= m.valid_to)
}

/** Course details by code, from whichever term's timetable lists it (the latest term wins). */
export function courseInfo(code: string, data: ReferenceData = referenceData) {
  for (let i = data.timetables.length - 1; i >= 0; i--) {
    const c = data.timetables[i]!.courses.find((x) => x.code === code)
    if (c) return c
  }
  return undefined
}
