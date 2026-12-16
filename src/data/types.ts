// Schemas of the bundled reference data in /data. New terms and menus must follow these.
import type { Weekday } from '@/domain/time'

export type FacultyApplies = 'all' | 'pre_midterm' | 'post_midterm'

export interface Course {
  code: string
  name: string
  credits: number
  length: 'full' | 'half'
  total_sessions: number
  runs?: 'pre_midterm' | 'post_midterm'
  faculty: { abbr: string; name: string; applies: FacultyApplies }[]
}

export interface Slot {
  id: string
  start: string
  end: string
}

export interface Timetable {
  schema_version: 1
  term: string
  section: string
  location: { building: string; room: string }
  session_length_minutes: number
  slots: Slot[]
  courses: Course[]
  /** `applies` limits an entry to one half of the term, for slots that move at the mid-term. Omitted means all term. */
  weekly: { day: Weekday; slot: string; course: string; applies?: FacultyApplies }[]
}

export type MealName = 'breakfast' | 'lunch' | 'snacks' | 'dinner'
export const MEALS: MealName[] = ['breakfast', 'lunch', 'snacks', 'dinner']

export interface Menu {
  schema_version: 1
  valid_from: string
  valid_to: string
  repeats: 'weekly'
  meal_times: Record<MealName, { start: string; end: string }>
  always_included: Record<MealName, string[]>
  days: Record<Weekday, Record<MealName, string[]>>
}

export interface DateRange {
  from: string
  to: string
}

/** A dated line on the calendar. `date` is 'YYYY-MM-DD', or 'YYYY-MM' when only the month is known. */
export interface CalendarEvent {
  date: string
  to?: string
  label: string
}

export interface Term {
  id: string
  start: string
  end: string
  last_class_day?: string
  midterm_exams: DateRange
  classes_resume: string
  endterm_exams: DateRange
  no_class_days: (DateRange & { label: string })[]
  events: CalendarEvent[]
}

export interface AcademicCalendar {
  schema_version: 1
  terms: Term[]
  breaks: (DateRange & { label: string })[]
  /** Results and the next year's start, listed after the last term. */
  after_terms?: CalendarEvent[]
}

/** Quizzes, exams and deadlines that arrive by mail. Lives only in the data repo (exams.json). */
export interface ExamItem {
  id: string
  type: 'quiz' | 'exam' | 'assignment' | 'other'
  title: string
  course?: string
  date: string
  time?: string
  room?: string
  /** The mail it came from. */
  source?: { subject: string; url?: string }
  updatedAt?: string
}

export interface ExamsFile {
  schema_version: 1
  items: ExamItem[]
}
