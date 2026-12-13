export const PASSOS_INSCRICAO = ['Entrar com o Google', 'Seus dados', 'Saúde e emergência', 'Pagamento']

// Trilha numerada da inscrição: as etapas concluídas ficam marcadas e a atual fica em destaque
export default function Trilha({ atual = 1, className = '' }) {
  return (
    <ol className={`flex items-start ${className}`} aria-label="Etapas da inscrição">
      {PASSOS_INSCRICAO.map((nome, k) => {
        const n = k + 1
        const feito = n < atual
        const agora = n === atual
        return (
          <li key={nome} aria-current={agora ? 'step' : undefined} className="relative flex flex-1 flex-col items-center text-center">
            {k > 0 && <span aria-hidden="true" className={`absolute right-1/2 top-4 h-1 w-full -translate-y-1/2 ${n <= atual ? 'bg-uva' : 'bg-ink/20'}`} />}
            <span className={`relative z-10 grid h-8 w-8 place-items-center rounded-full border-2 border-ink font-display font-bold ${feito ? 'bg-uva text-white' : agora ? 'bg-rosa text-white' : 'bg-white'}`}>
              {feito ? '✓' : n}
            </span>
            <span className={`mt-2 px-1 text-[11px] leading-tight sm:text-sm ${agora ? 'font-bold' : ''}`}>
              {nome}
              <span className="sr-only">{feito ? ' (concluída)' : agora ? ' (etapa atual)' : ''}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
