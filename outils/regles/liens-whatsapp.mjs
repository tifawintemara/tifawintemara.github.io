// Règle : le message et les liens WhatsApp (#cartWa dans le panier, #barWa dans la barre du bas)
// sont mis à jour ensemble par majLiensWa(). Une mise à jour directe de #cartWa seul laisse #barWa en retard.
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const erreurs = [];
const directs = html.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => /\$\("#cartWa"\)[^\n]*\.href\s*=/.test(l));
for (const [n] of directs) erreurs.push(`index.html:${n} met à jour #cartWa sans passer par majLiensWa()`);
const f = html.match(/function majLiensWa\(\) \{[\s\S]*?\n\}/);
if (!f) erreurs.push("fonction majLiensWa() absente");
else if (!f[0].includes('"#cartWa"') || !f[0].includes('"#barWa"')) erreurs.push("majLiensWa() doit mettre à jour #cartWa et #barWa");

if (erreurs.length) {
  console.error("ÉCHEC liens WhatsApp :\n- " + erreurs.join("\n- "));
  process.exit(1);
}
console.log("OK liens WhatsApp mis à jour ensemble");
