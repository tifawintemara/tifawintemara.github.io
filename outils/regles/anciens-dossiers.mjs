// Règle : les anciens dossiers /_rollback/ et /_apercu/ ne doivent pas revenir dans la vitrine
// (ils étaient servis publiquement, robots.txt ne les protégeait pas), et robots.txt ne doit
// plus les citer une fois retirés.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";

const racine = new URL("../../", import.meta.url);
const INTERDITS = ["_rollback", "_apercu"];
const erreurs = [];

let suivis = null;
try {
  suivis = execFileSync("git", ["ls-files", "-z", "--", ...INTERDITS], { cwd: racine, encoding: "utf8" }).split("\0").filter(Boolean);
} catch { /* pas un dépôt git : contrôle du disque seulement */ }

for (const d of INTERDITS) {
  const surDisque = existsSync(new URL(d + "/", racine)) && readdirSync(new URL(d + "/", racine)).length > 0;
  const dansGit = suivis ? suivis.filter((f) => f === d || f.startsWith(d + "/")).length : 0;
  if (surDisque || dansGit) erreurs.push(`/${d}/ est présent (${dansGit || "des"} fichier(s))`);
}
const robots = readFileSync(new URL("robots.txt", racine), "utf8");
robots.split("\n").forEach((l, i) => {
  for (const d of INTERDITS) if (l.includes("/" + d)) erreurs.push(`robots.txt:${i + 1} cite encore /${d}/`);
});

if (erreurs.length) {
  console.error("ÉCHEC anciens dossiers :\n- " + erreurs.join("\n- "));
  process.exit(1);
}
console.log("OK anciens dossiers absents");
