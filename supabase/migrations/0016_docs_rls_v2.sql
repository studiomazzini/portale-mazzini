-- 0016_docs_rls_v2.sql
-- I documenti condominiali e generali devono seguire la STESSA logica delle
-- Posizioni: il condòmino vede i documenti di TUTTI i condomìni in cui ha
-- un'occupazione (quindi anche per gli utenti collegati/multi-posizione).
-- Policy AGGIUNTIVE (permissive, in OR con le esistenti): allargano la
-- visibilità a tutti i propri stabili, senza togliere nulla.

-- docs = condominii.id (cond_id) -> condominii.codice = cod_sta (occupazioni)
drop policy if exists docs_sel_v2 on public.docs;
create policy docs_sel_v2 on public.docs
  for select to authenticated using (
    public.is_admin()
    or cond_id in (
      select c.id from public.condominii c
      where c.codice in (
        select distinct o.cod_sta::text from public.occupazioni o
        where o.ac_cod in (select public.my_ac_cods())
      )
    )
  );

drop policy if exists general_docs_sel_v2 on public.general_docs;
create policy general_docs_sel_v2 on public.general_docs
  for select to authenticated using (
    public.is_admin()
    or cond_id in (
      select c.id from public.condominii c
      where c.codice in (
        select distinct o.cod_sta::text from public.occupazioni o
        where o.ac_cod in (select public.my_ac_cods())
      )
    )
  );

-- Lettura dei file nello storage (per gli URL firmati). Stessa impostazione già
-- usata per gli altri bucket: autenticati; la scoperta del percorso resta gated
-- dalla RLS sui metadati qui sopra.
drop policy if exists docs_cond_read_auth on storage.objects;
create policy docs_cond_read_auth on storage.objects
  for select to authenticated using (bucket_id = 'docs-condominiali');

drop policy if exists docs_gen_read_auth on storage.objects;
create policy docs_gen_read_auth on storage.objects
  for select to authenticated using (bucket_id = 'docs-generali');
