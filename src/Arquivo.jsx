import { supabase } from './supabase'

export const arquivoErro = (a) =>
  !a ? '' : a.size > 5 * 1024 * 1024 ? 'A autorização deve ter no máximo 5 MB.'
  : !['application/pdf', 'image/jpeg', 'image/png'].includes(a.type) ? 'A autorização deve ser PDF, JPG ou PNG.' : ''

export async function enviarAutorizacao(userId, arq) {
  const caminho = `${userId}/autorizacao-${Date.now()}.${arq.name.split('.').pop().toLowerCase()}`
  const { error } = await supabase.storage.from('autorizacoes').upload(caminho, arq)
  if (error) throw new Error(error.message)
  return caminho
}

// Botão de escolher arquivo, com cara de botão
export default function Arquivo({ arquivo, aoEscolher }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="cursor-pointer rounded-full border-2 border-ink bg-white px-4 py-2 font-bold shadow-[0_4px_0_var(--color-ink)] transition-transform hover:-translate-y-0.5 focus-within:outline focus-within:outline-[3px] focus-within:outline-rosa">
        {arquivo ? 'Trocar arquivo' : 'Escolher arquivo'}
        <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="sr-only" onChange={(e) => aoEscolher(e.target.files[0] ?? null)} />
      </label>
      <span className="text-sm">{arquivo ? arquivo.name : 'Nenhum arquivo escolhido'}</span>
    </div>
  )
}
