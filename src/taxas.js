// Taxas do Asaas. fixa = R$ por cobrança recebida, pct = percentual sobre o valor cobrado.
// A promoção vale até PROMO_ATE; depois dessa data o site passa sozinho para a tabela padrão.
// Confira a validade no painel do Asaas e ajuste a data aqui se for diferente.
export const PROMO_ATE = '2027-03-09'

export const TAXAS_PROMO = {
  pix: { fixa: 1.08, pct: 0 },
  boleto: { fixa: 1.08, pct: 0 },
  cartao: { fixa: 0.49, pct: 1.99 }, // crédito à vista
}
export const TAXAS_PADRAO = {
  pix: { fixa: 2.15, pct: 0 },
  boleto: { fixa: 2.15, pct: 0 },
  cartao: { fixa: 0.49, pct: 2.99 },
}

export const ROTULOS = { pix: 'Pix', boleto: 'Boleto', cartao: 'Cartão de crédito' }
export const ASAAS_TIPO = { pix: 'PIX', boleto: 'BOLETO', cartao: 'CREDIT_CARD' }
export const VALOR_INSCRICAO = 50

const hojeBR = () => new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10)
const taxasAtuais = () => (hojeBR() <= PROMO_ATE ? TAXAS_PROMO : TAXAS_PADRAO)

// Valor a cobrar para que, descontada a taxa, sobre o valor líquido (arredondado para cima, em centavos)
export function cobrar(liquido, forma) {
  const { fixa, pct } = taxasAtuais()[forma]
  const total = Math.ceil(((Number(liquido) + fixa) / (1 - pct / 100)) * 100 - 1e-9) / 100
  return { total, taxa: Math.round((total - Number(liquido)) * 100) / 100 }
}
