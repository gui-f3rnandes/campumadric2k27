import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import Cadastro from './Cadastro.jsx'
import Arquivo, { arquivoErro, enviarAutorizacao } from './Arquivo.jsx'
import { ROTULOS, VALOR_INSCRICAO, VALOR_PARCELAS, cobrar } from './taxas.js'

const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR')
const botao = 'rounded-full bg-rosa px-4 py-2 font-bold text-white shadow-[0_4px_0_var(--color-ink)] disabled:opacity-60'

function Escolha({ valor, pagando, aoEscolher }) {
  return (
    <div className="mt-3 grid w-full gap-2">
      <p className="text-sm">Escolha como pagar. O valor de cada opção já inclui a taxa da forma de pagamento.</p>
      {Object.entries(ROTULOS).map(([forma, rotulo]) => (
        <button key={forma} disabled={pagando} onClick={() => aoEscolher(forma)}
          className="flex justify-between rounded-xl border-2 border-ink bg-white px-4 py-2 text-left font-bold disabled:opacity-60">
          <span>{rotulo}</span>
          <span>{brl(cobrar(valor, forma).total)}</span>
        </button>
      ))}
    </div>
  )
}

function EscolhaIntegral({ pagando, aoEscolher }) {
  const [n, setN] = useState(12)
  const { total } = cobrar(VALOR_PARCELAS, 'cartao', n)
  const linha = 'flex justify-between rounded-xl border-2 border-ink bg-white px-4 py-2 text-left font-bold disabled:opacity-60'
  return (
    <div className="mt-3 grid gap-2">
      <p className="text-sm">O valor de cada opção já inclui a taxa da forma de pagamento.</p>
      {[['pix', 'Pix'], ['boleto', 'Boleto'], ['cartao', 'Cartão de crédito à vista']].map(([f, r]) => (
        <button key={f} disabled={pagando} onClick={() => aoEscolher(f, 1)} className={linha}>
          <span>{r}</span><span>{brl(cobrar(VALOR_PARCELAS, f).total)}</span>
        </button>
      ))}
      <div className="rounded-xl border-2 border-ink bg-white p-3">
        <label className="font-bold">
          Cartão de crédito parcelado em{' '}
          <select value={n} onChange={(e) => setN(+e.target.value)} className="rounded-lg border-2 border-ink px-2 py-1">
            {Array.from({ length: 11 }, (_, i) => i + 2).map((k) => <option key={k} value={k}>{k}x</option>)}
          </select>
        </label>
        <p className="mt-2 text-sm">{n}x de cerca de {brl(total / n)} (total de {brl(total)})</p>
        <button disabled={pagando} onClick={() => aoEscolher('cartao', n)} className="mt-2 rounded-full bg-rosa px-4 py-2 font-bold text-white shadow-[0_4px_0_var(--color-ink)] disabled:opacity-60">
          Pagar em {n}x no cartão
        </button>
      </div>
    </div>
  )
}

