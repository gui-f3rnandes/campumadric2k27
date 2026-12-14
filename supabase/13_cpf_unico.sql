-- Cole no Supabase > SQL Editor > New query.
--
-- PASSO 1: rode SOMENTE a consulta abaixo (tire os dois traços do começo das linhas e execute).
-- Se aparecer alguma linha, existem CPFs repetidos entre inscrições ativas (provavelmente de testes).
-- Corrija pela aba Cadastros do painel (editar o CPF) ou removendo a vaga de uma delas, e rode de novo.
--
--   select cpf, count(*) as vezes, string_agg(nome, ', ') as nomes
--   from public.inscritos where status <> 'cancelado' group by cpf having count(*) > 1;
--
-- PASSO 2: com a consulta sem resultados, apague os comentários acima e rode o restante.

-- Um CPF só pode ter uma inscrição ativa. Quem teve a vaga removida libera o CPF.
create unique index if not exists inscritos_cpf_ativo_unico on public.inscritos (cpf) where status <> 'cancelado';

-- Permite ao formulário perguntar "este CPF já está em uso?" sem expor os dados de ninguém.
create or replace function public.cpf_em_uso(p_cpf text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.inscritos where cpf = p_cpf and status <> 'cancelado' and id <> auth.uid())
$$;
revoke all on function public.cpf_em_uso(text) from public, anon;
grant execute on function public.cpf_em_uso(text) to authenticated;
