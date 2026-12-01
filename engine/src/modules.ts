/**
 * Modules : des blocs fermés qu'un modèle assemble.
 *
 * Un bloc est un petit modèle qui ne voit que lui-même. Ses notions sont
 * privées ; il déclare ce dont il a besoin (`inputs`) et ce qu'il accepte de
 * laisser lire (`outputs`). Un modèle liste des modules, chacun fait d'un bloc,
 * et branche leurs entrées. Le câblage reste celui des formules : brancher une
 * entrée, c'est dire quel nom elle désigne.
 *
 * Avant le calcul, l'assemblage est « aplati » : chaque notion d'un module prend
 * le nom `module.notion`, et l'on obtient un modèle ordinaire, où chaque module
 * est un groupe qui garde la liste de ses sorties. Le moteur ne connaît que ce
 * modèle aplati.
 */
import { ModelError, type ModelSpec } from "./engine.ts";
import { dependencies, parse } from "./expr.ts";

/** Un bloc réutilisable. Ses formules n'emploient que ses propres noms et ceux de ses entrées. */
export interface BlockSpec {
  name: string;
  label: string;
  doc?: string;
  /** Indicateur à montrer sur la boîte repliée du module. */
  headline?: string;
  /** Ce que le bloc lit à l'extérieur : un nom, et ce qu'il représente. */
  inputs?: Record<string, { doc?: string }>;
  /** Celles de ses notions que les autres modules peuvent lire. */
  outputs?: string[];
  params?: ModelSpec["params"];
  stocks?: ModelSpec["stocks"];
  vars?: ModelSpec["vars"];
  /** Flux d'argent que le bloc calcule ; les secteurs sont ceux du modèle. */
  flows?: ModelSpec["flows"];
}

/** L'emploi d'un bloc dans un modèle : quel bloc, et sur quoi brancher ses entrées. */
export interface ModuleUse {
  use: string;
  label?: string;
  /**
   * Pour chaque entrée, le nom qu'elle désigne : `module.sortie`, ou une notion
   * du modèle lui-même. Une entrée non citée se branche sur la notion du modèle
   * qui porte le même nom (les conditions générales : inflation, démographie).
   */
  inputs?: Record<string, string>;
  /**
   * Retouches apportées aux notions du bloc pour cet emploi : une autre valeur
   * de départ, une série datée, un libellé, des valeurs observées. Un nombre
   * seul remplace la valeur d'un paramètre. C'est ce qui permet de réutiliser
   * un même bloc avec un autre calage (la France de 2010, celle de 2025).
   * Les formules ne se retouchent pas ici : une autre formule, c'est un autre bloc.
   */
  with?: Record<string, number | Record<string, unknown>>;
}

