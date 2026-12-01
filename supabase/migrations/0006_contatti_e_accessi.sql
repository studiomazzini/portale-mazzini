-- 0006_contatti_e_accessi.sql
-- Contatti dello studio (riga singola) + flag `attivo` sul login per
-- abilitare/disabilitare l'accesso di una persona.

begin;

-- ---------------------------------------------------------- CONTATTI STUDIO --
-- Un'unica riga (id = 1) con i recapiti dello studio: mostrati a piè di pagina
-- e usati come indirizzo per le email. Modificabile solo dall'admin.
create table if not exists public.contatti_studio (
  id            smallint primary key default 1,
  nome          text,
  telefono      text,
  email         text,
  indirizzo     text,
  orari         text,
  aggiornato_il timestamptz not null default now(),
  constraint contatti_studio_una_riga check (id = 1)
);

insert into public.contatti_studio (id, nome, email)
  values (1, 'Studio Amministrazioni Immobiliari Mazzini & C.', 'studiomazzinibo@gmail.com')
  on conflict (id) do nothing;

alter table public.contatti_studio enable row level security;

drop policy if exists contatti_studio_read on public.contatti_studio;
create policy contatti_studio_read on public.contatti_studio
  for select to authenticated using (true);

drop policy if exists contatti_studio_admin on public.contatti_studio;
create policy contatti_studio_admin on public.contatti_studio
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ------------------------------------------------------------- LOGIN.ATTIVO --
-- false = accesso disabilitato (enforcement reale: ban dell'account auth,
-- fatto dalla funzione gestione-accesso). Qui serve solo a mostrarne lo stato.
alter table public.login add column if not exists attivo boolean not null default true;

commit;
