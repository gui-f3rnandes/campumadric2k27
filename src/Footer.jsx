import { RETIRO } from './App.jsx'
import { CONTATO } from './politica.js'

const dias = () => Math.max(0, Math.ceil((new Date(RETIRO.inicio) - Date.now()) / 864e5))

// Rodapé grande, igual em todas as páginas
export default function Footer({ sessao, papel, tela, ir, irSecao, entrar }) {
  const palavras = RETIRO.nome.split(' ')
  const ultima = palavras.pop()
  const falta = dias()
  const temContato = CONTATO.whatsapp || CONTATO.email

  const item = 'text-left font-bold text-white/85 underline-offset-4 hover:text-sol hover:underline'
  const titulo = 'font-display text-sm font-extrabold uppercase tracking-widest text-sol'

  return (
    <footer className="relative mt-0 overflow-hidden border-t-2 border-ink bg-ink text-white">
      {/* bolas decorativas só na área do título, longe dos textos pequenos */}
      <span aria-hidden="true" className="animate-float absolute -left-16 top-20 h-36 w-36 rounded-full bg-rosa/90 sm:h-44 sm:w-44" />
      <span aria-hidden="true" className="animate-float absolute -right-10 top-28 h-28 w-28 rounded-[40%] bg-uva [animation-delay:-3s] sm:h-40 sm:w-40" />
      <span aria-hidden="true" className="animate-float absolute right-1/4 top-72 hidden h-16 w-16 rounded-full bg-turq/80 [animation-delay:-5s] lg:block" />

      {/* faixa colorida de chamada */}
      <div className="relative border-b-2 border-ink bg-sol text-ink">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-5">
          <p className="font-display text-2xl font-extrabold sm:text-3xl">
            {falta > 0 ? `Faltam ${falta} ${falta === 1 ? 'dia' : 'dias'} para o retiro!` : 'O retiro chegou!'}
          </p>
          <button
            onClick={sessao ? () => ir('area') : entrar}
            className="rounded-full border-2 border-ink bg-rosa px-6 py-2.5 font-display font-bold text-white shadow-[0_4px_0_var(--color-ink)] transition-transform hover:-translate-y-0.5"
          >
            {sessao ? 'Minha inscrição' : 'Garantir minha vaga'}
          </button>
        </div>
      </div>

      <div className="relative mx-auto max-w-6xl px-5 pb-8 pt-14">
        <p className="font-display text-[clamp(2.75rem,11vw,8.5rem)] font-extrabold leading-[0.9]">
          {palavras.join(' ')} <span className="text-sol">{ultima}</span>
        </p>
        <p className="mt-4 max-w-xl text-lg text-white/85">
          {RETIRO.tema !== 'Tema em breve' ? `${RETIRO.tema}. ` : ''}Quatro dias de fé, amizade e alegria em {RETIRO.local}.
        </p>

        <div className="mt-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <h2 className={titulo}>O retiro</h2>
            <dl className="mt-4 grid gap-3">
              {[['Quando', RETIRO.datas], ['Onde', RETIRO.local], ['Vagas', `${RETIRO.vagas} jovens`], ['Investimento', `${RETIRO.valor} em até ${RETIRO.parcelas}x`]].map(([t, v]) => (
                <div key={t}>
                  <dt className="text-sm text-white/60">{t}</dt>
                  <dd className="font-bold">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <nav aria-label="Rodapé">
            <h2 className={titulo}>Navegue</h2>
            <ul className="mt-4 grid gap-2">
              <li><button onClick={() => ir('site')} className={item}>Início</button></li>
              <li><button onClick={() => irSecao('programacao')} className={item}>Programação</button></li>
              <li><button onClick={() => irSecao('inscricao')} className={item}>Como se inscrever</button></li>
              <li><button onClick={() => irSecao('pagamento')} className={item}>Como funciona o pagamento</button></li>
              <li><button onClick={() => irSecao('duvidas')} className={item}>Perguntas frequentes</button></li>
              {sessao && <li><button onClick={() => ir('area')} aria-current={tela === 'area' ? 'page' : undefined} className={item}>Minha inscrição</button></li>}
              {papel && <li><button onClick={() => ir('admin')} aria-current={tela === 'admin' ? 'page' : undefined} className={item}>Administração</button></li>}
            </ul>
          </nav>

          <div>
            <h2 className={titulo}>Pagamento</h2>
            <ul className="mt-4 grid gap-2 text-white/85">
              <li>Pix, boleto ou cartão de crédito</li>
              <li>Em dinheiro, com o tesoureiro na igreja</li>
              <li>Parcelas com vencimento todo dia 10</li>
              <li>Sem juros por atraso</li>
            </ul>
          </div>

          <div>
            <h2 className={titulo}>Fale com a gente</h2>
            <p className="mt-4 text-white/85">Dúvidas sobre inscrição, pagamento ou desistência? Fale com a liderança do grupo de jovens.</p>
            {temContato && (
              <div className="mt-4 flex flex-wrap gap-2">
                {CONTATO.whatsapp && <a href={`https://wa.me/55${CONTATO.whatsapp}`} target="_blank" rel="noreferrer" className="rounded-full bg-turq px-4 py-2 text-sm font-bold text-ink hover:bg-white">WhatsApp</a>}
                {CONTATO.email && <a href={`mailto:${CONTATO.email}`} className="rounded-full border-2 border-white/70 px-4 py-2 text-sm font-bold hover:bg-white hover:text-ink">E-mail</a>}
              </div>
            )}
          </div>
        </div>

        <div className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-white/20 pt-6 text-sm text-white/70">
          <p>© {new Date().getFullYear()} UMADRIC. Feito com carinho para os jovens.</p>
          <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="rounded-full border-2 border-white/40 px-4 py-1.5 font-bold text-white hover:bg-white hover:text-ink">
            Voltar ao topo ↑
          </button>
        </div>
      </div>
    </footer>
  )
}
