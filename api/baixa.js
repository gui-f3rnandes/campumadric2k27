import { db, asaas, hoje, usuarioDoToken, confirmar, cancelarLote, registrarAcao } from './_comum.js'
import { VALOR_INSCRICAO } from '../src/taxas.js'

const CONFIRMADOS = ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH']

// Baixa manual (dinheiro na igreja). Administradores e tesoureiro.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  try {
    const user = await usuarioDoToken(req)
    const { data: adm } = user ? await db.from('admins').select('papel').eq('user_id', user.id).maybeSingle() : { data: null }
    if (!adm) return res.status(403).json({ erro: 'Sem permissão.' })
    let pag
    if (req.body?.pagamento_id) {
      pag = (await db.from('pagamentos').select('*').eq('id', req.body.pagamento_id).maybeSingle()).data
    } else if (req.body?.inscrito_id) { // taxa de inscrição paga em dinheiro antes de o inscrito gerar a cobrança
      const { data: insc } = await db.from('inscritos').select('id, status, pode_pagar').eq('id', req.body.inscrito_id).maybeSingle()
      if (!insc || insc.status === 'cancelado') return res.status(400).json({ erro: 'Inscrição não encontrada ou removida.' })
      if (!insc.pode_pagar) return res.status(403).json({ erro: 'Libere o menor de idade antes de registrar o pagamento.' })
      pag = (await db.from('pagamentos').select('*').eq('inscrito_id', insc.id).eq('tipo', 'inscricao').maybeSingle()).data
      if (!pag) pag = (await db.from('pagamentos').insert({ inscrito_id: insc.id, tipo: 'inscricao', valor: VALOR_INSCRICAO, vencimento: hoje(3) }).select().single()).data
    }
    if (!pag || pag.status === 'pago') return res.status(400).json({ erro: 'Pagamento não encontrado ou já pago.' })
    if (pag.lote_id && await cancelarLote(pag.lote_id)) {
      return res.status(400).json({ erro: 'A cobrança conjunta já tinha sido paga. Os status foram atualizados.' })
    }
    if (pag.asaas_payment_id) { // cancela a cobrança pendente no Asaas, para não pagarem duas vezes
      const c = await asaas(`/payments/${pag.asaas_payment_id}`)
      if (CONFIRMADOS.includes(c.status)) {
        await confirmar(pag.id, c.billingType)
        return res.status(400).json({ erro: 'O Asaas já tinha recebido este pagamento. O status foi atualizado.' })
      }
      await asaas(`/payments/${pag.asaas_payment_id}`, null, 'DELETE')
      await db.from('pagamentos').update({ asaas_payment_id: null, link_pagamento: null, forma_escolhida: null }).eq('id', pag.id)
    }
    await confirmar(pag.id, null, 'dinheiro')
    await registrarAcao(user, pag.tipo === 'inscricao' ? 'baixa_inscricao' : 'baixa_parcela', { inscrito_id: pag.inscrito_id, pagamento_id: pag.id, detalhes: { tipo: pag.tipo, numero: pag.numero, valor: pag.valor } })
    res.json({ ok: true })
  } catch (e) {
    console.error(e)
    res.status(500).json({ erro: 'Não foi possível registrar a baixa.' })
  }
}
