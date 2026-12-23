// Générateur SEO statique de la vitrine (Priorité 1), Node ESM pur, sans dépendance.
// Lit les articles publiés (fichier JSON ou catalogue_public en lecture seule) et génère dans --sortie :
//   rayon/<slug>/index.html et article/<slug>/index.html (title, description, canonical, og:image absolue,
//   JSON-LD Product + Offer MAD + alternateName darija + BreadcrumbList), puis met à jour sitemap.xml et llms-full.txt.
// Sans article publié (cas actuel), il ne crée ni ne modifie rien.
// Usage :
//   node outils/seo/generer-seo.mjs --entree articles.json --sortie _site
//   node outils/seo/generer-seo.mjs --source --sortie _site     (GET catalogue_public, aucune écriture en base)
//   node outils/seo/generer-seo.mjs --auto-test                 (jeu fictif en mémoire, dossier temporaire supprimé)
// Le dossier outils/ est exclu du site publié (--exclude outils dans publier-pages.yml).
import { readFileSync, writeFileSync, mkdirSync, existsSync, mkdtempSync, rmSync, copyFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const RACINE = fileURLToPath(new URL('../../', import.meta.url))
const SITE = 'https://tifawintemara.github.io'
const IMAGE_PAR_DEFAUT = SITE + '/img/og-riad-souk-2026-12-16.jpg?v=2'
const DEBUT = '<!-- catalogue:debut -->'
const FIN = '<!-- catalogue:fin -->'
const FIN_SCRIPT = '<' + '/script>'

// Constantes lues dans index.html : la vitrine reste la source unique (rayons, WhatsApp, Supabase).
export function constantes(html) {
  const chaine = (nom) => {
    const m = html.match(new RegExp('const ' + nom + ' = (?:SB \\+ )?"([^"]*)";'))
    if (!m) throw new Error('index.html : constante ' + nom + ' introuvable')
    return m[1]
  }
  const cat = html.match(/const CAT2R = (\{[^\n]*\});/)
  const ray = html.match(/const RAYONS = (\[[\s\S]*?\n\]);/)
  if (!cat || !ray) throw new Error('index.html : CAT2R ou RAYONS introuvable')
  const SB = chaine('SB')
  return {
    WA: chaine('WA'),
    SB,
    SB_KEY: chaine('SB_KEY'),
    PHOTO_PUB: SB + chaine('PHOTO_PUB'),
    CAT2R: JSON.parse(cat[1]),
    RAYONS: JSON.parse(ray[1].replace(/([{,]\s*)(\w+):/g, '$1"$2":')),
  }
}

export const slugifier = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/&/g, ' et ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'article'
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c])
const montant = (n) => String(Math.round(n * 100) / 100) + ' DH'
const courte = (s, n = 155) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s }
const jsonld = (o) => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + FIN_SCRIPT

// Articles publiés -> modèle interne. Un article sans nom est ignoré ; sans prix > 0, pas d'Offer (prix sur demande).
export function normaliser(lignes, c) {
  const rayons = new Map(c.RAYONS.map((r) => [r.id, { ...r, slug: slugifier(r.nom) }]))
  const pris = new Set()
  return [...lignes]
    .filter((a) => a && String(a.nom ?? '').trim())
    .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0) || String(a.id).localeCompare(String(b.id)))
    .map((a) => {
      const nom = String(a.nom).trim()
      let slug = slugifier(nom)
      for (let i = 2; pris.has(slug); i++) slug = slugifier(nom) + '-' + i
      pris.add(slug)
      const prix = a.prix_vente_dh == null ? NaN : Number(a.prix_vente_dh)
      const stock = a.stock == null ? null : Number(a.stock)
      const photo = Array.isArray(a.photos) && a.photos[0] ? c.PHOTO_PUB + a.photos[0] : null
      return {
        id: String(a.id), nom, slug,
        nomDar: String(a.nom_dar ?? '').trim() || null,
        description: String(a.description ?? '').trim(),
        prix: Number.isFinite(prix) && prix > 0 ? prix : null,
        stock: Number.isFinite(stock) ? stock : null,
        photo,
        rayon: rayons.get(c.CAT2R[a.categorie]) || rayons.get('maison'),
      }
    })
}

