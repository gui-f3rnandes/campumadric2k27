import { confirmar } from './_comum.js'

export default async function handler(req, res) {
  if (req.headers['asaas-access-token'] !== process.env.ASAAS_WEBHOOK_TOKEN) return res.status(401).end()
  try {
    const { event, payment } = req.body ?? {}
    if (['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED'].includes(event) && payment?.externalReference) {
      await confirmar(payment.externalReference, payment.billingType)
    }
    res.status(200).json({ ok: true })
  } catch (e) {
    console.error(e)
    res.status(500).end() // o Asaas tenta de novo
  }
}
