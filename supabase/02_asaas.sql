-- Cole no Supabase > SQL Editor > New query e clique em Run.
alter table public.inscritos add column if not exists asaas_customer_id text;
alter table public.pagamentos rename column mp_payment_id to asaas_payment_id;
alter table public.pagamentos add column if not exists link_pagamento text;
create unique index if not exists pagamentos_asaas_id on public.pagamentos (asaas_payment_id);

-- O servidor (chave secret) precisa de acesso às tabelas
grant all on public.inscritos, public.pagamentos, public.admins to service_role;
