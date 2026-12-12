-- Cole no Supabase > SQL Editor > New query e clique em Run.
alter table public.inscritos
  add column if not exists motivo_cancelamento text,
  add column if not exists cancelado_em timestamptz;

alter table public.pagamentos
  add column if not exists erro_pagamento text,
  add column if not exists erro_em timestamptz,
  add column if not exists valor_estornado numeric(10,2),
  add column if not exists estornado_em timestamptz,
  add column if not exists motivo_estorno text;

alter table public.pagamentos drop constraint if exists pagamentos_status_check;
alter table public.pagamentos add constraint pagamentos_status_check
  check (status in ('pendente', 'pago', 'atrasado', 'cancelado', 'estorno_pendente', 'estornado', 'contestado'));

alter table public.lotes_pagamento drop constraint if exists lotes_pagamento_status_check;
alter table public.lotes_pagamento add constraint lotes_pagamento_status_check
  check (status in ('pendente', 'pago', 'estornado'));
