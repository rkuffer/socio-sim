// Chômage : mesure avant toute construction (2026-12-07 ; Rodolphe : « ok » à la suite proposée après le test de
// prévision). Le test de prévision a montré que le chômage est le point faible : même quand il connaît toutes les
// conditions, le modèle le rate de 1,0 point à un an, là où « inchangé » le rate de 0,7.
//
//     cd engine && node ../tools/unemployment_measure.ts
//
// Deux parties, écrites avant le premier passage ; rien n'est réglé ni construit ici.
// A. Dans les données seules (onze cas, 2005–2025 sans 2020–2022, années de confinement et de rattrapage) : de combien
//    l'emploi et la population active bougent quand la production en volume bouge. Pente de leur croissance sur celle
//    du PIB en volume, l'année même puis avec l'année précédente, tous cas ensemble et cas par cas. C'est la « loi
//    d'Okun » vue du côté de l'emploi. Le modèle, lui : l'emploi comble chaque année 0,7 de l'écart à l'emploi
//    nécessaire (réaction de l'année 0,7 environ, puis le reste) ; la population active ne réagit pas (donnée).
// B. Dans le cadre du test de prévision (départ O, recalé en O, vraies conditions après O), deux libérations :
//    (i) tout libre après O — le chiffre déjà mesuré ; (ii) seul l'emploi libre après O, tout le reste donné
//    (la production reste alors celle observée). (ii) est l'erreur propre de la formule d'emploi sur plusieurs années ;
//    l'écart entre (i) et (ii) est ce que la formule transmet de l'erreur sur la production. On rapporte aussi, dans
//    (i), la pente de l'erreur d'emploi sur l'erreur de PIB en volume : la transmission effective.
// Balayage exploratoire ajouté après le premier passage (SPEED=0.35 …) : la même mesure avec une autre vitesse de
// réaction de l'emploi (activite.employment_speed, 0,7 dans les modèles), plus l'écart des tests historiques tout libres
// (scénario « Conditions réelles »). C'est une lecture, pas une adoption : aucune valeur n'est retenue ici.
import { readFileSync } from "node:fs";
import { compileModel, type ModelSpec, type EventSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005", "espagne_2005",
               "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
type Obs = Record<string, number>;
// Moindres carrés : y = a + b1 x1 (+ b2 x2). Renvoie les pentes.
function ols(y: number[], xs: number[][]): number[] {
  const k = xs.length + 1, n = y.length, X = y.map((_, i) => [1, ...xs.map((x) => x[i]!)]);
  const A = Array.from({ length: k }, (_, r) => Array.from({ length: k }, (_, c) => X.reduce((s, row) => s + row[r]! * row[c]!, 0)));
  const b = Array.from({ length: k }, (_, r) => X.reduce((s, row, i) => s + row[r]! * y[i]!, 0));
  for (let p = 0; p < k; p++) for (let r = p + 1; r < k; r++) { const f = A[r]![p]! / A[p]![p]!; for (let c = p; c < k; c++) A[r]![c]! -= f * A[p]![c]!; b[r]! -= f * b[p]!; }
  const sol = Array(k).fill(0);
  for (let r = k - 1; r >= 0; r--) sol[r] = (b[r]! - A[r]!.slice(r + 1).reduce((s, a, j) => s + a * sol[r + 1 + j], 0)) / A[r]![r]!;
  return sol.slice(1);
}

// ---------------------------------------------------------------- A. données seules
console.log("A. Données : réaction de l'emploi et de la population active à la production en volume (pentes)");
console.log("cas".padEnd(16) + "emploi, l'année".padEnd(18) + "emploi, année + précédente".padEnd(30) + "population active, l'année");
const pool = { g: [] as number[], g1: [] as number[], e: [] as number[], l: [] as number[] };
for (const kase of CASES) {
  const spec = loadModel(new URL(`../models/${kase}_offre.json`, import.meta.url));
  const data = JSON.parse(readFileSync(new URL(`../${(spec as { data_file?: string }).data_file}`, import.meta.url), "utf8")).series;
  const S = (k: string): Obs => Object.fromEntries(Object.entries(data[k].values as Record<string, number | null>).filter(([, v]) => v !== null).map(([y, v]) => [y, v as number]));
  const GDP = S("gdp_bn"), DEFL = S("gdp_deflator_growth_pct"), LF = S("labour_force_m"), U = S("unemployment_rate_pct");
  const E = (y: number) => LF[y]! * (1 - U[y]! / 100);
  const g = (y: number) => GDP[y]! / GDP[y - 1]! / (1 + DEFL[y]! / 100) - 1;
  const years = Array.from({ length: 21 }, (_, i) => 2005 + i).filter((y) => ![2020, 2021, 2022].includes(y) && [y, y - 1, y - 2].every((x) => GDP[x] !== undefined && LF[x] !== undefined && U[x] !== undefined && DEFL[x] !== undefined));
  const gs = years.map(g), g1s = years.map((y) => g(y - 1)), es = years.map((y) => E(y) / E(y - 1) - 1), ls = years.map((y) => LF[y]! / LF[y - 1]! - 1);
  pool.g.push(...gs); pool.g1.push(...g1s); pool.e.push(...es); pool.l.push(...ls);
  const [b] = ols(es, [gs]), [c0, c1] = ols(es, [gs, g1s]), [d] = ols(ls, [gs]);
  console.log(kase.padEnd(16) + b!.toFixed(2).padEnd(18) + `${c0!.toFixed(2)} + ${c1!.toFixed(2)}`.padEnd(30) + d!.toFixed(2));
}
{
  const [b] = ols(pool.e, [pool.g]), [c0, c1] = ols(pool.e, [pool.g, pool.g1]), [d] = ols(pool.l, [pool.g]);
  console.log("tous".padEnd(16) + b!.toFixed(2).padEnd(18) + `${c0!.toFixed(2)} + ${c1!.toFixed(2)}`.padEnd(30) + d!.toFixed(2) + `   (${pool.g.length} années-cas)`);
}

// ---------------------------------------------------------------- B. dans le test de prévision
const H = 4, keep = (o: number, y: number) => (y <= 2019 || o >= 2022) && y <= 2025;
const RATIO = ["menages.consumption", "activite.employment", "entreprises.business_investment", "entreprises.household_investment"];
const history: number[][] = [];
const rows: { h: number; all: number; alone: number; eAll: number; gReal: number }[] = [];
for (const kase of CASES) {
  const spec = loadModel(new URL(`../models/${kase}_offre.json`, import.meta.url));
  const start = spec.time!.start!, steps = spec.view!.steps!, cadre = spec.scenarios!.cadre!, reel = spec.scenarios!.reel!;
  const all = { ...spec.vars, ...spec.stocks } as Record<string, { observed?: Obs }>;
  const uObs = all["activite.unemployment_rate"]!.observed!, eObs = all["activite.employment"]!.observed!;
  const gdpObs = all["activite.output"]!.observed!, inflObs = all["activite.inflation"]!.observed!;
  const at = (y: number) => reel.events!.find((e) => e.at === y)?.set ?? {};
  const events: EventSpec[] = (cadre.events ?? []).map((e) => ({ at: e.at, set: { ...e.set, "activite.inflation_trend": at(e.at)["activite.inflation_trend"]! } }));
  const speed = process.env.SPEED ? { "activite.employment_speed": Number(process.env.SPEED) } : {};
  const overrides = { ...cadre.overrides, "activite.trend_given": 1, ...speed };
  const hist = compileModel(spec).run({ steps, events: reel.events, overrides: { ...reel.overrides, ...speed } }).series;
  const gap = (id: string, pct: boolean) => mean(Object.entries(all[id]!.observed!).map(([d, v]) => [Number(d) - start, v] as const)
    .filter(([t]) => t > 0 && t < steps).map(([t, v]) => Math.abs(pct ? 100 * (hist[id]![t]! / v - 1) : 100 * (hist[id]![t]! - v))));
  history.push([gap("activite.output", true), gap("activite.unemployment_rate", false)]);
  for (let o = start + 3; o <= 2024; o++) {
    const hs = Array.from({ length: H }, (_, i) => i + 1).filter((h) => keep(o, o + h));
    if (!hs.length) continue;
    const build = (freed: string[]) => {
      const cut: ModelSpec = JSON.parse(JSON.stringify(spec));
      const cAll = { ...cut.vars, ...cut.stocks } as Record<string, { observed?: Obs }>;
      for (const id of freed) cAll[id]!.observed = Object.fromEntries(Object.entries(cAll[id]!.observed!).filter(([d]) => Number(d) <= o));
      const framed = compileModel(cut).run({ steps, events, given: cadre.given, overrides: { ...cadre.overrides, ...speed } });
      for (const id of RATIO.filter((r) => freed.includes(r))) {
        const obs = cAll[id]!.observed!, ys = [o - 2, o - 1, o].filter((y) => obs[y] !== undefined);
        const v = (cut.vars as Record<string, { expr: string }>)[id]!;
        v.expr = `(${v.expr}) * ${mean(ys.map((y) => obs[y]! / framed.formula![id]![y - start]!))}`;
      }
      if (freed.includes("activite.inflation")) {
        const ys = [o - 2, o - 1, o], v = (cut.vars as Record<string, { expr: string }>)["activite.inflation"]!;
        v.expr = `(${v.expr}) + ${mean(ys.map((y) => inflObs[y]! - framed.formula!["activite.inflation"]![y - start]!))}`;
      }
      return compileModel(cut).run({ steps, events, given: cadre.given, overrides }).series;
    };
    const free = build(cadre.given!), alone = build(["activite.employment"]);
    for (const h of hs) {
      const y = o + h, t = y - start;
      if (uObs[y] === undefined || gdpObs[y] === undefined) continue;
      let lvl = 1, lvlObs = 1;
      for (let s = o + 1; s < y; s++) { lvl *= 1 + free["activite.inflation"]![s - start]!; lvlObs *= 1 + inflObs[s]!; }
      rows.push({ h, all: 100 * (free["activite.unemployment_rate"]![t]! - uObs[y]!), alone: 100 * (alone["activite.unemployment_rate"]![t]! - uObs[y]!),
                  eAll: 100 * (free["activite.employment"]![t]! / eObs[y]! - 1), gReal: 100 * ((free["activite.output"]![t]! / gdpObs[y]!) / (lvl / lvlObs) - 1) });
    }
  }
}
console.log("\nB. Test de prévision, recalé en O, vraies conditions — chômage, écart absolu moyen (biais), points");
console.log("horizon".padEnd(34) + Array.from({ length: H }, (_, i) => `h=${i + 1}`.padEnd(16)).join(""));
const cell = (xs: number[]) => `${mean(xs.map(Math.abs)).toFixed(2)} (${mean(xs).toFixed(2)})`.padEnd(16);
console.log("(i) tout libre".padEnd(34) + Array.from({ length: H }, (_, i) => cell(rows.filter((r) => r.h === i + 1).map((r) => r.all))).join(""));
console.log("(ii) seul l'emploi libre".padEnd(34) + Array.from({ length: H }, (_, i) => cell(rows.filter((r) => r.h === i + 1).map((r) => r.alone))).join(""));
console.log("Transmission effective dans (i) : pente de l'erreur d'emploi (%) sur l'erreur de PIB en volume (%)");
console.log("".padEnd(34) + Array.from({ length: H }, (_, i) => { const r = rows.filter((x) => x.h === i + 1); return ols(r.map((x) => x.eAll), [r.map((x) => x.gReal)])[0]!.toFixed(2).padEnd(16); }).join(""));
console.log(`Tests historiques tout libres, somme des écarts moyens des onze cas : PIB ${history.reduce((a, r) => a + r[0]!, 0).toFixed(2)} %, chômage ${history.reduce((a, r) => a + r[1]!, 0).toFixed(2)} points`);
