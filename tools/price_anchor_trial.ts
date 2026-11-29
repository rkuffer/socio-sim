// Essai du 29 novembre 2026 : d'où part, et vers quoi revient, la hausse des prix attendue.
// La formule de prix est rejouée seule (elle se nourrit de ses propres hausses passées ; écart de production,
// chômage et prix étrangers donnés), sur chaque cas, pour plusieurs façons d'ancrer l'attente.
//     cd engine && node ../tools/price_anchor_trial.ts [modèle ...]
// Par cas : écart annuel moyen (points), puis niveau des prix cumulé : pire écart / écart final (%).
//
// Second passage (2026-11-29, 16 h) : la norme n'est plus un chiffre commun mais la cible annoncée
// par la banque centrale du pays (data/inflation_targets.json), connue d'avance ; en variante, la
// cible est corrigée de l'écart habituel entre l'IPC (que visent les banques centrales) et le
// déflateur du PIB (que suit le modèle), mesuré sur les cinq années menant au départ, comme les
// autres ancres de départ. Barre écrite avant les passages, sur le pire écart cumulé du niveau des
// prix, la formule jugée seule : (1) la somme sur les sept cas connus baisse, (2) au moins quatre
// cas sur sept s'améliorent de plus de 0,3 point, (3) la Tchéquie, jamais regardée, s'améliore de
// plus de 0,3 point. Un seul couple (correction, rappel) est retenu avant d'aller en Tchéquie.
import { loadModel } from "../engine/src/load.ts";
import { compileModel } from "../engine/src/engine.ts";
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
type V = { label: string; start?: number; memory?: number; pull?: number; target?: number };
const VS: V[] = [{ label: "en place (départ : 5 ans d'avant, mémoire 12)" }];
for (const target of [0.015, 0.02]) {
  VS.push({ label: `départ ${100 * target} %, mémoire 12`, start: target });
  for (const pull of [0.1, 0.2, 0.4]) VS.push({ label: `départ propre, rappel ${pull} vers ${100 * target} %`, pull, target });
  for (const pull of [0.1, 0.2, 0.4]) VS.push({ label: `départ ${100 * target} %, rappel ${pull} vers ${100 * target} %`, start: target, pull, target });
}
for (const memory of [3, 6]) VS.push({ label: `départ propre, mémoire ${memory}`, memory });

// La cible annoncée du pays, par année, brute ou corrigée de l'écart IPC → déflateur d'avant le départ.
import { readFileSync } from "node:fs";
const TGT = JSON.parse(readFileSync(new URL("../data/inflation_targets.json", import.meta.url), "utf8")) as {
  targets: Record<string, { from: number; value: number }[]>;
  hicp: Record<string, Record<string, number>>;
};
type V2 = V & { announced?: boolean; corrected?: boolean };
const VS2: V2[] = VS as V2[];
for (const corrected of [false, true])
  for (const pull of [0.1, 0.2, 0.4])
    VS2.push({ label: `départ propre, rappel ${pull} vers la cible annoncée${corrected ? ", corrigée IPC→défl." : ""}`, pull, announced: true, corrected });
function normOf(name: string, expected0: number): { at: (year: number) => number; gapText: string } {
  const country = name.replace(/_\d{4}.*/, "");
  const start = Number(name.match(/_(\d{4})/)![1]);
  const targets = TGT.targets[country]!;
  const hicp = TGT.hicp[country]!;
  const window = [start - 4, start - 3, start - 2, start - 1, start].filter((y) => hicp[String(y)] !== undefined);
  const hicpMean = mean(window.map((y) => hicp[String(y)]! / 100));
  const gap = expected0 - hicpMean; // déflateur − IPC, sur les années menant au départ
  return {
    at: (year) => [...targets].reverse().find((t) => t.from <= year)!.value / 100,
    gapText: `écart défl.−IPC d'avant ${start} : ${(100 * gap).toFixed(2)} point`,
  };
}
const asked = process.argv.slice(2);
const NAMES = asked.length ? asked : ["france_2010_offre", "france_2005_offre", "allemagne_2005_offre", "italie_2005_offre", "suede_2005_offre", "espagne_2005_offre"];
const out = new Map<string, string[]>(), worsts = new Map<string, number[]>();
for (const name of NAMES) {
  const spec = loadModel(new URL(`../models/${name}.json`, import.meta.url));
  const sc = spec.scenarios!.cadre!, steps = spec.view!.steps!;
  const r = compileModel(spec).run({ steps, events: sc.events, given: sc.given });
  const s = r.series, obs = s["activite.inflation"]!, gap = s["activite.output_gap"]!;
  const p = (id: string) => spec.params[`activite.${id}`]!.value!;
  const pm = (t: number) => (t >= 0 ? r.params["import_price_growth"]![t]! : p("last_import_price_growth_0"));
  const w = p("import_price_weight"), n = Object.keys(spec.vars["activite.inflation"]!.observed!).length;
  const startYear = spec.time!.start!;
  const normer = normOf(name, p("expected_inflation_0"));
  const country = name.replace(/_\d{4}.*/, "");
  const windowStart = Number(name.match(/_(\d{4})/)![1]);
  const hicpW = [windowStart - 4, windowStart - 3, windowStart - 2, windowStart - 1, windowStart].filter((y) => TGT.hicp[country]![String(y)] !== undefined);
  const gapCorr = p("expected_inflation_0") - mean(hicpW.map((y) => TGT.hicp[country]![String(y)]! / 100));
  console.log(`${name.padEnd(24)} ${normer.gapText}`);
  for (const v of VS) {
    let expected = v.start ?? p("expected_inflation_0"), level = 0, worst = 0;
    const gaps: number[] = [];
    for (let t = 0; t < n; t++) {
      const made = (1 - w) * (expected + p("price_tension") * gap[t]!) + w * pm(t - 1);
      gaps.push(100 * (made - obs[t]!));
      level += Math.log((1 + made) / (1 + obs[t]!));
      if (Math.abs(level) > Math.abs(worst)) worst = level;
      const vv = v as V2;
      // Corrigée : la cible IPC ramenée en termes de déflateur, par l'écart d'avant le départ.
      const norm = vv.announced ? normer.at(startYear + t + 1) + (vv.corrected ? gapCorr : 0) : (v.target ?? 0);
      expected += (made - expected) / (v.memory ?? p("inflation_memory")) + (v.pull ?? 0) * (norm - expected);
    }
    const sign = (x: number) => (x >= 0 ? "+" : "") + (100 * x).toFixed(1);
    out.set(v.label, [...(out.get(v.label) ?? []), `${mean(gaps.map(Math.abs)).toFixed(2)} ${sign(worst)}/${sign(level)}`]);
    worsts.set(v.label, [...(worsts.get(v.label) ?? []), Math.abs(100 * worst)]);
  }
}
console.log("".padEnd(48) + NAMES.map((x) => x.replace("_offre", "").padEnd(18)).join("") + "pire  dégradés");
const base = worsts.get(VS[0]!.label)!;
for (const [label, cells] of out) {
  const ws = worsts.get(label)!;
  console.log(label.padEnd(48) + cells.map((c) => c.padEnd(18)).join("") + Math.max(...ws).toFixed(1).padStart(4) + "  " + ws.filter((x, i) => x > base[i]! + 0.3).length);
}
