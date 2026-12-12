import { db, asaas, hoje, usuarioDoToken, confirmar, jaPago, cancelar, limpar, cancelarLote, mensagemErro } from './_comum.js'
import { ROTULOS, ASAAS_TIPO, VALOR_INSCRICAO, VALOR_PARCELAS, cobrar } from '../src/taxas.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  try {
    const user = await usuarioDoToken(req)
    if (!user) return res.status(401).json({ erro: 'Faça login novamente.' })
    const { pagamento_id, pagamento_ids, forma, plano } = req.body ?? {}
    const idsLote = [...new Set(Array.isArray(pagamento_ids) ? pagamento_ids.filter((id) => typeof id === 'string') : [])]
    const n = Math.max(1, Math.min(12, parseInt(req.body?.n) || 1)) // parcelas no cartão (1 = à vista)
    if (!ROTULOS[forma] || (n > 1 && (forma !== 'cartao' || plano !== 'integral')) || (idsLote.length && (idsLote.length < 2 || pagamento_id || plano)))
      return res.status(400).json({ erro: 'Escolha uma forma de pagamento válida.' })

    const { data: insc } = await db.from('inscritos').select('*').eq('id', user.id).maybeSingle()
    if (!insc || insc.status === 'cancelado') return res.status(403).json({ erro: 'Inscrição não encontrada.' })
    if (!insc.pode_pagar) return res.status(403).json({ erro: 'Aguarde a liberação de um administrador.' })

    const tabela = () => db.from('pagamentos').select('*').eq('inscrito_id', user.id)

    // Quita todas as parcelas vencidas em uma única cobrança, sem perder o vínculo com cada parcela.
    if (idsLote.length) {
      if (insc.status !== 'vaga_garantida') return res.status(403).json({ erro: 'Pague a inscrição primeiro.' })
      const { data: escolhidas, error: erroEscolhidas } = await tabela().in('id', idsLote)
      const { data: todasAtrasadas, error: erroAtrasadas } = await tabela()
        .eq('tipo', 'parcela').in('status', ['pendente', 'atrasado']).lt('vencimento', hoje())
      if (erroEscolhidas) throw erroEscolhidas
      if (erroAtrasadas) throw erroAtrasadas
      const selecionouTodas = todasAtrasadas?.length === idsLote.length && todasAtrasadas.every((p) => idsLote.includes(p.id))
      const validas = escolhidas?.length === idsLote.length && escolhidas.every((p) =>
        p.tipo === 'parcela' && ['pendente', 'atrasado'].includes(p.status) && p.vencimento < hoje())
      if (!selecionouTodas || !validas) return res.status(400).json({ erro: 'Selecione todas as parcelas que estão em atraso.' })

      for (const loteId of new Set(escolhidas.map((p) => p.lote_id).filter(Boolean))) {
        if (await cancelarLote(loteId)) return res.status(400).json({ erro: 'As parcelas já foram confirmadas. Atualize a página.' })
      }
      for (const p of escolhidas) {
        if (!p.asaas_payment_id) continue
        const bt = await jaPago(p)
        if (bt) {
          await confirmar(p.id, bt)
          return res.status(400).json({ erro: 'Uma das parcelas já foi confirmada. Atualize a página.' })
        }
        await cancelar(p)
        await limpar(p.id)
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

      const { data: lote, error: erroLote } = await db.from('lotes_pagamento').insert({ inscrito_id: user.id }).select().single()
      if (erroLote) throw erroLote
      const { error: erroItens } = await db.from('pagamentos').update({ lote_id: lote.id, erro_pagamento: null, erro_em: null }).in('id', idsLote)
      if (erroItens) throw erroItens

      const valor = escolhidas.reduce((soma, p) => soma + Number(p.valor), 0)
      const { total, taxa } = cobrar(valor, forma)
      const cob = await asaas('/payments', {
        customer: cliente, billingType: ASAAS_TIPO[forma], dueDate: hoje(), value: total,
        description: `Retiro de Jovens 2027, quitação de ${escolhidas.length} parcelas atrasadas`,
        externalReference: lote.id,
      })
      const { error: erroCobranca } = await db.from('lotes_pagamento').update({
        asaas_payment_id: cob.id, link_pagamento: cob.invoiceUrl, forma_escolhida: forma, valor_cobrado: total, taxa,
      }).eq('id', lote.id)
      if (erroCobranca) throw erroCobranca
      return res.json({ url: cob.invoiceUrl })
    }

    // Qual cobrança pagar: integral (R$ 1.200 de uma vez), uma parcela informada ou a taxa de inscrição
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

    if (pag.tipo === 'integral') {
      const { data: parcelasEmLote } = await db.from('pagamentos').select('lote_id')
        .eq('inscrito_id', user.id).eq('tipo', 'parcela').not('lote_id', 'is', null)
      for (const loteId of new Set((parcelasEmLote ?? []).map((p) => p.lote_id))) {
        if (await cancelarLote(loteId)) return res.status(400).json({ erro: 'As parcelas já foram confirmadas. Atualize a página.' })
      }
    }
    if (pag.lote_id && await cancelarLote(pag.lote_id)) {
      return res.status(400).json({ erro: 'Esta cobrança já foi confirmada. Atualize a página.' })
    }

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
      erro_pagamento: null, erro_em: null,
    }).eq('id', pag.id)
    res.json({ url: cob.invoiceUrl })
  } catch (e) {
    console.error(e)
    res.status(500).json({ erro: mensagemErro(e) })
  }
}
