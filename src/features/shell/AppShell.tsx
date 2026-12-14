import type { ReactNode } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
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

/** Bottom tab bar under 1024 px, left sidebar above; floating add button. */
export function AppShell() {
  return (
    <div className="min-h-full lg:flex">
      <aside className="hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col lg:gap-8 lg:p-6">
        <Link to="/" className="flex items-center gap-3 text-xl font-semibold"><Logo size={36} /> Pockéd</Link>
        <nav aria-label="Main" className="flex flex-col gap-1">
          {TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.to === '/'}
              className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-full px-4 font-medium ${isActive ? 'bg-text text-white' : 'text-muted hover:bg-track hover:text-text'}`}>
              {t.icon}{t.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <main className="mx-auto w-full max-w-5xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28 lg:px-8 lg:pt-8 lg:pb-10">
        <Outlet />
      </main>

      <Link to="/tx/new?type=expense" aria-label="Add expense"
        className="fixed right-5 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] grid h-14 w-14 place-items-center rounded-full bg-lime text-text shadow-lg lg:bottom-8 lg:right-8">
        {icon(<path d="M12 5v14M5 12h14" />)}
      </Link>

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
