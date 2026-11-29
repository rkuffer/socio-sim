// Mesure avant conception du bloc coûts/salaires (2026-11-29, 17 h 30).
//     cd engine && node ../tools/wage_equation.ts
//
// Question : existe-t-il une équation des salaires commune aux onze cas ? Protocole écrit avant
// le passage, données observées seulement (aucun modèle n'est simulé) :
//  - salaire par tête w = rémunération des salariés (D1) / emploi, en croissance annuelle ;
//  - variables connues en début d'année : inflation (déflateur) de l'an passé π₋₁, productivité
//    moyenne des trois années passées g, écart du chômage à la référence du modèle (u − u_ref) ;
//  - équation : w − g = α + a·π₋₁ + β·(u − u_ref), moindres carrés sur les années empilées ;
//  - validation croisée « un cas laissé de côté » : estimée sur dix cas, jugée sur le onzième ;
//    erreur moyenne absolue et biais, comparés à la règle naïve (a = 1, α = β = 0), celle qui a
//    échoué dans price_costs.ts ;
//  - stabilité : les coefficients de chaque pli.
// Rien n'est adopté ici : la question est seulement « une équation commune tient-elle ? ».
import { readFileSync, writeFileSync } from "node:fs";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const D1 = JSON.parse(readFileSync(new URL("../data/collected/compensation.json", import.meta.url), "utf8")).d1 as Record<string, Record<string, number>>;
type Row = { y: number; x: number[]; naive: number };
const rows: Record<string, Row[]> = {};
for (const name of CASES) {
  const spec = loadModel(new URL(`../models/${name}_offre.json`, import.meta.url));
  const country = name.replace(/_\d{4}$/, "");
  const data = JSON.parse(readFileSync(new URL(`../${(spec as { data_file?: string }).data_file}`, import.meta.url), "utf8")).series;
  const S = (k: string) => Object.fromEntries(Object.entries(data[k].values as Record<string, number>).map(([y, v]) => [+y, v])) as Record<number, number>;
  const gdp = S("gdp_bn"), defl = S("gdp_deflator_growth_pct"), lf = S("labour_force_m"), u = S("unemployment_rate_pct");
  const d1 = D1[country]!;
  const uref = spec.params["activite.unemployment_ref"]!.value!;
  const start = spec.time!.start!;
  const real = (y: number) => gdp[y]! / gdp[y - 1]! / (1 + defl[y]! / 100) - 1;
  const emp = (y: number) => lf[y]! * (1 - u[y]! / 100);
  const prod = (y: number) => (1 + real(y)) / (emp(y) / emp(y - 1)) - 1;
  const wage = (y: number) => (d1[y]! / emp(y)) / (d1[y - 1]! / emp(y - 1)) - 1;
  const ok = (y: number) => [y, y - 1, y - 2, y - 3, y - 4].every((z) => gdp[z] !== undefined && lf[z] !== undefined && u[z] !== undefined)
    && d1[y] !== undefined && d1[y - 1] !== undefined && defl[y - 1] !== undefined;
  rows[name] = [];
  for (let y = start + 1; y <= 2025; y++) {
    if (!ok(y)) continue;
    const g = (prod(y - 1) + prod(y - 2) + prod(y - 3)) / 3, pi1 = defl[y - 1]! / 100;
    rows[name]!.push({ y, x: [wage(y) - g, 1, pi1, u[y]! / 100 - uref], naive: pi1 + g - wage(y) });
  }
}
// Moindres carrés : y = x[0], régresseurs x[1..3].
const fit = (rs: Row[]) => {
  const k = 3, A = Array.from({ length: k }, () => new Array(k).fill(0)), b = new Array(k).fill(0);
  for (const r of rs) for (let i = 0; i < k; i++) { b[i] += r.x[i + 1]! * r.x[0]!; for (let j = 0; j < k; j++) A[i]![j] += r.x[i + 1]! * r.x[j + 1]!; }
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { const f = A[j]![i]! / A[i]![i]!; for (let l = i; l < k; l++) A[j]![l] -= f * A[i]![l]!; b[j] -= f * b[i]; }
  const c = new Array(k).fill(0);
  for (let i = k - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < k; j++) s -= A[i]![j]! * c[j]; c[i] = s / A[i]![i]!; }
  return c as number[];
};
const err = (c: number[], r: Row) => c[0]! + c[1]! * r.x[2]! + c[2]! * r.x[3]! - r.x[0]!;
const m = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const all = fit(Object.values(rows).flat());
console.log(`Tous les cas : α = ${(100 * all[0]!).toFixed(2)} pt, a = ${all[1]!.toFixed(2)}, β = ${all[2]!.toFixed(2)}\n`);
console.log("laissé de côté".padEnd(16) + "  α (pt)     a      β   |  écart absolu : estimée  naïve  |  biais : estimée  naïve");
let se = 0, sn = 0;
const folds: Record<string, number[]> = {};
for (const name of CASES) {
  const c = fit(CASES.filter((n) => n !== name).flatMap((n) => rows[n]!));
  folds[name] = c;
  const e = rows[name]!.map((r) => err(c, r)), n = rows[name]!.map((r) => r.naive);
  const ae = 100 * m(e.map(Math.abs)), an = 100 * m(n.map(Math.abs));
  se += ae; sn += an;
  console.log(name.padEnd(16) + (100 * c[0]!).toFixed(2).padStart(7) + c[1]!.toFixed(2).padStart(7) + c[2]!.toFixed(2).padStart(7)
    + "   |" + ae.toFixed(2).padStart(16) + an.toFixed(2).padStart(7) + "  |" + (100 * m(e)).toFixed(2).padStart(15) + (100 * m(n)).toFixed(2).padStart(7));
}
console.log(`\nSomme des écarts absolus hors échantillon : estimée ${se.toFixed(1)}, naïve ${sn.toFixed(1)} (points de croissance des salaires).`);
writeFileSync("/tmp/wage_folds.json", JSON.stringify(folds));
