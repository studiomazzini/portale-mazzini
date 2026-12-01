-- ============================================================================
-- Portale Mazzini v2 — Comunicazioni: Avvisi e Segnalazioni
-- 0004_comunicazioni.sql   (eseguire DOPO 0003_viste.sql)
--
-- NB: il VECCHIO portale ha già tabelle `avvisi` e `segnalazioni` (in produzione).
-- Per non toccarle, le tabelle nuove usano il suffisso _v2. Al cutover si
-- rinominano (le vecchie via, le _v2 diventano quelle ufficiali).
--
--   avvisi_v2                 studio -> condòmini (per stabile, o globale)
--   segnalazioni_v2           condòmino -> studio (con stato e risposta)
--   segnalazioni_allegati_v2  file allegati a una segnalazione (Supabase Storage)
-- ============================================================================

-- Helper: gli stabili dove la persona loggata ha un'occupazione attiva.
create or replace function public.my_stabili()
returns setof integer language sql stable security definer set search_path = public as $$
  select distinct o.cod_sta from public.occupazioni o
  where o.ac_cod in (select public.my_ac_cods()) and o.attivo
$$;

-- ---------------------------------------------------------------- AVVISI ------
create table if not exists public.avvisi_v2 (
  id         uuid primary key default gen_random_uuid(),
  cod_sta    integer,                    -- null = avviso globale (tutti gli stabili)
  titolo     text not null,
  testo      text not null,
  creato_da  uuid default auth.uid() references auth.users (id) on delete set null,
  creato_il  timestamptz not null default now()
);
create index if not exists idx_avvisi_v2_sta on public.avvisi_v2 (cod_sta, creato_il desc);

alter table public.avvisi_v2 enable row level security;
drop policy if exists avvisi_v2_admin on public.avvisi_v2;
create policy avvisi_v2_admin on public.avvisi_v2 for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists avvisi_v2_sel on public.avvisi_v2;
create policy avvisi_v2_sel on public.avvisi_v2 for select to authenticated
  using (cod_sta is null or cod_sta in (select public.my_stabili()));

-- ----------------------------------------------------------- SEGNALAZIONI -----
create table if not exists public.segnalazioni_v2 (
  id          uuid primary key default gen_random_uuid(),
  cod_sta     integer,
  cod_unita   integer,
  ac_cod      integer,
  oggetto     text not null,
  testo       text not null,
  stato       text not null default 'aperta',   -- aperta / in_lavorazione / chiusa
  risposta    text,
  creato_da   uuid default auth.uid() references auth.users (id) on delete set null,
  creato_il   timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index if not exists idx_segn_v2_creato_da on public.segnalazioni_v2 (creato_da, creato_il desc);
create index if not exists idx_segn_v2_sta on public.segnalazioni_v2 (cod_sta, stato);

alter table public.segnalazioni_v2 enable row level security;
drop policy if exists segn_v2_admin on public.segnalazioni_v2;
create policy segn_v2_admin on public.segnalazioni_v2 for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
-- il condòmino vede e crea solo le proprie; non può cambiarne lo stato (update = admin)
drop policy if exists segn_v2_sel on public.segnalazioni_v2;
create policy segn_v2_sel on public.segnalazioni_v2 for select to authenticated
  using (creato_da = auth.uid());
drop policy if exists segn_v2_ins on public.segnalazioni_v2;
create policy segn_v2_ins on public.segnalazioni_v2 for insert to authenticated
  with check (creato_da = auth.uid());

-- ------------------------------------------------- SEGNALAZIONI_ALLEGATI ------
create table if not exists public.segnalazioni_allegati_v2 (
  id              uuid primary key default gen_random_uuid(),
  segnalazione_id uuid not null references public.segnalazioni_v2 (id) on delete cascade,
  path            text not null,          -- percorso nel bucket Storage "segnalazioni"
  nome            text,
  creato_il       timestamptz not null default now()
);
create index if not exists idx_segn_all_v2 on public.segnalazioni_allegati_v2 (segnalazione_id);

alter table public.segnalazioni_allegati_v2 enable row level security;
drop policy if exists segnall_v2_admin on public.segnalazioni_allegati_v2;
create policy segnall_v2_admin on public.segnalazioni_allegati_v2 for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists segnall_v2_sel on public.segnalazioni_allegati_v2;
create policy segnall_v2_sel on public.segnalazioni_allegati_v2 for select to authenticated
  using (exists (select 1 from public.segnalazioni_v2 s where s.id = segnalazione_id and s.creato_da = auth.uid()));
drop policy if exists segnall_v2_ins on public.segnalazioni_allegati_v2;
create policy segnall_v2_ins on public.segnalazioni_allegati_v2 for insert to authenticated
  with check (exists (select 1 from public.segnalazioni_v2 s where s.id = segnalazione_id and s.creato_da = auth.uid()));

grant select, insert, update, delete on
  public.avvisi_v2, public.segnalazioni_v2, public.segnalazioni_allegati_v2
to authenticated;

-- ----------------------------------------------------------------------------
-- STORAGE (da fare UNA VOLTA dalla dashboard, SOLO per gli allegati):
--   1) Storage -> New bucket: nome "segnalazioni", PRIVATO.
--   2) Policy sul bucket (Storage -> Policies):
--      - authenticated puo' INSERT/SELECT dove il primo segmento del path = auth.uid();
--      - is_admin() puo' SELECT tutto.
--   Senza bucket, le segnalazioni funzionano lo stesso: solo gli allegati danno errore.
-- ----------------------------------------------------------------------------
