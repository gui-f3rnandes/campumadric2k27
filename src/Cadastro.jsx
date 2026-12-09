import { useState } from 'react'
import { supabase } from './supabase'
import { RETIRO } from './App.jsx'

const idadeEm = (nasc, ref) => {
  const n = new Date(nasc), r = new Date(ref)
  let i = r.getFullYear() - n.getFullYear()
  if (r < new Date(r.getFullYear(), n.getMonth(), n.getDate())) i--
  return i
}

function Campo({ rotulo, ...p }) {
  return (
    <label className="block">
      <span className="font-bold">{rotulo}</span>
      <input {...p} className="mt-1 w-full rounded-xl border-2 border-ink bg-white px-3 py-2" />
    </label>
  )
}

export default function Cadastro({ user, aoSalvar }) {
  const [f, setF] = useState({
    nome: user.user_metadata?.full_name ?? '', cpf: '', telefone: '', nascimento: '',
    restricao_alimentar: '', emergencia_nome: '', emergencia_telefone: '',
    responsavel_nome: '', responsavel_telefone: '',
  })
  const [autoriza, setAutoriza] = useState(false)
  const [aceite, setAceite] = useState(false)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const menor = f.nascimento !== '' && idadeEm(f.nascimento, RETIRO.inicio) < 18

  async function enviar(e) {
    e.preventDefault()
    const cpf = f.cpf.replace(/\D/g, '')
    if (cpf.length !== 11) return setErro('Confira o CPF: são 11 números.')
    if (menor && (!f.responsavel_nome || !f.responsavel_telefone || !autoriza))
      return setErro('Para menores de idade, preencha os dados do responsável e marque a autorização.')
    if (!aceite) return setErro('É preciso aceitar o aviso de uso de dados e imagem.')
    setErro('')
    setSalvando(true)
    const { error } = await supabase.from('inscritos').insert({
      ...f, cpf, id: user.id, email: user.email, menor_de_idade: menor,
      responsavel_nome: menor ? f.responsavel_nome : null,
      responsavel_telefone: menor ? f.responsavel_telefone : null,
      autorizacao_responsavel: menor && autoriza,
    })
    setSalvando(false)
    if (error) return setErro('Não foi possível salvar: ' + error.message)
    aoSalvar()
  }

  return (
    <form onSubmit={enviar} className="mt-6 grid gap-4 rounded-[2rem] border-2 border-ink bg-white p-6">
      <p>Complete seus dados para fazer a inscrição no {RETIRO.nome}.</p>
      <Campo rotulo="Nome completo" value={f.nome} onChange={set('nome')} required />
      <Campo rotulo="CPF" inputMode="numeric" value={f.cpf} onChange={set('cpf')} required />
      <Campo rotulo="Telefone (WhatsApp)" type="tel" value={f.telefone} onChange={set('telefone')} required />
      <Campo rotulo="Data de nascimento" type="date" value={f.nascimento} onChange={set('nascimento')} required />
      <Campo rotulo="Restrição alimentar (se houver)" value={f.restricao_alimentar} onChange={set('restricao_alimentar')} />
      <Campo rotulo="Contato de emergência: nome" value={f.emergencia_nome} onChange={set('emergencia_nome')} required />
      <Campo rotulo="Contato de emergência: telefone" type="tel" value={f.emergencia_telefone} onChange={set('emergencia_telefone')} required />
      {menor && (
        <div className="grid gap-4 rounded-xl bg-sol/40 p-4">
          <p className="font-bold">Você será menor de idade no retiro. Precisamos de um responsável.</p>
          <Campo rotulo="Nome do responsável" value={f.responsavel_nome} onChange={set('responsavel_nome')} />
          <Campo rotulo="Telefone do responsável" type="tel" value={f.responsavel_telefone} onChange={set('responsavel_telefone')} />
          <label className="flex gap-2">
            <input type="checkbox" checked={autoriza} onChange={(e) => setAutoriza(e.target.checked)} />
            <span>O responsável autoriza a minha participação.</span>
          </label>
        </div>
      )}
      <label className="flex gap-2">
        <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} />
        <span>Li e aceito o aviso de uso de dados e imagem da igreja.</span>
      </label>
      {erro && <p role="alert" className="font-bold text-rosa">{erro}</p>}
      <button disabled={salvando} className="rounded-full bg-rosa px-6 py-3 font-display text-lg font-bold text-white shadow-[0_4px_0_var(--color-ink)] disabled:opacity-60">
        {salvando ? 'Salvando...' : 'Salvar cadastro'}
      </button>
    </form>
  )
}
