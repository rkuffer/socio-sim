// La consommation à correction d'erreur, après Mésange (2026-12-01, 13 h 45 ; Rodolphe : « je te laisse
// déterminer ce qui est le plus utile »).
//     mkdir -p /tmp/v25 && cp models/*_offre.json /tmp/v25/
//     for a in "" 2005 "allemagne 2005" …; do ECM=1 python3 tools/build_backtest.py $a; done   # puis calibrate_supply --keep --write
//     cd engine && BEFORE=/tmp/v25 node ../tools/consumption_ecm_trial.ts
// Bloc `menages_correction` : la formule actuelle (revenu de l'année et attendu, plus patrimoine) devient la
// dépense cible ; la dépense voulue = (1 − rappel) × part dépensée l'an dernier × revenu de l'année + rappel ×
// cible. Fondement : toutes les équations de comportement de Mésange sont à correction d'erreur, rappel de la
// consommation 0,16 par trimestre (≈ 0,5 par an). Une seule variante, rappel 0,5 posé avant le passage.
// Motif : l'essai sans patrimoine a montré que l'histoire veut l'ancrage lent et les leviers une réponse forte au
// revenu de l'année ; l'habitude donne la seconde, la cible garde le premier. C'est l'habitude du 29 novembre
// (refusée alors sur son erreur propre, mitigée), refaite avec le revenu de l'année et jugée par la quatrième règle.
// Conditions écrites avant le passage :
//   1. les comptes bouclent dans les onze cas et sous les trois scénarios, aucun témoin au-delà de ce qu'il montrait ;
//   2. l'histoire ne se dégrade pas de plus de 5 % : consommation libérée seule et PIB tout libre, erreur cumulée ;
//   3. le contrôle des leviers se rapproche de Mésange (distance cumulée, lue à part avec tools/lever_responses.ts).
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { compileModel, type ModelSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const before = process.env.BEFORE ?? "/tmp/v25";
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
function measure(spec: ModelSpec, inv: string[]) {
  const steps = spec.view!.steps!, start = spec.time!.start!, model = compileModel(spec);
  const all = { ...spec.vars, ...spec.stocks } as Record<string, { observed?: Record<string, number>; witness?: boolean }>;
  const gdp = all["activite.output"]!.observed!;
  const gap = (series: Record<string, Float64Array>, id: string, kind: "pib" | "%" | "pt") => {
    const pts = Object.entries(all[id]!.observed!).map(([d, v]) => [Number(d) - start, v, gdp[d]!] as const).filter(([t]) => t > 0 && t < steps);
    return mean(pts.map(([t, v, y]) => Math.abs(kind === "pib" ? 100 * (series[id]![t]! - v) / y : kind === "pt" ? 100 * (series[id]![t]! - v) : 100 * (series[id]![t]! / v - 1))));
  };
  const cadre = spec.scenarios!.cadre!, reel = spec.scenarios!.reel!, tendances = spec.scenarios!.tendances!;
  const alone = model.run({ steps, events: cadre.events, given: cadre.given!.filter((id) => !inv.includes(id)) });
  const free = model.run({ steps, overrides: reel.overrides, events: reel.events });
  model.run({ steps, overrides: tendances.overrides, events: tendances.events }); // les comptes doivent boucler ici aussi
  const witnesses = Object.entries(all).filter(([, v]) => v.witness).map(([id]) => id);
  const witness = Math.max(0, ...witnesses.flatMap((id) => [...free.series[id]!].map(Math.abs)));
  return [gap(alone.series, "menages.consumption", "pib"), gap(alone.series, "activite.output", "%"),
          gap(free.series, "activite.output", "%"), gap(free.series, "activite.unemployment_rate", "pt"),
          gap(free.series, "menages.consumption", "pib"), witness];
}
const loadBefore = (name: string) => {
  const tmp = new URL(`../models/.before_${name}.json`, import.meta.url);
  writeFileSync(tmp, readFileSync(`${before}/${name}_offre.json`, "utf8"));
  try { return loadModel(tmp); } finally { unlinkSync(tmp); }
};
const rows: number[][][] = [];
console.log("cas              conso seule (pts PIB)   PIB avec lui (%) | tout libre : PIB (%)   chômage (pts)   conso (pts PIB)  témoin");
for (const name of CASES) {
  const b = measure(loadBefore(name), ["menages.consumption"]);
  const a = measure(loadModel(new URL(`../models/${name}_offre.json`, import.meta.url)), ["menages.consumption"]);
  rows.push([b, a]);
  const c = (i: number) => `${b[i]!.toFixed(2)} → ${a[i]!.toFixed(2)}`.padEnd(16);
  console.log(name.padEnd(17) + c(0).padEnd(24) + c(1) + " | " + c(2).padEnd(22) + c(3) + c(4) + `${b[5]!.toFixed(3)} → ${a[5]!.toFixed(3)}`);
}
const sum = (k: number, j: number) => rows.reduce((s, r) => s + r[k]![j]!, 0);
const better = (j: number) => rows.filter((r) => r[1]![j]! < r[0]![j]! - 0.02).length;
const names = ["consommation libérée seule", "PIB libéré avec elle", "tout libre : PIB", "tout libre : chômage", "tout libre : consommation"];
for (let j = 0; j < 5; j++) console.log(`${names[j]!.padEnd(28)} ${sum(0, j).toFixed(2)} → ${sum(1, j).toFixed(2)} (${(100 * (sum(1, j) / sum(0, j) - 1)).toFixed(1)} %), améliorés ${better(j)}/11`);
const history = sum(1, 0) <= 1.05 * sum(0, 0) && sum(1, 2) <= 1.05 * sum(0, 2);
const witnesses = rows.every((r) => r[1]![5]! <= r[0]![5]! + 0.005);
console.log(`\nConditions 1 (témoins) : ${witnesses ? "tenue" : "manquée"} ; 2 (histoire, 5 %) : ${history ? "tenue" : "manquée"} ; 3 (leviers) : à lire à part.`);
