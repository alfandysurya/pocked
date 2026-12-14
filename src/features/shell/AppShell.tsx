import type { CSSProperties, ReactNode } from 'react'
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
        className="fixed right-5 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] grid h-14 w-14 place-items-center rounded-full bg-lime text-text shadow-lg lg:bottom-8 lg:right-8">
        {icon(<path d="M12 5v14M5 12h14" />)}
      </Link>

      {/* Phones: bottom tab bar */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {TABS.map((t) => (
            <li key={t.to}>
              <NavLink to={t.to} end={t.to === '/'}
                className={({ isActive }) => `flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium ${isActive ? 'text-text' : 'text-muted'}`}>
                {({ isActive }) => (<>
                  <span className={`grid h-8 w-12 place-items-center rounded-full ${isActive ? 'bg-lime' : ''}`}>{t.icon}</span>
                  {t.label}
                </>)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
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
