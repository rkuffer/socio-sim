// Mesure avant de construire le bilan des ménages (2026-11-29, 18 h), décidée avec Rodolphe.
//     cd engine && node ../tools/household_balance_trial.ts
//
// Question : le bilan mesuré des ménages explique-t-il ce que la consommation a fait, avec des
// coefficients communs aux onze cas ? Protocole écrit avant le passage :
//  - dans le passage cadré de chaque cas (`cadre`), la part du revenu attendu que les ménages ont
//    consommée, confinements retirés : s = C_obs / (1 − retenue) / revenu attendu ;
//  - sa variation depuis la première année, Δs, est confrontée à la variation, rapportée au revenu
//    attendu, de quatre grandeurs MESURÉES (data/collected/household_balance.json) :
//      fin  = actifs financiers − crédits (patrimoine financier net),
//      log  = logement : parc de départ (OCDE, constructions seules) qui s'use de 2 % l'an (posé),
//             s'accroît de l'investissement des ménages et suit l'indice des prix des logements
//             (Tchéquie avant 2008, Hongrie avant 2007 : indice absent, prix tenus constants — posé),
//      dette = crédits aux ménages,
//      flux = crédit nouveau de l'année (variation des crédits) ;
//  - équation commune Δs = Σ b_k · Δx_k (sans constante : rien ne bouge si rien ne bouge),
//    moindres carrés empilés, validation croisée « un cas laissé de côté » ;
//  - comparée à deux références : la part constante (Δs = 0) et le terme actuel du modèle
//    (consumption_wealth × variation du « patrimoine » du modèle / revenu attendu) ;
//  - critère : erreur absolue moyenne hors échantillon, en points de part consommée.
// Adoption de rien ici. Si une équation commune bat les deux références en somme et dans une
// majorité de cas, le bloc se construit sur ces grandeurs ; sinon, on apprend lesquelles comptent.
import { readFileSync } from "node:fs";
import { loadModel } from "../engine/src/load.ts";
import { compileModel } from "../engine/src/engine.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const HB = JSON.parse(readFileSync(new URL("../data/collected/household_balance.json", import.meta.url), "utf8"));
const DEP = 0.02;
type Row = { y: number; ds: number; dx: number[]; model: number };
const rows: Record<string, Row[]> = {};
const NAMES = ["fin", "log", "dette", "flux"];
for (const name of CASES) {
  const spec = loadModel(new URL(`../models/${name}_offre.json`, import.meta.url));
  const country = name.replace(/_\d{4}$/, "");
  const start = spec.time!.start!;
  const sc = spec.scenarios!.cadre!;
  const r = compileModel(spec).run({ steps: spec.view!.steps!, events: sc.events, given: sc.given });
  const E = r.series["menages.expected_income"]!, W = r.series["menages.wealth"]!;
  const restraint = r.params["menages.consumption_restraint"] ?? new Float64Array(E.length).fill(spec.params["menages.consumption_restraint"]!.value!);
  const cw = spec.params["menages.consumption_wealth"]!.value!;
  const C = spec.vars["menages.consumption"]!.observed!;
  const g = (k: string) => (HB[k][country] ?? {}) as Record<string, number>;
  const FA = g("household_financial_assets_mio"), L = g("household_loans_mio"), HPI = g("house_price_index"), INV = g("household_investment_mio");
  const dw0 = g("household_dwellings_mio")[String(start)]!;
  // Parc de logements en valeur, roulé depuis l'année de départ.
  const housing: Record<number, number> = { [start]: dw0 / 1000 };
  for (let y = start + 1; y <= 2025; y++) {
    if (INV[y] === undefined) break;
    const rise = HPI[y] !== undefined && HPI[y - 1] !== undefined ? HPI[y]! / HPI[y - 1]! : 1;
    housing[y] = housing[y - 1]! * (1 - DEP) * rise + INV[y]! / 1000;
  }
  const X = (y: number) => {
    const t = y - start;
    if (FA[y] === undefined || L[y] === undefined || L[y - 1] === undefined || housing[y] === undefined) return null;
    return [(FA[y]! - L[y]!) / 1000, housing[y]!, L[y]! / 1000, (L[y]! - L[y - 1]!) / 1000].map((v) => v / E[t]!);
  };
  const s = (y: number) => C[y]! / (1 - restraint[y - start]!) / E[y - start]!;
  const y0 = Object.keys(C).map(Number).filter((y) => y >= start && X(y)).sort((a, b) => a - b)[0]!;
  const x0 = X(y0)!;
  rows[name] = [];
  for (let y = y0 + 1; y <= 2025; y++) {
    const x = X(y);
    if (!x || C[y] === undefined) continue;
    rows[name]!.push({ y, ds: s(y) - s(y0), dx: x.map((v, i) => v - x0[i]!), model: cw * (W[y - start]! / E[y - start]! - W[y0 - start]! / E[y0 - start]!) });
  }
}
// Moindres carrés sans constante sur un sous-ensemble de variables.
const fit = (rs: Row[], use: number[]) => {
  const k = use.length, A = Array.from({ length: k }, () => new Array(k).fill(0)), b = new Array(k).fill(0);
  for (const r of rs) for (let i = 0; i < k; i++) { b[i] += r.dx[use[i]!]! * r.ds; for (let j = 0; j < k; j++) A[i]![j] += r.dx[use[i]!]! * r.dx[use[j]!]!; }
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { const f = A[j]![i]! / A[i]![i]!; for (let l = i; l < k; l++) A[j]![l] -= f * A[i]![l]!; b[j] -= f * b[i]; }
  const c = new Array(k).fill(0);
  for (let i = k - 1; i >= 0; i--) { let t = b[i]; for (let j = i + 1; j < k; j++) t -= A[i]![j]! * c[j]; c[i] = t / A[i]![i]!; }
  return c as number[];
};
const m = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const SETS: number[][] = [[0], [1], [2], [3], [0, 1], [0, 1, 2], [0, 1, 3], [0, 1, 2, 3]];
console.log("Erreur absolue moyenne hors échantillon (points de part consommée), par cas :");
console.log("ensemble".padEnd(18) + CASES.map((c) => c.replace(/_\d+$/, "").slice(0, 6).padStart(7)).join("") + "   somme  mieux que constante / que le modèle");
const base = CASES.map((c) => 100 * m(rows[c]!.map((r) => Math.abs(r.ds))));
const mod = CASES.map((c) => 100 * m(rows[c]!.map((r) => Math.abs(r.ds - r.model))));
const line = (label: string, e: number[], extra = "") => console.log(label.padEnd(18) + e.map((v) => v.toFixed(2).padStart(7)).join("") + m(e).toFixed(2).padStart(8) + extra);
line("constante", base); line("modèle actuel", mod);
for (const set of SETS) {
  const e = CASES.map((c) => { const k = fit(CASES.filter((n) => n !== c).flatMap((n) => rows[n]!), set); return 100 * m(rows[c]!.map((r) => Math.abs(r.ds - set.reduce((s, v, i) => s + k[i]! * r.dx[v]!, 0)))); });
  const all = fit(Object.values(rows).flat(), set);
  const better = (ref: number[]) => e.filter((v, i) => v < ref[i]! - 0.05).length;
  line(set.map((i) => NAMES[i]).join("+"), e, `   ${better(base)}/11, ${better(mod)}/11   b = ${all.map((v) => v.toFixed(3)).join(", ")}`);
}
console.log("\nRepères (tous cas) : part consommée, première et dernière année ; patrimoine financier net, logement et dette rapportés au revenu attendu.");
for (const c of CASES) {
  const rs = rows[c]!; const a = rs[0]!, z = rs[rs.length - 1]!;
  console.log(c.padEnd(16) + `Δs ${(100 * a.ds).toFixed(1)} → ${(100 * z.ds).toFixed(1)} pt   Δfin ${z.dx[0]!.toFixed(2)}  Δlog ${z.dx[1]!.toFixed(2)}  Δdette ${z.dx[2]!.toFixed(2)}`);
}