function page({ titre, description, chemin, image, donnees, corps }) {
  const url = SITE + chemin
  return '<!DOCTYPE html>\n<html lang="fr">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<title>' + esc(titre) + '</title>\n<meta name="description" content="' + esc(description) + '">\n' +
    '<link rel="canonical" href="' + esc(url) + '">\n<meta property="og:type" content="website">\n<meta property="og:locale" content="fr_MA">\n' +
    '<meta property="og:site_name" content="Tifawin Temara">\n<meta property="og:title" content="' + esc(titre) + '">\n' +
    '<meta property="og:description" content="' + esc(description) + '">\n<meta property="og:url" content="' + esc(url) + '">\n' +
    '<meta property="og:image" content="' + esc(image) + '">\n<meta name="twitter:card" content="summary_large_image">\n' +
    '<meta name="twitter:image" content="' + esc(image) + '">\n<link rel="icon" href="/favicon.svg" type="image/svg+xml">\n<link rel=\"preload\" href=\"/polices/baloo-bhaijaan-2.woff2\" as=\"font\" type=\"font/woff2\" crossorigin>\n<link rel=\"preload\" href=\"/polices/cairo.woff2\" as=\"font\" type=\"font/woff2\" crossorigin>\n' +
    '<meta name="theme-color" content="#14352C">\n' + jsonld(donnees) + '\n' +
    '<style>@font-face{font-family:\"Baloo Bhaijaan 2\";src:url(\"/polices/baloo-bhaijaan-2.woff2\") format(\"woff2\");font-weight:400 800;font-style:normal;font-display:swap}\n@font-face{font-family:\"Cairo\";src:url(\"/polices/cairo.woff2\") format(\"woff2\");font-weight:200 1000;font-style:normal;font-display:swap}body{margin:0;font-family:\"Cairo\",ui-sans-serif,system-ui,\"Segoe UI\",Tahoma,sans-serif;background:#FBF6EB;color:#14110E;line-height:1.55;padding:2rem 1.2rem 4rem}main{max-width:40rem;margin:auto}h1{font-size:1.8rem;letter-spacing:-.03em;font-family:\"Baloo Bhaijaan 2\",\"Cairo\",ui-sans-serif,system-ui,\"Segoe UI\",Tahoma,sans-serif;font-weight:700;line-height:1.25}a{color:#1F5346}p,li{color:#3E3A32}img{max-width:100%;height:auto;border-radius:12px}nav{margin-bottom:1.5rem}</style>\n' +
    '</head>\n<body>\n<main>\n' + corps + '\n</main>\n</body>\n</html>\n'
}

const ariane = (elements) => ({
  '@type': 'BreadcrumbList',
  itemListElement: elements.map(([nom, chemin], i) => ({ '@type': 'ListItem', position: i + 1, name: nom, item: SITE + chemin })),
})

