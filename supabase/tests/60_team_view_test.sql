\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a','admin@test'),
 ('00000000-0000-0000-0000-00000000000b','team@test');
update profiles set role='admin' where email='admin@test';
create function t(ok boolean, name text) returns void language plpgsql as $$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;
grant execute on function t to anon, authenticated;

select t((select list_started_at <= now() and list_started_at > now() - interval '8 days' from settings), 'Liste beginnt diese Woche (Montag)');

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update settings set opening_cash_cents = 5000;
insert into employees (first_name, last_name) values ('Anna', 'A'), ('Bernd', 'B');
select book_drink((select id from employees where first_name = 'Anna'), 'kaffee');
select book_drink((select id from employees where first_name = 'Anna'), 'kaffee');
select book_drink((select id from employees where first_name = 'Bernd'), 'tee');
insert into bookings (employee_id, type, amount_cents) select id, 'einzahlung', 1000 from employees where first_name = 'Bernd';
insert into bookings (employee_id, type, amount_cents, note) select id, 'spende', 2000, 'Geburtstag' from employees where first_name = 'Anna';
update bookings set reversed_at = now() where id = (select id from bookings where type = 'kaffee' limit 1);
insert into products (name, category) values ('Bohnen', 'bohnen');
select t((select cash_cents from cash_balance) = 5000 + 1000 + 2000, 'Admin sieht Kassenstand');
select t((select count(*) from bookings) = 5, 'Admin sieht alle Buchungen (auch stornierte)');
update settings set list_started_at = now() - interval '1 hour';
select t((select list_started_at > now() - interval '2 hours' from settings), 'Admin beginnt neue Liste');
reset role;

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select t((select count(*) from cash_balance) = 0, 'Team-Konto sieht keinen Kassenstand');
select t((select count(*) from bookings) = 2, 'Team-Konto sieht nur gültige Kaffee-/Tee-Striche');
select t((select count(*) from bookings where type in ('einzahlung', 'spende')) = 0, 'Team-Konto sieht keine Einzahlungen/Spenden');
select t((select count(*) from products) = 0, 'Team-Konto sieht keinen Vorrat');
select t((select count(*) from stock_movements) = 0, 'Team-Konto sieht keine Lagerbuchungen');
select t((select balance_cents from employee_balances where first_name = 'Anna') = -50, 'Guthaben Anna stimmt trotzdem (−0,50 €, Spende zählt nicht)');
select t((select balance_cents from employee_balances where first_name = 'Bernd') = 970, 'Guthaben Bernd stimmt trotzdem (+10 € − 0,30 €)');
select t(last_update() is not null and last_update() > now() - interval '1 minute', 'Team-Konto sieht „zuletzt aktualisiert“');
update settings set list_started_at = now();
reset role;
select t((select list_started_at < now() - interval '30 minutes' from settings), 'Team-Konto kann keine neue Liste beginnen');

set role anon;
do $$ begin perform last_update(); perform t(false,'anon last_update'); exception when insufficient_privilege then perform t(true,'Ohne Anmeldung kein „zuletzt aktualisiert“'); end $$;
do $$ begin perform 1 from employee_balances; perform t(false,'anon Guthaben'); exception when insufficient_privilege then perform t(true,'Ohne Anmeldung keine Guthaben'); end $$;
reset role;
