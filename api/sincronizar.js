import { db, asaas, usuarioDoToken, jaPago, confirmar, confirmarLote } from './_comum.js'

// Confere direto no Asaas os pagamentos pendentes do inscrito (reserva caso o webhook atrase)
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  try {
    const user = await usuarioDoToken(req)
    if (!user) return res.status(401).json({ erro: 'Faça login novamente.' })
    const { data: lotes } = await db.from('lotes_pagamento').select('id, asaas_payment_id')
      .eq('inscrito_id', user.id).eq('status', 'pendente').not('asaas_payment_id', 'is', null)
    for (const lote of lotes ?? []) {
      const cobranca = await asaas(`/payments/${lote.asaas_payment_id}`)
      if (['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'].includes(cobranca.status)) await confirmarLote(lote.id, cobranca.billingType)
    }

    const { data: pend } = await db.from('pagamentos').select('id, asaas_payment_id, asaas_installment_id')
      .eq('inscrito_id', user.id).eq('status', 'pendente').is('lote_id', null).not('asaas_payment_id', 'is', null)
    for (const p of pend ?? []) {
      const bt = await jaPago(p)
      if (bt) await confirmar(p.id, bt)
    }
    res.json({ ok: true })
  } catch (e) {
    console.error(e)
    res.status(500).json({ erro: 'Não foi possível atualizar agora.' })
  }
}
