-- =====================================================================
-- 1. Striche zählen „seit Beginn der aktuellen Papierliste“
--    (Admin tippt bei der Abrechnung auf „Neue Liste beginnen“)
-- 2. Team-Konto (viewer) sieht nur noch die Mitarbeiter-Liste:
--    Namen, Guthaben, Kaffee-/Tee-Striche, Runden-Banner.
--    Kein Kassenstand, kein Verlauf, kein Vorrat – auch nicht per API.
-- 3. „Zuletzt aktualisiert“ für alle
-- =====================================================================

-- 1. Beginn der aktuellen Liste (Start: Montag dieser Woche, wie bisher angezeigt)
alter table public.settings add column list_started_at timestamptz;
update public.settings
set list_started_at = (date_trunc('week', now() at time zone 'Europe/Berlin')) at time zone 'Europe/Berlin';
alter table public.settings alter column list_started_at set default now();
alter table public.settings alter column list_started_at set not null;
grant update (list_started_at) on public.settings to authenticated;  -- RLS: nur Admins

-- 2. Lesen einschränken
drop policy bookings_select on public.bookings;
create policy bookings_select on public.bookings for select to authenticated
  using (public.is_admin() or (type in ('kaffee', 'tee') and reversed_at is null));

drop policy products_select on public.products;
create policy products_select on public.products for select to authenticated using (public.is_admin());

drop policy stock_movements_select on public.stock_movements;
create policy stock_movements_select on public.stock_movements for select to authenticated using (public.is_admin());

drop policy jobs_select on public.jobs;
create policy jobs_select on public.jobs for select to authenticated using (public.is_admin());

-- Guthaben muss für alle stimmen, obwohl das Team-Konto nicht alle Buchungen lesen darf:
-- die Sicht rechnet deshalb mit den Rechten ihres Besitzers (liefert nur die Summe je Person).
alter view public.employee_balances set (security_invoker = false);

-- Kassenstand nur für Admins (für alle anderen: keine Zeile)
create or replace view public.cash_balance
with (security_invoker = true) as
select (
  (select opening_cash_cents from public.settings where id)
  + coalesce((select sum(amount_cents) from public.bookings
              where reversed_at is null and type in ('einzahlung', 'spende')), 0)
  + coalesce((select sum(amount_cents) from public.rounds
              where reversed_at is null and paid_cash), 0)
  - coalesce((select sum(price_cents) from public.stock_movements
              where reason = 'einkauf' and price_cents is not null and reversed_at is null), 0)
)::int as cash_cents
where public.is_admin();

-- 3. Zeitpunkt der letzten Änderung an Strichen/Geld (Buchung, Storno, Runde)
create or replace function public.last_update()
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select max(t) from (
    select max(greatest(created_at, coalesce(reversed_at, created_at))) as t from public.bookings
    union all
    select max(greatest(created_at, coalesce(reversed_at, created_at))) from public.rounds
  ) x;
$$;
revoke execute on function public.last_update() from public, anon;
grant execute on function public.last_update() to authenticated;
