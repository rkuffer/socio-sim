// Mesure avant de construire (2026-11-29, 18 h 15) : l'investissement des ménages (surtout le
// logement) suit-il les prix des logements, avec des réglages communs aux onze cas ?
//     cd engine && node ../tools/housing_investment_trial.ts
// Protocole écrit avant le passage, données observées seulement :
//  - part h = investissement des ménages / PIB (OCDE, P51G S1M ; PIB des fichiers du pays) ;
//  - formule jugée seule, nourrie de ses propres valeurs passées à partir de la part de départ :
//      h_t = h_{t−1} + vitesse × (h_ref − h_{t−1}) + k × hausse réelle des prix des logements
//    (hausse de l'indice OCDE moins hausse du déflateur du PIB, de l'année ou de l'année passée) ;
//    h_ref = la part de départ du pays, ou une part commune à tous ;
//  - grille : vitesse {0, 0,1, 0,25}, k {0, 0,05, 0,1, 0,2}, retard {0, 1}, référence {départ,
//    commune 6 %} ; la référence constante (vitesse = k = 0) est la part de départ tenue ;
//  - choix mécanique par validation croisée « un cas laissé de côté » sur l'erreur absolue moyenne
//    de la part (points de PIB) ; jugé sur le cas laissé de côté.
// Indice absent (Tchéquie avant 2008, Hongrie avant 2007) : hausse réelle comptée nulle (posé).
import { readFileSync } from "node:fs";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const HB = JSON.parse(readFileSync(new URL("../data/collected/household_balance.json", import.meta.url), "utf8"));
type Case = { years: number[]; h: Record<number, number>; real: Record<number, number> };
const cases: Record<string, Case> = {};
for (const name of CASES) {
  const spec = loadModel(new URL(`../models/${name}_offre.json`, import.meta.url));
  const country = name.replace(/_\d{4}$/, "");
  const data = JSON.parse(readFileSync(new URL(`../${(spec as { data_file?: string }).data_file}`, import.meta.url), "utf8")).series;
  const S = (k: string) => Object.fromEntries(Object.entries(data[k].values as Record<string, number>).map(([y, v]) => [+y, v])) as Record<number, number>;
  const gdp = S("gdp_bn"), defl = S("gdp_deflator_growth_pct");
  const INV = HB.household_investment_mio[country] as Record<string, number>, HPI = HB.house_price_index[country] as Record<string, number>;
  const start = spec.time!.start!;
  const h: Record<number, number> = {}, real: Record<number, number> = {};
  const years: number[] = [];
  for (let y = start - 1; y <= 2025; y++) {
    if (INV[y] === undefined || gdp[y] === undefined) continue;
    h[y] = INV[y]! / 1000 / gdp[y]!;
    real[y] = HPI[y] !== undefined && HPI[y - 1] !== undefined && defl[y] !== undefined ? HPI[y]! / HPI[y - 1]! - 1 - defl[y]! / 100 : 0;
    if (y >= start) years.push(y);
  }
  cases[name] = { years, h, real };
}
type Rule = { speed: number; k: number; lag: number; ref: "own" | number };
const grid: Rule[] = [];
for (const speed of [0, 0.1, 0.25]) for (const k of [0, 0.05, 0.1, 0.2]) for (const lag of [0, 1]) for (const ref of ["own", 0.06] as const)
  grid.push({ speed, k, lag, ref });
const err = (c: Case, r: Rule) => {
  const y0 = c.years[0]!; let h = c.h[y0]!; const ref = r.ref === "own" ? c.h[y0]! : r.ref; const e: number[] = [];
  for (const y of c.years.slice(1)) {
    h = h + r.speed * (ref - h) + r.k * (c.real[y - r.lag] ?? 0);
    e.push(Math.abs(h - c.h[y]!));
  }
  return 100 * e.reduce((a, b) => a + b, 0) / e.length;
};
const label = (r: Rule) => `v ${r.speed} k ${r.k} retard ${r.lag} réf ${r.ref === "own" ? "départ" : "6 %"}`;
const constant: Rule = { speed: 0, k: 0, lag: 0, ref: "own" };
let sumC = 0, sumH = 0, better = 0;
console.log("cas laissé de côté   part tenue   choisie sans lui (erreur)     réglage choisi");
for (const name of CASES) {
  const others = CASES.filter((n) => n !== name);
  const best = grid.map((r) => ({ r, s: others.reduce((a, n) => a + err(cases[n]!, r), 0) })).sort((a, b) => a.s - b.s)[0]!.r;
  const ec = err(cases[name]!, constant), eh = err(cases[name]!, best);
  sumC += ec; sumH += eh; if (eh < ec - 0.05) better++;
  console.log(name.padEnd(20) + ec.toFixed(2).padStart(9) + eh.toFixed(2).padStart(14) + "            " + label(best));
}
console.log(`\nSomme : part tenue ${sumC.toFixed(2)}, choisie hors échantillon ${sumH.toFixed(2)} (points de PIB) ; cas améliorés ${better}/11.`);
const all = grid.map((r) => ({ r, s: CASES.reduce((a, n) => a + err(cases[n]!, r), 0) })).sort((a, b) => a.s - b.s).slice(0, 5);
console.log("Meilleurs réglages sur les onze : " + all.map((x) => `${label(x.r)} (${x.s.toFixed(1)})`).join(" ; "));
for (const n of ["espagne_2005", "etatsunis_2005"]) {
  const c = cases[n]!;
  console.log(`${n} : part observée ` + c.years.filter((y) => y % 2 === 1).map((y) => `${y} ${(100 * c.h[y]!).toFixed(1)}`).join(", "));
}
