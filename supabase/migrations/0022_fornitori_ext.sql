-- 0022_fornitori_ext.sql
-- Aggancio dei fornitori importati dal gestionale YStabili: codice esterno
-- (F_COD) per rendere l'import idempotente. I fornitori inseriti a mano hanno
-- ext_cod NULL; quelli importati dal sync hanno il codice YStabili.

begin;

alter table public.fornitori add column if not exists ext_cod integer;
create unique index if not exists uq_fornitori_ext on public.fornitori (ext_cod) where ext_cod is not null;

commit;
