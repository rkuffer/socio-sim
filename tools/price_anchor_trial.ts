// Essai du 29 novembre 2026 : d'où part, et vers quoi revient, la hausse des prix attendue.
// La formule de prix est rejouée seule (elle se nourrit de ses propres hausses passées ; écart de production,
// chômage et prix étrangers donnés), sur chaque cas, pour plusieurs façons d'ancrer l'attente.
//     cd engine && node ../tools/price_anchor_trial.ts [modèle ...]
// Par cas : écart annuel moyen (points), puis niveau des prix cumulé : pire écart / écart final (%).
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
  for (const v of VS) {
    let expected = v.start ?? p("expected_inflation_0"), level = 0, worst = 0;
    const gaps: number[] = [];
    for (let t = 0; t < n; t++) {
      const made = (1 - w) * (expected + p("price_tension") * gap[t]!) + w * pm(t - 1);
      gaps.push(100 * (made - obs[t]!));
      level += Math.log((1 + made) / (1 + obs[t]!));
      if (Math.abs(level) > Math.abs(worst)) worst = level;
      expected += (made - expected) / (v.memory ?? p("inflation_memory")) + (v.pull ?? 0) * ((v.target ?? 0) - expected);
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
