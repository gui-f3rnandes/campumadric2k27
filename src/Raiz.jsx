import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import App from './App.jsx'
import Area from './Area.jsx'
import Admin from './Admin.jsx'

const HASH = { area: '#inscricao', admin: '#admin' }
const inicial = () => (location.hash === HASH.area ? 'area' : location.hash === HASH.admin ? 'admin' : 'site')

export default function Raiz() {
  const [sessao, setSessao] = useState(undefined)
  const [tela, setTela] = useState(inicial)
  const [papel, setPapel] = useState(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSessao(data.session)
      if (data.session && sessionStorage.getItem('abrirArea')) {
        sessionStorage.removeItem('abrirArea')
        setTela('area')
      }
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessao(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!sessao) return setPapel(null)
    supabase.from('admins').select('papel').eq('user_id', sessao.user.id).maybeSingle().then((r) => setPapel(r.data?.papel ?? null))
  }, [sessao])

  // Guarda a tela no endereço, para o F5 não voltar à página inicial
  useEffect(() => {
    if (tela === 'site' && location.hash.includes('access_token')) return
    history.replaceState(null, '', HASH[tela] ?? location.pathname)
  }, [tela])

  const entrar = () => {
    sessionStorage.setItem('abrirArea', '1')
    supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        queryParams: { prompt: 'select_account' },
      },
    })
  }
  const sair = async () => {
    await supabase.auth.signOut()
    setTela('site')
  }

  if (sessao === undefined) return null
  const t = sessao ? tela : 'site'
  if (t === 'area') return <Area sessao={sessao} sair={sair} voltar={() => setTela('site')} abrirAdmin={() => setTela('admin')} papel={papel} />
  if (t === 'admin') return <Admin sessao={sessao} papel={papel} voltar={() => setTela('site')} />
  return <App sessao={sessao} entrar={entrar} abrirArea={() => setTela('area')} papel={papel} abrirAdmin={() => setTela('admin')} />
}
