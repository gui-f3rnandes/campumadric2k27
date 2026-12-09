import { db, asaas, hoje } from './_comum.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  try {
    const token = (req.headers.authorization ?? '').replace('Bearer ', '')
    const { data: auth } = await db.auth.getUser(token)
    const user = auth?.user
    if (!user) return res.status(401).json({ erro: 'Faça login novamente.' })

    const { data: insc } = await db.from('inscritos').select('*').eq('id', user.id).maybeSingle()
    if (!insc || insc.status === 'cancelado') return res.status(403).json({ erro: 'Inscrição não encontrada.' })
    if (!insc.pode_pagar) return res.status(403).json({ erro: 'Aguarde a liberação de um administrador.' })

    // Qual cobrança pagar: a informada (parcela) ou a taxa de inscrição
    const { pagamento_id } = req.body ?? {}
    let pag
    if (pagamento_id) {
      pag = (await db.from('pagamentos').select('*').eq('id', pagamento_id).eq('inscrito_id', user.id).maybeSingle()).data
    } else {
      pag = (await db.from('pagamentos').select('*').eq('inscrito_id', user.id).eq('tipo', 'inscricao').maybeSingle()).data
      if (!pag) {
        pag = (await db.from('pagamentos').insert({ inscrito_id: user.id, tipo: 'inscricao', valor: 50, vencimento: hoje(3) }).select().single()).data
      }
    }
    if (!pag || pag.status === 'pago') return res.status(400).json({ erro: 'Não há nada a pagar aqui.' })
    if (pag.tipo === 'parcela' && insc.status !== 'vaga_garantida') return res.status(403).json({ erro: 'Pague a inscrição primeiro.' })
    if (pag.link_pagamento) return res.json({ url: pag.link_pagamento }) // evita cobrança duplicada

    let cliente = insc.asaas_customer_id
    if (!cliente) {
      const c = await asaas('/customers', {
        name: insc.nome, cpfCnpj: insc.cpf, email: insc.email,
        mobilePhone: insc.telefone.replace(/\D/g, ''), externalReference: insc.id,
      })
      cliente = c.id
      await db.from('inscritos').update({ asaas_customer_id: cliente }).eq('id', insc.id)
    }

    const cob = await asaas('/payments', {
      customer: cliente,
      billingType: 'UNDEFINED', // o inscrito escolhe Pix, cartão ou boleto na página do Asaas
      value: Number(pag.valor),
      dueDate: pag.vencimento > hoje() ? pag.vencimento : hoje(),
      description: pag.tipo === 'inscricao' ? 'Inscrição no Retiro de Jovens 2027' : `Retiro de Jovens 2027, parcela ${pag.numero} de 11`,
      externalReference: pag.id,
    })
    await db.from('pagamentos').update({ asaas_payment_id: cob.id, link_pagamento: cob.invoiceUrl }).eq('id', pag.id)
    res.json({ url: cob.invoiceUrl })
  } catch (e) {
    console.error(e)
    res.status(500).json({ erro: 'Não foi possível gerar o pagamento. Tente de novo em instantes.' })
  }
}
