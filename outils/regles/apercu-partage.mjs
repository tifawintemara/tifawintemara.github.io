// Règle : image d'aperçu de partage (og:image), 2026-12-16.
// 1. og:image et twitter:image sont des URL absolues https du site et pointent vers le même fichier ;
// 2. le fichier existe dans le dépôt (paramètres ?v=… ignorés) ;
// 3. c'est un JPEG de 1200×630 px ;
// 4. il pèse moins de 300 Ko (WhatsApp n'affiche pas toujours les aperçus lourds, SVG ou WebP) ;
// 5. og:image:type, s'il est présent, vaut image/jpeg ; og:image:width/height, s'ils sont présents, valent 1200 et 630.
import { readFileSync, existsSync, statSync } from 'node:fs'

const racine = new URL('../../', import.meta.url)
const html = readFileSync(new URL('index.html', racine), 'utf8')
const meta = (attr, nom) => (html.match(new RegExp('<meta\\s+' + attr + '="' + nom + '"\\s+content="([^"]*)"')) || [])[1]
const erreurs = []
const SITE = 'https://tifawintemara.github.io/'
const og = meta('property', 'og:image')
const tw = meta('name', 'twitter:image')

if (!og) erreurs.push('og:image absent')
else if (!og.startsWith(SITE)) erreurs.push('og:image n\'est pas une URL absolue du site : ' + og)
if (og && tw !== og) erreurs.push('twitter:image (' + tw + ') différent de og:image (' + og + ')')

if (og && og.startsWith(SITE)) {
  const rel = decodeURIComponent(og.slice(SITE.length).split('?')[0].split('#')[0])
  const f = new URL(rel, racine)
  if (!existsSync(f)) erreurs.push('fichier d\'aperçu absent : ' + rel)
  else {
    const taille = statSync(f).size
    if (taille >= 300 * 1024) erreurs.push(rel + ' pèse ' + taille + ' octets (moins de 300 Ko attendu)')
    const b = readFileSync(f)
    if (!(b.length > 4 && b[0] === 0xff && b[1] === 0xd8)) erreurs.push(rel + ' n\'est pas un JPEG')
    else {
      let i = 2, dim = null
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue }
        const m = b[i + 1]
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue }
        const len = b.readUInt16BE(i + 2)
        if ((m >= 0xc0 && m <= 0xc3) || (m >= 0xc5 && m <= 0xc7) || (m >= 0xc9 && m <= 0xcb) || (m >= 0xcd && m <= 0xcf)) { dim = { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }; break }
        i += 2 + len
      }
      if (!dim) erreurs.push(rel + ' : dimensions JPEG illisibles')
      else if (dim.w !== 1200 || dim.h !== 630) erreurs.push(rel + ' mesure ' + dim.w + '×' + dim.h + ' (1200×630 attendu)')
      else console.log(rel + ' : JPEG ' + dim.w + '×' + dim.h + ', ' + Math.round(taille / 1024) + ' Ko')
    }
  }
}
const type = meta('property', 'og:image:type')
if (type && type !== 'image/jpeg') erreurs.push('og:image:type = ' + type + ' (image/jpeg attendu)')
const w = meta('property', 'og:image:width'), h = meta('property', 'og:image:height')
if (w && w !== '1200') erreurs.push('og:image:width = ' + w)
if (h && h !== '630') erreurs.push('og:image:height = ' + h)

if (erreurs.length) { console.log('ÉCHEC image d\'aperçu :\n  ' + erreurs.join('\n  ')); process.exit(1) }
console.log('OK image d\'aperçu : og:image existe, JPEG 1200×630, moins de 300 Ko')
