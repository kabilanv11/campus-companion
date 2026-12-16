import { describe, expect, it } from 'vitest'
import 'fake-indexeddb/auto'
import { referenceData, type ReferenceData } from '@/data'
import type { ExamItem } from '@/data/types'
import { CampusDB, type StoredSession, type Task } from '@/db/schema'
import { examTasks } from '@/db/hooks'
import { applyWidgetMarks } from '@/native/widget'
import { buildWidgetSnapshot, examPeriod, frameAt, mealAt, type WidgetSnapshot } from '@/native/widgetSnapshot'
import { termSessions } from '@/domain/attendance'
import { at, ctx, mark } from './helpers'

const withExams = (exams: ExamItem[]): ReferenceData => ({ ...referenceData, exams })
const snap = (now: Date, data: ReferenceData = referenceData, stored: StoredSession[] = []) => buildWidgetSnapshot({ now, data, stored, overrides: [] })
const frame = (s: WidgetSnapshot, date: string, time: string) => frameAt(s, at(date, time).getTime())!

describe('widget snapshot: class days', () => {
  it('Wed 14 Oct at 13:00: MPI ended and unmarked, OM is next, lunch is the meal', () => {
    const s = snap(at('2026-10-14', '13:00'))
    const f = frame(s, '2026-10-14', '13:00')
    expect(f.exam).toBe(false)
    expect(f.rows.map((r) => [r.course, r.time, r.ended, r.next])).toEqual([
      ['MPI', '10:15', true, false],
      ['OM', '12:00', false, true],
      ['MSM', '2:15', false, false],
      ['MEP', '4:00', false, false],
    ])
    expect(f.rows[0]!.id).toBe('2026-10-14_II_MPI')
    expect(s.sessions['2026-10-14_II_MPI']).toMatchObject({ course: 'MPI', kind: 'regular', start: '10:15' })
    expect(f.meal?.name).toBe('Lunch')
  })

  it('moves to the next frame when a class ends, and covers the coming days', () => {
    const s = snap(at('2026-10-14', '09:00'))
    expect(frame(s, '2026-10-14', '13:31').rows.find((r) => r.course === 'OM')?.ended).toBe(true)
    expect(frame(s, '2026-10-15', '09:00').date).toBe('2026-10-15')
    expect(s.until).toBe(at('2026-10-18').getTime())
  })

  it('leaves cancelled classes out and carries known statuses', () => {
    const s = snap(at('2026-10-14', '18:00'), referenceData, [mark('2026-10-14_II_MPI', 'present'), mark('2026-10-14_III_OM', 'cancelled')])
    expect(frame(s, '2026-10-14', '18:00').rows.map((r) => r.course)).toEqual(['MPI', 'MSM', 'MEP'])
    expect(s.sessions['2026-10-14_II_MPI']?.status).toBe('present')
  })

  it('tags the class row of a quiz from the exams data', () => {
    const data = withExams([{ id: 'om-quiz', type: 'quiz', title: 'OM quiz', course: 'OM', date: '2026-10-14' }])
    const f = frame(snap(at('2026-10-14', '08:00'), data), '2026-10-14', '08:00')
    expect(f.rows.filter((r) => r.quiz).map((r) => r.course)).toEqual(['OM'])
  })

  it('says why a day has no classes', () => {
    const f = frame(snap(at('2026-10-18', '09:00')), '2026-10-18', '09:00')
    expect(f.rows).toEqual([])
    expect(f.empty).toBeTruthy()
  })

  it('carries the app’s appearance setting for the widget', () => {
    expect(snap(at('2026-10-14', '08:00')).theme).toBe('system')
    expect(buildWidgetSnapshot({ now: at('2026-10-14', '08:00'), data: referenceData, stored: [], overrides: [], theme: 'light' }).theme).toBe('light')
  })

  it('shows the meal for the time of day, and tomorrow’s breakfast after dinner', () => {
    expect(mealAt('2026-10-14', 21 * 60 + 45, referenceData)?.name).toBe('Breakfast')
    expect(mealAt('2026-10-14', 15 * 60, referenceData)?.name).toBe('Snacks')
  })

  it('needs-you lines: a course that can’t miss another, but no line for earlier unmarked classes', () => {
    const mpi = termSessions('2026-10-31', ctx()).filter((x) => x.course === 'MPI').slice(0, 4)
    const absences = mpi.map((x) => mark(x.id, 'absent'))
    const f = frame(snap(at('2026-10-14', '09:00'), referenceData, absences), '2026-10-14', '09:00')
    expect(f.needs.map((n) => n.text)).toContain('MPI can’t miss another')
    expect(f.needs.some((n) => /earlier class/.test(n.text))).toBe(false)
  })
  it('needs-you lines: quizzes, exams and work due, ahead of attendance, until a quiz starts', () => {
    const quiz: ExamItem = { id: 'mac-quiz-4', type: 'quiz', title: 'MAC quiz 4', course: 'MAC', date: '2026-10-16', time: '17:35' }
    const essay: Task = { id: 't1', title: 'ODC essay', type: 'assignment', due: '2026-10-13', createdAt: '2026-10-01T00:00:00.000Z' }
    const later: ExamItem = { id: 'om-exam', type: 'exam', title: 'OM exam', course: 'OM', date: '2026-10-30' }
    const tasks = [essay, ...examTasks([quiz, later], [])]
    const s = buildWidgetSnapshot({ now: at('2026-10-14', '09:00'), data: referenceData, stored: [], overrides: [], tasks })
    const wed = frame(s, '2026-10-14', '09:00').needs
    expect(wed.slice(0, 2)).toEqual([{ text: 'ODC essay', value: 'Overdue', task: 't1' }, { text: 'MAC quiz 4', value: 'Fri 16', task: 'mail:mac-quiz-4' }])
    expect(wed.some((n) => n.text === 'OM exam')).toBe(false)
    expect(frame(s, '2026-10-15', '09:00').needs.find((n) => n.text === 'MAC quiz 4')?.value).toBe('Tomorrow')
    expect(frame(s, '2026-10-16', '17:00').needs.find((n) => n.text === 'MAC quiz 4')?.value).toBe('5:35')
    expect(frame(s, '2026-10-16', '17:40').needs.some((n) => n.text === 'MAC quiz 4')).toBe(false)
    const ticked = buildWidgetSnapshot({ now: at('2026-10-14', '09:00'), data: referenceData, stored: [], overrides: [], tasks: [{ ...essay, doneAt: '2026-10-14T00:00:00.000Z' }] })
    expect(frame(ticked, '2026-10-14', '09:00').needs.some((n) => n.text === 'ODC essay')).toBe(false)
  })
})

