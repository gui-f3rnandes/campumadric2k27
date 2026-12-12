import { db, asaas, usuarioDoToken, removerVaga, marcarEstorno, registrarAcao } from './_comum.js'

// Devolução de dinheiro (inscrição ou parcelas). Administradores e tesoureiro.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  try {
    const user = await usuarioDoToken(req)
    const { data: adm } = user ? await db.from('admins').select('papel').eq('user_id', user.id).maybeSingle() : { data: null }
    if (!adm) return res.status(403).json({ erro: 'Sem permissão.' })
    const motivo = String(req.body?.motivo ?? '').trim().slice(0, 200)
    if (!motivo) return res.status(400).json({ erro: 'Informe o motivo da devolução.' })

    const { data: pag } = await db.from('pagamentos').select('*').eq('id', req.body?.pagamento_id).maybeSingle()
    if (!pag || pag.status !== 'pago') return res.status(400).json({ erro: 'Só é possível devolver pagamentos que estão como pagos.' })

    // Cobrança conjunta: a devolução é da cobrança inteira, com todas as parcelas dela
    const { data: lote } = pag.lote_id ? await db.from('lotes_pagamento').select('*').eq('id', pag.lote_id).maybeSingle() : { data: null }
    const pago = Number(lote?.valor_cobrado ?? pag.valor_cobrado ?? pag.valor)
    const valor = lote ? pago : Math.round(Number(req.body?.valor ?? pago) * 100) / 100
    if (!(valor > 0) || valor > pago) return res.status(400).json({ erro: `O valor da devolução deve ser maior que zero e no máximo ${pago.toFixed(2).replace('.', ',')}.` })

    const idAsaas = lote ? lote.asaas_payment_id : pag.asaas_payment_id
    const registro = lote ? lote.id : pag.id
    let status = 'estornado'
    let emDinheiro = pag.forma === 'dinheiro'
    if (idAsaas && !pag.asaas_installment_id) { // recebimento marcado como "em dinheiro" no Asaas não tem estorno: desfaz-se a confirmação
      const c = await asaas(`/payments/${idAsaas}`)
      emDinheiro = c.billingType === 'RECEIVED_IN_CASH' || c.status === 'RECEIVED_IN_CASH'
    }
    if (idAsaas && emDinheiro) {
      await asaas(`/payments/${idAsaas}/undoReceivedInCash`, {})
      await asaas(`/payments/${idAsaas}`, null, 'DELETE').catch(() => {}) // a cobrança volta a ficar em aberto: remove para ninguém pagar de novo
    } else if (!emDinheiro) {
      if (!idAsaas && !req.body?.manual) {
        const { data: integral } = pag.tipo === 'parcela'
          ? await db.from('pagamentos').select('id').eq('inscrito_id', pag.inscrito_id).eq('tipo', 'integral').in('status', ['pago', 'estornado', 'estorno_pendente']).maybeSingle()
          : { data: null }
        return res.status(409).json(integral
          ? { erro: 'Esta parcela foi paga dentro do pagamento integral. Devolva pelo pagamento integral.' }
          : { codigo: 'sem_cobranca', erro: 'Este pagamento não tem mais uma cobrança do Asaas ligada a ele (por exemplo, se foi registrado manualmente), então o sistema não consegue pedir o estorno ao Asaas. Se você vai devolver o dinheiro por fora, marque a opção para registrar a devolução só aqui.' })
      }
      if (idAsaas) {
        const forma = lote?.forma_escolhida ?? pag.forma_escolhida ?? pag.forma
        if (forma === 'boleto') {
          await asaas(`/payments/${idAsaas}/bankSlip/refund`, {})
          status = 'estorno_pendente'
        } else if (pag.asaas_installment_id) {
          await asaas(`/installments/${pag.asaas_installment_id}/refund`, valor === pago ? {} : { value: valor })
        } else {
          await asaas(`/payments/${idAsaas}/refund`, { value: valor, description: motivo })
        }
      }
    }
    await marcarEstorno(registro, status, valor)
    await db.from('pagamentos').update({ motivo_estorno: motivo }).eq(lote ? 'lote_id' : 'id', registro)
    if (req.body?.remover_vaga) await removerVaga(pag.inscrito_id, `Devolução: ${motivo}`)
    await registrarAcao(user, 'devolucao', { inscrito_id: pag.inscrito_id, pagamento_id: pag.id, detalhes: { tipo: pag.tipo, numero: pag.numero, valor, status, motivo, remover_vaga: !!req.body?.remover_vaga, manual: !!req.body?.manual } })
    res.json({
      ok: true,
      aviso: status === 'estorno_pendente'
        ? 'Devolução de boleto iniciada: o pagador precisa informar os dados bancários pelo Asaas.'
        : emDinheiro ? (idAsaas ? 'Recebimento em dinheiro desfeito no Asaas (não houve movimentação de saldo).' : 'Devolução registrada. Lembre de devolver o dinheiro em mãos.') : !idAsaas ? 'Devolução registrada só no site. Lembre de devolver o dinheiro por fora do Asaas.' : '',
    })
  } catch (e) {
    console.error(e)
    if (/parcialmente no pr[oó]ximo dia/i.test(String(e.message))) {
      return res.status(400).json({ erro: 'O Asaas só aceita devolver uma parte do valor a partir do dia seguinte ao pagamento. Hoje, devolva o valor total pago, ou tente de novo amanhã.' })
    }
    res.status(500).json({
      erro: 'O Asaas não aceitou a devolução. Causas comuns: saldo insuficiente (as taxas da cobrança não são devolvidas), chave de API sem permissão de estorno ou prazo expirado. Detalhe: ' + String(e.message).slice(0, 200),
    })
  }
}
