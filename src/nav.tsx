import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Toast, type Tab } from './ui'

/** Full-screen sheets that any screen can open. */
export type SheetName =
  | 'boons' | 'choose' | 'own' | 'settings' | 'support' | 'privacy'
  | 'people' | 'outings' | 'reminders' | 'sync' | 'usage' | 'card' | 'run' | 'slot'

export interface OpenSheet {
  name: SheetName
  /** What the sheet is about, such as a challenge ID for 'card' and 'own', or a run ID for 'run'. */
  param?: string
}

interface Nav {
  tab: Tab
  setTab(tab: Tab): void
  /** Sheets lie on top of each other. The last one is in front. */
  sheets: OpenSheet[]
  open(name: SheetName, param?: string): void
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

/** `?sheet=sync` opens a sheet at the start. e2e builds only. */
function firstSheets(): OpenSheet[] {
  const name = import.meta.env.VITE_E2E === '1' && new URLSearchParams(location.search).get('sheet')
  return name ? [{ name: name as SheetName }] : []
}

const depthOf = (state: unknown) => (state as { depth?: number } | null)?.depth ?? 0

export function NavProvider({ children }: { children: ReactNode }) {
  const [tab, setTab] = useState<Tab>('today')
  const [sheets, setSheets] = useState<OpenSheet[]>(firstSheets)
  const [message, setMessage] = useState<string>()

  useEffect(() => {
    // After a reload no sheet is open, whatever the history says.
    history.replaceState({ depth: 0 }, '')
    // `?sheet=people` opens a sheet at once. Development and e2e builds only.
    if (import.meta.env.DEV || import.meta.env.VITE_E2E === '1') {
      const name = new URLSearchParams(location.search).get('sheet') as SheetName | null
      if (name) {
        history.pushState({ depth: 1 }, '')
        setSheets([{ name }])
      }
    }
    const onBack = (event: PopStateEvent) => setSheets((all) => all.slice(0, depthOf(event.state)))
    addEventListener('popstate', onBack)
    return () => removeEventListener('popstate', onBack)
  }, [])

  const open = useCallback((name: SheetName, param?: string) => {
    history.pushState({ depth: depthOf(history.state) + 1 }, '')
    setSheets((all) => [...all, { name, param }])
  }, [])
  const close = useCallback(() => {
    if (depthOf(history.state)) history.back()
  }, [])
  const goTo = useCallback((next: Tab) => {
    setTab(next)
    const depth = depthOf(history.state)
    if (depth) history.go(-depth)
  }, [])

  const nav = useMemo(
    () => ({ tab, setTab, sheets, open, close, goTo, toast: setMessage }),
    [tab, sheets, open, close, goTo],
  )
  return (
    <NavContext value={nav}>
      {children}
      <Toast message={message} onDone={() => setMessage(undefined)} />
    </NavContext>
  )
}
