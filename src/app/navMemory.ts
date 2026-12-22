// What a screen looked like, per history entry: scroll position and small view state (filters, period). Going back
// finds the screen as it was left; opening it again from the menu starts fresh. Kept in memory only.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'

const values = new Map<string, unknown>()
const scrolls = new Map<string, number>()

/** useState whose value comes back when the person returns to this history entry. */
export function useRemembered<T>(name: string, initial: T): [T, (v: T) => void] {
  const id = `${useLocation().key}:${name}`
  const [value, setValue] = useState<T>(() => (values.has(id) ? (values.get(id) as T) : initial))
  useEffect(() => { values.set(id, value) }, [id, value])
  return [value, setValue]
}

const GIVE_UP_MS = 2000

/** Opens new screens at the top and puts the scroll back when returning to one. Called once, in the shell. */
export function useScrollMemory() {
  const { key, pathname } = useLocation()
  const type = useNavigationType()
  const current = useRef(key)
  const lastPath = useRef(pathname)
  const restoring = useRef(false)

  useEffect(() => {
    const before = history.scrollRestoration
    history.scrollRestoration = 'manual'
    const onScroll = () => { if (!restoring.current) scrolls.set(current.current, window.scrollY) }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { history.scrollRestoration = before; window.removeEventListener('scroll', onScroll) }
  }, [])

  useLayoutEffect(() => {
    if (current.current === key) return
    current.current = key
    // A replace on the same screen only changes its query (such as a filter), so the scroll stays
    const samePath = lastPath.current === pathname
    lastPath.current = pathname
    if (type === 'REPLACE' && samePath) return
    const y = type === 'POP' ? scrolls.get(key) ?? 0 : 0
    if (!y) { window.scrollTo(0, 0); return }

    // The screen first renders without its data, so wait until it is tall enough. A touch or wheel takes over.
    restoring.current = true
    const started = performance.now()
    let frame = 0
    const stop = () => {
      restoring.current = false
      cancelAnimationFrame(frame)
      window.removeEventListener('touchstart', stop)
      window.removeEventListener('wheel', stop)
    }
    const attempt = () => {
      const tallEnough = document.documentElement.scrollHeight - window.innerHeight >= y
      if (!tallEnough && performance.now() - started < GIVE_UP_MS) { frame = requestAnimationFrame(attempt); return }
      window.scrollTo(0, y)
      stop()
    }
    window.addEventListener('touchstart', stop, { passive: true })
    window.addEventListener('wheel', stop, { passive: true })
    attempt()
    return stop
  }, [key, pathname, type])
}

/** Goes back within the app, or Home when this screen was opened directly (the "Add expense" app shortcut, a reload
 *  in a new tab), where the browser's own back would leave the app or do nothing. */
export function useGoBack() {
  const navigate = useNavigate()
  return () => {
    const inApp = ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0
    if (inApp) navigate(-1)
    else navigate('/', { replace: true })
  }
}
