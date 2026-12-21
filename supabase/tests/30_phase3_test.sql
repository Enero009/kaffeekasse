\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a','admin@test'),
 ('00000000-0000-0000-0000-00000000000b','team@test');
update profiles set role='admin' where email='admin@test';
create function t(ok boolean, name text) returns void language plpgsql as $$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;
grant execute on function t to anon, authenticated;
create function stk() returns int language sql as $$ select stock from products where barcode = '4006067084256' $$;
create function cash() returns int language sql as $$ select cash_cents from cash_balance $$;
grant execute on function stk, cash to authenticated;

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update settings set opening_cash_cents = 5000;
insert into products (barcode, name, brand, category, package_size, min_stock) values ('4006067084256', 'Crema Bohnen', 'Testmarke', 'bohnen', '1 kg', 2);

-- Scan einer bekannten EAN → Einkauf +2 → Bestand steigt um 2
insert into stock_movements (product_id, delta, reason, price_cents) select id, 2, 'einkauf', 2598 from products where barcode = '4006067084256';
select t(stk() = 2, 'Einkauf +2 → Bestand 2');
select t(cash() = 5000 - 2598, 'Einkaufspreis mindert Kassenstand');
select t((select created_by from stock_movements limit 1) = auth.uid(), 'Bewegung speichert Admin');

-- Aufgebraucht
insert into stock_movements (product_id, delta, reason) select id, -1, 'verbrauch' from products where barcode = '4006067084256';
select t(stk() = 1, 'Aufgebraucht −1 → Bestand 1');
do $$ begin insert into stock_movements (product_id, delta, reason) select id, -2, 'verbrauch' from products where barcode = '4006067084256'; perform t(false,'Bestand negativ'); exception when check_violation then perform t(true,'Bestand kann nicht unter 0 fallen'); end $$;
select t(stk() = 1, 'Bestand nach abgelehnter Buchung unverändert');

-- Storno eines Einkaufs (Bestand 1, Einkauf war +2 → würde negativ)
do $$ begin update stock_movements set reversed_at = now() where reason = 'einkauf'; perform t(false,'Storno ins Minus'); exception when check_violation then perform t(true,'Storno, der Bestand negativ machen würde, wird abgelehnt'); end $$;
-- Storno des Verbrauchs
update stock_movements set reversed_at = now() where reason = 'verbrauch';
select t(stk() = 2, 'Storno Verbrauch → Bestand wieder 2');
select t((select reversed_by from stock_movements where reason = 'verbrauch') = auth.uid(), 'Storno speichert Admin');
-- Jetzt Einkauf stornieren
update stock_movements set reversed_at = now() where reason = 'einkauf';
select t(stk() = 0 and cash() = 5000, 'Storno Einkauf → Bestand 0, Kasse zurück');
do $$ begin update stock_movements set reversed_at = now() where reason = 'einkauf'; perform t(false,'Doppelstorno'); exception when others then perform t(true,'Doppelstorno abgelehnt'); end $$;
do $$ begin update stock_movements set delta = 99; perform t(false,'delta änderbar'); exception when insufficient_privilege then perform t(true,'Bewegung nachträglich nicht änderbar'); end $$;
do $$ begin delete from stock_movements; perform t(false,'löschen'); exception when insufficient_privilege then perform t(true,'Bewegung nicht löschbar'); end $$;
update products set min_stock = 3, watched = true where barcode = '4006067084256';
select t((select min_stock from products where barcode = '4006067084256') = 3, 'Admin ändert Mindestbestand');
reset role;

-- Viewer (sieht den Vorrat nicht mehr, siehe Migration team_view)
select id as pid from products limit 1 \gset
select set_config('kk.pid', :'pid', false);
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select t((select count(*) from products) = 0, 'Viewer sieht den Vorrat nicht');
do $$ begin insert into stock_movements (product_id, delta, reason) values (current_setting('kk.pid')::uuid, 1, 'einkauf'); perform t(false,'Viewer bucht Vorrat'); exception when insufficient_privilege then perform t(true,'Viewer kann keine Lagerbewegung buchen'); end $$;
do $$ begin insert into products (name, category) values ('x', 'milch'); perform t(false,'Viewer Produkt'); exception when insufficient_privilege then perform t(true,'Viewer kann kein Produkt anlegen'); end $$;
update stock_movements set reversed_at = null;
update products set min_stock = 0;
reset role;
select t((select min_stock from products) = 3, 'Viewer kann Produkt nicht ändern');
