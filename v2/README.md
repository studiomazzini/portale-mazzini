# Portale Mazzini v2 — Frontend (Fase 3)

Nuovo frontend **modulare** (React 19 + Vite + Tailwind + Supabase), costruito sul
nuovo schema a chiavi naturali. Sostituisce il monolite `App.jsx` da 246 KB con
moduli piccoli e leggibili. Gira **in parallelo** alla produzione finché non si fa
il cutover.

## Avvio

```
cd v2
npm install
cp .env.example .env     # poi compila VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (ANON, non la service key!)
npm run dev
```

La anon key è su Supabase → Project Settings → API. La sicurezza è data dalla RLS
(file `supabase/migrations/0002_rls.sql`), non dal nascondere la key.

## Struttura

```
src/
  lib/
    supabase.js   client Supabase (anon key)
    util.js       formattazioni, stato saldo, hook useAsync
    data.js       TUTTE le query sul nuovo schema (un solo posto)
  auth/
    AuthProvider  sessione + rilevamento admin
    Login         accesso email/password
  ui/
    Shell         layout, header, navigazione
    SchedaCard    una scheda con Dovuto/Versato e dettaglio rate/versamenti
  pages/
    MiePosizioni  vista condòmino: le sue schede (+ inquilini delle sue unità, opzione B)
    Elenco        vista admin: condòmini di uno stabile con saldi
  App.jsx         instradamento minimale
```

## Cosa fa già

- Login e sessione (Supabase Auth).
- **Condòmino**: le proprie posizioni con Dovuto/Versato/Saldo (dalla vista
  `v_occupazione_saldo`), dettaglio rate e versamenti per scheda. Una persona con
  più unità vede più schede sotto un unico accesso.
- **Opzione B**: il proprietario vede, in sola lettura, l'inquilino delle sue unità.
- **Admin** (riga in `public.admin`): elenco condòmini per stabile con i saldi.

## Prossimi incrementi (Fase 3 — resto)

Avvisi, Segnalazioni (con allegati), Documenti, notifiche push (PWA), e il
pannello admin completo (invio accessi, gestione avvisi). La base dati e i moduli
sono pronti per aggiungerli come nuove pagine in `src/pages`.

## Cutover

Quando il v2 è validato, diventa la root del progetto (o si fa puntare Netlify a
`v2/`) e si dismette il vecchio `src/App.jsx`.
