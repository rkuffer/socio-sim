// Revenu disponible des ménages : quel poste se trompe sur quelques années ? (2026-12-08 ; Rodolphe : « ok », après le
// diagnostic de la consommation, qui désigne le revenu qu'on lui donne plutôt que la fonction elle-même.)
//
//     cd engine && node ../tools/income_diag.ts
//
// Diagnostic, écrit avant le premier passage ; rien n'est réglé ni construit ici.
// Cadre : le scénario cadré (tout ce qui est donné l'est, les parts et taux suivent les comptes année par année). Pour
// chaque couple (O, O + h), h = 1 à 4, sans 2020–2021 dans la fenêtre : la croissance du revenu disponible sur h ans,
// rapportée à son niveau de O, dans le modèle et dans les observations (C / (1 − s)). L'écart est l'erreur de mouvement
// du revenu, celle qui reste après un recalage en O. Elle se décompose exactement en postes, chacun écrit
// Δposte / revenu de O, modèle moins observé :
//   salaires        modèle : part salariale × PIB du modèle ; observé : part salariale observée × PIB observé (D1) ;
//   revenus de la propriété et de l'entreprise : modèle : part distribuée de l'excédent + intérêts reçus de la dette ;
//                   observé : excédent et revenu mixte des ménages + revenus de la propriété reçus − versés (B2A3G + D4) ;
//   impôts et cotisations : modèle : cotisations + impôt sur le revenu ; observé : taux de cotisation × D1 + impôts
//                   courants des ménages (D5) — les mêmes taux, appliqués aux assiettes observées ;
//   « autres recettes » : le modèle les fait payer aux ménages ; rien en face dans les observations (poste du modèle seul) ;
//   transferts      modèle : prestations ; observé : le reste (revenu observé − salaires − propriété + impôts), qui
//                   prend donc aussi tout ce que les postes précédents ratent dans les comptes.
// Ajouté après le premier passage : « autres+transf. », la somme des deux derniers postes, pour voir s'ils se compensent
// (le reste observé absorbe aussi ce que les « autres recettes » ne prennent pas aux ménages).
// Sortie : par horizon, l'écart absolu moyen et le biais de chaque poste, en % du revenu de O ; puis par cas à h = 4.
import { readFileSync } from "node:fs";
import { compileModel } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005", "espagne_2005",
               "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const POSTS = ["revenu", "salaires", "propriété", "impôts", "autres rec.", "transferts", "autres+transf."] as const;
type Post = typeof POSTS[number];
const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
type Obs = Record<string, number>;
const split = JSON.parse(readFileSync(new URL("../data/income_split.json", import.meta.url), "utf8")).pays as Record<string, Record<string, Record<string, number>>>;
const prim = JSON.parse(readFileSync(new URL("../data/collected/household_primary.json", import.meta.url), "utf8")).household_primary_mio_nac as Record<string, Record<string, Record<string, number>>>;
const rows: { kase: string; h: number; v: Record<Post, number> }[] = [];

for (const kase of CASES) {
  const key = kase.replace(/_\d{4}$/, "");
  const spec = loadModel(new URL(`../models/${kase}_offre.json`, import.meta.url));
  const start = spec.time!.start!, steps = spec.view!.steps!, cadre = spec.scenarios!.cadre!;
  const all = { ...spec.vars, ...spec.stocks } as Record<string, { observed?: Obs }>;
  const cObs = all["menages.consumption"]!.observed!, gdp = all["activite.output"]!.observed!, sObs = all["menages.saving_rate"]!.observed!;
  const s = compileModel(spec).run({ steps, events: cadre.events, given: cadre.given, overrides: cadre.overrides }).series;
  const sh = split[key]!, pr = prim[key]!;
  const yr = (y: number) => y - start;
  const obs = (y: number) => {
    const sr = sObs[y], g = gdp[y], w = sh.wage_share?.[y], c = sh.contribution_rate?.[y], t = sh.household_income_tax_share?.[y];
    const b = pr.B2A3G?.[y], dr = pr.D4_received?.[y], dp = pr.D4_paid?.[y];
    if ([sr, g, w, c, t, b, dr, dp, cObs[y]].some((x) => x === undefined || x === null)) return undefined;
    const di = cObs[y]! / (1 - sr! / (sr! > 1 ? 100 : 1)), wages = w! * g!, prop = (b! + dr! - dp!) / 1000, tax = c! * wages + t! * g!;
    return { revenu: di, salaires: wages, propriété: prop, impôts: tax, "autres rec.": 0, transferts: di - wages - prop + tax, "autres+transf.": di - wages - prop + tax };
  };
  const mod = (y: number) => {
    const t = yr(y), V = (id: string) => s[id]![t]!;
    return { revenu: V("menages.disposable_income"), salaires: V("activite.wages"), propriété: V("entreprises.distributed") + V("dette.interest_home"),
      impôts: V("etat.social_contributions") + V("etat.household_income_tax"), "autres rec.": V("etat.other_revenue"), transferts: V("etat.transfers"), "autres+transf.": V("etat.transfers") - V("etat.other_revenue") };
  };
  const sign: Record<Post, number> = { revenu: 1, salaires: 1, propriété: 1, impôts: -1, "autres rec.": -1, transferts: 1, "autres+transf.": 1 };
  for (let o = start + 1; o <= 2024; o++) for (const h of [1, 2, 3, 4]) {
    const y = o + h;
    if (y > 2025 || yr(y) >= steps || !(y <= 2019 || o >= 2022)) continue;
    const oO = obs(o), oY = obs(y);
    if (!oO || !oY) continue;
    const mO = mod(o), mY = mod(y);
    const v = Object.fromEntries(POSTS.map((p) => [p, 100 * sign[p] * ((mY[p] - mO[p]) / mO.revenu - (oY[p] - oO[p]) / oO.revenu)])) as Record<Post, number>;
    rows.push({ kase, h, v });
  }
}

console.log("Écart de mouvement du revenu disponible et de ses postes, modèle − observé, en % du revenu de O : absolu (biais)");
console.log("(signe : positif = le poste pousse le revenu du modèle plus haut que l'observé)");
console.log("poste".padEnd(14) + [1, 2, 3, 4].map((h) => `h=${h}`.padStart(15)).join(""));
for (const p of POSTS) console.log(p.padEnd(14) + [1, 2, 3, 4].map((h) => { const v = rows.filter((r) => r.h === h).map((r) => r.v[p]); return `${mean(v.map(Math.abs)).toFixed(2)} (${mean(v).toFixed(2)})`.padStart(15); }).join(""));
console.log(`(${rows.filter((r) => r.h === 4).length} couples à h = 4)`);
console.log("\nPar cas, h = 4 : écart absolu moyen (biais) de chaque poste");
console.log("cas".padEnd(16) + POSTS.map((p) => p.padStart(15)).join(""));
for (const kase of CASES) { const sel = rows.filter((r) => r.kase === kase && r.h === 4); console.log(kase.padEnd(16) + POSTS.map((p) => `${mean(sel.map((r) => Math.abs(r.v[p]))).toFixed(2)} (${mean(sel.map((r) => r.v[p])).toFixed(2)})`.padStart(15)).join("")); }
