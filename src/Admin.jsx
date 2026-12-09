import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export default function Admin({ sessao, voltar }) {
  const [lista, setLista] = useState(null)
  const [msg, setMsg] = useState('')
  const carregar = () =>
    supabase.from('inscritos')
      .select('id, nome, status, menor_de_idade, pode_pagar, autorizacao_arquivo, criado_em')
      .order('criado_em', { ascending: false })
      .then(({ data, error }) => {
        if (error) setMsg('Erro ao carregar a lista: ' + error.message)
        setLista(data ?? [])
      })
  useEffect(() => { carregar() }, [])

  async function verDoc(caminho) {
    const { data } = await supabase.storage.from('autorizacoes').createSignedUrl(caminho, 300)
    if (data) window.open(data.signedUrl, '_blank')
    else setMsg('Não foi possível abrir o documento.')
  }
  async function liberar(id) {
    setMsg('')
    const r = await fetch('/api/liberar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessao.access_token}` },
      body: JSON.stringify({ id }),
    })
    if (!r.ok) setMsg((await r.json()).erro ?? 'Erro ao liberar.')
    carregar()
  }

  const rotulo = { cadastrado: 'Cadastrado', vaga_garantida: 'Vaga garantida', cancelado: 'Cancelado' }
  return (
    <div className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-3xl">
        <button onClick={voltar} className="font-bold underline">Voltar</button>
        <h1 className="mt-6 font-display text-4xl font-extrabold">Painel dos administradores</h1>
        {msg && <p role="alert" className="mt-3 font-bold text-rosa">{msg}</p>}
        {lista !== null && lista.length === 0 && !msg && <p className="mt-6">Nenhum inscrito ainda.</p>}
        {lista === null ? <p className="mt-6">Carregando...</p> : (
          <ul className="mt-6 grid gap-3">
            {lista.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-ink bg-white px-4 py-3">
                <span>
                  <b>{i.nome}</b>
                  <br />
                  <small>{rotulo[i.status]}{i.menor_de_idade && (i.pode_pagar ? ', menor liberado' : ', menor aguardando liberação')}</small>
                </span>
                <span className="flex gap-2">
                  {i.autorizacao_arquivo && <button onClick={() => verDoc(i.autorizacao_arquivo)} className="rounded-full border-2 border-ink px-3 py-1 font-bold">Ver autorização</button>}
                  {!i.pode_pagar && <button onClick={() => liberar(i.id)} className="rounded-full bg-rosa px-3 py-1 font-bold text-white">Liberar</button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
