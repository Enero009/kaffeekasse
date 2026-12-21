\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a','admin@test'),
 ('00000000-0000-0000-0000-00000000000b','team@test');
update profiles set role='admin' where email='admin@test';
create function t(ok boolean, name text) returns void language plpgsql as $$ begin raise notice '% %', case when ok then 'PASS' else 'FAIL' end, name; end $$;
grant execute on function t to anon, authenticated, service_role;

select t(to_regclass('public.offers') is null, 'Angebote-Tabelle entfernt');
select t((select array_agg(name) from jobs) = array['wachhalten'], 'Nur noch Abruf „wachhalten“');

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
do $$ begin perform report_job('wachhalten', true); perform t(false,'report_job'); exception when insufficient_privilege then perform t(true,'Admin kann Status nicht fälschen'); end $$;
reset role;

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select t((select count(*) from jobs) = 0, 'Viewer sieht den Status nicht (nur Admins)');
do $$ begin update jobs set last_ok_at = now(); perform t(false,'Viewer ändert Status'); exception when insufficient_privilege then perform t(true,'Viewer kann Status nicht ändern'); end $$;
reset role;

set role service_role;
select report_job('wachhalten', true);
select t((select last_ok_at is not null and last_error is null from jobs), 'Server meldet Wachhalten ok');
select report_job('wachhalten', false, 'Netzwerkfehler');
select t((select last_error = 'Netzwerkfehler' and last_ok_at is not null from jobs), 'Fehler wird gemeldet, letzter Erfolg bleibt');
select report_job('wachhalten', true);
select t((select last_error is null from jobs), 'Nach Erfolg ist der Fehler weg');
reset role;
