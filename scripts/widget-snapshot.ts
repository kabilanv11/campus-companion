/// <reference types="node" />
// Builds the widget's snapshot from a checkout of the data repo, for its GitHub Action
// (campus-data/.github/workflows/widget.yml). The widget fetches the result every 15 minutes,
// so Claude's changes reach the home screen without opening the app.
//   npm run widget-snapshot -- <path to campus-data>   (writes widget/snapshot.json there)
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { examTasks } from '@/domain/examTasks'
import { buildWidgetSnapshot } from '@/native/widgetSnapshot'
import { buildReference, type RemoteFile } from '@/sync/reference'
import { isReferencePath } from '@/sync/config'

const root = process.argv[2] ?? '.'

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(join(root, path), 'utf8'))
  } catch {
    return undefined
  }
}

function listFiles(dir = ''): string[] {
  const out: string[] = []
  for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue
    const p = dir ? `${dir}/${e.name}` : e.name
    if (e.isDirectory()) out.push(...listFiles(p))
    else out.push(p)
  }
  return out
}

const files: RemoteFile[] = listFiles()
  .filter(isReferencePath)
  .flatMap((path) => {
    const json = readJson(path)
    return json === undefined ? [] : [{ path, sha: '', json }]
  })
const data = buildReference(files)
const list = <T>(path: string, key: string): T[] => {
  const j = readJson(path) as Record<string, unknown> | undefined
  return Array.isArray(j?.[key]) ? (j[key] as T[]) : []
}
const snapshot = buildWidgetSnapshot({
  now: new Date(),
  data,
  stored: list('sessions.json', 'sessions'),
  overrides: list('overrides.json', 'overrides'),
  tasks: examTasks(data.exams, []),
  by: 'repo',
})
mkdirSync(join(root, 'widget'), { recursive: true })
writeFileSync(join(root, 'widget/snapshot.json'), JSON.stringify(snapshot) + '\n')
console.log(`widget/snapshot.json: ${snapshot.frames.length} frames, ${data.exams.length} exam items`)
