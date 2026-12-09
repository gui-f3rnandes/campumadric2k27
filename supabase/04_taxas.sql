-- Cole no Supabase > SQL Editor > New query e clique em Run.
alter table public.pagamentos
  add column if not exists forma_escolhida text,
  add column if not exists valor_cobrado numeric(10,2),
  add column if not exists taxa numeric(10,2);
