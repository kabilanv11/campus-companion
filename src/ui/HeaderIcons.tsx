import type { Pushed } from '@/lib/router'

const ICON = 'size-[22px] fill-none stroke-current stroke-[1.7] [stroke-linecap:round] [stroke-linejoin:round]'

/** Top-right on every tab: Academic calendar and Settings, which used to live under More. */
export function HeaderIcons({ onOpen }: { onOpen: (screen: Pushed) => void }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 mx-auto flex max-w-[480px] justify-end gap-1 px-[10px] pt-[max(6px,env(safe-area-inset-top))]">
      <button type="button" aria-label="Academic calendar" onClick={() => onOpen('calendar')} className="pointer-events-auto flex size-11 items-center justify-center rounded-full text-ink-2">
        <svg viewBox="0 0 24 24" aria-hidden className={ICON}>
          <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
          <path d="M3.5 10h17M8 3v4M16 3v4" />
        </svg>
      </button>
      <button type="button" aria-label="Settings" onClick={() => onOpen('settings')} className="pointer-events-auto flex size-11 items-center justify-center rounded-full text-ink-2">
        <svg viewBox="0 0 24 24" aria-hidden className={ICON}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
      </button>
    </div>
  )
}
