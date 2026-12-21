-- Zusatzdaten für den Phase-4-Test (nach e2e/seed.sql einspielen)
delete from offers;
update jobs set last_run_at = null, last_ok_at = null, last_error = null, last_count = null;
insert into products (name, brand, category, watched, stock, min_stock) values ('Crema Bohnen', 'Teströsterei', 'bohnen', true, 0, 1)
  on conflict do nothing;
insert into offers (source, retailer, title, brand, category, price_cents, old_price_cents, unit_price, valid_from, valid_to) values
 ('test', 'Lidl', 'H-Milch 1,5 % 1 l', 'Milbona', 'milch', 99, 119, '0,99 €/l', current_date, current_date + 5),
 ('test', 'Kaufland', 'Teströsterei Crema 1 kg', 'Teströsterei', 'bohnen', 1199, 1699, '11,99 €/kg', current_date + 2, current_date + 5),
 ('test', 'REWE', 'Feinzucker 1 kg', 'Ja!', 'zucker', 89, null, null, current_date, current_date),
 ('test', 'Netto', 'Abgelaufen', null, 'zucker', 50, null, null, current_date - 7, current_date - 1);
