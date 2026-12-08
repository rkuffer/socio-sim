// Quelle formule fait l'erreur du modèle à quelques années ? (2026-12-08 ; Rodolphe : « cet exercice semble
// intéressant »). Mesure de référence retenue la veille : le test de prévision avec les vraies conditions extérieures
// et le recalage au départ — l'erreur propre du modèle, sans celle de deviner l'avenir de son environnement.
//
//     cd engine && node ../tools/forecast_decomposition.ts
//
// Protocole, écrit avant le premier passage ; rien n'est réglé ni construit ici.
// - Cadre de tools/forecast_test.ts, variante « conditions observées, recalée » : départ O cadré par les faits, après O
//   les vraies conditions (événements du scénario cadré, tendance des prix centrée, ancrage sur la tendance), chaque
//   formule de comportement recalée par son rapport moyen observé / formule sur O−2..O (écart moyen pour la hausse des
//   prix). Couples (O, O+h), h de 1 à 4, sans 2020–2021 dans la fenêtre.
// - Référence : toutes les grandeurs de comportement libres après O.
// - Puis, une à une, une seule grandeur reste donnée après O (elle garde ses points observés), les autres libres :
//   consommation, investissement des entreprises, investissement des ménages, hausse des prix, emploi, taux apparent
//   de la dette. Ce que l'écart perd est la part de cette formule dans l'erreur à cet horizon, boucle comprise.
// - Aussi, pour lire les interactions : tout donné sauf une seule grandeur (l'erreur que cette formule fait seule,
//   à plusieurs années, les autres étant justes).
// - Mesures : PIB nominal (% du niveau), PIB en volume (%), chômage (points), écart absolu moyen par horizon ; et la
//   même chose par cas, horizons 1 à 4 confondus, pour la référence et la meilleure correction.
// RECAL=0 (ajouté le 2026-12-08, après coup) rejoue tout sans recalage : vérifie si le facteur de recalage, appliqué à
// une formule qui repart de sa propre valeur de l'an dernier (investissement, emploi), se cumule d'année en année.
import { compileModel, type ModelSpec, type EventSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005", "espagne_2005",
               "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const NOTIONS: [string, string][] = [
  ["menages.consumption", "consommation"], ["entreprises.business_investment", "invest. entreprises"],
  ["entreprises.household_investment", "invest. ménages"], ["activite.inflation", "hausse des prix"],
  ["activite.employment", "emploi"], ["dette.apparent_rate", "taux apparent dette"]];
const RATIO = ["menages.consumption", "activite.employment", "entreprises.business_investment", "entreprises.household_investment"];
const H = 4, keep = (o: number, y: number) => (y <= 2019 || o >= 2022) && y <= 2025;
const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
type Obs = Record<string, number>;
type Row = { kase: string; h: number; v: string; gdp: number; real: number; u?: number };
const rows: Row[] = [];

