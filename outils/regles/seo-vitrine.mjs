// Règle : SEO technique de la vitrine (Priorité 0).
// 1) og:image, twitter:image et image du JSON-LD en URL absolue ;
// 2) chaque photo d'article porte le nom de l'article dans alt (jamais alt="") ;
// 3) /favicon.ico existe à la racine et est un fichier ICO valide ;
// 4) sitemap.xml contient des <lastmod> AAAA-MM-JJ, mis à jour automatiquement à chaque publication.
import { readFileSync, existsSync } from 'node:fs'

const racine = new URL('../../', import.meta.url)
const chemin = (p) => new URL(p, racine)
const IMAGE = 'https://tifawintemara.github.io/img/og-tifawin.jpg'
const erreurs = []

// 1) Images de partage en URL absolue
const html = readFileSync(chemin('index.html'), 'utf8')
const meta = (attr, nom) => (html.match(new RegExp('<meta\\s+' + attr + '="' + nom + '"\\s+content="([^"]*)"')) || [])[1]
if (meta('property', 'og:image') !== IMAGE) erreurs.push('og:image = ' + meta('property', 'og:image') + ' (attendu ' + IMAGE + ')')
if (meta('name', 'twitter:image') !== IMAGE) erreurs.push('twitter:image = ' + meta('name', 'twitter:image') + ' (attendu ' + IMAGE + ')')
const ld = (html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1]
if (!ld) erreurs.push('JSON-LD introuvable')
else {
  try {
    const donnees = JSON.parse(ld)
    if (donnees.image !== IMAGE) erreurs.push('JSON-LD image = ' + donnees.image + ' (attendu ' + IMAGE + ')')
  } catch (e) { erreurs.push('JSON-LD invalide : ' + e.message) }
}
if (!existsSync(chemin('img/og-tifawin.jpg'))) erreurs.push('img/og-tifawin.jpg absent')

// 2) alt = nom de l'article sur toutes les photos d'articles
// Photos d'articles = balises <img> à source dynamique, hors images d'ambiance de picture() (src="${a.src}").
const photos = (html.match(/<img\b[^>]*>/g) || []).filter((t) => /\ssrc="\$\{(?!a\.src\})/.test(t))
if (photos.length < 4) erreurs.push(photos.length + ' photo(s) d’article trouvée(s), au moins 4 attendues (panier, cartes, catalogue, fiche)')
for (const t of photos) {
  if (!/\salt="\$\{esc\(p\.nom\)\}"/.test(t)) erreurs.push('photo d’article sans alt = nom de l’article : ' + t)
}

// 3) favicon.ico valide
if (!existsSync(chemin('favicon.ico'))) erreurs.push('favicon.ico absent à la racine')
else {
  const ico = readFileSync(chemin('favicon.ico'))
  const n = ico.length >= 6 ? ico.readUInt16LE(4) : 0
  if (ico.length < 22 || ico.readUInt32BE(0) !== 0x00000100) erreurs.push('favicon.ico : en-tête ICO 00 00 01 00 absent')
  else if (n < 1) erreurs.push('favicon.ico : aucune image')
  else {
    for (let i = 0; i < n; i++) {
      const e = 6 + 16 * i
      if (e + 16 > ico.length) { erreurs.push('favicon.ico : répertoire tronqué'); break }
      const taille = ico.readUInt32LE(e + 8), debut = ico.readUInt32LE(e + 12)
      if (!taille || debut + taille > ico.length) erreurs.push('favicon.ico : image ' + (i + 1) + ' hors du fichier')
    }
  }
}

// 4) sitemap.xml et mise à jour automatique de <lastmod>
if (!existsSync(chemin('sitemap.xml'))) erreurs.push('sitemap.xml absent')
else {
  const plan = readFileSync(chemin('sitemap.xml'), 'utf8')
  if (!/<urlset\b[^>]*>[\s\S]*<\/urlset>/.test(plan)) erreurs.push('sitemap.xml : <urlset> absent')
  const dates = [...plan.matchAll(/<lastmod>([^<]*)<\/lastmod>/g)].map((m) => m[1])
  if (!dates.length) erreurs.push('sitemap.xml : aucun <lastmod>')
  for (const d of dates) if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d))) erreurs.push('sitemap.xml : <lastmod> invalide (' + d + ')')
  if (plan.split('<url>').length - 1 !== dates.length) erreurs.push('sitemap.xml : chaque <url> doit avoir son <lastmod>')
}
const publication = '.github/workflows/publier-pages.yml'
if (!existsSync(chemin(publication))) erreurs.push(publication + ' absent')
else {
  const wf = readFileSync(chemin(publication), 'utf8')
  for (const morceau of ['date -u +%F', '<lastmod>', '_site/sitemap.xml', 'actions/upload-pages-artifact', 'actions/deploy-pages'])
    if (!wf.includes(morceau)) erreurs.push(publication + ' : mise à jour automatique de <lastmod> incomplète (« ' + morceau + ' » absent)')
}

if (erreurs.length) {
  console.error('ÉCHEC SEO vitrine :\n- ' + erreurs.join('\n- '))
  process.exit(1)
}
console.log('OK SEO vitrine : images de partage absolues, ' + photos.length + ' photos d’articles avec alt, favicon.ico valide, sitemap à jour')
