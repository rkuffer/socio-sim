// La séparation de l'investissement des ménages, rejugée sous la règle d'adoption révisée (2026-12-01, 12 h 05).
//     mkdir -p /tmp/v24 && cp models/*_offre.json /tmp/v24/
//     for a in "" 2005 "allemagne 2005" …; do SPLIT=1 python3 tools/build_backtest.py $a; done   # puis calibrate_supply --keep --write
//     cd engine && BEFORE=/tmp/v24 node ../tools/housing_split_v24_trial.ts
// L'essai du 29 novembre, refusé par l'ancienne règle, refait sur les blocs d'aujourd'hui (partage du revenu,
// revenu de l'année) : blocs `entreprises_partage_logement` et `menages_revenu_logement`. Rien n'est réglé de
// nouveau : 6 % du PIB et 0,25 par an (choisis par validation croisée le 29), usure des logements 2 % (posée).
// C'est surtout de la structure (qui investit, qui paie, un stock de logements qui s'use) et un peu de comportement
// (la part qui revient vers 6 %). Conditions écrites avant le passage, règle du 1er décembre :
//   1. les comptes bouclent dans les onze cas et sous les trois scénarios, aucun témoin ne se réveille au-delà de
//      ce qu'il montrait avant ;
//   2. l'histoire ne se dégrade pas de plus de 5 % : investissement libéré seul et PIB tout libre, erreur cumulée ;
//   3. le contrôle des leviers ne s'éloigne pas de Mésange (lu à part avec tools/lever_responses.ts).
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { compileModel, type ModelSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const before = process.env.BEFORE ?? "/tmp/v24";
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
  return [gap(alone.series, "entreprises.investment", "pib"), gap(alone.series, "activite.output", "%"),
          gap(free.series, "activite.output", "%"), gap(free.series, "activite.unemployment_rate", "pt"),
          gap(free.series, "menages.consumption", "pib"), witness];
}
const loadBefore = (name: string) => {
  const tmp = new URL(`../models/.before_${name}.json`, import.meta.url);
  writeFileSync(tmp, readFileSync(`${before}/${name}_offre.json`, "utf8"));
  try { return loadModel(tmp); } finally { unlinkSync(tmp); }
};
const rows: number[][][] = [];
console.log("cas              invest. seul (pts PIB)  PIB avec lui (%) | tout libre : PIB (%)   chômage (pts)   conso (pts PIB)  témoin");
for (const name of CASES) {
  const b = measure(loadBefore(name), ["entreprises.investment"]);
  const a = measure(loadModel(new URL(`../models/${name}_offre.json`, import.meta.url)), ["entreprises.business_investment", "entreprises.household_investment"]);
  rows.push([b, a]);
  const c = (i: number) => `${b[i]!.toFixed(2)} → ${a[i]!.toFixed(2)}`.padEnd(16);
  console.log(name.padEnd(17) + c(0).padEnd(24) + c(1) + " | " + c(2).padEnd(22) + c(3) + c(4) + `${b[5]!.toFixed(3)} → ${a[5]!.toFixed(3)}`);
}
const sum = (k: number, j: number) => rows.reduce((s, r) => s + r[k]![j]!, 0);
const better = (j: number) => rows.filter((r) => r[1]![j]! < r[0]![j]! - 0.02).length;
const names = ["investissement libéré seul", "PIB libéré avec lui", "tout libre : PIB", "tout libre : chômage", "tout libre : consommation"];
for (let j = 0; j < 5; j++) console.log(`${names[j]!.padEnd(28)} ${sum(0, j).toFixed(2)} → ${sum(1, j).toFixed(2)} (${(100 * (sum(1, j) / sum(0, j) - 1)).toFixed(1)} %), améliorés ${better(j)}/11`);
const history = sum(1, 0) <= 1.05 * sum(0, 0) && sum(1, 2) <= 1.05 * sum(0, 2);
const witnesses = rows.every((r) => r[1]![5]! <= r[0]![5]! + 0.005);
console.log(`\nConditions 1 (témoins) : ${witnesses ? "tenue" : "manquée"} ; 2 (histoire, 5 %) : ${history ? "tenue" : "manquée"} ; 3 (leviers) : à lire à part.`);
