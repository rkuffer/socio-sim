/**
 * Moteur générique de stocks et de flux.
 *
 * Un modèle est une simple donnée : paramètres, stocks, variables
 * intermédiaires et flux entre secteurs. Le moteur ordonne les variables selon
 * leurs dépendances, fait avancer les stocks par un pas d'Euler simultané et
 * vérifie à chaque pas que les flux de chaque secteur s'équilibrent.
 *
 * Une grandeur peut être détaillée par tranche d'une population (`over`) : sa
 * valeur est alors une colonne de nombres, et les formules s'appliquent
 * tranche par tranche.
 */
import { type Ast, type Compiled, type Ctx, type Scope, compile, dependencies, parse } from "./expr.ts";

/** Statut d'un nombre ou d'une équation : d'où vient-il, à quel point s'y fier. */
export type Status = "accounting" | "calibrated" | "hypothesis" | "policy";

/**
 * Sens de lecture d'un indicateur, pour l'affichage : vaut-il mieux qu'il soit
 * haut ou bas, et par rapport à quoi. Sans `threshold`, on le compare à la
 * simulation de référence. Le moteur ne s'en sert pas.
 */
export interface Reading {
  better?: "higher" | "lower";
  threshold?: number;
}

/** Réglages d'affichage d'un modèle ; le moteur ne s'en sert pas. */
export interface ViewSpec {
  /** Nombre de pas simulés, et nombre de pas par an pour graduer le temps en années. */
  steps?: number;
  steps_per_year?: number;
  /** Courbes affichées à l'ouverture. */
  pinned?: string[];
  /** Carte de sensibilité par défaut : deux paramètres et un indicateur. */
  sweep?: { x: string; y: string; z: string };
  /** Scénario chargé à l'ouverture. */
  start?: string;
  reference_label?: string;
  money_unit?: string;
  /** Année du premier pas, pour graduer le temps en années civiles. */
  start_year?: number;
  flow_note?: string;
}

/**
 * Un découpage de la population en tranches : déciles de revenu, classes
 * d'âge. `weights` donne le poids de chaque tranche (à défaut, toutes égales).
 */
export interface DimensionSpec {
  label?: string;
  labels: string[];
  weights?: number[];
}

/** Champs communs aux paramètres, stocks et variables. */
interface Common {
  unit?: string;
  status?: Status;
  label?: string;
  /** Explication de la notion en langage courant. */
  doc?: string;
  /** Dimension sur laquelle la grandeur est détaillée ; absente pour un nombre seul. */
  over?: string;
  /** Groupe auquel la notion appartient, pour l'affichage. */
  group?: string;
}

/**
 * Un groupe rassemble des notions qui vont ensemble (les ménages, la dette).
 * Il ne change rien au calcul : il sert à replier le graphe. `parent` permet
 * d'emboîter des groupes, `headline` désigne l'indicateur à montrer sur la
 * boîte repliée.
 */
export interface GroupSpec {
  label: string;
  doc?: string;
  parent?: string;
  headline?: string;
}

export interface ModelSpec {
  name: string;
  /** Numéro de version d'un modèle fourni : il change quand sa structure ou ses valeurs sont revues. */
  version?: number;
  title?: string;
  description?: string;
  view?: ViewSpec;
  /** Explication des unités propres au modèle. */
  units?: Record<string, string>;
  /** Présentation du modèle en quelques paragraphes, pour l'interface. */
  guide?: string[];
  time_unit?: string;
  dimensions?: Record<string, DimensionSpec>;
  groups?: Record<string, GroupSpec>;
  /**
   * `value` pour un nombre seul, `values` (une par tranche) pour un paramètre
   * détaillé. `min`, `max` et `step` bornent le curseur de l'interface.
   */
  params: Record<string, Common & { value?: number; values?: number[]; min?: number; max?: number; step?: number }>;
  /**
   * `init` ne lit que des paramètres ; `delta` est la variation par pas de
   * temps. Un stock financier déclare qui le détient (`holder`, c'est son
   * avoir) et qui le doit (`issuer`, c'est sa dette) : sa variation entre
   * alors dans le contrôle comptable des deux secteurs.
   */
  stocks: Record<string, Common & Reading & { init: string; delta: string; holder?: string; issuer?: string }>;
  vars: Record<string, Common & Reading & { expr: string }>;
  /**
   * Flux entre secteurs. Pour chaque secteur : entrées - sorties = variation
   * de ses avoirs - variation de ses dettes.
   */
  flows?: { from: string; to: string; value: string; label?: string }[];
  /** Libellés affichés des secteurs. */
  sectors?: Record<string, string>;
  /**
   * Secteurs ouverts sur l'extérieur du modèle : ils créent ou absorbent ce
   * qui circule (la terre qui donne une récolte, les bouches qui la mangent).
   * Le contrôle comptable ne leur demande pas d'être équilibrés.
   */
  open_sectors?: string[];
  scenarios?: Record<string, { label?: string; overrides: Record<string, number> }>;
}

