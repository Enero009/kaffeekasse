-- =====================================================================
-- Angebote wieder entfernt: Es gibt keine offizielle, erlaubte Quelle
-- für automatische Prospekt-Angebote. Übrig bleibt das Wachhalten.
-- =====================================================================

drop table if exists public.offers;
drop function if exists public.cleanup_offers();

delete from public.jobs where name = 'angebote';
alter table public.jobs drop constraint if exists jobs_name_check;
alter table public.jobs add constraint jobs_name_check check (name in ('wachhalten'));
