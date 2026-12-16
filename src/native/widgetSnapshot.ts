// What the Android home-screen widget shows, worked out here so the rules live in one tested place.
// The app writes a snapshot that covers the next few days as a list of frames, one per change
// (a class starting or ending, a meal window closing, midnight). The widget only picks the frame
// in force and draws it, so it stays right while the app is closed. See design.md, "Home-screen widget".
import type { ReferenceData } from '@/data'
import type { ExamItem } from '@/data/types'
import type { CourseOverride, SessionKind, SessionStatus, StoredSession, Task } from '@/db/schema'
import { attendanceByCourse, unmarked } from '@/domain/attendance'
import { noClassReason, termOf } from '@/domain/calendar'
import { needsYou } from '@/domain/tasks'
import { mealsForDate, MEAL_LABEL } from '@/domain/meals'
import { sessionsForDate, type Session, type SessionContext } from '@/domain/sessions'
import { addDays, fromMinutes, istDate, istInstant, shortTime, toMinutes, weekday, type Weekday } from '@/domain/time'

export const SNAPSHOT_DAYS = 4
/** An exam counts as written this long after it starts. */
export const EXAM_MINUTES = 180

/** Course dots, light and dark (design.md, "Course and club colours"). */
export const COURSE_COLORS: Record<string, [string, string]> = {
  OM: ['#2f9a57', '#4cc27a'],
  MEP: ['#2f6be0', '#6a98ff'],
  ODC: ['#1394b5', '#3dbbd9'],
  WEC: ['#b1489b', '#db72c3'],
  MAC: ['#0f9688', '#36c2b1'],
  MPI: ['#d6860c', '#f0a63a'],
  MSM: ['#7957d6', '#a189ff'],
}

export interface WidgetRow {
  /** Session id; set on class rows so a tap can mark them. Exam rows have none. */
  id?: string
  /** "Thu 18" on exam rows. */
  day?: string
  time: string
  course: string
  room: string
  ended: boolean
  /** The next class or exam: its time takes the link colour. */
  next: boolean
  quiz?: boolean
  exam?: boolean
}

export interface WidgetNeed {
  text: string
  value: string
  /** Set on task lines, so the widget can hide one ticked on the phone after this snapshot was built. */
  task?: string
}

export interface WidgetMeal {
  name: string
  time: string
  /** The dishes, or null when no menu file covers the day. */
  items: string | null
}

export interface WidgetFrame {
  /** Epoch ms from which this frame is in force (until the next one). */
  at: number
  date: string
  exam: boolean
  rows: WidgetRow[]
  /** Shown when there are no rows: "No classes today", "Exam timetable not in yet". */
  empty?: string
  needs: WidgetNeed[]
  meal: WidgetMeal | null
}

export interface WidgetSession {
  date: string
  start: string
  course: string
  kind: SessionKind
  status?: SessionStatus
}

export interface WidgetSnapshot {
  v: 1
  generatedAt: string
  /** 'app' when the phone built it; 'repo' when the data repo's Action did (widget/snapshot.json). */
  by?: 'app' | 'repo'
  /** Epoch ms after which the snapshot has run out. */
  until: number
  colors: Record<string, [string, string]>
  /** The app's appearance setting; the widget uses the same mode. */
  theme: 'system' | 'light' | 'dark'
  /** Class rows' sessions, so a tap can write a full record; status is the one the app knows. */
  sessions: Record<string, WidgetSession>
  frames: WidgetFrame[]
}

export interface SnapshotInput {
  now: Date
  data: ReferenceData
  stored: StoredSession[]
  overrides: CourseOverride[]
  /** Open tasks, quizzes and exams (mail items included), as on Today's Needs you. */
  tasks?: Task[]
  theme?: 'system' | 'light' | 'dark'
  by?: 'app' | 'repo'
}

const DAY_SHORT: Record<Weekday, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' }
export const dayLabel = (date: string) => `${DAY_SHORT[weekday(date)]} ${Number(date.slice(8, 10))}`

