-- 0012_documenti_riservati.sql
-- Documenti condivisi con SOLO una parte dei condòmini di uno stabile:
-- gruppi nominabili di utenti + documenti riservati a un gruppo.
-- Il condòmino vede un documento riservato solo se è membro del gruppo.
-- Il sync usa la service key e bypassa la RLS: non è toccato.

begin;

-- ---------------------------------------------------------------- TABELLE ----
-- Gruppo di destinatari, definito per stabile (cod_sta = condominii.codice).
create table if not exists public.documenti_gruppi (
  id         bigint generated always as identity primary key,
  cod_sta    integer not null,
  nome       text not null,
  creato_il  timestamptz not null default now()
);
create index if not exists idx_doc_gruppi_sta on public.documenti_gruppi (cod_sta);

-- Membri del gruppo (per ac_cod).
create table if not exists public.documenti_gruppi_membri (
  gruppo_id  bigint not null references public.documenti_gruppi(id) on delete cascade,
  ac_cod     integer not null,
  primary key (gruppo_id, ac_cod)
);

-- Documenti riservati a un gruppo.
create table if not exists public.documenti_riservati (
  id            bigint generated always as identity primary key,
  gruppo_id     bigint not null references public.documenti_gruppi(id) on delete cascade,
  cod_sta       integer not null,
  name          text not null,
  cat           text,
  year          integer,
  size          text,
  storage_path  text not null,
  uploaded_at   timestamptz not null default now()
);
create index if not exists idx_doc_ris_gruppo on public.documenti_riservati (gruppo_id);
create index if not exists idx_doc_ris_sta    on public.documenti_riservati (cod_sta);

-- ------------------------------------------------------------------ HELPER ---
-- Il condòmino loggato è membro di questo gruppo?
create or replace function public.in_doc_gruppo(p_gruppo bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.documenti_gruppi_membri m
    where m.gruppo_id = p_gruppo and m.ac_cod in (select public.my_ac_cods())
  )
$$;

-- --------------------------------------------------------------------- RLS ---
alter table public.documenti_gruppi        enable row level security;
alter table public.documenti_gruppi_membri enable row level security;
alter table public.documenti_riservati     enable row level security;

-- Gruppi e membri: solo admin (il condòmino non li legge mai direttamente).
drop policy if exists dg_admin on public.documenti_gruppi;
create policy dg_admin on public.documenti_gruppi for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists dgm_admin on public.documenti_gruppi_membri;
create policy dgm_admin on public.documenti_gruppi_membri for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Documenti riservati: admin tutto; condòmino solo se membro del gruppo.
drop policy if exists dr_admin on public.documenti_riservati;
create policy dr_admin on public.documenti_riservati for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists dr_sel on public.documenti_riservati;
create policy dr_sel on public.documenti_riservati for select to authenticated
  using (public.is_admin() or public.in_doc_gruppo(gruppo_id));

-- ---------------------------------------------------------- STORAGE bucket ---
insert into storage.buckets (id, name, public)
  values ('docs-riservati', 'docs-riservati', false)
  on conflict (id) do nothing;

-- Scrittura: solo admin. Lettura (per gli URL firmati): autenticati; la
-- scoperta del percorso è comunque gated dalla RLS sui metadati qui sopra.
drop policy if exists dr_storage_admin on storage.objects;
create policy dr_storage_admin on storage.objects for all to authenticated
  using (bucket_id = 'docs-riservati' and public.is_admin())
  with check (bucket_id = 'docs-riservati' and public.is_admin());
drop policy if exists dr_storage_read on storage.objects;
create policy dr_storage_read on storage.objects for select to authenticated
  using (bucket_id = 'docs-riservati');

commit;
