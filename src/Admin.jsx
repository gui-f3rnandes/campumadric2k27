import { useEffect, useState } from 'react'
import { supabase } from './supabase'

const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-BR') : '')
const hoje = () => new Date().toISOString().slice(0, 10)
const normalizar = (texto = '') => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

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

export default function Admin({ sessao, papel, voltar }) {
  const [insc, setInsc] = useState(null)
  const [pags, setPags] = useState([])
  const [aberto, setAberto] = useState(null)
  const [busca, setBusca] = useState('')
  const [msg, setMsg] = useState('')
  const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${sessao.access_token}` }

  const carregar = async () => {
    try {
      setInsc(await todas('inscritos', 'id, nome, telefone, status, menor_de_idade, pode_pagar, autorizacao_arquivo, responsavel_telefone, criado_em'))
      setPags(await todas('pagamentos', 'id, inscrito_id, tipo, numero, valor, vencimento, status, forma, valor_cobrado, parcelas_cartao'))
    } catch (e) {
      setMsg('Erro ao carregar: ' + e.message)
      setInsc([])
    }
  }
  useEffect(() => { carregar() }, [])

  async function chamar(url, corpo) {
    setMsg('')
    const r = await fetch(url, { method: 'POST', headers: auth, body: JSON.stringify(corpo) })
    if (!r.ok) setMsg((await r.json()).erro ?? 'Erro.')
    carregar()
  }
  async function verDoc(caminho) {
    const { data } = await supabase.storage.from('autorizacoes').createSignedUrl(caminho, 300)
    if (data) window.open(data.signedUrl, '_blank')
    else setMsg('Não foi possível abrir o documento.')
  }
  const baixa = (p) => confirm(`Registrar o pagamento em dinheiro de ${brl(p.valor)}?`) && chamar('/api/baixa', { pagamento_id: p.id })

  const ativos = new Set((insc ?? []).filter((i) => i.status !== 'cancelado').map((i) => i.id))
  const dos = pags.filter((p) => ativos.has(p.inscrito_id) && p.tipo !== 'integral')
  const soma = (a) => a.reduce((s, p) => s + Number(p.valor), 0)
  const abertas = dos.filter((p) => p.status !== 'pago')
  const emAtraso = abertas.filter((p) => p.vencimento && p.vencimento < hoje())
  const resumo = [
    ['Recebido (líquido)', brl(soma(dos.filter((p) => p.status === 'pago')))],
    ['A receber', brl(soma(abertas) - soma(emAtraso))],
    ['Em atraso', brl(soma(emAtraso))],
  ]
  const rotulo = { cadastrado: 'Cadastrado', vaga_garantida: 'Vaga garantida', cancelado: 'Cancelado' }
  const termo = normalizar(busca.trim())
  const inscritosVisiveis = (insc ?? []).filter((i) => !termo || normalizar(`${i.nome} ${i.telefone}`).includes(termo))

  return (
    <div className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-3xl">
        <button onClick={voltar} className="font-bold underline">Voltar ao site</button>
        <h1 className="mt-6 font-display text-4xl font-extrabold">Painel dos administradores</h1>
        {msg && <p role="alert" className="mt-3 font-bold text-rosa">{msg}</p>}
        {insc === null ? <p className="mt-6">Carregando...</p> : (
          <>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {resumo.map(([t, v]) => (
                <div key={t} className="rounded-2xl border-2 border-ink bg-sol p-4">
                  <p className="text-sm font-bold">{t}</p>
                  <p className="font-display text-2xl font-extrabold">{v}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-sm">{insc.length} inscritos. Os totais contam as cobranças já geradas, de inscritos que não foram cancelados.</p>
            {insc.length === 0 && !msg && <p className="mt-6">Nenhum inscrito ainda.</p>}
            <div className="mt-6 max-w-md">
              <label htmlFor="busca-inscrito" className="font-bold">Procurar inscrito</label>
              <input
                id="busca-inscrito"
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Nome ou telefone"
                className="mt-1 w-full rounded-xl border-2 border-ink bg-white px-3 py-2"
              />
              {busca && <p className="mt-1 text-sm">{inscritosVisiveis.length} resultado{inscritosVisiveis.length === 1 ? '' : 's'}.</p>}
            </div>
            {insc.length > 0 && inscritosVisiveis.length === 0 && <p className="mt-6">Nenhum inscrito encontrado.</p>}
            <ul className="mt-6 grid gap-3">
              {inscritosVisiveis.map((i) => {
                const meus = pags.filter((p) => p.inscrito_id === i.id && p.tipo !== 'integral')
                const quit = pags.find((p) => p.inscrito_id === i.id && p.tipo === 'integral' && p.status === 'pago')
                const atrasos = meus.filter((p) => p.status !== 'pago' && p.vencimento && p.vencimento < hoje()).length
                return (
                  <li key={i.id} className="rounded-xl border-2 border-ink bg-white px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span>
                        <b>{i.nome}</b>
                        <br />
                        <small>
                          {rotulo[i.status]}
                          {i.menor_de_idade && (i.pode_pagar ? ', menor liberado' : i.autorizacao_arquivo ? ', menor aguardando liberação' : ', menor sem autorização enviada')}
                          {atrasos > 0 && `. ${atrasos} em atraso${atrasos >= 3 ? ' (regra de cancelamento atingida)' : ''}`}
                          {quit && `. Quitou tudo de uma vez (${quit.forma}${quit.parcelas_cartao ? ` em ${quit.parcelas_cartao}x` : ''})`}
                        </small>
                      </span>
                      <span className="flex flex-wrap gap-2">
                        {meus.length > 0 && <button onClick={() => setAberto(aberto === i.id ? null : i.id)} className="rounded-full border-2 border-ink px-3 py-1 font-bold">Parcelas</button>}
                        {i.autorizacao_arquivo && <button onClick={() => verDoc(i.autorizacao_arquivo)} className="rounded-full border-2 border-ink px-3 py-1 font-bold">Ver autorização</button>}
                        {i.menor_de_idade && !i.autorizacao_arquivo && i.responsavel_telefone && <a href={zap(i.responsavel_telefone, i.nome)} target="_blank" rel="noreferrer" className="rounded-full border-2 border-ink px-3 py-1 font-bold">WhatsApp do responsável</a>}
                        {i.menor_de_idade && !i.autorizacao_arquivo && <a href={zap(i.telefone, i.nome)} target="_blank" rel="noreferrer" className="rounded-full border-2 border-ink px-3 py-1 font-bold">WhatsApp do jovem</a>}
                        {!i.pode_pagar && papel === 'admin' && <button onClick={() => chamar('/api/liberar', { id: i.id })} className="rounded-full bg-rosa px-3 py-1 font-bold text-white">Liberar</button>}
                      </span>
                    </div>
                    {aberto === i.id && (
                      <ul className="mt-3 grid gap-2 border-t-2 border-ink pt-3">
                        {meus.sort((a, b) => (a.tipo === b.tipo ? a.numero - b.numero : a.tipo < b.tipo ? -1 : 1)).map((p) => {
                          const atrasada = p.status !== 'pago' && p.vencimento && p.vencimento < hoje()
                          return (
                            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                              <span>
                                <b>{p.tipo === 'inscricao' ? 'Inscrição' : `Parcela ${p.numero}`}</b> {brl(p.valor)}
                                {p.vencimento && p.tipo === 'parcela' && `, vence em ${dia(p.vencimento)}`}
                                {p.status === 'pago' ? `. Pago${p.forma ? ` (${p.forma})` : ''}` : atrasada ? '. EM ATRASO' : '. Pendente'}
                              </span>
                              {p.status !== 'pago' && <button onClick={() => baixa(p)} className="rounded-full border-2 border-ink px-3 py-1 font-bold">Dar baixa em dinheiro</button>}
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
    </div>
  )
}
