/**
 * Règle les quatre sensibilités du côté offre sur les années 2010 à 2019, puis
 * mesure l'écart aux observations sur 2020 à 2025, qui n'ont pas servi au réglage.
 *
 *     cd engine && node ../tools/calibrate_supply.ts [--write]
 *     cd engine && node ../tools/calibrate_supply.ts --model france_2005_offre --keep [--write]
 *
 * Sans --write, le script affiche seulement ce qu'il trouve. Avec, il inscrit les
 * valeurs retenues et les parts budgétaires dans le fichier du modèle.
 * --keep ne règle rien : il garde les sensibilités déjà inscrites (celles du cas 2010)
 * et n'ajuste que les parts budgétaires. C'est ainsi qu'on éprouve le réglage sur un autre cas.
 *
 * Les budgets votés sont connus en euros, alors que le modèle les règle en parts de
 * son PIB potentiel, qui dépend de ses propres prix. On ajuste donc les parts en
 * quelques passes, jusqu'à ce que le modèle dépense bien les euros observés.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { compileModel, type EventSpec, type ModelSpec } from "../engine/src/engine.ts";
import { type BlockSpec, flatten } from "../engine/src/modules.ts";

const root = new URL("../", import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, root), "utf8"));
const arg = (name: string) => { const k = process.argv.indexOf(name); return k < 0 ? undefined : process.argv[k + 1]; };
const file = `models/${arg("--model") ?? "france_2010_offre"}.json`;
const keep = process.argv.includes("--keep");
// --labour remplace le bloc « Production et emploi » par sa variante à emploi progressif, et règle
// ses deux vitesses (les quatre autres sensibilités gardent la valeur inscrite). --set a=1,b=2 les impose.
const labour = process.argv.includes("--labour");
const forced = Object.fromEntries((arg("--set") ?? "").split(",").filter(Boolean).map((pair) => { const [k, v] = pair.split("="); return [k!, Number(v)]; }));
const raw = read(file) as ModelSpec & { calibrated?: unknown; budget_shares?: unknown; data_file?: string };
const library: Record<string, BlockSpec> = {};
if (labour) raw.modules!.activite!.use = "blocks/france/activite_emploi";
const ABROAD = ["import_price_sensitivity", "export_price_sensitivity"];
Object.assign(raw.modules!.activite!.with!, Object.fromEntries(Object.entries(forced).filter(([k]) => !["real_rate", "rate_effect", "investment_speed", "price_trend_time", ...ABROAD].includes(k))));
Object.assign(raw.modules!.exterieur!.with!, Object.fromEntries(Object.entries(forced).filter(([k]) => ABROAD.includes(k))));
// --level 1 ajoute au réglage l'écart du niveau des prix (les erreurs de hausse cumulées), avec ce poids.
const levelWeight = Number(arg("--level") ?? 0);
// Ces trois essais sont adoptés depuis le 28 novembre 2026 : le générateur les applique. Les options restent pour rejouer l'essai sur un ancien fichier.
if (["--rule", "--trough", "--capital"].some((f) => process.argv.includes(f)) && /entreprises_(capital|part|ecart)$/.test(raw.modules!.entreprises!.use))
  throw new Error("Ce modèle utilise déjà le capital réévalué, le creux de départ et les anticipations d'avant le départ : --rule, --trough et --capital n'ont plus rien à faire.");
// --rule pose les anticipations de départ (prix, croissance) et le creux d'investissement d'après les cinq
// années d'avant le départ (data/pre_start.json), au lieu des moyennes de la période simulée.
const ruled = process.argv.includes("--rule");
const before = ruled ? read("data/pre_start.json").rule[(arg("--model") ?? "france_2010_offre").replace("_offre", "")] as { expected_inflation: number; expected_growth: number; investment_slack: number } : undefined;
if (before) {
  const activity = raw.modules!.activite!.with as Record<string, number | { value: number }>;
  activity.expected_inflation_0 = before.expected_inflation;
  // L'investissement de départ doit rester celui observé : ce que la croissance attendue n'explique plus, l'usure du capital l'explique.
  const firms = raw.modules!.entreprises!.with as Record<string, number>, growth = activity.expected_growth_0 as { value: number };
  firms.depreciation = +(firms.depreciation! + growth.value - before.expected_growth).toFixed(4);
  growth.value = before.expected_growth;
}
// --capital remplace le bloc « Entreprises » par sa variante à capital réévalué. L'usure du capital est
// relevée de la hausse des prix attendue, pour que l'investissement de départ reste celui observé.
// --lag règle aussi la part des prix étrangers qui passe avec un an de retard.
const lag = process.argv.includes("--lag");
const capital = process.argv.includes("--capital");
if (capital) {
  const firms = raw.modules!.entreprises!, expected = (raw.modules!.activite!.with as Record<string, number>).expected_inflation_0!;
  firms.use = "blocks/france/entreprises_capital";
  firms.inputs = { ...firms.inputs, inflation: "activite.inflation" };
  Object.assign(firms.with!, { ...Object.fromEntries(Object.entries(forced).filter(([k]) => ["real_rate", "rate_effect", "investment_speed", "price_trend_time"].includes(k))), price_trend_0: expected, depreciation: +((firms.with as Record<string, number>).depreciation! + expected).toFixed(4) });
}
for (const { use } of Object.values(raw.modules!)) library[use] = read(`models/${use}.json`);
const data = read((raw as { data_file?: string }).data_file ?? "data/france_observed.json").series as Record<string, { values: Record<string, number> }>;
const obs = (name: string, year: number) => data[name]!.values[String(year)]!;
// La hausse des prix étrangers qui a mené à l'année de départ (utile seulement si une part passe avec retard).
(raw.modules!.activite!.with as Record<string, number>).last_import_price_growth_0 = +(obs("import_price_growth_pct", raw.time!.start!) / 100).toFixed(4);
// --trough cale l'usure du capital sur la part moyenne de l'investissement dans le PIB sur la période, au lieu de
// celle de la seule année de départ, et traite l'écart de cette année-là comme un creux qui se résorbe.
if (process.argv.includes("--trough") || before) {
  const firms = raw.modules!.entreprises!.with as Record<string, number>, start = raw.time!.start!;
  const investment = (y: number) => obs("gdp_bn", y) - obs("household_consumption_bn", y) - obs("government_consumption_bn", y) - obs("public_investment_bn", y) - obs("exports_bn", y) + obs("imports_bn", y);
  const years = Array.from({ length: 2026 - start }, (_, k) => start + k);
  const first = investment(start) / obs("gdp_bn", start);
  const share = before ? first / (1 - before.investment_slack) : years.reduce((sum, y) => sum + investment(y) / obs("gdp_bn", y), 0) / years.length;
  firms.depreciation = +(firms.depreciation! * 1 + (share - first) / firms.capital_ratio!).toFixed(4);
  firms.investment_slack_0 = +(1 - first / share).toFixed(4);
  if (raw.modules!.entreprises!.use.endsWith("/entreprises")) { raw.modules!.entreprises!.use = "blocks/france/entreprises_creux"; library[raw.modules!.entreprises!.use] = read(`models/${raw.modules!.entreprises!.use}.json`); }
  console.log(`part de l'investissement : ${(100 * first).toFixed(1)} % au départ, ${(100 * share).toFixed(1)} % en moyenne ; creux de départ ${firms.investment_slack_0}`);
}

const START = raw.time!.start!;
const STEPS = 2025 - START + 1;
const YEARS = Array.from({ length: STEPS }, (_, k) => START + k);
const FITTED = { activite: ["price_tension", "inflation_memory"], exterieur: ["import_price_sensitivity", "export_price_sensitivity"] } as const;
type Settings = { price_tension: number; inflation_memory: number; import_price_sensitivity: number; export_price_sensitivity: number; employment_speed?: number; productivity_drift?: number; import_price_lag?: number };

function simulate(s: Settings, sc: "reel" | "cadre" = "reel") {
  const spec = structuredClone(raw);
  Object.assign(spec.modules!.activite!.with!, { price_tension: s.price_tension, inflation_memory: s.inflation_memory });
  if (s.import_price_lag !== undefined) Object.assign(spec.modules!.activite!.with!, { import_price_lag: s.import_price_lag });
  if (s.employment_speed !== undefined) Object.assign(spec.modules!.activite!.with!, { employment_speed: s.employment_speed, productivity_drift: s.productivity_drift });
  Object.assign(spec.modules!.exterieur!.with!, { import_price_sensitivity: s.import_price_sensitivity, export_price_sensitivity: s.export_price_sensitivity });
  const model = compileModel(flatten(spec, library));
  const events: EventSpec[] = structuredClone(spec.scenarios![sc]!.events!);
  const given = sc === "cadre" ? spec.scenarios!.cadre!.given : undefined;
  // Les réglages du scénario comptent aussi (2026-11-30) : « Conditions réelles » donne la tendance des prix par un
  // réglage ; sans lui, les parts budgétaires étaient ajustées sur un potentiel qui n'est pas celui du scénario.
  const overrides = spec.scenarios![sc]!.overrides ?? {};
  let series = model.run({ steps: STEPS, overrides, events, given }).series;
  const shares: Record<string, Record<string, number>> = {};
  for (let pass = 0; pass < 4; pass++) {
    for (const e of events) {
      const y = e.at, k = y - START;
      const spending = obs("government_consumption_bn", y) + obs("public_investment_bn", y);
      const transfers = obs("public_spending_bn", y) - spending - obs("interest_payments_bn", y);
      const benefits = series["etat.benefit_rate"]![k]! * series["activite.labor_force"]![k]! * obs("unemployment_rate_pct", y) / 100;
      // Les parts sont des parts de la base budgétaire quand le modèle en a une (2026-12-03), sinon du potentiel.
      const potential = (series["etat.budget_base"] ?? series["activite.potential"])![k]!;
      shares[String(y)] = { "etat.spending_share": +(spending / potential).toFixed(5), "etat.transfer_share": +((transfers - benefits) / potential).toFixed(5) };
      Object.assign(e.set, shares[String(y)]);
    }
    series = model.run({ steps: STEPS, overrides, events, given }).series;
  }
  return { series, shares };
}

/** Écarts à l'observé : en % pour les montants, en points pour les taux. */
const TARGETS: [string, string, "relative" | "points", number][] = [
  ["activite.output", "gdp_bn", "relative", 1],
  ["exterieur.imports", "imports_bn", "relative", 0.5],
  ["menages.consumption", "household_consumption_bn", "relative", 0.5],
  ["activite.unemployment_rate", "unemployment_rate_pct", "points", 1],
  ["activite.inflation", "gdp_deflator_growth_pct", "points", 1],
  // Poids nul : le taux d'épargne observé n'entre pas dans l'ajustement, il sert d'arbitre indépendant.
  ["menages.saving_rate", "household_saving_rate_pct", "points", 0],
];
function gap(series: Record<string, Float64Array>, id: string, name: string, kind: string, year: number): number | null {
  const value = series[id]![year - START]!;
  // La hausse des prix datée d'une année est celle qui mène à l'année suivante.
  if (id === "activite.inflation") return year >= 2025 ? null : 100 * value - obs(name, year + 1);
  return kind === "relative" ? 100 * (value / obs(name, year) - 1) : 100 * value - obs(name, year);
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/**
 * L'écart du niveau des prix, en % : les erreurs de hausse des prix, cumulées depuis le départ. Une hausse
 * trop forte de 0,4 point chaque année passe inaperçue année par année et fait 4 % au bout de dix ans.
 */
function priceLevelGap(series: Record<string, Float64Array>, year: number): number {
  let sim = 1, seen = 1;
  for (let y = START + 1; y <= year; y++) { sim *= 1 + series["activite.inflation"]![y - 1 - START]!; seen *= 1 + obs("gdp_deflator_growth_pct", y) / 100; }
  return 100 * (sim / seen - 1);
}
const levelError = (series: Record<string, Float64Array>, from: number, to: number) => mean(YEARS.filter((y) => y >= from && y <= to).map((y) => Math.abs(priceLevelGap(series, y))));
function errors(series: Record<string, Float64Array>, from: number, to: number) {
  return Object.fromEntries(TARGETS.map(([id, name, kind]) =>
    [id, mean(YEARS.filter((y) => y >= from && y <= to).map((y) => gap(series, id, name, kind, y)).filter((g): g is number => g !== null && Number.isFinite(g)).map(Math.abs))]));
}
const loss = (series: Record<string, Float64Array>) => {
  const e = errors(series, 2010, 2019);
  return TARGETS.reduce((sum, [id, , , weight]) => sum + weight * e[id]!, 0) + levelWeight * levelError(series, 2010, 2019);
};

let best: { s: Settings; loss: number } | null = null;
let tried = 0;
const inFile = (): Settings => {
  const a = raw.modules!.activite!.with as Record<string, number>, x = raw.modules!.exterieur!.with as Record<string, number>;
  return { price_tension: a.price_tension!, inflation_memory: a.inflation_memory!, import_price_sensitivity: x.import_price_sensitivity!, export_price_sensitivity: x.export_price_sensitivity!,
    ...(a.import_price_lag !== undefined ? { import_price_lag: a.import_price_lag } : {}),
    ...(a.employment_speed !== undefined ? { employment_speed: a.employment_speed, productivity_drift: a.productivity_drift } : {}) };
};
if (keep) best = { s: inFile(), loss: NaN };
else if (labour) {
  for (const employment_speed of [0.1, 0.15, 0.2, 0.3, 0.4, 0.55, 0.7, 1])
    for (const productivity_drift of [0, 0.03, 0.06, 0.1, 0.15, 0.25, 0.4]) {
      const s = { ...inFile(), employment_speed, productivity_drift };
      let l = Infinity;
      try { l = loss(simulate(s).series); } catch { /* écarté */ }
      tried++;
      if (Number.isFinite(l) && (!best || l < best.loss)) best = { s, loss: l };
    }
} else
  for (const price_tension of [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.9, 1.2, 1.6, 2])
    for (const inflation_memory of [2, 4, 8, 12])
      for (const import_price_sensitivity of [0, 0.25, 0.5, 0.75, 1])
        for (const export_price_sensitivity of [0, 0.5, 1, 1.5, 2]) for (const import_price_lag of lag ? [0, 0.5, 1] : [undefined]) {
          const s = { price_tension, inflation_memory, import_price_sensitivity, export_price_sensitivity, ...(import_price_lag === undefined ? {} : { import_price_lag }) };
          let l = Infinity;
          try { l = loss(simulate(s).series); } catch { /* une combinaison qui fait dérailler les comptes est écartée */ }
          tried++;
          if (Number.isFinite(l) && (!best || l < best.loss)) best = { s, loss: l };
        }
if (!best) throw new Error("Aucun réglage ne tient.");

const { series, shares } = simulate(best.s);
const round = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.split(".")[1], +v.toFixed(2)]));
console.log(keep ? "réglage gardé tel quel :" : `${tried} réglages essayés ; retenu :`, JSON.stringify(best.s));
if (START < 2010) console.log(`écarts moyens ${START}-2009 :`, JSON.stringify(round(errors(series, START, 2009))));
console.log("écarts moyens 2010-2019 :", JSON.stringify(round(errors(series, 2010, 2019))));
console.log("écarts moyens 2020-2025 :", JSON.stringify(round(errors(series, 2020, 2025))));
console.log("écarts moyens 2022-2025 :", JSON.stringify(round(errors(series, 2022, 2025))));
for (const [id, name, kind] of TARGETS)
  console.log(id.padEnd(28), YEARS.map((y) => { const g = gap(series, id, name, kind, y); return g === null ? "  –" : g.toFixed(1); }).join(" "));
