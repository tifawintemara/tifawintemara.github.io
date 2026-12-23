// Règle : SEO / GEO de la vitrine (Priorités 0 et 1).
// 1) og:image, twitter:image et image du JSON-LD en URL absolue ;
// 2) chaque photo d'article porte le nom de l'article dans alt (jamais alt="") ;
// 3) /favicon.ico existe à la racine et est un fichier ICO valide ;
// 4) sitemap.xml contient des <lastmod> AAAA-MM-JJ, mis à jour automatiquement à chaque publication ;
// 5) un seul JSON-LD @graph relié par @id : #organization, #store, #catalog, #website, #webpage, sans lien cassé,
//    avec adresse et téléphone identiques à ceux affichés sur la page ;
// 6) /llms.txt et /llms-full.txt présents, fidèles à la vitrine, annoncés par <link rel="alternate"> ;
// 7) le générateur outils/seo/generer-seo.mjs passe son auto-test.
import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const racine = new URL('../../', import.meta.url)
const chemin = (p) => new URL(p, racine)
const erreurs = []

// 1) Images de partage en URL absolue
const html = readFileSync(chemin('index.html'), 'utf8')
const meta = (attr, nom) => (html.match(new RegExp('<meta\\s+' + attr + '="' + nom + '"\\s+content="([^"]*)"')) || [])[1]
// og:image et twitter:image : URL absolues du site ; le fichier pointé et la cible commune sont vérifiés plus bas (aucun nom de fichier imposé).
for (const [quoi, u] of [['og:image', meta('property', 'og:image')], ['twitter:image', meta('name', 'twitter:image')]])
  if (!u || !u.startsWith('https://tifawintemara.github.io/')) erreurs.push(quoi + ' = ' + u + ' (URL absolue https://tifawintemara.github.io/… attendue)')
const blocsLd = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1])
let graphe = null
if (blocsLd.length !== 1) erreurs.push(blocsLd.length + ' bloc(s) JSON-LD dans index.html (attendu : un seul @graph)')
else {
  try {
    const donnees = JSON.parse(blocsLd[0])
    if (donnees['@context'] !== 'https://schema.org' || !Array.isArray(donnees['@graph'])) erreurs.push('JSON-LD : @context https://schema.org et @graph attendus')
    else graphe = donnees['@graph']
  } catch (e) { erreurs.push('JSON-LD invalide : ' + e.message) }
}
// Le fichier réellement pointé par og:image doit exister (paramètres ?v=… ignorés), et twitter:image doit viser la même cible.
{
  const SITE = 'https://tifawintemara.github.io/'
  const og = meta('property', 'og:image'), tw = meta('name', 'twitter:image')
  const cible = (u) => { if (!u || !u.startsWith(SITE)) return null; const r = decodeURIComponent(u.slice(SITE.length).split('?')[0].split('#')[0]); return r && !r.includes('..') ? r : null }
  const fOg = cible(og), fTw = cible(tw)
  if (!og) erreurs.push('og:image absent')
  else if (!fOg) erreurs.push('og:image doit être une URL absolue du site vers un fichier : ' + og)
  else if (!existsSync(chemin(fOg))) erreurs.push('fichier pointé par og:image absent : ' + fOg)
  if (!tw) erreurs.push('twitter:image absent')
  else if (!fTw) erreurs.push('twitter:image doit être une URL absolue du site vers un fichier : ' + tw)
  if (fOg && fTw && fOg !== fTw) erreurs.push('twitter:image (' + fTw + ') ne vise pas la même cible que og:image (' + fOg + ')')
}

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

