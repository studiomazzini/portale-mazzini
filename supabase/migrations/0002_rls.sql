-- ============================================================================
-- Portale Mazzini v2 — Row Level Security
-- 0002_rls.sql   (eseguire DOPO 0001_nuovo_schema.sql)
--
-- Chi vede cosa:
--   - condòmino: le proprie persone, le proprie occupazioni (schede) e le
--     relative rate/versamenti, più lo scadenzario dei suoi stabili;
--   - proprietario (opzione B): anche la posizione dell'inquilino sulle PROPRIE
--     unità, in SOLA LETTURA;
--   - admin (studio): tutto.
-- Il sync usa la service key e BYPASSA la RLS: non è toccato da queste regole.
-- ============================================================================

-- ------------------------------------------------- funzioni di supporto ------
-- Gli ac_cod della persona (o gruppo) loggata.
create or replace function public.my_ac_cods()
returns setof integer language sql stable security definer set search_path = public as $$
  select ac_cod from public.persone where login_id = auth.uid()
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin where user_id = auth.uid())
$$;

-- Le unità su cui la persona loggata è TITOLARE (non inquilino): servono per
-- l'opzione B (il proprietario vede l'inquilino di quelle unità).
create or replace function public.my_unita_titolare()
returns table (cod_sta integer, cod_gestione integer, cod_unita integer)
language sql stable security definer set search_path = public as $$
  select distinct o.cod_sta, o.cod_gestione, o.cod_unita
  from public.occupazioni o
  where o.ac_cod in (select public.my_ac_cods())
    and o.attivo
    and coalesce(o.ruolo, '') <> 'inquilino'
$$;

-- Posso vedere questa occupazione? (mia, oppure inquilino di una mia unità)
create or replace function public.can_see_occ(p_sta int, p_ge int, p_uni int, p_ccod int)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.occupazioni o
    where o.cod_sta = p_sta and o.cod_gestione = p_ge
      and o.cod_unita = p_uni and o.c_cod = p_ccod
      and (
        o.ac_cod in (select public.my_ac_cods())
        or (coalesce(o.ruolo,'') = 'inquilino' and o.attivo
            and (o.cod_sta, o.cod_gestione, o.cod_unita)
                in (select cod_sta, cod_gestione, cod_unita from public.my_unita_titolare()))
      )
  )
$$;

-- --------------------------------------------------------- abilita RLS -------
alter table public.login            enable row level security;
alter table public.persone          enable row level security;
alter table public.gruppi_persona   enable row level security;
alter table public.unita            enable row level security;
alter table public.occupazioni      enable row level security;
alter table public.rate             enable row level security;
alter table public.rate_occupazione enable row level security;
alter table public.versamenti       enable row level security;
alter table public.admin            enable row level security;

-- ------------------------------------------------------------- policy --------
-- Convenzione: una policy "admin" a pieno accesso + una SELECT per il condòmino.

-- LOGIN
drop policy if exists login_admin on public.login;
create policy login_admin on public.login for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists login_self on public.login;
create policy login_self on public.login for select to authenticated
  using (id = auth.uid());

-- PERSONE
drop policy if exists persone_admin on public.persone;
create policy persone_admin on public.persone for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists persone_sel on public.persone;
create policy persone_sel on public.persone for select to authenticated
  using (
    login_id = auth.uid()
    or ac_cod in (
      select o.ac_cod from public.occupazioni o
      where coalesce(o.ruolo,'') = 'inquilino' and o.attivo
        and (o.cod_sta, o.cod_gestione, o.cod_unita)
            in (select cod_sta, cod_gestione, cod_unita from public.my_unita_titolare())
    )
  );

-- GRUPPI_PERSONA — solo admin
drop policy if exists gruppi_admin on public.gruppi_persona;
create policy gruppi_admin on public.gruppi_persona for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- UNITA
drop policy if exists unita_admin on public.unita;
create policy unita_admin on public.unita for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists unita_sel on public.unita;
create policy unita_sel on public.unita for select to authenticated
  using (
    (cod_sta, cod_gestione, cod_unita) in (
      select o.cod_sta, o.cod_gestione, o.cod_unita from public.occupazioni o
      where o.ac_cod in (select public.my_ac_cods())
    )
  );

-- OCCUPAZIONI
drop policy if exists occ_admin on public.occupazioni;
create policy occ_admin on public.occupazioni for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists occ_sel on public.occupazioni;
create policy occ_sel on public.occupazioni for select to authenticated
  using (
    ac_cod in (select public.my_ac_cods())
    or (coalesce(ruolo,'') = 'inquilino' and attivo
        and (cod_sta, cod_gestione, cod_unita)
            in (select cod_sta, cod_gestione, cod_unita from public.my_unita_titolare()))
  );

-- RATE (scadenzario) — visibile se ho un'occupazione in quella gestione
drop policy if exists rate_admin on public.rate;
create policy rate_admin on public.rate for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists rate_sel on public.rate;
create policy rate_sel on public.rate for select to authenticated
  using (
    (cod_sta, cod_gestione) in (
      select distinct o.cod_sta, o.cod_gestione from public.occupazioni o
      where o.ac_cod in (select public.my_ac_cods())
    )
  );

-- RATE_OCCUPAZIONE
drop policy if exists rateocc_admin on public.rate_occupazione;
create policy rateocc_admin on public.rate_occupazione for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists rateocc_sel on public.rate_occupazione;
create policy rateocc_sel on public.rate_occupazione for select to authenticated
  using (public.can_see_occ(cod_sta, cod_gestione, cod_unita, c_cod));

-- VERSAMENTI
drop policy if exists vers_admin on public.versamenti;
create policy vers_admin on public.versamenti for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists vers_sel on public.versamenti;
create policy vers_sel on public.versamenti for select to authenticated
  using (public.can_see_occ(cod_sta, cod_gestione, cod_unita, c_cod));

-- ADMIN — solo admin si legge/gestisce
drop policy if exists admin_admin on public.admin;
create policy admin_admin on public.admin for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Fine 0002. Prosegui con 0003_viste.sql.
