-- 0011_sync_meta.sql
-- Riga unica di metadati del sync. Serve a mostrare al condòmino la data
-- dell'ultimo AGGIORNAMENTO DEI VERSAMENTI: la data cambia solo quando i
-- versamenti variano davvero (confronto hash fatto dal sync), non ad ogni run.

create table if not exists public.sync_meta (
  id                        integer primary key default 1,
  versamenti_hash           text,
  versamenti_aggiornati_il  timestamptz,
  ultimo_sync_il            timestamptz,
  constraint sync_meta_singleton check (id = 1)
);

insert into public.sync_meta (id) values (1) on conflict (id) do nothing;

alter table public.sync_meta enable row level security;

-- Lettura consentita a tutti gli utenti autenticati (sola riga di metadati).
drop policy if exists sync_meta_read on public.sync_meta;
create policy sync_meta_read on public.sync_meta
  for select to authenticated using (true);

grant select on public.sync_meta to authenticated;
-- La scrittura avviene solo dal sync con la service key (bypassa la RLS).
