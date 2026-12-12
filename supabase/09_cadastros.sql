-- Cole no Supabase > SQL Editor > New query e clique em Run.

-- Registro dos contatos feitos pelo painel (cobrança da autorização, hoje por WhatsApp; depois SMS)
create table if not exists public.contatos (
  id uuid primary key default gen_random_uuid(),
  inscrito_id uuid not null references public.inscritos(id) on delete cascade,
  canal text not null check (canal in ('whatsapp', 'sms', 'email')),
  destinatario text not null check (destinatario in ('jovem', 'responsavel')),
  tipo text not null check (tipo in ('autorizacao', 'parcela')),
  criado_em timestamptz not null default now()
);
create index if not exists contatos_inscrito on public.contatos (inscrito_id);
alter table public.contatos enable row level security;
drop policy if exists "admins veem contatos" on public.contatos;
drop policy if exists "admins registram contatos" on public.contatos;
create policy "admins veem contatos" on public.contatos for select to authenticated using (public.eh_admin());
create policy "admins registram contatos" on public.contatos for insert to authenticated with check (public.eh_admin());
grant select, insert on public.contatos to authenticated;
grant all on public.contatos to service_role;

-- Administradores podem anexar a autorização de qualquer inscrito (por exemplo, a que veio em papel)
drop policy if exists "admin envia autorizacao" on storage.objects;
create policy "admin envia autorizacao" on storage.objects for insert to authenticated
  with check (bucket_id = 'autorizacoes' and public.eh_admin());
