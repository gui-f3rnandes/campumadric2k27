import { db, asaas, usuarioDoToken, confirmar } from './_comum.js'

// Confere direto no Asaas os pagamentos pendentes do inscrito (reserva caso o webhook atrase)
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  try {
    const user = await usuarioDoToken(req)
    if (!user) return res.status(401).json({ erro: 'Faça login novamente.' })
    const { data: pend } = await db.from('pagamentos').select('id, asaas_payment_id')
      .eq('inscrito_id', user.id).eq('status', 'pendente').not('asaas_payment_id', 'is', null)
    for (const p of pend ?? []) {
      const c = await asaas(`/payments/${p.asaas_payment_id}`)
      if (['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'].includes(c.status)) await confirmar(p.id, c.billingType)
    }
    res.json({ ok: true })
  } catch (e) {
    console.error(e)
    res.status(500).json({ erro: 'Não foi possível atualizar agora.' })
  }
}
