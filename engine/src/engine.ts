/**
 * Moteur générique de stocks et de flux.
 *
 * Un modèle est une simple donnée : paramètres, stocks, variables
 * intermédiaires et flux entre secteurs. Le moteur ordonne les variables selon
 * leurs dépendances, fait avancer les stocks par un pas d'Euler simultané et
 * vérifie à chaque pas que les flux de chaque secteur s'équilibrent.
 *
 * Un modèle qui le déclare (`simultaneous`) peut contenir des variables qui
 * dépendent les unes des autres dans le même pas : elles forment un bloc
 * simultané, que le moteur résout ensemble (méthode de Newton).
 *
 * Une grandeur peut être détaillée par tranche d'une population (`over`) : sa
 * valeur est alors une colonne de nombres, et les formules s'appliquent
 * tranche par tranche.
 */
import type { ModuleUse } from "./modules.ts";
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
  /**
   * Valeurs mesurées dans la réalité, par date. Elles sont affichées à côté de
   * la courbe simulée pour juger le modèle ; elles n'entrent pas dans le calcul.
   */
  observed?: Record<string, number>;
  /** D'où viennent les valeurs observées, quand elles sont déduites d'autres séries plutôt que lues. */
  observed_doc?: string;
  /**
   * Témoin : une grandeur qui doit valoir zéro. Quand une formule se protège de sa propre erreur
   * par une borne (un max(0, …) qui empêche un chômage négatif, par exemple), ce qu'elle avale
   * disparaît des résultats. Le témoin le mesure à côté : tant qu'il vaut zéro, la borne n'a rien
   * caché ; s'il ne vaut plus zéro, le modèle est sorti de son domaine de validité et l'atelier le
   * dit. Un témoin se lit comme un indicateur qui vaut mieux bas, au seuil de zéro.
   */
  witness?: boolean;
}

/**
 * Le calendrier d'un modèle : la date de son premier pas et le nombre de pas
 * par an. Avec une date de départ, tout ce qui est daté dans le modèle
 * (séries, événements, observations) s'écrit en années : 2027, ou 2026.5 pour
 * le milieu de 2026. Sans date de départ, une « date » est un numéro de pas.
 */
export interface TimeSpec {
  start?: number;
  steps_per_year?: number;
}

/** Un changement daté : à partir de `at`, chaque paramètre cité prend la valeur donnée. */
export interface EventSpec {
  at: number;
  set: Record<string, number>;
}

/** Le calendrier effectif d'un modèle (les anciens modèles le rangeaient dans `view`). */
export function calendarOf(spec: ModelSpec): { start: number | null; perYear: number } {
  return {
    start: spec.time?.start ?? spec.view?.start_year ?? null,
    perYear: spec.time?.steps_per_year ?? spec.view?.steps_per_year ?? 1,
  };
}
/** Numéro du pas qui correspond à une date du modèle. */
export function stepOf(spec: ModelSpec, date: number): number {
  const { start, perYear } = calendarOf(spec);
  return Math.round(start === null ? date : (date - start) * perYear);
}
/** Date du modèle qui correspond à un numéro de pas. */
export function dateOf(spec: ModelSpec, step: number): number {
  const { start, perYear } = calendarOf(spec);
  return start === null ? step : start + step / perYear;
}

