-- Cole no Supabase > SQL Editor > New query e clique em Run.
-- Guarda uma cobrança do Asaas que quita mais de uma parcela vencida.
create table if not exists public.lotes_pagamento (
  id uuid primary key default gen_random_uuid(),
  inscrito_id uuid not null references public.inscritos(id) on delete cascade,
  asaas_payment_id text unique,
  link_pagamento text,
  forma_escolhida text,
  valor_cobrado numeric(10,2),
  taxa numeric(10,2),
  status text not null default 'pendente' check (status in ('pendente', 'pago')),
  criado_em timestamptz not null default now()
);

alter table public.pagamentos
  add column if not exists lote_id uuid references public.lotes_pagamento(id) on delete set null;
create index if not exists pagamentos_lote_id on public.pagamentos (lote_id);

-- Lotes são criados e confirmados exclusivamente pelas funções seguras da Vercel.
alter table public.lotes_pagamento enable row level security;
grant all on public.lotes_pagamento to service_role;
