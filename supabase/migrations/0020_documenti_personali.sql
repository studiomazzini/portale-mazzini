-- 0020_documenti_personali.sql
-- Documenti PERSONALI: inviati a uno o più condòmini scelti singolarmente,
-- visibili solo a loro (e, tramite my_ac_cods, ai loro delegati). Terza
-- categoria accanto a "Documenti" e "Documenti generali".
-- I file usano il bucket già esistente "docs-riservati" (prefisso "personali/").

begin;

create table if not exists public.documenti_personali (
  id            bigint generated always as identity primary key,
  cod_sta       integer not null,
  name          text not null,
  cat           text,
  year          integer,
  size          text,
  storage_path  text not null,
  uploaded_at   timestamptz not null default now()
);
create index if not exists idx_doc_pers_sta on public.documenti_personali (cod_sta);

create table if not exists public.documenti_personali_dest (
  doc_id  bigint not null references public.documenti_personali(id) on delete cascade,
  ac_cod  integer not null,
  primary key (doc_id, ac_cod)
);
create index if not exists idx_doc_pers_dest_ac on public.documenti_personali_dest (ac_cod);

-- Il condòmino loggato è destinatario di questo documento? (include i delegati)
create or replace function public.puo_vedere_doc_personale(p_doc bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.documenti_personali_dest d
    where d.doc_id = p_doc and d.ac_cod in (select public.my_ac_cods())
  )
$$;

alter table public.documenti_personali      enable row level security;
alter table public.documenti_personali_dest enable row level security;

drop policy if exists dp_admin on public.documenti_personali;
create policy dp_admin on public.documenti_personali for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists dp_sel on public.documenti_personali;
create policy dp_sel on public.documenti_personali for select to authenticated
  using (public.is_admin() or public.puo_vedere_doc_personale(id));

drop policy if exists dpd_admin on public.documenti_personali_dest;
create policy dpd_admin on public.documenti_personali_dest for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists dpd_sel on public.documenti_personali_dest;
create policy dpd_sel on public.documenti_personali_dest for select to authenticated
  using (public.is_admin() or ac_cod in (select public.my_ac_cods()));

grant select, insert, update, delete on
  public.documenti_personali, public.documenti_personali_dest to authenticated;

commit;
