import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import Cadastro from './Cadastro.jsx'
import Politica from './Politica.jsx'
import Trilha from './Trilha.jsx'
import { autorizacaoAberta, AUTORIZACAO_ABRE_TEXTO } from './autorizacao.js'
import { useCliqueForaMenu } from './useFecharFora.js'
import Arquivo, { arquivoErro, enviarAutorizacao } from './Arquivo.jsx'
import { ROTULOS, VALOR_INSCRICAO, VALOR_PARCELAS, cobrar } from './taxas.js'

const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR')
const hoje = () => new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10)
const aberta = (p) => ['pendente', 'atrasado'].includes(p.status)
const rotuloStatus = (p) =>
  ({ pago: 'Pago', estornado: 'Devolvido', estorno_pendente: 'Devolução em andamento', cancelado: 'Cancelada', contestado: 'Em análise' })[p.status]
  ?? (p.vencimento && p.vencimento < hoje() ? 'Em atraso' : 'Pendente')
const botao = 'rounded-full bg-rosa px-4 py-2 font-bold text-white shadow-[0_4px_0_var(--color-ink)] disabled:opacity-60'

function Escolha({ valor, pagando, aoEscolher }) {
  return (
    <div data-menu className="mt-3 grid w-full gap-2">
      <p className="text-sm">Escolha como pagar. O valor de cada opção já inclui a taxa da forma de pagamento.</p>
      {Object.entries(ROTULOS).map(([forma, rotulo]) => (
        <button key={forma} disabled={pagando} onClick={() => aoEscolher(forma)}
          className="flex justify-between rounded-xl border-2 border-ink bg-white px-4 py-2 text-left font-bold text-ink disabled:opacity-60">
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
  const linha = 'flex justify-between rounded-xl border-2 border-ink bg-white px-4 py-2 text-left font-bold text-ink disabled:opacity-60'
  return (
    <div data-menu className="mt-3 grid gap-2">
      <p className="text-sm">O valor de cada opção já inclui a taxa da forma de pagamento.</p>
      {[['pix', 'Pix'], ['cartao', 'Cartão de crédito à vista']].map(([f, r]) => (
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

// Carrossel de cards: o inscrito escolhe o que quer fazer, sem tudo aparecer ao mesmo tempo
function Carrossel({ cards }) {
  const ref = useRef(null)
  const [i, setI] = useState(0)
  const ir = (k) => ref.current?.scrollTo({ left: k * ref.current.clientWidth, behavior: 'smooth' })
  const aoRolar = () => setI(Math.round(ref.current.scrollLeft / ref.current.clientWidth))
  const seta = 'grid h-9 w-9 place-items-center rounded-full border-2 border-ink bg-white font-bold disabled:opacity-40'
  return (
    <div className="mt-4" role="region" aria-roledescription="carrossel" aria-label="O que você quer fazer?">
      <div ref={ref} onScroll={aoRolar} className="flex snap-x snap-mandatory items-start overflow-x-auto [scrollbar-width:none]">
        {cards.map((c) => <div key={c.chave} className="w-full shrink-0 snap-center px-5 py-6">{c.conteudo}</div>)}
      </div>
      {cards.length > 1 && (
        <div className="flex items-center justify-center gap-3">
          <button aria-label="Card anterior" disabled={i === 0} onClick={() => ir(i - 1)} className={seta}>&larr;</button>
          {cards.map((c, k) => (
            <button key={c.chave} aria-label={c.titulo} aria-current={k === i} onClick={() => ir(k)}
              className={`h-3 rounded-full transition-all ${k === i ? 'w-8 bg-ink' : 'w-3 bg-ink/30'}`} />
          ))}
          <button aria-label="Próximo card" disabled={i === cards.length - 1} onClick={() => ir(i + 1)} className={seta}>&rarr;</button>
        </div>
      )}
      {cards.length > 1 && <p className="mt-2 text-center text-sm font-bold">{cards[i]?.titulo}</p>}
    </div>
  )
}

export default function Area({ sessao }) {
  const user = sessao.user
  const [insc, setInsc] = useState(undefined)
  const [pags, setPags] = useState([])
  const [abrir, setAbrir] = useState(null)
  const [pagando, setPagando] = useState(false)
  const emAndamento = useRef(false) // impede dois pedidos de pagamento ao mesmo tempo (clique duplo)
  const [msg, setMsg] = useState('')
  const [arqAut, setArqAut] = useState(null)
  const [enviando, setEnviando] = useState(false)

  useCliqueForaMenu(!!abrir, () => setAbrir(null)) // clicar fora das opções de pagamento fecha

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
    if (emAndamento.current) return
    emAndamento.current = true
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
    emAndamento.current = false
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
  const parcelas = pags.filter((p) => p.tipo === 'parcela')
  const semParcelaPaga = !parcelas.some((p) => p.status === 'pago')
  const proximaParcela = [...parcelas]
    .filter(aberta)
    .sort((a, b) => (a.vencimento ?? '').localeCompare(b.vencimento ?? ''))[0]
  const proximaEmAtraso = proximaParcela?.vencimento && proximaParcela.vencimento < hoje()
  const atrasadas = parcelas.filter((p) => aberta(p) && p.vencimento && p.vencimento < hoje())
  const valorAtrasadas = atrasadas.reduce((soma, p) => soma + Number(p.valor), 0)
  const riscoDePerderVaga = atrasadas.length >= 3
  const erroInscricao = pags.find((p) => p.tipo === 'inscricao')?.erro_pagamento

  const cards = []
  if (proximaParcela) {
    cards.push({
      chave: 'proxima',
      titulo: proximaEmAtraso ? 'Parcela em atraso' : 'Próxima parcela',
      conteudo: (
        <section className={`rounded-[2rem] border-2 border-ink bg-uva p-6 text-white ${proximaEmAtraso ? 'atraso-pulsa' : 'shadow-[6px_6px_0_var(--color-ink)]'}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-bold uppercase tracking-wide text-sol">Próxima parcela</p>
              <h2 className="mt-1 font-display text-3xl font-extrabold">Parcela {proximaParcela.numero}</h2>
            </div>
            {proximaEmAtraso && <span className="rounded-full bg-rosa px-3 py-1 text-sm font-bold">Em atraso</span>}
          </div>
          <p className="mt-4 font-display text-4xl font-extrabold">{brl(proximaParcela.valor)}</p>
          <p className="mt-1 text-white/90">{proximaEmAtraso ? 'Venceu' : 'Vence'} em {dia(proximaParcela.vencimento)}.</p>
          {atrasadas.length > 0 && (
            <p className="mt-3 rounded-xl bg-white/15 p-3 text-sm">
              {riscoDePerderVaga
                ? `Atenção: você tem ${atrasadas.length} parcelas em atraso e a sua vaga pode ser removida e oferecida a outra pessoa.`
                : `Você tem ${atrasadas.length} parcela${atrasadas.length === 1 ? '' : 's'} em atraso. Com 3 ou mais, a sua vaga pode ser removida.`}
            </p>
          )}
          {proximaParcela.erro_pagamento && <p role="alert" className="mt-3 rounded-xl bg-rosa p-3 text-sm font-bold">{proximaParcela.erro_pagamento}</p>}
          <button onClick={() => setAbrir(abrir === proximaParcela.id ? null : proximaParcela.id)} className="mt-5 rounded-full bg-sol px-5 py-3 font-bold text-ink shadow-[0_4px_0_var(--color-ink)]">
            Pagar parcela {proximaParcela.numero}
          </button>
          {abrir === proximaParcela.id && <Escolha valor={proximaParcela.valor} pagando={pagando} aoEscolher={(f) => pagar(proximaParcela.id, f)} />}
        </section>
      ),
    })
  }
  if (atrasadas.length >= 2) {
    cards.push({
      chave: 'atrasadas',
      titulo: 'Quitar as atrasadas juntas',
      conteudo: (
        <section className="rounded-[2rem] border-2 border-ink bg-sol p-6 shadow-[6px_6px_0_var(--color-ink)]">
          <h2 className="font-display text-2xl font-extrabold">Quitar parcelas em atraso juntas</h2>
          <p className="mt-2">Pague as {atrasadas.length} parcelas vencidas em uma única cobrança. Valor das parcelas: {brl(valorAtrasadas)}.</p>
          <button onClick={() => setAbrir(abrir === 'atrasadas' ? null : 'atrasadas')} className={`mt-4 ${botao}`}>Pagar {atrasadas.length} parcelas juntas</button>
          {abrir === 'atrasadas' && <Escolha valor={valorAtrasadas} pagando={pagando} aoEscolher={(f) => pagar(undefined, f, { pagamento_ids: atrasadas.map((p) => p.id) })} />}
        </section>
      ),
    })
  }
  if (semParcelaPaga && !integralPaga && parcelas.length > 0) {
    cards.push({
      chave: 'integral',
      titulo: 'Pagar tudo de uma vez',
      conteudo: (
        <section className="rounded-[2rem] border-2 border-ink bg-white p-6 shadow-[6px_6px_0_var(--color-ink)]">
          <h2 className="font-display text-2xl font-extrabold">Pagar tudo de uma vez ({brl(VALOR_PARCELAS)})</h2>
          <p className="mt-2 text-sm">Quita todas as parcelas de uma só vez, à vista ou parcelado no cartão de crédito.</p>
          <button onClick={() => setAbrir(abrir === 'integral' ? null : 'integral')} className={`mt-3 ${botao}`}>Ver opções</button>
          {abrir === 'integral' && <EscolhaIntegral pagando={pagando} aoEscolher={(f, n) => pagar(undefined, f, { plano: 'integral', n })} />}
        </section>
      ),
    })
  }

  return (
    <div className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-2xl">
        <h1 className="font-display text-4xl font-extrabold">Minha inscrição</h1>
        {insc === undefined ? (
          <p className="mt-6">Carregando...</p>
        ) : insc === null ? (
          <Cadastro user={user} aoSalvar={carregar} />
        ) : (
          <>
            {insc.status === 'cadastrado' && <Trilha atual={4} className="mt-6" />}
            <div data-menu className="mt-6 rounded-[2rem] border-2 border-ink bg-sol p-6">
              <p className="font-display text-2xl font-bold">Olá, {insc.nome.split(' ')[0]}!</p>
              {insc.status === 'cancelado' ? (
                <p className="mt-2">Sua inscrição foi cancelada{insc.motivo_cancelamento ? ` (${insc.motivo_cancelamento})` : ''}. Se precisar de ajuda, fale com a liderança.</p>
              ) : insc.status === 'vaga_garantida' ? (
                <p className="mt-2">Sua vaga está garantida. Abaixo estão as suas parcelas.</p>
              ) : !insc.pode_pagar ? (
                <p className="mt-2">Cadastro recebido. Aguarde a liberação de um administrador para pagar a inscrição.</p>
              ) : (
                <>
                  <p className="mt-2">Cadastro recebido. Falta pagar a taxa de inscrição de {brl(VALOR_INSCRICAO)} para garantir a sua vaga.</p>
                  <button onClick={() => setAbrir(abrir === 'inscricao' ? null : 'inscricao')} className={`mt-4 ${botao}`}>
                    Pagar inscrição
                  </button>
                  {abrir === 'inscricao' && <Escolha valor={VALOR_INSCRICAO} pagando={pagando} aoEscolher={(f) => pagar(undefined, f)} />}
                </>
              )}
              {erroInscricao && insc.status === 'cadastrado' && <p role="alert" className="mt-3 font-bold text-rosa">{erroInscricao}</p>}
              {msg && <p role="alert" className="mt-3 font-bold text-rosa">{msg}</p>}
            </div>
            {insc.menor_de_idade && insc.status !== 'cancelado' && (
              insc.autorizacao_arquivo ? (
                <p className="mt-4 rounded-2xl border-2 border-ink bg-turq p-4 font-bold">Autorização dos responsáveis enviada. Obrigado!</p>
              ) : autorizacaoAberta() ? (
                <section className="mt-4 rounded-[2rem] border-2 border-ink bg-white p-5 shadow-[6px_6px_0_var(--color-ink)]">
                  <h2 className="font-display text-xl font-bold">Falta a autorização dos responsáveis</h2>
                  <p className="mt-1 text-sm">Peça para o responsável assinar o documento de autorização entregue pela liderança e envie aqui a foto ou o PDF (PDF, JPG ou PNG, até 5 MB).</p>
                  <div className="mt-3 grid gap-3">
                    <Arquivo arquivo={arqAut} aoEscolher={setArqAut} />
                    <div><button onClick={enviarAut} disabled={enviando} className={botao}>{enviando ? 'Enviando...' : 'Enviar autorização'}</button></div>
                  </div>
                </section>
              ) : (
                <p className="mt-4 text-sm">A autorização assinada pelos seus responsáveis será pedida a partir de {AUTORIZACAO_ABRE_TEXTO}, aqui no site. Você não precisa fazer nada por enquanto.</p>
              )
            )}
            {insc.status === 'vaga_garantida' && (
              <>
              {integralPaga && (
                <div className="mt-6 rounded-[2rem] border-2 border-ink bg-turq p-5">
                  <p className="font-display text-xl font-bold">Pago completo de uma vez!</p>
                  <p className="mt-1">
                    Você pagou o valor total das parcelas{' '}
                    {integral.forma === 'cartao' ? `no cartão de crédito${integral.parcelas_cartao ? ` em ${integral.parcelas_cartao}x` : ' à vista'}` : integral.forma === 'pix' ? 'por Pix' : 'por boleto'}.
                    Todas as parcelas estão quitadas.
                  </p>
                </div>
              )}
              {!integralPaga && !proximaParcela && parcelas.length > 0 && (
                <div className="mt-6 rounded-[2rem] border-2 border-ink bg-turq p-5">
                  <p className="font-display text-xl font-bold">Parcelas quitadas!</p>
                  <p className="mt-1">Todas as parcelas foram pagas.</p>
                </div>
              )}
              {cards.length > 0 && <div data-menu><Carrossel cards={cards} /></div>}

              {parcelas.length > 0 && (
                <details className="mt-5 rounded-2xl border-2 border-ink bg-white p-4 open:bg-lilas">
                  <summary className="cursor-pointer font-display text-lg font-bold">Ver todas as parcelas ({parcelas.length})</summary>
                  <ul className="mt-4 grid gap-2 border-t-2 border-ink pt-3">
                    {parcelas.map((p) => (
                      <li key={p.id} data-menu className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span>
                          <b>Parcela {p.numero}</b> · {brl(p.valor)} · {p.vencimento && `vence em ${dia(p.vencimento)}`}
                          {p.status === 'pago' && `${p.valor_cobrado ? `. Pago: ${brl(p.valor_cobrado)} (com taxa)` : '. Pago'}${p.forma === 'dinheiro' ? ' em dinheiro' : ''}`}
                        </span>
                        <b className={p.status === 'pago' ? 'text-uva' : rotuloStatus(p) === 'Em atraso' ? 'text-rosa' : ''}>{rotuloStatus(p)}</b>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              </>
            )}
            <details className="mt-5 rounded-2xl border-2 border-ink bg-white p-4 open:bg-lilas">
              <summary className="cursor-pointer font-display text-lg font-bold">Precisa desistir ou tem dúvidas sobre devolução?</summary>
              <div className="mt-3 text-sm"><Politica /></div>
            </details>
          </>
        )}
      </div>
    </div>
  )
}
