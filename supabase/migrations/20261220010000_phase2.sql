-- =====================================================================
-- Phase 2: Strichliste, Buchungen, "Kaffee ausgeben"
-- Alle Funktionen laufen als "security invoker": die RLS-Regeln gelten weiter,
-- nur Admins kommen durch.
-- =====================================================================

-- Anlass bei Spenden und Runden (Geburtstag, Einstand, …)
alter table public.bookings
  add column occasion text check (occasion in ('geburtstag', 'einstand', 'abschied', 'sonstiges'));

-- "Heute" immer in deutscher Zeit, unabhängig von der Server-Zeitzone
create or replace function public.today_berlin()
returns date
language sql
stable
as $$ select (now() at time zone 'Europe/Berlin')::date $$;

create or replace function public.require_admin()
returns void
language plpgsql
stable
as $$
begin
  if not public.is_admin() then
    raise exception 'Nur Admins dürfen das' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Kaffee/Tee buchen: Preis kommt aus der Datenbank.
-- Läuft heute eine Runde, ist das Getränk gratis und wird mit ihr verknüpft.
-- ---------------------------------------------------------------------
create or replace function public.book_drink(p_employee_id uuid, p_item text, p_quantity int default 1)
returns public.bookings
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_round uuid;
  v_price int;
  v_row   public.bookings;
begin
  perform public.require_admin();
  if p_item not in ('kaffee', 'tee') then
    raise exception 'Unbekannter Artikel: %', p_item;
  end if;

  select id into v_round from public.rounds
  where day = public.today_berlin() and reversed_at is null;

  if v_round is null then
    select price_cents into v_price from public.current_prices where item = p_item;
  else
    v_price := 0;
  end if;

  insert into public.bookings (employee_id, type, quantity, amount_cents, round_id)
  values (p_employee_id, p_item, p_quantity, -v_price * p_quantity, v_round)
  returning * into v_row;
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------
-- "Kaffee ausgeben": Runde anlegen.
-- Bar bezahlt → nur Kasse. Vom Guthaben → Abbuchung beim Sponsor.
-- Schon gebuchte Getränke dieses Tages werden kostenlos umgebucht.
-- ---------------------------------------------------------------------
create or replace function public.create_round(
  p_sponsor_id uuid,
  p_occasion   text,
  p_paid_cash  boolean,
  p_note       text default null,
  p_day        date default null
)
returns public.rounds
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_day    date := coalesce(p_day, public.today_berlin());
  v_amount int;
  v_round  public.rounds;
  b        public.bookings;
begin
  perform public.require_admin();

  if exists (select 1 from public.rounds where day = v_day and reversed_at is null) then
    raise exception 'Für diesen Tag gibt es schon eine Runde' using errcode = '23505';
  end if;

  select round_amount_cents into v_amount from public.settings where id;

  insert into public.rounds (sponsor_id, day, occasion, note, amount_cents, paid_cash)
  values (p_sponsor_id, v_day, p_occasion, nullif(trim(p_note), ''), v_amount, p_paid_cash)
  returning * into v_round;

  if not p_paid_cash then
    insert into public.bookings (employee_id, type, amount_cents, occasion, note, round_id)
    values (p_sponsor_id, 'runde', -v_amount, p_occasion, 'Kaffee ausgegeben', v_round.id);
  end if;

  for b in
    select * from public.bookings
    where type in ('kaffee', 'tee')
      and reversed_at is null
      and round_id is null
      and (created_at at time zone 'Europe/Berlin')::date = v_day
  loop
    update public.bookings set reversed_at = now() where id = b.id;
    insert into public.bookings (employee_id, type, quantity, amount_cents, note, round_id, created_at)
    values (b.employee_id, b.type, b.quantity, 0, 'Auf Runde umgebucht', v_round.id, b.created_at);
  end loop;

  return v_round;
end;
$$;

-- Runde stornieren: Runde und ggf. Abbuchung beim Sponsor zurücknehmen.
-- Gratis gebuchte Getränke bleiben gratis (können einzeln storniert werden).
create or replace function public.reverse_round(p_round_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  perform public.require_admin();
  update public.rounds set reversed_at = now() where id = p_round_id;
  update public.bookings set reversed_at = now()
  where round_id = p_round_id and type = 'runde' and reversed_at is null;
end;
$$;

-- Eine Runden-Abbuchung darf nur zusammen mit der Runde storniert werden.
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
    if tg_table_name = 'bookings' then
      -- eigener Block: rounds hat keine Spalte "type"
      if old.type = 'runde' and not exists (
        select 1 from public.rounds where id = old.round_id and reversed_at is not null
      ) then
        raise exception 'Bitte die Runde stornieren, nicht die Abbuchung';
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- Runden-Übersicht: wie viele Kaffees/Tees an dem Tag getrunken wurden
create view public.round_overview
with (security_invoker = true) as
select
  r.*,
  e.first_name as sponsor_first_name,
  e.last_name  as sponsor_last_name,
  coalesce(sum(b.quantity) filter (where b.type = 'kaffee' and b.reversed_at is null), 0)::int as kaffee_count,
  coalesce(sum(b.quantity) filter (where b.type = 'tee'    and b.reversed_at is null), 0)::int as tee_count
from public.rounds r
join public.employees e on e.id = r.sponsor_id
left join public.bookings b on b.round_id = r.id
group by r.id, e.id;

grant select on public.round_overview to authenticated;
revoke all on public.round_overview from anon;

revoke execute on function public.book_drink(uuid, text, int)                       from anon, public;
revoke execute on function public.create_round(uuid, text, boolean, text, date)      from anon, public;
revoke execute on function public.reverse_round(uuid)                               from anon, public;
grant  execute on function public.book_drink(uuid, text, int)                       to authenticated;
grant  execute on function public.create_round(uuid, text, boolean, text, date)      to authenticated;
grant  execute on function public.reverse_round(uuid)                               to authenticated;
