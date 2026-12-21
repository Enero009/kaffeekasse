truncate bookings, rounds, stock_movements, products, employees cascade;
update settings set opening_cash_cents = 5000, list_started_at = date_trunc('week', now()) - interval '7 days';
insert into employees (first_name, last_name) values
 ('Marcel','Aigner'),('Stefan','Bauer'),('Anna','Zeller'),('Lukas','Huber'),('Sabine','Ostermeier'),('Josef','Wimmer');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into bookings (employee_id, type, quantity, amount_cents, created_at)
select e.id, 'kaffee', 1, -50, date_trunc('week', now()) + interval '8 hours' + (g || ' minutes')::interval
from employees e cross join generate_series(1, 7) g where e.first_name = 'Marcel'
union all select e.id, 'kaffee', 1, -50, date_trunc('week', now()) + interval '9 hours' from employees e cross join generate_series(1,3) where e.first_name = 'Stefan'
union all select e.id, 'tee', 1, -30, date_trunc('week', now()) + interval '9 hours' from employees e where e.first_name in ('Stefan','Anna')
union all select e.id, 'kaffee', 1, -50, date_trunc('week', now()) + interval '10 hours' from employees e cross join generate_series(1,12) where e.first_name = 'Lukas';
insert into bookings (employee_id, type, amount_cents, note) select id, 'uebertrag', -230, 'Übertrag Papierliste' from employees where first_name='Josef';
insert into bookings (employee_id, type, amount_cents) select id, 'einzahlung', 1000 from employees where first_name in ('Marcel','Sabine');
insert into bookings (employee_id, type, amount_cents, occasion, note) select id, 'spende', 2000, 'einstand', 'Willkommen!' from employees where first_name='Anna';
