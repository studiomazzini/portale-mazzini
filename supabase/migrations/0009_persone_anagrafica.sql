-- 0009_persone_anagrafica.sql
-- Campi anagrafici aggiuntivi su persone (indirizzo, recapiti secondari…),
-- popolati dalla sincronizzazione v2-sync da anagcondomini di YStabili.
-- Sola lettura nel portale: le modifiche organiche si fanno sul gestionale.

alter table public.persone add column if not exists titolo    text;
alter table public.persone add column if not exists indirizzo text;
alter table public.persone add column if not exists cap       text;
alter table public.persone add column if not exists localita  text;
alter table public.persone add column if not exists prov      text;
alter table public.persone add column if not exists presso    text;
alter table public.persone add column if not exists tel2      text;
alter table public.persone add column if not exists cell2     text;
alter table public.persone add column if not exists email2    text;