/** Réglages d'affichage d'un modèle ; le moteur ne s'en sert pas. */
export interface ViewSpec {
  /** Nombre de pas simulés, et nombre de pas par an pour graduer le temps en années. */
  steps?: number;
  /** Ancien emplacement du calendrier ; voir `time`. */
  steps_per_year?: number;
  /** Courbes affichées à l'ouverture. */
  pinned?: string[];
  /** Les indicateurs représentatifs du modèle, rangés par thème : ce que montre la vue « Résultats ». */
  indicators?: { label: string; items: string[] }[];
  /** Les quelques paramètres à mettre sous la main dans la vue « Résultats ». */
  levers?: string[];
  /** Carte de sensibilité par défaut : deux paramètres et un indicateur. */
  sweep?: { x: string; y: string; z: string };
  /** Scénario chargé à l'ouverture. */
  start?: string;
  reference_label?: string;
  money_unit?: string;
  /** Tournures des blocs à remplacer dans les textes affichés (pays, monnaie) ; voir `flatten`. */
  wording?: Record<string, string>;
  /** Ancien emplacement du calendrier ; voir `time`. */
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
  /**
   * Un module est un groupe fermé : ses notions sont privées, et les autres ne
   * peuvent lire que celles qu'il cite dans `outputs`. Le moteur le vérifie.
   */
  module?: boolean;
  outputs?: string[];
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
  time?: TimeSpec;
  dimensions?: Record<string, DimensionSpec>;
  /** Blocs assemblés par le modèle ; ils sont aplatis avant le calcul (voir modules.ts). */
  modules?: Record<string, ModuleUse>;
  groups?: Record<string, GroupSpec>;
  /**
   * `value` pour un nombre seul, `values` (une par tranche) pour un paramètre
   * détaillé. `min`, `max` et `step` bornent le curseur de l'interface.
   *
   * Un paramètre peut changer au cours du temps. `series` donne des valeurs
   * datées : à chaque date la valeur change, et entre deux dates elle reste en
   * palier (`between: "hold"`, par défaut) ou glisse en ligne droite
   * (`"linear"`). Avant la première date, c'est `value` qui vaut.
   * `from` est la date à partir de laquelle un réglage de ce paramètre prend
   * effet : avant, le modèle garde sa propre valeur (une année déjà observée
   * ne se réécrit pas).
   */
  params: Record<
    string,
    Common & {
      value?: number;
      values?: number[];
      min?: number;
      max?: number;
      step?: number;
      from?: number;
      series?: Record<string, number>;
      between?: "hold" | "linear";
    }
  >;
  /**
   * `init` ne lit que des paramètres ; `delta` est la variation par pas de
   * temps. Un stock financier déclare qui le détient (`holder`, c'est son
   * avoir) et qui le doit (`issuer`, c'est sa dette) : sa variation entre
   * alors dans le contrôle comptable des deux secteurs.
   *
   * `revaluation` est la part de la variation qui n'est pas une transaction : un changement de prix
   * de ce qui est détenu (le logement qui prend de la valeur, une action qui baisse). Elle s'ajoute
   * à `delta` sans passer par le contrôle comptable, car personne n'a rien versé à personne ; elle est
   * déclarée à part pour qu'on voie toujours ce qui, dans un patrimoine, vient des prix et non de
   * l'épargne. `RunResult.revaluations` en garde la trace.
   */
  stocks: Record<string, Common & Reading & { init: string; delta: string; revaluation?: string; holder?: string; issuer?: string }>;
  /**
   * `guess` : pour une variable prise dans une boucle (voir `simultaneous`), la valeur d'où part la
   * recherche au premier pas. Comme `init` pour un stock, elle ne lit que des paramètres. Sans elle, la
   * recherche part de zéro ; aux pas suivants, elle part de la solution du pas précédent.
   */
  vars: Record<string, Common & Reading & { expr: string; guess?: string }>;
  /**
   * Le modèle accepte les boucles dans un même pas : des variables qui dépendent les unes des autres
   * sans passer par un stock (la consommation dépend du revenu de l'année, qui dépend de la
   * consommation). Le moteur les regroupe en blocs simultanés et cherche, à chaque pas, les valeurs qui
   * satisfont toutes leurs formules à la fois. Sans cette déclaration, une boucle est refusée : c'est
   * le plus souvent une erreur d'écriture.
   */
  simultaneous?: boolean;
  /**
   * Flux entre secteurs. Pour chaque secteur : entrées - sorties = variation
   * de ses avoirs - variation de ses dettes.
   */
  flows?: { from: string; to: string; value: string; label?: string; module?: string }[];
  /** Libellés affichés des secteurs. */
  sectors?: Record<string, string>;
  /**
   * Secteurs ouverts sur l'extérieur du modèle : ils créent ou absorbent ce
   * qui circule (la terre qui donne une récolte, les bouches qui la mangent).
   * Le contrôle comptable ne leur demande pas d'être équilibrés.
   */
  open_sectors?: string[];
  /**
   * Les grandeurs données en ce moment : le réglage courant, que l'atelier modifie et qu'un scénario
   * remplace par sa propre liste. `run()` s'en sert quand on ne lui en passe pas.
   */
  given?: string[];
  /**
   * Un scénario règle des paramètres (`overrides`, qui prennent effet à la date
   * `from` de chaque paramètre, ou dès le départ) et peut programmer des
   * changements datés (`events`).
   */
  scenarios?: Record<string, { label?: string; overrides: Record<string, number>; events?: EventSpec[]; given?: string[] }>;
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

/** Le moteur n'a pas trouvé de valeurs qui satisfont ensemble les formules d'un bloc simultané. */
export class SolverError extends Error {
  readonly block: string[];
  readonly step: number;
  constructor(block: string[], step: number, why: string) {
    super(`Pas de solution trouvée au pas ${step} pour les grandeurs qui dépendent les unes des autres (${block.join(", ")}) : ${why}`);
    this.block = block;
    this.step = step;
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
  /** Pour les paramètres qui changent au cours du temps : leur valeur à chaque pas. */
  params: Record<string, Float64Array>;
  /**
   * Pour les grandeurs données : ce que leur formule aurait rendu à chaque pas, nourrie des valeurs
   * effectivement utilisées. L'écart avec `series` est l'erreur propre de la formule.
   */
  formula: Record<string, Float64Array>;
  /** Pour les stocks qui en déclarent une : la réévaluation de chaque pas (hors transactions). */
  revaluations: Record<string, Float64Array>;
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
  /**
   * Changements datés. Un changement remplace tout ce qui était prévu après lui
   * pour le paramètre : la suite de sa série, ou un réglage antérieur.
   */
  events?: EventSpec[];
  /** Limite les séries enregistrées ; par défaut, toutes. */
  record?: string[];
  /**
   * Grandeurs données : variables ou stocks qui prennent leur valeur observée (`observed`) à la place
   * de leur formule, aux dates où elle existe. Aux autres dates, la formule reprend la main.
   * Une identité comptable ne se donne pas : on donne ses termes. Un stock détenu ou dû par un
   * secteur non plus : sa variation ne correspondrait plus aux flux.
   */
  given?: string[];
}

export interface CompiledModel {
  spec: ModelSpec;
  /** Noms des variables dans l'ordre d'évaluation. */
  order: string[];
  /** Les blocs simultanés : groupes de variables qui dépendent les unes des autres dans le même pas. */
  blocks: string[][];
  sectors: string[];
  run(options?: RunOptions): RunResult;
  graph(): { nodes: GraphNode[]; edges: GraphEdge[] };
}

const TIME = "t";
const BALANCE_TOLERANCE = 1e-9;
/** Un bloc simultané est résolu quand chaque formule rend sa propre grandeur à cette précision relative près. */
const SOLVER_TOLERANCE = 1e-12;
const SOLVER_ITERATIONS = 200;
/** Écart en dessous duquel une recherche qui n'avance plus est tenue pour aboutie (limite de précision des nombres). */
const SOLVER_FLOOR = 1e-9;

/** Où vit une grandeur : case d'un nombre seul, ou colonne d'une grandeur détaillée. */
interface Place {
  slot: number;
  dim: string | null;
}

export function compileModel(spec: ModelSpec): CompiledModel {
  if (spec.modules) throw new ModelError("Ce modèle est fait de modules : il faut l'aplatir avant de le calculer (flatten).");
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

  // --- modules : une notion privée ne se lit que de l'intérieur de son module ---
  const moduleOf = (group: string | undefined): string | undefined => {
    for (let g = group; g !== undefined; g = groups[g]?.parent) if (groups[g]?.module) return g;
    return undefined;
  };
  const owner = new Map<string, string | undefined>();
  for (const entries of [spec.params, spec.stocks, spec.vars])
    for (const [name, e] of Object.entries(entries)) owner.set(name, moduleOf(e.group));
  for (const [id, g] of Object.entries(groups))
    for (const output of g.outputs ?? [])
      if (owner.get(output) !== id) throw new ModelError(`groups.${id} : la sortie "${output}" n'est pas une notion de ce module`);
  /** Refuse qu'une formule lise la notion privée d'un autre module. */
  const checkReads = (where: string, reader: string | undefined, ast: Ast) => {
    for (const name of dependencies(ast)) {
      const home = owner.get(name);
      if (home !== undefined && home !== reader && !groups[home]!.outputs?.includes(name))
        throw new ModelError(`${where} : "${name}" est une notion interne du module « ${groups[home]!.label} ». Pour la lire d'ailleurs, ajoutez-la à ses sorties ("outputs").`);
    }
  };

  // --- ce qui est daté : séries des paramètres, événements des scénarios, observations ---
  const dated = (where: string, points: Record<string, number> | undefined) => {
    for (const [date, value] of Object.entries(points ?? {}))
      if (!Number.isFinite(Number(date)) || date.trim() === "" || typeof value !== "number" || !Number.isFinite(value))
        throw new ModelError(`${where} : "${date}" → ${JSON.stringify(value)} n'est pas une date suivie d'un nombre`);
  };
  for (const [name, p] of Object.entries(spec.params)) {
    dated(`params.${name}.series`, p.series);
    if (p.series && p.over) throw new ModelError(`params.${name} : une série datée sur un paramètre détaillé par tranche n'est pas encore possible`);
    if (p.between !== undefined && p.between !== "hold" && p.between !== "linear")
      throw new ModelError(`params.${name} : "between" vaut "hold" (palier) ou "linear" (ligne droite)`);
    if (p.from !== undefined && !Number.isFinite(p.from)) throw new ModelError(`params.${name} : "from" doit être une date`);
  }
  for (const [name, v] of [...Object.entries(spec.vars), ...Object.entries(spec.stocks)]) dated(`${name}.observed`, v.observed);
  const checkEvents = (where: string, events: EventSpec[] | undefined) => {
    for (const e of events ?? []) {
      if (typeof e?.at !== "number" || !Number.isFinite(e.at) || typeof e.set !== "object" || e.set === null)
        throw new ModelError(`${where} : un événement s'écrit { "at": date, "set": { paramètre: valeur } }`);
      for (const [name, value] of Object.entries(e.set)) {
        if (!(name in spec.params)) throw new ModelError(`${where} : "${name}" n'est pas un paramètre`);
        if (typeof value !== "number" || !Number.isFinite(value)) throw new ModelError(`${where} : la valeur de "${name}" n'est pas un nombre`);
      }
    }
  };
  for (const [name, sc] of Object.entries(spec.scenarios ?? {})) checkEvents(`scenarios.${name}`, sc.events);
  const checkGiven = (where: string, given: string[] | undefined) => {
    for (const name of given ?? []) {
      const item = spec.vars[name] ?? spec.stocks[name];
      if (!item) throw new ModelError(`${where} : "${name}" n'est ni une variable ni un stock`);
      if (!Object.keys(item.observed ?? {}).length) throw new ModelError(`${where} : "${name}" n'a pas de valeurs observées à donner`);
      if (item.over) throw new ModelError(`${where} : "${name}" est détaillée par tranche et ne peut pas être donnée`);
      const stock = spec.stocks[name];
      if (stock && (stock.holder || stock.issuer))
        throw new ModelError(`${where} : "${name}" est détenu ou dû par un secteur ; donnez plutôt les flux qui le font varier`);
    }
  };
  for (const [name, sc] of Object.entries(spec.scenarios ?? {})) checkGiven(`scenarios.${name}.given`, sc.given);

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
  for (const n of varNames) checkReads(`vars.${n}`, owner.get(n), varAst.get(n)!);

  const order: string[] = [];
  /** Pour chaque variable de `order` : le bloc simultané auquel elle appartient, ou -1. */
  const blockOfVar: number[] = [];
  const blocks: string[][] = [];
  if (!spec.simultaneous) {
    const state = new Map<string, "visiting" | "done">();
    const visit = (name: string, path: string[]) => {
      if (state.get(name) === "done") return;
      if (state.get(name) === "visiting") {
        const loop = [...path.slice(path.indexOf(name)), name].join(" -> ");
        throw new ModelError(`Définition circulaire : ${loop}. Pour créer une boucle, faites-la passer par un stock, ou déclarez que le modèle accepte les boucles ("simultaneous": true).`);
      }
      state.set(name, "visiting");
      for (const dep of varDeps.get(name)!) if (varDeps.has(dep)) visit(dep, [...path, name]);
      state.set(name, "done");
      order.push(name);
    };
    for (const name of varNames) visit(name, []);
    for (const _ of order) blockOfVar.push(-1);
  } else {
    // Composantes fortement connexes (Tarjan) : chaque groupe de variables qui se lisent en rond forme un
    // bloc. Une composante n'est fermée qu'après toutes celles dont elle dépend : l'ordre de fermeture
    // est donc l'ordre de calcul.
    const index = new Map<string, number>(), low = new Map<string, number>();
    const stack: string[] = [], onStack = new Set<string>();
    let counter = 0;
    const connect = (name: string) => {
      index.set(name, counter), low.set(name, counter), counter++;
      stack.push(name), onStack.add(name);
      for (const dep of varDeps.get(name)!) {
        if (!varDeps.has(dep)) continue;
        if (!index.has(dep)) connect(dep), low.set(name, Math.min(low.get(name)!, low.get(dep)!));
        else if (onStack.has(dep)) low.set(name, Math.min(low.get(name)!, index.get(dep)!));
      }
      if (low.get(name) !== index.get(name)) return;
      const members: string[] = [];
      for (let member = ""; member !== name; ) members.push((member = stack.pop()!)), onStack.delete(member);
      members.sort((a, b) => varNames.indexOf(a) - varNames.indexOf(b));
      const loops = members.length > 1 || varDeps.get(name)!.has(name);
      if (loops) {
        for (const member of members)
          if (places.get(member)!.dim)
            throw new ModelError(`vars.${member} : une grandeur détaillée par tranche ne peut pas faire partie d'une boucle (${members.join(", ")})`);
        blocks.push(members);
      }
      for (const member of members) order.push(member), blockOfVar.push(loops ? blocks.length - 1 : -1);
    };
    for (const name of varNames) if (!index.has(name)) connect(name);
  }

  const varFns = order.map((n) => {
    const place = places.get(n)!;
    const guess = spec.vars[n]!.guess;
    if (guess !== undefined) checkReads(`vars.${n}.guess`, owner.get(n), parseIn(`vars.${n}.guess`, guess));
    return { ...place, name: n, fn: compileFor(`vars.${n}`, varAst.get(n)!, place.dim),
             guess: guess === undefined ? null : compileFor(`vars.${n}.guess`, parseIn(`vars.${n}.guess`, guess), null, true) };
  });
  // Le calcul d'un pas enchaîne des unités : une variable seule, ou un bloc simultané (indices dans varFns).
  const units: (number | number[])[] = [];
  for (let k = 0; k < order.length; k++) {
    const b = blockOfVar[k]!;
    if (b < 0) units.push(k);
    else if (k === 0 || blockOfVar[k - 1] !== b) units.push(blocks[b]!.map((_, i) => k + i));
  }

  // --- stocks ---
  const stockDeltaAst = new Map(stockNames.map((n) => [n, parseIn(`stocks.${n}.delta`, spec.stocks[n]!.delta)]));
  const stockRevalAst = new Map(stockNames.filter((n) => spec.stocks[n]!.revaluation !== undefined)
    .map((n) => [n, parseIn(`stocks.${n}.revaluation`, spec.stocks[n]!.revaluation!)]));
  const stockFns = stockNames.map((n) => {
    const place = places.get(n)!;
    const stock = spec.stocks[n]!;
    if (place.dim && (stock.holder || stock.issuer))
      throw new ModelError(`stocks.${n} : un stock détenu ou dû par un secteur ne peut pas être détaillé par tranche`);
    const initAst = parseIn(`stocks.${n}.init`, stock.init);
    checkReads(`stocks.${n}.init`, owner.get(n), initAst);
    checkReads(`stocks.${n}.delta`, owner.get(n), stockDeltaAst.get(n)!);
    const revalAst = stockRevalAst.get(n);
    if (revalAst) {
      if (place.dim) throw new ModelError(`stocks.${n} : une réévaluation ne peut pas être détaillée par tranche`);
      checkReads(`stocks.${n}.revaluation`, owner.get(n), revalAst);
    }
    return {
      ...place,
      name: n,
      init: compileFor(`stocks.${n}.init`, initAst, place.dim, true),
      delta: compileFor(`stocks.${n}.delta`, stockDeltaAst.get(n)!, place.dim),
      reval: revalAst ? compileFor(`stocks.${n}.revaluation`, revalAst, null) : null,
    };
  });

  // --- flux ---
  const flows = (spec.flows ?? []).map((f, i) => {
    const ast = parseIn(`flows[${i}]`, f.value);
    if (f.module !== undefined && !groups[f.module]?.module) throw new ModelError(`flows[${i}] : module inconnu "${f.module}"`);
    checkReads(`flows[${i}]`, f.module, ast);
    return { from: f.from, to: f.to, value: compileFor(`flows[${i}]`, ast, null) };
  });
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
    const givenNow = options.given ?? spec.given;
    const ctx: Ctx = { s: new Float64Array(scalars), v: columns.map((dim) => new Float64Array(sizeOf(dim))) };

    for (const name of Object.keys(options.overrides ?? {}))
      if (!paramSet.has(name)) throw new ModelError(`Impossible de modifier "${name}" : ce n'est pas un paramètre`);
    checkEvents("Événements", options.events);
    const events = [...(options.events ?? [])].sort((a, b) => a.at - b.at);

    // Valeur de chaque paramètre au cours du temps. La plupart sont constants ;
    // les autres reçoivent une liste de changements [pas, valeur], triée.
    const timelines: { slot: number; values: Float64Array }[] = []; // nombres seuls
    const fills: { step: number; slot: number; value: number }[] = []; // paramètres détaillés
    const paramSeries: Record<string, Float64Array> = {};
    for (const name of paramNames) {
      const p = spec.params[name]!;
      const place = places.get(name)!;
      let changes = Object.entries(p.series ?? {})
        .map(([date, value]) => [stepOf(spec, Number(date)), value] as [number, number])
        .sort((a, b) => a[0] - b[0]);
      // Un changement remplace tout ce qui était prévu après lui.
      const replaceFrom = (step: number, value: number) => {
        changes = changes.filter(([at]) => at < step);
        changes.push([step, value]);
      };
      const override = options.overrides?.[name];
      if (override !== undefined) replaceFrom(p.from === undefined ? 0 : Math.max(0, stepOf(spec, p.from)), override);
      for (const e of events) if (name in e.set) replaceFrom(Math.max(0, stepOf(spec, e.at)), e.set[name]!);
      // Ce qui est daté du départ ou d'avant donne la valeur de départ.
      let start: number | undefined;
      while (changes.length && changes[0]![0] <= 0) start = changes.shift()![1];

      if (!place.dim) {
        start ??= typeof p.value === "number" ? p.value : changes[0]?.[1];
        if (start === undefined) throw new ModelError(`params.${name} : il manque "value"`);
        ctx.s[place.slot] = start;
        if (!changes.length) continue;
        const values = (paramSeries[name] = new Float64Array(steps));
        let at = 0, current = start;
        for (const [next, value] of [...changes, [Infinity, NaN] as [number, number]]) {
          const linear = p.between === "linear" && Number.isFinite(next);
          for (let t = at; t < Math.min(next, steps); t++) values[t] = linear ? current + ((value - current) * (t - at)) / (next - at) : current;
          at = next;
          current = value;
        }
        timelines.push({ slot: place.slot, values });
      } else {
        if (start !== undefined) ctx.v[place.slot]!.fill(start);
        else if (p.values) {
          if (p.values.length !== sizeOf(place.dim))
            throw new ModelError(`params.${name} : ${p.values.length} valeurs pour ${sizeOf(place.dim)} tranches de "${place.dim}"`);
          ctx.v[place.slot]!.set(p.values);
        } else if (typeof p.value === "number") ctx.v[place.slot]!.fill(p.value);
        else throw new ModelError(`params.${name} : il manque "values" (une valeur par tranche) ou "value"`);
        // Sur un paramètre détaillé, un changement daté s'applique à toutes les tranches.
        for (const [step, value] of changes) fills.push({ step, slot: place.slot, value });
      }
    }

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

    // --- grandeurs données ---
    checkGiven("given", givenNow);
    const formula: Record<string, Float64Array> = {};
    const fed = new Map<string, { seen: Float64Array; made: Float64Array }>();
    for (const name of givenNow ?? []) {
      const seen = new Float64Array(steps).fill(NaN);
      for (const [date, value] of Object.entries((spec.vars[name] ?? spec.stocks[name])!.observed!)) {
        const step = stepOf(spec, Number(date));
        if (Number.isInteger(step) && step >= 0 && step < steps) seen[step] = value;
      }
      fed.set(name, { seen, made: (formula[name] = new Float64Array(steps)) });
    }
    const fedVars = varFns.map((v) => fed.get(v.name));
    const fedStocks = stockFns.map((s) => fed.get(s.name));

    /**
     * Résout un bloc simultané au pas `t` : cherche les valeurs x telles que chaque formule du bloc,
     * nourrie de x, rende sa propre grandeur (f(x) − x = 0). Méthode de Newton : on mesure comment
     * l'écart réagit à chaque inconnue (dérivées par petites variations), on en déduit le pas à faire,
     * et on le raccourcit tant qu'il n'améliore pas l'écart — les formules ont des coudes (max, min)
     * où un pas entier ferait osciller. On part de la solution du pas précédent, encore en place.
     * Une grandeur donnée et observée à ce pas n'est pas une inconnue : elle coupe la boucle.
     */
    const solve = (members: number[], t: number) => {
      const names = () => members.map((k) => varFns[k]!.name);
      if (t === 0) for (const k of members) ctx.s[varFns[k]!.slot] = varFns[k]!.guess ? varFns[k]!.guess!(ctx, 0) : 0;
      const free: number[] = [];
      for (const k of members) {
        const seen = fedVars[k]?.seen[t];
        if (seen === undefined || Number.isNaN(seen)) free.push(k);
        else ctx.s[varFns[k]!.slot] = seen;
      }
      const n = free.length;
      const slots = free.map((k) => varFns[k]!.slot);
      const x = new Float64Array(n), gap = new Float64Array(n), moved = new Float64Array(n), trial = new Float64Array(n);
      const jac = new Float64Array(n * n), dx = new Float64Array(n);
      /**
       * Écarts f(x) − x pour les valeurs en place. Rend le plus grand, rapporté à la taille de la grandeur
       * (c'est lui qui dit si le bloc est résolu), et range dans `norm` la somme de leurs carrés (c'est elle
       * qui dit si un pas améliore : le plus grand écart seul peut stagner quand l'ensemble progresse).
       */
      let norm = 0;
      // L'échelle de chaque grandeur est fixée au départ de la recherche : rapporté à la valeur courante, un écart
      // fondrait à mesure qu'une recherche diverge, et la divergence passerait pour une convergence.
      const scale = new Float64Array(n);
      const gaps = (into: Float64Array) => {
        let worst = 0;
        norm = 0;
        for (let i = 0; i < n; i++) {
          const here = ctx.s[slots[i]!]!;
          into[i] = varFns[free[i]!]!.fn(ctx, 0) - here;
          const size = Math.abs(into[i]!) / scale[i]!;
          norm += size * size;
          if (!(size <= worst)) worst = size; // un écart qui n'est pas un nombre l'emporte
        }
        return worst;
      };
      /** Un passage dans l'ordre : chaque inconnue prend ce que rend sa formule, nourrie des valeurs déjà mises à jour. */
      const sweep = () => {
        for (const k of free) ctx.s[varFns[k]!.slot] = varFns[k]!.fn(ctx, 0);
      };
      // Au premier pas, rien ne dit d'où partir : quelques passages dans l'ordre rapprochent les inconnues de la
      // solution (dans un circuit économique, chaque tour de la boucle ajoute moins que le précédent), puis
      // Newton finit le travail.
      if (t === 0)
        for (let k = 0; k < 50; k++) {
          sweep();
          if (!free.every((f) => Number.isFinite(ctx.s[varFns[f]!.slot]!)))
            throw new SolverError(names(), t, `une formule ne rend pas un nombre depuis la valeur de départ. Donnez une valeur de départ ("guess") aux grandeurs de la boucle.`);
        }
      for (let i = 0; i < n; i++) x[i] = ctx.s[slots[i]!]!;
      for (let i = 0; i < n; i++) scale[i] = Math.max(1, Math.abs(x[i]!), Math.abs(varFns[free[i]!]!.fn(ctx, 0)));
      let worst = gaps(gap), current = norm;
      for (let iteration = 0; n > 0 && !(worst <= SOLVER_TOLERANCE); iteration++) {
        if (!Number.isFinite(worst))
          throw new SolverError(names(), t, t === 0
            ? `une formule ne rend pas un nombre depuis la valeur de départ. Donnez une valeur de départ ("guess") aux grandeurs de la boucle.`
            : "une formule ne rend plus un nombre.");
        if (iteration >= SOLVER_ITERATIONS) throw new SolverError(names(), t, `la recherche ne converge pas (écart restant ${worst.toExponential(1)}).`);
        // Dérivées de l'écart par rapport à chaque inconnue.
        for (let j = 0; j < n; j++) {
          const h = 1e-7 * Math.max(1, Math.abs(x[j]!));
          ctx.s[slots[j]!] = x[j]! + h;
          gaps(moved);
          ctx.s[slots[j]!] = x[j]!;
          for (let i = 0; i < n; i++) jac[i * n + j] = (moved[i]! - gap[i]!) / h;
        }
        // Pas de Newton : résoudre jac · dx = −écart (élimination de Gauss avec pivot).
        let singular = false;
        for (let i = 0; i < n; i++) dx[i] = -gap[i]!;
        for (let c = 0; c < n && !singular; c++) {
          let pivot = c;
          for (let r = c + 1; r < n; r++) if (Math.abs(jac[r * n + c]!) > Math.abs(jac[pivot * n + c]!)) pivot = r;
          if (!(Math.abs(jac[pivot * n + c]!) > 1e-300)) { singular = true; break; }
          if (pivot !== c) {
            for (let j = 0; j < n; j++) [jac[c * n + j], jac[pivot * n + j]] = [jac[pivot * n + j]!, jac[c * n + j]!];
            [dx[c], dx[pivot]] = [dx[pivot]!, dx[c]!];
          }
          for (let r = c + 1; r < n; r++) {
            const f = jac[r * n + c]! / jac[c * n + c]!;
            if (f === 0) continue;
            for (let j = c; j < n; j++) jac[r * n + j] = jac[r * n + j]! - f * jac[c * n + j]!;
            dx[r] = dx[r]! - f * dx[c]!;
          }
        }
        if (!singular)
          for (let r = n - 1; r >= 0; r--) {
            let sum = dx[r]!;
            for (let j = r + 1; j < n; j++) sum -= jac[r * n + j]! * dx[j]!;
            dx[r] = sum / jac[r * n + r]!;
          }
        // On raccourcit le pas tant qu'il n'améliore pas l'écart d'ensemble.
        const tryDirection = () => {
          let step = 1;
          for (let halvings = 0; halvings < 30; halvings++, step /= 2) {
            for (let i = 0; i < n; i++) ctx.s[slots[i]!] = x[i]! + step * dx[i]!;
            const w = gaps(trial);
            if (norm < current) return w;
          }
          return NaN;
        };
        let next = singular ? NaN : tryDirection();
        // Sur un coude (max, min), la direction de Newton peut ne mener nulle part : on essaie alors le pas le plus
        // simple, celui qui donne à chaque grandeur ce que rend sa formule (x ← f(x)), raccourci au besoin.
        if (Number.isNaN(next)) {
          dx.set(gap);
          next = tryDirection();
        }
        // Dernier recours : quelques passages dans l'ordre, gardés s'ils améliorent l'écart d'ensemble.
        if (Number.isNaN(next)) {
          for (let k = 0; k < 20; k++) sweep();
          const w = gaps(trial);
          if (norm < current) next = w;
        }
        if (Number.isNaN(next)) {
          for (let i = 0; i < n; i++) ctx.s[slots[i]!] = x[i]!;
          if (worst <= SOLVER_FLOOR) break; // on bute sur la précision des nombres : c'est résolu
          throw new SolverError(names(), t, singular
            ? "les formules ne déterminent pas une solution unique."
            : `la recherche n'avance plus (écart restant ${worst.toExponential(1)}).`);
        }
        for (let i = 0; i < n; i++) x[i] = ctx.s[slots[i]!]!;
        gap.set(trial);
        worst = next;
        current = norm;
      }
      // Dernier passage dans l'ordre : chaque grandeur prend exactement ce que rend sa formule, pour que
      // les identités comptables tombent juste ; une grandeur donnée garde trace de ce que la sienne rend.
      for (const k of members) {
        const v = varFns[k]!, made = v.fn(ctx, 0);
        const given = fedVars[k];
        if (given) given.made[t] = made;
        if (!given || Number.isNaN(given.seen[t]!)) ctx.s[v.slot] = made;
      }
    };

    const net = new Map<string, number>();
    const gross = new Map<string, number>();
    const scalarDeltas = new Float64Array(stockFns.length);
    const revalNow = new Float64Array(stockFns.length);
    const revaluations: Record<string, Float64Array> = {};
    for (const s of stockFns) if (s.reval) revaluations[s.name] = new Float64Array(steps);
    const columnDeltas = stockFns.map((s) => (s.dim ? new Float64Array(sizeOf(s.dim)) : null));

    for (let t = 0; t < steps; t++) {
      ctx.s[0] = t;
      for (const p of timelines) ctx.s[p.slot] = p.values[t]!;
      for (const f of fills) if (f.step === t) ctx.v[f.slot]!.fill(f.value);
      // Un stock donné arrive tel que l'année précédente l'a laissé : c'est ce que sa formule prédisait.
      for (let k = 0; k < stockFns.length; k++) {
        const given = fedStocks[k];
        if (!given) continue;
        given.made[t] = ctx.s[stockFns[k]!.slot]!;
        if (!Number.isNaN(given.seen[t]!)) ctx.s[stockFns[k]!.slot] = given.seen[t]!;
      }
      for (const unit of units) {
        if (typeof unit !== "number") {
          solve(unit, t);
          continue;
        }
        const k = unit;
        const v = varFns[k]!;
        if (!v.dim) ctx.s[v.slot] = v.fn(ctx, 0);
        else for (let i = 0, col = ctx.v[v.slot]!; i < col.length; i++) col[i] = v.fn(ctx, i);
        // Une variable donnée garde trace de ce que sa formule a rendu, puis cède la place à l'observé :
        // tout ce qui est calculé après elle lit la valeur observée.
        const given = fedVars[k];
        if (given) {
          given.made[t] = ctx.s[v.slot]!;
          if (!Number.isNaN(given.seen[t]!)) ctx.s[v.slot] = given.seen[t]!;
        }
      }

      // Euler simultané : toutes les variations sont calculées avant de toucher aux stocks.
      for (let k = 0; k < stockFns.length; k++) {
        const s = stockFns[k]!;
        const out = columnDeltas[k];
        if (!out) scalarDeltas[k] = s.delta(ctx, 0);
        else for (let i = 0; i < out.length; i++) out[i] = s.delta(ctx, i);
        if (s.reval) revaluations[s.name]![t] = revalNow[k] = s.reval(ctx, 0);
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
        if (!out) ctx.s[s.slot] = ctx.s[s.slot]! + scalarDeltas[k]! + (s.reval ? revalNow[k]! : 0);
        else for (let i = 0, col = ctx.v[s.slot]!; i < out.length; i++) col[i] = col[i]! + out[i]!;
      }
    }
    return { steps, series, groups, params: paramSeries, formula, revaluations };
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
    for (const [to, ast] of stockRevalAst)
      for (const from of dependencies(ast)) if (from !== TIME && from !== to && !dependencies(stockDeltaAst.get(to)!).has(from))
        edges.push({ from, to, kind: "changes" });
    return { nodes, edges };
  }

  return { spec, order, blocks, sectors, run, graph };
}
