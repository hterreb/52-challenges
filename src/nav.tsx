import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Toast, type Tab } from './ui'

/** Full-screen sheets that any screen can open. */
export type SheetName =
  | 'boons' | 'choose' | 'own' | 'support' | 'privacy'
  | 'people' | 'outings' | 'reminders' | 'sync' | 'drive' | 'usage' | 'card' | 'run' | 'review' | 'safety'
  | 'notToday' | 'day' | 'week' | 'weekMenu' | 'plan' | 'saved' | 'swap' | 'goodWeek'

export interface OpenSheet {
  name: SheetName
  /** What the sheet is about, such as a Monday for 'week' and 'weekMenu', a challenge ID for 'card', 'choose' and 'own', or a run ID for 'run' and 'swap'. */
  param?: string
}

interface Nav {
  tab: Tab
  setTab(tab: Tab): void
  /** Sheets lie on top of each other. The last one is in front. */
  sheets: OpenSheet[]
  open(name: SheetName, param?: string): void
  /** Shows another sheet in the place of the front one. */
  replace(name: SheetName, param?: string): void
  /** Closes the front sheet. The phone's back button does the same. */
  close(): void
  /** Closes every sheet and shows a tab. */
  goTo(tab: Tab): void
  toast(message: string): void
}

const NavContext = createContext<Nav | undefined>(undefined)

export function useNav(): Nav {
  const nav = useContext(NavContext)
  if (!nav) throw new Error('useNav needs NavProvider')
  return nav
}

/**
 * A modal sheet covers the page and hides everything outside it from screen readers. So the one toast moves into the
 * front sheet. It moves first and speaks afterwards, so that the live region is in place when its text changes.
 */
function FrontToast({ message, sheets, onDone }: { message?: string; sheets: OpenSheet[]; onDone: () => void }) {
  const [host] = useState(() => document.createElement('div'))
  const [shown, setShown] = useState<string>()

  useEffect(() => {
    // The sheets have opened already: effects run from the children up.
    const front = [...document.querySelectorAll('dialog[open]')].pop() ?? document.body
    if (host.parentNode !== front) front.append(host)
  }, [host, sheets, message])
  useEffect(() => () => host.remove(), [host])
  useEffect(() => {
    const timer = setTimeout(() => setShown(message), 50)
    return () => clearTimeout(timer)
  }, [message, sheets])

  return createPortal(<Toast message={shown} onDone={onDone} />, host)
}

const depthOf = (state: unknown) => (state as { depth?: number } | null)?.depth ?? 0

export function NavProvider({ sheet, children }: { sheet?: SheetName; children: ReactNode }) {
  const [tab, setTab] = useState<Tab>('today')
  const [sheets, setSheets] = useState<OpenSheet[]>([])
  const [message, setMessage] = useState<string>()

  useEffect(() => {
    // After a reload no sheet is open, whatever the history says.
    history.replaceState({ depth: 0 }, '')
    // `?sheet=people` or `?sheet=card&param=lib:walk` opens a sheet at once. Development and e2e builds only, except for the
    // privacy text: Google asks for its address (D87).
    const query = new URLSearchParams(location.search)
    const asked = query.get('sheet') as SheetName | null
    const name = asked === 'privacy' || import.meta.env.DEV || import.meta.env.VITE_E2E === '1' ? (asked ?? sheet) : sheet
    if (name) {
      history.pushState({ depth: 1 }, '')
      setSheets([{ name, param: query.get('param') ?? undefined }])
    }
    const onBack = (event: PopStateEvent) => setSheets((all) => all.slice(0, depthOf(event.state)))
    addEventListener('popstate', onBack)
    return () => removeEventListener('popstate', onBack)
  }, [])

  const open = useCallback((name: SheetName, param?: string) => {
    history.pushState({ depth: depthOf(history.state) + 1 }, '')
    setSheets((all) => [...all, { name, param }])
  }, [])
  const replace = useCallback((name: SheetName, param?: string) => setSheets((all) => [...all.slice(0, -1), { name, param }]), [])
  const close = useCallback(() => {
    if (depthOf(history.state)) history.back()
  }, [])
  const goTo = useCallback((next: Tab) => {
    setTab(next)
    const depth = depthOf(history.state)
    if (depth) history.go(-depth)
  }, [])

  const nav = useMemo(
    () => ({ tab, setTab, sheets, open, replace, close, goTo, toast: setMessage }),
    [tab, sheets, open, replace, close, goTo],
  )
  return (
    <NavContext value={nav}>
      {children}
      <FrontToast message={message} sheets={sheets} onDone={() => setMessage(undefined)} />
    </NavContext>
  )
}
