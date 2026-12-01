// La consommation qui lit le revenu de l'année : premier usage du solveur (2026-12-01).
//     cd engine && node ../tools/current_income_trial.ts
// Régime 1 de la règle : un seul postulat, une valeur posée avant le passage. Les ménages règlent leur dépense
// sur un mélange du revenu touché dans l'année (poids 0,5) et du revenu qu'ils attendaient (bloc
// `menages_revenu_courant`). Le poids vient de Mésange : une baisse d'impôt y fait la première année environ
// la moitié de son effet de la deuxième (0,41 contre 0,83). Rien d'autre ne change : la part consommée et le
// poids du patrimoine restent ceux du modèle, et la première année tombe toujours sur les comptes.
// Conditions écrites avant le passage : la consommation libérée seule (le reste donné, scénario `cadre`) voit
// son erreur cumulée sur les onze cas baisser, et une majorité de cas s'améliorer de plus de 0,02 point.
// Rapportés sans décider : le PIB libéré avec elle, les passages tout libres, et la réponse de la France à une
// baisse d'impôt sur le revenu d'un point de PIB (contrôle des leviers ; Mésange : +0,41 % puis +0,83 %).
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { compileModel, type ModelSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const WEIGHT = Number(process.env.WEIGHT ?? 0.5);
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

function load(name: string, trial: boolean) {
  if (!trial) return loadModel(new URL(`../models/${name}_offre.json`, import.meta.url));
  const raw = JSON.parse(readFileSync(new URL(`../models/${name}_offre.json`, import.meta.url), "utf8"));
  raw.simultaneous = true;
  raw.modules.menages.use = "blocks/france/menages_revenu_courant";
  raw.modules.menages.with.current_income_weight = WEIGHT;
  const tmp = new URL(`../models/.trial_${name}.json`, import.meta.url);
  writeFileSync(tmp, JSON.stringify(raw));
  try { return loadModel(tmp); } finally { unlinkSync(tmp); }
}
function measure(spec: ModelSpec) {
  const steps = spec.view!.steps!, start = spec.time!.start!, model = compileModel(spec);
  const all = { ...spec.vars, ...spec.stocks } as Record<string, { observed?: Record<string, number> }>;
  const gdp = all["activite.output"]!.observed!;
  const gap = (series: Record<string, Float64Array>, id: string, kind: "pib" | "%" | "pt") => {
    const pts = Object.entries(all[id]!.observed!).map(([d, v]) => [Number(d) - start, v, gdp[d]!] as const).filter(([t]) => t > 0 && t < steps);
    return mean(pts.map(([t, v, y]) => Math.abs(kind === "pib" ? 100 * (series[id]![t]! - v) / y : kind === "pt" ? 100 * (series[id]![t]! - v) : 100 * (series[id]![t]! / v - 1))));
  };
  const cadre = spec.scenarios!.cadre!, reel = spec.scenarios!.reel!;
  const alone = model.run({ steps, events: cadre.events, given: cadre.given!.filter((id) => id !== "menages.consumption") });
  const free = model.run({ steps, overrides: reel.overrides, events: reel.events });
  return { v: [gap(alone.series, "menages.consumption", "pib"), gap(alone.series, "activite.output", "%"),
               gap(free.series, "activite.output", "%"), gap(free.series, "activite.unemployment_rate", "pt"),
               gap(free.series, "menages.saving_rate", "pt")], blocks: model.blocks };
}
/** Baisse de l'impôt sur le revenu d'un point de PIB, permanente, un an après le départ : écart de PIB en %. */
function taxCut(spec: ModelSpec) {
  const model = compileModel(spec), steps = spec.view!.steps!, start = spec.time!.start!, reel = spec.scenarios!.reel!;
  const opts = { steps, overrides: reel.overrides, events: reel.events ?? [] };
  const base = model.run(opts), id = "etat.household_income_tax_rate";
  const d = -0.01 * base.series["activite.output"]![1]! / base.series["menages.household_income"]![1]!;
  const at = (t: number) => base.params[id]?.[t] ?? spec.params[id]!.value!;
  const extra = Array.from({ length: steps - 1 }, (_, i) => ({ at: start + 1 + i, set: { [id]: at(1 + i) + d } }));
  const run = model.run({ ...opts, events: [...opts.events, ...extra] });
  return [1, 2, 5].map((t) => 100 * (run.series["activite.output"]![t]! / base.series["activite.output"]![t]! - 1));
}
const rows: number[][][] = [];
console.log(`poids du revenu de l'année : ${WEIGHT}`);
console.log("cas              conso seule (pts PIB)  PIB seul (%)     | tout libre : PIB (%)     chômage (pts)    épargne (pts)");
for (const name of CASES) {
  const b = measure(load(name, false)), a = measure(load(name, true));
  if (name === CASES[0]) console.log(`  (bloc simultané : ${a.blocks.map((bl) => bl.length + " grandeurs").join(", ")})`);
  rows.push([b.v, a.v]);
  const c = (i: number) => `${b.v[i]!.toFixed(2)} → ${a.v[i]!.toFixed(2)}`.padEnd(17);
  console.log(name.padEnd(17) + c(0).padEnd(23) + c(1) + "| " + c(2).padEnd(25) + c(3) + c(4));
}
const sum = (k: number, j: number) => rows.reduce((s, r) => s + r[k]![j]!, 0);
const better = (j: number) => rows.filter((r) => r[1]![j]! < r[0]![j]! - 0.02).length;
const names = ["consommation libérée seule", "PIB libéré avec elle", "tout libre : PIB", "tout libre : chômage", "tout libre : taux d'épargne"];
for (let j = 0; j < 5; j++) console.log(`${names[j]!.padEnd(28)} ${sum(0, j).toFixed(2)} → ${sum(1, j).toFixed(2)}, améliorés ${better(j)}/11`);
const f = (r: number[]) => r.map((v) => (v >= 0 ? "+" : "") + v.toFixed(2)).join(" / ");
console.log(`\nBaisse d'impôt sur le revenu de 1 point de PIB, France 2010, PIB à 1, 2 et 5 ans : ${f(taxCut(load("france_2010", false)))} → ${f(taxCut(load("france_2010", true)))} (Mésange +0,41 / +0,83 / +0,81)`);
const ok = sum(1, 0) < sum(0, 0) && better(0) >= 6;
console.log(`\nVerdict selon la règle écrite avant le passage : ${ok ? "adopté" : "refusé"}.`);
