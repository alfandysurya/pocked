import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { localPref } from '../../app/localPref'
import { Logo } from '../../ui/Logo'

const icon = (d: ReactNode) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>
)

export const TABS: { to: string; label: string; icon: ReactNode }[] = [
  { to: '/', label: 'Home', icon: icon(<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" />) },
  { to: '/tx', label: 'Expenses', icon: icon(<><path d="M4 4h16v16H4z" /><path d="M8 9h8M8 13h8M8 17h5" /></>) },
  { to: '/plan', label: 'Plan', icon: icon(<><circle cx="12" cy="12" r="8" /><path d="M12 4v8l6 3" /></>) },
  { to: '/dashboard', label: 'Dashboard', icon: icon(<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />) },
  { to: '/settings', label: 'Settings', icon: icon(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>) },
]

/** Wide screens (1024 px and up): the menu runs down the left ('side') or folds into a bar along the top ('top').
 *  Per device, as in nihongo-dojo. Phones always use the bottom tab bar. */
export const navModePref = localPref<'side' | 'top'>('pocked-nav', 'side', (r) => (r === 'top' ? 'top' : 'side'), (v) => v)

const vt = (name: string): CSSProperties => ({ viewTransitionName: `pk-${name}` } as CSSProperties)

/** Bottom tab bar under 1024 px; above it a side menu or a top bar; floating add button. */
export function AppShell() {
  const top = navModePref.use() === 'top'
  const { pathname } = useLocation()
  const foldLabel = top ? 'Move the menu to the side' : 'Move the menu to the top'
  const compact = useScrollCompact()

  return (
    <div className={`min-h-full ${top ? 'lg:pt-24' : 'lg:pl-64'}`}>
      {/* Wide screens: side menu or top bar */}
      <div style={vt('menu')}
        className={top
          ? 'hidden lg:fixed lg:inset-x-0 lg:top-4 lg:z-30 lg:mx-auto lg:flex lg:w-fit lg:items-center lg:gap-2 lg:rounded-full lg:border lg:border-border lg:bg-surface lg:py-1.5 lg:pr-1.5 lg:pl-2'
          : 'hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col lg:gap-8 lg:p-6'}>
        <div className={`flex items-center ${top ? '' : 'justify-between'}`}>
          <Link to="/" style={vt('logo')} className={`flex items-center gap-3 rounded-full font-semibold ${top ? 'text-base' : 'text-xl'}`}>
            <Logo size={top ? 32 : 36} />{top ? <span className="sr-only xl:not-sr-only xl:pr-2">Pockéd</span> : 'Pockéd'}
          </Link>
          {!top ? <FoldButton top={top} label={foldLabel} /> : null}
        </div>
        <nav aria-label="Main" className={`flex ${top ? 'flex-row gap-0.5' : 'flex-col gap-1'}`}>
          {TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.to === '/'} style={vt(`tab-${t.label}`)} title={top ? t.label : undefined}
              className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-full font-medium ${top ? 'px-3' : 'px-4'} ${isActive ? 'bg-text text-white' : 'text-muted hover:bg-track hover:text-text'}`}>
              {t.icon}<span className={top ? 'sr-only xl:not-sr-only' : ''}>{t.label}</span>
            </NavLink>
          ))}
        </nav>
        {top ? <FoldButton top={top} label={foldLabel} /> : null}
      </div>

      <main className="mx-auto w-full max-w-5xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28 lg:px-8 lg:pt-8 lg:pb-10">
        <div key={pathname} className="pk-page"><Outlet /></div>
      </main>

      <Link to="/tx/new?type=expense" aria-label="Add expense"
        data-compact={compact}
        className="pk-press fixed right-5 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+5rem)] z-30 grid h-14 w-14 place-items-center rounded-full bg-lime text-text shadow-lg transition-[bottom] duration-300 ease-[var(--ease-spring)] data-[compact=true]:bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+3.75rem)] lg:bottom-8 lg:right-8 lg:data-[compact=true]:bottom-8">
        {icon(<path d="M12 5v14M5 12h14" />)}
      </Link>

      {/* Phones: a floating frosted tab bar that shrinks to a pill while you scroll down, as in nihongo-dojo */}
      <nav aria-label="Main" data-compact={compact}
        className="group fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto max-w-lg rounded-full shadow-[0_1px_2px_rgb(0_0_0/0.05),0_6px_16px_-6px_rgb(0_0_0/0.14)] transition-[left,right,max-width] duration-300 ease-[var(--ease-out-soft)] data-[compact=true]:inset-x-12 data-[compact=true]:max-w-sm lg:hidden">
        {/* The glass sits on its own clipped layer: Safari otherwise drops the rounded clip of a backdrop blur while
            the bar resizes (sharp corners) and paints the blur's square box under the shadow. */}
        <span aria-hidden className="pk-glass pointer-events-none absolute inset-0 rounded-full border border-border/70" />
        <ul className="relative grid grid-cols-5">
          {TABS.map((t) => (
            <li key={t.to}>
              <NavLink to={t.to} end={t.to === '/'} aria-label={t.label}
                className={({ isActive }) => `flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-all duration-300 group-data-[compact=true]:min-h-12 group-data-[compact=true]:gap-0 ${isActive ? 'text-text' : 'text-muted'}`}>
                {({ isActive }) => (<>
                  <span className={`grid h-8 w-12 place-items-center rounded-full transition-all duration-300 group-data-[compact=true]:w-10 ${isActive ? 'bg-lime' : ''}`}>{t.icon}</span>
                  <span aria-hidden className="max-h-4 overflow-hidden transition-all duration-300 group-data-[compact=true]:max-h-0 group-data-[compact=true]:opacity-0">{t.label}</span>
                </>)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}

/** Phones: shrink the tab bar while scrolling down (like Safari); grow it back on scroll up or near the top. */
function useScrollCompact(): boolean {
  const [compact, setCompact] = useState(false)
  const { pathname } = useLocation()
  const [path, setPath] = useState(pathname)
  if (path !== pathname) { setPath(pathname); setCompact(false) }
  useEffect(() => {
    let last = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      const d = y - last
      if (y < 40) setCompact(false)
      else if (d > 6) setCompact(true)
      else if (d < -6) setCompact(false)
      if (Math.abs(d) > 6 || y < 40) last = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return compact
}

/** Switches side <-> top with a morph: the menu reshapes and each tab glides to its new place (View Transitions).
 *  A plain switch where unsupported or with Reduce Motion on. */
function moveMenu(mode: 'side' | 'top') {
  const apply = () => flushSync(() => navModePref.set(mode))
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } }
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!doc.startViewTransition || reduce) { apply(); return }
  doc.startViewTransition(apply)
}

function FoldButton({ top, label }: { top: boolean; label: string }) {
  return (
    <button type="button" onClick={() => moveMenu(top ? 'side' : 'top')} aria-label={label} title={label} style={vt('fold')}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted hover:bg-track hover:text-text">
      {top
        ? <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16M14 10l2 2-2 2" /></svg>
        : <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M3 9h18M10 15l2-2 2 2" /></svg>}
    </button>
  )
}
