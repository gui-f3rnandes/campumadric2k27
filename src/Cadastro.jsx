import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import Arquivo, { arquivoErro, enviarAutorizacao } from './Arquivo.jsx'
import { autorizacaoAberta, AUTORIZACAO_ABRE_TEXTO } from './autorizacao.js'
import Trilha from './Trilha.jsx'
import { so, cpfMask, telMask, cpfOk, nomeOk, telOk, emailOk, ehMenor, idadeNoRetiro } from './validacao.js'

function Campo({ rotulo, dica, area, ...p }) {
  const Tag = area ? 'textarea' : 'input'
  return (
    <label className="block">
      <span className="font-bold">{rotulo}</span>
      {dica && <span className="block text-sm">{dica}</span>}
      <Tag {...p} rows={area ? 3 : undefined} className="mt-1 w-full rounded-xl border-2 border-ink bg-white px-3 py-2" />
    </label>
  )
}

const CPF_REPETIDO = 'Já existe uma inscrição ativa com este CPF. Se ela é sua, entre com a conta Google que você usou antes. Se acha que é um engano, fale com a liderança.'

const VAZIO = {
  nome: '', cpf: '', telefone: '', nascimento: '', responsavel_nome: '', responsavel_telefone: '', responsavel_email: '',
  alergias_alimentos: '', restricao_alimentar: '', alergias_medicamentos: '', condicoes_medicas: '',
  emergencia_nome: '', emergencia_telefone: '',
}

