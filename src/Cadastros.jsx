import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import Arquivo, { arquivoErro, enviarAutorizacao } from './Arquivo.jsx'
import { Icone, BotaoIcone } from './Icones.jsx'
import { autorizacaoAberta } from './autorizacao.js'
import { useCliqueFora } from './useFecharFora.js'
import { so, cpfMask, telMask, pendencias, idadeNoRetiro, ehMenor } from './validacao.js'

const hoje = () => new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10)
const dia = (d) => (d ? d.split('-').reverse().join('/') : '')
const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const normalizar = (t = '') => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const primeiro = (n = '') => n.trim().split(/\s+/)[0]
const botao = 'rounded-full border-2 border-ink px-3 py-1 font-bold'
const campoCls = 'mt-1 w-full rounded-lg border-2 border-ink bg-white px-2 py-1'
const SITUACAO = { cadastrado: 'Cadastrado', vaga_garantida: 'Vaga garantida', cancelado: 'Vaga removida' }
export const MODELO = 'Olá, {destinatario}! Aqui é da organização do Retiro de Jovens 2027. Falta a autorização assinada pelo responsável de {nome}. Você pode enviar a foto ou o PDF por aqui ou anexar na área de inscrição: {link}'

async function todas(tabela, colunas) {
  let tudo = [], de = 0
  for (;;) {
    const { data, error } = await supabase.from(tabela).select(colunas).order('id').range(de, de + 999)
    if (error) throw error
    tudo = tudo.concat(data)
    if (data.length < 1000) return tudo
    de += 1000
  }
}

// Campos editáveis: [chave, rótulo, tipo do input, máscara]
const CAMPOS = [
  ['nome', 'Nome completo', 'text'], ['cpf', 'CPF', 'text', cpfMask], ['telefone', 'Telefone', 'tel', telMask],
  ['nascimento', 'Data de nascimento', 'date'], ['email', 'E-mail', 'email'], ['restricao_alimentar', 'Restrição alimentar', 'text'],
  ['alergias_alimentos', 'Alergias a alimentos', 'text'], ['alergias_medicamentos', 'Alergias a medicamentos', 'text'], ['condicoes_medicas', 'Condições médicas especiais', 'text'],
  ['emergencia_nome', 'Contato de emergência: nome', 'text'], ['emergencia_telefone', 'Contato de emergência: telefone', 'tel', telMask],
]
const CAMPOS_RESP = [
  ['responsavel_nome', 'Responsável: nome', 'text'], ['responsavel_telefone', 'Responsável: telefone', 'tel', telMask],
  ['responsavel_email', 'Responsável: e-mail', 'email'],
]

const pop = 'absolute right-3 top-14 z-10 w-72 rounded-xl border-2 border-ink bg-white p-3 text-sm shadow-[4px_4px_0_var(--color-ink)]'
const linhaZap = 'mt-2 flex items-center gap-2 rounded-lg border-2 border-ink px-2 py-1.5 font-bold hover:bg-sol'

