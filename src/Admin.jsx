import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { RETIRO } from './App.jsx'
import Cadastros, { MODELO } from './Cadastros.jsx'
import Historico from './Historico.jsx'
import { VALOR_INSCRICAO } from './taxas.js'
import { Icone, BotaoIcone } from './Icones.jsx'
import { autorizacaoAberta } from './autorizacao.js'
import { useCliqueFora } from './useFecharFora.js'

const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-BR') : '')
const hoje = () => new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10)
const normalizar = (texto = '') => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const primeiroNome = (n = '') => n.trim().split(/\s+/)[0]
const ABERTA = ['pendente', 'atrasado']
const MOTIVOS = ['Desistência', 'Inadimplência', 'Outro']
const STATUS = {
  pago: 'Pago', pendente: 'Pendente', atrasado: 'Em atraso', cancelado: 'Cancelada',
  estorno_pendente: 'Devolução em andamento', estornado: 'Devolvido', contestado: 'Contestado (chargeback)',
}
const ROTULO = { cadastrado: 'Cadastrado', vaga_garantida: 'Vaga garantida', cancelado: 'Vaga removida' }
const botao = 'rounded-full border-2 border-ink px-3 py-1 font-bold'
const campoCls = 'rounded-lg border-2 border-ink bg-white px-2 py-1'
const pop = 'absolute right-3 top-14 z-10 w-80 max-w-[85vw] rounded-xl border-2 border-ink bg-white p-3 text-sm shadow-[4px_4px_0_var(--color-ink)]'
const linhaZap = 'mt-1 flex items-center gap-2 rounded-lg border-2 border-ink px-2 py-1.5 font-bold hover:bg-sol'

// Valor sugerido na devolução: o valor da parcela, sem a taxa. No dia do pagamento o Asaas só aceita
// devolver o total pago, então nesse caso a sugestão é o total (com a taxa).
const diaBR = (iso) => new Date(new Date(iso).getTime() - 3 * 36e5).toISOString().slice(0, 10)
const valorPadrao = (p) => (p.valor_cobrado == null || (p.pago_em && diaBR(p.pago_em) < hoje()) ? p.valor : p.valor_cobrado)
const modeloAutorizacao = () => { try { return localStorage.getItem('modeloZap') || MODELO } catch { return MODELO } }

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

const linkZap = (tel, texto) => `https://wa.me/55${tel}?text=${encodeURIComponent(texto)}`
function textoAutorizacao(i, para) {
  const dest = para === 'responsavel' ? primeiroNome(i.responsavel_nome) || 'responsável' : primeiroNome(i.nome)
  return modeloAutorizacao().replaceAll('{destinatario}', dest).replaceAll('{nome}', primeiroNome(i.nome)).replaceAll('{link}', location.origin)
}
function textoAtraso(i, atrasadas, para) {
  const dest = para === 'responsavel' ? primeiroNome(i.responsavel_nome) || 'responsável' : primeiroNome(i.nome)
  const itens = atrasadas.map((p) => `${p.tipo === 'inscricao' ? 'inscrição' : `parcela ${p.numero}`} (${brl(p.valor)}, venceu em ${dia(p.vencimento)})`).join('; ')
  const total = atrasadas.reduce((t, p) => t + Number(p.valor), 0)
  return `Olá, ${dest}! Aqui é da organização do Retiro de Jovens 2027. A inscrição de ${primeiroNome(i.nome)} tem ${atrasadas.length === 1 ? '1 pagamento em atraso' : `${atrasadas.length} pagamentos em atraso`}: ${itens}. Total: ${brl(total)}. Para pagar, acesse a área de inscrição: ${location.origin}. Se já pagou, pode desconsiderar esta mensagem.`
}

