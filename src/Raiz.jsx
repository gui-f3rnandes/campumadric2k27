import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import App from './App.jsx'
import Area from './Area.jsx'

export default function Raiz() {
  const [sessao, setSessao] = useState(undefined)
  const [naArea, setNaArea] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSessao(data.session)
      if (data.session && sessionStorage.getItem('abrirArea')) {
        sessionStorage.removeItem('abrirArea')
        setNaArea(true)
      }
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessao(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const entrar = () => {
    sessionStorage.setItem('abrirArea', '1')
    supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } })
  }
  const sair = async () => {
    await supabase.auth.signOut()
    setNaArea(false)
  }

  if (sessao === undefined) return null
  if (sessao && naArea) return <Area sessao={sessao} sair={sair} voltar={() => setNaArea(false)} />
  return <App sessao={sessao} entrar={entrar} abrirArea={() => setNaArea(true)} />
}
