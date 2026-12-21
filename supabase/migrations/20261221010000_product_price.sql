-- =====================================================================
-- Preis pro Packung am Produkt merken
-- * Admin kann ihn am Produkt eintragen
-- * Bei jedem Einkauf aus der Kasse wird er automatisch aktualisiert
--   (Gesamtpreis / Anzahl)
-- =====================================================================

alter table public.products
  add column last_price_cents int check (last_price_cents is null or last_price_cents >= 0);

create or replace function public.apply_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update public.products
    set stock = stock + new.delta,
        last_price_cents = case
          when new.reason = 'einkauf' and new.price_cents is not null and new.delta > 0
            then round(new.price_cents::numeric / new.delta)::int
          else last_price_cents
        end
    where id = new.product_id;
  elsif tg_op = 'UPDATE' and old.reversed_at is null and new.reversed_at is not null then
    update public.products set stock = stock - old.delta where id = old.product_id;
  end if;
  return new;
end;
$$;

grant update (last_price_cents) on public.products to authenticated;
