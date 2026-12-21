\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a','admin@test'),
 ('00000000-0000-0000-0000-00000000000b','team@test');
update profiles set role='admin' where email='admin@test';
create function t(ok boolean, name text) returns void language plpgsql as $$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;
grant execute on function t to anon, authenticated, service_role;

select t((select location_zip from settings) = '84028', 'Standort Landshut 84028');

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into offers (retailer, title, brand, category, price_cents, old_price_cents, valid_to) values ('Kaufland', 'Crema ganze Bohne 1 kg', 'Testmarke', 'bohnen', 999, 1499, current_date + 3);
select t((select count(*) from offers where source = 'manual' and created_by = auth.uid()) = 1, 'Admin trägt Angebot ein');
do $$ begin insert into offers (source, retailer, title, category, price_cents) values ('marktguru', 'x', 'y', 'milch', 1); perform t(false,'Admin fremde Quelle'); exception when insufficient_privilege then perform t(true,'Admin kann keine automatischen Angebote vortäuschen'); end $$;
do $$ begin perform report_job('angebote', true, null, 5); perform t(false,'report_job'); exception when insufficient_privilege then perform t(true,'Admin kann Abruf-Status nicht fälschen'); end $$;
reset role;

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select t((select count(*) from offers) = 1, 'Viewer sieht Angebote');
select t((select count(*) from jobs) = 2, 'Viewer sieht Abruf-Status');
do $$ begin insert into offers (retailer, title, category, price_cents) values ('x', 'y', 'milch', 1); perform t(false,'Viewer Angebot'); exception when insufficient_privilege then perform t(true,'Viewer kann kein Angebot eintragen'); end $$;
delete from offers;
select t((select count(*) from offers) = 1, 'Viewer kann kein Angebot löschen');
reset role;

-- Server (service_role)
set role service_role;
insert into offers (source, retailer, title, category, price_cents, valid_to) values ('marktguru', 'Lidl', 'H-Milch 1,5 %', 'milch', 99, current_date + 5), ('marktguru', 'REWE', 'Alt', 'zucker', 99, current_date - 10);
select report_job('angebote', true, null, 2);
select t((select last_ok_at is not null and last_count = 2 and last_error is null from jobs where name = 'angebote'), 'Server meldet erfolgreichen Abruf');
select report_job('angebote', false, 'Quelle antwortet nicht');
select t((select last_error = 'Quelle antwortet nicht' and last_ok_at is not null and last_count = 2 from jobs where name = 'angebote'), 'Fehler wird gemeldet, letzter Erfolg bleibt');
select report_job('wachhalten', true);
select t((select last_ok_at is not null from jobs where name = 'wachhalten'), 'Wachhalten meldet sich');
select cleanup_offers();
select t((select count(*) from offers) = 2, 'Abgelaufene Angebote werden aufgeräumt');
reset role;

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
delete from offers where source = 'marktguru';
select t((select count(*) from offers where source = 'marktguru') = 1, 'Admin kann automatische Angebote nicht löschen');
delete from offers where source = 'manual';
select t((select count(*) from offers where source = 'manual') = 0, 'Admin löscht eigenes Angebot');
reset role;