// Um inscrito: nome, situação e ícones. O resto abre em caixinhas que fecham ao clicar fora (ou com Esc).
function Cartao({ i, meus, atrasadas, quit, devolvido, contatos, papel, chamar, baixa, baixaInscricao, verDoc, registrar }) {
  const ref = useRef(null)
  const [painel, setPainel] = useState(null) // 'parcelas' | 'zap' | 'remover'
  const [form, setForm] = useState({ motivo: MOTIVOS[0], detalhe: '', erro: '', enviando: false })
  const [dev, setDev] = useState(null) // devolução aberta dentro das parcelas
  const alternar = (nome) => setPainel(painel === nome ? null : nome)

  useCliqueFora(ref, !!painel, () => {
    if (form.enviando || dev?.enviando) return
    if (dev?.motivo.trim() || (painel === 'remover' && form.detalhe.trim())) return // não perde o que foi digitado
    setPainel(null)
    setDev(null)
  })

  const atrasos = atrasadas.length
  const problemas = meus.filter((p) => p.erro_pagamento).length
  const semDoc = autorizacaoAberta() && i.menor_de_idade && !i.autorizacao_arquivo
  const cobrancas = contatos.filter((c) => c.inscrito_id === i.id && c.tipo === 'parcela').sort((a, b) => b.criado_em.localeCompare(a.criado_em))
  const cancelado = i.status === 'cancelado'
  const temCobranca = !cancelado && (atrasos > 0 || semDoc)
  const linha = [
    ROTULO[i.status] + (cancelado && i.motivo_cancelamento ? ` (${i.motivo_cancelamento})` : ''),
    i.menor_de_idade ? (!i.pode_pagar ? 'menor aguardando liberação' : i.autorizacao_arquivo ? 'menor, autorização enviada' : semDoc ? 'menor sem autorização enviada' : 'menor de idade') : null,
    quit ? `quitou tudo de uma vez (${quit.forma}${quit.parcelas_cartao ? ` em ${quit.parcelas_cartao}x` : ''})` : null,
    devolvido ? 'pagamento integral devolvido' : null,
  ].filter(Boolean).join(', ')

  async function confirmarRemocao() {
    setForm((f) => ({ ...f, enviando: true, erro: '' }))
    const r = await chamar('/api/remover-vaga', { id: i.id, motivo: form.detalhe ? `${form.motivo}: ${form.detalhe}` : form.motivo })
    if (r.ok) setPainel(null)
    else setForm((f) => ({ ...f, enviando: false, erro: r.erro }))
  }
  async function confirmarDevolucao(p) {
    setDev((d) => ({ ...d, enviando: true, erro: '' }))
    const r = await chamar('/api/estornar', { pagamento_id: p.id, valor: Number(dev.valor), motivo: dev.motivo, remover_vaga: dev.remover, manual: !!dev.manual })
    if (r.ok) setDev(null)
    else setDev((d) => ({ ...d, enviando: false, erro: r.erro, semCobranca: r.codigo === 'sem_cobranca' || d.semCobranca }))
  }
  const campoDev = (k) => (e) => setDev({ ...dev, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  return (
    <li ref={ref} className={`relative rounded-xl border-2 border-ink px-4 py-3 ${cancelado ? 'bg-ink/10' : 'bg-white'}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold">
            {i.nome}
            {atrasos > 0 && <span className="rounded-full bg-rosa px-2 py-0.5 text-[11px] text-white">{atrasos} em atraso</span>}
            {problemas > 0 && <span className="rounded-full bg-sol px-2 py-0.5 text-[11px]">pagamento com problema</span>}
          </p>
          <p className="text-xs">{linha}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {meus.length > 0 && <BotaoIcone icone="lista" rotulo="Ver parcelas e pagamentos" badge={atrasos || null} ativo={painel === 'parcelas'} onClick={() => alternar('parcelas')} />}
          {!cancelado && i.status === 'cadastrado' && i.pode_pagar && <BotaoIcone icone="dinheiro" rotulo="Registrar o pagamento da inscrição em dinheiro" onClick={() => baixaInscricao(i)} />}
          {!i.pode_pagar && papel === 'admin' && <BotaoIcone icone="desbloquear" rotulo="Liberar o pagamento deste menor" onClick={() => chamar('/api/liberar', { id: i.id })} className="!bg-sol" />}
          {i.autorizacao_arquivo && <BotaoIcone icone="arquivo" rotulo="Abrir a autorização" onClick={() => verDoc(i.autorizacao_arquivo)} />}
          {temCobranca && <BotaoIcone icone="chat" rotulo="Cobrar por WhatsApp" ativo={painel === 'zap'} onClick={() => alternar('zap')} />}
          {!cancelado && papel === 'admin' && <BotaoIcone icone="usuarioX" rotulo="Remover a vaga" ativo={painel === 'remover'} onClick={() => alternar('remover')} />}
        </div>
      </div>

      {painel === 'zap' && (
        <div className={pop}>
          <p className="font-bold">Cobrar por WhatsApp</p>
          {atrasos > 0 && (
            <>
              <p className="mt-2 text-xs font-bold">Pagamento em atraso ({atrasos})</p>
              {i.telefone && <a href={linkZap(i.telefone, textoAtraso(i, atrasadas, 'jovem'))} onClick={() => { registrar(i, 'jovem', 'parcela'); setPainel(null) }} target="_blank" rel="noreferrer" className={linhaZap}><Icone nome="usuario" /> Jovem: {primeiroNome(i.nome)}</a>}
              {i.menor_de_idade && i.responsavel_telefone && <a href={linkZap(i.responsavel_telefone, textoAtraso(i, atrasadas, 'responsavel'))} onClick={() => { registrar(i, 'responsavel', 'parcela'); setPainel(null) }} target="_blank" rel="noreferrer" className={linhaZap}><Icone nome="usuarios" /> Responsável{i.responsavel_nome ? `: ${primeiroNome(i.responsavel_nome)}` : ''}</a>}
              <p className="mt-1 text-xs">{cobrancas.length ? `Cobrado ${cobrancas.length} vez${cobrancas.length > 1 ? 'es' : ''}. Último contato: ${new Date(cobrancas[0].criado_em).toLocaleDateString('pt-BR')}.` : 'Ainda não foi cobrado.'}</p>
            </>
          )}
          {semDoc && (
            <>
              <p className="mt-3 text-xs font-bold">Autorização que falta</p>
              <a href={linkZap(i.telefone, textoAutorizacao(i, 'jovem'))} onClick={() => { registrar(i, 'jovem', 'autorizacao'); setPainel(null) }} target="_blank" rel="noreferrer" className={linhaZap}><Icone nome="usuario" /> Jovem: {primeiroNome(i.nome)}</a>
              {i.responsavel_telefone && <a href={linkZap(i.responsavel_telefone, textoAutorizacao(i, 'responsavel'))} onClick={() => { registrar(i, 'responsavel', 'autorizacao'); setPainel(null) }} target="_blank" rel="noreferrer" className={linhaZap}><Icone nome="usuarios" /> Responsável{i.responsavel_nome ? `: ${primeiroNome(i.responsavel_nome)}` : ''}</a>}
            </>
          )}
        </div>
      )}

      {painel === 'remover' && (
        <div className={pop}>
          <p className="font-bold">Remover a vaga de {i.nome}?</p>
          <p className="mt-1 text-xs">As cobranças em aberto serão canceladas. O que já foi pago só volta pelo ícone de devolução, nas parcelas.</p>
          <select aria-label="Motivo" value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })} className={`mt-2 w-full ${campoCls}`}>
            {MOTIVOS.map((m) => <option key={m}>{m}</option>)}
          </select>
          <input aria-label="Detalhes" value={form.detalhe} onChange={(e) => setForm({ ...form, detalhe: e.target.value })} maxLength={150} placeholder="Detalhes (opcional)" className={`mt-2 w-full ${campoCls}`} />
          {form.erro && <p role="alert" className="mt-2 font-bold text-rosa">{form.erro}</p>}
          <div className="mt-2 flex gap-2">
            <button disabled={form.enviando} onClick={confirmarRemocao} className="rounded-full bg-rosa px-3 py-1 font-bold text-white disabled:opacity-60">{form.enviando ? 'Enviando...' : 'Confirmar remoção'}</button>
            <button onClick={() => setPainel(null)} className={botao}>Cancelar</button>
          </div>
        </div>
      )}

      {painel === 'parcelas' && (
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
                <span className="flex gap-1.5">
                  {ABERTA.includes(p.status) && <BotaoIcone icone="dinheiro" rotulo="Dar baixa: pagamento em dinheiro" onClick={() => baixa(p)} />}
                  {p.status === 'pago' && (
                    <BotaoIcone icone="desfazer" rotulo="Devolver este pagamento" ativo={dev?.id === p.id}
                      onClick={() => setDev(dev?.id === p.id ? null : { id: p.id, motivo: '', valor: String(valorPadrao(p)), remover: p.tipo === 'inscricao' })} />
                  )}
                </span>
                {dev?.id === p.id && (
                  <div className="grid w-full gap-2 rounded-xl bg-sol/40 p-3">
                    {p.lote_id ? <p className="font-bold">Esta parcela foi paga junto com outras. A devolução é da cobrança inteira.</p> : (
                      <>
                        <label className="grid gap-1">Valor a devolver (R$)
                          <input type="number" step="0.01" min="0.01" value={dev.valor} onChange={campoDev('valor')} className={campoCls} />
                        </label>
                        {p.valor_cobrado != null && Number(p.valor_cobrado) !== Number(p.valor) && (
                          <div className="grid gap-1 text-xs">
                            <div className="flex flex-wrap gap-2">
                              <button type="button" onClick={() => setDev({ ...dev, valor: String(p.valor_cobrado) })} className={botao}>Total pago ({brl(p.valor_cobrado)})</button>
                              <button type="button" onClick={() => setDev({ ...dev, valor: String(p.valor) })} className={botao}>Só a parcela ({brl(p.valor)})</button>
                            </div>
                            <p>O pagador pagou {brl(p.valor_cobrado)}, sendo {brl(Number(p.valor_cobrado) - Number(p.valor))} de taxa. Devolver o total devolve tudo ao pagador, e a igreja arca com a taxa, que o Asaas não devolve. Devolver só a parcela deixa a taxa com a igreja, mas o Asaas só aceita devolução parcial a partir do dia seguinte ao pagamento.</p>
                          </div>
                        )}
                      </>
                    )}
                    <label className="grid gap-1">Motivo
                      <input value={dev.motivo} onChange={campoDev('motivo')} maxLength={150} className={campoCls} />
                    </label>
                    {dev.semCobranca && (
                      <label className="flex gap-2 font-bold"><input type="checkbox" checked={!!dev.manual} onChange={campoDev('manual')} /> Registrar só aqui: vou devolver o dinheiro por fora do Asaas</label>
                    )}
                    {p.tipo === 'inscricao' && (
                      <label className="flex gap-2"><input type="checkbox" checked={dev.remover} onChange={campoDev('remover')} /> Remover a vaga também</label>
                    )}
                    <p className="text-xs">Pix e cartão voltam para o pagador (no cartão pode levar até 10 dias úteis para aparecer na fatura). Boleto depende de o pagador informar os dados bancários. As taxas do Asaas não são devolvidas à igreja. Pagamento em dinheiro: só registra a devolução.</p>
                    {dev.erro && <p role="alert" className="font-bold text-rosa">{dev.erro}</p>}
                    <div className="flex gap-2">
                      <button disabled={dev.enviando} onClick={() => confirmarDevolucao(p)} className="rounded-full bg-rosa px-3 py-1 font-bold text-white disabled:opacity-60">{dev.enviando ? 'Enviando...' : 'Confirmar devolução'}</button>
                      <button onClick={() => setDev(null)} className={botao}>Cancelar</button>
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
}

export default function Admin({ sessao, papel }) {
  const [insc, setInsc] = useState(null)
  const [pags, setPags] = useState([])
  const [contatos, setContatos] = useState([])
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState('todos')
  const [aba, setAba] = useState('inscritos')
  const [msg, setMsg] = useState('')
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

  // Devolve { ok, erro, codigo } para a caixinha que chamou decidir o que mostrar
  async function chamar(url, corpo) {
    setMsg('')
    try {
      const r = await fetch(url, { method: 'POST', headers: auth, body: JSON.stringify(corpo) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) {
        setMsg(j.erro ?? 'Erro.')
        return { ok: false, erro: j.erro ?? 'Erro.', codigo: j.codigo }
      }
      setMsg(j.aviso || 'Feito.')
      carregar()
      return { ok: true }
    } catch {
      setMsg('Erro de conexão. Tente de novo.')
      return { ok: false, erro: 'Erro de conexão. Tente de novo.' }
    }
  }
  async function registrar(i, destinatario, tipo) { // anota quem foi cobrado e quando
    setContatos((c) => [...c, { id: crypto.randomUUID(), inscrito_id: i.id, tipo, criado_em: new Date().toISOString() }])
    await supabase.from('contatos').insert({ inscrito_id: i.id, canal: 'whatsapp', destinatario, tipo })
  }
  async function verDoc(caminho) {
    const { data } = await supabase.storage.from('autorizacoes').createSignedUrl(caminho, 300)
    if (data) window.open(data.signedUrl, '_blank')
    else setMsg('Não foi possível abrir o documento.')
  }
  const baixaInscricao = (i) => confirm(`Registrar o pagamento da inscrição (${brl(VALOR_INSCRICAO)}) de ${i.nome} em dinheiro? Isso garante a vaga e gera as parcelas.`) && chamar('/api/baixa', { inscrito_id: i.id })
  const baixa = (p) => confirm(`Registrar o pagamento em dinheiro de ${brl(p.valor)}?`) && chamar('/api/baixa', { pagamento_id: p.id })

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

  const linhas = lista.map((i) => {
    const meus = pags.filter((p) => p.inscrito_id === i.id && p.tipo !== 'integral')
    const atrasadas = meus.filter((p) => ABERTA.includes(p.status) && p.vencimento && p.vencimento < hoje())
    const integrais = pags.filter((p) => p.inscrito_id === i.id && p.tipo === 'integral')
    return {
      i, meus, atrasadas,
      quit: integrais.find((p) => p.status === 'pago'),
      devolvido: integrais.some((p) => ['estornado', 'estorno_pendente'].includes(p.status)),
    }
  })
  const termo = normalizar(busca.trim())
  const FILTROS = [
    ['todos', 'Todos', () => true],
    ['atraso', 'Em atraso', (l) => l.i.status !== 'cancelado' && l.atrasadas.length > 0],
    ['liberar', 'Aguardando liberação', (l) => l.i.status !== 'cancelado' && !l.i.pode_pagar],
    ['garantida', 'Vaga garantida', (l) => l.i.status === 'vaga_garantida'],
    ['removidos', 'Vagas removidas', (l) => l.i.status === 'cancelado'],
  ]
  const filtroAtual = FILTROS.find((f) => f[0] === filtro)[2]
  const visiveis = linhas.filter((l) => filtroAtual(l) && (!termo || normalizar(`${l.i.nome} ${l.i.telefone}`).includes(termo)))

  return (
    <main className="px-5 py-8">
      <div className="mx-auto max-w-3xl">
        <h1 className="font-display text-4xl font-extrabold">Painel dos administradores</h1>
        {papel === 'admin' && (
          <div role="tablist" aria-label="Seções do painel" className="mt-4 flex flex-wrap gap-2">
            {[['inscritos', 'Inscritos e pagamentos'], ['cadastros', 'Cadastros'], ['historico', 'Histórico']].map(([k, t]) => (
              <button key={k} role="tab" aria-selected={aba === k} onClick={() => setAba(k)}
                className={`rounded-full border-2 border-ink px-4 py-1.5 font-bold ${aba === k ? 'bg-ink text-white' : 'bg-white'}`}>{t}</button>
            ))}
          </div>
        )}
        {msg && <p role="alert" className="sticky top-16 z-20 mt-3 rounded-xl border-2 border-ink bg-white p-3 font-bold shadow-[4px_4px_0_var(--color-ink)]">{msg}</p>}
        {aba === 'historico' && papel === 'admin' ? <Historico /> : aba === 'cadastros' && papel === 'admin' ? <Cadastros sessao={sessao} /> : insc === null ? <p className="mt-6">Carregando...</p> : (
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

            <div className="mt-6 relative max-w-sm">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"><Icone nome="lupa" tamanho={18} /></span>
              <input type="search" aria-label="Procurar inscrito" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou telefone"
                className="w-full rounded-full border-2 border-ink bg-white py-2 pl-10 pr-3" />
            </div>
            <div role="group" aria-label="Filtrar inscritos" className="mt-3 flex flex-wrap gap-2">
              {FILTROS.map(([k, t, fn]) => (
                <button key={k} aria-pressed={filtro === k} onClick={() => setFiltro(k)}
                  className={`rounded-full border-2 border-ink px-3 py-1 text-sm font-bold ${filtro === k ? 'bg-ink text-white' : 'bg-white hover:bg-sol'}`}>
                  {t} {linhas.filter(fn).length}
                </button>
              ))}
            </div>
            {insc.length === 0 && !msg && <p className="mt-6">Nenhum inscrito ainda.</p>}
            {insc.length > 0 && visiveis.length === 0 && <p className="mt-6">Nenhum inscrito encontrado.</p>}
            <ul className="mt-4 grid gap-2">
              {visiveis.map((l) => (
                <Cartao key={l.i.id} {...l} contatos={contatos} papel={papel} chamar={chamar} baixa={baixa} baixaInscricao={baixaInscricao} verDoc={verDoc} registrar={registrar} />
              ))}
            </ul>
          </>
        )}
      </div>
    </main>
  )
}
