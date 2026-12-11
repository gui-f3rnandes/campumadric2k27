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

const FORMAS = { PIX: 'pix', BOLETO: 'boleto', CREDIT_CARD: 'cartao' }
const CONFIRMADOS = ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH']
const LIMPA = { asaas_payment_id: null, asaas_installment_id: null, link_pagamento: null, forma_escolhida: null, parcelas_cartao: null }
export const limpar = (id) => db.from('pagamentos').update(LIMPA).eq('id', id)

// 11 parcelas: janeiro a novembro de 2027, todo dia 10 (10 de R$ 109,09 e a última de R$ 109,10)
const parcelas = (id) =>
  Array.from({ length: 11 }, (_, i) => ({
    inscrito_id: id, tipo: 'parcela', numero: i + 1,
    valor: i < 10 ? 109.09 : 109.1,
    vencimento: `2027-${String(i + 1).padStart(2, '0')}-10`,
  }))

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
  if (pag.asaas_installment_id && !formaFixa && !(await parceladoPago(pag.asaas_installment_id))) return
  const forma = formaFixa ?? FORMAS[billingType] ?? null
  const agora = new Date().toISOString()
  if (pag.status !== 'pago') {
    const { error } = await db.from('pagamentos').update({ status: 'pago', pago_em: agora, forma }).eq('id', pagId)
    if (error) throw error
  }
  if (pag.tipo === 'parcela') await cancelarIntegralPendente(pag.inscrito_id)

  if (pag.tipo === 'integral') { // quitou tudo: as 11 parcelas ficam pagas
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
    const { error: e3 } = await db.from('pagamentos').insert(parcelas(pag.inscrito_id))
    if (e3) throw e3
  }
}