export class ModelError extends Error {}

export class AccountingError extends Error {
  readonly sector: string;
  readonly step: number;
  readonly imbalance: number;
  constructor(sector: string, step: number, imbalance: number) {
    super(`Le secteur "${sector}" n'est pas équilibré au pas ${step} : entrées - sorties - variation de ses avoirs nets = ${imbalance}`);
    this.sector = sector;
    this.step = step;
    this.imbalance = imbalance;
  }
}

export interface RunResult {
  steps: number;
  /**
   * Une série par stock et par variable ; les stocks sont en valeur de début
   * de pas. Pour une grandeur détaillée, c'est sa moyenne pondérée.
   */
  series: Record<string, Float64Array>;
  /** Pour les grandeurs détaillées : une série par tranche. */
  groups: Record<string, Float64Array[]>;
}

export interface GraphNode {
  id: string;
  kind: "param" | "stock" | "var";
  status?: Status;
  unit?: string;
  label?: string;
  over?: string;
  group?: string;
}
export interface GraphEdge {
  from: string;
  to: string;
  /** "reads" : utilisé dans la formule de la cible ; "changes" : fait varier le stock cible. */
  kind: "reads" | "changes";
}

export interface RunOptions {
  steps?: number;
  /** Valeurs de paramètres à substituer. Sur un paramètre détaillé, le nombre s'applique à toutes les tranches. */
  overrides?: Record<string, number>;
  /** Limite les séries enregistrées ; par défaut, toutes. */
  record?: string[];
}

export interface CompiledModel {
  spec: ModelSpec;
  /** Noms des variables dans l'ordre d'évaluation. */
  order: string[];
  sectors: string[];
  run(options?: RunOptions): RunResult;
  graph(): { nodes: GraphNode[]; edges: GraphEdge[] };
}

const TIME = "t";
const BALANCE_TOLERANCE = 1e-9;

/** Où vit une grandeur : case d'un nombre seul, ou colonne d'une grandeur détaillée. */
interface Place {
  slot: number;
  dim: string | null;
}

