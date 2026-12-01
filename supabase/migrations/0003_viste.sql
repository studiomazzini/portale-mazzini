-- ============================================================================
-- Portale Mazzini v2 — Viste di comodo
-- 0003_viste.sql   (eseguire DOPO 0002_rls.sql)
--
-- security_invoker=on: le viste rispettano la RLS di chi interroga, quindi il
-- condòmino vede solo ciò che gli compete anche passando dalle viste.
-- ============================================================================

-- ---------------------------------------------- saldo per occupazione --------
-- Dovuto / Versato / Saldo di ogni scheda. È il cuore del "Dovuto/Versato"
-- che il portale mostra, calcolato per occupazione (non più ambiguo).
create or replace view public.v_occupazione_saldo
with (security_invoker = on) as
select
  o.cod_sta, o.cod_gestione, o.cod_unita, o.c_cod,
  o.ac_cod, o.ruolo,
  coalesce(d.dovuto, 0)                         as dovuto,
  coalesce(v.versato, 0)                        as versato,
  coalesce(d.dovuto, 0) - coalesce(v.versato,0) as saldo
from public.occupazioni o
left join (
  select cod_sta, cod_gestione, cod_unita, c_cod, sum(importo) as dovuto
  from public.rate_occupazione group by 1,2,3,4
) d using (cod_sta, cod_gestione, cod_unita, c_cod)
left join (
  select cod_sta, cod_gestione, cod_unita, c_cod, sum(importo) as versato
  from public.versamenti group by 1,2,3,4
) v using (cod_sta, cod_gestione, cod_unita, c_cod);

-- --------------------------------------------- persona + login + schede ------
-- Quante schede ha una persona e sotto quale login. Utile all'admin per vedere
-- i raggruppamenti (duplicati) a colpo d'occhio.
create or replace view public.v_persona_schede
with (security_invoker = on) as
select
  p.ac_cod, p.cognome, p.nome, p.email, p.login_id,
  count(o.*) as n_schede
from public.persone p
left join public.occupazioni o on o.ac_cod = p.ac_cod
group by p.ac_cod, p.cognome, p.nome, p.email, p.login_id;

-- ------------------------------------- inquilino visto dal proprietario ------
-- Opzione B: per ogni unità, mette in relazione il titolare (proprietario/
-- usufruttuario) con l'inquilino della stessa unità. La RLS fa sì che il
-- proprietario veda solo le righe delle proprie unità.
create or replace view public.v_inquilino_del_proprietario
with (security_invoker = on) as
select
  tit.cod_sta, tit.cod_gestione, tit.cod_unita,
  tit.c_cod      as c_cod_proprietario,
  tit.ac_cod     as ac_proprietario,
  inq.c_cod      as c_cod_inquilino,
  inq.ac_cod     as ac_inquilino
from public.occupazioni tit
join public.occupazioni inq
  on  inq.cod_sta = tit.cod_sta
  and inq.cod_gestione = tit.cod_gestione
  and inq.cod_unita = tit.cod_unita
  and coalesce(inq.ruolo,'') = 'inquilino'
where coalesce(tit.ruolo,'') <> 'inquilino';

grant select on
  public.v_occupazione_saldo,
  public.v_persona_schede,
  public.v_inquilino_del_proprietario
to authenticated;

-- Fine 0003. Lo schema del nuovo portale è pronto (in parallelo alla produzione).
