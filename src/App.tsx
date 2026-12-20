import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Package, Tag } from 'lucide-react'
import { AuthProvider, useAuth } from '@/auth/AuthProvider'
import { Layout } from '@/components/Layout'
import { Skeleton } from '@/components/ui/skeleton'
import { supabaseConfigured } from '@/lib/supabase'
import { EmployeePage } from '@/pages/EmployeePage'
import { HistoryPage } from '@/pages/HistoryPage'
import { ListPage } from '@/pages/ListPage'
import { LoginPage } from '@/pages/LoginPage'
import { PlaceholderPage } from '@/pages/PlaceholderPage'
import { SettingsPage } from '@/pages/SettingsPage'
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
        <Route path="vorrat" element={<PlaceholderPage icon={<Package />} title="Vorrat" text="Vorrat mit Barcode-Scanner folgt in Phase 3." />} />
        <Route path="angebote" element={<PlaceholderPage icon={<Tag />} title="Angebote" text="Angebote der Woche folgen in Phase 4." />} />
        <Route path="verlauf" element={<HistoryPage />} />
        <Route path="mitarbeiter/:id" element={<EmployeePage />} />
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