export function compileModel(spec: ModelSpec): CompiledModel {
  const paramNames = Object.keys(spec.params);
  const stockNames = Object.keys(spec.stocks);
  const varNames = Object.keys(spec.vars);

  // --- dimensions ---
  const dims = new Map<string, { size: number; weights: Float64Array }>();
  for (const [name, d] of Object.entries(spec.dimensions ?? {})) {
    const size = d.labels?.length ?? 0;
    if (size < 1) throw new ModelError(`dimensions.${name} : il faut au moins une tranche dans "labels"`);
    if (d.weights && d.weights.length !== size)
      throw new ModelError(`dimensions.${name} : ${d.weights.length} poids pour ${size} tranches`);
    dims.set(name, { size, weights: Float64Array.from(d.weights ?? new Array<number>(size).fill(1 / size)) });
  }

  // --- groupes : chaque notion désigne un groupe déclaré, et l'emboîtement ne tourne pas en rond ---
  const groups = spec.groups ?? {};
  for (const [id, g] of Object.entries(groups)) {
    const seen = new Set([id]);
    for (let p = g.parent; p !== undefined; p = groups[p]!.parent) {
      if (!groups[p]) throw new ModelError(`groups.${id} : groupe parent inconnu "${p}"`);
      if (seen.has(p)) throw new ModelError(`groups.${id} : les groupes s'emboîtent en rond`);
      seen.add(p);
    }
  }
  for (const [section, entries] of [["params", spec.params], ["stocks", spec.stocks], ["vars", spec.vars]] as const)
    for (const [name, e] of Object.entries(entries))
      if (e.group !== undefined && !groups[e.group]) throw new ModelError(`${section}.${name} : groupe inconnu "${e.group}"`);
  for (const [id, g] of Object.entries(groups))
    if (g.headline !== undefined && !(g.headline in spec.vars) && !(g.headline in spec.stocks))
      throw new ModelError(`groups.${id} : l'indicateur "${g.headline}" n'est ni une variable ni un stock`);

  // Une place par nom ; un nom ne peut être déclaré qu'une fois, toutes sections confondues.
  const places = new Map<string, Place>([[TIME, { slot: 0, dim: null }]]);
  let scalars = 1;
  const columns: string[] = []; // dimension de chaque colonne
  const declare = (where: string, name: string, over?: string) => {
    if (places.has(name)) throw new ModelError(`"${name}" est déclaré plusieurs fois`);
    if (over === undefined) return void places.set(name, { slot: scalars++, dim: null });
    if (!dims.has(over)) throw new ModelError(`${where} : dimension inconnue "${over}"`);
    places.set(name, { slot: columns.push(over) - 1, dim: over });
  };
  for (const n of paramNames) declare(`params.${n}`, n, spec.params[n]!.over);
  for (const n of stockNames) declare(`stocks.${n}`, n, spec.stocks[n]!.over);
  for (const n of varNames) declare(`vars.${n}`, n, spec.vars[n]!.over);

  const paramSet = new Set(paramNames);
  const scope = (where: string, paramsOnly = false): Scope => ({
    resolve(name) {
      const place = places.get(name);
      if (!place) throw new ModelError(`${where} : nom inconnu "${name}"`);
      if (paramsOnly && !paramSet.has(name))
        throw new ModelError(`${where} : "${name}" n'est pas un paramètre (une valeur initiale ne peut lire que des paramètres)`);
      return place;
    },
    weights: (dim) => dims.get(dim)!.weights,
  });
  const parseIn = (where: string, src: string): Ast => {
    try {
      return parse(src);
    } catch (e) {
      throw new ModelError(`${where} : ${(e as Error).message}`);
    }
  };
  /** Compile une formule et vérifie que son détail correspond à ce que la cible déclare. */
  const compileFor = (where: string, ast: Ast, target: string | null, paramsOnly = false): Compiled => {
    let compiled: { fn: Compiled; dim: string | null };
    try {
      compiled = compile(ast, scope(where, paramsOnly));
    } catch (e) {
      if (e instanceof ModelError) throw e;
      throw new ModelError(`${where} : ${(e as Error).message}`);
    }
    if (compiled.dim && compiled.dim !== target)
      throw new ModelError(
        target
          ? `${where} : la formule est détaillée par "${compiled.dim}" alors que la grandeur l'est par "${target}"`
          : `${where} : la formule donne une valeur par tranche de "${compiled.dim}". Déclarez "over": "${compiled.dim}", ou ramenez-la à un seul nombre avec mean() ou total()`,
      );
    return compiled.fn;
  };

  // --- variables : analyse, puis tri par dépendances ---
  const varAst = new Map(varNames.map((n) => [n, parseIn(`vars.${n}`, spec.vars[n]!.expr)]));
  const varDeps = new Map(varNames.map((n) => [n, dependencies(varAst.get(n)!)]));

  const order: string[] = [];
  const state = new Map<string, "visiting" | "done">();
  const visit = (name: string, path: string[]) => {
    if (state.get(name) === "done") return;
    if (state.get(name) === "visiting") {
      const loop = [...path.slice(path.indexOf(name)), name].join(" -> ");
      throw new ModelError(`Définition circulaire : ${loop}. Pour créer une boucle, faites-la passer par un stock.`);
    }
    state.set(name, "visiting");
    for (const dep of varDeps.get(name)!) if (varDeps.has(dep)) visit(dep, [...path, name]);
    state.set(name, "done");
    order.push(name);
  };
  for (const name of varNames) visit(name, []);

  const varFns = order.map((n) => {
    const place = places.get(n)!;
    return { ...place, fn: compileFor(`vars.${n}`, varAst.get(n)!, place.dim) };
  });

  // --- stocks ---
  const stockDeltaAst = new Map(stockNames.map((n) => [n, parseIn(`stocks.${n}.delta`, spec.stocks[n]!.delta)]));
  const stockFns = stockNames.map((n) => {
    const place = places.get(n)!;
    const stock = spec.stocks[n]!;
    if (place.dim && (stock.holder || stock.issuer))
      throw new ModelError(`stocks.${n} : un stock détenu ou dû par un secteur ne peut pas être détaillé par tranche`);
    return {
      ...place,
      init: compileFor(`stocks.${n}.init`, parseIn(`stocks.${n}.init`, stock.init), place.dim, true),
      delta: compileFor(`stocks.${n}.delta`, stockDeltaAst.get(n)!, place.dim),
    };
  });

  // --- flux ---
  const flows = (spec.flows ?? []).map((f, i) => ({
    from: f.from,
    to: f.to,
    value: compileFor(`flows[${i}]`, parseIn(`flows[${i}]`, f.value), null),
  }));
  const holdings = stockNames
    .map((n, index) => ({ index, holder: spec.stocks[n]!.holder, issuer: spec.stocks[n]!.issuer }))
    .filter((h) => h.holder || h.issuer);
  const sectors = [
    ...new Set([
      ...flows.flatMap((f) => [f.from, f.to]),
      ...holdings.flatMap((h) => [h.holder, h.issuer]).filter((s): s is string => !!s),
    ]),
  ];
  const openSectors = new Set(spec.open_sectors ?? []);
  const sizeOf = (dim: string) => dims.get(dim)!.size;

  function run(options: RunOptions = {}): RunResult {
    const steps = options.steps ?? 120;
    const ctx: Ctx = { s: new Float64Array(scalars), v: columns.map((dim) => new Float64Array(sizeOf(dim))) };

    for (const name of paramNames) {
      const p = spec.params[name]!;
      const place = places.get(name)!;
      const override = options.overrides?.[name];
      if (!place.dim) {
        if (override === undefined && typeof p.value !== "number") throw new ModelError(`params.${name} : il manque "value"`);
        ctx.s[place.slot] = override ?? p.value!;
      } else if (override !== undefined) ctx.v[place.slot]!.fill(override);
      else if (p.values) {
        if (p.values.length !== sizeOf(place.dim))
          throw new ModelError(`params.${name} : ${p.values.length} valeurs pour ${sizeOf(place.dim)} tranches de "${place.dim}"`);
        ctx.v[place.slot]!.set(p.values);
      } else if (typeof p.value === "number") ctx.v[place.slot]!.fill(p.value);
      else throw new ModelError(`params.${name} : il manque "values" (une valeur par tranche) ou "value"`);
    }
    for (const name of Object.keys(options.overrides ?? {}))
      if (!paramSet.has(name)) throw new ModelError(`Impossible de modifier "${name}" : ce n'est pas un paramètre`);

    for (const s of stockFns) {
      if (!s.dim) ctx.s[s.slot] = s.init(ctx, 0);
      else for (let i = 0, col = ctx.v[s.slot]!; i < col.length; i++) col[i] = s.init(ctx, i);
    }

    // --- enregistrement ---
    const recorded = options.record ?? [...stockNames, ...varNames];
    const series: Record<string, Float64Array> = {};
    const groups: Record<string, Float64Array[]> = {};
    const recorders = recorded.map((name) => {
      const place = places.get(name);
      if (!place || paramSet.has(name) || name === TIME) throw new ModelError(`Série inconnue "${name}"`);
      const total = (series[name] = new Float64Array(steps));
      if (!place.dim) return (t: number) => void (total[t] = ctx.s[place.slot]!);
      const column = ctx.v[place.slot]!;
      const { weights } = dims.get(place.dim)!;
      const weight = weights.reduce((a, b) => a + b, 0);
      const parts = (groups[name] = Array.from(column, () => new Float64Array(steps)));
      return (t: number) => {
        let sum = 0;
        for (let i = 0; i < column.length; i++) {
          parts[i]![t] = column[i]!;
          sum += weights[i]! * column[i]!;
        }
        total[t] = sum / weight;
      };
    });

    const net = new Map<string, number>();
    const gross = new Map<string, number>();
    const scalarDeltas = new Float64Array(stockFns.length);
    const columnDeltas = stockFns.map((s) => (s.dim ? new Float64Array(sizeOf(s.dim)) : null));

    for (let t = 0; t < steps; t++) {
      ctx.s[0] = t;
      for (const v of varFns) {
        if (!v.dim) ctx.s[v.slot] = v.fn(ctx, 0);
        else for (let i = 0, col = ctx.v[v.slot]!; i < col.length; i++) col[i] = v.fn(ctx, i);
      }

      // Euler simultané : toutes les variations sont calculées avant de toucher aux stocks.
      for (let k = 0; k < stockFns.length; k++) {
        const s = stockFns[k]!;
        const out = columnDeltas[k];
        if (!out) scalarDeltas[k] = s.delta(ctx, 0);
        else for (let i = 0; i < out.length; i++) out[i] = s.delta(ctx, i);
      }

      // Comptabilité : pour chaque secteur, ce qui entre moins ce qui sort doit
      // se retrouver dans ses avoirs ou en moins dans ses dettes.
      for (const s of sectors) net.set(s, 0), gross.set(s, 0);
      for (const h of holdings) {
        const d = scalarDeltas[h.index]!;
        if (h.holder) net.set(h.holder, net.get(h.holder)! - d), gross.set(h.holder, gross.get(h.holder)! + Math.abs(d));
        if (h.issuer) net.set(h.issuer, net.get(h.issuer)! + d), gross.set(h.issuer, gross.get(h.issuer)! + Math.abs(d));
      }
      for (const f of flows) {
        const v = f.value(ctx, 0);
        net.set(f.to, net.get(f.to)! + v);
        net.set(f.from, net.get(f.from)! - v);
        gross.set(f.to, gross.get(f.to)! + Math.abs(v));
        gross.set(f.from, gross.get(f.from)! + Math.abs(v));
      }
      for (const s of sectors) {
        if (openSectors.has(s)) continue;
        const imbalance = net.get(s)!;
        if (!(Math.abs(imbalance) <= BALANCE_TOLERANCE * Math.max(1, gross.get(s)!)))
          throw new AccountingError(s, t, imbalance);
      }

      for (const record of recorders) record(t);

      for (let k = 0; k < stockFns.length; k++) {
        const s = stockFns[k]!;
        const out = columnDeltas[k];
        if (!out) ctx.s[s.slot] = ctx.s[s.slot]! + scalarDeltas[k]!;
        else for (let i = 0, col = ctx.v[s.slot]!; i < out.length; i++) col[i] = col[i]! + out[i]!;
      }
    }
    return { steps, series, groups };
  }

  function graph() {
    const node = (id: string, kind: GraphNode["kind"], entry: Common): GraphNode => {
      const out: GraphNode = { id, kind };
      if (entry.status) out.status = entry.status;
      if (entry.unit) out.unit = entry.unit;
      if (entry.label) out.label = entry.label;
      if (entry.over) out.over = entry.over;
      if (entry.group) out.group = entry.group;
      return out;
    };
    const nodes: GraphNode[] = [
      ...paramNames.map((id) => node(id, "param", spec.params[id]!)),
      ...stockNames.map((id) => node(id, "stock", spec.stocks[id]!)),
      ...varNames.map((id) => node(id, "var", spec.vars[id]!)),
    ];
    const edges: GraphEdge[] = [];
    for (const [to, deps] of varDeps)
      for (const from of deps) if (from !== TIME) edges.push({ from, to, kind: "reads" });
    for (const [to, ast] of stockDeltaAst)
      for (const from of dependencies(ast)) if (from !== TIME && from !== to) edges.push({ from, to, kind: "changes" });
    return { nodes, edges };
  }

  return { spec, order, sectors, run, graph };
}
