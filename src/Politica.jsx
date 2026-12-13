import { CONTATO } from './politica.js'

// Aviso exibido só na área do inscrito
export default function Politica() {
  const temContato = CONTATO.whatsapp || CONTATO.email
  return (
    <div className="grid gap-3">
      <p>Não é possível fazer a devolução do dinheiro pago. Em caso de desistência ou de qualquer dúvida sobre pagamentos, é necessário falar com a liderança do grupo de jovens.</p>
      {temContato && (
        <div className="flex flex-wrap gap-2">
          {CONTATO.whatsapp && <a href={`https://wa.me/55${CONTATO.whatsapp}`} target="_blank" rel="noreferrer" className="rounded-full border-2 border-ink px-4 py-1.5 font-bold hover:bg-sol">WhatsApp da liderança</a>}
          {CONTATO.email && <a href={`mailto:${CONTATO.email}`} className="rounded-full border-2 border-ink px-4 py-1.5 font-bold hover:bg-sol">{CONTATO.email}</a>}
        </div>
      )}
    </div>
  )
}