function pageArticle(a, c) {
  const chemin = '/article/' + a.slug + '/'
  const cheminRayon = '/rayon/' + a.rayon.slug + '/'
  const image = a.photo || IMAGE_PAR_DEFAUT
  const prixTexte = a.prix == null ? 'Prix sur demande' : montant(a.prix)
  const description = courte(a.nom + (a.nomDar ? ' (' + a.nomDar + ')' : '') + ' · ' + prixTexte + ' chez Tifawin Temara, Massira 1, Témara. ' + (a.description || 'Commande sur WhatsApp.'))
  const produit = {
    '@type': 'Product', '@id': SITE + chemin + '#product', name: a.nom, url: SITE + chemin, sku: a.id, image,
    category: a.rayon.nom, ...(a.nomDar ? { alternateName: a.nomDar } : {}), ...(a.description ? { description: a.description } : {}),
  }
  if (a.prix != null) {
    produit.offers = {
      '@type': 'Offer', url: SITE + chemin, price: a.prix.toFixed(2), priceCurrency: 'MAD',
      ...(a.stock == null ? {} : { availability: a.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/BackOrder' }),
      seller: { '@id': SITE + '/#store' },
    }
  }
  const wa = 'https://wa.me/' + c.WA + '?text=' + encodeURIComponent('Bonjour, je souhaite commander : ' + a.nom)
  const corps = '<nav><a href="/">Tifawin Temara</a> › <a href="' + cheminRayon + '">' + esc(a.rayon.nom) + '</a></nav>\n' +
    '<h1>' + esc(a.nom) + '</h1>\n' + (a.nomDar ? '<p lang="ar" dir="rtl">' + esc(a.nomDar) + '</p>\n' : '') +
    (a.photo ? '<img src="' + esc(a.photo) + '" alt="' + esc(a.nom) + '" loading="lazy">\n' : '') +
    '<p><strong>' + esc(prixTexte) + '</strong>' + (a.stock != null && a.stock <= 0 ? ' · Sur commande' : '') + '</p>\n' +
    (a.description ? '<p>' + esc(a.description) + '</p>\n' : '') +
    '<p><a href="' + esc(wa) + '" rel="noopener noreferrer">Commander sur WhatsApp</a></p>\n' +
    '<p>Retrait à Massira 1 : paiement au comptoir. Livraison, Témara comprise : 100 % payé d’avance par Wafacash ou Cash Plus. Aucun paiement en ligne.</p>'
  return {
    chemin, image: a.photo,
    html: page({
      titre: a.nom + ' · ' + prixTexte + ' · Tifawin Temara', description, chemin, image,
      donnees: { '@context': 'https://schema.org', '@graph': [produit, ariane([['Tifawin Temara', '/'], [a.rayon.nom, cheminRayon], [a.nom, chemin]])] },
      corps,
    }),
  }
}

function pageRayon(rayon, articles) {
  const chemin = '/rayon/' + rayon.slug + '/'
  const description = courte(rayon.nom + ' chez Tifawin Temara, Massira 1, Témara : ' + articles.map((a) => a.nom).join(', ') + '.')
  const liste = {
    '@type': 'ItemList', '@id': SITE + chemin + '#liste', name: rayon.nom,
    itemListElement: articles.map((a, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + '/article/' + a.slug + '/', name: a.nom })),
  }
  const corps = '<nav><a href="/">Tifawin Temara</a></nav>\n<h1>' + esc(rayon.nom) + '</h1>\n<ul>\n' +
    articles.map((a) => '<li><a href="/article/' + a.slug + '/">' + esc(a.nom) + '</a> · ' + esc(a.prix == null ? 'Prix sur demande' : montant(a.prix)) + '</li>').join('\n') + '\n</ul>'
  return {
    chemin,
    html: page({
      titre: rayon.nom + ' · Tifawin Temara, Massira 1, Témara', description, chemin, image: articles.find((a) => a.photo)?.photo || IMAGE_PAR_DEFAUT,
      donnees: { '@context': 'https://schema.org', '@graph': [liste, ariane([['Tifawin Temara', '/'], [rayon.nom, chemin]])] },
      corps,
    }),
  }
}

function majSitemap(plan, pages, jour) {
  const garde = plan.replace(/\s*<url>\s*<loc>https:\/\/tifawintemara\.github\.io\/(?:rayon|article)\/[\s\S]*?<\/url>/g, '')
  const blocs = pages.map((p) => '  <url>\n    <loc>' + xml(SITE + p.chemin) + '</loc>\n    <lastmod>' + jour + '</lastmod>\n    <changefreq>weekly</changefreq>\n' +
    (p.image ? '    <image:image><image:loc>' + xml(p.image) + '</image:loc></image:image>\n' : '') + '  </url>').join('\n')
  if (!garde.includes('</urlset>')) throw new Error('sitemap.xml : </urlset> absent')
  return garde.replace(/\s*<\/urlset>\s*$/, '\n' + (blocs ? blocs + '\n' : '') + '</urlset>\n')
}

function majLlms(texte, articles) {
  const i = texte.indexOf(DEBUT), j = texte.indexOf(FIN)
  if (i < 0 || j < i) throw new Error('llms-full.txt : repères ' + DEBUT + ' / ' + FIN + ' absents')
  const parRayon = new Map()
  for (const a of articles) parRayon.set(a.rayon.nom, [...(parRayon.get(a.rayon.nom) || []), a])
  const md = [...parRayon].map(([nom, liste]) => '### ' + nom + '\n\n' + liste.map((a) =>
    '- [' + a.nom + '](' + SITE + '/article/' + a.slug + '/) : ' + (a.prix == null ? 'prix sur demande' : montant(a.prix)) +
    (a.nomDar ? ' · darija : ' + a.nomDar : '') + (a.stock != null && a.stock <= 0 ? ' · sur commande' : '') +
    (a.description ? ' · ' + a.description.replace(/\s+/g, ' ') : '')).join('\n')).join('\n\n')
  return texte.slice(0, i + DEBUT.length) + '\n' + md + '\n' + texte.slice(j)
}

// Génère dans sortie. Retourne la liste des chemins créés ; ne touche à rien sans article.
export function generer({ lignes, sortie, html, jour = new Date().toISOString().slice(0, 10) }) {
  const c = constantes(html)
  const articles = normaliser(lignes, c)
  if (!articles.length) return []
  if (!sortie) throw new Error('--sortie obligatoire pour générer des pages')
  const pages = articles.map((a) => pageArticle(a, c))
  const rayons = [...new Map(articles.map((a) => [a.rayon.slug, a.rayon])).values()]
  const pagesRayon = rayons.map((r) => pageRayon(r, articles.filter((a) => a.rayon.slug === r.slug)))
  for (const d of ['rayon', 'article']) rmSync(join(sortie, d), { recursive: true, force: true })
  for (const p of [...pagesRayon, ...pages]) {
    const dossier = join(sortie, ...p.chemin.split('/').filter(Boolean))
    if (relative(sortie, dossier).startsWith('..')) throw new Error('chemin hors sortie : ' + p.chemin)
    mkdirSync(dossier, { recursive: true })
    writeFileSync(join(dossier, 'index.html'), p.html)
  }
  const plan = join(sortie, 'sitemap.xml'), llms = join(sortie, 'llms-full.txt')
  writeFileSync(plan, majSitemap(readFileSync(plan, 'utf8'), [...pagesRayon, ...pages], jour))
  writeFileSync(llms, majLlms(readFileSync(llms, 'utf8'), articles))
  return [...pagesRayon, ...pages].map((p) => p.chemin)
}

async function lireSource(c) {
  const url = c.SB + '/rest/v1/catalogue_public?select=id,nom,description,prix_vente_dh,categorie,ordre,photos,coup_de_coeur,stock&order=ordre'
  const r = await fetch(url, { method: 'GET', headers: { apikey: c.SB_KEY, Authorization: 'Bearer ' + c.SB_KEY } })
  if (!r.ok) throw new Error('catalogue_public : HTTP ' + r.status)
  const d = await r.json()
  if (!Array.isArray(d)) throw new Error('catalogue_public : réponse inattendue')
  return d
}

// Vérifie qu'un XML est bien formé (balises équilibrées), sans dépendance.
export function xmlBienForme(s) {
  const pile = []
  const corps = s.replace(/^<\?xml[^>]*\?>/, '').replace(/<!--[\s\S]*?-->/g, '')
  for (const m of corps.matchAll(/<(\/?)([A-Za-z][\w:.-]*)[^>]*?(\/?)>/g)) {
    if (m[3]) continue
    if (!m[1]) pile.push(m[2])
    else if (pile.pop() !== m[2]) return false
  }
  return pile.length === 0 && !/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;)/.test(corps)
}

