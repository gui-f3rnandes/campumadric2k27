# Retiro de Jovens 2027

Etapa 1: site visual e informativo (React + Vite + Tailwind CSS v4).

## Rodar no seu computador
```bash
npm install
npm run dev
```
Abra o endereço que aparecer no terminal (normalmente http://localhost:5173).

## Editar o conteúdo
Tema, datas, local, valor, programação, passos e FAQ ficam no topo de `src/App.jsx`.

## Publicar
1. Crie um repositório no GitHub e envie esta pasta (`git init`, `git add .`, `git commit`, `git push`).
2. Na Vercel: Add New > Project > escolha o repositório. Ela detecta o Vite sozinha.

## Próximas etapas
2. Banco de dados e login com Google (Supabase)
3. Cadastro dos inscritos
4. Pagamentos com Mercado Pago (funções no servidor da Vercel, em `/api`)
5. Painel dos administradores
6. Lembretes por e-mail e WhatsApp

Importante: o token secreto do Mercado Pago nunca vai no código do site. Ele fica só nas variáveis de ambiente da Vercel.

## Etapa 2: login e cadastro (Supabase)
1. No Supabase, abra SQL Editor > New query, cole `supabase/01_banco.sql` e clique em Run.
2. O arquivo `.env.local` já tem a URL e a chave pública. Na Vercel, cadastre as mesmas duas variáveis (Settings > Environment Variables).
3. Rode `npm install` e `npm run dev`. O botão "Entrar com Google" só funciona depois de configurar o Google no Supabase.

## Etapa 3: pagamentos com Asaas (Sandbox)
1. Rode `supabase/02_asaas.sql` no SQL Editor do Supabase.
2. Suba o projeto no GitHub e importe na Vercel.
3. Na Vercel (Settings > Environment Variables), cadastre: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `ASAAS_API_KEY` e `ASAAS_WEBHOOK_TOKEN` (uma frase longa e aleatória, inventada por você). Faça um novo deploy depois.
4. No Asaas Sandbox (Integrações > Webhooks), crie um webhook apontando para `https://SEU-SITE.vercel.app/api/webhook-asaas`, com o mesmo token, nos eventos de cobrança.
Para ir ao ambiente real: troque `ASAAS_API_KEY` pela chave de produção e adicione `ASAAS_URL=https://api.asaas.com/v3`.

## Etapa 4: menores, validações e painel
Rode `supabase/03_menores_e_validacao.sql` no SQL Editor. Depois faça o deploy.

## Etapa 5: taxas repassadas ao inscrito
Rode `supabase/04_taxas.sql`. As taxas ficam em `src/taxas.js` (promoção até a data `PROMO_ATE`, depois a tabela padrão): atualize ali se mudarem.

## Etapa 6: autorização depois, painel financeiro
Rode `supabase/05_autorizacao_depois.sql` e faça o deploy.

## Etapa 7: pagamento integral (R$ 1.200 à vista ou parcelado no cartão)
Rode `supabase/06_pagamento_integral.sql` e faça o deploy. Teste no Sandbox com cartão parcelado: o pagamento só é dado como feito quando todas as cobranças do parcelamento estão confirmadas.

## Etapa 8: quitar parcelas atrasadas juntas
Rode `supabase/07_quitar_parcelas_atrasadas.sql` e faça o deploy. Quando houver duas ou mais parcelas vencidas, o inscrito poderá gerar uma cobrança única para quitá-las todas.

## Etapa 8: navbar, carrossel, vagas, devoluções e pagamentos recusados
Rode `supabase/08_vagas_estornos.sql`. Para o Asaas avisar recusas, devoluções e contestações, no webhook marque também os eventos: cartão recusado (PAYMENT_CREDIT_CARD_CAPTURE_REFUSED), reprovado na análise de risco (PAYMENT_REPROVED_BY_RISK_ANALYSIS), estorno em andamento (PAYMENT_REFUND_IN_PROGRESS), estornada (PAYMENT_REFUNDED) e chargeback recebido (PAYMENT_CHARGEBACK_REQUESTED).

## Etapa 9: aba Cadastros, exportação para Excel e cobrança por WhatsApp
Rode `supabase/09_cadastros.sql`, depois `npm install` (nova dependência: exceljs) e faça o deploy.

## Etapa 10: inscrição tardia, baixa da inscrição, histórico e política de desistência
Rode `supabase/10_auditoria.sql`. Edite `src/politica.js` (revise o texto com a liderança e preencha o contato).
As parcelas agora são geradas conforme o mês em que a inscrição é paga: R$ 1.200 divididos entre os meses que faltam até novembro.

## Etapa 11: autorização dos pais só a partir de 12/09/2027
Rode `supabase/11_autorizacao_depois.sql`. A data fica em `src/autorizacao.js`. Para testar antes, defina `VITE_AUTORIZACAO_ABRE_EM` (ex.: 2026-01-01) na Vercel e remova em produção.

## Etapa 12: cadastro em etapas, saúde e emergência, sem boleto, sem cobrança duplicada
Rode `supabase/12_saude_e_pagamentos.sql` ANTES de publicar (o cadastro novo grava as colunas de saúde).
Se o índice único der erro de duplicidade, há linhas repetidas de testes antigos em `pagamentos` (inscrição ou integral repetidos).

## Etapa 13: CPF único
Rode `supabase/13_cpf_unico.sql` em dois passos (a consulta de conferência primeiro). Um CPF só pode ter uma inscrição ativa.

## Etapa 14: só administrador
Rode `supabase/14_so_administrador.sql`. O papel "tesoureiro" deixa de existir: quem já era tesoureiro vira `admin` e passa a ver tudo no painel. Para dar acesso a mais alguém, a pessoa entra no site com o Google uma vez e você roda `insert into public.admins (user_id) select id from auth.users where email = 'EMAIL@gmail.com';`.
