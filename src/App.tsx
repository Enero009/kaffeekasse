import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/auth/AuthProvider'
import { Layout } from '@/components/Layout'
import { Skeleton } from '@/components/ui/skeleton'
import { supabaseConfigured } from '@/lib/supabase'
import { EmployeePage } from '@/pages/EmployeePage'
import { HistoryPage } from '@/pages/HistoryPage'
import { ListPage } from '@/pages/ListPage'
import { ListScanPage } from '@/pages/ListScanPage'
import { LoginPage } from '@/pages/LoginPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { StockPage } from '@/pages/StockPage'
import { SetupMissingPage } from '@/pages/SetupMissingPage'

function AppRoutes() {
  const { session, loading, isAdmin } = useAuth()

  if (loading)
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-3 p-4">
        <Skeleton className="h-14" />
        <Skeleton className="h-40" />
      </div>
    )
  if (!session) return <LoginPage />

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<ListPage />} />
        {/* Das Team-Konto sieht nur die Mitarbeiter-Liste */}
        <Route path="vorrat" element={isAdmin ? <StockPage /> : <Navigate to="/" replace />} />
        <Route path="verlauf" element={isAdmin ? <HistoryPage /> : <Navigate to="/" replace />} />
        <Route path="mitarbeiter/:id" element={isAdmin ? <EmployeePage /> : <Navigate to="/" replace />} />
        <Route path="liste-einlesen" element={isAdmin ? <ListScanPage /> : <Navigate to="/" replace />} />
        <Route path="einstellungen" element={isAdmin ? <SettingsPage /> : <Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  if (!supabaseConfigured) return <SetupMissingPage />
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  )
}
