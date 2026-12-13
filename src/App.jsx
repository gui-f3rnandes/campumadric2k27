import { useEffect, useRef, useState } from 'react'
import Trilha from './Trilha.jsx'
import { VALOR_INSCRICAO } from './taxas.js'
import { AUTORIZACAO_ABRE_TEXTO } from './autorizacao.js'

// Tudo que muda no site fica neste bloco. Edite à vontade.
export const RETIRO = {
  nome: 'Retiro de Jovens 2027',
  tema: 'Tema em breve', // troque quando o tema for definido
  inicio: '2027-11-12T08:00:00-03:00',
  datas: '12 a 15 de novembro de 2027',
  local: 'Acampamento Jardim Regado',
  vagas: 150,
  valor: 'R$ 1.200',
  parcelas: 11,
}

const PALAVRAS = ['Louvor', 'Amizade', 'Palavra', 'Alegria', 'Fé', 'Comunhão']

const INFO = [
  ['Quando', RETIRO.datas, 'bg-rosa text-white', '-rotate-2'],
  ['Onde', RETIRO.local, 'bg-sol text-ink', 'rotate-1'],
  ['Vagas', `${RETIRO.vagas} jovens`, 'bg-turq text-ink', '-rotate-1'],
  ['Investimento', `${RETIRO.valor} em até ${RETIRO.parcelas}x`, 'bg-uva text-white', 'rotate-2'],
]

const DIAS = [
  ['Sex 12', 'Chegada, acolhimento e noite de abertura'],
  ['Sáb 13', 'Palavra de manhã, atividades à tarde e louvor à noite'],
  ['Dom 14', 'Culto de celebração e momentos em grupo'],
  ['Seg 15', 'Encerramento e volta para casa'],
]

const PASSOS = [
  ['Entre com o Google', `Crie sua conta e complete o cadastro. Para menores de idade, a autorização assinada pelos responsáveis é enviada aqui no site a partir de ${AUTORIZACAO_ABRE_TEXTO}.`],
  ['Escolha como pagar', 'Pix, cartão ou presencialmente na igreja. Você acompanha o que já pagou e o que falta.'],
  ['Pague até o dia 10', 'Não há juros por atraso. Com três parcelas atrasadas, a inscrição é cancelada e a vaga passa para outra pessoa.'],
]

const FAQ = [
  ['Posso pagar em dinheiro?', 'Pode. Fale com o tesoureiro na igreja e ele registra o seu pagamento no sistema.'],
  ['Menores de idade podem ir?', `Podem. É só informar um responsável no cadastro. A autorização assinada por ele é enviada aqui no site a partir de ${AUTORIZACAO_ABRE_TEXTO}, dois meses antes do retiro.`],
]

function Reveal({ children, className = '' }) {
  const ref = useRef(null)
  const [on, setOn] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setOn(true), { threshold: 0.15 })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [])
  return <div ref={ref} className={`reveal ${on ? 'in' : ''} ${className}`}>{children}</div>
}

function Countdown() {
  const falta = () => Math.max(0, Math.floor((new Date(RETIRO.inicio) - Date.now()) / 1000))
  const [s, setS] = useState(falta)
  useEffect(() => {
    const id = setInterval(() => setS(falta()), 1000)
    return () => clearInterval(id)
  }, [])
  const itens = [['dias', Math.floor(s / 86400)], ['horas', Math.floor(s / 3600) % 24], ['min', Math.floor(s / 60) % 60], ['seg', s % 60]]
  return (
    <div className="flex gap-3 sm:gap-4" role="timer" aria-label="Contagem regressiva para o retiro">
      {itens.map(([l, v]) => (
        <div key={l} className="min-w-[4.5rem] rounded-2xl bg-white px-4 py-3 text-center text-ink shadow-[0_6px_0_rgba(27,16,53,.35)]">
          <div className="font-display text-3xl font-extrabold tabular-nums sm:text-4xl">{String(v).padStart(2, '0')}</div>
          <div className="text-xs">{l}</div>
        </div>
      ))}
    </div>
  )
}

function Secao({ titulo, children, className = '' }) {
  return (
    <section className={`px-5 py-16 ${className}`}>
      <div className="mx-auto max-w-4xl">
        <h2 className="font-display text-4xl font-extrabold sm:text-5xl">{titulo}</h2>
        {children}
      </div>
    </section>
  )
}

