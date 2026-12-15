-- 0014_login_by_email.sql
-- RPC usata dal pulsante "Collega a un accesso esistente": dato un indirizzo
-- email, restituisce il login_id (id dell'account auth) che usa DAVVERO quella
-- email. Legge auth.users (fonte di verità dell'accesso), non persone.email
-- che può essere sovrascritta dal sync. Richiamabile solo dall'admin.

create or replace function public.login_id_by_email(p_email text)
returns uuid
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then
    raise exception 'Solo un amministratore puo'' usare questa funzione.';
  end if;
  return (select id from auth.users where lower(email) = lower(trim(p_email)) limit 1);
end
$$;

revoke all on function public.login_id_by_email(text) from public;
grant execute on function public.login_id_by_email(text) to authenticated;
