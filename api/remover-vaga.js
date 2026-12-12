import { db, usuarioDoToken, removerVaga, registrarAcao } from './_comum.js'

// Só o administrador (papel "admin") remove vagas: desistência, inadimplência ou outro motivo
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  try {
    const user = await usuarioDoToken(req)
    const { data: adm } = user ? await db.from('admins').select('papel').eq('user_id', user.id).maybeSingle() : { data: null }
    if (adm?.papel !== 'admin') return res.status(403).json({ erro: 'Sem permissão.' })
    const motivo = String(req.body?.motivo ?? '').trim().slice(0, 200) || 'Sem motivo informado'
    const { data: insc } = await db.from('inscritos').select('id, status').eq('id', req.body?.id).maybeSingle()
    if (!insc || insc.status === 'cancelado') return res.status(400).json({ erro: 'Inscrição não encontrada ou já cancelada.' })
    await removerVaga(insc.id, motivo)
    await registrarAcao(user, 'remover_vaga', { inscrito_id: insc.id, detalhes: { motivo } })
    res.json({ ok: true, aviso: 'Vaga removida. Se houver valores pagos para devolver, use o botão Devolver nas parcelas pagas.' })
  } catch (e) {
    console.error(e)
    res.status(500).json({ erro: 'Não foi possível remover a vaga.' })
  }
}
