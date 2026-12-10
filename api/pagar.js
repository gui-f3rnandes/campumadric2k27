import { db, asaas, hoje, usuarioDoToken, confirmar, jaPago, cancelar, limpar } from './_comum.js'
import { ROTULOS, ASAAS_TIPO, VALOR_INSCRICAO, VALOR_PARCELAS, cobrar } from '../src/taxas.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  try {
    const user = await usuarioDoToken(req)
    if (!user) return res.status(401).json({ erro: 'Faça login novamente.' })
    const { pagamento_id, forma, plano } = req.body ?? {}
    const n = Math.max(1, Math.min(12, parseInt(req.body?.n) || 1)) // parcelas no cartão (1 = à vista)
    if (!ROTULOS[forma] || (n > 1 && (forma !== 'cartao' || plano !== 'integral')))
      return res.status(400).json({ erro: 'Escolha uma forma de pagamento válida.' })

    const { data: insc } = await db.from('inscritos').select('*').eq('id', user.id).maybeSingle()
    if (!insc || insc.status === 'cancelado') return res.status(403).json({ erro: 'Inscrição não encontrada.' })
    if (!insc.pode_pagar) return res.status(403).json({ erro: 'Aguarde a liberação de um administrador.' })

    // Qual cobrança pagar: integral (R$ 1.200 de uma vez), uma parcela informada ou a taxa de inscrição
    const tabela = () => db.from('pagamentos').select('*').eq('inscrito_id', user.id)
    let pag
    if (plano === 'integral') {
      if (insc.status !== 'vaga_garantida') return res.status(403).json({ erro: 'Pague a inscrição primeiro.' })
      const { count } = await db.from('pagamentos').select('id', { count: 'exact', head: true })
        .eq('inscrito_id', user.id).eq('tipo', 'parcela').eq('status', 'pago')
      if (count) return res.status(400).json({ erro: 'Já existem parcelas pagas, então o pagamento integral não está mais disponível.' })
      pag = (await tabela().eq('tipo', 'integral').maybeSingle()).data
      if (!pag) pag = (await db.from('pagamentos').insert({ inscrito_id: user.id, tipo: 'integral', valor: VALOR_PARCELAS }).select().single()).data
    } else if (pagamento_id) {
      pag = (await tabela().eq('id', pagamento_id).maybeSingle()).data
    } else {
      pag = (await tabela().eq('tipo', 'inscricao').maybeSingle()).data
      if (!pag) pag = (await db.from('pagamentos').insert({ inscrito_id: user.id, tipo: 'inscricao', valor: VALOR_INSCRICAO, vencimento: hoje(3) }).select().single()).data
    }
    if (!pag || pag.status === 'pago' || pag.tipo === 'integral' !== (plano === 'integral'))
      return res.status(400).json({ erro: 'Não há nada a pagar aqui.' })
    if (pag.tipo === 'parcela' && insc.status !== 'vaga_garantida') return res.status(403).json({ erro: 'Pague a inscrição primeiro.' })

    // Já existe cobrança: reaproveita se for igual; se mudou, cancela a anterior (a menos que já tenha sido paga)
    if (pag.asaas_payment_id) {
      if (pag.forma_escolhida === forma && (pag.parcelas_cartao ?? 1) === n && pag.link_pagamento) return res.json({ url: pag.link_pagamento })
      const bt = await jaPago(pag)
      if (bt) {
        await confirmar(pag.id, bt)
        return res.status(400).json({ erro: 'Este pagamento já foi confirmado.' })
      }
      await cancelar(pag)
      await limpar(pag.id)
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
    const { total, taxa } = cobrar(pag.valor, forma, n)
    const base = {
      customer: cliente,
      billingType: ASAAS_TIPO[forma],
      dueDate: pag.tipo === 'integral' ? hoje(3) : pag.vencimento > hoje() ? pag.vencimento : hoje(),
      description: pag.tipo === 'inscricao' ? 'Inscrição no Retiro de Jovens 2027'
        : pag.tipo === 'integral' ? 'Retiro de Jovens 2027, pagamento integral das parcelas'
        : `Retiro de Jovens 2027, parcela ${pag.numero} de 11`,
      externalReference: pag.id,
    }
    const cob = await asaas('/payments', n > 1 ? { ...base, installmentCount: n, totalValue: total } : { ...base, value: total })
    await db.from('pagamentos').update({
      asaas_payment_id: cob.id, asaas_installment_id: cob.installment ?? null, link_pagamento: cob.invoiceUrl,
      forma_escolhida: forma, valor_cobrado: total, taxa, parcelas_cartao: n > 1 ? n : null,
    }).eq('id', pag.id)
    res.json({ url: cob.invoiceUrl })
  } catch (e) {
    console.error(e)
    res.status(500).json({ erro: 'Não foi possível gerar o pagamento. Tente de novo em instantes.' })
  }
}
