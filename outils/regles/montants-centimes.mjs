// Règle : les montants du panier sont arrondis au centime par centimes(), partout pareil.
// Avant : dh() arrondissait le total affiché au dirham, le message WhatsApp gardait le total exact
// et les produits flottants (19.9 × 3 = 59.699999999999996) passaient tels quels.
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const erreurs = [];
if (!/const centimes = \(n\) => Math\.round\(\(Number\(n\) \|\| 0\) \* 100\) \/ 100;/.test(html)) erreurs.push("centimes() absente");
if (!/const dh = \(n\) => `\$\{centimes\(n\)\} DH`;/.test(html)) erreurs.push("dh() doit passer par centimes()");
const tot = html.match(/function total\(\) \{[\s\S]*?\n\}/);
if (!tot || !/return centimes\(/.test(tot[0])) erreurs.push("total() doit renvoyer centimes(…)");
html.split("\n").forEach((l, i) => {
  if (/\$\{p\.prix \* n\}/.test(l)) erreurs.push(`index.html:${i + 1} affiche p.prix * n sans centimes()`);
  if (/reste = Math\.max\(0, min - tot\)/.test(l)) erreurs.push(`index.html:${i + 1} calcule reste sans centimes()`);
});
if (erreurs.length) {
  console.error("ÉCHEC montants au centime :\n- " + erreurs.join("\n- "));
  process.exit(1);
}
console.log("OK montants au centime");
