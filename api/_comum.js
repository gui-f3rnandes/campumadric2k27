import { createClient } from '@supabase/supabase-js'

// Chaves secretas: só existem aqui no servidor (variáveis de ambiente da Vercel)
export const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY)

const BASE = process.env.ASAAS_URL || 'https://api-sandbox.asaas.com/v3'

export async function asaas(caminho, corpo) {
  const r = await fetch(BASE + caminho, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', access_token: process.env.ASAAS_API_KEY, 'User-Agent': 'retiro-jovens' },
    body: JSON.stringify(corpo),
  })
  const j = await r.json()
  if (!r.ok) throw new Error(JSON.stringify(j.errors ?? j))
  return j
}

// Data de hoje no horário de Brasília (AAAA-MM-DD), com deslocamento opcional em dias
export const hoje = (dias = 0) => new Date(Date.now() - 3 * 36e5 + dias * 864e5).toISOString().slice(0, 10)
