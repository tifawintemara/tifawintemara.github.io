// Règle : charte combinée (2026-12-16), polices de boutique (2026-12-23).
// 1. Aucune police chargée chez Google (confidentialité) : les polices sont des fichiers .woff2 hébergés avec le site, avec font-display:swap.
// 2. Polices de site commercial, sans empattement ni calligraphie : aucune police à empattements (Georgia, Times, serif) ni Aref Ruqaa ou Amiri, et chaque pile de polices finit par une police de repli sans empattement.
// 3. La porte d'entrée du riad ne s'affiche que si le script d'en-tête a tourné (classe porte-js) : sans JavaScript, la boutique reste visible.
// 4. La porte, fenêtre modale, garde le clavier dedans et rend le fond inerte.
// 5. Les blocs « À la une » et « Ensembles » restent masqués tant qu'ils n'ont pas de vraies données.
import { readFileSync, existsSync } from "node:fs";

const racine = new URL("../../", import.meta.url);
const lire = (f) => readFileSync(new URL(f, racine), "utf8");
const html = process.argv[2] ? readFileSync(process.argv[2], "utf8") : lire("index.html");
const erreurs = [];
const EMPATTEMENTS = /georgia|times|palatino|iowan|(?<!sans-)\bserif\b|aref ruqaa|amiri/i;

// Pages et modèles : polices locales, swap, pas d'empattements.
const pages = process.argv[2] ? [["index.html", html]] : ["index.html", "suivi.html", "mentions.html", "404.html", "outils/seo/generer-seo.mjs"].map((f) => [f, lire(f)]);
for (const [f, t] of pages) {
  if (/fonts\.googleapis\.com|fonts\.gstatic\.com|fonts\.bunny\.net|use\.typekit/.test(t)) erreurs.push(`${f} : une police est chargée depuis un service externe`);
  if (/Aref Ruqaa|Amiri/.test(t)) erreurs.push(`${f} : police calligraphique (Aref Ruqaa ou Amiri) encore présente`);
  if (/data:font\//.test(t)) erreurs.push(`${f} : police intégrée en base64 encore présente`);
  const faces = t.match(/@font-face\{[^}]*\}/g) || [];
  if (!faces.length) erreurs.push(`${f} : aucune police déclarée (@font-face absent)`);
  for (const face of faces) {
    const nom = (face.match(/font-family:\s*\\?["']([^"'\\]+)/) || [])[1] || "?";
    if (!/font-display:\s*swap/.test(face)) erreurs.push(`${f} : ${nom} sans font-display:swap`);
    const src = face.match(/url\(\s*\\?["']?(\/polices\/[\w.-]+\.woff2)/);
    if (!src) erreurs.push(`${f} : ${nom} n'est pas un fichier local /polices/*.woff2`);
    else if (!process.argv[2] && !existsSync(new URL(src[1].slice(1), racine))) erreurs.push(`${f} : fichier ${src[1]} absent`);
  }
  // piles de polices : déclarations font-family et raccourcis font:, variables --font, --display, --deco
  const sansFaces = t.replace(/@font-face\{[^}]*\}/g, "");
  const piles = [...sansFaces.matchAll(/(?:font-family|--font|--display|--deco)\s*:\s*([^;}]+)/g)].map((m) => m[1]);
  for (const m of sansFaces.matchAll(/[^-\w]font\s*:\s*([^;}]+)/g)) { const v = m[1]; const i = v.search(/[a-z"']/i); if (i >= 0 && /,|sans-serif|system-ui/.test(v)) piles.push(v.slice(i)); }
  for (const p0 of piles) {
    const p = p0.replace(/\\"/g, '"').trim();
    if (/var\(--(font|display|deco)\)$/.test(p) || /monospace\s*$/.test(p)) continue;
    if (EMPATTEMENTS.test(p)) erreurs.push(`${f} : police à empattements ou calligraphique dans « ${p.trim().slice(0, 80)} »`);
    if (!/sans-serif\s*$/.test(p.trim())) erreurs.push(`${f} : pas de police de repli sans empattement dans « ${p.trim().slice(0, 80)} »`);
  }
}

// Préchargement des seules polices du haut de page : chaque police préchargée doit être déclarée.
if (!/<link rel="preload" href="\/polices\/[\w.-]+\.woff2" as="font" type="font\/woff2" crossorigin>/.test(html)) erreurs.push("index.html : aucune police préchargée");
for (const m of html.matchAll(/<link rel="preload" href="(\/polices\/[^"]+)"/g)) if (!html.includes(`url("${m[1]}")`)) erreurs.push(`index.html : police préchargée ${m[1]} non déclarée`);

if (!/classList\.add\("porte-js"\)/.test(html)) erreurs.push("le script d'en-tête ne pose plus porte-js");
if (!/html\.porte-js:not\(\.sans-porte\) \.porte\{/.test(html)) erreurs.push("la porte s'afficherait sans JavaScript (sélecteur html.porte-js absent)");
if (/[^-.]html:not\(\.sans-porte\)[^{]*\.porte\{/.test(html)) erreurs.push("ancien sélecteur de porte sans porte-js");
if (!/setAttribute\("inert"/.test(html)) erreurs.push("le fond derrière la porte n'est plus rendu inerte");
if (!/e\.key !== "Tab"/.test(html)) erreurs.push("le clavier n'est plus retenu dans la porte");

for (const id of ["une", "ensembles"]) {
  const m = html.match(new RegExp(`<section[^>]*id="${id}"[^>]*>`));
  if (m && !/\shidden[\s>]/.test(m[0])) erreurs.push(`le bloc #${id} n'est plus masqué dans le HTML`);
}

if (erreurs.length) { console.log("ÉCHEC charte, porte et polices :\n  " + erreurs.join("\n  ")); process.exit(1); }
console.log("OK charte, porte et polices : polices de boutique hébergées avec le site et en swap, repli sans empattement, porte sans JavaScript masquée, fond inerte, blocs sans données masqués");
