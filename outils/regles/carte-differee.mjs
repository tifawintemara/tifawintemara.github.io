// Règle : une carte intégrée (iframe) ne se charge qu'à l'approche de l'écran.
// Avec src= direct, Chrome charge Google Maps dès l'ouverture sur ordinateur (≈ 450 à 520 Ko).
import { readFileSync } from 'node:fs'

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const iframes = html.match(/<iframe\b[^>]*>/g) || []
const erreurs = []
for (const tag of iframes) {
  if (/\ssrc="https?:/.test(tag)) erreurs.push(`iframe avec src direct : ${tag.slice(0, 90)}…`)
  if (!/\sdata-src="https:\/\//.test(tag)) erreurs.push(`iframe sans data-src : ${tag.slice(0, 90)}…`)
}
if (iframes.length && !/new IntersectionObserver\(/.test(html)) erreurs.push('aucun IntersectionObserver pour charger les iframes')
if (erreurs.length) {
  console.error('ÉCHEC carte différée :\n- ' + erreurs.join('\n- '))
  process.exit(1)
}
console.log(`OK carte différée (${iframes.length} iframe)`)
