-- ============================================================================
-- Portale Mazzini v2 — Nuovo schema dati (specchio 1:1 di YStabili)
-- 0001_nuovo_schema.sql
--
-- Da eseguire UNA VOLTA nel SQL editor di Supabase.
-- Crea le tabelle del nuovo modello ACCANTO a quelle attuali (profiles,
-- rate_condomino, pagamenti, ...). Non tocca nulla dell'esistente: la
-- produzione continua a girare finché non facciamo il cutover.
--
-- PRINCIPIO: le chiavi sono quelle di YStabili, non si deduce più l'identità.
--   persona      = ac_cod                                   (anagcondomini.AC_COD)
--   unità        = (cod_sta, cod_gestione, cod_unita)       (unita PK)
--   occupazione  = (cod_sta, cod_gestione, cod_unita, c_cod)(condomini PK) = "scheda"
--   login        = un account per persona (o gruppo di duplicati)
--
-- I vincoli FK sono DEFERRABLE INITIALLY DEFERRED: dentro una transazione il
-- sync può fare upsert in qualunque ordine (figli prima dei padri) senza errori.
-- ============================================================================

-- ---------------------------------------------------------------- LOGIN ------
-- Proiezione pubblica dell'account di autenticazione (auth.users).
-- id = auth.users.id. Il sync lo crea insieme all'utente auth.
create table if not exists public.login (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text,
  nota        text,
  creato_il   timestamptz not null default now()
);

-- -------------------------------------------------------------- PERSONE ------
-- Una riga per persona (ac_cod). login_id = l'accesso EFFETTIVO della persona
-- (derivato: override di gruppi_persona se presente, altrimenti login singolo).
create table if not exists public.persone (
  ac_cod        integer primary key,
  cognome       text,
  nome          text,
  email         text,
  pec           text,
  cod_fiscale   text,
  cell          text,
  tel           text,
  login_id      uuid references public.login (id) on delete set null
                  deferrable initially deferred,
  aggiornato_il timestamptz not null default now()
);
create index if not exists idx_persone_login on public.persone (login_id);
create index if not exists idx_persone_email on public.persone (lower(email));
create index if not exists idx_persone_cf    on public.persone (cod_fiscale);

-- ------------------------------------------------------- GRUPPI_PERSONA ------
-- Override ESPLICITO e DUREVOLE del raggruppamento login.
-- Quando una persona reale ha più ac_cod (duplicati di anagrafica), qui si
-- elenca ogni ac_cod con il login condiviso. Il sync RISPETTA questa tabella e
-- non la sovrascrive mai: è l'unica fonte di "stessa persona = un login".
create table if not exists public.gruppi_persona (
  ac_cod    integer primary key references public.persone (ac_cod) on delete cascade
              deferrable initially deferred,
  login_id  uuid not null references public.login (id) on delete cascade
              deferrable initially deferred,
  nota      text,
  creato_il timestamptz not null default now()
);
create index if not exists idx_gruppi_login on public.gruppi_persona (login_id);

-- ---------------------------------------------------------------- UNITA ------
create table if not exists public.unita (
  cod_sta       integer not null,
  cod_gestione  integer not null,
  cod_unita     integer not null,
  interno       integer,            -- SOLO etichetta da mostrare, mai chiave
  descrizione   text,
  aggiornato_il timestamptz not null default now(),
  primary key (cod_sta, cod_gestione, cod_unita)
);

-- --------------------------------------------------------- OCCUPAZIONI -------
-- La "scheda": persona <-> unità con un ruolo, nella gestione corrente.
create table if not exists public.occupazioni (
  cod_sta       integer not null,
  cod_gestione  integer not null,
  cod_unita     integer not null,
  c_cod         integer not null,
  ac_cod        integer not null references public.persone (ac_cod)
                  deferrable initially deferred,
  ruolo         text,               -- proprietario / inquilino / usufruttuario / nudo_proprietario
  tipo_cond     text,               -- codice grezzo YStabili (PROP/INQU/USUF/NUDO)
  pagante       boolean default false,
  per_possesso  numeric,
  dal           date,
  al            date,
  principale    boolean,
  attivo        boolean not null default true,  -- false = ex (subentro): nascosta al condòmino, tenuta per i conti
  aggiornato_il timestamptz not null default now(),
  primary key (cod_sta, cod_gestione, cod_unita, c_cod),
  foreign key (cod_sta, cod_gestione, cod_unita)
    references public.unita (cod_sta, cod_gestione, cod_unita)
    deferrable initially deferred
);
-- Se la tabella era già stata creata da una versione precedente di questo file
-- (senza `attivo`), `create table if not exists` qui sopra non aggiunge la
-- colonna: la aggiungiamo esplicitamente, in modo idempotente.
alter table public.occupazioni add column if not exists attivo boolean not null default true;

