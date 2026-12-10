-- Cole no Supabase > SQL Editor > New query e clique em Run.
alter table public.inscritos add column if not exists responsavel_email text;
alter table public.pagamentos
  add column if not exists asaas_installment_id text,
  add column if not exists parcelas_cartao int;
alter table public.pagamentos drop constraint if exists pagamentos_tipo_check;
alter table public.pagamentos add constraint pagamentos_tipo_check check (tipo in ('inscricao', 'parcela', 'integral'));
