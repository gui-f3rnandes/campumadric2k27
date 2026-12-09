import { createClient } from '@supabase/supabase-js'

// Chaves secretas: só existem aqui no servidor (variáveis de ambiente da Vercel)
export const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY)

const BASE = process.env.ASAAS_URL || 'https://api-sandbox.asaas.com/v3'

// Com corpo faz POST; sem corpo faz GET
export async function asaas(caminho, corpo, metodo) {
  const r = await fetch(BASE + caminho, {
    method: metodo ?? (corpo ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', access_token: process.env.ASAAS_API_KEY, 'User-Agent': 'retiro-jovens' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  })
  const j = await r.json()
  if (!r.ok) throw new Error(JSON.stringify(j.errors ?? j))
  return j
}

// Data de hoje no horário de Brasília (AAAA-MM-DD), com deslocamento opcional em dias
export const hoje = (dias = 0) => new Date(Date.now() - 3 * 36e5 + dias * 864e5).toISOString().slice(0, 10)

export async function usuarioDoToken(req) {
  const token = (req.headers.authorization ?? '').replace('Bearer ', '')
  const { data } = await db.auth.getUser(token)
  return data?.user ?? null
}

const FORMAS = { PIX: 'pix', BOLETO: 'boleto', CREDIT_CARD: 'cartao' }

// 11 parcelas: janeiro a novembro de 2027, todo dia 10 (10 de R$ 109,09 e a última de R$ 109,10)
const parcelas = (id) =>
  Array.from({ length: 11 }, (_, i) => ({
    inscrito_id: id, tipo: 'parcela', numero: i + 1,
    valor: i < 10 ? 109.09 : 109.1,
    vencimento: `2027-${String(i + 1).padStart(2, '0')}-10`,
  }))

// Marca um pagamento como pago (usado pelo webhook e pela conferência direta no Asaas)
export async function confirmar(pagId, billingType) {
  const { data: pag } = await db.from('pagamentos').select('*').eq('id', pagId).maybeSingle()
  if (!pag) return
  if (pag.status !== 'pago') {
    const { error } = await db.from('pagamentos')
      .update({ status: 'pago', pago_em: new Date().toISOString(), forma: FORMAS[billingType] ?? null }).eq('id', pagId)
    if (error) throw error
  }
  if (pag.tipo !== 'inscricao') return
  const { error: e2 } = await db.from('inscritos').update({ status: 'vaga_garantida' })
    .eq('id', pag.inscrito_id).neq('status', 'cancelado')
  if (e2) throw e2
  const { count } = await db.from('pagamentos').select('id', { count: 'exact', head: true })
    .eq('inscrito_id', pag.inscrito_id).eq('tipo', 'parcela')
  if (!count) {
    const { error: e3 } = await db.from('pagamentos').insert(parcelas(pag.inscrito_id))
    if (e3) throw e3
  }
}
