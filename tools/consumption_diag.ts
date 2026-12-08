// Consommation des ménages : comment se trompe-t-elle sur quelques années ? (2026-12-08 ; Rodolphe : « ok », la
// consommation étant la suivante dans l'ordre convenu, et la première source d'erreur de prévision sans recalage.)
//
//     cd engine && node ../tools/consumption_diag.ts
//
// Diagnostic, écrit avant le premier passage ; rien n'est réglé ni construit ici.
// La formule : consommation = (1 − restriction) × (0,61 × base de dépense + 0,03 × patrimoine), la base mêlant à moitié
// le revenu disponible de l'année et le revenu attendu.
// A. Scénario cadré (tout donné) : l'erreur propre de la formule chaque année, en % de la consommation observée
//    (formule / observé − 1). Par cas : moyenne, biais, pente par an (la dérive), et persistance (corrélation de l'erreur
//    d'une année avec celle de l'année d'avant). Une erreur persistante se corrige par un recalage ; une dérive non.
// B. Cadre de référence (vraies conditions, recalé en O), la consommation seule libre : son erreur en % de l'observé,
//    par horizon et par cas, avec son signe. Deux règles de persistance sur les mêmes couples : le taux d'épargne de
//    l'année O tenu (consommation = part consommée de O × vrai revenu disponible), et la part de la consommation dans
//    le PIB de O tenue. RECAL=0 : la même chose sans recalage.
// C. Ce que l'erreur propre suit, tous cas ensemble (écart à sa moyenne du cas) : variation du chômage sur l'année,
//    inflation, taux réel (taux de marché − inflation), surprise de revenu (revenu disponible / revenu attendu − 1),
//    patrimoine du modèle rapporté au revenu. Une lecture, pour choisir quoi essayer ensuite.
// Ajouté après le premier passage : la règle « taux d'épargne de O tenu » lit le vrai revenu disponible, la formule celui
// du modèle. Deux lignes de plus : le taux d'épargne de O tenu appliqué au revenu disponible du modèle (même revenu que
// la formule), et l'écart de ce revenu au revenu déduit des observations — pour séparer la fonction de consommation
// du revenu qu'on lui donne.
// Revenu disponible observé : déduit de la consommation et du taux d'épargne observés, C / (1 − s), comme le fait le
// générateur ; les années sans taux d'épargne observé sont laissées de côté en B pour la règle « taux d'épargne tenu ».
import { compileModel, type ModelSpec, type EventSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005", "espagne_2005",
               "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const RECAL = process.env.RECAL !== "0";
const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
const corr = (a: number[], b: number[]) => {
  const ma = mean(a), mb = mean(b);
  const c = a.reduce((s, x, i) => s + (x - ma) * (b[i]! - mb), 0);
  return c / Math.sqrt(a.reduce((s, x) => s + (x - ma) ** 2, 0) * b.reduce((s, x) => s + (x - mb) ** 2, 0));
};
const slope = (x: number[], y: number[]) => { const mx = mean(x), my = mean(y); return x.reduce((s, v, i) => s + (v - mx) * (y[i]! - my), 0) / x.reduce((s, v) => s + (v - mx) ** 2, 0); };
type Obs = Record<string, number>;
const f = (x: number, d = 2) => x.toFixed(d).padStart(8);
const ID = "menages.consumption";

console.log(`A. Erreur propre de la consommation, scénario cadré (% de l'observé)`);
console.log("cas".padEnd(16) + "abs.".padStart(8) + "biais".padStart(8) + "pente/an".padStart(9) + "persist.".padStart(9) + "   1re moitié → 2de moitié (biais)");
const pool = { dev: [] as number[], du: [] as number[], infl: [] as number[], real: [] as number[], surprise: [] as number[], wealth: [] as number[] };
const B: { kase: string; h: number; err: number; keepS: number; keepY: number; keepM: number; inc: number }[] = [];
for (const kase of CASES) {
  const spec = loadModel(new URL(`../models/${kase}_offre.json`, import.meta.url));
  const start = spec.time!.start!, steps = spec.view!.steps!, cadre = spec.scenarios!.cadre!, reel = spec.scenarios!.reel!;
  const all = { ...spec.vars, ...spec.stocks } as Record<string, { observed?: Obs }>;
  const cObs = all[ID]!.observed!, gdpObs = all["activite.output"]!.observed!, sObs = all["menages.saving_rate"]?.observed ?? {};
  const fr = compileModel(spec).run({ steps, events: cadre.events, given: cadre.given, overrides: cadre.overrides });
  const years = Object.keys(cObs).map(Number).filter((y) => y > start && y - start < steps);
  const err = years.map((y) => 100 * (fr.formula![ID]![y - start]! / cObs[y]! - 1));
  const half = Math.floor(years.length / 2);
  const ex = years.filter((y) => y !== 2020 && y !== 2021), ee = ex.map((y) => err[years.indexOf(y)]!);
  const lag = years.slice(1).map((_, i) => [err[i]!, err[i + 1]!] as const);
  console.log(kase.padEnd(16) + f(mean(err.map(Math.abs))) + f(mean(err)) + f(slope(ex, ee), 3).padStart(9) + f(corr(lag.map((p) => p[0]), lag.map((p) => p[1]))).padStart(9)
    + `   ${mean(err.slice(0, half)).toFixed(2)} → ${mean(err.slice(half)).toFixed(2)}`);
  const me = mean(err), s = fr.series;
  years.forEach((y, i) => {
    const t = y - start;
    if (y === 2020 || y === 2021 || t < 1) return;
    pool.dev.push(err[i]! - me);
    pool.du.push(100 * (s["activite.unemployment_rate"]![t]! - s["activite.unemployment_rate"]![t - 1]!));
    pool.infl.push(100 * s["activite.inflation"]![t]!);
    pool.real.push(100 * (s["dette.market_rate"]![t]! - s["activite.inflation"]![t]!));
    pool.surprise.push(100 * (s["menages.disposable_income"]![t]! / s["menages.expected_income"]![t]! - 1));
    pool.wealth.push(s["menages.wealth"]![t]! / s["menages.disposable_income"]![t]!);
  });
  // B. Cadre de référence, la consommation seule libre.
  const trendAt = (y: number) => reel.events!.find((e) => e.at === y)?.set["activite.inflation_trend"];
  const events: EventSpec[] = (cadre.events ?? []).map((e) => ({ at: e.at, set: { ...e.set, "activite.inflation_trend": trendAt(e.at)! } }));
  const di = (y: number) => sObs[y] !== undefined ? cObs[y]! / (1 - sObs[y]! / (sObs[y]! > 1 ? 100 : 1)) : undefined;
  for (let o = start + 3; o <= 2024; o++) {
    const hs = [1, 2, 3, 4].filter((h) => (o + h <= 2019 || o >= 2022) && o + h <= 2025 && cObs[o + h] !== undefined);
    if (!hs.length) continue;
    const cut: ModelSpec = JSON.parse(JSON.stringify(spec));
    const cAll = { ...cut.vars, ...cut.stocks } as Record<string, { observed?: Obs }>;
    cAll[ID]!.observed = Object.fromEntries(Object.entries(cAll[ID]!.observed!).filter(([d]) => Number(d) <= o));
    if (RECAL) {
      const r0 = compileModel(cut).run({ steps, events: cadre.events, given: cadre.given, overrides: cadre.overrides });
      const ys = [o - 2, o - 1, o].filter((y) => cObs[y] !== undefined && y !== 2020 && y !== 2021);
      const v = cut.vars as Record<string, { expr: string }>;
      v[ID]!.expr = `(${v[ID]!.expr}) * ${mean(ys.map((y) => cObs[y]! / r0.formula![ID]![y - start]!))}`;
    }
    const sO = compileModel(spec).run({ steps, events: cadre.events, given: cadre.given, overrides: cadre.overrides }).series;
    const s2 = compileModel(cut).run({ steps, events, given: cadre.given, overrides: { ...cadre.overrides, "activite.trend_given": 1 } }).series;
    for (const h of hs) {
      const y = o + h, dO = di(o), dY = di(y);
      B.push({ kase, h, err: 100 * (s2[ID]![y - start]! / cObs[y]! - 1),
        keepS: dO !== undefined && dY !== undefined ? 100 * ((cObs[o]! / dO) * dY / cObs[y]! - 1) : NaN,
        keepY: 100 * ((cObs[o]! / gdpObs[o]!) * gdpObs[y]! / cObs[y]! - 1),
        keepM: 100 * ((cObs[o]! / sO["menages.disposable_income"]![o - start]!) * s2["menages.disposable_income"]![y - start]! / cObs[y]! - 1),
        inc: dY !== undefined ? 100 * (s2["menages.disposable_income"]![y - start]! / dY - 1) : NaN });
    }
  }
}

console.log(`\nB. Consommation seule libre, cadre de référence${RECAL ? " (recalée en O)" : " (sans recalage)"} — écart en % de l'observé, absolu (biais)`);
console.log("cas".padEnd(16) + [1, 2, 3, 4].map((h) => `h=${h}`.padStart(15)).join(""));
const cell = (sel: typeof B, k: "err" | "keepS" | "keepY" | "keepM" | "inc" = "err") => { const v = sel.map((r) => r[k]).filter(Number.isFinite); return `${mean(v.map(Math.abs)).toFixed(2)} (${mean(v).toFixed(2)})`.padStart(15); };
for (const kase of [...CASES, "tous"]) console.log(kase.padEnd(16) + [1, 2, 3, 4].map((h) => cell(B.filter((r) => (kase === "tous" || r.kase === kase) && r.h === h))).join(""));
console.log("épargne de O".padEnd(16) + [1, 2, 3, 4].map((h) => cell(B.filter((r) => r.h === h), "keepS")).join(""));
console.log("épargne O, rev. modèle".padEnd(16) + [1, 2, 3, 4].map((h) => cell(B.filter((r) => r.h === h), "keepM")).join(""));
console.log("revenu disp. modèle".padEnd(16) + [1, 2, 3, 4].map((h) => cell(B.filter((r) => r.h === h), "inc")).join(""));
console.log("part PIB de O".padEnd(16) + [1, 2, 3, 4].map((h) => cell(B.filter((r) => r.h === h), "keepY")).join(""));
console.log("Par cas, h = 1 à 4 confondus : formule / taux d'épargne de O tenu / part du PIB de O tenue");
for (const kase of CASES) { const sel = B.filter((r) => r.kase === kase); const m = (k: "err" | "keepS" | "keepY") => mean(sel.map((r) => r[k]).filter(Number.isFinite).map(Math.abs)); console.log("  " + kase.padEnd(16) + [m("err"), m("keepS"), m("keepY")].map((x) => x.toFixed(2).padStart(7)).join("")); }

console.log("\nC. Écart de l'erreur propre à sa moyenne du cas : corrélation, tous cas ensemble (hors 2020–2021)");
console.log(`  variation du chômage   : ${corr(pool.dev, pool.du).toFixed(2)}`);
console.log(`  inflation              : ${corr(pool.dev, pool.infl).toFixed(2)}`);
console.log(`  taux réel              : ${corr(pool.dev, pool.real).toFixed(2)}`);
console.log(`  surprise de revenu     : ${corr(pool.dev, pool.surprise).toFixed(2)}`);
console.log(`  patrimoine / revenu    : ${corr(pool.dev, pool.wealth).toFixed(2)}`);
console.log(`  (${pool.dev.length} années-cas)`);
