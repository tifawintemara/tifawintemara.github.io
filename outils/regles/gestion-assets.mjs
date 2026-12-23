// Règle : le dossier /gestion/assets/ (anciens fichiers compilés orphelins de l'espace de gestion)
// ne doit pas revenir dans la vitrine publique, y compris sous forme de dossier vide ou de .gitkeep.
import { existsSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";

const racine = new URL("../../", import.meta.url);
const INTERDIT = "gestion/assets";
const erreurs = [];

const chemin = new URL(INTERDIT, racine);
const cheminDir = new URL(INTERDIT + "/", racine);

let suivis = [];
try {
  suivis = execFileSync("git", ["ls-files", "-z", "--", INTERDIT, INTERDIT + "/"], { cwd: racine, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
} catch { /* pas un dépôt git : contrôle du disque seulement */ }

if (suivis.length) erreurs.push(`/${INTERDIT}/ est encore suivi par git (${suivis.length} fichier(s) : ${suivis.slice(0, 5).join(", ")}${suivis.length > 5 ? ", …" : ""})`);

if (existsSync(chemin)) {
  const st = statSync(chemin);
  if (st.isDirectory()) {
    const contenu = readdirSync(cheminDir);
    erreurs.push(`/${INTERDIT}/ est présent sur le disque (${contenu.length} entrée(s)${contenu.includes(".gitkeep") ? ", dont .gitkeep" : ""})`);
  } else {
    erreurs.push(`/${INTERDIT} existe et n'est pas un dossier`);
  }
}

if (existsSync(new URL(INTERDIT + "/.gitkeep", racine))) erreurs.push(`/${INTERDIT}/.gitkeep est interdit`);

if (erreurs.length) {
  console.error("ÉCHEC gestion/assets :\n- " + erreurs.join("\n- "));
  process.exit(1);
}
console.log("OK gestion/assets absent");
