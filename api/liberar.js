import { db, usuarioDoToken, registrarAcao } from './_comum.js'

// Só administradores (papel "admin") liberam o pagamento de menores de idade
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  const user = await usuarioDoToken(req)
  const { data: adm } = user ? await db.from('admins').select('papel').eq('user_id', user.id).maybeSingle() : { data: null }
  if (adm?.papel !== 'admin') return res.status(403).json({ erro: 'Sem permissão.' })
  const { error } = await db.from('inscritos').update({ pode_pagar: true }).eq('id', req.body?.id)
  if (error) return res.status(500).json({ erro: 'Não foi possível liberar.' })
  await registrarAcao(user, 'liberar_menor', { inscrito_id: req.body?.id })
  res.json({ ok: true })
}