// Etapas 2 (dados) e 3 (saúde e emergência) da inscrição. A etapa 4, o pagamento, vem logo depois de salvar.
export default function Cadastro({ user, aoSalvar }) {
  const [passo, setPasso] = useState(2)
  const [f, setF] = useState({ ...VAZIO, nome: user.user_metadata?.full_name ?? '' })
  const [arq, setArq] = useState(null)
  const [aceite, setAceite] = useState(false)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [verificando, setVerificando] = useState(false)
  const titulo = useRef(null)
  const primeira = useRef(true)
  const set = (k, mascara) => (e) => setF({ ...f, [k]: mascara ? mascara(e.target.value) : e.target.value })
  const menor = ehMenor(f.nascimento)

  useEffect(() => { // leva o foco para o título da etapa (leitores de tela) quando ela muda
    if (primeira.current) { primeira.current = false; return }
    titulo.current?.focus()
    window.scrollTo({ top: 0 })
  }, [passo])

  function validarDados() {
    const idade = f.nascimento ? idadeNoRetiro(f.nascimento) : null
    if (!nomeOk(f.nome)) return 'Digite o nome completo, com nome e sobrenome (só letras).'
    if (!cpfOk(so(f.cpf))) return 'CPF inválido. Confira os números.'
    if (!telOk(f.telefone)) return 'Telefone inválido. Use DDD e número, por exemplo (19) 91234-5678.'
    if (idade === null || idade < 10 || idade > 100) return 'Confira a data de nascimento.'
    if (menor) {
      if (!nomeOk(f.responsavel_nome)) return 'Digite o nome completo do responsável.'
      if (!telOk(f.responsavel_telefone)) return 'Telefone do responsável inválido.'
      if (!emailOk(f.responsavel_email)) return 'E-mail do responsável inválido.'
      if (arquivoErro(arq)) return arquivoErro(arq)
    }
    return ''
  }
  function validarSaude() {
    if (!nomeOk(f.emergencia_nome)) return 'Digite o nome completo do contato de emergência.'
    if (!telOk(f.emergencia_telefone)) return 'Telefone de emergência inválido.'
    if (f.restricao_alimentar.length > 200) return 'As restrições alimentares podem ter no máximo 200 caracteres.'
    if (f.alergias_alimentos.length > 300 || f.alergias_medicamentos.length > 300) return 'As alergias podem ter no máximo 300 caracteres cada.'
    if (f.condicoes_medicas.length > 500) return 'As condições médicas podem ter no máximo 500 caracteres.'
    if (!aceite) return 'É preciso aceitar o aviso de uso de dados e imagem.'
    return ''
  }

  async function continuar(e) {
    e.preventDefault()
    const msg = validarDados()
    setErro(msg)
    if (msg) return
    setVerificando(true)
    const { data: emUso, error } = await supabase.rpc('cpf_em_uso', { p_cpf: so(f.cpf) })
    setVerificando(false)
    if (!error && emUso) return setErro(CPF_REPETIDO) // se a consulta falhar, a trava do banco ainda barra ao salvar
    setPasso(3)
  }
  async function enviar(e) {
    e.preventDefault()
    const msg = validarDados() || validarSaude()
    if (msg) return setErro(msg)
    setErro('')
    setSalvando(true)
    let caminho = null
    if (menor && arq) {
      try { caminho = await enviarAutorizacao(user.id, arq) }
      catch (e1) { setSalvando(false); return setErro('Não foi possível enviar o documento: ' + e1.message) }
    }
    const vazioNulo = (t) => t.trim() || null
    const { error } = await supabase.from('inscritos').insert({
      id: user.id, email: user.email, nome: f.nome.trim(), cpf: so(f.cpf), telefone: so(f.telefone), nascimento: f.nascimento,
      restricao_alimentar: vazioNulo(f.restricao_alimentar), alergias_alimentos: vazioNulo(f.alergias_alimentos),
      alergias_medicamentos: vazioNulo(f.alergias_medicamentos), condicoes_medicas: vazioNulo(f.condicoes_medicas),
      emergencia_nome: f.emergencia_nome.trim(), emergencia_telefone: so(f.emergencia_telefone),
      menor_de_idade: menor, autorizacao_responsavel: menor && !!arq, autorizacao_arquivo: caminho,
      responsavel_nome: menor ? f.responsavel_nome.trim() : null,
      responsavel_telefone: menor ? so(f.responsavel_telefone) : null,
      responsavel_email: menor ? f.responsavel_email.trim() : null,
    })
    setSalvando(false)
    if (error?.code === '23505') {
      if (/cpf/i.test(error.message)) { setPasso(2); return setErro(CPF_REPETIDO) }
      return setErro('Seu cadastro já foi salvo. Atualize a página.')
    }
    if (error) return setErro('Não foi possível salvar: ' + error.message)
    aoSalvar()
  }

  const botaoPrincipal = 'rounded-full bg-rosa px-6 py-3 font-display text-lg font-bold text-white shadow-[0_4px_0_var(--color-ink)] disabled:opacity-60'
  return (
    <div className="mt-6 rounded-[2rem] border-2 border-ink bg-white p-6">
      <Trilha atual={passo} className="mb-8" />
      {passo === 2 ? (
        <form onSubmit={continuar} className="grid gap-4" noValidate>
          <h2 ref={titulo} tabIndex={-1} className="font-display text-2xl font-extrabold outline-none">Seus dados</h2>
          <Campo rotulo="Nome completo" value={f.nome} onChange={set('nome')} maxLength={100} required autoComplete="name" />
          <Campo rotulo="CPF" inputMode="numeric" placeholder="000.000.000-00" value={f.cpf} onChange={set('cpf', cpfMask)} required />
          <Campo rotulo="Telefone (WhatsApp)" type="tel" placeholder="(19) 91234-5678" value={f.telefone} onChange={set('telefone', telMask)} required autoComplete="tel" />
          <Campo rotulo="Data de nascimento" type="date" value={f.nascimento} onChange={set('nascimento')} required />
          {menor && (
            <div className="grid gap-4 rounded-xl bg-sol/40 p-4">
              <p className="font-bold">Você será menor de idade no retiro. Informe um responsável. Você já pode se inscrever e pagar normalmente.</p>
              <Campo rotulo="Nome do responsável" value={f.responsavel_nome} onChange={set('responsavel_nome')} maxLength={100} />
              <Campo rotulo="Telefone do responsável" type="tel" placeholder="(19) 91234-5678" value={f.responsavel_telefone} onChange={set('responsavel_telefone', telMask)} />
              <Campo rotulo="E-mail do responsável" type="email" value={f.responsavel_email} onChange={set('responsavel_email')} maxLength={120} />
              {autorizacaoAberta() ? (
                <div className="grid gap-2">
                  <span className="font-bold">Autorização assinada (PDF, JPG ou PNG, até 5 MB)</span>
                  <Arquivo arquivo={arq} aoEscolher={setArq} />
                  <small>Você pode enviar agora ou depois, na sua área de inscrição.</small>
                </div>
              ) : (
                <p className="text-sm">A autorização assinada pelo responsável será pedida a partir de {AUTORIZACAO_ABRE_TEXTO}, aqui no site. Por enquanto, não precisa enviar nada.</p>
              )}
            </div>
          )}
          {erro && <p role="alert" className="font-bold text-rosa">{erro}</p>}
          <div><button disabled={verificando} className={botaoPrincipal}>{verificando ? 'Verificando...' : 'Continuar'}</button></div>
        </form>
      ) : (
        <form onSubmit={enviar} className="grid gap-4" noValidate>
          <h2 ref={titulo} tabIndex={-1} className="font-display text-2xl font-extrabold outline-none">Saúde e emergência</h2>
          <p className="text-sm">Estas informações servem só para cuidar de você durante o retiro: alimentação, remédios e emergências. Deixe em branco o que não se aplica.</p>
          <Campo area rotulo="Alergias a alimentos" dica="Ex.: amendoim, camarão." value={f.alergias_alimentos} onChange={set('alergias_alimentos')} maxLength={300} />
          <Campo rotulo="Restrições alimentares" dica="Ex.: vegetariano, sem lactose, sem glúten." value={f.restricao_alimentar} onChange={set('restricao_alimentar')} maxLength={200} />
          <Campo area rotulo="Alergias a medicamentos" dica="Ex.: dipirona, penicilina." value={f.alergias_medicamentos} onChange={set('alergias_medicamentos')} maxLength={300} />
          <Campo area rotulo="Condições médicas especiais" dica="Ex.: asma, diabetes, epilepsia, uso de insulina." value={f.condicoes_medicas} onChange={set('condicoes_medicas')} maxLength={500} />
          <h3 className="font-display text-lg font-bold">Contato de emergência</h3>
          <Campo rotulo="Nome completo" value={f.emergencia_nome} onChange={set('emergencia_nome')} maxLength={100} required />
          <Campo rotulo="Telefone" type="tel" placeholder="(19) 91234-5678" value={f.emergencia_telefone} onChange={set('emergencia_telefone', telMask)} required />
          <label className="flex gap-2">
            <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-1" />
            <span>Li e aceito o aviso de uso de dados e imagem da igreja e autorizo o uso das informações de saúde acima apenas para cuidar de mim durante o retiro.</span>
          </label>
          {erro && <p role="alert" className="font-bold text-rosa">{erro}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => { setErro(''); setPasso(2) }} className="rounded-full border-2 border-ink px-6 py-3 font-display text-lg font-bold">Voltar</button>
            <button disabled={salvando} className={botaoPrincipal}>{salvando ? 'Salvando...' : 'Salvar e ir para o pagamento'}</button>
          </div>
        </form>
      )}
    </div>
  )
}
