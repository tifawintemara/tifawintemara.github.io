// Règle : un article dont le stock est ≤ 0 reste commandable, mais porte « Sur commande »
// sur sa fiche, dans le panier et dans le message WhatsApp. Stock inconnu (null) : rien.
// Avant : index.html lisait le stock (articleDepuisLive) sans jamais l'utiliser.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";

const html = readFileSync(process.argv[2] || new URL("../../index.html", import.meta.url), "utf8");
const erreurs = [];

// 1. Contrôles statiques
if (!/stock:\s*a\.stock/.test(html)) erreurs.push("le stock n’est plus lu depuis catalogue_public");
if (!/const SUR_COMMANDE = "Sur commande";/.test(html)) erreurs.push("constante SUR_COMMANDE absente");
if (!/Number\(p\.stock\) <= 0/.test(html)) erreurs.push("surCommande() ne teste pas stock ≤ 0");
if (!/p\.stock != null/.test(html)) erreurs.push("surCommande() doit ignorer un stock inconnu (null)");
const bloc = (nom) => (html.match(new RegExp(`function ${nom}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`)) || [""])[0];
if (!/badgeSurCommande\(p\)/.test(bloc("openSheet"))) erreurs.push("la fiche (openSheet) n’affiche pas « Sur commande »");
if (!/badgeSurCommande\(p\)/.test(bloc("renduPanier"))) erreurs.push("le panier (renduPanier) n’affiche pas « Sur commande »");
if (!/surCommande\(p\) \? ` — \$\{SUR_COMMANDE\}`/.test(bloc("message"))) erreurs.push("le message WhatsApp (message) n’ajoute pas « Sur commande »");
if (!/\.line \.ph\.manquant\{[^}]*width:52px;height:52px;min-height:0/.test(html)) erreurs.push("la vignette « En traitement » du panier n’est pas ramenée à 52×52 px");

// 2. Contrôle navigateur (Supabase simulé, aucune vraie commande)
const PW = process.env.PLAYWRIGHT_CORE;
if (PW) {
  const { chromium } = await import(PW);
  const MOCK = [
    { id: "a1", nom: "Article en stock", description: "", prix_vente_dh: 45, categorie: "Thé & café", ordre: 1, photos: [], coup_de_coeur: true, stock: 5 },
    { id: "a2", nom: "Article stock zéro", description: "", prix_vente_dh: 12, categorie: "Cuisson", ordre: 2, photos: [], coup_de_coeur: false, stock: 0 },
    { id: "a3", nom: "Article stock négatif", description: "", prix_vente_dh: 30, categorie: "Cuisson", ordre: 3, photos: [], coup_de_coeur: false, stock: -2 },
    { id: "a4", nom: "Article stock inconnu", description: "", prix_vente_dh: 150, categorie: "Épices", ordre: 4, photos: [], coup_de_coeur: false, stock: null },
  ];
  const srv = createServer((_, res) => { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(html); }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const b = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome" });
  for (const W of [390, 768, 1366, 1920]) {
    const ctx = await b.newContext({ viewport: { width: W, height: 900 } });
    const p = await ctx.newPage();
    await p.route("**/*", (r) => {
      const u = r.request().url();
      if (u.startsWith(base)) return r.continue();
      if (u.includes("rpc/commande_deposer")) return r.abort();
      if (/supabase\.co/.test(u) && r.request().method() === "GET" && u.includes("catalogue_public")) return r.fulfill({ json: MOCK });
      if (/supabase\.co/.test(u) && u.includes("rpc/boutique_livraison")) return r.fulfill({ json: {} });
      return r.abort();
    });
    await p.addInitScript(() => { localStorage.setItem("tifawin-panier", JSON.stringify({ a1: 1, a2: 2, a3: 1, a4: 1 })); localStorage.setItem("tifawin-liv", "retrait_massira"); });
    await p.goto(base, { waitUntil: "load" });
    await p.waitForSelector('#lists .row', { timeout: 8000 });
    const attendu = { "Article en stock": false, "Article stock zéro": true, "Article stock négatif": true, "Article stock inconnu": false };
    for (const [nom, sc] of Object.entries(attendu)) {
      await p.locator("#lists .row", { hasText: nom }).locator(".pic").click();
      const fiche = await p.evaluate(() => ({
        sc: [...document.querySelectorAll("#sheetBox .sur-commande")].some((e) => e.textContent.trim() === "Sur commande"),
        bloque: [...document.querySelectorAll("#sheetBox button")].some((x) => x.disabled),
      }));
      if (fiche.sc !== sc) erreurs.push(`${W}px fiche « ${nom} » : « Sur commande » ${fiche.sc ? "affiché" : "absent"}, attendu ${sc ? "affiché" : "absent"}`);
      if (fiche.bloque) erreurs.push(`${W}px fiche « ${nom} » : un bouton est désactivé`);
      await p.click("[data-close-sheet]");
    }
    await p.click("#openCart");
    await p.waitForSelector("#cartDlg[open] .line");
    const panier = await p.evaluate(() => ({
      lignes: [...document.querySelectorAll("#cartDlg .line")].map((l) => ({ nom: l.querySelector("b")?.textContent, sc: !!l.querySelector(".sur-commande"), bloque: [...l.querySelectorAll("button")].some((x) => x.disabled) })),
      msg: (document.querySelector("#msg")?.innerText || "").split("\n").filter((l) => l.startsWith("•")),
      ph: [...document.querySelectorAll("#cartDlg .line .ph")].map((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), texteDeborde: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 }; }),
      debord: [...document.querySelectorAll("dialog[open] *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1); }).length,
      scrollW: document.documentElement.scrollWidth, inner: innerWidth,
    }));
    for (const l of panier.lignes) {
      if (l.sc !== attendu[l.nom]) erreurs.push(`${W}px panier « ${l.nom} » : « Sur commande » ${l.sc ? "affiché" : "absent"}, attendu ${attendu[l.nom] ? "affiché" : "absent"}`);
      if (l.bloque) erreurs.push(`${W}px panier « ${l.nom} » : boutons − / + désactivés`);
    }
    for (const l of panier.msg) {
      const nom = Object.keys(attendu).find((n) => l.includes(n));
      if (nom && l.includes("Sur commande") !== attendu[nom]) erreurs.push(`${W}px WhatsApp « ${l} » : mention « Sur commande » incorrecte`);
    }
    for (const v of panier.ph) if (v.w !== 52 || v.h !== 52 || v.texteDeborde) erreurs.push(`${W}px vignette « En traitement » du panier : ${v.w}×${v.h}${v.texteDeborde ? ", texte hors cadre" : ""}`);
    if (panier.debord || panier.scrollW > panier.inner + 1) erreurs.push(`${W}px débordement horizontal (${panier.debord} élément(s), scrollWidth ${panier.scrollW})`);
    await ctx.close();
  }
  await b.close();
  srv.close();
} else {
  console.log("(contrôle navigateur ignoré : PLAYWRIGHT_CORE non défini)");
}

const uniques = [...new Set(erreurs)];
erreurs.length = 0; erreurs.push(...uniques);
if (erreurs.length) {
  console.error("ÉCHEC sur commande :\n- " + erreurs.join("\n- "));
  process.exit(1);
}
console.log("OK sur commande");