console.log("investissement (pts de PIB)".padEnd(28), YEARS.map((y) => (100 * (series["entreprises.investment"]![y - START]! - (obs("gdp_bn", y) - obs("household_consumption_bn", y) - obs("government_consumption_bn", y) - obs("public_investment_bn", y) - obs("exports_bn", y) + obs("imports_bn", y))) / obs("gdp_bn", y)).toFixed(1)).join(" "));
console.log("niveau des prix (%)".padEnd(28), YEARS.map((y) => priceLevelGap(series, y).toFixed(1)).join(" "));
console.log("chômage simulé".padEnd(28), Array.from(series["activite.unemployment_rate"]!, (v) => (100 * v).toFixed(1)).join(" "));

if (process.argv.includes("--write") && (process.argv.includes("--trough") || ruled)) throw new Error("--trough n'écrit rien : c'est un essai.");
if (process.argv.includes("--write") && capital) throw new Error("--capital n'écrit rien : c'est un essai. Le bloc s'adopte dans le générateur.");
if (process.argv.includes("--write") && labour) throw new Error("--labour n'écrit rien : c'est un essai. Le bloc s'adopte dans le générateur.");
if (process.argv.includes("--write")) {
  Object.assign(raw.modules!.activite!.with!, { price_tension: best.s.price_tension, inflation_memory: best.s.inflation_memory });
  Object.assign(raw.modules!.exterieur!.with!, { import_price_sensitivity: best.s.import_price_sensitivity, export_price_sensitivity: best.s.export_price_sensitivity });
  if (best.s.import_price_lag !== undefined) Object.assign(raw.modules!.activite!.with!, { import_price_lag: best.s.import_price_lag });
  if (!keep) raw.calibrated = lag ? { ...FITTED, activite: [...FITTED.activite, "import_price_lag"] } : FITTED;
  raw.budget_shares = shares;
  for (const e of raw.scenarios!.reel!.events!) Object.assign(e.set, shares[String(e.at)]);
  // Le scénario cadré a sa propre base budgétaire (2026-12-03) : ses parts sont ajustées sur elle, sinon la dépense
  // donnée n'y est plus la dépense observée.
  if (raw.scenarios!.cadre) {
    const framed = simulate(best.s, "cadre").shares;
    for (const e of raw.scenarios!.cadre!.events!) if (framed[String(e.at)]) Object.assign(e.set, framed[String(e.at)]);
  }
  writeFileSync(new URL(file, root), JSON.stringify(raw, null, 2) + "\n");
  console.log(`écrit dans ${file}`);
}
