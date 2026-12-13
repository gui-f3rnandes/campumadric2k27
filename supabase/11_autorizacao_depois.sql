-- Cole no Supabase > SQL Editor > New query e clique em Run.
-- Menores de idade passam a se inscrever e pagar normalmente. A autorização dos pais só é pedida
-- a partir de dois meses antes do retiro (12/09/2027), e não trava mais o pagamento.
create or replace function public.inscrito_antes_de_inserir() returns trigger
language plpgsql as $$
begin
  new.status := 'cadastrado';
  new.menor_de_idade := new.nascimento > date '2009-11-12';
  new.pode_pagar := true;
  return new;
end $$;

-- Opcional: libera os menores que já estavam esperando a liberação de um administrador.
-- Tire os dois traços do começo da linha abaixo e rode, se for o caso.
-- update public.inscritos set pode_pagar = true where pode_pagar = false and status <> 'cancelado';
