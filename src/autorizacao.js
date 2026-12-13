// A autorização assinada pelos responsáveis só é pedida a partir de dois meses antes do retiro (12/11/2027).
// Para testar antes, defina na Vercel a variável VITE_AUTORIZACAO_ABRE_EM (ex.: 2026-01-01) e publique de novo.
// Em produção, apague essa variável.
export const AUTORIZACAO_ABRE_EM = import.meta.env?.VITE_AUTORIZACAO_ABRE_EM || '2027-09-12'
export const AUTORIZACAO_ABRE_TEXTO = new Date(AUTORIZACAO_ABRE_EM + 'T12:00:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })

export const autorizacaoAberta = (hoje = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10)) => hoje >= AUTORIZACAO_ABRE_EM
