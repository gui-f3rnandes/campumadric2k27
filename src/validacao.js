// Regras de validação usadas pelo painel e pelo servidor
import { autorizacaoAberta } from './autorizacao.js'
export const so = (s = '') => String(s).replace(/\D/g, '')

export const cpfMask = (v = '') =>
  so(v).slice(0, 11).replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2')
export const telMask = (v = '') => {
  const d = so(v).slice(0, 11)
  if (d.length <= 2) return d
  const n = d.length > 10 ? 5 : 4
  return `(${d.slice(0, 2)}) ${d.slice(2, 2 + n)}${d.length > 2 + n ? '-' + d.slice(2 + n) : ''}`
}

export const cpfOk = (c = '') => {
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false
  const dv = (n) => { let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i); return ((s * 10) % 11) % 10 }
  return dv(9) === +c[9] && dv(10) === +c[10]
}
export const nomeOk = (n = '') => n.trim().length >= 5 && n.trim().split(/\s+/).length >= 2 && /^[\p{L} '.-]+$/u.test(n.trim())
export const telOk = (t = '') => [10, 11].includes(so(t).length) && !/^(\d)\1+$/.test(so(t))
export const emailOk = (e = '') => /^\S+@\S+\.\S+$/.test(e.trim())

// Menor de idade no dia do retiro (12/11/2027): nascido depois de 12/11/2009. Mesma regra do banco de dados.
export const ehMenor = (nasc = '') => /^\d{4}-\d{2}-\d{2}$/.test(nasc) && nasc > '2009-11-12'
export const idadeNoRetiro = (nasc = '') => {
  const [a, m, d] = nasc.split('-').map(Number)
  if (!a) return null
  let i = 2027 - a
  if (11 < m || (11 === m && 12 < d)) i--
  return i
}

// Lista o que falta ou está estranho em um cadastro. repetidos = conjunto de CPFs que aparecem mais de uma vez.
export function pendencias(i, repetidos = new Set()) {
  const p = []
  if (!nomeOk(i.nome)) p.push('Nome incompleto')
  if (!cpfOk(so(i.cpf))) p.push('CPF inválido')
  else if (repetidos.has(i.cpf)) p.push('CPF repetido em outro cadastro')
  if (!telOk(i.telefone)) p.push('Telefone inválido')
  const idade = i.nascimento ? idadeNoRetiro(i.nascimento) : null
  if (idade === null || idade < 10 || idade > 100) p.push('Data de nascimento duvidosa')
  if (!emailOk(i.email ?? '')) p.push('E-mail ausente')
  if (!nomeOk(i.emergencia_nome ?? '')) p.push('Contato de emergência sem nome completo')
  if (!telOk(i.emergencia_telefone ?? '')) p.push('Telefone de emergência inválido')
  if (i.menor_de_idade) {
    if (!nomeOk(i.responsavel_nome ?? '')) p.push('Responsável sem nome completo')
    if (!telOk(i.responsavel_telefone ?? '')) p.push('Telefone do responsável inválido')
    if (!emailOk(i.responsavel_email ?? '')) p.push('E-mail do responsável ausente')
    if (autorizacaoAberta() && !i.autorizacao_arquivo) p.push('Autorização não enviada')
  }
  return p
}
