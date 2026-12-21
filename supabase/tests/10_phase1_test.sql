\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a','admin@test'),
 ('00000000-0000-0000-0000-00000000000b','team@test');
update profiles set role='admin' where email='admin@test';
create function t(ok boolean, name text) returns void language plpgsql as $$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;
grant execute on function t to anon, authenticated;

-- ---------- anon sieht nichts
set role anon;
do $$ begin perform 1 from employees; perform t(false,'anon liest employees'); exception when insufficient_privilege then perform t(true,'anon darf nichts lesen'); end $$;
reset role;

-- ---------- Admin
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into employees (first_name,last_name) values ('Marcel','Aigner'),('Stefan','Bauer');
insert into bookings (employee_id,type,quantity,amount_cents)
 select id,'kaffee',3,-150 from employees where first_name='Marcel'
 union all select id,'tee',1,-30 from employees where first_name='Marcel';
select t((select balance_cents from employee_balances where first_name='Marcel') = -180, '3 Kaffee + 1 Tee = -1,80');
insert into bookings (employee_id,type,amount_cents) select id,'einzahlung',500 from employees where first_name='Marcel';
select t((select balance_cents from employee_balances where first_name='Marcel') = 320, 'Einzahlung 5 € = +3,20');
select t((select created_by from bookings limit 1) = auth.uid(), 'created_by wird gesetzt');
-- Storno
update bookings set reversed_at = now() where type='tee';
select t((select balance_cents from employee_balances where first_name='Marcel') = 350, 'Storno stellt Guthaben wieder her');
select t((select reversed_by from bookings where type='tee') = auth.uid(), 'reversed_by wird gesetzt');
do $$ begin update bookings set reversed_at = now() where type='tee'; perform t(false,'Doppelstorno'); exception when others then perform t(true,'Doppelstorno abgelehnt'); end $$;
do $$ begin update bookings set amount_cents = 0 where type='kaffee'; perform t(false,'Betrag änderbar'); exception when insufficient_privilege then perform t(true,'Betrag nachträglich nicht änderbar'); end $$;
do $$ begin delete from bookings; perform t(false,'Admin löscht'); exception when insufficient_privilege then perform t(true,'Löschen nicht erlaubt'); end $$;
-- Spende
insert into bookings (employee_id,type,amount_cents,note) select id,'spende',2000,'Geburtstag' from employees where first_name='Stefan';
select t((select balance_cents from employee_balances where first_name='Stefan') = 0, 'Spende ändert Guthaben nicht');
select t((select cash_cents from cash_balance) = 2500, 'Kassenstand = 5 € + 20 € Spende');
-- Runden
insert into rounds (sponsor_id, day, occasion, paid_cash) select id, current_date, 'geburtstag', true from employees where first_name='Marcel';
select t((select cash_cents from cash_balance) = 3500, 'Runde bar: Kasse +10 €');
do $$ begin insert into rounds (sponsor_id, day, occasion, paid_cash) select id, current_date, 'einstand', false from employees where first_name='Stefan'; perform t(false,'zweite Runde'); exception when unique_violation then perform t(true,'zweite Runde am selben Tag abgelehnt'); end $$;
-- Preise
insert into prices (item, price_cents) values ('kaffee', 60);
select t((select price_cents from current_prices where item='kaffee') = 60 and (select balance_cents from employee_balances where first_name='Marcel') = 350, 'Preisänderung ändert alte Buchungen nicht');
-- Vorrat
insert into products (barcode,name,category) values ('4006067084256','Testbohnen','bohnen');
insert into stock_movements (product_id, delta, reason, price_cents) select id, 2, 'einkauf', 1299 from products;
select t((select stock from products) = 2, 'Einkauf +2 erhöht Bestand');
select t((select cash_cents from cash_balance) = 3500-1299, 'Einkauf mindert Kassenstand');
do $$ begin update products set stock = 99; perform t(false,'stock direkt'); exception when insufficient_privilege then perform t(true,'Bestand nur über Bewegungen'); end $$;
do $$ begin update profiles set role='viewer' where email='admin@test'; perform t((select role from profiles where email='admin@test')='admin','Admin kann sich nicht selbst degradieren'); end $$;
reset role;

-- ---------- Viewer
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select t((select count(*) from employee_balances) = 2, 'Viewer kann Liste lesen');
do $$ begin insert into bookings (employee_id,type,amount_cents) select id,'einzahlung',100000 from employees limit 1; perform t(false,'Viewer bucht'); exception when insufficient_privilege then perform t(true,'Viewer kann keine Buchung anlegen'); end $$;
do $$ begin insert into employees (first_name) values ('Hacker'); perform t(false,'Viewer legt MA an'); exception when insufficient_privilege then perform t(true,'Viewer kann keine Mitarbeiter anlegen'); end $$;
update bookings set reversed_at = now();
reset role;
select t((select count(*) from bookings where reversed_at is not null) = 1, 'Viewer kann nicht stornieren');
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
update profiles set role = 'admin';
select t((select role from profiles where user_id = auth.uid()) = 'viewer', 'Viewer kann sich nicht zum Admin machen');
select t((select count(*) from profiles) = 1, 'Viewer sieht nur eigenes Profil');
update settings set opening_cash_cents = 999999;
select t((select opening_cash_cents from settings) = 0, 'Viewer kann Einstellungen nicht ändern');
reset role;

-- ---------- Admin ernennt Admin
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update profiles set role='admin' where email='team@test';
select t((select role from profiles where email='team@test')='admin', 'Admin kann weitere Admins ernennen');
