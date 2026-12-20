-- =====================================================================
-- Digitale Kaffeekasse – Grundschema (Phase 1)
-- Geld wird immer in Cent als Integer gespeichert.
-- Nichts wird hart gelöscht: Buchungen werden storniert, Mitarbeiter deaktiviert.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Profile & Rollen
-- ---------------------------------------------------------------------
create table public.profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  email        text,
  display_name text,
  role         text not null default 'viewer' check (role in ('admin', 'viewer')),
  created_at   timestamptz not null default now()
);

-- Jeder neue Auth-Nutzer bekommt automatisch ein Profil mit Rolle "viewer".
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (user_id, email)
  values (new.id, new.email)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Nutzer, die schon vor dieser Migration angelegt wurden
insert into public.profiles (user_id, email)
select id, email from auth.users
on conflict (user_id) do nothing;

-- Hilfsfunktion für RLS: ist der aktuelle Nutzer Admin?
-- security definer, damit die Abfrage nicht selbst an der RLS von profiles hängt.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where user_id = auth.uid() and role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------
-- Einstellungen (genau eine Zeile)
-- ---------------------------------------------------------------------
create table public.settings (
  id                 boolean primary key default true check (id),
  opening_cash_cents int  not null default 0,         -- Anfangsbestand Bargeld
  round_amount_cents int  not null default 1000,      -- "Kaffee ausgeben": 10,00 €
  tally_period       text not null default 'woche' check (tally_period in ('woche', 'monat')),
  sort_by            text not null default 'vorname' check (sort_by in ('vorname', 'nachname')),
  location_zip       text not null default '84130',
  location_city      text not null default 'Dingolfing',
  updated_at         timestamptz not null default now()
);
insert into public.settings default values;

