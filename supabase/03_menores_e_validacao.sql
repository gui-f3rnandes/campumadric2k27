-- Cole no Supabase > SQL Editor > New query e clique em Run.

alter table public.inscritos add column if not exists pode_pagar boolean not null default true;
alter table public.inscritos add column if not exists autorizacao_arquivo text;

-- Ao cadastrar: o banco decide se é menor (no dia do retiro) e se já pode pagar.
-- O navegador não consegue burlar isso.
create or replace function public.inscrito_antes_de_inserir() returns trigger
language plpgsql as $$
begin
  new.status := 'cadastrado';
  new.menor_de_idade := new.nascimento > date '2009-11-12';
  new.pode_pagar := not new.menor_de_idade;
  return new;
end $$;
drop trigger if exists inscrito_antes_de_inserir on public.inscritos;
create trigger inscrito_antes_de_inserir before insert on public.inscritos
  for each row execute function public.inscrito_antes_de_inserir();

-- Validações no banco (valem só para cadastros novos)
alter table public.inscritos
  add constraint cpf_so_numeros check (cpf ~ '^[0-9]{11}$') not valid,
  add constraint telefones_formato check (telefone ~ '^[0-9]{10,11}$' and emergencia_telefone ~ '^[0-9]{10,11}$') not valid,
  add constraint restricao_tamanho check (char_length(coalesce(restricao_alimentar, '')) <= 200) not valid;

-- Pasta privada para as autorizações assinadas
insert into storage.buckets (id, name, public) values ('autorizacoes', 'autorizacoes', false)
  on conflict (id) do nothing;
create policy "inscrito envia a propria autorizacao" on storage.objects for insert to authenticated
  with check (bucket_id = 'autorizacoes' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "ve a propria autorizacao ou admin" on storage.objects for select to authenticated
  using (bucket_id = 'autorizacoes' and ((storage.foldername(name))[1] = auth.uid()::text or public.eh_admin()));
