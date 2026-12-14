-- 0013_documenti_delete.sql
-- Garantisce all'admin il permesso di ELIMINARE i documenti condominiali e
-- generali (tabelle condivise col vecchio portale) e i relativi file nello
-- storage. Solo policy AGGIUNTIVE per l'admin: non abilita la RLS dove è
-- spenta e non tocca le policy esistenti del vecchio portale.

-- Tabelle (se la RLS è spenta queste policy restano inerti e l'eliminazione
-- funziona comunque; se è accesa, abilitano l'admin a cancellare).
drop policy if exists docs_admin_delete on public.docs;
create policy docs_admin_delete on public.docs
  for delete to authenticated using (public.is_admin());

drop policy if exists general_docs_admin_delete on public.general_docs;
create policy general_docs_admin_delete on public.general_docs
  for delete to authenticated using (public.is_admin());

-- Storage: eliminazione dei file dai bucket dei documenti, solo admin.
drop policy if exists docs_cond_delete_admin on storage.objects;
create policy docs_cond_delete_admin on storage.objects
  for delete to authenticated
  using (bucket_id = 'docs-condominiali' and public.is_admin());

drop policy if exists docs_gen_delete_admin on storage.objects;
create policy docs_gen_delete_admin on storage.objects
  for delete to authenticated
  using (bucket_id = 'docs-generali' and public.is_admin());
