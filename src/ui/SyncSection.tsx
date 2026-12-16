import { refreshWidget } from '@/native/widget'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { AppSettings } from '@/db/schema'
import { DATA_REPO, token } from '@/sync/config'
import { syncNow } from '@/sync/engine'

const ago = (iso: string, nowMs: number) => {
  const min = Math.max(0, Math.round((nowMs - new Date(iso).getTime()) / 60000))
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.round(min / 60)
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`
}

/** Settings › Data: the token for the private data repo, when it last synced, and why it failed. */
export function SyncSection({ settings, nowMs }: { settings: AppSettings; nowMs: number }) {
  const [has, setHas] = useState(() => !!token.get())
  const [busy, setBusy] = useState(false)

  const run = async () => {
    setBusy(true)
    await syncNow()
    setBusy(false)
  }

  if (!has) {
    return (
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const v = new FormData(e.currentTarget).get('token')?.toString().trim()
          if (!v) return
          token.set(v)
          void refreshWidget()
          setHas(true)
          void run()
        }}
      >
        <p className="text-label text-ink-2">Paste a GitHub token that can read and write {DATA_REPO}. Your marks then sync, and new data arrives without an update.</p>
        <label className="grid grid-cols-[84px_1fr] items-center rounded-field bg-card px-3 py-2.5 text-body shadow-[inset_0_0_0_1px_var(--line)] focus-within:shadow-[inset_0_0_0_1.5px_var(--brand)]">
          <span className="text-[13px] text-ink-2">Token</span>
          <input name="token" type="password" autoComplete="off" spellCheck={false} className="min-w-0 bg-transparent text-ink outline-none" />
        </label>
        <Button type="submit" className="justify-self-start">
          Connect
        </Button>
      </form>
    )
  }

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2.5 py-1 text-body">
        <span>{settings.syncError ? <span className="text-urgent">{settings.syncError}</span> : settings.lastSyncAt ? `Synced ${ago(settings.lastSyncAt, nowMs)}` : 'Not synced yet'}</span>
        <Button variant="secondary" size="sm" onClick={run} disabled={busy}>
          {busy ? 'Syncing…' : 'Sync now'}
        </Button>
      </div>
      <button
        type="button"
        className="justify-self-start text-label font-semibold text-link"
        onClick={() => {
          token.set(null)
          void refreshWidget()
          setHas(false)
        }}
      >
        Remove token
      </button>
    </div>
  )
}
