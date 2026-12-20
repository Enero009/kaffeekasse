-- Ersten Admin festlegen (einmalig im Supabase SQL-Editor ausführen,
-- NACHDEM das Konto unter Authentication → Users angelegt wurde).
update public.profiles
set role = 'admin'
where email = 'DEINE-EMAIL@example.org';

-- Kontrolle:
select email, role from public.profiles order by email;
