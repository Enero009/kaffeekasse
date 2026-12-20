export function SetupMissingPage() {
  return (
    <div className="mx-auto max-w-lg p-6">
      <h1 className="mb-3 text-xl font-semibold">Supabase ist noch nicht verbunden</h1>
      <p className="mb-3 text-muted-foreground">
        Lege im Projektordner eine Datei <code>.env.local</code> an (Vorlage: <code>.env.example</code>) mit
      </p>
      <pre className="overflow-x-auto rounded-md bg-muted p-3 text-sm">
        VITE_SUPABASE_URL=…{'\n'}VITE_SUPABASE_ANON_KEY=…
      </pre>
      <p className="mt-3 text-muted-foreground">Danach den Dev-Server neu starten.</p>
    </div>
  )
}
