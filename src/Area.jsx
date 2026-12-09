import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import Cadastro from './Cadastro.jsx'

const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR')

export default function Area({ sessao, sair, voltar, abrirAdmin }) {
  const user = sessao.user
  const [insc, setInsc] = useState(undefined)
  const [pags, setPags] = useState([])
  const [pagando, setPagando] = useState(false)
  const [msg, setMsg] = useState('')

  const [papel, setPapel] = useState(null)
  const carregar = async () => {
    await fetch('/api/sincronizar', { method: 'POST', headers: { Authorization: `Bearer ${sessao.access_token}` } }).catch(() => {})
    const { data } = await supabase.from('inscritos').select('*').eq('id', user.id).maybeSingle()
    setInsc(data)
    supabase.from('admins').select('papel').eq('user_id', user.id).maybeSingle().then((r) => setPapel(r.data?.papel ?? null))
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

  async function pagar(pagamento_id) {
    setPagando(true)
    setMsg('')
    try {
      const r = await fetch('/api/pagar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessao.access_token}` },
        body: JSON.stringify({ pagamento_id }),
      })
      const j = await r.json()
      if (j.url) return window.open(j.url, '_blank')
      setMsg(j.erro ?? 'Erro ao gerar o pagamento.')
    } catch {
      setMsg('Erro de conexão. Tente de novo.')
    }
    setPagando(false)
  }

  const botao = 'rounded-full bg-rosa px-4 py-2 font-bold text-white shadow-[0_4px_0_var(--color-ink)] disabled:opacity-60'

  return (
    <div className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-2xl">
        <div className="flex justify-between font-bold">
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
                <p className="mt-2">Cadastro recebido. Como você é menor de idade, aguarde a liberação de um administrador, que vai conferir a autorização assinada pelos seus responsáveis. Depois disso, o botão de pagamento aparece aqui.</p>
              ) : (
                <>
                  <p className="mt-2">Cadastro recebido. Falta pagar a taxa de inscrição de R$ 50 para garantir a sua vaga.</p>
                  <button onClick={() => pagar()} disabled={pagando} className={`mt-4 ${botao}`}>
                    {pagando ? 'Gerando...' : 'Pagar inscrição (R$ 50)'}
                  </button>
                </>
              )}
              {msg && <p role="alert" className="mt-3 font-bold text-rosa">{msg}</p>}
            </div>
            {insc.status === 'vaga_garantida' && (
              <ul className="mt-6 grid gap-3">
                {pags.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 rounded-xl border-2 border-ink bg-white px-4 py-3">
                    <span>
                      <b>{p.tipo === 'inscricao' ? 'Inscrição' : `Parcela ${p.numero}`}</b>
                      <br />
                      <small>{brl(p.valor)}{p.tipo === 'parcela' && ` com vencimento em ${dia(p.vencimento)}`}</small>
                    </span>
                    {p.status === 'pago' ? (
                      <b className="text-uva">Pago</b>
                    ) : (
                      <button onClick={() => pagar(p.id)} disabled={pagando} className={botao}>Pagar</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  )
}
