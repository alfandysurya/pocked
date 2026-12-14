import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthGate } from './features/auth/AuthGate'
import { AppShell } from './features/shell/AppShell'
import HomePage from './features/home/HomePage'
import ComingSoon from './features/placeholder/ComingSoon'
import TxFormPage from './features/tx/TxFormPage'
import BudgetDetailPage from './features/budgets/BudgetDetailPage'
import { Toaster } from './ui/Toast'

const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))
const CategoriesPage = lazy(() => import('./features/categories/CategoriesPage'))
const TxListPage = lazy(() => import('./features/tx/TxListPage'))
const BudgetFormPage = lazy(() => import('./features/budgets/BudgetFormPage'))
const MembersPage = lazy(() => import('./features/members/MembersPage'))
const ArchiveBudgetPage = lazy(() => import('./features/budgets/ArchivePages').then((m) => ({ default: m.ArchiveBudgetPage })))
const ConflictsPage = lazy(() => import('./features/sync/ConflictsPage'))
const ArchivedBudgetsPage = lazy(() => import('./features/budgets/ArchivePages').then((m) => ({ default: m.ArchivedBudgetsPage })))

export function App() {
  return (
    <AuthGate>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
        <Suspense fallback={<div className="grid h-full place-items-center text-muted">Loading…</div>}>
          <Routes>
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
              <Route path="/plan" element={<ComingSoon title="Plan" milestone="M3">Allocate every rupiah of your income across your budgets.</ComingSoon>} />
              <Route path="/dashboard" element={<ComingSoon title="Dashboard" milestone="M2">Charts by payday period, with CSV and PDF export in M3.</ComingSoon>} />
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