for (const kase of CASES) {
  const spec = loadModel(new URL(`../models/${kase}_offre.json`, import.meta.url));
  const start = spec.time!.start!, steps = spec.view!.steps!, cadre = spec.scenarios!.cadre!, reel = spec.scenarios!.reel!;
  const all = { ...spec.vars, ...spec.stocks } as Record<string, { observed?: Obs }>;
  const gdpObs = all["activite.output"]!.observed!, uObs = all["activite.unemployment_rate"]!.observed!, inflObs = all["activite.inflation"]!.observed!;
  const trendAt = (y: number) => reel.events!.find((e) => e.at === y)?.set["activite.inflation_trend"];
  const events: EventSpec[] = (cadre.events ?? []).map((e) => ({ at: e.at, set: { ...e.set, "activite.inflation_trend": trendAt(e.at)! } }));
  const overrides = { ...cadre.overrides, "activite.trend_given": 1 };
  for (let o = start + 3; o <= 2024; o++) {
    const hs = Array.from({ length: H }, (_, i) => i + 1).filter((h) => keep(o, o + h) && gdpObs[o + h] !== undefined);
    if (!hs.length) continue;
    // freed : les grandeurs qui perdent leurs points après O.
    const run = (freed: string[]) => {
      const cut: ModelSpec = JSON.parse(JSON.stringify(spec));
      const cAll = { ...cut.vars, ...cut.stocks } as Record<string, { observed?: Obs }>;
      for (const id of freed) cAll[id]!.observed = Object.fromEntries(Object.entries(cAll[id]!.observed!).filter(([d]) => Number(d) <= o));
      const framed = compileModel(cut).run({ steps, events: cadre.events, given: cadre.given, overrides: cadre.overrides });
      for (const id of RATIO.filter((r) => freed.includes(r) && process.env.RECAL !== "0")) {
        const obs = cAll[id]!.observed!, ys = [o - 2, o - 1, o].filter((y) => obs[y] !== undefined);
        const v = (cut.vars as Record<string, { expr: string }>)[id]!;
        v.expr = `(${v.expr}) * ${mean(ys.map((y) => obs[y]! / framed.formula![id]![y - start]!))}`;
      }
      if (freed.includes("activite.inflation") && process.env.RECAL !== "0") {
        const v = (cut.vars as Record<string, { expr: string }>)["activite.inflation"]!;
        v.expr = `(${v.expr}) + ${mean([o - 2, o - 1, o].map((y) => inflObs[y]! - framed.formula!["activite.inflation"]![y - start]!))}`;
      }
      return compileModel(cut).run({ steps, events, given: cadre.given, overrides }).series;
    };
    const variants: [string, string[]][] = [["tout libre", NOTIONS.map(([id]) => id)],
      ...NOTIONS.map(([id, l]): [string, string[]] => [`donné : ${l}`, NOTIONS.map(([x]) => x).filter((x) => x !== id)]),
      ...NOTIONS.map(([id, l]): [string, string[]] => [`seul libre : ${l}`, [id]])];
    for (const [v, freed] of variants) {
      const s = run(freed);
      for (const h of hs) {
        const y = o + h, t = y - start;
        let lvl = 1, lvlObs = 1;
        for (let k = o + 1; k < y; k++) { lvl *= 1 + s["activite.inflation"]![k - start]!; lvlObs *= 1 + inflObs[k]!; }
        const gdp = 100 * (s["activite.output"]![t]! / gdpObs[y]! - 1);
        rows.push({ kase, h, v, gdp, real: 100 * ((1 + gdp / 100) / (lvl / lvlObs) - 1),
                    u: uObs[y] !== undefined ? 100 * (s["activite.unemployment_rate"]![t]! - uObs[y]!) : undefined });
      }
    }
  }
}

const cell = (v: string, h: number, k: "gdp" | "real" | "u") =>
  mean(rows.filter((r) => r.v === v && r.h === h && r[k] !== undefined).map((r) => Math.abs(r[k]!)));
const names = [...new Set(rows.map((r) => r.v))];
for (const [k, title] of [["gdp", "PIB nominal (%)"], ["real", "PIB en volume (%)"], ["u", "Chômage (points)"]] as const) {
  console.log(`\n${title} — écart absolu moyen par horizon`);
  console.log("".padEnd(34) + Array.from({ length: H }, (_, i) => `h=${i + 1}`.padStart(8)).join(""));
  for (const v of names) {
    if (v === "seul libre : taux apparent dette" && k !== "gdp") continue;
    console.log(v.padEnd(34) + Array.from({ length: H }, (_, i) => cell(v, i + 1, k).toFixed(2).padStart(8)).join(""));
  }
}
console.log(`\nCouples : ${Array.from({ length: H }, (_, i) => rows.filter((r) => r.v === "tout libre" && r.h === i + 1).length).join(" / ")}`);
console.log("\nPar cas, horizons 1 à 4 confondus — PIB nominal (%) puis chômage (pts) : tout libre, puis chaque grandeur donnée");
console.log("".padEnd(16) + ["libre", ...NOTIONS.map(([, l]) => l.slice(0, 11))].map((s) => s.padStart(12)).join(""));
for (const kase of CASES) {
  const f = (v: string, k: "gdp" | "u") => mean(rows.filter((r) => r.kase === kase && r.v === v && r[k] !== undefined).map((r) => Math.abs(r[k]!)));
  const vs = ["tout libre", ...NOTIONS.map(([, l]) => `donné : ${l}`)];
  console.log(kase.padEnd(16) + vs.map((v) => `${f(v, "gdp").toFixed(1)}/${f(v, "u").toFixed(1)}`.padStart(12)).join(""));
}
