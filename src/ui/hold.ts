import { useEffect, useRef, type MouseEvent, type PointerEvent, type TouchEvent } from 'react'

const HOLD_MS = 500
/** A finger is never quite still. Past this many pixels it scrolls. */
const SLIP = 10
/** The browser sends the end of a touch and its click just after the finger has gone. */
const AFTER_MS = 100

/**
 * A long press on a button with `data-hold`, for the element around the buttons. The tap that ends it does nothing more.
 * A right click and the menu key do the same as a long press.
 */
export function useHold(onHold: (value: string) => void) {
  const press = useRef<{ timer?: ReturnType<typeof setTimeout>; x: number; y: number }>({ x: 0, y: 0 })
  /** From the long press until just after the finger has gone. */
  const held = useRef(false)
  const cancel = () => clearTimeout(press.current.timer)

  // On the window, because what a long press opens can lie under a mouse when its button comes up.
  useEffect(() => {
    const end = () => {
      cancel()
      setTimeout(() => (held.current = false), AFTER_MS)
    }
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
    return () => {
      cancel()
      removeEventListener('pointerup', end)
      removeEventListener('pointercancel', end)
    }
  }, [])

  const valueOf = (e: { target: EventTarget }) => (e.target as Element).closest<HTMLElement>('[data-hold]')?.dataset.hold
  const fire = (value: string, byPointer: boolean) => {
    cancel()
    held.current = byPointer
    onHold(value)
  }
  return {
    onPointerDown: (e: PointerEvent) => {
      cancel()
      held.current = false
      const value = valueOf(e)
      press.current = { x: e.clientX, y: e.clientY }
      if (value && e.button === 0) press.current.timer = setTimeout(() => fire(value, true), HOLD_MS)
    },
    onPointerMove: (e: PointerEvent) => {
      if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > SLIP) cancel()
    },
    // Without this, lifting the finger could tap what has opened under it.
    onTouchEnd: (e: TouchEvent) => {
      if (held.current && e.cancelable) e.preventDefault()
    },
    onClickCapture: (e: MouseEvent) => {
      if (held.current) e.stopPropagation()
    },
    onContextMenu: (e: MouseEvent) => {
      const value = valueOf(e)
      if (!value) return
      e.preventDefault()
      // Android sends this during a long press, before or after our own timer.
      if (!held.current) fire(value, false)
    },
  }
}
