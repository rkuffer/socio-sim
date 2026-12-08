// Investissement des entreprises : comment se trompe-t-il sur quelques années ? (2026-12-08 ; Rodolphe : « ok vas y »,
// après la décomposition qui le désigne comme la plus grosse part de l'erreur propre du modèle sur le PIB).
//
//     cd engine && node ../tools/business_investment_diag.ts
//
// Diagnostic, écrit avant le premier passage ; rien n'est réglé ni construit ici.
// La formule : la part investie fait chaque année la moitié du chemin vers une cible, cible = 12 % × (1 − 1 × (taux de
// marché − croissance ressentie)). À quatre ans, la part a presque rejoint sa cible : l'erreur à cet horizon dit surtout
// si la cible est juste.
// A. Scénario cadré (tout donné) : chaque année, la part observée (investissement des entreprises / PIB) contre la cible
//    que la formule calcule avec les vraies entrées. Par cas : niveaux moyens, biais, et si la part observée suit les
//    mouvements de la cible (corrélation des variations sur trois ans).
// B. Cadre de référence (vraies conditions, recalé en O), l'investissement des entreprises seul libre : son erreur en %
//    de l'observé, par horizon et par cas, avec son signe ; et selon que la fenêtre couvre 2008–2013 ou non.
// C. Ce que la part observée suit vraiment, sur les mêmes années : corrélation de son écart à sa moyenne du cas avec
//    l'écart taux − croissance, la croissance ressentie seule, la part de l'excédent des entreprises dans le PIB, et
//    la part de l'investissement public. Une lecture, pour choisir quoi essayer ensuite.
// Ajouté après le premier passage : en B, deux règles de persistance sur les mêmes couples (la part de l'année O, puis
// la moyenne des parts de O−2..O, tenue ensuite, multipliée par le vrai PIB) — pour savoir si le rappel vers la cible
// aide ou coûte. OVERRIDES='{"param": valeur}' rejoue B avec d'autres réglages (lecture seulement).
import { readFileSync } from "node:fs";
import { compileModel, type ModelSpec, type EventSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005", "espagne_2005",
               "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const RATIO = ["menages.consumption", "activite.employment", "entreprises.business_investment", "entreprises.household_investment"];
const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
const corr = (a: number[], b: number[]) => {
  const ma = mean(a), mb = mean(b);
  const c = a.reduce((s, x, i) => s + (x - ma) * (b[i]! - mb), 0);
  return c / Math.sqrt(a.reduce((s, x) => s + (x - ma) ** 2, 0) * b.reduce((s, x) => s + (x - mb) ** 2, 0));
};
type Obs = Record<string, number>;
const f = (x: number, d = 1) => x.toFixed(d).padStart(7);

console.log("A. Part investie par les entreprises (% du PIB), observée contre cible de la formule, scénario cadré");
console.log("cas".padEnd(16) + "observée".padStart(9) + "cible".padStart(8) + "biais".padStart(8) + "min".padStart(7) + "max".padStart(7) + "  corr. variations 3 ans");
const pool: { dev: number[]; gap: number[]; growth: number[]; surplus: number[]; pub: number[] } = { dev: [], gap: [], growth: [], surplus: [], pub: [] };
const B: { kase: string; h: number; err: number; crisis: boolean; keep1: number; keep3: number }[] = [];
for (const kase of CASES) {
  const spec = loadModel(new URL(`../models/${kase}_offre.json`, import.meta.url));
  const start = spec.time!.start!, steps = spec.view!.steps!, cadre = spec.scenarios!.cadre!, reel = spec.scenarios!.reel!;
  const all = { ...spec.vars, ...spec.stocks } as Record<string, { observed?: Obs }>;
  const biObs = all["entreprises.business_investment"]!.observed!, gdpObs = all["activite.output"]!.observed!;
  const data = JSON.parse(readFileSync(new URL(`../${(spec as { data_file?: string }).data_file}`, import.meta.url), "utf8")).series;
  const pubSeries = (data.public_investment_bn ?? data.public_gfcf_bn)?.values as Record<string, number | null> | undefined;
  const framed = compileModel(spec).run({ steps, events: cadre.events, given: cadre.given, overrides: cadre.overrides }).series;
  const years = Object.keys(biObs).map(Number).filter((y) => y > start && y - start < steps && gdpObs[y] !== undefined);
  const obsShare = years.map((y) => 100 * biObs[y]! / gdpObs[y]!), target = years.map((y) => 100 * framed["entreprises.target_share"]![y - start]!);
  const d3 = (a: number[]) => a.slice(3).map((x, i) => x - a[i]!);
  console.log(kase.padEnd(16) + f(mean(obsShare)).padStart(9) + f(mean(target), 1).padStart(8) + f(mean(target) - mean(obsShare)).padStart(8)
    + f(Math.min(...obsShare)) + f(Math.max(...obsShare)) + f(corr(d3(obsShare), d3(target)), 2).padStart(10));
  const mo = mean(obsShare);
  years.forEach((y, i) => {
    const t = y - start;
    pool.dev.push(obsShare[i]! - mo);
    pool.gap.push(100 * (framed["dette.market_rate"]![t]! - framed["entreprises.felt_growth"]![t]!));
    pool.growth.push(100 * framed["entreprises.felt_growth"]![t]!);
    pool.surplus.push(100 * framed["activite.gross_surplus"]![t]! / framed["activite.output"]![t]!);
    const p = pubSeries?.[String(y)];
    pool.pub.push(p != null ? 100 * p / gdpObs[y]! : NaN);
  });
  // B. Cadre de référence, l'investissement des entreprises seul libre.
  const trendAt = (y: number) => reel.events!.find((e) => e.at === y)?.set["activite.inflation_trend"];
  const events: EventSpec[] = (cadre.events ?? []).map((e) => ({ at: e.at, set: { ...e.set, "activite.inflation_trend": trendAt(e.at)! } }));
  for (let o = start + 3; o <= 2024; o++) {
    const hs = [1, 2, 3, 4].filter((h) => (o + h <= 2019 || o >= 2022) && o + h <= 2025 && biObs[o + h] !== undefined);
    if (!hs.length) continue;
    const cut: ModelSpec = JSON.parse(JSON.stringify(spec));
    const cAll = { ...cut.vars, ...cut.stocks } as Record<string, { observed?: Obs }>;
    const id = "entreprises.business_investment";
    cAll[id]!.observed = Object.fromEntries(Object.entries(cAll[id]!.observed!).filter(([d]) => Number(d) <= o));
    const fr = compileModel(cut).run({ steps, events: cadre.events, given: cadre.given, overrides: { ...cadre.overrides, ...JSON.parse(process.env.OVERRIDES ?? "{}") } });
    const ys = [o - 2, o - 1, o].filter((y) => biObs[y] !== undefined);
    (cut.vars as Record<string, { expr: string }>)[id]!.expr = `(${(cut.vars as Record<string, { expr: string }>)[id]!.expr}) * ${mean(ys.map((y) => biObs[y]! / fr.formula![id]![y - start]!))}`;
    void RATIO;
    const s = compileModel(cut).run({ steps, events, given: cadre.given, overrides: { ...cadre.overrides, "activite.trend_given": 1 } }).series;
    const sh = (y: number) => biObs[y]! / gdpObs[y]!;
    const s3 = mean(ys.map(sh));
    for (const h of hs) B.push({ kase, h, err: 100 * (s[id]![o + h - start]! / biObs[o + h]! - 1), crisis: o + h >= 2008 && o <= 2013,
      keep1: 100 * (sh(o) * gdpObs[o + h]! / biObs[o + h]! - 1), keep3: 100 * (s3 * gdpObs[o + h]! / biObs[o + h]! - 1) });
  }
}

console.log("\nB. Investissement des entreprises seul libre, cadre de référence — écart en % de l'observé, absolu (biais)");
console.log("cas".padEnd(16) + [1, 2, 3, 4].map((h) => `h=${h}`.padStart(15)).join(""));
const cell = (sel: typeof B) => `${mean(sel.map((r) => Math.abs(r.err))).toFixed(1)} (${mean(sel.map((r) => r.err)).toFixed(1)})`.padStart(15);
for (const kase of [...CASES, "tous"]) console.log(kase.padEnd(16) + [1, 2, 3, 4].map((h) => cell(B.filter((r) => (kase === "tous" || r.kase === kase) && r.h === h))).join(""));
console.log("fenêtre 2008–13".padEnd(16) + [1, 2, 3, 4].map((h) => cell(B.filter((r) => r.crisis && r.h === h))).join(""));
console.log("autres fenêtres".padEnd(16) + [1, 2, 3, 4].map((h) => cell(B.filter((r) => !r.crisis && r.h === h))).join(""));
const cellK = (sel: typeof B, k: "keep1" | "keep3") => `${mean(sel.map((r) => Math.abs(r[k]))).toFixed(1)} (${mean(sel.map((r) => r[k])).toFixed(1)})`.padStart(15);
console.log("part de O tenue".padEnd(16) + [1, 2, 3, 4].map((h) => cellK(B.filter((r) => r.h === h), "keep1")).join(""));
console.log("moy. O−2..O".padEnd(16) + [1, 2, 3, 4].map((h) => cellK(B.filter((r) => r.h === h), "keep3")).join(""));
console.log("Par cas, h = 1 à 4 confondus : formule / part de O tenue / moyenne O−2..O tenue");
for (const kase of CASES) { const sel = B.filter((r) => r.kase === kase); console.log("  " + kase.padEnd(16) + [mean(sel.map((r) => Math.abs(r.err))), mean(sel.map((r) => Math.abs(r.keep1))), mean(sel.map((r) => Math.abs(r.keep3)))].map((x) => x.toFixed(1).padStart(7)).join("")); }

console.log("\nC. Écart de la part observée à sa moyenne du cas (points de PIB) : corrélation, tous cas ensemble");
const okPub = pool.pub.map((x, i) => [x, i] as const).filter(([x]) => Number.isFinite(x)).map(([, i]) => i);
console.log(`  taux − croissance ressentie : ${corr(pool.dev, pool.gap).toFixed(2)}   (la formule suppose une corrélation négative)`);
console.log(`  croissance ressentie seule  : ${corr(pool.dev, pool.growth).toFixed(2)}`);
console.log(`  part de l'excédent dans le PIB : ${corr(pool.dev, pool.surplus).toFixed(2)}`);
console.log(`  investissement public (% PIB) : ${okPub.length ? corr(okPub.map((i) => pool.dev[i]!), okPub.map((i) => pool.pub[i]!)).toFixed(2) + ` (${okPub.length} années-cas)` : "série absente des données"}`);
console.log(`  (${pool.dev.length} années-cas)`);
