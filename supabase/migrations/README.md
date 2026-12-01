# Portale Mazzini v2 — Migrazioni (Fase 1)

Nuovo schema dati, **specchio 1:1 di YStabili**. Le tabelle nascono **accanto**
a quelle attuali: la produzione continua a girare, il cutover si fa dopo.

## Ordine di esecuzione (SQL editor di Supabase)

1. `0001_nuovo_schema.sql` — tabelle, indici, vincoli, grant.
2. `0002_rls.sql` — Row Level Security (chi vede cosa) + funzioni di supporto.
3. `0003_viste.sql` — viste (saldo per scheda, inquilino↔proprietario, ecc.).

Sono idempotenti (`create ... if not exists`, `create or replace`, `drop policy
if exists`): puoi rilanciarli senza danni.

## Il modello in breve

- **persona** = `ac_cod` → tabella `persone`
- **unità** = `(cod_sta, cod_gestione, cod_unita)` → `unita` (`interno` è solo etichetta)
- **occupazione / scheda** = `(cod_sta, cod_gestione, cod_unita, c_cod)` → `occupazioni`
- **login** = un account per persona → `login`; i duplicati condividono il login
  tramite `gruppi_persona` (override esplicito, il sync non lo sovrascrive mai)
- **rate** = scadenzario; **rate_occupazione** = dovuto per scheda; **versamenti** = specchio YStabili
- **admin** = account dello studio (accesso completo)

## Visibilità (RLS)

- Condòmino: le proprie persone/schede, le relative rate e versamenti, lo
  scadenzario dei suoi stabili.
- Proprietario (**opzione B**): anche la posizione dell'inquilino sulle proprie
  unità, in **sola lettura** (vista `v_inquilino_del_proprietario`).
- Admin: tutto. Popolare `public.admin` con gli `user_id` dello studio.
- Il **sync del cockpit** usa la *service key* e **bypassa** la RLS: non è toccato.

## Note / scelte

- I vincoli FK sono `deferrable initially deferred`: il sync può fare upsert in
  qualunque ordine dentro una transazione.
- `rate_occupazione.stato_manuale` / `nota` e `versamenti.origine` lasciano spazio
  agli override manuali dello studio (stato rata forzato, eventuale versamento
  non da YStabili) senza rompere le chiavi naturali.
- Nessuna policy di INSERT/UPDATE per il condòmino: i dati li scrive solo il sync
  (service key) o l'admin.

## Prossimi passi

- **Fase 2**: riscrivere il sync del cockpit su questo schema (upsert per chiave
  naturale + riconciliazione); girare in dry-run e confrontare i totali con YStabili.
- **Migrazione login esistenti**: i 3.567 profili con `cod_anagrafica` affidabile
  si mappano da soli; i 5 attivi dalla lista validata (Zanardi 3563, Zanatta 1464,
  Immobiliare Sofia 2241×2 unità, Federico = escluso).
