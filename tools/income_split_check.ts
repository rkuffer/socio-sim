// Tableau de bord du partage du revenu et des impôts par assiette (2026-11-29, 19 h 30).
//     cd engine && BEFORE=/tmp/before node ../tools/income_split_check.ts
// Régime convenu avec Rodolphe : la structure entre parce qu'elle est vraie (l'identité du revenu et les
// assiettes sont de la comptabilité). Ce qu'on vérifie ici, écrit avant le passage : les comptes bouclent
// (le moteur le refuse sinon), aucun témoin ne s'allume, et les onze cas historiques ne sont pas abîmés.
// Les écarts sont rapportés, ils ne décident pas.
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { compileModel, type ModelSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const before = process.env.BEFORE ?? "/tmp/before";
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const loadBefore = (name: string) => {
  const raw = JSON.parse(readFileSync(`${before}/${name}_offre.json`, "utf8"));
  const tmp = new URL(`../models/.before_${name}.json`, import.meta.url);
  writeFileSync(tmp, JSON.stringify(raw));
  try { return loadModel(tmp); } finally { unlinkSync(tmp); }
};
function measure(spec: ModelSpec) {
  const steps = spec.view!.steps!, start = spec.time!.start!, model = compileModel(spec);
  const all = { ...spec.vars, ...spec.stocks } as Record<string, { observed?: Record<string, number>; witness?: boolean }>;
  const gdp = all["activite.output"]!.observed!;
  const gap = (series: Record<string, Float64Array>, id: string, kind: "pib" | "%" | "pt") => {
    if (!all[id]?.observed) return NaN;
    const pts = Object.entries(all[id]!.observed!).map(([d, v]) => [Number(d) - start, v, gdp[d]!] as const).filter(([t]) => t > 0 && t < steps);
    return mean(pts.map(([t, v, y]) => Math.abs(kind === "pib" ? 100 * (series[id]![t]! - v) / y : kind === "pt" ? 100 * (series[id]![t]! - v) : 100 * (series[id]![t]! / v - 1))));
  };
  const reel = spec.scenarios!.reel!, cadre = spec.scenarios!.cadre!;
  const free = model.run({ steps, overrides: reel.overrides, events: reel.events });
  const framed = model.run({ steps, events: cadre.events, given: cadre.given });
  const witnesses = Object.entries(all).filter(([, v]) => v.witness).map(([id]) => id);
  const worstWitness = Math.max(0, ...witnesses.flatMap((id) => [...free.series[id]!].map(Math.abs)));
  const firstYear = { taxes: framed.series["etat.taxes"]![0]!, income: framed.series["menages.household_income"]?.[0] ?? NaN,
                      obsTaxes: all["etat.taxes"]!.observed![String(start)]!, obsIncome: all["menages.household_income"]?.observed?.[String(start)] ?? NaN };
  return { first: firstYear, gdp: gap(free.series, "activite.output", "%"), u: gap(free.series, "activite.unemployment_rate", "pt"),
           c: gap(free.series, "menages.consumption", "pib"), def: gap(free.series, "etat.deficit_ratio", "pt"),
           cadreGdp: gap(framed.series, "activite.output", "%"), witness: worstWitness, infl: gap(free.series, "activite.inflation", "pt"),
           income: all["menages.household_income"] ? gap(free.series, "menages.household_income", "pib") : NaN };
}
console.log("cas              PIB (%)        chômage (pt)   conso (pt PIB)  déficit (pt)   témoin   revenu mén. (pt PIB)");
const rows: { b: ReturnType<typeof measure>; a: ReturnType<typeof measure> }[] = [];
for (const name of CASES) {
  const b = measure(loadBefore(name));
  const a = measure(loadModel(new URL(`../models/${name}_offre.json`, import.meta.url)));
  rows.push({ b, a });
  const f = (v: number) => (Number.isNaN(v) ? "—" : v.toFixed(2));
  const c = (k: keyof typeof b) => `${f(b[k])} → ${f(a[k])}`.padEnd(15);
  console.log(name.padEnd(17) + c("gdp") + c("u") + c("c") + c("def") + a.witness.toFixed(3).padStart(7) + "   " + (Number.isNaN(a.income) ? "—" : a.income.toFixed(2)));
}
const ok = (k: "gdp" | "u" | "c" | "def" | "infl" | "cadreGdp") => rows.filter((r) => !Number.isNaN(r.a[k]) && !Number.isNaN(r.b[k]));
const sum = (side: "b" | "a", k: "gdp" | "u" | "c" | "def" | "infl" | "cadreGdp") => ok(k).reduce((s, r) => s + r[side][k], 0);
const better = (k: "gdp" | "u" | "c" | "def" | "infl") => ok(k).filter((r) => r.a[k] < r.b[k] - 0.02).length;
for (const k of ["gdp", "u", "c", "def", "infl", "cadreGdp"] as const)
  console.log(`${k.padEnd(9)} somme ${sum("b", k).toFixed(2)} → ${sum("a", k).toFixed(2)}` + (k === "cadreGdp" ? "" : `, améliorés ${better(k)}/${ok(k).length}`));
console.log("\nPremière année, recettes publiques puis revenu des ménages (simulé contre observé, en Md de monnaie locale) :");
for (let i = 0; i < CASES.length; i++) {
  const f = rows[i]!.a.first;
  console.log("  " + CASES[i]!.padEnd(17) + `recettes ${f.taxes.toFixed(1)} / ${f.obsTaxes.toFixed(1)}`.padEnd(32)
    + (Number.isNaN(f.income) ? "" : `revenu ${f.income.toFixed(1)} / ${f.obsIncome.toFixed(1)}`));
}
console.log(`Témoins, le pire tous cas confondus sous « Conditions réelles » : avant ${Math.max(...rows.map((r) => r.b.witness)).toFixed(3)}, après ${Math.max(...rows.map((r) => r.a.witness)).toFixed(3)}`);
