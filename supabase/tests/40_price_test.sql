\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a','admin@test'),
 ('00000000-0000-0000-0000-00000000000b','team@test');
update profiles set role='admin' where email='admin@test';
create function t(ok boolean, name text) returns void language plpgsql as $$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;
grant execute on function t to anon, authenticated;
create function lp() returns int language sql as $$ select last_price_cents from products where name = 'Bohnen' $$;
grant execute on function lp to authenticated;

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into products (name, category, last_price_cents) values ('Bohnen', 'bohnen', 1199);
select t(lp() = 1199, 'Preis pro Packung beim Anlegen gespeichert');
-- Einkauf 2 × 12 € aus der Kasse → Preis pro Packung 12 €
insert into stock_movements (product_id, delta, reason, price_cents) select id, 2, 'einkauf', 2400 from products;
select t(lp() = 1200, 'Einkauf merkt Preis pro Packung (24 € / 2)');
select t((select cash_cents from cash_balance) = -2400, 'Gesamtpreis mindert Kassenstand');
-- Einkauf ohne Preis (privat) lässt Preis stehen
insert into stock_movements (product_id, delta, reason) select id, 1, 'einkauf' from products;
select t(lp() = 1200, 'Einkauf ohne Preis ändert gemerkten Preis nicht');
-- Admin ändert Preis direkt
update products set last_price_cents = 1299;
select t(lp() = 1299, 'Admin kann Preis pro Packung ändern');
do $$ begin update products set last_price_cents = -1; perform t(false,'negativer Preis'); exception when check_violation then perform t(true,'Negativer Preis abgelehnt'); end $$;
reset role;

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
update products set last_price_cents = 1;
reset role;
select t(lp() = 1299, 'Viewer kann Preis nicht ändern');