export default function Area({ sessao, sair, voltar, abrirAdmin, papel }) {
  const user = sessao.user
  const [insc, setInsc] = useState(undefined)
  const [pags, setPags] = useState([])
  const [abrir, setAbrir] = useState(null)
  const [pagando, setPagando] = useState(false)
  const [msg, setMsg] = useState('')
  const [arqAut, setArqAut] = useState(null)
  const [enviando, setEnviando] = useState(false)

  const carregar = async () => {
    await fetch('/api/sincronizar', { method: 'POST', headers: { Authorization: `Bearer ${sessao.access_token}` } }).catch(() => {})
    const { data } = await supabase.from('inscritos').select('*').eq('id', user.id).maybeSingle()
    setInsc(data)
    if (data) {
      const r = await supabase.from('pagamentos').select('*').eq('inscrito_id', user.id).order('tipo').order('numero')
      setPags(r.data ?? [])
    }
  }
  useEffect(() => {
    carregar()
    window.addEventListener('focus', carregar) // ao voltar da página de pagamento, atualiza
    return () => window.removeEventListener('focus', carregar)
  }, [])

  async function pagar(pagamento_id, forma, extra = {}) {
    setPagando(true)
    setMsg('')
    try {
      const r = await fetch('/api/pagar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessao.access_token}` },
        body: JSON.stringify({ pagamento_id, forma, ...extra }),
      })
      const j = await r.json()
      if (j.url) {
        setAbrir(null)
        if (!window.open(j.url, '_blank')) window.location.href = j.url // se o navegador bloquear a nova aba
        carregar()
      } else setMsg(j.erro ?? 'Erro ao gerar o pagamento.')
    } catch {
      setMsg('Erro de conexão. Tente de novo.')
    }
    setPagando(false)
  }

  async function enviarAut() {
    const e = !arqAut ? 'Escolha o arquivo da autorização.' : arquivoErro(arqAut)
    if (e) return setMsg(e)
    setEnviando(true)
    setMsg('')
    try {
      const caminho = await enviarAutorizacao(user.id, arqAut)
      const { error } = await supabase.from('inscritos').update({ autorizacao_arquivo: caminho }).eq('id', user.id)
      if (error) throw error
      setArqAut(null)
      await carregar()
    } catch (er) {
      setMsg('Não foi possível enviar: ' + er.message)
    }
    setEnviando(false)
  }

  const integral = pags.find((p) => p.tipo === 'integral')
  const integralPaga = integral?.status === 'pago'
  const semParcelaPaga = !pags.some((p) => p.tipo === 'parcela' && p.status === 'pago')

  return (
    <div className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-2xl">
        <div className="flex flex-wrap justify-between gap-3 font-bold">
          <button onClick={voltar} className="underline">Voltar ao site</button>
          {papel && <button onClick={abrirAdmin} className="underline">Painel dos administradores</button>}
          <button onClick={sair} className="underline">Sair</button>
        </div>
        <h1 className="mt-6 font-display text-4xl font-extrabold">Minha inscrição</h1>
        {insc === undefined ? (
          <p className="mt-6">Carregando...</p>
        ) : insc === null ? (
          <Cadastro user={user} aoSalvar={carregar} />
        ) : (
          <>
            <div className="mt-6 rounded-[2rem] border-2 border-ink bg-sol p-6">
              <p className="font-display text-2xl font-bold">Olá, {insc.nome.split(' ')[0]}!</p>
              {insc.status === 'vaga_garantida' ? (
                <p className="mt-2">Sua vaga está garantida. Abaixo estão as suas parcelas.</p>
              ) : !insc.pode_pagar ? (
                insc.autorizacao_arquivo ? (
                  <p className="mt-2">Cadastro recebido e autorização enviada. Aguarde a liberação de um administrador para pagar a inscrição.</p>
                ) : (
                  <div className="mt-2 grid gap-3">
                    <p>Cadastro recebido. Como você é menor de idade, falta enviar a <b>autorização assinada pelos seus responsáveis</b>. Depois que um administrador conferir, o botão de pagamento aparece aqui.</p>
                    <Arquivo arquivo={arqAut} aoEscolher={setArqAut} />
                    <div><button onClick={enviarAut} disabled={enviando} className={botao}>{enviando ? 'Enviando...' : 'Enviar autorização'}</button></div>
                  </div>
                )
              ) : (
                <>
                  <p className="mt-2">Cadastro recebido. Falta pagar a taxa de inscrição de {brl(VALOR_INSCRICAO)} para garantir a sua vaga.</p>
                  <button onClick={() => setAbrir(abrir === 'inscricao' ? null : 'inscricao')} className={`mt-4 ${botao}`}>
                    Pagar inscrição
                  </button>
                  {abrir === 'inscricao' && <Escolha valor={VALOR_INSCRICAO} pagando={pagando} aoEscolher={(f) => pagar(undefined, f)} />}
                </>
              )}
              {msg && <p role="alert" className="mt-3 font-bold text-rosa">{msg}</p>}
            </div>
            {insc.status === 'vaga_garantida' && (
              <>
              {integralPaga ? (
                <div className="mt-6 rounded-[2rem] border-2 border-ink bg-turq p-5">
                  <p className="font-display text-xl font-bold">Pago completo de uma vez!</p>
                  <p className="mt-1">
                    Você pagou o valor total das parcelas{' '}
                    {integral.forma === 'cartao' ? `no cartão de crédito${integral.parcelas_cartao ? ` em ${integral.parcelas_cartao}x` : ' à vista'}` : integral.forma === 'pix' ? 'por Pix' : 'por boleto'}.
                    Todas as parcelas estão quitadas.
                  </p>
                </div>
              ) : semParcelaPaga && (
                <div className="mt-6 rounded-[2rem] border-2 border-ink bg-white p-5">
                  <p className="font-display text-xl font-bold">Pagar tudo de uma vez ({brl(VALOR_PARCELAS)})</p>
                  <p className="text-sm">Quita as 11 parcelas de uma só vez, à vista ou parcelado no cartão de crédito.</p>
                  <button onClick={() => setAbrir(abrir === 'integral' ? null : 'integral')} className={`mt-3 ${botao}`}>Ver opções</button>
                  {abrir === 'integral' && <EscolhaIntegral pagando={pagando} aoEscolher={(f, n) => pagar(undefined, f, { plano: 'integral', n })} />}
                </div>
              )}
              <ul className="mt-6 grid gap-3">
                {pags.filter((p) => p.tipo !== 'integral').map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-ink bg-white px-4 py-3">
                    <span>
                      <b>{p.tipo === 'inscricao' ? 'Inscrição' : `Parcela ${p.numero}`}</b>
                      <br />
                      <small>
                        {brl(p.valor)}{p.tipo === 'parcela' && ` com vencimento em ${dia(p.vencimento)}`}
                        {p.status === 'pago' && p.valor_cobrado && `. Pago: ${brl(p.valor_cobrado)} (com taxa)`}
                        {p.status === 'pago' && p.forma === 'dinheiro' && '. Pago em dinheiro'}
                      </small>
                    </span>
                    {p.status === 'pago' ? (
                      <b className="text-uva">Pago</b>
                    ) : (
                      <button onClick={() => setAbrir(abrir === p.id ? null : p.id)} className={botao}>Pagar</button>
                    )}
                    {abrir === p.id && <Escolha valor={p.valor} pagando={pagando} aoEscolher={(f) => pagar(p.id, f)} />}
                  </li>
                ))}
              </ul>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
