// Recalage périodique par validation croisée (règle du 1er décembre, point 3), écrit avant tout passage.
//     cd engine && node ../tools/refit_cv.ts
// Trois changements de structure sont entrés aujourd'hui (revenu de l'année, logement, part distribuée mesurée)
// alors que les réglages de comportement dataient des structures précédentes. On les recale une fois, ensemble.
//
// Réglages déclarés et grille (posée avant de voir un résultat ; la valeur actuelle est au milieu de chaque liste) :
//   activite.price_tension                                  0,05 / 0,1 / 0,3   (tension des capacités sur les prix)
//   activite.employment_speed                               0,3 / 0,5 / 0,7    (vitesse de l'emploi vers la production)
//   entreprises.gap_effect = entreprises.household_rate_effect   1 / 3 / 5     (effet taux − croissance, liés comme en variante B)
//   entreprises.share_return = entreprises.household_return      0,1 / 0,25 / 0,5  (vitesse de retour des parts investies)
//   exterieur.import_price_sensitivity                      0 / 0,25 / 0,5     (importations et prix relatifs)
// Hors liste : ce qui est calé sur la première année (part du revenu consommée, poids du patrimoine), ce qui vient
// d'être adopté sur Mésange (poids du revenu de l'année) et les conditions données (tendance des prix, parts).
//
// Critère, par cas : écart moyen du PIB (%) + écart moyen du chômage (points), simulation tout libre « Conditions
// réelles », années après le départ. Validation croisée en laissant un cas de côté : pour chaque cas, on choisit la
// combinaison qui minimise la somme sur les dix autres, et on la juge sur lui.
// Adoption si (1) la somme des erreurs sur les cas laissés de côté baisse par rapport aux réglages actuels et (2) au
// moins six cas sur onze s'améliorent. La valeur retenue est celle choisie sur les onze ; l'accord des plis est
// rapporté. Limite dite d'avance : les parts budgétaires restent celles calées sur les réglages actuels pendant la
// recherche ; elles seront recalées après coup (calibrate_supply --keep) et le verdict rejoué.
import { compileModel, type ModelSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const GRID: [string[], number[]][] = [
  [["activite.price_tension"], [0.05, 0.1, 0.3]],
  [["activite.employment_speed"], [0.3, 0.5, 0.7]],
  [["entreprises.gap_effect", "entreprises.household_rate_effect"], [1, 3, 5]],
  [["entreprises.share_return", "entreprises.household_return"], [0.1, 0.25, 0.5]],
  [["exterieur.import_price_sensitivity"], [0, 0.25, 0.5]],
];
const combos: number[][] = [[]];
for (const [, values] of GRID) combos.splice(0, combos.length, ...combos.flatMap((c) => values.map((v) => [...c, v])));
const CURRENT = combos.findIndex((c) => c.every((v, i) => v === GRID[i]![1][1]));
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

function lossesFor(name: string): number[] {
  const spec = loadModel(new URL(`../models/${name}_offre.json`, import.meta.url)) as ModelSpec;
  const steps = spec.view!.steps!, start = spec.time!.start!, model = compileModel(spec), reel = spec.scenarios!.reel!;
  const all = { ...spec.vars, ...spec.stocks } as Record<string, { observed?: Record<string, number> }>;
  const gdp = all["activite.output"]!.observed!, u = all["activite.unemployment_rate"]!.observed!;
  const years = (o: Record<string, number>) => Object.keys(o).map(Number).filter((y) => y > start && y - start < steps);
  return combos.map((c) => {
    const overrides: Record<string, number> = { ...(reel.overrides ?? {}) } as Record<string, number>;
    GRID.forEach(([ids], i) => ids.forEach((id) => { overrides[id] = c[i]!; }));
    try {
      const s = model.run({ steps, overrides, events: reel.events }).series;
      return mean(years(gdp).map((y) => Math.abs(100 * (s["activite.output"]![y - start]! / gdp[y]! - 1))))
           + mean(years(u).map((y) => Math.abs(100 * (s["activite.unemployment_rate"]![y - start]! - u[y]!))));
    } catch { return Infinity; }   // une combinaison que le solveur refuse est exclue, pas approchée
  });
}

const L = CASES.map((n) => { const t = Date.now(); const l = lossesFor(n); console.error(`${n} ${((Date.now() - t) / 1000).toFixed(0)} s`); return l; });
const label = (k: number) => combos[k]!.join(" / ");
const best = (rows: number[]) => { let k = 0; combos.forEach((_, j) => { const s = rows.reduce((a, i) => a + L[i]![j]!, 0), b = rows.reduce((a, i) => a + L[i]![k]!, 0); if (s < b) k = j; }); return k; };
console.log(`réglages actuels : ${label(CURRENT)}   (tension / vitesse emploi / effet taux / retour des parts / prix importés)`);
let before = 0, after = 0, improved = 0;
const picks: number[] = [];
CASES.forEach((name, i) => {
  const k = best(CASES.map((_, j) => j).filter((j) => j !== i)); picks.push(k);
  before += L[i]![CURRENT]!; after += L[i]![k]!; if (L[i]![k]! < L[i]![CURRENT]! - 0.02) improved++;
  console.log(`${name.padEnd(16)} laissé de côté : ${L[i]![CURRENT]!.toFixed(2)} → ${L[i]![k]!.toFixed(2)}   choisi sans lui : ${label(k)}`);
});
const all11 = best(CASES.map((_, j) => j));
const agree = picks.filter((k) => k === all11).length;
console.log(`\nsomme sur les cas laissés de côté : ${before.toFixed(2)} → ${after.toFixed(2)} (${(100 * (after / before - 1)).toFixed(1)} %), améliorés ${improved}/11`);
console.log(`choisi sur les onze : ${label(all11)} (somme ${CASES.reduce((a, _, i) => a + L[i]![all11]!, 0).toFixed(2)} contre ${before.toFixed(2)}) ; plis d'accord : ${agree}/11`);
console.log(`verdict écrit d'avance : ${after < before && improved >= 6 ? "ADOPTER" : "NE PAS ADOPTER"}`);
