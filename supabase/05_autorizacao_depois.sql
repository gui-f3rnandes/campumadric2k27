-- Cole no Supabase > SQL Editor > New query e clique em Run.
-- Permite que o inscrito envie a autorização assinada depois do cadastro.
grant update (autorizacao_arquivo) on public.inscritos to authenticated;
