import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { RETIRO } from './App.jsx'
import Cadastros from './Cadastros.jsx'

const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-BR') : '')
const hoje = () => new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10)
const normalizar = (texto = '') => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const ABERTA = ['pendente', 'atrasado']
const MOTIVOS = ['Desistência', 'Inadimplência', 'Outro']
const STATUS = {
  pago: 'Pago', pendente: 'Pendente', atrasado: 'Em atraso', cancelado: 'Cancelada',
  estorno_pendente: 'Devolução em andamento', estornado: 'Devolvido', contestado: 'Contestado (chargeback)',
}
const botao = 'rounded-full border-2 border-ink px-3 py-1 font-bold'
const campoCls = 'rounded-lg border-2 border-ink bg-white px-2 py-1'

// Valor sugerido na devolução: o valor da parcela, sem a taxa. No dia do pagamento o Asaas só aceita
// devolver o total pago, então nesse caso a sugestão é o total (com a taxa).
const diaBR = (iso) => new Date(new Date(iso).getTime() - 3 * 36e5).toISOString().slice(0, 10)
const valorPadrao = (p) => (p.valor_cobrado == null || (p.pago_em && diaBR(p.pago_em) < hoje()) ? p.valor : p.valor_cobrado)

// Busca todas as linhas, em páginas de 1000 (limite padrão do Supabase)
async function todas(tabela, colunas) {
  let tudo = [], de = 0
  for (;;) {
    const { data, error } = await supabase.from(tabela).select(colunas).order('id').range(de, de + 999)
    if (error) throw error
    tudo = tudo.concat(data)
    if (data.length < 1000) return tudo
    de += 1000
  }
}

const zap = (tel, nome) =>
  `https://wa.me/55${tel}?text=${encodeURIComponent(`Olá! Aqui é da organização do Retiro de Jovens 2027. Falta a autorização assinada pelo responsável de ${nome}. Pode enviar por aqui ou anexar na área de inscrição: ${location.origin}`)}`

