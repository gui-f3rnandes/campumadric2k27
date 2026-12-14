-- Cole no Supabase > SQL Editor > New query e clique em Run. Pode rodar mais de uma vez.
-- Remove o papel "tesoureiro": todo mundo com acesso ao painel passa a ser "admin" e vê tudo.

update public.admins set papel = 'admin' where papel <> 'admin';

alter table public.admins drop constraint if exists admins_papel_check;
alter table public.admins add constraint admins_papel_check check (papel = 'admin');
alter table public.admins alter column papel set default 'admin';

-- Para dar acesso a mais alguém (a pessoa precisa ter entrado no site com o Google uma vez):
--   insert into public.admins (user_id)
--     select id from auth.users where email = 'EMAIL@gmail.com';
