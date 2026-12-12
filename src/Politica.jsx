import { POLITICA, CONTATO } from './politica.js'

export default function Politica() {
  const temContato = CONTATO.whatsapp || CONTATO.email
  return (
    <div className="grid gap-3">
      <ul className="grid list-disc gap-2 pl-5">{POLITICA.map((t) => <li key={t}>{t}</li>)}</ul>
      <p className="font-bold">Fale com a liderança do grupo de jovens{temContato ? ':' : '.'}</p>
      {temContato && (
        <div className="flex flex-wrap gap-2">
          {CONTATO.whatsapp && <a href={`https://wa.me/55${CONTATO.whatsapp}`} target="_blank" rel="noreferrer" className="rounded-full border-2 border-ink px-4 py-1.5 font-bold hover:bg-sol">WhatsApp</a>}
          {CONTATO.email && <a href={`mailto:${CONTATO.email}`} className="rounded-full border-2 border-ink px-4 py-1.5 font-bold hover:bg-sol">{CONTATO.email}</a>}
        </div>
      )}
    </div>
  )
}
