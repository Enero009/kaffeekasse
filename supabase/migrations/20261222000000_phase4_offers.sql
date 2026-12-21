-- =====================================================================
-- Phase 4: Angebote, Status der automatischen Abrufe, Wachhalten
-- =====================================================================

-- Standort: Landshut (Preise sind bei den Ketten überall gleich)
update public.settings set location_zip = '84028', location_city = 'Landshut'
where location_zip = '84130';
alter table public.settings alter column location_zip set default '84028';
alter table public.settings alter column location_city set default 'Landshut';

-- ---------------------------------------------------------------------
-- Angebote: selbst eingetragen (source = 'manual') oder automatisch
-- abgerufen (source = Name der Quelle, nur der Server schreibt)
-- ---------------------------------------------------------------------
create table public.offers (
  id              uuid primary key default gen_random_uuid(),
  source          text not null default 'manual',
  retailer        text not null check (length(trim(retailer)) > 0),
  title           text not null check (length(trim(title)) > 0),
  brand           text,
  category        text not null check (category in ('bohnen', 'milch', 'zucker', 'tee', 'sonstiges')),
  price_cents     int  not null check (price_cents >= 0),
  old_price_cents int  check (old_price_cents is null or old_price_cents >= 0),
  unit_price      text,                 -- z. B. "11,99 €/kg"
  valid_from      date,
  valid_to        date,
  image_url       text,
  url             text,
  created_by      uuid references auth.users(id),
  created_at      timestamptz not null default now()
);
create index offers_valid_to on public.offers (valid_to);

create trigger offers_created_by before insert on public.offers
  for each row execute function public.set_created_by();

alter table public.offers enable row level security;
create policy offers_select on public.offers for select to authenticated using (true);
create policy offers_insert on public.offers for insert to authenticated
  with check (public.is_admin() and source = 'manual');
create policy offers_delete on public.offers for delete to authenticated
  using (public.is_admin() and source = 'manual');

grant select on public.offers to authenticated;
grant insert (retailer, title, brand, category, price_cents, old_price_cents, unit_price, valid_from, valid_to, url)
  on public.offers to authenticated;
grant delete on public.offers to authenticated;
grant select, insert, update, delete on public.offers to service_role;

-- ---------------------------------------------------------------------
-- Status der automatischen Abrufe (für Hinweise in der App)
-- ---------------------------------------------------------------------
create table public.jobs (
  name        text primary key check (name in ('angebote', 'wachhalten')),
  last_run_at timestamptz,
  last_ok_at  timestamptz,
  last_error  text,
  last_count  int
);
insert into public.jobs (name) values ('angebote'), ('wachhalten');

alter table public.jobs enable row level security;
create policy jobs_select on public.jobs for select to authenticated using (true);
grant select on public.jobs to authenticated;
grant select, update on public.jobs to service_role;

-- Ergebnis eines Abrufs festhalten (nur der Server)
create or replace function public.report_job(p_name text, p_ok boolean, p_error text default null, p_count int default null)
returns void
language sql
security definer
set search_path = public
as $$
  update public.jobs
  set last_run_at = now(),
      last_ok_at  = case when p_ok then now() else last_ok_at end,
      last_error  = case when p_ok then null else left(coalesce(p_error, 'Unbekannter Fehler'), 500) end,
      last_count  = case when p_ok then p_count else last_count end
  where name = p_name;
$$;
revoke execute on function public.report_job(text, boolean, text, int) from public, anon, authenticated;
grant execute on function public.report_job(text, boolean, text, int) to service_role;

-- Abgelaufene Angebote aufräumen (nur der Server)
create or replace function public.cleanup_offers()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.offers where valid_to < (now() at time zone 'Europe/Berlin')::date - 7;
$$;
revoke execute on function public.cleanup_offers() from public, anon, authenticated;
grant execute on function public.cleanup_offers() to service_role;
