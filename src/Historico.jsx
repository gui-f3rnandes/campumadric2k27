import { useEffect, useState } from 'react'
import { supabase } from './supabase'

const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const ACOES = {
  baixa_inscricao: 'Baixa em dinheiro da inscrição', baixa_parcela: 'Baixa em dinheiro de parcela', devolucao: 'Devolução',
  remover_vaga: 'Vaga removida', liberar_menor: 'Menor liberado para pagar', editar_cadastro: 'Cadastro editado',
}
const item = (d) => (d?.tipo === 'inscricao' ? 'Inscrição' : `Parcela ${d?.numero ?? ''}`)
function descrever(a) {
  const d = a.detalhes ?? {}
  if (a.acao.startsWith('baixa')) return `${item(d)}, ${brl(d.valor)}`
  if (a.acao === 'devolucao') {
    const como = d.manual ? 'registrada por fora do Asaas' : d.status === 'estorno_pendente' ? 'boleto, em andamento' : 'pelo Asaas ou em mãos'
    return `${item(d)}, ${brl(d.valor)} (${como}). Motivo: ${d.motivo}${d.remover_vaga ? '. A vaga foi removida junto' : ''}`
  }
  if (a.acao === 'remover_vaga') return `Motivo: ${d.motivo}`
  if (a.acao === 'editar_cadastro') return `Campos alterados: ${(d.campos ?? []).join(', ')}`
  return ''
}

// Quem fez o quê e quando (somente para administradores)
export default function Historico() {
  const [itens, setItens] = useState(null)
  const [nomes, setNomes] = useState({})
  const [erro, setErro] = useState('')

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.from('auditoria').select('*').order('quando', { ascending: false }).limit(300)
      if (error) { setErro(error.message); setItens([]); return }
      setItens(data)
      const ids = [...new Set(data.map((a) => a.inscrito_id).filter(Boolean))]
      const mapa = {}
      for (let k = 0; k < ids.length; k += 50) {
        const r = await supabase.from('inscritos').select('id, nome').in('id', ids.slice(k, k + 50))
        ;(r.data ?? []).forEach((x) => { mapa[x.id] = x.nome })
      }
      setNomes(mapa)
    })()
  }, [])

  if (itens === null) return <p className="mt-6">Carregando...</p>
  return (
    <section className="mt-6" aria-label="Histórico de ações">
      <p className="text-sm">As 300 ações mais recentes feitas no painel. O registro não pode ser editado nem apagado por aqui.</p>
      {erro && <p role="alert" className="mt-3 font-bold text-rosa">Erro ao carregar: {erro}</p>}
      {!erro && itens.length === 0 && <p className="mt-6">Nenhuma ação registrada ainda.</p>}
      <ul className="mt-4 grid gap-2">
        {itens.map((a) => (
          <li key={a.id} className="rounded-xl border-2 border-ink bg-white px-4 py-3 text-sm">
            <p><b>{ACOES[a.acao] ?? a.acao}</b>{a.inscrito_id ? `: ${nomes[a.inscrito_id] ?? 'inscrito removido'}` : ''}</p>
            {descrever(a) && <p>{descrever(a)}</p>}
            <p className="text-xs">{new Date(a.quando).toLocaleString('pt-BR')} por {a.admin_email ?? 'desconhecido'}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