// 5) Graphe d'entités JSON-LD relié par @id
const ID = (s) => 'https://tifawintemara.github.io/#' + s
if (graphe) {
  const noeuds = new Map()
  for (const n of graphe) {
    if (!n || typeof n['@id'] !== 'string' || !n['@type']) { erreurs.push('JSON-LD : nœud sans @id ou @type'); continue }
    if (noeuds.has(n['@id'])) erreurs.push('JSON-LD : @id en double ' + n['@id'])
    noeuds.set(n['@id'], n)
  }
  const attendu = { organization: 'Organization', store: 'HomeGoodsStore', catalog: 'OfferCatalog', website: 'WebSite', webpage: 'WebPage' }
  for (const [cle, type] of Object.entries(attendu)) {
    const n = noeuds.get(ID(cle))
    if (!n) erreurs.push('JSON-LD : ' + ID(cle) + ' absent')
    else if (n['@type'] !== type) erreurs.push('JSON-LD : ' + ID(cle) + ' doit être de type ' + type + ' (trouvé ' + n['@type'] + ')')
  }
  const refs = []
  const parcourir = (v) => {
    if (Array.isArray(v)) return v.forEach(parcourir)
    if (v && typeof v === 'object') {
      if (Object.keys(v).length === 1 && typeof v['@id'] === 'string') refs.push(v['@id'])
      Object.values(v).forEach(parcourir)
    }
  }
  parcourir(graphe)
  for (const r of refs) if (!noeuds.has(r)) erreurs.push('JSON-LD : lien @id cassé vers ' + r)
  const liens = [['store', 'parentOrganization', 'organization'], ['store', 'hasOfferCatalog', 'catalog'], ['website', 'publisher', 'organization'], ['webpage', 'isPartOf', 'website'], ['webpage', 'about', 'store']]
  for (const [de, prop, vers] of liens) if (noeuds.get(ID(de))?.[prop]?.['@id'] !== ID(vers)) erreurs.push('JSON-LD : ' + de + '.' + prop + ' doit pointer vers ' + ID(vers))
  const store = noeuds.get(ID('store'))
  if (store) {
    if (store.image !== meta('property', 'og:image')) erreurs.push('JSON-LD image = ' + store.image + ' (doit être la même que og:image : ' + meta('property', 'og:image') + ')')
    if (store.currenciesAccepted !== 'MAD') erreurs.push('JSON-LD : currenciesAccepted doit valoir MAD')
    const zones = [].concat(store.areaServed || [])
    if (!zones.some((z) => z && (z.identifier === 'MA' || z.name === 'Maroc'))) erreurs.push('JSON-LD : areaServed doit inclure le Maroc')
    const wa = (html.match(/const WA = "(\d+)";/) || [])[1]
    if (store.telephone !== '+' + wa) erreurs.push('JSON-LD : telephone ' + store.telephone + ' différent du WhatsApp affiché (+' + wa + ')')
    const rue = store.address?.streetAddress
    if (!rue || !html.includes(rue + ', ' + store.address.addressLocality)) erreurs.push('JSON-LD : adresse absente du texte visible (' + rue + ')')
  }
  for (const k of ['organization', 'website', 'webpage']) {
    const n = noeuds.get(ID(k))
    if (n && n.url !== 'https://tifawintemara.github.io/') erreurs.push('JSON-LD : ' + k + '.url doit être https://tifawintemara.github.io/')
  }
  const pieces = noeuds.get(ID('catalog'))?.itemListElement || []
  if (!pieces.length) erreurs.push('JSON-LD : #catalog sans itemListElement')
  for (const p of pieces) {
    const ancre = (p.item?.url || '').split('#')[1]
    if (!ancre || !html.includes('id="' + ancre + '"')) erreurs.push('JSON-LD : pièce « ' + (p.item?.name || '?') + ' » sans section #' + ancre + ' sur la page')
  }
}

// 6) /llms.txt et /llms-full.txt
const LLMS = 'https://tifawintemara.github.io/llms.txt'
if (!/<link rel="alternate" type="text\/plain" href="https:\/\/tifawintemara\.github\.io\/llms\.txt"[^>]*>/.test(html.split('</head>')[0])) erreurs.push('index.html : <link rel="alternate" type="text/plain" href="' + LLMS + '"> absent du <head>')
const mentions = readFileSync(chemin('mentions.html'), 'utf8')
const visible = html + mentions
for (const [f, obligatoires] of [
  ['llms.txt', ['# Tifawin Temara', 'https://tifawintemara.github.io/mentions.html', 'https://tifawintemara.github.io/sitemap.xml', 'https://tifawintemara.github.io/llms-full.txt']],
  ['llms-full.txt', ['# Tifawin Temara', '<!-- catalogue:debut -->', '<!-- catalogue:fin -->']],
]) {
  if (!existsSync(chemin(f))) { erreurs.push(f + ' absent à la racine'); continue }
  const t = readFileSync(chemin(f), 'utf8')
  if (!t.startsWith('# Tifawin Temara')) erreurs.push(f + ' : doit commencer par « # Tifawin Temara »')
  for (const o of obligatoires) if (!t.includes(o)) erreurs.push(f + ' : « ' + o + ' » absent')
  // Aucun fait inventé : coordonnées et règles citées doivent figurer sur la vitrine ou les mentions.
  for (const fait of ['876, rue Tantan, Massira 1', '06 41 17 80 38', 'https://wa.me/212641178038', 'https://www.instagram.com/tifawintemara/', 'https://www.facebook.com/806212702576789', 'https://maps.app.goo.gl/xL4tgYLpPGDwKBeL8', 'Wafacash', 'Cash Plus', '300 DH', '100 %']) {
    if (!t.includes(fait)) erreurs.push(f + ' : « ' + fait + ' » absent')
    if (!visible.includes(fait)) erreurs.push(f + ' : « ' + fait + ' » ne figure plus sur la vitrine, mettre ' + f + ' à jour')
  }
  const telephones = t.match(/(?:\+212|\b0)[ \d]{9,}\d/g) || []
  for (const n of telephones) if (n.replace(/\D/g, '').slice(-9) !== '641178038') erreurs.push(f + ' : numéro inconnu de la vitrine ' + n)
}

// 7) Générateur de pages statiques
try {
  execFileSync(process.execPath, [new URL('outils/seo/generer-seo.mjs', racine).pathname, '--auto-test'], { stdio: 'pipe', encoding: 'utf8' })
} catch (e) { erreurs.push('outils/seo/generer-seo.mjs --auto-test : ' + ((e.stderr || '') + (e.stdout || '')).trim()) }

if (erreurs.length) {
  console.error('ÉCHEC SEO vitrine :\n- ' + erreurs.join('\n- '))
  process.exit(1)
}
console.log('OK SEO vitrine : images de partage absolues, ' + photos.length + ' photos d’articles avec alt, favicon.ico valide, sitemap à jour, @graph relié (' + graphe.length + ' nœuds), llms.txt et llms-full.txt fidèles, générateur testé')
