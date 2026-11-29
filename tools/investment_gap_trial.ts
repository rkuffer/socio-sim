// Essai du 29 novembre 2026 : la part investie visée dépend de l'écart entre le taux des emprunts et la croissance
// que les entreprises viennent de vivre (bloc entreprises_ecart). Compare, sur les cinq cas, la formule en place
// et l'essai pour plusieurs forces de l'effet.
//     cd engine && ABS=0.18 MEM=2 node ../tools/investment_gap_trial.ts 0 2 3 4 6
// ABS : part de référence commune à tous les pays (sans elle, la part habituelle et l'écart de départ de chaque cas).
// MEM : mémoire de la croissance ressentie, en années. ROW=<modèle> détaille un cas année par année.
import { readFileSync } from "node:fs";
import { compileModel, type ModelSpec } from "../engine/src/engine.ts";
import { type BlockSpec, flatten } from "../engine/src/modules.ts";
const dir = new URL("../models/", import.meta.url).pathname;
const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const KS = process.argv.slice(2).map(Number);
function build(name: string, k: number | null, ret = 0.25): ModelSpec {
  const raw = read(`${dir}${name}.json`);
  if (k !== null) {
    const firms = raw.modules.entreprises, w = { ...firms.with };
    delete w.rate_effect;
    const val = (x: any) => (typeof x === 'number' ? x : x.value);
    const gap0 = val(raw.modules.dette.with.base_rate_0) - val(raw.modules.activite.with.expected_growth_0);
    if (!Number.isFinite(gap0)) throw new Error("gap0 " + name);
    firms.use = "blocks/france/entreprises_ecart";
    if (process.env.ABS) {
      const u = Number(process.env.ABS), ret = 0.25, old = val(w.usual_share), s0 = val(w.investment_share_0);
      const i0 = s0 + ret * (old - s0), target0 = u * (1 - k * gap0);
      w.usual_share = u; w.investment_share_0 = (i0 - ret * target0) / (1 - ret);
      firms.with = { ...w, gap_effect: k, rate_growth_gap_0: 0, felt_growth_0: val(raw.modules.activite.with.expected_growth_0), growth_memory: Number(process.env.MEM ?? 3) };
    } else firms.with = { ...w, gap_effect: k, rate_growth_gap_0: gap0, felt_growth_0: val(raw.modules.activite.with.expected_growth_0), growth_memory: Number(process.env.MEM ?? 3) };
  }
  const library: Record<string, BlockSpec> = {};
  for (const { use } of Object.values(raw.modules) as { use: string }[]) library[use] ??= read(`${dir}${use}.json`);
  return flatten(raw, library);
}
const f = (v: number) => v.toFixed(2).padStart(5);
const NAMES = ["france_2010_offre", "france_2005_offre", "allemagne_2005_offre", "italie_2005_offre", "suede_2005_offre", "espagne_2005_offre", "pologne_2005_offre"];
console.log("par cas : erreur propre | libéré seul : invest (pts PIB), PIB % | tout libre : PIB %, chômage pts");
for (const k of [null, ...KS]) {
  const cells: string[] = [];
  for (const name of NAMES) {
    const spec = build(name, k), steps = spec.view!.steps!, start = spec.time!.start!;
    const all = { ...spec.vars, ...spec.stocks };
    const model = compileModel(spec);
    const gdp = all["activite.output"]!.observed!;
    const gap = (series: Record<string, Float64Array>, id: string, kind: "pib" | "%" | "pt") => {
      const pts = Object.entries(all[id]!.observed!).map(([d, v]) => [Number(d) - start, v, gdp[d]!] as const).filter(([t]) => t > 0 && t < steps);
      return mean(pts.map(([t, v, y]) => Math.abs(kind === "pib" ? 100 * (series[id]![t]! - v) / y : kind === "pt" ? 100 * (series[id]![t]! - v) : 100 * (series[id]![t]! / v - 1))));
    };
    const cadre = spec.scenarios!.cadre!, reel = spec.scenarios!.reel!;
    const own = model.run({ steps, events: cadre.events, given: cadre.given });
    const alone = model.run({ steps, events: cadre.events, given: cadre.given!.filter((id) => id !== "entreprises.investment") });
    const free = model.run({ steps, overrides: reel.overrides, events: reel.events });
    cells.push(`${f(gap(own.formula, "entreprises.investment", "pib"))} |${f(gap(alone.series, "entreprises.investment", "pib"))}${f(gap(alone.series, "activite.output", "%"))} |${f(gap(free.series, "activite.output", "%"))}${f(gap(free.series, "activite.unemployment_rate", "pt"))}`);
    if (process.env.ROW && name === process.env.ROW) console.log("   ", Object.keys(gdp).map((d) => (100 * (alone.series["entreprises.investment"]![Number(d) - start]! - all["entreprises.investment"]!.observed![d]!) / gdp[d]!).toFixed(1)).join(" "));
  }
  console.log(`${String(k ?? "actuel").padEnd(7)} ${cells.join("  ‖ ")}`);
}
