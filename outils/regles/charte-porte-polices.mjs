// Règle : charte combinée (2026-12-16).
// 1. Aucune police chargée chez Google (confidentialité) : Aref Ruqaa est intégrée à la page, avec font-display:swap.
// 2. La porte d'entrée du riad ne s'affiche que si le script d'en-tête a tourné (classe porte-js) : sans JavaScript, la boutique reste visible.
// 3. La porte, fenêtre modale, garde le clavier dedans et rend le fond inerte.
// 4. Les blocs « À la une » et « Ensembles » restent masqués tant qu'ils n'ont pas de vraies données.
import { readFileSync } from "node:fs";

const html = readFileSync(process.argv[2] || new URL("../../index.html", import.meta.url), "utf8");
const erreurs = [];

if (/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(html)) erreurs.push("une police est chargée depuis Google Fonts : l'intégrer à la page");
if (!/@font-face\{font-family:"Aref Ruqaa";src:url\("data:font\/woff2;base64,/.test(html)) erreurs.push("police Aref Ruqaa intégrée absente");
if (!/@font-face\{font-family:"Aref Ruqaa";[^}]*font-display:swap/.test(html)) erreurs.push("Aref Ruqaa sans font-display:swap");
if (!/--deco:[^;]*Georgia/.test(html)) erreurs.push("la police décorative n'a plus de police de repli");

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
console.log("OK charte, porte et polices : police intégrée, porte sans JavaScript masquée, fond inerte, blocs sans données masqués");
