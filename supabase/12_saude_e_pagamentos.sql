-- Cole no Supabase > SQL Editor > New query e clique em Run.

-- Etapa "Saúde e emergência" do cadastro
alter table public.inscritos
  add column if not exists alergias_alimentos text,
  add column if not exists alergias_medicamentos text,
  add column if not exists condicoes_medicas text;
alter table public.inscritos drop constraint if exists saude_tamanho;
alter table public.inscritos add constraint saude_tamanho check (
  char_length(coalesce(alergias_alimentos, '')) <= 300 and char_length(coalesce(alergias_medicamentos, '')) <= 300
  and char_length(coalesce(condicoes_medicas, '')) <= 500) not valid;

-- Evita cobranças duplicadas: trava enquanto uma cobrança está sendo gerada e permite só uma inscrição e um integral por pessoa.
-- Se o índice abaixo der erro de "duplicate key", existem linhas repetidas de testes antigos: me avise.
alter table public.pagamentos add column if not exists gerando_em timestamptz;
create unique index if not exists pagamentos_inscricao_integral_unico on public.pagamentos (inscrito_id, tipo) where tipo in ('inscricao', 'integral');
