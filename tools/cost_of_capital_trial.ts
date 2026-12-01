// L'investissement des entreprises sur le coût réel du capital, après Mésange (2026-12-01, 14 h 40 ; Rodolphe : « next »).
//     mkdir -p /tmp/v28 && cp models/*_offre.json /tmp/v28/
//     for a in "" 2005 "allemagne 2005" …; do COST=1 python3 tools/build_backtest.py $a; done   # puis calibrate_supply --keep --write
//     cd engine && BEFORE=/tmp/v28 node ../tools/cost_of_capital_trial.ts
// Motif : le recalage du matin a ramené l'effet « taux − croissance » de 3 à 1, et une hausse des taux est devenue
// expansive à long terme (+0,2 % de PIB à 14 ans, Mésange −3,1). Bloc `entreprises_cout_capital` : part visée =
// 12 % × ((taux réel de référence + usure et prime) / coût réel du capital)^élasticité, coût = taux du marché − hausse
// des prix ressentie (lissée sur deux ans) + usure et prime. Une seule variante, valeurs posées avant le passage :
// élasticité 0,44 (Mésange), usure et prime 0,10, taux réel de référence 0,02 ; rien d'autre ne change.
// Conditions écrites avant le passage (quatrième règle, point 2) :
//   1. les comptes bouclent dans les onze cas et sous les trois scénarios, aucun témoin au-delà de ce qu'il montrait ;
//   2. l'histoire ne se dégrade pas de plus de 5 % : PIB tout libre, et chômage tout libre (lu dans le tableau) ;
//   3. les leviers se rapprochent de Mésange : le choc de taux retrouve son signe à long terme, et la distance cumulée
//      (tools/lever_responses.ts) ne s'éloigne pas.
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
  return [gap(free.series, "menages.household_income", "pib"), gap(free.series, "menages.saving_rate", "pt"),
          gap(free.series, "activite.output", "%"), gap(free.series, "activite.unemployment_rate", "pt"),
          gap(free.series, "menages.consumption", "pib"), witness];
}
const loadBefore = (name: string) => {
  const tmp = new URL(`../models/.before_${name}.json`, import.meta.url);
  writeFileSync(tmp, readFileSync(`${before}/${name}_offre.json`, "utf8"));
  try { return loadModel(tmp); } finally { unlinkSync(tmp); }
};
const rows: number[][][] = [];
console.log("cas              revenu ménages (pts PIB)  épargne (pts)   | tout libre : PIB (%)   chômage (pts)   conso (pts PIB)  témoin");
for (const name of CASES) {
  const b = measure(loadBefore(name), ["menages.consumption"]);
  const a = measure(loadModel(new URL(`../models/${name}_offre.json`, import.meta.url)), ["menages.consumption"]);
  rows.push([b, a]);
  const c = (i: number) => `${b[i]!.toFixed(2)} → ${a[i]!.toFixed(2)}`.padEnd(16);
  console.log(name.padEnd(17) + c(0).padEnd(24) + c(1) + " | " + c(2).padEnd(22) + c(3) + c(4) + `${b[5]!.toFixed(3)} → ${a[5]!.toFixed(3)}`);
}
const sum = (k: number, j: number) => rows.reduce((s, r) => s + r[k]![j]!, 0);
const better = (j: number) => rows.filter((r) => r[1]![j]! < r[0]![j]! - 0.02).length;
const names = ["tout libre : revenu ménages", "tout libre : taux d'épargne", "tout libre : PIB", "tout libre : chômage", "tout libre : consommation"];
for (let j = 0; j < 5; j++) console.log(`${names[j]!.padEnd(28)} ${sum(0, j).toFixed(2)} → ${sum(1, j).toFixed(2)} (${(100 * (sum(1, j) / sum(0, j) - 1)).toFixed(1)} %), améliorés ${better(j)}/11`);
const history = sum(1, 2) <= 1.05 * sum(0, 2);
const witnesses = rows.every((r) => r[1]![5]! <= r[0]![5]! + 0.005);
console.log(`\nConditions 1 (témoins) : ${witnesses ? "tenue" : "manquée"} ; 2 (pas de dégât massif, PIB +5 %) : ${history ? "tenue" : "manquée"} ; 3 (leviers) : à lire à part.`);
