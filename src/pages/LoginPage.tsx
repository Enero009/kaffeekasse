import { useState, type FormEvent } from 'react'
import { Coffee, Mail } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) toast.error('Anmeldung fehlgeschlagen. E-Mail oder Passwort falsch?')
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
          <CardTitle className="text-2xl">Kaffeekasse</CardTitle>
          <CardDescription>Bitte anmelden. Kollegen nutzen das Team-Konto.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">E-Mail</Label>
              <Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Passwort</Label>
              <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <Button type="submit" size="lg" disabled={busy}>Anmelden</Button>
            <Button type="button" variant="ghost" onClick={sendMagicLink} disabled={busy}>
              <Mail /> Anmelde-Link per E-Mail (Admins)
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
