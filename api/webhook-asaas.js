import { db } from './_comum.js'

const FORMAS = { PIX: 'pix', BOLETO: 'boleto', CREDIT_CARD: 'cartao' }

// 11 parcelas: janeiro a novembro de 2027, todo dia 10 (10 de R$ 109,09 e a última de R$ 109,10)
const parcelas = (id) =>
  Array.from({ length: 11 }, (_, i) => ({
    inscrito_id: id, tipo: 'parcela', numero: i + 1,
    valor: i < 10 ? 109.09 : 109.1,
    vencimento: `2027-${String(i + 1).padStart(2, '0')}-10`,
  }))

export default async function handler(req, res) {
  if (req.headers['asaas-access-token'] !== process.env.ASAAS_WEBHOOK_TOKEN) return res.status(401).end()
  try {
    const { event, payment } = req.body ?? {}
    if (['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED'].includes(event) && payment?.externalReference) {
      const { data: pag } = await db.from('pagamentos')
        .update({ status: 'pago', pago_em: new Date().toISOString(), forma: FORMAS[payment.billingType] ?? null })
        .eq('id', payment.externalReference).select().maybeSingle()

      if (pag?.tipo === 'inscricao') {
        await db.from('inscritos').update({ status: 'vaga_garantida' }).eq('id', pag.inscrito_id)
        const { count } = await db.from('pagamentos').select('id', { count: 'exact', head: true })
          .eq('inscrito_id', pag.inscrito_id).eq('tipo', 'parcela')
        if (!count) await db.from('pagamentos').insert(parcelas(pag.inscrito_id))
      }
    }
    res.status(200).json({ ok: true })
  } catch (e) {
    console.error(e)
    res.status(500).end() // o Asaas tenta de novo
  }
}
