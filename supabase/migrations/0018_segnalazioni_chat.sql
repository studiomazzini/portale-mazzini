-- 0018_segnalazioni_chat.sql
-- Segnalazioni come conversazione: messaggi bidirezionali (condòmino <-> studio)
-- con allegati per ogni messaggio. Il primo messaggio resta la segnalazione
-- (segnalazioni_v2.testo + segnalazioni_allegati_v2); i successivi vanno qui.

begin;

-- ------------------------------------------------- MESSAGGI (thread) ----------
create table if not exists public.segnalazioni_messaggi_v2 (
  id              uuid primary key default gen_random_uuid(),
  segnalazione_id uuid not null references public.segnalazioni_v2 (id) on delete cascade,
  autore          uuid default auth.uid() references auth.users (id) on delete set null,
  da_studio       boolean not null default false,   -- true = scritto dallo studio
  testo           text not null default '',
  creato_il       timestamptz not null default now()
);
create index if not exists idx_segn_msg_v2 on public.segnalazioni_messaggi_v2 (segnalazione_id, creato_il);

alter table public.segnalazioni_messaggi_v2 enable row level security;
drop policy if exists segnmsg_v2_admin on public.segnalazioni_messaggi_v2;
create policy segnmsg_v2_admin on public.segnalazioni_messaggi_v2 for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists segnmsg_v2_sel on public.segnalazioni_messaggi_v2;
create policy segnmsg_v2_sel on public.segnalazioni_messaggi_v2 for select to authenticated
  using (exists (select 1 from public.segnalazioni_v2 s where s.id = segnalazione_id and s.creato_da = auth.uid()));
drop policy if exists segnmsg_v2_ins on public.segnalazioni_messaggi_v2;
create policy segnmsg_v2_ins on public.segnalazioni_messaggi_v2 for insert to authenticated
  with check (
    autore = auth.uid() and da_studio = false
    and exists (select 1 from public.segnalazioni_v2 s where s.id = segnalazione_id and s.creato_da = auth.uid())
  );

-- ------------------------------------------- ALLEGATI DEI MESSAGGI ------------
create table if not exists public.segnalazioni_msg_allegati_v2 (
  id           uuid primary key default gen_random_uuid(),
  messaggio_id uuid not null references public.segnalazioni_messaggi_v2 (id) on delete cascade,
  path         text not null,          -- bucket Storage "segnalazioni"
  nome         text,
  creato_il    timestamptz not null default now()
);
create index if not exists idx_segn_msg_all_v2 on public.segnalazioni_msg_allegati_v2 (messaggio_id);

alter table public.segnalazioni_msg_allegati_v2 enable row level security;
drop policy if exists segnmsgall_v2_admin on public.segnalazioni_msg_allegati_v2;
create policy segnmsgall_v2_admin on public.segnalazioni_msg_allegati_v2 for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists segnmsgall_v2_sel on public.segnalazioni_msg_allegati_v2;
create policy segnmsgall_v2_sel on public.segnalazioni_msg_allegati_v2 for select to authenticated
  using (exists (
    select 1 from public.segnalazioni_messaggi_v2 m
    join public.segnalazioni_v2 s on s.id = m.segnalazione_id
    where m.id = messaggio_id and s.creato_da = auth.uid()
  ));
drop policy if exists segnmsgall_v2_ins on public.segnalazioni_msg_allegati_v2;
create policy segnmsgall_v2_ins on public.segnalazioni_msg_allegati_v2 for insert to authenticated
  with check (exists (select 1 from public.segnalazioni_messaggi_v2 m where m.id = messaggio_id and m.autore = auth.uid()));

-- ----------- al nuovo messaggio: aggiorna "aggiornato_il" e riapri se chiusa --
create or replace function public.tg_segn_msg_bump() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.segnalazioni_v2
    set aggiornato_il = now(),
        stato = case when not NEW.da_studio and stato = 'chiusa' then 'aperta' else stato end
    where id = NEW.segnalazione_id;
  return NEW;
end $$;
drop trigger if exists trg_segn_msg_bump on public.segnalazioni_messaggi_v2;
create trigger trg_segn_msg_bump after insert on public.segnalazioni_messaggi_v2
  for each row execute function public.tg_segn_msg_bump();

grant select, insert, update, delete on
  public.segnalazioni_messaggi_v2, public.segnalazioni_msg_allegati_v2
to authenticated;

-- ---------------------------------------------- STORAGE: lettura allegati -----
-- Il secondo segmento del path è l'id della segnalazione: chi l'ha creata (o un
-- admin) può leggere TUTTI i suoi allegati, anche quelli caricati dallo studio.
drop policy if exists "segnalazioni allegati read" on storage.objects;
create policy "segnalazioni allegati read" on storage.objects for select to authenticated
using (
  bucket_id = 'segnalazioni' and (
    public.is_admin()
    or (split_part(name, '/', 2))::uuid in (
      select id from public.segnalazioni_v2 where creato_da = auth.uid()
    )
  )
);

commit;
