import { StrictMode, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Navigate, Route, Routes } from 'react-router'
import { Toaster } from 'sonner'
import '@fontsource-variable/instrument-sans'
import './styles/tokens.css'
import './styles/base.css'
import './styles/ui.css'
import './styles/scene.css'
import './styles/shell.css'
import './styles/pages.css'
import { Shell } from './app/Shell'
import { TipProvider } from './ui/kit'

const Today = lazy(() => import('./features/today/Today'))
const Pipeline = lazy(() => import('./features/pipeline/Pipeline'))
const Schedule = lazy(() => import('./features/schedule/Schedule'))
const Quotes = lazy(() => import('./features/quotes/Quotes'))
const QuotePage = lazy(() => import('./features/quotes/QuotePage'))
const Invoices = lazy(() => import('./features/invoices/Invoices'))
const Customers = lazy(() => import('./features/customers/Customers'))
const Approvals = lazy(() => import('./features/approvals/Approvals'))
const Stock = lazy(() => import('./features/stock/Stock'))
const ActivityPage = lazy(() => import('./features/activity/ActivityPage'))
const Plans = lazy(() => import('./features/plans/Plans'))
const Reports = lazy(() => import('./features/reports/Reports'))
const TechnicianView = lazy(() => import('./features/technician/TechnicianView'))
const SettingsPage = lazy(() => import('./features/settings/Settings'))
const NotFound = lazy(() => import('./features/NotFound'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TipProvider delayDuration={350}>
      <HashRouter>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<Navigate to="/today" replace />} />
            <Route path="today" element={<Today />} />
            <Route path="pipeline" element={<Pipeline />} />
            <Route path="schedule" element={<Schedule />} />
            <Route path="quotes/:number?" element={<Quotes />} />
            <Route path="invoices/:number?" element={<Invoices />} />
            <Route path="customers/:id?" element={<Customers />} />
            <Route path="approvals/:id?" element={<Approvals />} />
            <Route path="stock/:tab?" element={<Stock />} />
            <Route path="activity" element={<ActivityPage />} />
            <Route path="plans" element={<Plans />} />
            <Route path="reports" element={<Reports />} />
            <Route path="technician/:id?" element={<TechnicianView />} />
            <Route path="settings/:tab?" element={<SettingsPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="q/:number" element={<QuotePage />} />
        </Routes>
      </HashRouter>
      <Toaster position="bottom-center" toastOptions={{ unstyled: true, classNames: { toast: 'toast' } }} />
    </TipProvider>
  </StrictMode>,
)