/** The exam period holding the date (mid-term, end-term, or a no-class day labelled as exams). */
export function examPeriod(date: string, data: ReferenceData): { from: string; to: string } | null {
  const reason = noClassReason(date, data.calendar)
  if (reason?.kind !== 'exams') return null
  const term = termOf(date, data.calendar)
  if (!term) return null
  const ranges = [term.midterm_exams, term.endterm_exams, ...term.no_class_days.filter((n) => /exam/i.test(n.label))]
  return ranges.find((r) => date >= r.from && date <= r.to) ?? null
}

/** Breakfast until it ends, then lunch, snacks and dinner; after dinner, tomorrow's breakfast. */
export function mealAt(date: string, minutes: number, data: ReferenceData): WidgetMeal | null {
  const meal = mealsForDate(date, data).find((m) => minutes < toMinutes(m.end)) ?? mealsForDate(addDays(date, 1), data)[0]
  if (!meal) return null
  return {
    name: MEAL_LABEL[meal.meal],
    time: `${shortTime(meal.start)}–${shortTime(meal.end)}`,
    items: meal.items ? meal.items.map((i) => i.name).join(', ') : null,
  }
}

/** When a Needs-you task is due, said short: "5:35", "Tomorrow", "Fri 18", "Overdue". */
function dueLabel(t: Task, date: string): string {
  if (t.due! < date) return 'Overdue'
  if (t.due === date) return t.dueTime ? shortTime(t.dueTime) : 'Today'
  if (t.due === addDays(date, 1)) return 'Tomorrow'
  return dayLabel(t.due!)
}

/** Today's Needs-you tasks at a moment. A quiz or exam leaves once it has started; other work stays until ticked. */
export function taskNeeds(tasks: Task[], date: string, minutes: number): WidgetNeed[] {
  return needsYou(tasks, date)
    .filter((t) => !((t.type === 'quiz' || t.type === 'exam') && (t.due! < date || (t.due === date && !!t.dueTime && toMinutes(t.dueTime) <= minutes))))
    .map((t) => ({ text: t.title, value: dueLabel(t, date), task: t.id }))
}

function needsFor(date: string, minutes: number, ctx: SessionContext, tasks: Task[] = []): WidgetNeed[] {
  const out: WidgetNeed[] = taskNeeds(tasks, date, minutes)
  for (const a of attendanceByCourse(date, ctx).values()) {
    if (a.left === 0) continue
    if (a.display.kind === 'short') out.push({ text: `${a.course} short by ${a.display.by}`, value: `−${a.display.by}` })
    else if (a.display.kind === 'cantMiss') out.push({ text: `${a.course} can’t miss another`, value: '0' })
    else if (a.display.urgent) out.push({ text: `${a.course} can miss 1 more`, value: '1' })
  }
  // Classes from the last two days that were never marked: the widget only marks today's.
  const asOf = istInstant(date, fromMinutes(Math.min(minutes, 23 * 60 + 59)))
  const earlier = [2, 1].flatMap((n) => unmarked(sessionsForDate(addDays(date, -n), ctx).filter((s) => s.status !== 'cancelled'), asOf))
  if (earlier.length) out.push({ text: earlier.length === 1 ? 'An earlier class to mark' : `${earlier.length} earlier classes to mark`, value: String(earlier.length) })
  return out
}

function quizIds(sessions: Session[], items: ExamItem[]): Set<string> {
  const ids = new Set<string>()
  for (const q of items) {
    if (q.type !== 'quiz' || !q.course) continue
    const same = sessions.filter((s) => s.course === q.course && s.date === q.date)
    const s = same.find((x) => q.time && x.start === q.time) ?? same[0]
    if (s) ids.add(s.id)
  }
  return ids
}

interface DayPlan {
  date: string
  boundaries: number[]
  frameAt: (minutes: number) => Omit<WidgetFrame, 'at' | 'date'>
}

const taskStarts = (tasks: Task[] = [], date: string) => tasks.filter((t) => t.due === date && t.dueTime).map((t) => toMinutes(t.dueTime!))

