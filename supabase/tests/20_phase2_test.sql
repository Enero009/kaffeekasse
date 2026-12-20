\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a','admin@test'),
 ('00000000-0000-0000-0000-00000000000b','team@test');
update profiles set role='admin' where email='admin@test';
create function t(ok boolean, name text) returns void language plpgsql as $$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;
grant execute on function t to anon, authenticated;
create function bal(fn text) returns int language sql as $$ select balance_cents from employee_balances where first_name = fn $$;
grant execute on function bal to authenticated;

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into employees (first_name,last_name) values ('Marcel','Aigner'),('Stefan','Bauer'),('Anna','Zeller');

-- Schnellbuchung mit Preis aus der DB
select book_drink((select id from employees where first_name='Stefan'), 'kaffee') from generate_series(1,3);
select book_drink((select id from employees where first_name='Stefan'), 'tee');
select t(bal('Stefan') = -180, 'book_drink: 3 Kaffee + 1 Tee = -1,80');
insert into prices (item, price_cents) values ('kaffee', 60);
select book_drink((select id from employees where first_name='Anna'), 'kaffee');
select t(bal('Anna') = -60 and bal('Stefan') = -180, 'neuer Preis gilt nur für neue Buchungen');

-- Runde vom Guthaben: frühere Getränke heute werden gratis umgebucht
select create_round((select id from employees where first_name='Marcel'), 'geburtstag', false, 'Torte!');
select t(bal('Marcel') = -1000, 'Runde vom Guthaben: Sponsor -10 €');
select t(bal('Stefan') = 0 and bal('Anna') = 0, 'heutige Getränke vor der Runde werden gratis');
select t((select count(*) from bookings where reversed_at is not null and type in ('kaffee','tee')) = 5, 'Originalbuchungen bleiben storniert sichtbar');
select book_drink((select id from employees where first_name='Anna'), 'kaffee') from generate_series(1,3);
select t(bal('Anna') = 0, '3 Kaffee während der Runde kosten 0 €');
select t((select count(*) from bookings where type='kaffee' and round_id is not null and reversed_at is null) = 7, 'Getränke sind mit der Runde verknüpft');
select t((select kaffee_count from round_overview) = 7 and (select tee_count from round_overview) = 1, 'Runden-Übersicht zählt Kaffee/Tee');
select t((select cash_cents from cash_balance) = 0, 'Runde vom Guthaben ändert Kasse nicht');

do $$ begin perform create_round((select id from employees where first_name='Anna'), 'einstand', true); perform t(false,'zweite Runde'); exception when unique_violation then perform t(true,'zweite Runde am selben Tag abgelehnt'); end $$;
do $$ begin update bookings set reversed_at = now() where type='runde'; perform t(false,'Runden-Abbuchung einzeln storniert'); exception when others then perform t(true,'Runden-Abbuchung nur über Runde stornierbar'); end $$;

-- Runde stornieren
select reverse_round((select id from rounds));
select t(bal('Marcel') = 0, 'Runde stornieren gibt Sponsor 10 € zurück');
select book_drink((select id from employees where first_name='Anna'), 'kaffee');
select t(bal('Anna') = -60, 'nach Storno kostet Kaffee wieder');

-- Neue Runde bar (nach Storno erlaubt)
select create_round((select id from employees where first_name='Marcel'), 'einstand', true);
select t(bal('Marcel') = 0 and (select cash_cents from cash_balance) = 1000, 'Runde bar: Kasse +10 €, Guthaben unverändert');
update settings set round_amount_cents = 1500;
select t((select amount_cents from rounds where reversed_at is null) = 1000, 'Betragsänderung ändert alte Runde nicht');

-- Spende mit Anlass
insert into bookings (employee_id, type, amount_cents, occasion, note) select id, 'spende', 2000, 'abschied', 'Danke!' from employees where first_name='Stefan';
select t(bal('Stefan') = 0 and (select cash_cents from cash_balance) = 3000, 'Spende: Kasse +20 €, Guthaben gleich');
reset role;

-- Viewer
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin perform book_drink((select id from employees limit 1), 'kaffee'); perform t(false,'Viewer bucht per RPC'); exception when insufficient_privilege then perform t(true,'Viewer kann per RPC nicht buchen'); end $$;
do $$ begin perform create_round((select id from employees limit 1), 'sonstiges', true, null, current_date + 1); perform t(false,'Viewer Runde'); exception when insufficient_privilege then perform t(true,'Viewer kann keine Runde anlegen'); end $$;
do $$ begin perform reverse_round((select id from rounds where reversed_at is null)); perform t(false,'Viewer storniert Runde'); exception when insufficient_privilege then perform t(true,'Viewer kann keine Runde stornieren'); end $$;
reset role;
set role anon;
do $$ begin perform book_drink((select id from employees limit 1), 'kaffee'); perform t(false,'anon bucht'); exception when insufficient_privilege then perform t(true,'anon kann RPC nicht aufrufen'); end $$;
