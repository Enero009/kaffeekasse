-- =====================================================================
-- Ausdrückliche Tabellen-Rechte für eingeloggte Nutzer.
-- Neue Supabase-Projekte vergeben diese nicht mehr automatisch.
-- Welche Zeilen jemand lesen/schreiben darf, entscheiden weiterhin
-- die RLS-Policies (schreiben nur Admins).
-- =====================================================================

grant usage on schema public to authenticated;

-- Lesen: alle Tabellen und Views
grant select on
  public.profiles, public.settings, public.employees, public.prices,
  public.rounds, public.bookings, public.products, public.stock_movements,
  public.current_prices, public.employee_balances, public.cash_balance, public.round_overview
to authenticated;

-- Anlegen (RLS: nur Admins)
grant insert on
  public.employees, public.prices, public.rounds, public.bookings,
  public.products, public.stock_movements
to authenticated;

-- Ändern (RLS: nur Admins). Buchungen, Runden, Produkte und Profile haben
-- bereits eingeschränkte Spaltenrechte aus der ersten Migration.
grant update on public.settings, public.employees to authenticated;
grant update (reversed_at, reversed_by) on public.bookings to authenticated;
grant update (reversed_at, reversed_by) on public.rounds to authenticated;
grant update (barcode, name, brand, category, package_size, image_url, min_stock, watched, active)
  on public.products to authenticated;
grant update (role, display_name) on public.profiles to authenticated;

-- Funktionen
grant execute on function
  public.is_admin(), public.require_admin(), public.today_berlin(),
  public.book_drink(uuid, text, int),
  public.create_round(uuid, text, boolean, text, date),
  public.reverse_round(uuid)
to authenticated;

-- Nicht angemeldete Besucher bekommen weiterhin nichts
revoke all on all tables in schema public from anon;
