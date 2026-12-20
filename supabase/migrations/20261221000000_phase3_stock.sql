-- =====================================================================
-- Phase 3: Vorrat
-- * Bestand kann nie negativ werden
-- * Lagerbewegungen sind stornierbar (statt löschen): Bestand und
--   Kassenstand werden dabei automatisch zurückgerechnet
-- =====================================================================

alter table public.products
  add constraint products_stock_not_negative check (stock >= 0);

alter table public.stock_movements
  add column reversed_at timestamptz,
  add column reversed_by uuid references auth.users(id);

-- Bestand bei Storno zurückrechnen
create or replace function public.apply_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update public.products set stock = stock + new.delta where id = new.product_id;
  elsif tg_op = 'UPDATE' and old.reversed_at is null and new.reversed_at is not null then
    update public.products set stock = stock - old.delta where id = old.product_id;
  end if;
  return new;
end;
$$;

drop trigger if exists stock_movements_apply on public.stock_movements;
create trigger stock_movements_apply
  after insert or update of reversed_at on public.stock_movements
  for each row execute function public.apply_stock_movement();

create trigger stock_movements_guard_reversal
  before update on public.stock_movements
  for each row execute function public.guard_reversal();

-- Kassenstand: stornierte Einkäufe zählen nicht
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
)::int as cash_cents;

-- Rechte: Admins dürfen Lagerbewegungen stornieren (nur diese Spalten)
create policy stock_movements_update on public.stock_movements for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant update (reversed_at, reversed_by) on public.stock_movements to authenticated;
grant select on public.cash_balance to authenticated;
revoke all on public.cash_balance from anon;
