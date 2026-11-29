// Essai du 29 novembre 2026 : les modèles tiennent-ils hors du régime observé ?
// Les tests rétrospectifs jugent les modèles là où l'histoire les a menés. Un utilisateur de
// l'atelier, lui, pousse les curseurs. Ce script fait exactement cela : chaque curseur à ses deux
// bornes, puis les leviers principaux deux à deux, et il ne retient que l'absurde — pas
// l'invraisemblable. Un chômage de 150 %, un PIB négatif, un calcul qui ne converge pas.
//     cd engine && node ../tools/stress_test.ts [modèle ...]
import { readdirSync, readFileSync } from "node:fs";
import { loadModel } from "../engine/src/load.ts";
import { compileModel, type ModelSpec, type RunResult } from "../engine/src/engine.ts";

const dir = new URL("../models/", import.meta.url);
const asked = process.argv.slice(2);
const names = asked.length ? asked : readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();

/** Ce qui n'a aucun sens, quel que soit le réglage. Le reste n'est pas de notre ressort. */
const IMPOSSIBLE: { id: RegExp; min?: number; max?: number; what: string }[] = [
  { id: /unemployment_rate$/, min: 0, max: 1, what: "une part de la population active hors de [0, 1]" },
  { id: /(^|\.)(output|real_output|potential|capacity)$/, min: 0, what: "une production négative" },
  { id: /(^|\.)(employment|labor_force|productivity|usual_productivity)$/, min: 0, what: "un emploi ou une productivité négatifs" },
  { id: /(^|\.)(consumption|expected_income|price_level)$/, min: 0, what: "une consommation, un revenu ou un niveau de prix négatifs" },
  { id: /(^|\.)(concentration|carbone_air)$/, min: 0, what: "une teneur de l'air négative" },
];
/** Ce qui mérite d'être signalé sans être impossible. */
const SUSPECT = { dust: 0.01, blowUp: 5 };


