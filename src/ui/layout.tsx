import { useEffect, useId, useRef, type ReactNode } from 'react'
import { t, type Text } from '../i18n'

export function Screen({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <main className="ui-screen">
      <header className="ui-bar">
        <h1>{title}</h1>
        {right}
      </header>
      <div className="ui-body">{children}</div>
    </main>
  )
}

export type Tab = 'today' | 'cards' | 'year' | 'settings'

const TABS: { tab: Tab; label: Text; icon: ReactNode }[] = [
  {
    tab: 'today',
    label: 'Today',
    icon: (
      <>
        <rect x="6" y="3" width="14" height="20" rx="3" />
        <circle cx="13" cy="13" r="3" fill="currentColor" stroke="none" />
      </>
    ),
  },
  {
    tab: 'cards',
    label: 'Cards',
    icon: (
      <>
        <rect x="3.5" y="6" width="12" height="17" rx="2.5" />
        <path d="M9 3h10.5a3 3 0 0 1 3 3v13" />
      </>
    ),
  },
  { tab: 'year', label: 'Year', icon: <path d="M4 4h4v6H4zM11 4h4v6h-4zM18 4h4v6h-4zM4 15h4v6H4zM11 15h4v6h-4zM18 15h4v6h-4z" /> },
  {
    tab: 'settings',
    label: 'Settings',
    icon: (
      <>
        <path d="M3 8h11M20 8h3M3 18h3M12 18h11" />
        <circle cx="17" cy="8" r="3" />
        <circle cx="9" cy="18" r="3" />
      </>
    ),
  },
]

export function BottomBar({ current, onSelect }: { current: Tab; onSelect: (tab: Tab) => void }) {
  return (
    <nav className="ui-tabs" aria-label={t('Main')}>
      {TABS.map(({ tab, label, icon }) => (
        <button key={tab} type="button" aria-current={tab === current ? 'page' : undefined} onClick={() => onSelect(tab)}>
          <svg viewBox="0 0 26 26" aria-hidden="true">
            {icon}
          </svg>
          {t(label)}
        </button>
      ))}
    </nav>
  )
}

/** True while an open sheet shows text that somebody typed. Closing it could lose that. */
export const sheetHoldsText = () =>
  [...document.querySelectorAll<HTMLInputElement>('.ui-sheet [data-typed]')].some((field) => field.value.trim() !== '')

/** A dialog that is open for as long as it is mounted. It fills the screen, or is a small window with `small`. */
export function Sheet({ title, right, small, onClose, children }: { title: string; right?: ReactNode; small?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current!
    const before = document.activeElement
    // jsdom has no showModal.
    if (dialog.showModal) dialog.showModal()
    else dialog.setAttribute('open', '')
    dialog.querySelector<HTMLElement>('.ui-close')!.focus()
    return () => {
      if (dialog.close) dialog.close()
      if (before instanceof HTMLElement) before.focus()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={small ? 'ui-sheet ui-sheet--small' : 'ui-sheet'}
      aria-labelledby={id}
      onInput={(e) => {
        const field = e.target as HTMLElement
        if (field.matches('textarea, input:not([type="radio"], [type="checkbox"])')) field.dataset.typed = ''
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }}
      // The back gesture on Android.
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }}
    >
      <header className="ui-bar">
        <h2 id={id}>{title}</h2>
        {right}
        <button type="button" className="ui-close" onClick={onClose}>
          {t('Close')}
        </button>
      </header>
      <div className="ui-body">{children}</div>
    </dialog>
  )
}

/** News that needs a choice. It sits under the card, never as a pop-up. */
export function Notice({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  const id = useId()
  return (
    <section className="ui-notice" aria-labelledby={id}>
      <b id={id}>{title}</b>
      {children && <div>{children}</div>}
      {actions && <div className="ui-actions">{actions}</div>}
    </section>
  )
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="ui-badge">{children}</span>
}

/** One short message, announced politely. Keep it mounted so that screen readers hear changes. */
export function Toast({ message, onDone }: { message?: string; onDone: () => void }) {
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => done.current(), 4000)
    return () => clearTimeout(timer)
  }, [message])
  return (
    <div className="ui-toast" role="status" aria-live="polite">
      {message && <p>{message}</p>}
    </div>
  )
}