create index if not exists idx_occ_ac    on public.occupazioni (ac_cod);
create index if not exists idx_occ_unita on public.occupazioni (cod_sta, cod_gestione, cod_unita);
create index if not exists idx_occ_sta   on public.occupazioni (cod_sta);
create index if not exists idx_occ_attivo on public.occupazioni (cod_sta, attivo);

-- ----------------------------------------------------------------- RATE ------
-- Scadenzario della gestione.
create table if not exists public.rate (
  cod_sta       integer not null,
  cod_gestione  integer not null,
  num_rata      integer not null,
  scadenza      date,
  descrizione   text,
  aggiornato_il timestamptz not null default now(),
  primary key (cod_sta, cod_gestione, num_rata)
);

-- ------------------------------------------------------ RATE_OCCUPAZIONE -----
-- Quota dovuta per ogni occupazione, per ogni rata.
-- stato_manuale / nota: override amministrativi (li usa lo studio dal portale).
create table if not exists public.rate_occupazione (
  cod_sta       integer not null,
  cod_gestione  integer not null,
  cod_unita     integer not null,
  c_cod         integer not null,
  num_rata      integer not null,
  importo       numeric not null default 0,
  stato_manuale text,
  nota          text,
  aggiornato_il timestamptz not null default now(),
  primary key (cod_sta, cod_gestione, cod_unita, c_cod, num_rata),
  foreign key (cod_sta, cod_gestione, cod_unita, c_cod)
    references public.occupazioni (cod_sta, cod_gestione, cod_unita, c_cod)
    on delete cascade deferrable initially deferred,
  foreign key (cod_sta, cod_gestione, num_rata)
    references public.rate (cod_sta, cod_gestione, num_rata)
    on delete cascade deferrable initially deferred
);
create index if not exists idx_rateocc_occ on public.rate_occupazione (cod_sta, cod_gestione, cod_unita, c_cod);

-- ----------------------------------------------------------- VERSAMENTI ------
-- Specchio dei versamenti YStabili (gestione corrente). Chiave naturale identica.
-- origine: 'import_ystabili' di default; lascia spazio a eventuali inserimenti
-- manuali futuri (origine='manuale', nreg negativo) senza rompere la chiave.
create table if not exists public.versamenti (
  cod_sta       integer not null,
  cod_gestione  integer not null,
  cod_unita     integer not null,
  nreg          integer not null,
  c_cod         integer not null,
  num_rata      integer not null,
  residuo       integer not null default 0,
  importo       numeric,
  data          date,
  descrizione   text,
  origine       text not null default 'import_ystabili',
  aggiornato_il timestamptz not null default now(),
  primary key (cod_sta, cod_gestione, cod_unita, nreg, c_cod, num_rata, residuo),
  foreign key (cod_sta, cod_gestione, cod_unita, c_cod)
    references public.occupazioni (cod_sta, cod_gestione, cod_unita, c_cod)
    on delete cascade deferrable initially deferred
);
create index if not exists idx_vers_occ on public.versamenti (cod_sta, cod_gestione, cod_unita, c_cod);

-- ---------------------------------------------------------------- ADMIN ------
-- Account dello studio (accesso completo). Popolare a mano con gli user_id
-- degli amministratori (es. Federico Mazzini).
create table if not exists public.admin (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nome    text,
  creato_il timestamptz not null default now()
);

-- -------------------------------------------------------------- GRANTS -------
-- Il ruolo `authenticated` accede via API: la RLS (file 0002) fa il gating.
-- Il `service_role` (sync del cockpit) bypassa la RLS: nessun grant serve.
grant select, insert, update, delete on
  public.login, public.persone, public.gruppi_persona, public.unita,
  public.occupazioni, public.rate, public.rate_occupazione, public.versamenti,
  public.admin
to authenticated;

-- Fine 0001. Prosegui con 0002_rls.sql.