export default function App({ sessao, entrar, abrirArea }) {
  return (
    <>
      <main>
        <section className="relative overflow-hidden bg-uva text-white">
          <span className="animate-float absolute -left-10 -top-10 h-48 w-48 rounded-full bg-rosa" />
          <span className="animate-float absolute -right-12 top-40 h-40 w-40 rounded-[40%] bg-sol [animation-delay:-3s]" />
          <span className="animate-float absolute -bottom-12 left-1/3 h-36 w-36 rounded-full bg-turq [animation-delay:-5s]" />
          <div className="relative mx-auto max-w-6xl px-5 py-20 sm:py-28">
            <p className="pop inline-block -rotate-3 rounded-xl bg-sol px-4 py-2 font-display font-bold text-ink">{RETIRO.tema}</p>
            <h1 className="pop mt-6 max-w-3xl font-display text-6xl font-extrabold leading-[0.95] [animation-delay:.15s] sm:text-8xl">
              {RETIRO.nome}
            </h1>
            <p className="pop mt-6 max-w-xl text-xl [animation-delay:.3s]">
              {RETIRO.datas}. Local: {RETIRO.local}. São {RETIRO.vagas} vagas para quatro dias de fé, amizade e alegria.
            </p>
            <div className="pop mt-10 [animation-delay:.45s]"><Countdown /></div>
          </div>
        </section>

        <div className="overflow-hidden border-y-2 border-ink bg-sol py-3" aria-hidden="true">
          <div className="animate-marquee flex w-max font-display text-2xl font-extrabold">
            {[0, 1].map((grupo) => (
              <div key={grupo} className="flex min-w-screen shrink-0 justify-around">
                {PALAVRAS.map((p) => <span key={p}>{p} ✦</span>)}
              </div>
            ))}
          </div>
        </div>

        <Secao titulo="O essencial do retiro">
          <div className="mt-10 grid gap-6 sm:grid-cols-2">
            {INFO.map(([t, v, cor, rot]) => (
              <Reveal key={t}>
                <div className={`${cor} ${rot} rounded-[2rem] p-6 transition-transform hover:rotate-0`}>
                  <p className="font-bold">{t}</p>
                  <p className="mt-1 font-display text-3xl font-extrabold">{v}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </Secao>

        <Secao titulo="Programação" className="bg-white">
          <ul className="mt-8 grid gap-4">
            {DIAS.map(([dia, txt]) => (
              <li key={dia}>
                <Reveal className="flex items-center gap-4 rounded-2xl border-2 border-ink bg-lilas p-4 shadow-[4px_4px_0_var(--color-ink)]">
                  <span className="shrink-0 rounded-full bg-rosa px-4 py-1 font-display font-bold text-white">{dia}</span>
                  <span>{txt}</span>
                </Reveal>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm">A programação completa e os palestrantes serão divulgados em breve.</p>
        </Secao>

        <Secao titulo="Como se inscrever">
          <div className="mt-8 rounded-[2rem] border-2 border-ink bg-white p-6 shadow-[6px_6px_0_var(--color-ink)]">
            {!sessao && <Trilha atual={1} />}
            <p className={sessao ? '' : 'mt-6'}>São 4 etapas rápidas: entrar com o Google, preencher seus dados, informar saúde e contato de emergência e pagar a taxa de inscrição de R$ {VALOR_INSCRICAO}.</p>
            <button onClick={sessao ? abrirArea : entrar} className="mt-4 rounded-full bg-rosa px-6 py-3 font-display text-lg font-bold text-white shadow-[0_4px_0_var(--color-ink)]">
              {sessao ? 'Ir para a minha inscrição' : 'Começar com o Google'}
            </button>
          </div>
        </Secao>

        <Secao titulo="Como funciona o pagamento" className="bg-turq">
          <ol className="mt-8 grid gap-4 sm:grid-cols-3">
            {PASSOS.map(([t, d], i) => (
              <li key={t}>
                <Reveal className="h-full rounded-xl border-2 border-ink bg-white p-5">
                  <span className="font-display text-3xl font-extrabold text-rosa">{i + 1}</span>
                  <h3 className="mt-1 font-display text-xl font-bold">{t}</h3>
                  <p className="mt-2">{d}</p>
                </Reveal>
              </li>
            ))}
          </ol>
        </Secao>

        <Secao titulo="Perguntas frequentes">
          <div className="mt-8 grid gap-3">
            {FAQ.map(([p, r]) => (
              <details key={p} className="rounded-2xl border-2 border-ink bg-white p-4 open:bg-sol/40">
                <summary className="cursor-pointer font-display text-lg font-bold">{p}</summary>
                <p className="mt-2">{r}</p>
              </details>
            ))}
          </div>
        </Secao>
      </main>

      <footer className="bg-ink px-5 py-10 text-center text-white">
        <p className="font-display text-xl font-bold">{RETIRO.nome}</p>
        <p className="mt-1 text-sm text-white/80">Dúvidas? Fale com a liderança do grupo de jovens.</p>
      </footer>
    </>
  )
}
