-- 0017_deleghe_visibilita.sql
-- Delega di visibilità: un accesso (delegato) può vedere anche le posizioni di
-- un altro (delegante), mantenendo il proprio login e i propri dati.
-- Es.: il figlio vede anche le posizioni del padre. A senso unico, revocabile.
-- Questa migrazione copre la delega "TUTTA LA PERSONA" (cod_sta null).
-- La variante "solo un condominio" (cod_sta valorizzato) sarà aggiunta a parte.

begin;

create table if not exists public.deleghe_visibilita (
  id                  bigint generated always as identity primary key,
  delegato_login_id   uuid not null,   -- account che ACQUISISCE la visibilità
  delegante_login_id  uuid not null,   -- account le cui posizioni vengono condivise
  cod_sta             integer,         -- null = tutta la persona; valorizzato = solo quel condominio (futuro)
  creato_il           timestamptz not null default now(),
  unique (delegato_login_id, delegante_login_id, cod_sta)
);
create index if not exists idx_deleghe_delegato on public.deleghe_visibilita (delegato_login_id);

-- my_ac_cods ora include anche gli ac_cod dei deleganti "tutta la persona".
create or replace function public.my_ac_cods()
returns setof integer language sql stable security definer set search_path = public as $$
  select ac_cod from public.persone where login_id = auth.uid()
  union
  select p.ac_cod from public.persone p
  where p.login_id in (
    select d.delegante_login_id from public.deleghe_visibilita d
    where d.delegato_login_id = auth.uid() and d.cod_sta is null
  )
$$;

alter table public.deleghe_visibilita enable row level security;

drop policy if exists deleghe_admin on public.deleghe_visibilita;
create policy deleghe_admin on public.deleghe_visibilita for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists deleghe_sel_self on public.deleghe_visibilita;
create policy deleghe_sel_self on public.deleghe_visibilita for select to authenticated
  using (delegato_login_id = auth.uid());

-- Il delegato può leggere l'anagrafica dei deleganti (per nomi/etichette).
drop policy if exists persone_delega_sel on public.persone;
create policy persone_delega_sel on public.persone for select to authenticated
  using (
    login_id in (
      select d.delegante_login_id from public.deleghe_visibilita d
      where d.delegato_login_id = auth.uid()
    )
  );

commit;
