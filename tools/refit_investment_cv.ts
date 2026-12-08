// Recalage de l'investissement par validation croisée, prévision comprise (2026-12-08). Motif, mesuré par
// tools/business_investment_diag.ts : une part investie tenue à son niveau de départ fait mieux que la formule dans les
// onze cas ; le rappel vers la cible commune (0,5 par an, choisi le 2026-12-01 au bord de sa grille, sur l'historique
// seul) coûte. Même critère que le recalage de l'emploi du 2026-12-07, décidé avec Rodolphe.
//
//     cd engine && node ../tools/refit_investment_cv.ts
//
// Protocole, écrit avant tout passage :
// - Réglages déclarés et grille, valeur actuelle comprise (liés comme au recalage du 2026-12-01 : le rappel des deux
//   parts investies, entreprises et ménages, va ensemble ; l'effet taux − croissance aussi) :
//     entreprises.share_return = household_return        0 / 0,05 / 0,1 / 0,25 / 0,5   (actuelle 0,5)
//     entreprises.gap_effect = household_rate_effect     0 / 1 / 3                     (actuel 1)
//   15 combinaisons. Rien d'autre ne bouge (l'emploi garde 0,4 et 0,05).
// - Corrigé après un premier passage (et dit comme tel) : ce fichier avait repris de l'outil du 2026-12-07 la prévision
//   avec les conditions devinées en O, alors que la mesure de référence fixée avec Rodolphe le 2026-12-08 est l'erreur
//   propre du modèle, avec les vraies conditions et le recalage en O. Dans la première version, deviner l'environnement
//   écrasait tout (prévision du PIB 41,8 à 43,0 quel que soit le réglage). COND=devinees rejoue cette première version.
//   SHARE_BASIS=1 (2026-12-08, essai de la part décidée) : la part retenue est mesurée sur la production attendue.
//   RECAL=0 rejoue sans recalage (vérifie si le facteur, appliqué à une part qui repart d'elle-même, pénalise le rappel lent).
// - Critère, par cas, somme de quatre termes à poids égal (points de % ou de chômage) :
//     historique : écart moyen du PIB (%) + écart moyen du chômage (points), tout libre sous « Conditions réelles » ;
//     prévision  : écart absolu moyen du PIB nominal (%) + du chômage (points) sur tous les couples (O, O+h) du test
//                  de prévision, variante « recalée en O » avec les vraies conditions (voir la correction ci-dessous ;
//                  tools/forecast_test.ts,
//                  mêmes règles : h de 1 à 4, sans 2020–2021 dans la fenêtre). Les facteurs de recalage sont
//                  recalculés avec chaque combinaison.
// - Validation croisée en laissant un cas de côté : pour chaque cas, la combinaison qui minimise la somme sur les dix
//   autres, jugée sur lui. Adoption si (1) la somme sur les cas laissés de côté baisse par rapport aux réglages actuels
//   et (2) au moins six cas sur onze s'améliorent (de plus de 0,01). La valeur retenue est celle choisie sur les onze ;
//   l'accord des plis est rapporté, et chaque terme du critère séparément.
// - Comme au recalage du 1er décembre, les parts budgétaires restent celles des réglages actuels pendant la recherche ;
//   en cas d'adoption, elles seront recalées (calibrate_supply --keep) et le tableau de bord rejoué, avec le contrôle
//   des leviers.
import { readFileSync } from "node:fs";
import { compileModel, type ModelSpec, type EventSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005", "espagne_2005",
               "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const SPEEDS = [0, 0.05, 0.1, 0.25, 0.5], DRIFTS = [0, 1, 3];
const combos = SPEEDS.flatMap((s) => DRIFTS.map((d) => [s, d] as const));
const CURRENT = combos.findIndex(([s, d]) => s === 0.5 && d === 1);
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
type Obs = Record<string, number>;
const GROWTHS = ["activite.labor_growth", "exterieur.world_growth", "import_price_growth"];
const ONE_OFF = ["menages.consumption_restraint", "activite.idle_share"];
const RATIO = ["menages.consumption", "activite.employment", "entreprises.business_investment", "entreprises.household_investment"];
const keep = (o: number, y: number) => (y <= 2019 || o >= 2022) && y <= 2025;

// Pour un cas : les quatre termes du critère, pour chaque combinaison.
function terms(kase: string): number[][] {
  const spec = loadModel(new URL(`../models/${kase}_offre.json`, import.meta.url));
  const start = spec.time!.start!, steps = spec.view!.steps!, cadre = spec.scenarios!.cadre!, reel = spec.scenarios!.reel!;
  const data = JSON.parse(readFileSync(new URL(`../${(spec as { data_file?: string }).data_file}`, import.meta.url), "utf8")).series;
  const S = (k: string): Obs => Object.fromEntries(Object.entries(data[k].values as Record<string, number | null>).filter(([, v]) => v !== null).map(([y, v]) => [y, v as number]));
  const GDP = S("gdp_bn"), DEFL = S("gdp_deflator_growth_pct"), LF = S("labour_force_m"), U = S("unemployment_rate_pct");
  const emp = (y: number) => LF[y]! * (1 - U[y]! / 100);
  const prod = (y: number) => (GDP[y + 1]! / GDP[y]!) / (1 + DEFL[y + 1]! / 100) / (emp(y + 1) / emp(y)) - 1;
  const all = { ...spec.vars, ...spec.stocks } as Record<string, { observed?: Obs }>;
  const gdpObs = all["activite.output"]!.observed!, uObs = all["activite.unemployment_rate"]!.observed!, inflObs = all["activite.inflation"]!.observed!;
  const at = (events: EventSpec[], y: number) => events.find((e) => e.at === y)?.set ?? {};
  const histModel = compileModel(spec);
  // Les modèles coupés en O ne dépendent pas de la combinaison : on les compile une fois.
  const origins: { o: number; hs: number[]; cut: ModelSpec; model: ReturnType<typeof compileModel>; events: EventSpec[] }[] = [];
  for (let o = start + 3; o <= 2024; o++) {
    const hs = [1, 2, 3, 4].filter((h) => keep(o, o + h) && gdpObs[o + h] !== undefined);
    if (!hs.length) continue;
    const cut: ModelSpec = JSON.parse(JSON.stringify(spec));
    const cAll = { ...cut.vars, ...cut.stocks } as Record<string, { observed?: Obs }>;
    for (const id of cadre.given!) cAll[id]!.observed = Object.fromEntries(Object.entries(cAll[id]!.observed!).filter(([d]) => Number(d) <= o));
    const win = [0, 1, 2, 3, 4].map((i) => o - 5 + i).filter((y) => y >= start);
    const levels = { ...at(cadre.events!, o) };
    const trend = at(reel.events!, o - 3)["activite.inflation_trend"] ?? at(reel.events!, start)["activite.inflation_trend"]!;
    const growth = Object.fromEntries(GROWTHS.map((g) => [g, mean(win.map((y) => at(reel.events!, y)[g]!))]));
    const observed: EventSpec[] = (cadre.events ?? []).map((e) => ({ at: e.at, set: { ...e.set, "activite.inflation_trend": at(reel.events!, e.at)["activite.inflation_trend"]! } }));
    const guessed: EventSpec[] = [...(cadre.events ?? []).filter((e) => e.at < o),
      { at: o, set: { ...levels, ...growth, "activite.inflation_trend": trend, productivity_growth: mean(win.map(prod)),
                      ...Object.fromEntries(ONE_OFF.map((k) => [k, levels[k] ?? 0])) } },
      { at: o + 1, set: Object.fromEntries(ONE_OFF.map((k) => [k, 0])) }];
    const events = process.env.COND === "devinees" ? guessed : observed;
    origins.push({ o, hs, cut, model: compileModel(cut), events });
  }
  return combos.map(([speed, drift]) => {
    const set = { "entreprises.share_basis": Number(process.env.SHARE_BASIS ?? 0), "entreprises.share_return": speed, "entreprises.household_return": speed, "entreprises.gap_effect": drift, "entreprises.household_rate_effect": drift };
    const hist = histModel.run({ steps, events: reel.events, overrides: { ...reel.overrides, ...set } }).series;
    const gapH = (id: string, pct: boolean) => mean(Object.entries(all[id]!.observed!).map(([d, v]) => [Number(d) - start, v] as const)
      .filter(([t]) => t > 0 && t < steps).map(([t, v]) => Math.abs(pct ? 100 * (hist[id]![t]! / v - 1) : 100 * (hist[id]![t]! - v))));
    const g: number[] = [], u: number[] = [];
    for (const { o, hs, cut, model, events } of origins) {
      const framed = model.run({ steps, events: cadre.events, given: cadre.given, overrides: { ...cadre.overrides, ...set } });
      const recal: ModelSpec = JSON.parse(JSON.stringify(cut));
      const rAll = { ...recal.vars, ...recal.stocks } as Record<string, { observed?: Obs }>;
      for (const id of RATIO.filter(() => process.env.RECAL !== "0")) {
        const obs = rAll[id]!.observed!, ys = [o - 2, o - 1, o].filter((y) => obs[y] !== undefined);
        const v = (recal.vars as Record<string, { expr: string }>)[id]!;
        v.expr = `(${v.expr}) * ${mean(ys.map((y) => obs[y]! / framed.formula![id]![y - start]!))}`;
      }
      const vi = (recal.vars as Record<string, { expr: string }>)["activite.inflation"]!;
      if (process.env.RECAL !== "0") vi.expr = `(${vi.expr}) + ${mean([o - 2, o - 1, o].map((y) => inflObs[y]! - framed.formula!["activite.inflation"]![y - start]!))}`;
      const s = compileModel(recal).run({ steps, events, given: cadre.given, overrides: { ...cadre.overrides, "activite.trend_given": 1, ...set } }).series;
      for (const h of hs) {
        const t = o + h - start;
        g.push(Math.abs(100 * (s["activite.output"]![t]! / gdpObs[o + h]! - 1)));
        if (uObs[o + h] !== undefined) u.push(Math.abs(100 * (s["activite.unemployment_rate"]![t]! - uObs[o + h]!)));
      }
    }
    return [gapH("activite.output", true), gapH("activite.unemployment_rate", false), mean(g), mean(u)];
  });
}

const T = CASES.map(terms);                                  // T[cas][combinaison][terme]
const loss = (c: number, k: number) => T[c]![k]!.reduce((s, x) => s + x, 0);
const best = (cases: number[]) => combos.map((_, k) => k).reduce((b, k) => cases.reduce((s, c) => s + loss(c, k), 0) < cases.reduce((s, c) => s + loss(c, b), 0) ? k : b);
const name = (k: number) => `rappel ${combos[k]![0]}, effet ${combos[k]![1]}`;
console.log("Validation croisée, un cas laissé de côté — critère : historique (PIB % + chômage pts) + prévision (PIB % + chômage pts)");
console.log("cas".padEnd(16) + "choix sans lui".padEnd(30) + "actuel → choisi");
let sumNow = 0, sumNew = 0, improved = 0;
const picks: number[] = [];
CASES.forEach((kase, c) => {
  const k = best(CASES.map((_, i) => i).filter((i) => i !== c)); picks.push(k);
  const a = loss(c, CURRENT), b = loss(c, k); sumNow += a; sumNew += b; if (b < a - 0.01) improved++;
  console.log(kase.padEnd(16) + name(k).padEnd(30) + `${a.toFixed(2)} → ${b.toFixed(2)}`);
});
const chosen = best(CASES.map((_, i) => i));
console.log(`\nSomme sur les cas laissés de côté : ${sumNow.toFixed(2)} → ${sumNew.toFixed(2)} (${(100 * (sumNew / sumNow - 1)).toFixed(1)} %), améliorés ${improved}/11`);
console.log(`Choix sur les onze : ${name(chosen)} ; plis d'accord : ${picks.filter((k) => k === chosen).length}/11`);
const adopt = sumNew < sumNow && improved >= 6;
console.log(`Verdict écrit d'avance : ${adopt ? "adopter" : "ne pas adopter"}`);
const labels = ["historique PIB (%)", "historique chômage (pts)", "prévision PIB (%)", "prévision chômage (pts)"];
console.log("\nChaque terme, somme des onze cas, réglages actuels → choisis :");
labels.forEach((l, j) => {
  const a = T.reduce((s, t) => s + t[CURRENT]![j]!, 0), b = T.reduce((s, t) => s + t[chosen]![j]!, 0);
  console.log(`  ${l.padEnd(26)} ${a.toFixed(2)} → ${b.toFixed(2)}  (${T.filter((t) => t[chosen]![j]! < t[CURRENT]![j]! - 0.01).length}/11 mieux)`);
});
console.log("\nCritère total sur les onze, par combinaison (lignes : rappel ; colonnes : effet taux − croissance " + DRIFTS.join(" / ") + ")");
for (const s of SPEEDS) console.log(String(s).padEnd(6) + DRIFTS.map((d) => { const k = combos.findIndex(([a, b]) => a === s && b === d); return CASES.reduce((x, _, c) => x + loss(c, k), 0).toFixed(1).padStart(8); }).join(""));
console.log("\nChaque terme par combinaison (somme des onze cas) : historique PIB / historique chômage / prévision PIB / prévision chômage");
combos.forEach(([s, d], k) => console.log(`  rappel ${String(s).padEnd(5)} effet ${d} :` + [0, 1, 2, 3].map((j) => T.reduce((x, t) => x + t[k]![j]!, 0).toFixed(2).padStart(9)).join("")));
