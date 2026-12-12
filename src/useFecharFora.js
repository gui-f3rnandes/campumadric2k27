import { useEffect } from 'react'

function escutar(ativo, aoFechar, foraDoAlvo) {
  if (!ativo) return undefined
  const clique = (e) => { if (foraDoAlvo(e.target)) aoFechar() }
  const tecla = (e) => { if (e.key === 'Escape') aoFechar() }
  document.addEventListener('pointerdown', clique)
  document.addEventListener('keydown', tecla)
  return () => {
    document.removeEventListener('pointerdown', clique)
    document.removeEventListener('keydown', tecla)
  }
}

// Fecha quando o clique (ou o toque) acontece fora do elemento de ref, ou ao apertar Esc
export function useCliqueFora(ref, ativo, aoFechar) {
  useEffect(() => escutar(ativo, aoFechar, (alvo) => ref.current && !ref.current.contains(alvo)))
}

// Fecha quando o clique acontece fora de qualquer elemento marcado com data-menu
export function useCliqueForaMenu(ativo, aoFechar) {
  useEffect(() => escutar(ativo, aoFechar, (alvo) => !alvo.closest('[data-menu]')))
}