export default function Admin({ sessao, papel }) {
  const [insc, setInsc] = useState(null)
  const [pags, setPags] = useState([])
  const [aberto, setAberto] = useState(null)
  const [busca, setBusca] = useState('')
  const [aba, setAba] = useState('inscritos')
  const [contatos, setContatos] = useState([])
  const [msg, setMsg] = useState('')
  const [painel, setPainel] = useState(null) // { tipo: 'remover' | 'devolver', id, motivo, detalhe, valor, remover }
  const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${sessao.access_token}` }

  const carregar = async () => {
    try {
      setInsc(await todas('inscritos', 'id, nome, telefone, status, menor_de_idade, pode_pagar, autorizacao_arquivo, responsavel_telefone, responsavel_nome, criado_em, motivo_cancelamento'))
      setPags(await todas('pagamentos', 'id, inscrito_id, tipo, numero, valor, vencimento, status, forma, valor_cobrado, parcelas_cartao, erro_pagamento, valor_estornado, motivo_estorno, lote_id, pago_em'))
      try { setContatos(await todas('contatos', 'id, inscrito_id, tipo, criado_em')) } catch { /* tabela ainda não criada */ }
    } catch (e) {
      setMsg('Erro ao carregar: ' + e.message)
      setInsc([])
    }
  }
  useEffect(() => { if (papel) carregar() }, [papel])

  // Clicar fora do cartão aberto (ou apertar Esc) fecha as parcelas e as caixinhas de remoção e devolução
  useEffect(() => {
    if (!aberto && !painel) return undefined
    const fechar = () => { setAberto(null); setPainel(null) }
    const clique = (e) => {
      if (painel?.enviando) return
      const card = e.target.closest('[data-card]')?.dataset.card
      if (card && (card === aberto || card === painel?.id)) return
      fechar()
    }
    const tecla = (e) => { if (e.key === 'Escape' && !painel?.enviando) fechar() }
    document.addEventListener('pointerdown', clique)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('pointerdown', clique); document.removeEventListener('keydown', tecla) }
  }, [aberto, painel])

  async function chamar(url, corpo) {
    setMsg('')
    setPainel((p) => p && { ...p, enviando: true, erro: '' })
    try {
      const r = await fetch(url, { method: 'POST', headers: auth, body: JSON.stringify(corpo) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) {
        const e = j.erro ?? 'Erro.'
        setMsg(e)
        setPainel((p) => p && { ...p, enviando: false, erro: e, semCobranca: j.codigo === 'sem_cobranca' || p.semCobranca })
      } else { setMsg(j.aviso || 'Feito.'); setPainel(null) }
    } catch {
      setMsg('Erro de conexão. Tente de novo.')
      setPainel((p) => p && { ...p, enviando: false, erro: 'Erro de conexão. Tente de novo.' })
    }
    carregar()
  }
  // Cobrança de parcelas em atraso por WhatsApp (a mensagem já vai pronta; o contato fica registrado)
  const primeiroNome = (n = '') => n.trim().split(/\s+/)[0]
  const zapParcela = (i, atrasadas, para) => {
    const tel = para === 'responsavel' ? i.responsavel_telefone : i.telefone
    const dest = para === 'responsavel' ? primeiroNome(i.responsavel_nome) || 'responsável' : primeiroNome(i.nome)
    const itens = atrasadas.map((p) => `${p.tipo === 'inscricao' ? 'inscrição' : `parcela ${p.numero}`} (${brl(p.valor)}, venceu em ${dia(p.vencimento)})`).join('; ')
    const total = atrasadas.reduce((t, p) => t + Number(p.valor), 0)
    const texto = `Olá, ${dest}! Aqui é da organização do Retiro de Jovens 2027. A inscrição de ${primeiroNome(i.nome)} tem ${atrasadas.length === 1 ? '1 pagamento em atraso' : `${atrasadas.length} pagamentos em atraso`}: ${itens}. Total: ${brl(total)}. Para pagar, acesse a área de inscrição: ${location.origin}. Se já pagou, pode desconsiderar esta mensagem.`
    return `https://wa.me/55${tel}?text=${encodeURIComponent(texto)}`
  }
  async function registrarCobranca(id, destinatario) {
    setContatos((c) => [...c, { id: crypto.randomUUID(), inscrito_id: id, tipo: 'parcela', criado_em: new Date().toISOString() }])
    await supabase.from('contatos').insert({ inscrito_id: id, canal: 'whatsapp', destinatario, tipo: 'parcela' })
  }
  async function verDoc(caminho) {
    const { data } = await supabase.storage.from('autorizacoes').createSignedUrl(caminho, 300)
    if (data) window.open(data.signedUrl, '_blank')
    else setMsg('Não foi possível abrir o documento.')
  }
  const baixa = (p) => confirm(`Registrar o pagamento em dinheiro de ${brl(p.valor)}?`) && chamar('/api/baixa', { pagamento_id: p.id })
  const campo = (k) => (e) => setPainel({ ...painel, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  if (papel === null) return <main className="px-5 py-8"><p className="mx-auto max-w-3xl">Carregando...</p></main>
  if (papel === false) return <main className="px-5 py-8"><p className="mx-auto max-w-3xl font-bold">Acesso restrito aos administradores.</p></main>

  const ativos = new Set((insc ?? []).filter((i) => i.status !== 'cancelado').map((i) => i.id))
  const dos = pags.filter((p) => ativos.has(p.inscrito_id) && p.tipo !== 'integral')
  const soma = (a) => a.reduce((s, p) => s + Number(p.valor), 0)
  const abertas = dos.filter((p) => ABERTA.includes(p.status))
  const emAtraso = abertas.filter((p) => p.vencimento && p.vencimento < hoje())
  const devolvido = pags.filter((p) => ['estornado', 'estorno_pendente'].includes(p.status)).reduce((s, p) => s + Number(p.valor_estornado ?? 0), 0)
  const resumo = [
    ['Recebido (líquido)', brl(soma(dos.filter((p) => p.status === 'pago')))],
    ['A receber', brl(soma(abertas) - soma(emAtraso))],
    ['Em atraso', brl(soma(emAtraso))],
    ['Devolvido', brl(devolvido)],
  ]
  const lista = insc ?? []
  const ocupadas = lista.filter((i) => i.status === 'vaga_garantida').length
  const aguardando = lista.filter((i) => i.status === 'cadastrado').length
  const removidos = lista.filter((i) => i.status === 'cancelado').length
  const restam = RETIRO.vagas - ocupadas
  const rotulo = { cadastrado: 'Cadastrado', vaga_garantida: 'Vaga garantida', cancelado: 'Vaga removida' }
  const termo = normalizar(busca.trim())
  const inscritosVisiveis = lista.filter((i) => !termo || normalizar(`${i.nome} ${i.telefone}`).includes(termo))

  return (
    <main className="px-5 py-8">
      <div className="mx-auto max-w-3xl">
        <h1 className="font-display text-4xl font-extrabold">Painel dos administradores</h1>
        {papel === 'admin' && (
          <div role="tablist" aria-label="Seções do painel" className="mt-4 flex flex-wrap gap-2">
            {[['inscritos', 'Inscritos e pagamentos'], ['cadastros', 'Cadastros']].map(([k, t]) => (
              <button key={k} role="tab" aria-selected={aba === k} onClick={() => setAba(k)}
                className={`rounded-full border-2 border-ink px-4 py-1.5 font-bold ${aba === k ? 'bg-ink text-white' : 'bg-white'}`}>{t}</button>
            ))}
          </div>
        )}
        {msg && <p role="alert" className="sticky top-16 z-20 mt-3 rounded-xl border-2 border-ink bg-white p-3 font-bold shadow-[4px_4px_0_var(--color-ink)]">{msg}</p>}
        {aba === 'cadastros' && papel === 'admin' ? <Cadastros sessao={sessao} /> : insc === null ? <p className="mt-6">Carregando...</p> : (
          <>
            <section className="mt-6 rounded-2xl border-2 border-ink bg-white p-4" aria-label="Controle de vagas">
              <p className="font-display text-2xl font-extrabold">{ocupadas} de {RETIRO.vagas} vagas preenchidas</p>
              <div className="mt-2 h-3 rounded-full bg-ink/15" role="progressbar" aria-valuemin={0} aria-valuemax={RETIRO.vagas} aria-valuenow={ocupadas}>
                <div className="h-3 rounded-full bg-rosa" style={{ width: `${Math.min(100, (ocupadas / RETIRO.vagas) * 100)}%` }} />
              </div>
              <p className="mt-2 text-sm">
                {restam >= 0 ? `${restam} vagas restantes` : `${-restam} acima do limite`}. {aguardando} aguardando o pagamento da inscrição. {removidos} vagas removidas.
                Só conta como vaga preenchida quem já pagou a inscrição.
              </p>
            </section>
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              {resumo.map(([t, v]) => (
                <div key={t} className="rounded-2xl border-2 border-ink bg-sol p-4">
                  <p className="text-sm font-bold">{t}</p>
                  <p className="font-display text-xl font-extrabold">{v}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-sm">{insc.length} cadastros. Os totais contam as cobranças já geradas, de inscritos que não tiveram a vaga removida.</p>
            {insc.length === 0 && !msg && <p className="mt-6">Nenhum inscrito ainda.</p>}
            <div className="mt-6 max-w-md">
              <label htmlFor="busca-inscrito" className="font-bold">Procurar inscrito</label>
              <input id="busca-inscrito" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou telefone"
                className="mt-1 w-full rounded-xl border-2 border-ink bg-white px-3 py-2" />
              {busca && <p className="mt-1 text-sm">{inscritosVisiveis.length} resultado{inscritosVisiveis.length === 1 ? '' : 's'}.</p>}
            </div>
            {insc.length > 0 && inscritosVisiveis.length === 0 && <p className="mt-6">Nenhum inscrito encontrado.</p>}
            <ul className="mt-6 grid gap-3">
              {inscritosVisiveis.map((i) => {
                const meus = pags.filter((p) => p.inscrito_id === i.id && p.tipo !== 'integral')
                const quit = pags.find((p) => p.inscrito_id === i.id && p.tipo === 'integral' && p.status === 'pago')
                const integralDevolvido = pags.find((p) => p.inscrito_id === i.id && p.tipo === 'integral' && ['estornado', 'estorno_pendente'].includes(p.status))
                const atrasadasLista = meus.filter((p) => ABERTA.includes(p.status) && p.vencimento && p.vencimento < hoje())
                const atrasos = atrasadasLista.length
                const cobrancas = contatos.filter((c) => c.inscrito_id === i.id && c.tipo === 'parcela').sort((a, b) => b.criado_em.localeCompare(a.criado_em))
                const problemas = meus.filter((p) => p.erro_pagamento).length
                return (
                  <li key={i.id} data-card={i.id} className={`rounded-xl border-2 border-ink px-4 py-3 ${i.status === 'cancelado' ? 'bg-ink/10' : 'bg-white'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span>
                        <b>{i.nome}</b>
                        <br />
                        <small>
                          {rotulo[i.status]}{i.status === 'cancelado' && i.motivo_cancelamento ? ` (${i.motivo_cancelamento})` : ''}
                          {i.menor_de_idade && (i.pode_pagar ? ', menor liberado' : i.autorizacao_arquivo ? ', menor aguardando liberação' : ', menor sem autorização enviada')}
                          {atrasos > 0 && `. ${atrasos} em atraso${atrasos >= 3 ? ' (regra de cancelamento atingida)' : ''}`}
                          {problemas > 0 && '. Pagamento com problema'}
                          {atrasos > 0 && cobrancas.length > 0 && `. Cobrado por WhatsApp ${cobrancas.length}x (último: ${new Date(cobrancas[0].criado_em).toLocaleDateString('pt-BR')})`}
                          {quit && `. Quitou tudo de uma vez (${quit.forma}${quit.parcelas_cartao ? ` em ${quit.parcelas_cartao}x` : ''})`}
                          {integralDevolvido && '. Pagamento integral devolvido'}
                        </small>
                      </span>
                      <span className="flex flex-wrap gap-2">
                        {meus.length > 0 && <button onClick={() => setAberto(aberto === i.id ? null : i.id)} className={botao}>Parcelas</button>}
                        {i.autorizacao_arquivo && <button onClick={() => verDoc(i.autorizacao_arquivo)} className={botao}>Ver autorização</button>}
                        {i.menor_de_idade && !i.autorizacao_arquivo && i.responsavel_telefone && <a href={zap(i.responsavel_telefone, i.nome)} target="_blank" rel="noreferrer" className={botao}>WhatsApp do responsável</a>}
                        {i.menor_de_idade && !i.autorizacao_arquivo && <a href={zap(i.telefone, i.nome)} target="_blank" rel="noreferrer" className={botao}>WhatsApp do jovem</a>}
                        {i.status !== 'cancelado' && atrasos > 0 && i.telefone && (
                          <a href={zapParcela(i, atrasadasLista, 'jovem')} onClick={() => registrarCobranca(i.id, 'jovem')} target="_blank" rel="noreferrer" className={botao}>Cobrar atraso no WhatsApp</a>
                        )}
                        {i.status !== 'cancelado' && atrasos > 0 && i.menor_de_idade && i.responsavel_telefone && (
                          <a href={zapParcela(i, atrasadasLista, 'responsavel')} onClick={() => registrarCobranca(i.id, 'responsavel')} target="_blank" rel="noreferrer" className={botao}>Cobrar atraso: responsável</a>
                        )}
                        {!i.pode_pagar && papel === 'admin' && <button onClick={() => chamar('/api/liberar', { id: i.id })} className="rounded-full bg-rosa px-3 py-1 font-bold text-white">Liberar</button>}
                        {i.status !== 'cancelado' && papel === 'admin' && (
                          <button onClick={() => setPainel({ tipo: 'remover', id: i.id, motivo: MOTIVOS[0], detalhe: '' })} className={botao}>Remover vaga</button>
                        )}
                      </span>
                    </div>
                    {painel?.tipo === 'remover' && painel.id === i.id && (
                      <div className="mt-3 grid gap-2 rounded-xl bg-sol/40 p-3 text-sm">
                        <p className="font-bold">Remover a vaga de {i.nome}? As cobranças em aberto serão canceladas. O que já foi pago só volta pelo botão Devolver.</p>
                        <select aria-label="Motivo" value={painel.motivo} onChange={campo('motivo')} className={campoCls}>
                          {MOTIVOS.map((m) => <option key={m}>{m}</option>)}
                        </select>
                        <input aria-label="Detalhes" value={painel.detalhe} onChange={campo('detalhe')} maxLength={150} placeholder="Detalhes (opcional)" className={campoCls} />
                        {painel.erro && <p role="alert" className="font-bold text-rosa">{painel.erro}</p>}
                        <div className="flex gap-2">
                          <button disabled={painel.enviando} onClick={() => chamar('/api/remover-vaga', { id: i.id, motivo: painel.detalhe ? `${painel.motivo}: ${painel.detalhe}` : painel.motivo })} className="rounded-full bg-rosa px-3 py-1 font-bold text-white disabled:opacity-60">{painel.enviando ? 'Enviando...' : 'Confirmar remoção'}</button>
                          <button onClick={() => setPainel(null)} className={botao}>Cancelar</button>
                        </div>
                      </div>
                    )}
                    {aberto === i.id && (
                      <ul className="mt-3 grid gap-2 border-t-2 border-ink pt-3">
                        {[...meus].sort((a, b) => (a.tipo === b.tipo ? a.numero - b.numero : a.tipo < b.tipo ? -1 : 1)).map((p) => {
                          const atrasada = ABERTA.includes(p.status) && p.vencimento && p.vencimento < hoje()
                          return (
                            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                              <span>
                                <b>{p.tipo === 'inscricao' ? 'Inscrição' : `Parcela ${p.numero}`}</b> {brl(p.valor)}
                                {p.vencimento && p.tipo === 'parcela' && `, vence em ${dia(p.vencimento)}`}
                                {p.status === 'pago' ? `. Pago${p.forma ? ` (${p.forma})` : ''}` : atrasada ? '. EM ATRASO' : `. ${STATUS[p.status] ?? p.status}`}
                                {p.valor_estornado != null && ` (${brl(p.valor_estornado)})`}
                                {p.motivo_estorno && `. Motivo: ${p.motivo_estorno}`}
                                {p.lote_id && p.status === 'pago' && '. Paga junto com outras parcelas'}
                                {p.erro_pagamento && <b className="block text-rosa">{p.erro_pagamento}</b>}
                              </span>
                              <span className="flex gap-2">
                                {ABERTA.includes(p.status) && <button onClick={() => baixa(p)} className={botao}>Dar baixa em dinheiro</button>}
                                {p.status === 'pago' && (
                                  <button onClick={() => setPainel({ tipo: 'devolver', id: p.id, motivo: '', valor: String(valorPadrao(p)), remover: p.tipo === 'inscricao' })} className={botao}>Devolver</button>
                                )}
                              </span>
                              {painel?.tipo === 'devolver' && painel.id === p.id && (
                                <div className="grid w-full gap-2 rounded-xl bg-sol/40 p-3">
                                  {p.lote_id
                                    ? <p className="font-bold">Esta parcela foi paga junto com outras. A devolução é da cobrança inteira.</p>
                                    : (
                                      <>
                                        <label className="grid gap-1">Valor a devolver (R$)
                                          <input type="number" step="0.01" min="0.01" value={painel.valor} onChange={campo('valor')} className={campoCls} />
                                        </label>
                                        {p.valor_cobrado != null && Number(p.valor_cobrado) !== Number(p.valor) && (
                                          <div className="grid gap-1 text-xs">
                                            <div className="flex flex-wrap gap-2">
                                              <button type="button" onClick={() => setPainel({ ...painel, valor: String(p.valor_cobrado) })} className={botao}>Total pago ({brl(p.valor_cobrado)})</button>
                                              <button type="button" onClick={() => setPainel({ ...painel, valor: String(p.valor) })} className={botao}>Só a parcela ({brl(p.valor)})</button>
                                            </div>
                                            <p>O pagador pagou {brl(p.valor_cobrado)}, sendo {brl(Number(p.valor_cobrado) - Number(p.valor))} de taxa. Devolver o total devolve tudo ao pagador, e a igreja arca com a taxa, que o Asaas não devolve. Devolver só a parcela deixa a taxa com a igreja, mas o Asaas só aceita devolução parcial a partir do dia seguinte ao pagamento.</p>
                                          </div>
                                        )}
                                      </>
                                    )}
                                  <label className="grid gap-1">Motivo
                                    <input value={painel.motivo} onChange={campo('motivo')} maxLength={150} className={campoCls} />
                                  </label>
                                  {painel.semCobranca && (
                                    <label className="flex gap-2 font-bold"><input type="checkbox" checked={!!painel.manual} onChange={campo('manual')} /> Registrar só aqui: vou devolver o dinheiro por fora do Asaas</label>
                                  )}
                                  {p.tipo === 'inscricao' && (
                                    <label className="flex gap-2"><input type="checkbox" checked={painel.remover} onChange={campo('remover')} /> Remover a vaga também</label>
                                  )}
                                  <p className="text-xs">Pix e cartão voltam para o pagador (no cartão pode levar até 10 dias úteis para aparecer na fatura). Boleto depende de o pagador informar os dados bancários. As taxas do Asaas não são devolvidas à igreja. Pagamento em dinheiro: só registra a devolução.</p>
                                  {painel.erro && <p role="alert" className="font-bold text-rosa">{painel.erro}</p>}
                                  <div className="flex gap-2">
                                    <button disabled={painel.enviando} onClick={() => chamar('/api/estornar', { pagamento_id: p.id, valor: Number(painel.valor), motivo: painel.motivo, remover_vaga: painel.remover, manual: !!painel.manual })} className="rounded-full bg-rosa px-3 py-1 font-bold text-white disabled:opacity-60">{painel.enviando ? 'Enviando...' : 'Confirmar devolução'}</button>
                                    <button onClick={() => setPainel(null)} className={botao}>Cancelar</button>
                                  </div>
                                </div>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>
    </main>
  )
}
