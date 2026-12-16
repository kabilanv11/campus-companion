import type { ExamItem } from '@/data/types'
import type { Task } from '@/db/schema'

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
