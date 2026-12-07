// Troisième contrôle : les réponses aux leviers (2026-11-30).
//     cd engine && node ../tools/lever_responses.ts
// On applique aux modèles France les chocs que le document de travail Mésange (DG Trésor 2017) chiffre en
// variantes, et l'on compare l'écart au compte central : PIB en %, chômage en points, à 1, 2 et 5 ans et à
// la fin de l'horizon. Mésange est un modèle, pas un fait : ce contrôle dit si nos réponses tombent dans
// les ordres de grandeur d'un modèle de référence, et où elles s'en écartent, pas qui a raison.
// Rien n'est ajusté ici. Correspondance des chocs (écrite avant le passage) :
//   - dépense publique +1 pt de PIB : part de dépense (assise sur le potentiel) relevée de 1 % du PIB de
//     l'année du choc, convertie en part du potentiel, permanente ;
//   - impôt sur le revenu −1 pt : taux sur le revenu des ménages (modèle d'offre), part des impôts
//     (france.json, un seul impôt) ; cotisations −1 pt : taux sur la masse salariale (offre seulement ;
//     nos cotisations sont payées par les ménages, sans distinction employeur / salarié) ;
//   - TVA +1 pt : impôts sur la production nets (offre), part des impôts (france.json) ;
//   - taux +100 pb : taux de marché, permanent ;
//   - demande mondiale, population active, efficience +1 % : un an de croissance majorée de 1 point,
//     ce qui relève le niveau de 1 % pour toujours. L'efficience passe par `productivity_growth`, qui
//     indexe aussi les prestations : ce choc n'est pas pur.
// Investissement public, CSG, taxe carbone et pétrole n'ont pas d'équivalent distinct dans nos modèles.
import { compileModel, type ModelSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

// Mésange, tableau des variantes : PIB à 1, 2, 5 ans, long terme ; chômage à 2 ans, long terme.
const MESANGE: Record<string, [number, number, number, number, number, number]> = {
  depense: [0.78, 1.06, 0.86, 0.16, -0.61, -0.05],
  ir: [0.41, 0.83, 0.81, 1.05, -0.45, -0.83],
  cotis: [0.38, 0.72, 0.77, 1.74, -0.50, -1.51], // cotisations salariés
  tva: [-0.32, -0.66, -0.81, -0.70, 0.49, 0.27],
  taux: [-0.17, -0.60, -1.00, -3.06, 0.20, 1.36],
  monde: [0.27, 0.32, 0.26, 0.05, -0.19, -0.02],
  actifs: [0.04, 0.07, 0.23, 0.88, 0.66, 0.03],
  efficience: [0.04, 0.15, 0.43, 0.89, 0.25, 0.03],
};
const LABELS: Record<string, string> = {
  depense: "Dépense publique +1 pt PIB", ir: "Impôt sur le revenu −1 pt", cotis: "Cotisations −1 pt",
  tva: "TVA / impôts production +1 pt", taux: "Taux +100 pb", monde: "Demande mondiale +1 %",
  actifs: "Population active +1 %", efficience: "Efficience +1 %",
};

type Shock = { param: string; delta: (base: Record<string, Float64Array>, s: number) => number; once?: boolean };
const pt = (num: string, den: string) => (b: Record<string, Float64Array>, s: number) => (0.01 * b[num]![s]!) / b[den]![s]!;
const neg = (f: Shock["delta"]): Shock["delta"] => (b, s) => -f(b, s);
const k = (v: number) => () => v;

const SHOCKS: Record<string, Record<string, Shock>> = {
  france: {
    depense: { param: "etat.spending_share", delta: pt("activite.output", "activite.potential") },
    ir: { param: "etat.tax_share", delta: k(-0.01) },
    tva: { param: "etat.tax_share", delta: k(0.01) },
    taux: { param: "dette.base_rate", delta: k(0.01) },
    monde: { param: "exterieur.world_growth", delta: k(0.01), once: true },
    actifs: { param: "activite.labor_growth", delta: k(0.01), once: true },
    efficience: { param: "productivity_growth", delta: k(0.01), once: true },
  },
  offre: {
    depense: { param: "etat.spending_share", delta: pt("activite.output", "activite.potential") },
    ir: { param: "etat.household_income_tax_rate", delta: neg(pt("activite.output", "menages.household_income")) },
    cotis: { param: "etat.contribution_rate", delta: neg(pt("activite.output", "activite.wages")) },
    tva: { param: "activite.net_production_tax_share", delta: k(0.01) },
    taux: { param: "dette.base_rate", delta: k(0.01) },
    monde: { param: "exterieur.world_growth", delta: k(0.01), once: true },
    actifs: { param: "activite.labor_growth", delta: k(0.01), once: true },
    efficience: { param: "productivity_growth", delta: k(0.01), once: true },
  },
};

function responses(spec: ModelSpec, scenario: string, shockYear: number, family: string) {
  const model = compileModel(spec);
  const steps = spec.view!.steps!, start = spec.time!.start!, s = shockYear - start;
  const sc = spec.scenarios![scenario]!;
  // OVERRIDES='{"param": valeur}' rejoue le contrôle avec un réglage changé (lecture, sans toucher aux modèles).
  const opts = { steps, overrides: { ...sc.overrides, ...JSON.parse(process.env.OVERRIDES ?? "{}") }, events: sc.events ?? [], given: sc.given };
  const base = model.run(opts);
  const paramAt = (id: string, t: number) => base.params?.[id]?.[t] ?? (spec.params[id] as { value: number }).value;
  const out: Record<string, number[]> = {};
  for (const [name, shock] of Object.entries(SHOCKS[family]!)) {
    const d = shock.delta(base.series, s);
    // Un taux de croissance daté y porte le niveau de y à y+1 : le choc ponctuel est donc posé l'année
    // d'avant, pour que le niveau soit relevé dès l'année du choc.
    const extra = [];
    if (shock.once) {
      extra.push({ at: start + s - 1, set: { [shock.param]: paramAt(shock.param, s - 1) + d } });
      extra.push({ at: start + s, set: { [shock.param]: paramAt(shock.param, s) } });
    } else for (let t = s; t < steps; t++) extra.push({ at: start + t, set: { [shock.param]: paramAt(shock.param, t) + d } });
    const run = model.run({ ...opts, events: [...opts.events, ...extra] });
    const y = (t: number) => 100 * (run.series["activite.output"]![t]! / base.series["activite.output"]![t]! - 1);
    const u = (t: number) => 100 * (run.series["activite.unemployment_rate"]![t]! - base.series["activite.unemployment_rate"]![t]!);
    out[name] = [y(s), y(s + 1), y(s + 4), y(steps - 1), u(s + 1), u(steps - 1)];
  }
  return { out, horizon: steps - 1 - s };
}

const f = (v: number) => (v >= 0 ? "+" : "") + v.toFixed(2);
const cases: [string, string, number, string][] = [
  ["france", "inchange", 2026, "offre"],   // les blocs d'offre depuis la version 14 de france.json (2026-12-03)
  ["france_2010_offre", "reel", 2011, "offre"],
  ["france_2010_offre", "tendances", 2011, "offre"],
];
for (const [file, scenario, year, family] of cases) {
  const spec = loadModel(new URL(`../models/${file}.json`, import.meta.url));
  const { out, horizon } = responses(spec, scenario, year, family);
  console.log(`\n== ${file}, scénario ${scenario}, choc en ${year} (fin : ${horizon} ans après)`);
  console.log("choc".padEnd(31) + "PIB 1 an      2 ans         5 ans         fin           chômage 2 ans   fin");
  for (const [name, r] of Object.entries(out)) {
    const m = MESANGE[name]!;
    console.log(LABELS[name]!.padEnd(31) + r.map((v, i) => `${f(v)} (${f(m[i]!)})`.padEnd(i < 4 ? 14 : 16)).join(""));
  }
}
console.log("\nEntre parenthèses : Mésange (long terme pour « fin »).");
