-- =====================================================================
-- Geänderte Regel "Kaffee ausgeben" (Wunsch des Teams):
-- An einem Runden-Tag werden KEINE Striche gemacht – Kaffee/Tee ist einfach frei.
-- * Schon vorher gebuchte Striche bleiben bezahlt (keine Umbuchung mehr).
-- * Wird an dem Tag trotzdem ein Strich gebucht, kostet er den normalen Preis.
-- =====================================================================

create or replace function public.book_drink(p_employee_id uuid, p_item text, p_quantity int default 1)
returns public.bookings
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_price int;
  v_row   public.bookings;
begin
  perform public.require_admin();
  if p_item not in ('kaffee', 'tee') then
    raise exception 'Unbekannter Artikel: %', p_item;
  end if;

  select price_cents into v_price from public.current_prices where item = p_item;

  insert into public.bookings (employee_id, type, quantity, amount_cents)
  values (p_employee_id, p_item, p_quantity, -v_price * p_quantity)
  returning * into v_row;
  return v_row;
end;
$$;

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

  return v_round;
end;
$$;

grant execute on function public.book_drink(uuid, text, int) to authenticated;
grant execute on function public.create_round(uuid, text, boolean, text, date) to authenticated;