function planDay(date: string, input: SnapshotInput, sessionsOut: Record<string, WidgetSession>): DayPlan {
  const ctx: SessionContext = { data: input.data, stored: input.stored, overrides: input.overrides }
  const mealEnds = mealsForDate(date, input.data).map((m) => toMinutes(m.end))
  const period = examPeriod(date, input.data)

  if (period) {
    const exams = input.data.exams
      .filter((e) => e.type === 'exam' && e.date >= period.from && e.date <= period.to)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''))
    const todaysEnds = exams.filter((e) => e.date === date && e.time).map((e) => toMinutes(e.time!) + EXAM_MINUTES)
    return {
      date,
      boundaries: [0, ...mealEnds, ...todaysEnds, ...taskStarts(input.tasks, date)],
      frameAt: (m) => {
        const written = (e: ExamItem) => e.date < date || (e.date === date && !!e.time && toMinutes(e.time) + EXAM_MINUTES <= m)
        const firstOpen = exams.find((e) => !written(e))
        const rows: WidgetRow[] = exams.map((e) => ({
          day: dayLabel(e.date),
          time: e.time ? shortTime(e.time) : '',
          course: e.course ?? e.title,
          room: e.room ?? '',
          ended: written(e),
          next: e === firstOpen,
          exam: true,
        }))
        return { exam: true, rows, empty: rows.length ? undefined : 'Exam timetable not in yet', needs: needsFor(date, m, ctx, input.tasks), meal: mealAt(date, m, input.data) }
      },
    }
  }

  const sessions = sessionsForDate(date, ctx).filter((s) => s.status !== 'cancelled')
  for (const s of sessions) sessionsOut[s.id] = { date: s.date, start: s.start, course: s.course, kind: s.kind, ...(s.status ? { status: s.status } : {}) }
  const quizzes = quizIds(sessions, input.data.exams)
  const reason = noClassReason(date, input.data.calendar)
  const empty = reason && 'label' in reason ? reason.label : 'No classes today'
  return {
    date,
    boundaries: [0, ...mealEnds, ...sessions.flatMap((s) => [toMinutes(s.start), toMinutes(s.end)]), ...taskStarts(input.tasks, date)],
    frameAt: (m) => {
      const firstOpen = sessions.find((s) => toMinutes(s.end) > m)
      const rows: WidgetRow[] = sessions.map((s) => ({
        id: s.id,
        time: shortTime(s.start),
        course: s.course,
        room: s.room,
        ended: toMinutes(s.end) <= m,
        next: s === firstOpen,
        ...(quizzes.has(s.id) ? { quiz: true } : {}),
      }))
      return { exam: false, rows, empty: rows.length ? undefined : empty, needs: needsFor(date, m, ctx, input.tasks), meal: mealAt(date, m, input.data) }
    },
  }
}

export function buildWidgetSnapshot(input: SnapshotInput): WidgetSnapshot {
  const today = istDate(input.now)
  const sessions: Record<string, WidgetSession> = {}
  const frames: WidgetFrame[] = []
  for (let i = 0; i < SNAPSHOT_DAYS; i++) {
    const plan = planDay(addDays(today, i), input, sessions)
    const marks = [...new Set(plan.boundaries)].filter((m) => m >= 0 && m < 24 * 60).sort((a, b) => a - b)
    for (const m of marks) frames.push({ at: istInstant(plan.date, fromMinutes(m)).getTime(), date: plan.date, ...plan.frameAt(m) })
  }
  // Drop frames identical to the one before, so the widget redraws only when something changes.
  const same = (a: WidgetFrame, b: WidgetFrame) => JSON.stringify({ ...a, at: 0 }) === JSON.stringify({ ...b, at: 0 })
  const kept = frames.filter((f, i) => i === 0 || !same(f, frames[i - 1]!))
  return {
    v: 1,
    generatedAt: input.now.toISOString(),
    by: input.by ?? 'app',
    until: istInstant(addDays(today, SNAPSHOT_DAYS)).getTime(),
    colors: COURSE_COLORS,
    theme: input.theme ?? 'system',
    sessions,
    frames: kept,
  }
}

/** The frame in force at a time: the last one that has started. */
export function frameAt(s: WidgetSnapshot, t: number): WidgetFrame | undefined {
  let pick: WidgetFrame | undefined
  for (const f of s.frames) if (f.at <= t) pick = f
  return pick
}
