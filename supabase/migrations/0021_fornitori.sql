-- 0021_fornitori.sql
-- Sezione Fornitori e Interventi (chiamate): SOLO amministratore.
-- Anagrafica fornitori globale, collegata a uno o più condomìni; gli interventi
-- aprono una chiamata via email al fornitore (che NON accede al portale).

begin;

-- Anagrafica fornitori (globale).
create table if not exists public.fornitori (
  id         bigint generated always as identity primary key,
  nome       text not null,
  categoria  text,                 -- es. elettricista, idraulico, muratore
  email      text,
  telefono   text,
  note       text,
  creato_il  timestamptz not null default now()
);

-- Collegamento fornitore <-> condominio (molti a molti).
create table if not exists public.fornitori_condominii (
  fornitore_id bigint not null references public.fornitori(id) on delete cascade,
  cod_sta      integer not null,
  primary key (fornitore_id, cod_sta)
);
create index if not exists idx_forn_cond_sta on public.fornitori_condominii (cod_sta);

-- Interventi (chiamate).
create table if not exists public.interventi (
  id               bigint generated always as identity primary key,
  fornitore_id     bigint references public.fornitori(id) on delete set null,
  cod_sta          integer not null,
  referente_ac_cod integer,                       -- condòmino referente (facoltativo)
  oggetto          text not null,
  descrizione      text,
  stato            text not null default 'aperto', -- aperto / in_corso / chiuso / annullato
  creato_il        timestamptz not null default now(),
  aggiornato_il    timestamptz not null default now(),
  email_inviata_il timestamptz
);
create index if not exists idx_interventi_sta  on public.interventi (cod_sta, creato_il desc);
create index if not exists idx_interventi_forn on public.interventi (fornitore_id);

create table if not exists public.interventi_allegati (
  id            bigint generated always as identity primary key,
  intervento_id bigint not null references public.interventi(id) on delete cascade,
  path          text not null,     -- bucket Storage "interventi"
  nome          text,
  creato_il     timestamptz not null default now()
);
create index if not exists idx_interventi_all on public.interventi_allegati (intervento_id);

-- Tutto admin-only: i fornitori non accedono, i condòmini non vedono la sezione.
alter table public.fornitori            enable row level security;
alter table public.fornitori_condominii enable row level security;
alter table public.interventi           enable row level security;
alter table public.interventi_allegati  enable row level security;

drop policy if exists forn_admin on public.fornitori;
create policy forn_admin on public.fornitori for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists fornc_admin on public.fornitori_condominii;
create policy fornc_admin on public.fornitori_condominii for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists interv_admin on public.interventi;
create policy interv_admin on public.interventi for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists interva_admin on public.interventi_allegati;
create policy interva_admin on public.interventi_allegati for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on
  public.fornitori, public.fornitori_condominii, public.interventi, public.interventi_allegati
to authenticated;

-- Bucket privato per gli allegati degli interventi (solo admin).
insert into storage.buckets (id, name, public) values ('interventi', 'interventi', false)
  on conflict (id) do nothing;
drop policy if exists interv_storage_admin on storage.objects;
create policy interv_storage_admin on storage.objects for all to authenticated
  using (bucket_id = 'interventi' and public.is_admin())
  with check (bucket_id = 'interventi' and public.is_admin());

commit;
