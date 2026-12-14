import { db, usuarioDoToken, registrarAcao } from './_comum.js'
import { so, cpfOk, nomeOk, telOk, emailOk, ehMenor, idadeNoRetiro } from '../src/validacao.js'

const CAMPOS = ['nome', 'cpf', 'telefone', 'nascimento', 'email', 'restricao_alimentar', 'alergias_alimentos', 'alergias_medicamentos', 'condicoes_medicas', 'emergencia_nome', 'emergencia_telefone',
  'responsavel_nome', 'responsavel_telefone', 'responsavel_email', 'autorizacao_arquivo']
const OBRIGATORIOS = ['nome', 'cpf', 'telefone', 'nascimento', 'emergencia_nome', 'emergencia_telefone']

// Edição manual de cadastro pelo administrador (papel "admin"), com as mesmas validações do formulário
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  try {
    const user = await usuarioDoToken(req)
    const { data: adm } = user ? await db.from('admins').select('papel').eq('user_id', user.id).maybeSingle() : { data: null }
    if (adm?.papel !== 'admin') return res.status(403).json({ erro: 'Sem permissão.' })

    const { id, campos = {} } = req.body ?? {}
    const { data: atual } = await db.from('inscritos').select('*').eq('id', id).maybeSingle()
    if (!atual) return res.status(404).json({ erro: 'Cadastro não encontrado.' })
    const erro = (m, s = 400) => res.status(s).json({ erro: m })

    const upd = {}
    for (const k of CAMPOS) if (k in campos) upd[k] = typeof campos[k] === 'string' ? campos[k].trim() : campos[k]
    for (const k of OBRIGATORIOS) if (k in upd && !upd[k]) return erro('Este campo é obrigatório: ' + k)

    if ('nome' in upd && !nomeOk(upd.nome)) return erro('Nome inválido: use nome e sobrenome, só letras.')
    if ('emergencia_nome' in upd && !nomeOk(upd.emergencia_nome)) return erro('Nome do contato de emergência inválido.')
    if (upd.responsavel_nome && !nomeOk(upd.responsavel_nome)) return erro('Nome do responsável inválido.')
    if ('cpf' in upd) {
      upd.cpf = so(upd.cpf)
      if (!cpfOk(upd.cpf)) return erro('CPF inválido.')
      const { data: igual } = await db.from('inscritos').select('id').eq('cpf', upd.cpf).neq('id', id).neq('status', 'cancelado').limit(1)
      if (igual?.length) return erro('Já existe outra inscrição ativa com este CPF.', 409)
    }
    for (const k of ['telefone', 'emergencia_telefone', 'responsavel_telefone']) {
      if (!(k in upd)) continue
      upd[k] = so(upd[k])
      if (upd[k] && !telOk(upd[k])) return erro('Telefone inválido: ' + k)
    }
    for (const k of ['email', 'responsavel_email']) if (upd[k] && !emailOk(upd[k])) return erro('E-mail inválido.')
    if ('restricao_alimentar' in upd && upd.restricao_alimentar.length > 200) return erro('A restrição alimentar pode ter no máximo 200 caracteres.')
    for (const [k, max] of [['alergias_alimentos', 300], ['alergias_medicamentos', 300], ['condicoes_medicas', 500]]) {
      if (upd[k] && String(upd[k]).length > max) return erro(`O campo ${k} pode ter no máximo ${max} caracteres.`)
    }
    if ('autorizacao_arquivo' in upd && !String(upd.autorizacao_arquivo).startsWith(`${id}/`)) return erro('Arquivo de autorização inválido.')
    if ('nascimento' in upd) {
      const idade = idadeNoRetiro(upd.nascimento)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(upd.nascimento) || idade === null || idade < 10 || idade > 100) return erro('Data de nascimento inválida.')
      const menor = ehMenor(upd.nascimento)
      upd.menor_de_idade = menor
      upd.pode_pagar = true // menores também pagam normalmente: a autorização dos pais só é pedida perto do retiro
    }
    for (const k of Object.keys(upd)) if (upd[k] === '') upd[k] = null
    if ('autorizacao_arquivo' in upd) upd.autorizacao_responsavel = !!upd.autorizacao_arquivo

    // Se mudou algo que vai para o Asaas, o cliente é recriado na próxima cobrança
    if (['nome', 'cpf', 'telefone', 'email'].some((k) => k in upd)) upd.asaas_customer_id = null

    const { data: novo, error } = await db.from('inscritos').update(upd).eq('id', id).select().single()
    if (error) throw error
    await registrarAcao(user, 'editar_cadastro', { inscrito_id: id, detalhes: { campos: Object.keys(upd).filter((k) => !['asaas_customer_id', 'menor_de_idade', 'pode_pagar', 'autorizacao_responsavel'].includes(k)) } })
    res.json({ ok: true, inscrito: novo })
  } catch (e) {
    console.error(e)
    res.status(500).json({ erro: 'Não foi possível salvar o cadastro.' })
  }
}
