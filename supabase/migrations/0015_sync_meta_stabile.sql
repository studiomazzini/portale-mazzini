-- 0015_sync_meta_stabile.sql
-- Data di aggiornamento dei versamenti PER SINGOLO STABILE: il sync aggiorna la
-- data di uno stabile solo quando i versamenti di quello stabile variano davvero
-- (confronto hash per stabile). Sostituisce di fatto la data globale sync_meta.

create table if not exists public.sync_meta_stabile (
  cod_sta                   integer primary key,
  versamenti_hash           text,
  versamenti_aggiornati_il  timestamptz,
  ultimo_sync_il            timestamptz
);

alter table public.sync_meta_stabile enable row level security;

-- Lettura consentita agli utenti autenticati (solo una data, non è sensibile).
drop policy if exists sms_read on public.sync_meta_stabile;
create policy sms_read on public.sync_meta_stabile
  for select to authenticated using (true);

grant select on public.sync_meta_stabile to authenticated;
-- La scrittura avviene solo dal sync con la service key (bypassa la RLS).
