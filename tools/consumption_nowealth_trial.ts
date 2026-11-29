// La consommation sans terme de patrimoine (2026-11-29, 18 h 45).
//     cd engine && DIR=/tmp/before node ../tools/consumption_nowealth_trial.ts
// Régime 1 de la règle (un postulat, une seule valeur posée d'avance : un poids du patrimoine nul ; la part du
// revenu consommée est recalée pour que la première année ne bouge pas). Conditions écrites avant le passage :
// la consommation libérée seule (le reste donné) voit son erreur cumulée sur les onze cas baisser, et une majorité
// de cas s'améliorer. Le PIB libéré avec elle et les passages tout libres sont rapportés, ils ne décident pas.
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { compileModel, type ModelSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const dir = process.env.DIR;
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const load = (name: string) => {
  if (!dir) return loadModel(new URL(`../models/${name}_offre.json`, import.meta.url));
  const tmp = new URL(`../models/.trial_${name}.json`, import.meta.url);
  writeFileSync(tmp, readFileSync(`${dir}/${name}_offre.json`, "utf8"));
  try { return loadModel(tmp); } finally { unlinkSync(tmp); }
};
function measure(spec: ModelSpec, overrides: Record<string, number>) {
  const steps = spec.view!.steps!, start = spec.time!.start!, model = compileModel(spec);
  const all = { ...spec.vars, ...spec.stocks } as Record<string, { observed?: Record<string, number> }>;
  const gdp = all["activite.output"]!.observed!;
  const gap = (series: Record<string, Float64Array>, id: string, kind: "pib" | "%" | "pt") => {
    const pts = Object.entries(all[id]!.observed!).map(([d, v]) => [Number(d) - start, v, gdp[d]!] as const).filter(([t]) => t > 0 && t < steps);
    return mean(pts.map(([t, v, y]) => Math.abs(kind === "pib" ? 100 * (series[id]![t]! - v) / y : kind === "pt" ? 100 * (series[id]![t]! - v) : 100 * (series[id]![t]! / v - 1))));
  };
  const cadre = spec.scenarios!.cadre!, reel = spec.scenarios!.reel!;
  const alone = model.run({ steps, overrides, events: cadre.events, given: cadre.given!.filter((id) => id !== "menages.consumption") });
  const free = model.run({ steps, overrides: { ...reel.overrides, ...overrides }, events: reel.events });
  return [gap(alone.series, "menages.consumption", "pib"), gap(alone.series, "activite.output", "%"),
          gap(free.series, "activite.output", "%"), gap(free.series, "activite.unemployment_rate", "pt")];
}
const rows: number[][][] = [];
console.log("cas              consommation libérée seule (pts PIB)   PIB (%)          | tout libre : PIB (%)      chômage (pts)");
for (const name of CASES) {
  const spec = load(name);
  const cadre = spec.scenarios!.cadre!;
  const r0 = compileModel(spec).run({ steps: 1, events: cadre.events, given: cadre.given });
  const cw = spec.params["menages.consumption_wealth"]!.value!, cy = spec.params["menages.consumption_income"]!.value!;
  const cy0 = cy + cw * r0.series["menages.wealth"]![0]! / r0.series["menages.expected_income"]![0]!;
  const b = measure(spec, {}), a = measure(spec, { "menages.consumption_wealth": 0, "menages.consumption_income": cy0 });
  rows.push([b, a]);
  const c = (i: number) => `${b[i]!.toFixed(2)} → ${a[i]!.toFixed(2)}`.padEnd(15);
  console.log(name.padEnd(17) + c(0).padEnd(38) + c(1) + "  | " + c(2).padEnd(24) + c(3) + `   part du revenu ${cy.toFixed(3)} → ${cy0.toFixed(3)}`);
}
const sum = (k: number, j: number) => rows.reduce((s, r) => s + r[k]![j]!, 0);
const better = (j: number) => rows.filter((r) => r[1]![j]! < r[0]![j]! - 0.02).length;
console.log(`\nSommes : consommation libérée seule ${sum(0, 0).toFixed(2)} → ${sum(1, 0).toFixed(2)} (${better(0)}/11 améliorés) ; PIB libéré seul ${sum(0, 1).toFixed(2)} → ${sum(1, 1).toFixed(2)} (${better(1)}/11) ;`);
console.log(`tout libre : PIB ${sum(0, 2).toFixed(2)} → ${sum(1, 2).toFixed(2)} (${better(2)}/11), chômage ${sum(0, 3).toFixed(2)} → ${sum(1, 3).toFixed(2)} (${better(3)}/11).`);
