-- ============================================================================
-- Portale Mazzini v2 — Allegati agli avvisi (funzione nuova)
-- 0005_avvisi_allegati.sql   (eseguire DOPO 0004_comunicazioni.sql)
--
-- Lo studio puo' allegare file a un avviso; i condòmini che vedono l'avviso
-- possono scaricarli. File nel bucket Storage privato "avvisi".
-- ============================================================================

create table if not exists public.avvisi_allegati_v2 (
  id         uuid primary key default gen_random_uuid(),
  avviso_id  uuid not null references public.avvisi_v2 (id) on delete cascade,
  path       text not null,          -- percorso nel bucket "avvisi"
  nome       text,
  creato_il  timestamptz not null default now()
);
create index if not exists idx_avvisi_all_v2 on public.avvisi_allegati_v2 (avviso_id);

alter table public.avvisi_allegati_v2 enable row level security;
drop policy if exists avvall_v2_admin on public.avvisi_allegati_v2;
create policy avvall_v2_admin on public.avvisi_allegati_v2 for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists avvall_v2_sel on public.avvisi_allegati_v2;
create policy avvall_v2_sel on public.avvisi_allegati_v2 for select to authenticated
  using (exists (
    select 1 from public.avvisi_v2 a
    where a.id = avviso_id
      and (a.cod_sta is null or a.cod_sta in (select public.my_stabili()))
  ));

grant select, insert, update, delete on public.avvisi_allegati_v2 to authenticated;

-- ---------------------------------------------------- Storage: bucket avvisi --
-- Crea il bucket privato e le policy (lo studio carica, chi è loggato scarica;
-- la visibilità dell'allegato è comunque filtrata dalla tabella qui sopra).
insert into storage.buckets (id, name, public)
values ('avvisi', 'avvisi', false)
on conflict (id) do nothing;

drop policy if exists avvisi_bucket_admin on storage.objects;
create policy avvisi_bucket_admin on storage.objects for all to authenticated
  using (bucket_id = 'avvisi' and public.is_admin())
  with check (bucket_id = 'avvisi' and public.is_admin());

drop policy if exists avvisi_bucket_read on storage.objects;
create policy avvisi_bucket_read on storage.objects for select to authenticated
  using (bucket_id = 'avvisi');

-- Fine 0005.
