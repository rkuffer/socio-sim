/**
 * Donné ou calculé ? Dans un modèle bouclé presque tout dépend de presque tout,
 * si bien que la structure seule ne répond pas. On répond donc par l'expérience :
 * on refait la simulation en décalant toutes les croyances du modèle, et l'on
 * regarde quelles courbes n'ont pas bougé. Celles-là ne font que restituer ce
 * qu'on a fourni au modèle : conditions datées, décisions, point de départ.
 *
 * Une croyance est un paramètre que les formules lisent, qui n'est pas une
 * décision (`policy`) et qui ne reçoit pas de valeurs datées. Les paramètres lus
 * seulement à l'initialisation des stocks sont le point de départ, pas une croyance.
 */
import { compileModel, type EventSpec, type ModelSpec } from "./engine.ts";

/** `given_now` : donné tant qu'une croyance aujourd'hui réglée à zéro le reste. */
export type Origin = "given" | "given_now" | "computed";

export interface Provenance {
  origin: Record<string, Origin>;
  /** Les paramètres qui reçoivent des valeurs datées : les conditions fournies. */
  fed: string[];
  /** Les paramètres décalés pour l'expérience. */
  beliefs: string[];
  /** Pour une grandeur calculée : les données dont elle hérite, des plus proches aux plus lointaines. */
  leansOn(id: string, depth?: number): string[];
  /** Pour une grandeur `given_now` : les croyances à zéro qui la feraient réagir. */
  dormant(id: string): string[];
}

export interface ProvenanceOptions {
  steps: number;
  overrides?: Record<string, number>;
  events?: EventSpec[];
  /** Les grandeurs déclarées données dans le scénario : elles le sont, sans expérience. */
  given?: string[];
}

const SHIFT = 0.9; // les croyances non nulles sont réduites de 10 %
const WAKE = 0.05; // les croyances nulles sont réveillées à 0,05

export function provenance(spec: ModelSpec, options: ProvenanceOptions): Provenance {
  const base = compileModel(spec);
  const { edges } = base.graph();
  const read = new Set(edges.map((e) => e.from));
  const dated = new Set<string>();
  for (const [id, p] of Object.entries(spec.params)) if (Object.keys(p.series ?? {}).length) dated.add(id);
  for (const event of options.events ?? []) for (const id of Object.keys(event.set)) dated.add(id);
  const beliefs = Object.keys(spec.params).filter((id) => read.has(id) && !dated.has(id) && spec.params[id]!.status !== "policy");
  const valueOf = (id: string) => options.overrides?.[id] ?? spec.params[id]!.value;
  const isZero = (id: string) => {
    const p = spec.params[id]!;
    return p.over && options.overrides?.[id] === undefined ? (p.values ?? []).every((v) => v === 0) : valueOf(id) === 0;
  };

  /** Simule avec les croyances décalées ; `wake` réveille aussi celles qui valent zéro. */
  const shifted = (wake: boolean) => {
    const copy = JSON.parse(JSON.stringify(spec)) as ModelSpec;
    const overrides = { ...options.overrides };
    for (const id of beliefs) {
      const p = copy.params[id]!;
      const move = (v: number) => (v === 0 ? (wake ? WAKE : 0) : v * SHIFT);
      if (overrides[id] !== undefined) overrides[id] = move(overrides[id]!);
      else if (p.values) p.values = p.values.map(move);
      else if (p.value !== undefined) p.value = move(p.value);
    }
    try {
      return compileModel(copy).run({ steps: options.steps, overrides, events: options.events, given: options.given }).series;
    } catch {
      return null; // un réglage décalé peut rendre le modèle insoluble : on ne conclut alors rien
    }
  };
  const reference = base.run({ steps: options.steps, overrides: options.overrides, events: options.events, given: options.given }).series;
  const moved = (other: Record<string, Float64Array> | null, id: string) => {
    if (!other) return true;
    const a = reference[id]!, b = other[id]!;
    for (let t = 0; t < a.length; t++) if (Math.abs(a[t]! - b[t]!) > 1e-9 * Math.max(1, Math.abs(a[t]!))) return true;
    return false;
  };
  const tilted = beliefs.length ? shifted(false) : null;
  const woken = beliefs.some(isZero) ? shifted(true) : tilted;
  const origin: Record<string, Origin> = {};
  for (const id of Object.keys(reference))
    origin[id] = !beliefs.length || moved(tilted, id) ? "computed" : moved(woken, id) ? "given_now" : "given";
  for (const id of options.given ?? []) origin[id] = "given";

  const parents = new Map<string, string[]>();
  for (const e of edges) parents.set(e.to, [...(parents.get(e.to) ?? []), e.from]);
  /** Remonte les formules depuis `id`, sans traverser `stop`, et rend ce que `keep` retient, par distance. */
  const climb = (id: string, depth: number, stop: (n: string) => boolean, keep: (n: string) => boolean) => {
    const seen = new Set([id]), found: string[] = [];
    let front = [id];
    for (let d = 0; d < depth && front.length; d++) {
      const next: string[] = [];
      for (const n of front)
        for (const p of parents.get(n) ?? []) {
          if (seen.has(p)) continue;
          seen.add(p);
          if (keep(p)) found.push(p);
          if (!stop(p)) next.push(p);
        }
      front = next;
    }
    return found;
  };
  const isGiven = (n: string) => origin[n] === "given" || origin[n] === "given_now";
  return {
    origin, fed: [...dated], beliefs,
    leansOn: (id, depth = 2) => climb(id, depth, (n) => isGiven(n) || n in spec.params, (n) => isGiven(n) || dated.has(n)),
    // On réveille une à une les croyances nulles dont la grandeur dépend, pour ne garder que celles qui la font bouger.
    dormant: (id) => climb(id, Infinity, () => false, (n) => beliefs.includes(n) && isZero(n)).filter((belief) => {
      const overrides = { ...options.overrides, [belief]: WAKE };
      try {
        return moved(base.run({ steps: options.steps, overrides, events: options.events, given: options.given }).series, id);
      } catch {
        return false;
      }
    }),
  };
}
