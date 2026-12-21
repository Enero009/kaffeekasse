import { useState, type FormEvent } from 'react'
import { Coffee, Mail, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

/** Häufige Supabase-Fehler verständlich auf Deutsch; der Originaltext steht klein darunter. */
function loginErrorText(msg: string): string {
  const m = msg.toLowerCase()
  if (m.includes('invalid login credentials')) return 'Passwort (oder E-Mail) falsch.'
  if (m.includes('email not confirmed')) return 'Konto noch nicht bestätigt (in Supabase „Auto Confirm“ vergessen?).'
  if (m.includes('email logins are disabled') || m.includes('provider is not enabled'))
    return 'Anmeldung per E-Mail ist in Supabase ausgeschaltet.'
  if (m.includes('invalid api key') || m.includes('no api key')) return 'Der Supabase-Schlüssel in Netlify stimmt nicht.'
  if (m.includes('failed to fetch') || m.includes('network')) return 'Keine Verbindung zu Supabase (URL in Netlify prüfen).'
  if (m.includes('rate limit')) return 'Zu viele Versuche – bitte kurz warten.'
  return 'Anmeldung fehlgeschlagen.'
}

/** E-Mail des gemeinsamen Team-Kontos (Netlify-Variable). Dann muss das Team nur das Passwort eingeben. */
const TEAM_EMAIL = (import.meta.env.VITE_TEAM_EMAIL as string | undefined)?.trim() || ''

export function LoginPage() {
  // Ohne Team-E-Mail gibt es nur die normale Anmeldung mit E-Mail + Passwort
  const [adminMode, setAdminMode] = useState(!TEAM_EMAIL)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({ email: adminMode ? email.trim() : TEAM_EMAIL, password })
    setBusy(false)
    if (error) toast.error(loginErrorText(error.message), { description: error.message, duration: 10000 })
  }

  async function sendMagicLink() {
    if (!email.trim()) return toast.error('Bitte zuerst die E-Mail-Adresse eingeben.')
    setBusy(true)
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      // Nur bestehende Konten – über den Link kann sich niemand neu registrieren.
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
    })
    setBusy(false)
    if (error) toast.error('Link konnte nicht gesendet werden: ' + error.message)
    else toast.success('Anmelde-Link verschickt. Bitte E-Mails prüfen.')
  }

  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <Coffee className="size-7" />
          </div>
          <CardTitle className="text-2xl">
            Kaffeekasse <span className="text-primary">VAM2</span>
          </CardTitle>
          <CardDescription>{adminMode ? 'Anmeldung mit E-Mail und Passwort.' : 'Team-Passwort eingeben.'}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            {adminMode ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="email">E-Mail</Label>
                <Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            ) : (
              // für den Passwort-Speicher des Handys
              <input type="hidden" name="username" autoComplete="username" value={TEAM_EMAIL} readOnly />
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">{adminMode ? 'Passwort' : 'Team-Passwort'}</Label>
              <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <Button type="submit" size="lg" disabled={busy}>Anmelden</Button>
            {adminMode ? (
              <>
                <Button type="button" variant="ghost" onClick={sendMagicLink} disabled={busy}>
                  <Mail /> Anmelde-Link per E-Mail (Admins)
                </Button>
                {TEAM_EMAIL && (
                  <Button type="button" variant="ghost" onClick={() => setAdminMode(false)}>
                    Zurück zur Team-Anmeldung
                  </Button>
                )}
              </>
            ) : (
              <Button type="button" variant="ghost" onClick={() => setAdminMode(true)}>
                <ShieldCheck /> Admin-Anmeldung
              </Button>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
