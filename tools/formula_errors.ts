/**
 * L'erreur propre de chaque formule : ce qu'elle donne quand tout ce qu'elle lit vaut ce qui a été
 * observé, comparé à ce qui a été observé pour elle-même.
 *
 *     cd engine && node ../tools/formula_errors.ts [modèle ...]
 *
 * Dans une simulation ordinaire, une formule reçoit les sorties des autres : son erreur mêle la sienne
 * et les leurs, et deux erreurs peuvent se compenser. Ici, on rejoue le modèle année par année en
 * remplaçant chaque grandeur observable par sa valeur observée dès qu'elle est calculée. Ce que la
 * formule avait calculé juste avant est son erreur à elle. La colonne « en simulation libre » rappelle
 * l'écart de la même grandeur quand rien n'est remplacé.
 *
 * Ce qui n'est pas observé (capital, patrimoine, attentes) reste calculé, à partir de grandeurs observées.
 */
import { readFileSync } from "node:fs";
import { compileModel, type ModelSpec } from "../engine/src/engine.ts";
import { type Ast, parse } from "../engine/src/expr.ts";
import { loadModel } from "../engine/src/load.ts";

const root = new URL("../", import.meta.url);
const FUNCTIONS: Record<string, (...a: number[]) => number> = {
  min: Math.min, max: Math.max, exp: Math.exp, log: Math.log, abs: Math.abs, sqrt: Math.sqrt,
  if: (c, a, b) => (c !== 0 ? a : b), step: (x, x0) => (x >= x0 ? 1 : 0), clamp: (x, lo, hi) => Math.min(hi, Math.max(lo, x)),
};
const OPS: Record<string, (a: number, b: number) => number> = {
  "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => a / b, "^": (a, b) => a ** b,
  "<": (a, b) => +(a < b), "<=": (a, b) => +(a <= b), ">": (a, b) => +(a > b), ">=": (a, b) => +(a >= b), "==": (a, b) => +(a === b), "!=": (a, b) => +(a !== b),
};
function evaluate(ast: Ast, read: (name: string) => number): number {
  switch (ast.kind) {
    case "num": return ast.value;
    case "id": return read(ast.name);
    case "neg": return -evaluate(ast.arg, read);
    case "bin": return OPS[ast.op]!(evaluate(ast.left, read), evaluate(ast.right, read));
    case "call": return FUNCTIONS[ast.fn]!(...ast.args.map((a) => evaluate(a, read)));
  }
}

/** Les formules dont le résultat est fourni au modèle (budgets votés, demande étrangère) : rien à juger. */
const FED = new Set(["etat.public_spending", "etat.transfers", "etat.taxes", "exterieur.exports", "dette.debt_abroad"]);
/** Lecture : "pib" = en points de PIB (pour comparer les postes de la demande), "points" pour un taux, "%" sinon. */
const READING: Record<string, "pib" | "points" | "%"> = {
  "menages.consumption": "pib", "entreprises.investment": "pib", "exterieur.imports": "pib", "etat.deficit": "pib", "dette.interest": "pib",
  "menages.disposable_income": "pib", "dette.debt_home": "pib",
  "activite.inflation": "points", "activite.unemployment_rate": "points", "menages.saving_rate": "points", "dette.apparent_rate": "points",
};
const LABEL: Record<string, string> = {
  "dette.debt_home": "Dette publique (dette de l'an passé + déficit)",
  "dette.apparent_rate": "Taux moyen payé sur la dette",
  "activite.employment": "Emploi (production / productivité tendancielle)",
};
// Des identités : une fois leurs termes remplacés par l'observé, elles tombent juste par construction.
const SKIP = new Set(["activite.output", "activite.final_demand", "activite.unemployed", "activite.unemployment_rate", "menages.saving_rate",
  "etat.deficit", "etat.deficit_ratio", "dette.interest", "dette.public_debt", "dette.debt_ratio", "dette.interest_ratio"]);

