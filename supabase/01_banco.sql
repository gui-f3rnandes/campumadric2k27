-- Cole este arquivo inteiro em Supabase > SQL Editor > New query e clique em Run.

create table public.inscritos (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  nome text not null,
  cpf text not null,
  telefone text not null,
  nascimento date not null,
  restricao_alimentar text,
  emergencia_nome text not null,
  emergencia_telefone text not null,
  menor_de_idade boolean not null default false,
  responsavel_nome text,
  responsavel_telefone text,
  autorizacao_responsavel boolean not null default false,
  aceite_dados_em timestamptz not null default now(),
  status text not null default 'cadastrado' check (status in ('cadastrado','vaga_garantida','cancelado')),
  criado_em timestamptz not null default now()
);

create table public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  inscrito_id uuid not null references public.inscritos(id) on delete cascade,
  tipo text not null check (tipo in ('inscricao','parcela')),
  numero int,
  valor numeric(10,2) not null,
  vencimento date,
  status text not null default 'pendente' check (status in ('pendente','pago','atrasado','cancelado')),
  forma text check (forma in ('pix','cartao','boleto','dinheiro')),
  mp_payment_id text,
  pago_em timestamptz,
  criado_em timestamptz not null default now()
);
create index on public.pagamentos (inscrito_id);

create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  papel text not null check (papel in ('admin','tesoureiro'))
);

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

alter table public.inscritos enable row level security;
alter table public.pagamentos enable row level security;
alter table public.admins enable row level security;

-- Inscrito: cria e vê só o próprio cadastro (e nunca escolhe o próprio status)
create policy "inscrito cria o proprio" on public.inscritos for insert to authenticated
  with check (id = auth.uid() and status = 'cadastrado');
create policy "inscrito ve o proprio" on public.inscritos for select to authenticated
  using (id = auth.uid() or public.eh_admin());
create policy "inscrito edita o proprio" on public.inscritos for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.inscritos from authenticated, anon;
grant update (nome, telefone, restricao_alimentar, emergencia_nome, emergencia_telefone,
  responsavel_nome, responsavel_telefone) on public.inscritos to authenticated;

-- Pagamentos: o inscrito só lê os seus; quem grava é o servidor (próxima etapa)
create policy "ve os proprios pagamentos" on public.pagamentos for select to authenticated
  using (inscrito_id = auth.uid() or public.eh_admin());

create policy "ve o proprio papel" on public.admins for select to authenticated
  using (user_id = auth.uid());

-- Permissões de acesso às tabelas (sem isso aparece "permission denied for table")
grant usage on schema public to authenticated;
grant select, insert on public.inscritos to authenticated;
grant select on public.pagamentos to authenticated;
grant select on public.admins to authenticated;

-- Depois do seu primeiro login, torne-se administrador (troque pelo seu e-mail):
-- insert into public.admins (user_id, papel)
--   select id, 'admin' from auth.users where email = 'SEU-EMAIL@gmail.com';
