-- 0019_segnalazioni_delete.sql
-- Eliminazione segnalazione: SOLO amministratore.
-- La cancellazione della riga segnalazioni_v2 è già consentita all'admin dalla
-- policy segn_v2_admin (for all ... using is_admin()), e grazie ai vincoli
-- ON DELETE CASCADE elimina anche messaggi e righe allegati. Qui aggiungo solo
-- il permesso di rimuovere i FILE allegati dal bucket Storage "segnalazioni",
-- così non restano file orfani.

begin;

drop policy if exists "segnalazioni allegati delete admin" on storage.objects;
create policy "segnalazioni allegati delete admin" on storage.objects for delete to authenticated
using (bucket_id = 'segnalazioni' and public.is_admin());

commit;
