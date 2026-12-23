// Règle : l'image d'accueil préchargée doit être choisie comme l'image affichée.
// Sinon le navigateur télécharge deux fichiers (ex. 960 puis 1440 sur ordinateur).
import { readFileSync } from 'node:fs'

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const attr = (tag, nom) => (tag.match(new RegExp(`\\s${nom}="([^"]*)"`)) || [])[1]
const lien = (html.match(/<link\b[^>]*rel="preload"[^>]*as="image"[^>]*>/) || [])[0]
const image = (html.match(/<img\b[^>]*fetchpriority="high"[^>]*>/) || [])[0]

const erreurs = []
if (!lien) erreurs.push('aucun <link rel="preload" as="image">')
if (!image) erreurs.push('aucune <img fetchpriority="high">')
if (lien && image) {
  if (attr(lien, 'imagesrcset') !== attr(image, 'srcset')) erreurs.push(`imagesrcset (${attr(lien, 'imagesrcset')}) ≠ srcset (${attr(image, 'srcset')})`)
  if (attr(lien, 'imagesizes') !== attr(image, 'sizes')) erreurs.push(`imagesizes (${attr(lien, 'imagesizes')}) ≠ sizes (${attr(image, 'sizes')})`)
}
if (erreurs.length) {
  console.error('ÉCHEC préchargement de l’image d’accueil :\n- ' + erreurs.join('\n- '))
  process.exit(1)
}
console.log('OK préchargement de l’image d’accueil identique à l’image affichée')
