import { useState } from 'react'
import { supabase } from './supabase'
import { RETIRO } from './App.jsx'

const so = (s) => s.replace(/\D/g, '')
const cpfMask = (v) =>
  so(v).slice(0, 11).replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2')
const telMask = (v) => {
  const d = so(v).slice(0, 11)
  if (d.length <= 2) return d
  const n = d.length > 10 ? 5 : 4
  return `(${d.slice(0, 2)}) ${d.slice(2, 2 + n)}${d.length > 2 + n ? '-' + d.slice(2 + n) : ''}`
}
const cpfOk = (c) => {
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false
  const dv = (n) => { let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i); return ((s * 10) % 11) % 10 }
  return dv(9) === +c[9] && dv(10) === +c[10]
}
const nomeOk = (n) => n.trim().length >= 5 && n.trim().split(/\s+/).length >= 2 && /^[\p{L} '.-]+$/u.test(n.trim())
const telOk = (t) => [10, 11].includes(so(t).length) && !/^(\d)\1+$/.test(so(t))
const idadeEm = (nasc, ref) => {
  const n = new Date(nasc), r = new Date(ref)
  let i = r.getFullYear() - n.getFullYear()
  if (r < new Date(r.getFullYear(), n.getMonth(), n.getDate())) i--
  return i
}

function validar(f, menor, arq) {
  const idade = f.nascimento ? idadeEm(f.nascimento, RETIRO.inicio) : null
  if (!nomeOk(f.nome)) return 'Digite o nome completo, com nome e sobrenome (só letras).'
  if (!cpfOk(so(f.cpf))) return 'CPF inválido. Confira os números.'
  if (!telOk(f.telefone)) return 'Telefone inválido. Use DDD e número, por exemplo (19) 91234-5678.'
  if (idade === null || idade < 10 || idade > 100) return 'Confira a data de nascimento.'
  if (f.restricao_alimentar.length > 200) return 'A restrição alimentar pode ter no máximo 200 caracteres.'
  if (!nomeOk(f.emergencia_nome)) return 'Digite o nome completo do contato de emergência.'
  if (!telOk(f.emergencia_telefone)) return 'Telefone de emergência inválido.'
  if (menor) {
    if (!nomeOk(f.responsavel_nome)) return 'Digite o nome completo do responsável.'
    if (!telOk(f.responsavel_telefone)) return 'Telefone do responsável inválido.'
    if (!arq) return 'Anexe a autorização assinada pelos responsáveis.'
    if (arq.size > 5 * 1024 * 1024) return 'A autorização deve ter no máximo 5 MB.'
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(arq.type)) return 'A autorização deve ser PDF, JPG ou PNG.'
  }
  return ''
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
  const [arq, setArq] = useState(null)
  const [aceite, setAceite] = useState(false)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const set = (k, mascara) => (e) => setF({ ...f, [k]: mascara ? mascara(e.target.value) : e.target.value })
  const menor = f.nascimento !== '' && idadeEm(f.nascimento, RETIRO.inicio) < 18

  async function enviar(e) {
    e.preventDefault()
    const msg = validar(f, menor, arq) || (!aceite && 'É preciso aceitar o aviso de uso de dados e imagem.')
    if (msg) return setErro(msg)
    setErro('')
    setSalvando(true)
    let caminho = null
    if (menor) {
      caminho = `${user.id}/autorizacao-${Date.now()}.${arq.name.split('.').pop().toLowerCase()}`
      const { error: e1 } = await supabase.storage.from('autorizacoes').upload(caminho, arq)
      if (e1) { setSalvando(false); return setErro('Não foi possível enviar o documento: ' + e1.message) }
    }
    const { error } = await supabase.from('inscritos').insert({
      ...f, id: user.id, email: user.email, nome: f.nome.trim(), cpf: so(f.cpf),
      telefone: so(f.telefone), emergencia_nome: f.emergencia_nome.trim(), emergencia_telefone: so(f.emergencia_telefone),
      menor_de_idade: menor, autorizacao_responsavel: menor, autorizacao_arquivo: caminho,
      responsavel_nome: menor ? f.responsavel_nome.trim() : null,
      responsavel_telefone: menor ? so(f.responsavel_telefone) : null,
    })
    setSalvando(false)
    if (error) return setErro('Não foi possível salvar: ' + error.message)
    aoSalvar()
  }

  return (
    <form onSubmit={enviar} className="mt-6 grid gap-4 rounded-[2rem] border-2 border-ink bg-white p-6">
      <p>Complete seus dados para fazer a inscrição no {RETIRO.nome}.</p>
      <Campo rotulo="Nome completo" value={f.nome} onChange={set('nome')} maxLength={100} required />
      <Campo rotulo="CPF" inputMode="numeric" placeholder="000.000.000-00" value={f.cpf} onChange={set('cpf', cpfMask)} required />
      <Campo rotulo="Telefone (WhatsApp)" type="tel" placeholder="(19) 91234-5678" value={f.telefone} onChange={set('telefone', telMask)} required />
      <Campo rotulo="Data de nascimento" type="date" value={f.nascimento} onChange={set('nascimento')} required />
      <Campo rotulo={`Restrição alimentar (se houver) - ${f.restricao_alimentar.length}/200`} value={f.restricao_alimentar} onChange={set('restricao_alimentar')} maxLength={200} />
      <Campo rotulo="Contato de emergência: nome" value={f.emergencia_nome} onChange={set('emergencia_nome')} maxLength={100} required />
      <Campo rotulo="Contato de emergência: telefone" type="tel" placeholder="(19) 91234-5678" value={f.emergencia_telefone} onChange={set('emergencia_telefone', telMask)} required />
      {menor && (
        <div className="grid gap-4 rounded-xl bg-sol/40 p-4">
          <p className="font-bold">Você será menor de idade no retiro. Precisamos de um responsável e da autorização assinada. Você poderá pagar assim que um administrador conferir e liberar.</p>
          <Campo rotulo="Nome do responsável" value={f.responsavel_nome} onChange={set('responsavel_nome')} maxLength={100} />
          <Campo rotulo="Telefone do responsável" type="tel" placeholder="(19) 91234-5678" value={f.responsavel_telefone} onChange={set('responsavel_telefone', telMask)} />
          <label className="block">
            <span className="font-bold">Autorização assinada (PDF, JPG ou PNG, até 5 MB)</span>
            <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setArq(e.target.files[0] ?? null)} className="mt-1 block w-full" />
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