describe('widget snapshot: exam mode', () => {
  const exams: ExamItem[] = [
    { id: 'om-end', type: 'exam', title: 'OM end-term', course: 'OM', date: '2026-12-21', time: '09:30', room: 'G-6' },
    { id: 'mac-end', type: 'exam', title: 'MAC end-term', course: 'MAC', date: '2026-12-22', time: '14:00', room: 'G-7' },
    { id: 'mac-quiz', type: 'quiz', title: 'MAC quiz', course: 'MAC', date: '2026-12-18' },
  ]

  it('knows the end-term exam period', () => {
    expect(examPeriod('2026-12-21', referenceData)).toEqual({ from: '2026-12-20', to: '2026-12-24' })
    expect(examPeriod('2026-12-16', referenceData)).toBeNull()
  })

  it('lists the period’s exams in place of classes, fading those written', () => {
    const s = snap(at('2026-12-21', '08:00'), withExams(exams))
    const morning = frame(s, '2026-12-21', '08:00')
    expect(morning.exam).toBe(true)
    expect(morning.rows.map((r) => [r.day, r.time, r.course, r.room, r.ended, r.next])).toEqual([
      ['Mon 21', '9:30', 'OM', 'G-6', false, true],
      ['Tue 22', '2:00', 'MAC', 'G-7', false, false],
    ])
    expect(morning.rows.every((r) => !r.id)).toBe(true)
    const after = frame(s, '2026-12-21', '13:00')
    expect(after.rows.map((r) => [r.course, r.ended, r.next])).toEqual([
      ['OM', true, false],
      ['MAC', false, true],
    ])
    expect(after.meal?.name).toBe('Lunch')
  })

  it('goes back to classes when the period ends', () => {
    expect(frame(snap(at('2026-12-24', '20:00'), withExams(exams)), '2026-12-25', '08:00').exam).toBe(false)
  })

  it('says so when the exam timetable isn’t in yet', () => {
    const f = frame(snap(at('2026-12-20', '09:00')), '2026-12-20', '09:00')
    expect(f.exam).toBe(true)
    expect(f.empty).toBe('Exam timetable not in yet')
  })
})

describe('widget taps', () => {
  it('writes queued marks, unless the phone has a newer record', async () => {
    const database = new CampusDB(`w-${crypto.randomUUID()}`)
    await database.sessions.put({ ...mark('2026-10-14_III_OM', 'absent'), updatedAt: '2026-10-14T12:00:00.000Z' })
    const n = await applyWidgetMarks(
      [
        { id: '2026-10-14_II_MPI', date: '2026-10-14', start: '10:15', course: 'MPI', kind: 'regular', status: 'present', markedAt: '2026-10-14T07:00:00.000Z' },
        { id: '2026-10-14_III_OM', date: '2026-10-14', start: '12:00', course: 'OM', kind: 'regular', status: 'present', markedAt: '2026-10-14T09:00:00.000Z' },
      ],
      database,
    )
    expect(n).toBe(1)
    expect(await database.sessions.get('2026-10-14_II_MPI')).toMatchObject({ status: 'present', updatedAt: '2026-10-14T07:00:00.000Z' })
    expect((await database.sessions.get('2026-10-14_III_OM'))?.status).toBe('absent')
  })
})
