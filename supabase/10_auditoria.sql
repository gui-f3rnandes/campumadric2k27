-- Cole no Supabase > SQL Editor > New query e clique em Run.
-- Registro de quem fez cada ação administrativa (baixa, devolução, remoção de vaga, liberação, edição).
create table if not exists public.auditoria (
  id uuid primary key default gen_random_uuid(),
  quando timestamptz not null default now(),
  admin_id uuid,
  admin_email text,
  acao text not null,
  inscrito_id uuid references public.inscritos(id) on delete set null,
  pagamento_id uuid,
  detalhes jsonb
);
create index if not exists auditoria_quando on public.auditoria (quando desc);
alter table public.auditoria enable row level security;
drop policy if exists "admin ve auditoria" on public.auditoria;
create policy "admin ve auditoria" on public.auditoria for select to authenticated
  using (exists (select 1 from public.admins a where a.user_id = auth.uid() and a.papel = 'admin'));
grant select on public.auditoria to authenticated;
grant all on public.auditoria to service_role;