function autoTest() {
  const erreurs = []
  const verifier = (ok, msg) => { if (!ok) erreurs.push(msg) }
  const html = readFileSync(join(RACINE, 'index.html'), 'utf8')
  const avant = ['index.html', 'sitemap.xml', 'llms-full.txt'].map((f) => readFileSync(join(RACINE, f), 'utf8'))
  const tmp = mkdtempSync(join(tmpdir(), 'tifawin-seo-'))
  try {
    for (const f of ['sitemap.xml', 'llms-full.txt']) copyFileSync(join(RACINE, f), join(tmp, f))
    const plan0 = readFileSync(join(tmp, 'sitemap.xml'), 'utf8')

    // 1) Zéro article : rien créé, rien modifié.
    verifier(generer({ lignes: [], sortie: tmp, html }).length === 0, '0 article : des pages ont été générées')
    verifier(readdirSync(tmp).sort().join() === 'llms-full.txt,sitemap.xml', '0 article : fichiers créés dans la sortie')
    verifier(readFileSync(join(tmp, 'sitemap.xml'), 'utf8') === plan0, '0 article : sitemap.xml modifié')

    // 2) Deux articles fictifs, en mémoire uniquement.
    const lignes = [
      { id: 'test-1', nom: 'Théière test', nom_dar: 'براد تجريبي', description: 'Article fictif de test.', prix_vente_dh: 45, categorie: 'Thé & café', ordre: 1, photos: ['test/theiere.webp'], stock: 3 },
      { id: 'test-2', nom: 'Poêle test', nom_dar: 'مقلاة تجريبية', description: '', prix_vente_dh: 120.5, categorie: 'Cuisson', ordre: 2, photos: [], stock: 0 },
    ]
    const chemins = generer({ lignes, sortie: tmp, html, jour: '2026-12-12' })
    const attendus = ['/rayon/the-et-cafe/', '/rayon/cuisson/', '/article/theiere-test/', '/article/poele-test/']
    verifier(JSON.stringify([...chemins].sort()) === JSON.stringify([...attendus].sort()), 'pages générées : ' + chemins.join(', '))
    const ld = (h) => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]))
    for (const ch of attendus) {
      const f = join(tmp, ...ch.split('/').filter(Boolean), 'index.html')
      if (!existsSync(f)) { erreurs.push(ch + ' absent'); continue }
      const h = readFileSync(f, 'utf8')
      verifier(/<title>[^<]+<\/title>/.test(h), ch + ' : <title> absent')
      verifier(/<meta name="description" content="[^"]+">/.test(h), ch + ' : meta description absente')
      verifier(h.includes('<link rel="canonical" href="' + SITE + ch + '">'), ch + ' : canonical incorrect')
      verifier(/<meta property="og:image" content="https:\/\/[^"]+">/.test(h), ch + ' : og:image non absolue')
      let blocs = []
      try { blocs = ld(h) } catch (e) { erreurs.push(ch + ' : JSON-LD invalide (' + e.message + ')') }
      const graphe = blocs.flatMap((b) => b['@graph'] || [b])
      const fil = graphe.find((n) => n['@type'] === 'BreadcrumbList')
      verifier(fil && fil.itemListElement.length === (ch.startsWith('/article/') ? 3 : 2) && fil.itemListElement.every((e) => e.item.startsWith(SITE + '/')), ch + ' : BreadcrumbList incorrect')
      if (ch.startsWith('/article/')) {
        const p = graphe.find((n) => n['@type'] === 'Product')
        const ref = lignes.find((l) => ch.includes(slugifier(l.nom)))
        verifier(p && p.name === ref.nom, ch + ' : Product absent ou mal nommé')
        verifier(p?.alternateName === ref.nom_dar, ch + ' : alternateName darija (nom_dar) absent')
        verifier(p?.offers?.['@type'] === 'Offer' && p.offers.priceCurrency === 'MAD' && Number(p.offers.price) === ref.prix_vente_dh, ch + ' : Offer MAD incorrecte')
        verifier(p?.offers?.availability === (ref.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/BackOrder'), ch + ' : disponibilité incorrecte')
        verifier(/^https:\/\//.test(p?.image), ch + ' : image du Product non absolue')
      }
    }
    const plan = readFileSync(join(tmp, 'sitemap.xml'), 'utf8')
    verifier(xmlBienForme(plan), 'sitemap.xml généré mal formé')
    for (const ch of attendus) verifier(plan.includes('<loc>' + SITE + ch + '</loc>'), 'sitemap.xml : ' + ch + ' absent')
    verifier(plan.split('<url>').length - 1 === (plan0.split('<url>').length - 1) + attendus.length, 'sitemap.xml : nombre d’URL incorrect')
    verifier(plan.split('<url>').length === plan.split('<lastmod>').length, 'sitemap.xml : <lastmod> manquant')
    const llms = readFileSync(join(tmp, 'llms-full.txt'), 'utf8')
    verifier(llms.includes('[Théière test](' + SITE + '/article/theiere-test/) : 45 DH · darija : براد تجريبي'), 'llms-full.txt : article 1 absent')
    verifier(llms.includes('[Poêle test](' + SITE + '/article/poele-test/) : 120.5 DH'), 'llms-full.txt : article 2 absent')

    // 3) Idempotence : une seconde génération donne exactement le même résultat.
    generer({ lignes, sortie: tmp, html, jour: '2026-12-12' })
    verifier(readFileSync(join(tmp, 'sitemap.xml'), 'utf8') === plan, 'seconde génération : sitemap.xml différent')
    verifier(readFileSync(join(tmp, 'llms-full.txt'), 'utf8') === llms, 'seconde génération : llms-full.txt différent')
  } catch (e) {
    erreurs.push('exception : ' + e.message)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
  verifier(!existsSync(tmp), 'dossier temporaire non supprimé : ' + tmp)
  const apres = ['index.html', 'sitemap.xml', 'llms-full.txt'].map((f) => readFileSync(join(RACINE, f), 'utf8'))
  verifier(apres.every((t, i) => t === avant[i]), 'le site du dépôt a été modifié par le test')
  verifier(!existsSync(join(RACINE, 'rayon')) && !existsSync(join(RACINE, 'article')), 'pages générées dans le dépôt')
  if (erreurs.length) { console.error('ÉCHEC auto-test générateur SEO :\n- ' + erreurs.join('\n- ')); process.exit(1) }
  console.log('OK auto-test générateur SEO : 0 article = 0 écriture, 4 pages + Product/Offer MAD/nom_dar + BreadcrumbList + sitemap valide, idempotent, /tmp nettoyé')
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2)
  const val = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined }
  if (args.includes('--auto-test')) autoTest()
  else {
    const html = readFileSync(join(RACINE, 'index.html'), 'utf8')
    const entree = val('--entree')
    const lignes = args.includes('--source') ? await lireSource(constantes(html)) : entree ? JSON.parse(readFileSync(entree, 'utf8')) : null
    if (!Array.isArray(lignes)) { console.error('Usage : --entree articles.json | --source, avec --sortie <dossier> ; ou --auto-test'); process.exit(2) }
    const chemins = generer({ lignes, sortie: val('--sortie'), html })
    console.log(chemins.length ? 'OK : ' + chemins.length + ' page(s) générée(s), sitemap.xml et llms-full.txt mis à jour' : 'Aucun article publié : rien n’est généré, le site reste inchangé')
  }
}
