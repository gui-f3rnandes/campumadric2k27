import { db, confirmar, confirmarLote, falhar, contestar, marcarEstorno } from './_comum.js'

const RECUSAS = {
  PAYMENT_CREDIT_CARD_CAPTURE_REFUSED: 'O pagamento no cartão foi recusado. Confira os dados, use outro cartão ou escolha outra forma de pagamento.',
  PAYMENT_REPROVED_BY_RISK_ANALYSIS: 'O pagamento no cartão não foi aprovado pela análise de segurança. Tente outro cartão ou pague por Pix.',
}

async function resolverId(payment) {
  if (payment.externalReference) return payment.externalReference
  if (payment.installment) return (await db.from('pagamentos').select('id').eq('asaas_installment_id', payment.installment).maybeSingle()).data?.id
  return null
}

export default async function handler(req, res) {
  if (req.headers['asaas-access-token'] !== process.env.ASAAS_WEBHOOK_TOKEN) return res.status(401).end()
  try {
    const { event, payment } = req.body ?? {}
    const id = payment ? await resolverId(payment) : null
    if (id) {
      if (['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED'].includes(event)) {
        const { data: lote } = await db.from('lotes_pagamento').select('id').eq('id', id).maybeSingle()
        if (lote) await confirmarLote(lote.id, payment.billingType)
        else await confirmar(id, payment.billingType)
      } else if (RECUSAS[event]) await falhar(id, RECUSAS[event])
      else if (event === 'PAYMENT_REFUND_IN_PROGRESS') await marcarEstorno(id, 'estorno_pendente')
      else if (event === 'PAYMENT_REFUNDED') await marcarEstorno(id, 'estornado')
      else if (event === 'PAYMENT_CHARGEBACK_REQUESTED') await contestar(id)
    }
    res.status(200).json({ ok: true })
  } catch (e) {
    console.error(e)
    res.status(500).end() // o Asaas tenta de novo
  }
}
