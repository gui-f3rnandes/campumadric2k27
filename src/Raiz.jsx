import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import App from './App.jsx'
import Area from './Area.jsx'
import Admin from './Admin.jsx'
import Navbar from './Navbar.jsx'
import Footer from './Footer.jsx'

const HASH = { area: '#inscricao', admin: '#admin' }
const inicial = () => (location.hash === HASH.area ? 'area' : location.hash === HASH.admin ? 'admin' : 'site')

export default function Raiz() {
  const [sessao, setSessao] = useState(undefined)
  const [tela, setTela] = useState(inicial)
  const [papel, setPapel] = useState(null) // null = carregando, false = não é administrador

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
    supabase.from('admins').select('papel').eq('user_id', sessao.user.id).maybeSingle().then((r) => setPapel(r.data?.papel ?? false))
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
  const ir = (t) => {
    setTela(t)
    window.scrollTo({ top: 0 })
  }

  // Do rodapé de qualquer página até uma seção do site
  const irSecao = (id) => {
    ir('site')
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }), 60)
  }

  if (sessao === undefined) return null
  const t = sessao ? tela : 'site'
  return (
    <>
      <Navbar sessao={sessao} papel={papel} tela={t} ir={ir} entrar={entrar} sair={sair} />
      {t === 'area' ? <Area sessao={sessao} />
        : t === 'admin' ? <Admin sessao={sessao} papel={papel} />
        : <App sessao={sessao} entrar={entrar} abrirArea={() => ir('area')} />}
      <Footer sessao={sessao} papel={papel} tela={t} ir={ir} irSecao={irSecao} entrar={entrar} />
    </>
  )
}
