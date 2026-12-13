import { db, asaas, hoje, usuarioDoToken, confirmar, jaPago, cancelar, limpar, cancelarLote, mensagemErro, travar, soltar } from './_comum.js'
import { ROTULOS, ASAAS_TIPO, VALOR_INSCRICAO, VALOR_PARCELAS, cobrar } from '../src/taxas.js'

// Situação da cobrança no Asaas: paga, aberta (ainda dá para pagar) ou outra (removida, estornada...)
async function situacao(pag) {
  if (pag.asaas_installment_id) return (await jaPago(pag)) ? { estado: 'paga', billingType: 'CREDIT_CARD' } : { estado: 'aberta' }
  const c = await asaas(`/payments/${pag.asaas_payment_id}`)
  if (['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'].includes(c.status)) return { estado: 'paga', billingType: c.billingType }
  return { estado: !c.deleted && ['PENDING', 'OVERDUE'].includes(c.status) ? 'aberta' : 'outra' }
}
const OCUPADO = 'Já estamos gerando este pagamento. Aguarde alguns segundos e tente de novo.'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  let travados = []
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
    const criar = async (linha) => { // se duas abas criarem ao mesmo tempo, o índice único barra a segunda e reaproveitamos a primeira
      const r = await db.from('pagamentos').insert(linha).select().single()
      if (r.error?.code === '23505') return (await tabela().eq('tipo', linha.tipo).maybeSingle()).data
      if (r.error) throw r.error
      return r.data
    }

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

      if (!(await travar(idsLote))) return res.status(409).json({ erro: OCUPADO })
      travados = idsLote
      const calculo = cobrar(escolhidas.reduce((soma, p) => soma + Number(p.valor), 0), forma)
      const lotesDosItens = new Set(escolhidas.map((p) => p.lote_id))
      const loteAtual = lotesDosItens.size === 1 ? [...lotesDosItens][0] : null
      if (loteAtual) {
        const { data: l } = await db.from('lotes_pagamento').select('*').eq('id', loteAtual).maybeSingle()
        const { count: qtd } = l ? await db.from('pagamentos').select('id', { count: 'exact', head: true }).eq('lote_id', l.id) : { count: 0 }
        if (l?.status === 'pendente' && l.asaas_payment_id && l.link_pagamento && qtd === idsLote.length) {
          const est = await situacao({ asaas_payment_id: l.asaas_payment_id })
          if (est.estado === 'aberta') {
            let aproveitar = true
            if (l.forma_escolhida !== forma || Number(l.valor_cobrado) !== calculo.total) { // mudou a forma: atualiza a mesma cobrança
              try {
                await asaas(`/payments/${l.asaas_payment_id}`, { billingType: ASAAS_TIPO[forma], value: calculo.total, dueDate: hoje() })
                await db.from('lotes_pagamento').update({ forma_escolhida: forma, valor_cobrado: calculo.total, taxa: calculo.taxa }).eq('id', l.id)
              } catch (e) { console.error('atualizar cobrança conjunta', e); aproveitar = false }
            }
            if (aproveitar) return res.json({ url: l.link_pagamento })
          }
        }
      }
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
      if (!pag) pag = await criar({ inscrito_id: user.id, tipo: 'integral', valor: VALOR_PARCELAS })
    } else if (pagamento_id) {
      pag = (await tabela().eq('id', pagamento_id).maybeSingle()).data
    } else {
      pag = (await tabela().eq('tipo', 'inscricao').maybeSingle()).data
      if (!pag) pag = await criar({ inscrito_id: user.id, tipo: 'inscricao', valor: VALOR_INSCRICAO, vencimento: hoje(3) })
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

    if (!(await travar([pag.id]))) return res.status(409).json({ erro: OCUPADO })
    travados = [pag.id]

    // O inscrito paga a taxa do Asaas: o valor cobrado já inclui a taxa da forma escolhida
    const { total, taxa } = cobrar(pag.valor, forma, n)
    const vencimento = pag.tipo === 'integral' ? hoje(3) : pag.vencimento > hoje() ? pag.vencimento : hoje()

    // Já existe cobrança para este pagamento: reaproveita o link e, se mudou a forma, atualiza a MESMA cobrança
    if (pag.asaas_payment_id) {
      const est = await situacao(pag)
      if (est.estado === 'paga') {
        await confirmar(pag.id, est.billingType)
        return res.status(400).json({ erro: 'Este pagamento já foi confirmado.' })
      }
      const igual = pag.forma_escolhida === forma && (pag.parcelas_cartao ?? 1) === n && Number(pag.valor_cobrado) === total && pag.link_pagamento
      if (est.estado === 'aberta' && igual) return res.json({ url: pag.link_pagamento })
      if (est.estado === 'aberta' && n === 1 && !pag.asaas_installment_id && pag.link_pagamento) {
        try {
          await asaas(`/payments/${pag.asaas_payment_id}`, { billingType: ASAAS_TIPO[forma], value: total, dueDate: vencimento })
          await db.from('pagamentos').update({ forma_escolhida: forma, valor_cobrado: total, taxa, parcelas_cartao: null, erro_pagamento: null, erro_em: null }).eq('id', pag.id)
          return res.json({ url: pag.link_pagamento })
        } catch (e) { console.error('atualizar cobrança', e) } // se o Asaas não aceitar a troca, cria uma nova
      }
      if (est.estado !== 'outra') await cancelar(pag)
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

    const base = {
      customer: cliente,
      billingType: ASAAS_TIPO[forma],
      dueDate: vencimento,
      description: pag.tipo === 'inscricao' ? 'Inscrição no Retiro de Jovens 2027'
        : pag.tipo === 'integral' ? 'Retiro de Jovens 2027, pagamento integral das parcelas'
        : `Retiro de Jovens 2027, parcela ${pag.numero}`,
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
  } finally {
    if (travados.length) await soltar(travados)
  }
}
