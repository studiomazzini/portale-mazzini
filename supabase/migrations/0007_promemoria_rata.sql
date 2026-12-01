-- 0007_promemoria_rata.sql
-- Traccia l'invio del promemoria email per ogni quota di rata, così da non
-- sollecitare due volte la stessa persona.
alter table public.rate_occupazione
  add column if not exists promemoria_inviato timestamptz;
