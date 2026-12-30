import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthGate } from './features/auth/AuthGate'
import { AppShell } from './features/shell/AppShell'
import HomePage from './features/home/HomePage'
import TxFormPage from './features/tx/TxFormPage'
import BudgetDetailPage from './features/budgets/BudgetDetailPage'
import { Toaster } from './ui/Toast'
import { rememberConsentRequest, ResumeConsent } from './features/oauth/pending'

// The tab pages' code, so it can be fetched and compiled while the app is idle instead of on the first tap.
const load = {
  settings: () => import('./features/settings/SettingsPage'),
  txList: () => import('./features/tx/TxListPage'),
  budgetForm: () => import('./features/budgets/BudgetFormPage'),
  dashboard: () => import('./features/dashboard/DashboardPage'),
  plan: () => import('./features/plan/PlanPage'),
  bills: () => import('./features/bills/BillsPage'),
}
function prefetchPages() {
  const idle = (cb: () => void) => ('requestIdleCallback' in window ? window.requestIdleCallback(cb, { timeout: 4000 }) : setTimeout(cb, 1500))
  // One page per idle slot, the heavy dashboard last.
  const queue = [load.txList, load.plan, load.bills, load.settings, load.budgetForm, load.dashboard]
  const next = () => { const f = queue.shift(); if (f) void f().catch(() => undefined).finally(() => idle(next)) }
  idle(next)
}
if (typeof window !== 'undefined' && import.meta.env.PROD) window.addEventListener('load', prefetchPages, { once: true })

const SettingsPage = lazy(load.settings)
const ConsentPage = lazy(() => import('./features/oauth/ConsentPage'))
if (typeof window !== 'undefined') rememberConsentRequest()
const CategoriesPage = lazy(() => import('./features/categories/CategoriesPage'))
const TxListPage = lazy(load.txList)
const BudgetFormPage = lazy(load.budgetForm)
const MembersPage = lazy(() => import('./features/members/MembersPage'))
const ArchiveBudgetPage = lazy(() => import('./features/budgets/ArchivePages').then((m) => ({ default: m.ArchiveBudgetPage })))
const ConflictsPage = lazy(() => import('./features/sync/ConflictsPage'))
const DashboardPage = lazy(load.dashboard)
const PlanPage = lazy(load.plan)
const BillsPage = lazy(load.bills)
const SubscriptionPage = lazy(() => import('./features/bills/SubscriptionPage'))
const ArchivedBudgetsPage = lazy(() => import('./features/budgets/ArchivePages').then((m) => ({ default: m.ArchivedBudgetsPage })))

export function App() {
  return (
    <AuthGate>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
        <Suspense fallback={<div className="grid h-full place-items-center text-muted">Loading…</div>}>
          <ResumeConsent />
          <Routes>
            <Route path="/oauth/consent" element={<ConsentPage />} />
            <Route element={<AppShell />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/tx" element={<TxListPage />} />
              <Route path="/tx/new" element={<TxFormPage />} />
              <Route path="/tx/:id" element={<TxFormPage />} />
              <Route path="/budgets/new" element={<BudgetFormPage />} />
              <Route path="/budgets/archived" element={<ArchivedBudgetsPage />} />
              <Route path="/budgets/:id" element={<BudgetDetailPage />} />
              <Route path="/budgets/:id/edit" element={<BudgetFormPage />} />
              <Route path="/budgets/:id/members" element={<MembersPage />} />
              <Route path="/budgets/:id/archive" element={<ArchiveBudgetPage />} />
              <Route path="/plan" element={<PlanPage />} />
              <Route path="/bills" element={<BillsPage />} />
              <Route path="/bills/:id" element={<SubscriptionPage />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/conflicts" element={<ConflictsPage />} />
              <Route path="/settings/categories/:type" element={<CategoriesPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
      <Toaster />
    </AuthGate>
  )
}