const NAME = /[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*/g;

/** Aplatit un modèle fait de modules ; rend tel quel un modèle qui n'en a pas. */
export function flatten(spec: ModelSpec, library: Record<string, BlockSpec>): ModelSpec {
  if (!spec.modules) return spec;
  const { modules, ...rest } = spec;
  const out: ModelSpec = {
    ...rest,
    params: { ...spec.params },
    stocks: { ...spec.stocks },
    vars: { ...spec.vars },
    flows: [...(spec.flows ?? [])],
    groups: { ...spec.groups },
  };
  const top = new Set([...Object.keys(spec.params), ...Object.keys(spec.stocks), ...Object.keys(spec.vars)]);
  const blockOf = (m: string) => {
    const block = library[modules[m]!.use];
    if (!block) throw new ModelError(`modules.${m} : bloc introuvable "${modules[m]!.use}"`);
    return block;
  };

  for (const [m, use] of Object.entries(modules)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(m)) throw new ModelError(`modules.${m} : un nom de module s'écrit sans point ni espace`);
    if (out.groups![m]) throw new ModelError(`modules.${m} : un groupe porte déjà ce nom`);
    const block = blockOf(m);
    const locals = [...Object.keys(block.params ?? {}), ...Object.keys(block.stocks ?? {}), ...Object.keys(block.vars ?? {})];
    const names = new Map(locals.map((n) => [n, `${m}.${n}`]));

    // Branchement des entrées.
    for (const input of Object.keys(use.inputs ?? {}))
      if (!block.inputs?.[input]) throw new ModelError(`modules.${m} : le bloc "${block.name}" n'a pas d'entrée "${input}"`);
    for (const input of Object.keys(block.inputs ?? {})) {
      if (names.has(input)) throw new ModelError(`Bloc "${block.name}" : "${input}" est à la fois une entrée et une notion du bloc`);
      const source = use.inputs?.[input] ?? (top.has(input) ? input : undefined);
      if (source === undefined)
        throw new ModelError(`modules.${m} : l'entrée "${input}" n'est branchée sur rien. Indiquez sa source dans "inputs", ou déclarez une notion "${input}" dans le modèle.`);
      const [owner, notion, ...extra] = source.split(".");
      if (notion === undefined) {
        if (!top.has(source)) throw new ModelError(`modules.${m} : l'entrée "${input}" est branchée sur "${source}", qui n'existe pas dans le modèle`);
      } else {
        if (extra.length || !modules[owner!]) throw new ModelError(`modules.${m} : l'entrée "${input}" est branchée sur "${source}", qui ne désigne pas la sortie d'un module`);
        if (!blockOf(owner!).outputs?.includes(notion))
          throw new ModelError(`modules.${m} : l'entrée "${input}" est branchée sur "${source}", qui n'est pas une sortie du module "${owner}"`);
      }
      names.set(input, source);
    }

    /** Réécrit une formule du bloc avec les noms du modèle aplati, et refuse ce que le bloc n'a pas le droit de lire. */
    const rewrite = (where: string, formula: string): string => {
      let read: Set<string>;
      try {
        read = dependencies(parse(formula));
      } catch (e) {
        throw new ModelError(`Bloc "${block.name}", ${where} : ${(e as Error).message}`);
      }
      for (const name of read)
        if (name !== "t" && !names.has(name))
          throw new ModelError(`Bloc "${block.name}", ${where} : "${name}" n'est ni une notion du bloc ni une de ses entrées. Un bloc ne lit l'extérieur que par ses entrées ("inputs").`);
      return formula.replace(NAME, (name) => names.get(name) ?? name);
    };

    // Retouches propres à cet emploi du bloc.
    const patch = (n: string): Record<string, unknown> => {
      const change = use.with?.[n];
      if (change === undefined) return {};
      if (typeof change === "number") {
        if (!block.params?.[n]) throw new ModelError(`modules.${m}.with : "${n}" n'est pas un paramètre du bloc, un nombre seul ne peut pas le retoucher`);
        return { value: change };
      }
      for (const field of ["expr", "guess", "init", "delta", "revaluation", "over", "group"])
        if (field in change) throw new ModelError(`modules.${m}.with : "${n}.${field}" ne se retouche pas ici (une autre formule, c'est un autre bloc)`);
      return change;
    };
    for (const n of Object.keys(use.with ?? {}))
      if (!locals.includes(n)) throw new ModelError(`modules.${m}.with : le bloc "${block.name}" n'a pas de notion "${n}"`);

    for (const [n, p] of Object.entries(block.params ?? {})) out.params[`${m}.${n}`] = { ...p, ...patch(n), group: m };
    for (const [n, s] of Object.entries(block.stocks ?? {}))
      out.stocks[`${m}.${n}`] = { ...s, ...patch(n), group: m, init: rewrite(`stocks.${n}.init`, s.init), delta: rewrite(`stocks.${n}.delta`, s.delta),
        ...(s.revaluation !== undefined ? { revaluation: rewrite(`stocks.${n}.revaluation`, s.revaluation) } : {}) };
    for (const [n, v] of Object.entries(block.vars ?? {})) out.vars[`${m}.${n}`] = { ...v, ...patch(n), group: m, expr: rewrite(`vars.${n}`, v.expr),
      ...(v.guess !== undefined ? { guess: rewrite(`vars.${n}.guess`, v.guess) } : {}) };
    (block.flows ?? []).forEach((f, i) => out.flows!.push({ ...f, value: rewrite(`flows[${i}]`, f.value), module: m }));

    for (const output of block.outputs ?? [])
      if (!locals.includes(output)) throw new ModelError(`Bloc "${block.name}" : la sortie "${output}" n'est pas une de ses notions`);
    if (block.headline !== undefined && !locals.includes(block.headline))
      throw new ModelError(`Bloc "${block.name}" : l'indicateur "${block.headline}" n'est pas une de ses notions`);
    out.groups![m] = {
      label: use.label ?? block.label,
      ...(block.doc ? { doc: block.doc } : {}),
      ...(block.headline ? { headline: `${m}.${block.headline}` } : {}),
      module: true,
      outputs: (block.outputs ?? []).map((n) => `${m}.${n}`),
    };
  }
  reword(out);
  return out;
}

/**
 * Les blocs sont écrits pour un pays et une monnaie. Un modèle qui les emploie ailleurs donne dans
 * `view.wording` les tournures à remplacer (« en France » → « en Suède », « € » → « kr ») : elles sont
 * appliquées aux textes que lit une personne (nom, explication, unité), jamais aux formules.
 */
function reword(spec: ModelSpec): void {
  const wording = Object.entries(spec.view?.wording ?? {}).sort((a, b) => b[0].length - a[0].length);
  if (!wording.length) return;
  const say = (text: string) => wording.reduce((t, [from, to]) => t.split(from).join(to), text);
  const nodes: object[] = [...Object.values(spec.params), ...Object.values(spec.stocks), ...Object.values(spec.vars), ...(spec.flows ?? []), ...Object.values(spec.groups ?? {})];
  for (const node of nodes) {
    const n = node as Record<string, unknown>;
    for (const field of ["label", "doc", "unit", "headline"]) if (typeof n[field] === "string") n[field] = say(n[field] as string);
  }
}