-- ---------------------------------------------------------------------
-- Mitarbeiter
-- ---------------------------------------------------------------------
create table public.employees (
  id         uuid primary key default gen_random_uuid(),
  first_name text not null check (length(trim(first_name)) > 0),
  last_name  text not null default '',
  active     boolean not null default true,   -- ausgeschiedene ausblenden statt löschen
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Preise mit Historie
-- ---------------------------------------------------------------------
create table public.prices (
  id          uuid primary key default gen_random_uuid(),
  item        text not null check (item in ('kaffee', 'tee')),
  price_cents int  not null check (price_cents >= 0),
  valid_from  timestamptz not null default now(),
  created_by  uuid references auth.users(id) default auth.uid()
);
create index prices_item_valid_from_idx on public.prices (item, valid_from desc);

insert into public.prices (item, price_cents, valid_from, created_by) values
  ('kaffee', 50, '2000-01-01', null),
  ('tee',    30, '2000-01-01', null);

-- ---------------------------------------------------------------------
-- Tagesrunden ("Kaffee ausgeben")
-- ---------------------------------------------------------------------
create table public.rounds (
  id           uuid primary key default gen_random_uuid(),
  sponsor_id   uuid not null references public.employees(id),
  day          date not null,
  occasion     text not null check (occasion in ('geburtstag', 'einstand', 'abschied', 'sonstiges')),
  note         text,
  amount_cents int  not null default 1000 check (amount_cents >= 0),
  paid_cash    boolean not null,              -- true = bar, false = vom Guthaben
  created_by   uuid references auth.users(id) default auth.uid(),
  created_at   timestamptz not null default now(),
  reversed_at  timestamptz,
  reversed_by  uuid references auth.users(id)
);
-- Pro Tag maximal eine (nicht stornierte) Runde.
create unique index rounds_one_per_day on public.rounds (day) where reversed_at is null;

-- ---------------------------------------------------------------------
-- Buchungen (alle Geldbewegungen pro Person)
-- ---------------------------------------------------------------------
create table public.bookings (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid references public.employees(id),
  type         text not null check (type in
                 ('kaffee', 'tee', 'einzahlung', 'spende', 'korrektur', 'uebertrag', 'runde')),
  quantity     int  not null default 1 check (quantity > 0),
  amount_cents int  not null,            -- Verbrauch negativ, Einzahlung positiv
  note         text,
  round_id     uuid references public.rounds(id),
  created_by   uuid references auth.users(id) default auth.uid(),
  created_at   timestamptz not null default now(),
  reversed_at  timestamptz,              -- Storno statt Löschen
  reversed_by  uuid references auth.users(id)
);
create index bookings_employee_idx on public.bookings (employee_id, created_at desc);
create index bookings_created_at_idx on public.bookings (created_at desc);

-- ---------------------------------------------------------------------
-- Vorrat (Tee wird nicht im Vorrat geführt)
-- ---------------------------------------------------------------------
create table public.products (
  id           uuid primary key default gen_random_uuid(),
  barcode      text unique,
  name         text not null,
  brand        text,
  category     text not null check (category in ('bohnen', 'milch', 'zucker', 'sonstiges')),
  package_size text,
  image_url    text,
  stock        int  not null default 0,
  min_stock    int  not null default 1,
  watched      boolean not null default false,   -- Merkliste für Angebote
  active       boolean not null default true
);

create table public.stock_movements (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products(id),
  delta       int  not null check (delta <> 0),
  reason      text not null check (reason in ('einkauf', 'verbrauch', 'korrektur')),
  price_cents int check (price_cents is null or price_cents >= 0),  -- bei Einkauf: aus der Kasse bezahlt
  created_by  uuid references auth.users(id) default auth.uid(),
  created_at  timestamptz not null default now()
);

-- products.stock aus stock_movements aktuell halten
create or replace function public.apply_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.products set stock = stock + new.delta where id = new.product_id;
  return new;
end;
$$;

create trigger stock_movements_apply
  after insert on public.stock_movements
  for each row execute function public.apply_stock_movement();

-- ---------------------------------------------------------------------
-- Audit: Ersteller wird immer serverseitig gesetzt
-- ---------------------------------------------------------------------
create or replace function public.set_created_by()
returns trigger
language plpgsql
as $$
begin
  new.created_by := auth.uid();
  return new;
end;
$$;

create trigger bookings_created_by        before insert on public.bookings        for each row execute function public.set_created_by();
create trigger rounds_created_by          before insert on public.rounds          for each row execute function public.set_created_by();
create trigger stock_movements_created_by before insert on public.stock_movements for each row execute function public.set_created_by();
create trigger prices_created_by          before insert on public.prices          for each row execute function public.set_created_by();

-- Storno: nur einmal möglich, Storno-Admin wird serverseitig gesetzt
create or replace function public.guard_reversal()
returns trigger
language plpgsql
as $$
begin
  if old.reversed_at is not null then
    raise exception 'Bereits storniert';
  end if;
  if new.reversed_at is not null then
    new.reversed_by := auth.uid();
  end if;
  return new;
end;
$$;

create trigger bookings_guard_reversal before update on public.bookings for each row execute function public.guard_reversal();
create trigger rounds_guard_reversal   before update on public.rounds   for each row execute function public.guard_reversal();

-- ---------------------------------------------------------------------
-- Views
-- ---------------------------------------------------------------------

-- Aktuell gültiger Preis je Artikel
create view public.current_prices
with (security_invoker = true) as
select distinct on (item) item, price_cents, valid_from
from public.prices
where valid_from <= now()
order by item, valid_from desc;

-- Guthaben je Mitarbeiter: alle nicht stornierten Buchungen außer Spenden
create view public.employee_balances
with (security_invoker = true) as
select
  e.id as employee_id,
  e.first_name,
  e.last_name,
  e.active,
  coalesce(sum(b.amount_cents) filter (
    where b.reversed_at is null and b.type <> 'spende'
  ), 0)::int as balance_cents
from public.employees e
left join public.bookings b on b.employee_id = e.id
group by e.id;

-- Kassenstand = Anfangsbestand + Einzahlungen + Spenden + bar bezahlte Runden − Einkäufe
create view public.cash_balance
with (security_invoker = true) as
select (
  (select opening_cash_cents from public.settings where id)
  + coalesce((select sum(amount_cents) from public.bookings
              where reversed_at is null and type in ('einzahlung', 'spende')), 0)
  + coalesce((select sum(amount_cents) from public.rounds
              where reversed_at is null and paid_cash), 0)
  - coalesce((select sum(price_cents) from public.stock_movements
              where reason = 'einkauf' and price_cents is not null), 0)
)::int as cash_cents;

-- ---------------------------------------------------------------------
-- Rechte: nur eingeloggte Nutzer, Schreiben nur für Admins
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon;

alter table public.profiles        enable row level security;
alter table public.settings        enable row level security;
alter table public.employees       enable row level security;
alter table public.prices          enable row level security;
alter table public.rounds          enable row level security;
alter table public.bookings        enable row level security;
alter table public.products        enable row level security;
alter table public.stock_movements enable row level security;

-- profiles: jeder sieht sein eigenes Profil, Admins sehen alle.
-- Admins dürfen Rollen anderer ändern (nicht die eigene → kein Aussperren).
create policy profiles_select on public.profiles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles for update to authenticated
  using (public.is_admin() and user_id <> auth.uid())
  with check (public.is_admin() and user_id <> auth.uid());
revoke insert, update, delete on public.profiles from authenticated;
grant update (role, display_name) on public.profiles to authenticated;

-- Lesen für alle eingeloggten Nutzer
create policy settings_select        on public.settings        for select to authenticated using (true);
create policy employees_select       on public.employees       for select to authenticated using (true);
create policy prices_select          on public.prices          for select to authenticated using (true);
create policy rounds_select          on public.rounds          for select to authenticated using (true);
create policy bookings_select        on public.bookings        for select to authenticated using (true);
create policy products_select        on public.products        for select to authenticated using (true);
create policy stock_movements_select on public.stock_movements for select to authenticated using (true);

-- Schreiben nur für Admins
create policy settings_update on public.settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy employees_insert on public.employees for insert to authenticated with check (public.is_admin());
create policy employees_update on public.employees for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy prices_insert on public.prices for insert to authenticated with check (public.is_admin());

create policy rounds_insert on public.rounds for insert to authenticated with check (public.is_admin());
create policy rounds_update on public.rounds for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy bookings_insert on public.bookings for insert to authenticated with check (public.is_admin());
create policy bookings_update on public.bookings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy products_insert on public.products for insert to authenticated with check (public.is_admin());
create policy products_update on public.products for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy stock_movements_insert on public.stock_movements for insert to authenticated
  with check (public.is_admin());

-- Spaltenrechte: Buchungen/Runden nach dem Anlegen nur noch stornierbar,
-- Preise nur neu anlegen, Lagerbestand nur über stock_movements.
-- Löschen ist für niemanden erlaubt (es gibt keine delete-Policies, zusätzlich revoke).
revoke delete on all tables in schema public from authenticated;
revoke update on public.bookings, public.rounds, public.prices, public.stock_movements, public.products from authenticated;
grant update (reversed_at, reversed_by) on public.bookings to authenticated;
grant update (reversed_at, reversed_by) on public.rounds   to authenticated;
grant update (barcode, name, brand, category, package_size, image_url, min_stock, watched, active)
  on public.products to authenticated;

grant select on public.current_prices, public.employee_balances, public.cash_balance to authenticated;
revoke all on public.current_prices, public.employee_balances, public.cash_balance from anon;
