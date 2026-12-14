import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthGate } from './features/auth/AuthGate'
import { AppShell } from './features/shell/AppShell'
import HomePage from './features/home/HomePage'
import ComingSoon from './features/placeholder/ComingSoon'

const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))

export function App() {
  return (
    <AuthGate>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
        <Suspense fallback={<div className="grid h-full place-items-center text-muted">Loading…</div>}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/tx" element={<ComingSoon title="Expenses" milestone="M1">Log expenses and top-ups, then search and filter them by period.</ComingSoon>} />
              <Route path="/tx/new" element={<ComingSoon title="Add expense" milestone="M1" />} />
              <Route path="/plan" element={<ComingSoon title="Plan" milestone="M3">Allocate every rupiah of your income across your budgets.</ComingSoon>} />
              <Route path="/dashboard" element={<ComingSoon title="Dashboard" milestone="M2">Charts by payday period, with CSV and PDF export in M3.</ComingSoon>} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthGate>
  )
}
