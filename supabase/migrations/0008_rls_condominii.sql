-- 0008_rls_condominii.sql
-- Blindatura dell'anagrafica stabili: un condòmino può leggere SOLO i condomìni
-- dove ha un'occupazione; l'admin (tabella public.admin) vede tutto.
-- La service key (sync, functions) bypassa la RLS: non è toccata.
--
-- NB: `condominii` è condivisa col portale vecchio. È sicura perché lo studio
-- accede solo con studiomazzinibo@gmail.com, che è in public.admin.

-- Rimuove la vecchia policy aperta del portale originale (qual = true per
-- public): era lei a lasciar leggere TUTTI gli stabili a qualsiasi utente.
drop policy if exists "Lettura condominii" on public.condominii;

alter table public.condominii enable row level security;

-- admin: pieno accesso
drop policy if exists condominii_admin on public.condominii;
create policy condominii_admin on public.condominii for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- condòmino: solo i propri stabili (codice = cod_sta delle sue occupazioni)
drop policy if exists condominii_sel on public.condominii;
create policy condominii_sel on public.condominii for select to authenticated
  using (
    public.is_admin()
    or codice in (
      select distinct o.cod_sta::text
      from public.occupazioni o
      where o.ac_cod in (select public.my_ac_cods())
    )
  );
