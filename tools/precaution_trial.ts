// Épargne de précaution, d'après le court terme de la consommation de Mésange (2026-11-30, 15 h 45).
//     cd engine && node ../tools/precaution_trial.ts
// Ce qui a été annoncé à Rodolphe était la consommation de Mésange entière. Deux de ses trois morceaux ne
// peuvent pas être essayés ici : le revenu de l'année même crée une boucle instantanée (consommation → PIB →
// revenu → consommation), que le moteur refuse tant qu'il n'a pas de solveur (étape 5) ; le retour progressif
// vers une part cible est l'« habitude » déjà essayée et refusée le 29. Reste le morceau neuf : le chômage.
// Régime 1 de la règle : un seul postulat, valeurs posées avant le passage — la consommation baisse de 0,4 %
// par point de chômage au-dessus du niveau habituel (`precaution` 0,4), le niveau habituel suivant le chômage
// de l'année passée en 5 ans (`unemployment_memory`). Conditions écrites avant le passage : la consommation
// libérée seule (le reste donné, scénario `cadre`) voit son erreur cumulée sur les onze cas baisser, et une
// majorité de cas s'améliorer de plus de 0,02 point. Le reste est rapporté et ne décide pas.
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { compileModel, type ModelSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const PRECAUTION = Number(process.env.PRECAUTION ?? 0.4);
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

// Le modèle d'offre, avec le bloc des ménages remplacé par la variante (à 0 elle est identique à l'original).
function load(name: string, precaution: number) {
  const raw = JSON.parse(readFileSync(new URL(`../models/${name}_offre.json`, import.meta.url), "utf8"));
  const u0 = raw.modules.activite.with.unemployment_ref;
  const m = raw.modules.menages;
  m.use = "blocks/france/menages_precaution";
  m.inputs.unemployment_rate = "activite.unemployment_rate";
  m.with.unemployment_0 = typeof u0 === "number" ? u0 : u0.value;
  m.with.precaution = precaution;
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
  return [gap(alone.series, "menages.consumption", "pib"), gap(alone.series, "activite.output", "%"),
          gap(free.series, "activite.output", "%"), gap(free.series, "activite.unemployment_rate", "pt"),
          gap(free.series, "menages.saving_rate", "pt")];
}
const rows: number[][][] = [];
console.log(`précaution ${PRECAUTION}`);
console.log("cas              conso seule (pts PIB)  PIB seul (%)     | tout libre : PIB (%)     chômage (pts)    épargne (pts)");
for (const name of CASES) {
  const b = measure(load(name, 0)), a = measure(load(name, PRECAUTION));
  rows.push([b, a]);
  const c = (i: number) => `${b[i]!.toFixed(2)} → ${a[i]!.toFixed(2)}`.padEnd(17);
  console.log(name.padEnd(17) + c(0).padEnd(23) + c(1) + "| " + c(2).padEnd(25) + c(3) + c(4));
}
const sum = (k: number, j: number) => rows.reduce((s, r) => s + r[k]![j]!, 0);
const better = (j: number) => rows.filter((r) => r[1]![j]! < r[0]![j]! - 0.02).length;
const names = ["consommation libérée seule", "PIB libéré avec elle", "tout libre : PIB", "tout libre : chômage", "tout libre : taux d'épargne"];
for (let j = 0; j < 5; j++) console.log(`${names[j]!.padEnd(28)} ${sum(0, j).toFixed(2)} → ${sum(1, j).toFixed(2)}, améliorés ${better(j)}/11`);
const ok = sum(1, 0) < sum(0, 0) && better(0) >= 6;
console.log(`\nVerdict selon la règle écrite avant le passage : ${ok ? "adopté" : "refusé"}.`);
