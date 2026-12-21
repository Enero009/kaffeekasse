import { NavLink, Outlet } from 'react-router-dom'
import { Coffee, History, LogOut, Moon, Package, Settings, Sun, Users } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/lib/useTheme'
import { cn } from '@/lib/utils'

const tabs = [
  { to: '/', label: 'Mitarbeiter', icon: Users, admin: false },
  { to: '/vorrat', label: 'Vorrat', icon: Package, admin: true },
  { to: '/verlauf', label: 'Verlauf', icon: History, admin: true },
  { to: '/einstellungen', label: 'Einstellungen', icon: Settings, admin: true },
]

export function Layout() {
  const { isAdmin, signOut, profile } = useAuth()
  const { dark, toggle } = useTheme()
  const visible = tabs.filter((t) => !t.admin || isAdmin)
  // Das Team-Konto sieht nur die Mitarbeiter-Liste – dann braucht es keine Reiter
  const showNav = visible.length > 1

  return (
    <div className={cn('min-h-dvh', showNav ? 'pb-[calc(4.5rem+env(safe-area-inset-bottom))]' : 'pb-[env(safe-area-inset-bottom)]')}>
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-2 px-4">
          <Coffee className="size-5 text-primary" />
          <span className="whitespace-nowrap font-semibold">
            Kaffeekasse <span className="text-primary">VAM2</span>
          </span>
          {isAdmin && (
            <Badge className="ml-1" title={profile?.email ?? undefined}>
              Admin
            </Badge>
          )}
          <div className="ml-auto flex items-center">
            <Button variant="ghost" size="icon" onClick={toggle} aria-label="Hell/Dunkel umschalten">
              {dark ? <Sun /> : <Moon />}
            </Button>
            <Button variant="ghost" size="icon" onClick={signOut} aria-label="Abmelden">
              <LogOut />
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl p-4">
        <Outlet />
      </main>

      {showNav && (
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-3xl">
          {visible.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground',
                  isActive && 'text-primary',
                )
              }
            >
              <Icon className="size-5" />
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
      )}
    </div>
  )
}
