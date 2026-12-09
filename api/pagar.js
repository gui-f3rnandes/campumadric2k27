import { db, asaas, hoje, usuarioDoToken, confirmar } from './_comum.js'
import { ROTULOS, ASAAS_TIPO, VALOR_INSCRICAO, cobrar } from '../src/taxas.js'

const CONFIRMADOS = ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH']

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  try {
    const user = await usuarioDoToken(req)
    if (!user) return res.status(401).json({ erro: 'Faça login novamente.' })
    const { pagamento_id, forma } = req.body ?? {}
    if (!ROTULOS[forma]) return res.status(400).json({ erro: 'Escolha uma forma de pagamento.' })

    const { data: insc } = await db.from('inscritos').select('*').eq('id', user.id).maybeSingle()
    if (!insc || insc.status === 'cancelado') return res.status(403).json({ erro: 'Inscrição não encontrada.' })
    if (!insc.pode_pagar) return res.status(403).json({ erro: 'Aguarde a liberação de um administrador.' })

    // Qual cobrança pagar: a informada (parcela) ou a taxa de inscrição
    let pag
    if (pagamento_id) {
      pag = (await db.from('pagamentos').select('*').eq('id', pagamento_id).eq('inscrito_id', user.id).maybeSingle()).data
    } else {
      pag = (await db.from('pagamentos').select('*').eq('inscrito_id', user.id).eq('tipo', 'inscricao').maybeSingle()).data
      if (!pag) {
        pag = (await db.from('pagamentos').insert({ inscrito_id: user.id, tipo: 'inscricao', valor: VALOR_INSCRICAO, vencimento: hoje(3) }).select().single()).data
      }
    }
    if (!pag || pag.status === 'pago') return res.status(400).json({ erro: 'Não há nada a pagar aqui.' })
    if (pag.tipo === 'parcela' && insc.status !== 'vaga_garantida') return res.status(403).json({ erro: 'Pague a inscrição primeiro.' })

    // Já existe cobrança: reaproveita se for a mesma forma; se mudou, cancela a anterior (a menos que já tenha sido paga)
    if (pag.asaas_payment_id) {
      if (pag.forma_escolhida === forma && pag.link_pagamento) return res.json({ url: pag.link_pagamento })
      const antiga = await asaas(`/payments/${pag.asaas_payment_id}`)
      if (CONFIRMADOS.includes(antiga.status)) {
        await confirmar(pag.id, antiga.billingType)
        return res.status(400).json({ erro: 'Este pagamento já foi confirmado.' })
      }
      await asaas(`/payments/${pag.asaas_payment_id}`, null, 'DELETE')
      await db.from('pagamentos').update({ asaas_payment_id: null, link_pagamento: null, forma_escolhida: null }).eq('id', pag.id)
    }

    let cliente = insc.asaas_customer_id
    if (!cliente) {
      const c = await asaas('/customers', {
        name: insc.nome, cpfCnpj: insc.cpf, email: insc.email,
        mobilePhone: insc.telefone.replace(/\D/g, ''), externalReference: insc.id,
      })
      cliente = c.id
      await db.from('inscritos').update({ asaas_customer_id: cliente }).eq('id', insc.id)
    }

    // O inscrito paga a taxa do Asaas: o valor cobrado já inclui a taxa da forma escolhida
    const { total, taxa } = cobrar(pag.valor, forma)
    const cob = await asaas('/payments', {
      customer: cliente,
      billingType: ASAAS_TIPO[forma],
      value: total,
      dueDate: pag.vencimento > hoje() ? pag.vencimento : hoje(),
      description: pag.tipo === 'inscricao' ? 'Inscrição no Retiro de Jovens 2027' : `Retiro de Jovens 2027, parcela ${pag.numero} de 11`,
      externalReference: pag.id,
    })
    await db.from('pagamentos').update({
      asaas_payment_id: cob.id, link_pagamento: cob.invoiceUrl, forma_escolhida: forma, valor_cobrado: total, taxa,
    }).eq('id', pag.id)
    res.json({ url: cob.invoiceUrl })
  } catch (e) {
    console.error(e)
    res.status(500).json({ erro: 'Não foi possível gerar o pagamento. Tente de novo em instantes.' })
  }
}
