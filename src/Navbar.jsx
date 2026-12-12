import { RETIRO } from './App.jsx'

// Barra de navegação única, usada em todas as páginas
export default function Navbar({ sessao, papel, tela, ir, entrar, sair }) {
  const link = (t, texto) => (
    <button onClick={() => ir(t)} aria-current={tela === t ? 'page' : undefined}
      className={`text-sm font-bold underline-offset-4 ${tela === t ? 'underline' : 'hover:underline'}`}>
      {texto}
    </button>
  )
  return (
    <header className="sticky top-0 z-30 border-b-2 border-ink bg-lilas/90 backdrop-blur">
      <nav aria-label="Principal" className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3">
        <button onClick={() => ir('site')} className="font-display text-xl font-extrabold">{RETIRO.nome}</button>
        <div className="flex flex-wrap items-center gap-4">
          {link('site', 'Início')}
          {sessao && link('area', 'Minha inscrição')}
          {papel && link('admin', 'Administração')}
          {sessao ? (
            <button onClick={sair} className="rounded-full border-2 border-ink px-4 py-1.5 text-sm font-bold">Sair</button>
          ) : (
            <button onClick={entrar} className="rounded-full bg-rosa px-4 py-2 text-sm font-bold text-white shadow-[0_4px_0_var(--color-ink)] transition-transform hover:-translate-y-0.5">
              Entrar com Google
            </button>
          )}
        </div>
      </nav>
    </header>
  )
}