function study(name: string) {
  const spec = loadModel(new URL(`models/${name}.json`, root)) as ModelSpec & { time?: { start?: number } };
  const start = spec.time!.start!, steps = spec.view?.steps ?? 21;
  const country = name.startsWith("allemagne") ? "germany" : "france";
  const data = JSON.parse(readFileSync(new URL(`data/${country}_observed.json`, root), "utf8")).series;
  const at = (k: string, y: number): number | undefined => data[k]?.values?.[String(y)] ?? undefined;
  const scenario = spec.scenarios!.reel!;
  const compiled = compileModel(spec);
  const free = compiled.run({ steps, overrides: scenario.overrides, events: scenario.events });
  const param = (id: string, t: number) => free.params[id]?.[t] ?? scenario.overrides?.[id] ?? spec.params[id]!.value!;
  const share = spec.params["dette.foreign_share"]!.value!;

  /** La valeur observée d'une grandeur du modèle pour l'année, si on sait la dire. */
  const seen = (id: string, y: number, env: Map<string, number>): number | undefined => {
    const all = (...xs: (number | undefined)[]) => (xs.every((x) => x !== undefined) ? (xs as number[]) : null);
    const gdp = at("gdp_bn", y), c = at("household_consumption_bn", y), u = at("unemployment_rate_pct", y), s = at("household_saving_rate_pct", y);
    const g = all(at("government_consumption_bn", y), at("public_investment_bn", y));
    switch (id) {
      case "activite.output": return gdp;
      case "menages.consumption": return c;
      case "exterieur.exports": return at("exports_bn", y);
      case "exterieur.imports": return at("imports_bn", y);
      case "etat.public_spending": return g ? g[0]! + g[1]! : undefined;
      case "entreprises.investment": { const v = all(gdp, c, at("exports_bn", y), at("imports_bn", y)); return v && g ? v[0]! - v[1]! - g[0]! - g[1]! - v[2]! + v[3]! : undefined; }
      // La hausse des prix datée d'une année est celle qui mène à l'année suivante.
      case "activite.inflation": { const v = at("gdp_deflator_growth_pct", y + 1); return v === undefined ? undefined : v / 100; }
      case "activite.unemployment_rate": return u === undefined ? undefined : u / 100;
      case "activite.unemployed": return u === undefined ? undefined : env.get("activite.labor_force")! * u / 100;
      case "activite.employment": return u === undefined ? undefined : env.get("activite.labor_force")! * (1 - u / 100);
      case "menages.saving_rate": return s === undefined ? undefined : s / 100;
      case "menages.disposable_income": return c === undefined || s === undefined ? undefined : c / (1 - s / 100);
      case "etat.taxes": { const v = all(at("public_revenue_pct_gdp", y), gdp); return v ? v[0]! / 100 * v[1]! : undefined; }
      case "etat.transfers": { const v = all(at("public_spending_pct_gdp", y), gdp, at("interest_payments_bn", y)); return v && g ? v[0]! / 100 * v[1]! - g[0]! - g[1]! - v[2]! : undefined; }
      case "etat.deficit": { const v = all(at("public_spending_pct_gdp", y), at("public_revenue_pct_gdp", y), gdp); return v ? (v[0]! - v[1]!) / 100 * v[2]! : undefined; }
      case "dette.interest": return at("interest_payments_bn", y);
      case "dette.debt_home": { const v = at("public_debt_bn", y); return v === undefined ? undefined : v * (1 - share); }
      case "dette.debt_abroad": { const v = at("public_debt_bn", y); return v === undefined ? undefined : v * share; }
      case "dette.apparent_rate": { const v = all(at("interest_payments_bn", y), at("public_debt_bn", y)); return v ? v[0]! / v[1]! : undefined; }
      default: return undefined;
    }
  };

  const asts = new Map<string, Ast>();
  for (const [id, v] of Object.entries(spec.vars)) asts.set(id, parse(v.expr));
  const deltas = Object.entries(spec.stocks).map(([id, s]) => [id, parse(s.delta)] as const);
  const env = new Map<string, number>();
  const reader = (t: number) => (id: string) => (id === "t" ? t : env.has(id) ? env.get(id)! : param(id, t));
  for (const [id, s] of Object.entries(spec.stocks)) env.set(id, evaluate(parse(s.init), (p) => param(p, 0)));

  const log = new Map<string, { y: number; made: number; seen: number; gdp: number }[]>();
  const note = (id: string, y: number, made: number, was: number) => {
    if (FED.has(id) || SKIP.has(id)) return;
    log.set(id, [...(log.get(id) ?? []), { y, made, seen: was, gdp: at("gdp_bn", y)! }]);
  };
  for (let t = 0; t < steps; t++) {
    const y = start + t;
    // Les stocks arrivent tels que l'année précédente les a laissés : c'est la prédiction de leur formule.
    for (const id of Object.keys(spec.stocks)) {
      const was = seen(id, y, env);
      if (was === undefined) continue;
      if (t) note(id, y, env.get(id)!, was);
      env.set(id, was);
    }
    for (const id of compiled.order) {
      const made = evaluate(asts.get(id)!, reader(t));
      const was = seen(id, y, env);
      if (was !== undefined && t) note(id, y, made, was);
      env.set(id, was ?? made);
    }
    const next = deltas.map(([id, ast]) => [id, env.get(id)! + evaluate(ast, reader(t))] as const);
    for (const [id, v] of next) env.set(id, v);
  }

  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
  const f = (v: number) => (Number.isFinite(v) ? v.toFixed(1).padStart(5) : "    –");
  const bands: [number, number][] = [...(start < 2010 ? [[start, 2009] as [number, number]] : []), [2010, 2019], [2020, 2025]];
  console.log(`\n=== ${spec.label ?? name}`);
  console.log(`${"".padEnd(52)}${bands.map(([a, b]) => `${a}-${b}`.padStart(13)).join("")}   biais   | en simulation libre`);
  const rows = [...log.entries()].map(([id, points]) => {
    const kind = READING[id] ?? "%";
    const gap = (p: { made: number; seen: number; gdp: number }) => (kind === "pib" ? 100 * (p.made - p.seen) / p.gdp : kind === "points" ? 100 * (p.made - p.seen) : 100 * (p.made / p.seen - 1));
    const freeGap = points.filter((p) => free.series[id]).map((p) => Math.abs(gap({ ...p, made: free.series[id]![p.y - start]! })));
    return { id, kind, own: bands.map(([a, b]) => mean(points.filter((p) => p.y >= a && p.y <= b).map((p) => Math.abs(gap(p))))), all: mean(points.map((p) => Math.abs(gap(p)))), bias: mean(points.map(gap)), free: mean(freeGap) };
  }).sort((a, b) => b.all - a.all);
  for (const kind of ["pib", "points", "%"] as const) {
    console.log(kind === "pib" ? "  en points de PIB" : kind === "points" ? "  en points" : "  en %");
    for (const r of rows.filter((r) => r.kind === kind))
      console.log(`    ${(LABEL[r.id] ?? (spec.vars[r.id] ?? spec.stocks[r.id])!.label ?? r.id).padEnd(48)}${r.own.map((v) => f(v).padStart(13)).join("")}   ${f(r.bias)}   | ${f(r.free)}`);
  }
}

const asked = process.argv.slice(2);
for (const name of asked.length ? asked : ["france_2010_offre", "france_2005_offre", "allemagne_2005_offre"]) study(name);