type Hit = { kind: "absurde" | "signalé"; text: string };
function check(spec: ModelSpec, r: RunResult, base: RunResult | null): Hit[] {
  const hits: Hit[] = [];
  const all = { ...spec.vars, ...spec.stocks };
  for (const [id, series] of Object.entries(r.series)) {
    if (all[id]?.over) continue;                       // détaillé par groupe : la série est agrégée ailleurs
    const bad = Array.from(series).findIndex((v) => !Number.isFinite(v));
    if (bad >= 0) { hits.push({ kind: "absurde", text: `${id} n'est plus un nombre au pas ${bad}` }); continue; }
    for (const rule of IMPOSSIBLE) {
      if (!rule.id.test(id)) continue;
      const lo = Math.min(...series), hi = Math.max(...series);
      if ((rule.min !== undefined && lo < rule.min - 1e-9) || (rule.max !== undefined && hi > rule.max + 1e-9))
        hits.push({ kind: "absurde", text: `${id} : ${what(lo, hi)} — ${rule.what}` });
    }
  }
  // On ne signale que ce que le curseur ajoute : sous « Conditions réelles », plusieurs modèles
  // en ont déjà au réglage d'origine, et le compter à chaque essai ne dirait rien du curseur.
  // Les témoins que le modèle déclare (witness: true) : des grandeurs qui doivent valoir zéro.
  unitOf = (id) => all[id]?.unit ?? "";
  const witnesses = Object.entries(all).filter(([, n]) => n.witness && !n.over).map(([id, n]) => [id, n.label ?? id] as const);
  for (const [id, label] of witnesses) {
    const s = r.series[id];
    if (!s) continue;
    const worst = Math.max(...Array.from(s));
    const already = base?.series[id] ? Math.max(...Array.from(base.series[id])) : 0;
    if (worst > Math.max(SUSPECT.dust, already + SUSPECT.dust))
      hits.push({
        kind: "signalé",
        text: `${label} jusqu'à ${show(id, worst)}${already > 1e-6 ? ` (${show(id, already)} au réglage d'origine)` : ""}`,
      });
  }
  const out = r.series["activite.output"] ?? r.series["concentration"];
  const ref = base?.series["activite.output"] ?? base?.series["concentration"];
  if (out && ref) {
    const ratio = Math.max(...Array.from(out).map((v, i) => Math.abs(v / ref[i]!)));
    if (ratio > SUSPECT.blowUp) hits.push({ kind: "signalé", text: `la production s'écarte d'un facteur ${ratio.toFixed(0)} du réglage d'origine` });
  }
  return hits;
}
/** Une valeur de témoin dans son unité : en pour cent pour une part, telle quelle sinon. */
let unitOf: (id: string) => string = () => "";
const show = (id: string, v: number) => /^part/.test(unitOf(id)) ? `${(100 * v).toFixed(1)} %` : `${v.toPrecision(3)} ${unitOf(id)}`.trim();
const what = (lo: number, hi: number) => `de ${lo.toFixed(2)} à ${hi.toFixed(2)}`;

let absurd = 0, flagged = 0, runs = 0;
for (const name of names) {
  let spec: ModelSpec;
  try { spec = loadModel(new URL(`${name}.json`, dir)); } catch { continue; }
  if (!spec.scenarios) continue;
  // Le scénario le plus libre : celui où le modèle calcule le plus de choses lui-même.
  const key = ["reel", "inchange", "tendances"].find((k) => spec.scenarios![k]) ?? Object.keys(spec.scenarios)[0]!;
  const sc = spec.scenarios[key]!, steps = spec.view?.steps ?? 20, model = compileModel(spec);
  const run = (overrides: Record<string, number>) => {
    runs++;
    try { return model.run({ steps, overrides: { ...sc.overrides, ...overrides }, events: sc.events }); }
    catch (e) { return String(e); }
  };
  const base = run({});
  if (typeof base === "string") { console.log(`${name} (${key}) : le réglage d'origine ne tourne pas — ${base}`); continue; }
  const sliders = Object.entries(spec.params).filter(([, p]) => p.min !== undefined && p.max !== undefined);
  // Par défaut on croise les leviers mis en avant par le modèle ; PAIRS=all croise tous les curseurs,
  // ce qui est long mais va chercher les combinaisons qu'un utilisateur curieux finira par trouver.
  const levers = process.env.PAIRS === "all" ? sliders.map(([id]) => id) : (spec.view?.levers ?? []).filter((id) => spec.params[id]?.min !== undefined);
  const trials: { label: string; set: Record<string, number> }[] = [];
  for (const [id, p] of sliders) for (const [edge, v] of [["au plus bas", p.min!], ["au plus haut", p.max!]] as const)
    trials.push({ label: `${id} ${edge} (${v})`, set: { [id]: v } });
  for (let i = 0; i < levers.length; i++) for (let j = i + 1; j < levers.length; j++)
    for (const a of [spec.params[levers[i]!]!.min!, spec.params[levers[i]!]!.max!])
      for (const b of [spec.params[levers[j]!]!.min!, spec.params[levers[j]!]!.max!])
        trials.push({ label: `${levers[i]} à ${a} avec ${levers[j]} à ${b}`, set: { [levers[i]!]: a, [levers[j]!]: b } });
  const found: string[] = [];
  for (const t of trials) {
    const r = run(t.set);
    if (typeof r === "string") { found.push(`  ABSURDE  ${t.label} : le modèle refuse de tourner — ${r.slice(0, 90)}`); absurd++; continue; }
    for (const h of check(spec, r, base)) {
      found.push(`  ${h.kind === "absurde" ? "ABSURDE " : "signalé "} ${t.label} : ${h.text}`);
      if (h.kind === "absurde") absurd++; else flagged++;
    }
  }
  const hard = found.filter((f) => f.includes("ABSURDE")), soft = found.filter((f) => !f.includes("ABSURDE"));
  console.log(`\n${name} (${key}) — ${sliders.length} curseurs, ${trials.length} essais : ${hard.length} absurdes, ${soft.length} signalements`);
  for (const f of hard) console.log(f);                       // les absurdes ne sont jamais tronqués
  for (const f of soft.slice(0, process.env.ALL ? soft.length : 4)) console.log(f);
  if (!process.env.ALL && soft.length > 4) console.log(`  … et ${soft.length - 4} autres signalements`);
}
console.log(`\n${runs} simulations, ${absurd} résultats absurdes, ${flagged} signalements.`);