// Um cadastro: só nome, situação e ícones. Tudo o resto abre em caixinhas que fecham ao clicar fora.
function Cartao({ i, pend, cont, linkZap, registrar, sessao, aoMudar, aoMsg }) {
  const ref = useRef(null)
  const [painel, setPainel] = useState(null) // 'dados' | 'editar' | 'pend' | 'zap'
  const [edit, setEdit] = useState(null)
  const semDoc = autorizacaoAberta() && i.menor_de_idade && !i.autorizacao_arquivo
  const sujo = !!edit && (!!edit.arq || Object.keys(edit.dados).some((k) => edit.dados[k] !== edit.orig[k]))
  const alternar = (nome) => setPainel(painel === nome ? null : nome)

  // Clicar fora fecha a caixinha. O formulário de edição só fecha se não tiver nada digitado ou anexado.
  useCliqueFora(ref, !!painel, () => {
    if (painel === 'editar' && (sujo || edit?.enviando)) return
    setPainel(null)
    setEdit(null)
  })

  const abrirEdicao = () => {
    const dados = {}
    ;[...CAMPOS, ...CAMPOS_RESP].forEach(([k, , , m]) => { dados[k] = m ? m(i[k] ?? '') : (i[k] ?? '') })
    setEdit({ dados, orig: { ...dados }, arq: null, enviando: false, erro: '' })
    setPainel('editar')
  }
  const setCampo = (k, m) => (e) => setEdit({ ...edit, dados: { ...edit.dados, [k]: m ? m(e.target.value) : e.target.value } })
  async function salvar() {
    setEdit((e) => ({ ...e, enviando: true, erro: '' }))
    try {
      const campos = {}
      for (const k of Object.keys(edit.dados)) if (edit.dados[k] !== edit.orig[k]) campos[k] = edit.dados[k]
      if (edit.arq) {
        const er = arquivoErro(edit.arq)
        if (er) throw new Error(er)
        campos.autorizacao_arquivo = await enviarAutorizacao(i.id, edit.arq)
      }
      if (!Object.keys(campos).length) { setEdit(null); setPainel(null); return }
      const r = await fetch('/api/cadastro', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessao.access_token}` },
        body: JSON.stringify({ id: i.id, campos }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.erro ?? 'Erro ao salvar.')
      setEdit(null)
      setPainel(null)
      aoMsg('Cadastro atualizado.')
      aoMudar()
    } catch (er) {
      setEdit((e) => e && { ...e, enviando: false, erro: er.message })
    }
  }
  async function verDoc() {
    const { data } = await supabase.storage.from('autorizacoes').createSignedUrl(i.autorizacao_arquivo, 300)
    if (data) window.open(data.signedUrl, '_blank')
    else aoMsg('Não foi possível abrir o documento.')
  }

  return (
    <li ref={ref} className="relative rounded-xl border-2 border-ink bg-white px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-bold">{i.nome}</p>
          <p className="text-xs">{SITUACAO[i.status]}{i.menor_de_idade ? ', menor de idade' : ''}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {pend.length > 0
            ? <BotaoIcone icone="alerta" rotulo={`Ver pendências (${pend.length})`} badge={pend.length} ativo={painel === 'pend'} onClick={() => alternar('pend')} className="!bg-sol aria-pressed:!bg-ink" />
            : <span title="Cadastro completo" role="img" aria-label="Cadastro completo" className="grid h-9 w-9 place-items-center text-uva"><Icone nome="ok" /></span>}
          <BotaoIcone icone="olho" rotulo="Ver dados" ativo={painel === 'dados'} onClick={() => alternar('dados')} />
          <BotaoIcone icone="lapis" rotulo="Editar cadastro" ativo={painel === 'editar'} onClick={() => (painel === 'editar' ? setPainel(null) : abrirEdicao())} />
          {i.autorizacao_arquivo && <BotaoIcone icone="arquivo" rotulo="Abrir a autorização" onClick={verDoc} />}
          {semDoc && <BotaoIcone icone="chat" rotulo="Cobrar a autorização por WhatsApp" ativo={painel === 'zap'} onClick={() => alternar('zap')} />}
        </div>
      </div>

      {painel === 'pend' && (
        <div className={pop}>
          <p className="font-bold">Pendências deste cadastro</p>
          <ul className="mt-1 list-disc pl-5">{pend.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
      )}
      {painel === 'zap' && (
        <div className={pop}>
          <p className="font-bold">Cobrar a autorização por WhatsApp</p>
          {i.responsavel_telefone
            ? <a href={linkZap(i, 'responsavel')} onClick={() => { registrar(i, 'responsavel'); setPainel(null) }} target="_blank" rel="noreferrer" className={linhaZap}><Icone nome="usuarios" /> Responsável{i.responsavel_nome ? `: ${primeiro(i.responsavel_nome)}` : ''}</a>
            : <p className="mt-2 text-xs">Sem telefone do responsável.</p>}
          <a href={linkZap(i, 'jovem')} onClick={() => { registrar(i, 'jovem'); setPainel(null) }} target="_blank" rel="noreferrer" className={linhaZap}><Icone nome="usuario" /> Jovem: {primeiro(i.nome)}</a>
          <p className="mt-2 text-xs">{cont.length ? `Cobrado ${cont.length} vez${cont.length > 1 ? 'es' : ''}. Último contato: ${quando(cont[0].criado_em)} (${cont[0].destinatario === 'responsavel' ? 'responsável' : 'jovem'}).` : 'Ainda não foi cobrado.'}</p>
        </div>
      )}
      {painel === 'dados' && (
        <dl className="mt-3 grid gap-x-4 gap-y-1 border-t-2 border-ink pt-3 text-sm sm:grid-cols-2">
          {[['CPF', cpfMask(i.cpf)], ['Telefone', telMask(i.telefone ?? '')], ['Nascimento', `${dia(i.nascimento)} (${idadeNoRetiro(i.nascimento ?? '') ?? '?'} anos no retiro)`], ['E-mail', i.email],
            ['Restrição alimentar', i.restricao_alimentar || 'Nenhuma'], ['Alergias a alimentos', i.alergias_alimentos || 'Nenhuma'], ['Alergias a medicamentos', i.alergias_medicamentos || 'Nenhuma'], ['Condições médicas', i.condicoes_medicas || 'Nenhuma'], ['Emergência', `${i.emergencia_nome ?? ''} ${telMask(i.emergencia_telefone ?? '')}`],
            ...(i.menor_de_idade ? [['Responsável', `${i.responsavel_nome ?? ''} ${telMask(i.responsavel_telefone ?? '')}`], ['E-mail do responsável', i.responsavel_email]] : []),
          ].map(([t, v]) => <div key={t}><dt className="inline font-bold">{t}: </dt><dd className="inline">{v || '(vazio)'}</dd></div>)}
        </dl>
      )}
      {painel === 'editar' && edit && (
        <div className="mt-3 grid gap-3 rounded-xl bg-sol/40 p-3 sm:grid-cols-2">
          {[...CAMPOS, ...(ehMenor(edit.dados.nascimento) ? CAMPOS_RESP : [])].map(([k, r, tipo, m]) => (
            <label key={k} className="text-sm font-bold">{r}
              <input type={tipo} value={edit.dados[k]} onChange={setCampo(k, m)} maxLength={{ restricao_alimentar: 200, alergias_alimentos: 300, alergias_medicamentos: 300, condicoes_medicas: 500 }[k] ?? 120} className={campoCls + ' font-normal'} />
            </label>
          ))}
          {ehMenor(edit.dados.nascimento) && (
            <div className="grid gap-1 sm:col-span-2">
              <span className="text-sm font-bold">Anexar a autorização (papel entregue na igreja, PDF, JPG ou PNG)</span>
              <Arquivo arquivo={edit.arq} aoEscolher={(arq) => setEdit({ ...edit, arq })} />
            </div>
          )}
          {edit.erro && <p role="alert" className="font-bold text-rosa sm:col-span-2">{edit.erro}</p>}
          <div className="flex gap-2 sm:col-span-2">
            <button disabled={edit.enviando} onClick={salvar} className="rounded-full bg-rosa px-3 py-1 font-bold text-white disabled:opacity-60">{edit.enviando ? 'Salvando...' : 'Salvar'}</button>
            <button onClick={() => { setEdit(null); setPainel(null) }} className={botao}>Cancelar</button>
          </div>
        </div>
      )}
    </li>
  )
}

export default function Cadastros({ sessao }) {
  const [lista, setLista] = useState(null)
  const [pags, setPags] = useState([])
  const [contatos, setContatos] = useState([])
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState('todos')
  const [msg, setMsg] = useState('')
  const [modeloAberto, setModeloAberto] = useState(false)
  const refModelo = useRef(null)
  useCliqueFora(refModelo, modeloAberto, () => setModeloAberto(false))
  const [modelo, setModelo] = useState(() => { try { return localStorage.getItem('modeloZap') || MODELO } catch { return MODELO } })
  useEffect(() => { try { localStorage.setItem('modeloZap', modelo) } catch { /* sem armazenamento */ } }, [modelo])

  const carregar = async () => {
    try {
      setLista(await todas('inscritos', '*'))
      setPags(await todas('pagamentos', 'id, inscrito_id, tipo, status, vencimento'))
      try { setContatos(await todas('contatos', 'id, inscrito_id, destinatario, tipo, criado_em')) } catch { /* tabela ainda não criada */ }
    } catch (e) {
      setMsg('Erro ao carregar: ' + e.message)
      setLista([])
    }
  }
  useEffect(() => { carregar() }, [])

  const repetidos = useMemo(() => {
    const c = {}
    ;(lista ?? []).filter((i) => i.status !== 'cancelado').forEach((i) => { c[i.cpf] = (c[i.cpf] ?? 0) + 1 })
    return new Set(Object.keys(c).filter((k) => c[k] > 1))
  }, [lista])
  const linhas = useMemo(() => (lista ?? []).map((i) => ({ i, pend: pendencias(i, repetidos) })), [lista, repetidos])

  const termo = normalizar(busca.trim()), numeros = so(busca)
  const visiveis = linhas.filter(({ i, pend }) => {
    if (filtro === 'pendencias' && !pend.length) return false
    if (filtro === 'completos' && pend.length) return false
    if (filtro === 'sem-autorizacao' && !(autorizacaoAberta() && i.menor_de_idade && !i.autorizacao_arquivo)) return false
    return !termo || normalizar(`${i.nome} ${i.email ?? ''}`).includes(termo) || (numeros && `${i.cpf}${i.telefone}`.includes(numeros))
  })
  const comPend = linhas.filter((l) => l.pend.length).length
  const semAut = linhas.filter(({ i }) => autorizacaoAberta() && i.menor_de_idade && !i.autorizacao_arquivo).length
  const FILTROS = [['todos', 'Todos', linhas.length], ['pendencias', 'Com pendências', comPend], ['completos', 'Completos', linhas.length - comPend], ['sem-autorizacao', 'Sem autorização', semAut]]

  const contatosDe = (id) => contatos.filter((c) => c.inscrito_id === id && c.tipo === 'autorizacao').sort((a, b) => b.criado_em.localeCompare(a.criado_em))
  const linkZap = (i, para) => {
    const tel = para === 'responsavel' ? i.responsavel_telefone : i.telefone
    const dest = para === 'responsavel' ? primeiro(i.responsavel_nome) || 'responsável' : primeiro(i.nome)
    const texto = modelo.replaceAll('{destinatario}', dest).replaceAll('{nome}', primeiro(i.nome)).replaceAll('{link}', location.origin)
    return `https://wa.me/55${so(tel)}?text=${encodeURIComponent(texto)}`
  }
  async function registrar(i, destinatario) { // anota o contato (quem cobrou e quando) ao abrir o WhatsApp
    setContatos((c) => [...c, { id: crypto.randomUUID(), inscrito_id: i.id, destinatario, tipo: 'autorizacao', criado_em: new Date().toISOString() }])
    await supabase.from('contatos').insert({ inscrito_id: i.id, canal: 'whatsapp', destinatario, tipo: 'autorizacao' })
  }

  async function exportar() { // gera a planilha do Excel no próprio navegador (respeita a busca e o filtro)
    setMsg('Gerando a planilha...')
    try {
      const { default: ExcelJS } = await import('exceljs')
      const wb = new ExcelJS.Workbook()
      const ws = wb.addWorksheet('Inscritos')
      const colunas = [
        ['Nome', 34], ['CPF', 16], ['Nascimento', 13], ['Idade no retiro', 10], ['Telefone', 16], ['E-mail', 30], ['Restrição alimentar', 28], ['Alergias a alimentos', 28], ['Alergias a medicamentos', 28], ['Condições médicas especiais', 34],
        ['Contato de emergência', 28], ['Telefone de emergência', 17], ['Menor de idade', 10], ['Responsável', 28], ['Telefone do responsável', 17],
        ['E-mail do responsável', 30], ['Autorização enviada', 12], ['Liberado para pagar', 12], ['Situação', 16], ['Inscrição paga', 11],
        ['Parcelas pagas', 10], ['Parcelas em atraso', 11], ['Pendências do cadastro', 44], ['Cadastrado em', 14],
      ]
      ws.columns = colunas.map(([header, width]) => ({ header, width }))
      visiveis.forEach(({ i, pend }) => {
        const meus = pags.filter((p) => p.inscrito_id === i.id)
        const parc = meus.filter((p) => p.tipo === 'parcela')
        ws.addRow([
          i.nome, cpfMask(i.cpf), i.nascimento ? new Date(i.nascimento + 'T12:00:00') : '', idadeNoRetiro(i.nascimento ?? '') ?? '', telMask(i.telefone ?? ''),
          i.email ?? '', i.restricao_alimentar ?? '', i.alergias_alimentos ?? '', i.alergias_medicamentos ?? '', i.condicoes_medicas ?? '', i.emergencia_nome ?? '', telMask(i.emergencia_telefone ?? ''), i.menor_de_idade ? 'Sim' : 'Não',
          i.responsavel_nome ?? '', telMask(i.responsavel_telefone ?? ''), i.responsavel_email ?? '', i.autorizacao_arquivo ? 'Sim' : 'Não',
          i.pode_pagar ? 'Sim' : 'Não', SITUACAO[i.status] ?? i.status, meus.some((p) => p.tipo === 'inscricao' && p.status === 'pago') ? 'Sim' : 'Não',
          parc.filter((p) => p.status === 'pago').length,
          parc.filter((p) => ['pendente', 'atrasado'].includes(p.status) && p.vencimento && p.vencimento < hoje()).length,
          pend.join('; '), new Date(i.criado_em),
        ])
      })
      ws.getColumn(3).numFmt = 'dd/mm/yyyy'
      ws.getColumn(24).numFmt = 'dd/mm/yyyy'
      ws.getRow(1).font = { bold: true }
      ws.views = [{ state: 'frozen', ySplit: 1 }]
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: colunas.length } }
      const buf = await wb.xlsx.writeBuffer()
      const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `inscritos-retiro-2027-${hoje()}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
      setMsg(`Planilha gerada com ${visiveis.length} inscritos. Ela contém dados pessoais (CPF e telefones): guarde com cuidado.`)
    } catch (e) {
      setMsg('Não foi possível gerar a planilha: ' + e.message)
    }
  }

  if (lista === null) return <p className="mt-6">Carregando...</p>
  return (
    <section className="mt-6" aria-label="Cadastros">
      {msg && <p role="alert" className="sticky top-16 z-20 mb-3 rounded-xl border-2 border-ink bg-white p-3 font-bold shadow-[4px_4px_0_var(--color-ink)]">{msg}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"><Icone nome="lupa" tamanho={18} /></span>
          <input type="search" aria-label="Procurar cadastro" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, CPF, e-mail ou telefone"
            className="w-72 max-w-full rounded-full border-2 border-ink bg-white py-2 pl-10 pr-3" />
        </div>
        <div ref={refModelo} className="relative">
          <BotaoIcone icone="mensagem" rotulo="Editar a mensagem de WhatsApp" ativo={modeloAberto} onClick={() => setModeloAberto(!modeloAberto)} />
          {modeloAberto && (
            <div className="absolute left-0 top-12 z-10 w-80 max-w-[85vw] rounded-xl border-2 border-ink bg-white p-3 text-sm shadow-[4px_4px_0_var(--color-ink)]">
              <p className="font-bold">Mensagem para cobrar a autorização</p>
              <p className="mt-1 text-xs">Use {'{destinatario}'}, {'{nome}'} e {'{link}'}. Fica salva neste navegador.</p>
              <textarea value={modelo} onChange={(e) => setModelo(e.target.value)} rows={5} maxLength={500} aria-label="Texto da mensagem" className="mt-2 w-full rounded-lg border-2 border-ink p-2" />
              <button onClick={() => setModelo(MODELO)} className={`mt-2 ${botao}`}>Restaurar padrão</button>
            </div>
          )}
        </div>
        <button onClick={exportar} title="Exportar a lista atual para Excel" className="flex items-center gap-2 rounded-full bg-rosa px-4 py-2 font-bold text-white shadow-[0_4px_0_var(--color-ink)]">
          <Icone nome="baixar" /> Excel ({visiveis.length})
        </button>
      </div>
      <div role="group" aria-label="Filtrar cadastros" className="mt-3 flex flex-wrap gap-2">
        {FILTROS.map(([k, t, n]) => (
          <button key={k} aria-pressed={filtro === k} onClick={() => setFiltro(k)}
            className={`rounded-full border-2 border-ink px-3 py-1 text-sm font-bold ${filtro === k ? 'bg-ink text-white' : 'bg-white hover:bg-sol'}`}>{t} {n}</button>
        ))}
      </div>
      {visiveis.length === 0 && <p className="mt-6">Nenhum cadastro encontrado.</p>}
      <ul className="mt-4 grid gap-2">
        {visiveis.map(({ i, pend }) => (
          <Cartao key={i.id} i={i} pend={pend} cont={contatosDe(i.id)} linkZap={linkZap} registrar={registrar} sessao={sessao} aoMudar={carregar} aoMsg={setMsg} />
        ))}
      </ul>
    </section>
  )
}
