import { createClient } from '@supabase/supabase-js'

// Chaves secretas: só existem aqui no servidor (variáveis de ambiente da Vercel)
export const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY)

const BASE = process.env.ASAAS_URL || 'https://api-sandbox.asaas.com/v3'

// Com corpo faz POST; sem corpo faz GET (ou o método informado)
export async function asaas(caminho, corpo, metodo) {
  const r = await fetch(BASE + caminho, {
    method: metodo ?? (corpo ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', access_token: process.env.ASAAS_API_KEY, 'User-Agent': 'retiro-jovens' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  })
  const j = await r.json()
  if (!r.ok) throw new Error(JSON.stringify(j.errors ?? j))
  return j
}

// Data de hoje no horário de Brasília (AAAA-MM-DD), com deslocamento opcional em dias
export const hoje = (dias = 0) => new Date(Date.now() - 3 * 36e5 + dias * 864e5).toISOString().slice(0, 10)

export async function usuarioDoToken(req) {
  const token = (req.headers.authorization ?? '').replace('Bearer ', '')
  const { data } = await db.auth.getUser(token)
  return data?.user ?? null
}

const FORMAS = { PIX: 'pix', BOLETO: 'boleto', CREDIT_CARD: 'cartao', RECEIVED_IN_CASH: 'dinheiro' }
const CONFIRMADOS = ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH']
const LIMPA = { asaas_payment_id: null, asaas_installment_id: null, link_pagamento: null, forma_escolhida: null, parcelas_cartao: null }
export const limpar = (id) => db.from('pagamentos').update(LIMPA).eq('id', id)

// R$ 1.200 divididos igualmente entre os meses que faltam (todo dia 10, até novembro de 2027).
// A 1ª parcela vence no mês seguinte ao do pagamento da inscrição; quem paga antes de janeiro começa em janeiro
// (11 parcelas de R$ 109,09, e a última de R$ 109,10). Inscrição em março: abril a novembro, 8 parcelas de R$ 150.
// Sem meses sobrando (inscrição em novembro ou depois), gera 1 parcela com vencimento em 3 dias.
const TOTAL_PARCELAS = 1200
export function planoParcelas(dataPagamento) { // 'AAAA-MM-DD'
  const [ano, mes] = dataPagamento.split('-').map(Number)
  const datas = []
  if (ano <= 2027) for (let m = ano < 2027 ? 1 : mes + 1; m <= 11; m++) datas.push(`2027-${String(m).padStart(2, '0')}-10`)
  if (!datas.length) datas.push(hoje(3))
  const n = datas.length
  const base = Math.floor((TOTAL_PARCELAS * 100) / n) / 100
  const ultima = Math.round((TOTAL_PARCELAS - base * (n - 1)) * 100) / 100
  return datas.map((vencimento, i) => ({ numero: i + 1, valor: i === n - 1 ? ultima : base, vencimento }))
}
const parcelas = (id, dataPagamento) => planoParcelas(dataPagamento).map((p) => ({ inscrito_id: id, tipo: 'parcela', ...p }))

// Parcelamento no cartão: só vale como pago quando TODAS as cobranças do parcelamento foram confirmadas
async function parceladoPago(id) {
  const r = await asaas(`/installments/${id}/payments?limit=100`)
  return r.data?.length > 0 && r.data.every((p) => CONFIRMADOS.includes(p.status))
}

// Se a cobrança já foi paga no Asaas, devolve a forma (billingType); senão, null
export async function jaPago(pag) {
  if (pag.asaas_installment_id) return (await parceladoPago(pag.asaas_installment_id)) ? 'CREDIT_CARD' : null
  const c = await asaas(`/payments/${pag.asaas_payment_id}`)
  return CONFIRMADOS.includes(c.status) ? c.billingType : null
}

export async function cancelar(pag) {
  if (pag.asaas_installment_id) await asaas(`/installments/${pag.asaas_installment_id}`, null, 'DELETE')
  else await asaas(`/payments/${pag.asaas_payment_id}`, null, 'DELETE')
}

// Uma cobrança pode quitar várias parcelas vencidas. O lote mantém a cobrança do Asaas
// separada das parcelas que ela vai marcar como pagas.
export async function confirmarLote(loteId, billingType) {
  const { data: lote, error: erroLote } = await db.from('lotes_pagamento').select('id, status').eq('id', loteId).maybeSingle()
  if (erroLote) throw erroLote
  if (!lote) return

  const { data: itens, error: erroItens } = await db.from('pagamentos').select('id').eq('lote_id', loteId).neq('status', 'pago')
  if (erroItens) throw erroItens
  for (const item of itens ?? []) await confirmar(item.id, billingType)

  if (lote.status !== 'pago') {
    const { error } = await db.from('lotes_pagamento').update({ status: 'pago' }).eq('id', loteId)
    if (error) throw error
  }
}

// Cancela uma cobrança conjunta antes de trocar a forma de pagamento ou dar baixa em dinheiro.
// Devolve true se ela já tinha sido paga e as parcelas foram confirmadas.
export async function cancelarLote(loteId) {
  const { data: lote, error: erroLote } = await db.from('lotes_pagamento').select('*').eq('id', loteId).maybeSingle()
  if (erroLote) throw erroLote
  if (!lote) return false

  if (lote.asaas_payment_id) {
    const cobranca = await asaas(`/payments/${lote.asaas_payment_id}`)
    if (CONFIRMADOS.includes(cobranca.status)) {
      await confirmarLote(lote.id, cobranca.billingType)
      return true
    }
    await asaas(`/payments/${lote.asaas_payment_id}`, null, 'DELETE')
  }

  const { error: erroItens } = await db.from('pagamentos').update({ lote_id: null }).eq('lote_id', lote.id)
  if (erroItens) throw erroItens
  const { error: erroExcluir } = await db.from('lotes_pagamento').delete().eq('id', lote.id)
  if (erroExcluir) throw erroExcluir
  return false
}

// Se o inscrito pagou uma parcela avulsa, o pagamento integral pendente deixa de valer
async function cancelarIntegralPendente(inscId) {
  const { data: i } = await db.from('pagamentos').select('*').eq('inscrito_id', inscId).eq('tipo', 'integral').neq('status', 'pago').maybeSingle()
  if (i?.asaas_payment_id) {
    await cancelar(i).catch(() => {})
    await limpar(i.id)
  }
}

// Marca um pagamento como pago (usado pelo webhook, pela conferência no Asaas e pela baixa manual)
export async function confirmar(pagId, billingType, formaFixa) {
  const { data: pag } = await db.from('pagamentos').select('*').eq('id', pagId).maybeSingle()
  if (!pag) return
  if (['estornado', 'estorno_pendente'].includes(pag.status)) return
  if (pag.asaas_installment_id && !formaFixa && !(await parceladoPago(pag.asaas_installment_id))) return
  const forma = formaFixa ?? FORMAS[billingType] ?? null
  const agora = new Date().toISOString()
  if (pag.status !== 'pago') {
    const { error } = await db.from('pagamentos').update({ status: 'pago', pago_em: agora, forma, erro_pagamento: null, erro_em: null }).eq('id', pagId)
    if (error) throw error
  }
  if (pag.tipo === 'parcela') await cancelarIntegralPendente(pag.inscrito_id)

  if (pag.tipo === 'integral') { // quitou tudo: as parcelas ficam pagas
    const { data: pend } = await db.from('pagamentos').select('id, asaas_payment_id')
      .eq('inscrito_id', pag.inscrito_id).eq('tipo', 'parcela').neq('status', 'pago')
    for (const p of pend ?? []) if (p.asaas_payment_id) await asaas(`/payments/${p.asaas_payment_id}`, null, 'DELETE').catch(() => {})
    const { error } = await db.from('pagamentos').update({ status: 'pago', pago_em: agora, forma, ...LIMPA })
      .eq('inscrito_id', pag.inscrito_id).eq('tipo', 'parcela').neq('status', 'pago')
    if (error) throw error
    return
  }
  if (pag.tipo !== 'inscricao') return

  const { error: e2 } = await db.from('inscritos').update({ status: 'vaga_garantida' })
    .eq('id', pag.inscrito_id).neq('status', 'cancelado')
  if (e2) throw e2
  const { count } = await db.from('pagamentos').select('id', { count: 'exact', head: true })
    .eq('inscrito_id', pag.inscrito_id).eq('tipo', 'parcela')
  if (!count) {
    const { error: e3 } = await db.from('pagamentos').insert(parcelas(pag.inscrito_id, hoje()))
    if (e3) throw e3
  }
}

// ---------- Erros, devoluções e remoção de vaga ----------

// Mensagem amigável para erros do Asaas (o texto técnico fica só nos logs)
export function mensagemErro(e) {
  const t = String(e?.message ?? '')
  if (/cpf|cnpj/i.test(t)) return 'O CPF do cadastro não foi aceito pelo sistema de pagamentos. Peça a um administrador para corrigir o cadastro.'
  if (/phone|telefone/i.test(t)) return 'O telefone do cadastro não foi aceito pelo sistema de pagamentos. Peça a um administrador para corrigir o cadastro.'
  return 'Não foi possível gerar o pagamento. Tente de novo em instantes. Se o erro continuar, avise a organização.'
}

// Aplica uma alteração ao pagamento (ou a todas as parcelas de uma cobrança conjunta)
async function aplicar(id, dados) {
  const { data: lote } = await db.from('lotes_pagamento').select('id').eq('id', id).maybeSingle()
  const q = db.from('pagamentos').update(dados)
  const { data } = await (lote ? q.eq('lote_id', id) : q.eq('id', id)).select()
  return { lote: !!lote, linhas: data ?? [] }
}

// Pagamento recusado: a cobrança continua aberta para nova tentativa, mas o aviso aparece para o inscrito e para o painel
export const falhar = (id, motivo) => aplicar(id, { erro_pagamento: motivo, erro_em: new Date().toISOString() })

export const contestar = (id) =>
  aplicar(id, { status: 'contestado', erro_pagamento: 'Contestação de cartão (chargeback) recebida. A organização vai analisar.', erro_em: new Date().toISOString() })

export async function marcarEstorno(id, status, valor) {
  const extra = status === 'estornado' ? { estornado_em: new Date().toISOString() } : {}
  const { lote, linhas } = await aplicar(id, { status, ...extra, ...(valor != null ? { valor_estornado: valor } : {}) })
  if (lote && status === 'estornado') await db.from('lotes_pagamento').update({ status: 'estornado' }).eq('id', id)
  for (const p of linhas) {
    if (p.tipo === 'integral') { // devolveu o integral: as parcelas pagas por ele também
      await db.from('pagamentos').update({ status, ...extra }).eq('inscrito_id', p.inscrito_id).eq('tipo', 'parcela').eq('status', 'pago')
    }
  }
}

// Remove a vaga: cancela o que está em aberto (inclusive no Asaas) e marca a inscrição como cancelada.
// O que já foi pago só volta para o inscrito pela devolução.
export async function removerVaga(inscId, motivo) {
  const { data: abertos } = await db.from('pagamentos').select('*').eq('inscrito_id', inscId).in('status', ['pendente', 'atrasado'])
  for (const p of abertos ?? []) if (p.asaas_payment_id) await cancelar(p).catch(() => {})
  const { data: lotes } = await db.from('lotes_pagamento').select('*').eq('inscrito_id', inscId).eq('status', 'pendente')
  for (const l of lotes ?? []) if (l.asaas_payment_id) await asaas(`/payments/${l.asaas_payment_id}`, null, 'DELETE').catch(() => {})
  await db.from('lotes_pagamento').delete().eq('inscrito_id', inscId).eq('status', 'pendente')
  await db.from('pagamentos').update({ status: 'cancelado', lote_id: null, ...LIMPA }).eq('inscrito_id', inscId).in('status', ['pendente', 'atrasado'])
  const { error } = await db.from('inscritos').update({ status: 'cancelado', motivo_cancelamento: motivo, cancelado_em: new Date().toISOString() }).eq('id', inscId)
  if (error) throw error
}

// Registra quem fez cada ação administrativa (não bloqueia a ação se o registro falhar)
export async function registrarAcao(user, acao, dados = {}) {
  const { error } = await db.from('auditoria').insert({
    admin_id: user.id, admin_email: user.email, acao,
    inscrito_id: dados.inscrito_id ?? null, pagamento_id: dados.pagamento_id ?? null, detalhes: dados.detalhes ?? null,
  })
  if (error) console.error('auditoria', error)
}

// Trava curta (15 s) para não gerar duas cobranças ao mesmo tempo (clique duplo, duas abas abertas)
export async function travar(ids) {
  const limite = new Date(Date.now() - 15000).toISOString()
  const { data, error } = await db.from('pagamentos').update({ gerando_em: new Date().toISOString() })
    .in('id', ids).or(`gerando_em.is.null,gerando_em.lt.${limite}`).select('id')
  if (error) {
    if (['42703', 'PGRST204'].includes(error.code)) return true // coluna ainda não criada: segue sem a trava
    throw error
  }
  if ((data?.length ?? 0) !== ids.length) { await soltar((data ?? []).map((r) => r.id)); return false }
  return true
}
export async function soltar(ids) {
  if (ids.length) await db.from('pagamentos').update({ gerando_em: null }).in('id', ids)
}
