// Équation des prix, validation croisée sur les onze cas (2026-11-29, régime 2 de la règle d'adoption).
//
// PROTOCOLE, ÉCRIT AVANT TOUT PASSAGE.
// Diagnostic commun aux cas (Japon, Tchéquie, Hongrie, Suède, Espagne) : les anticipations ne
// suivent pas un changement de régime — la mémoire de 12 ans garde vivante la hausse des prix
// d'avant le départ. Famille candidate, une seule : des anticipations qui suivent plus vite ce
// que les prix viennent de faire. Deux réglages, grille fermée :
//   - inflation_memory ∈ {2, 3, 6, 12} (12 = en place) ;
//   - price_surprise p ∈ {0, 0.3, 0.5} (0 = en place) : la part de la hausse de l'an passé — celle
//     que la formule a faite, pas l'observée — dans le terme d'attente :
//     hausse = (1 − w) × ((1 − p) × attente + p × hausse de l'an passé + tension × écart de production)
//              + w × prix étrangers (avec le retard d'un an en place).
// Critère par cas : le pire écart cumulé du niveau des prix, en valeur absolue, la formule jugée
// seule (écart de production et prix étrangers observés, l'attente nourrie des hausses qu'elle fait).
// Validation croisée : pour chaque cas k, le point de grille qui minimise la somme du critère sur
// les dix autres est choisi SANS voir k, puis jugé sur k. Adoption si, sur les onze jugements :
// (1) la somme des pires écarts retenus baisse, et (2) au moins six cas s'améliorent de plus de
// 0,3 point. La valeur inscrite, si adoption : le point qui minimise la somme sur les onze cas.
//     cd engine && node ../tools/price_cv.ts
//
// PREMIÈRE FAMILLE : REFUSÉE (2026-11-29, 17 h). Somme 137,9 → 141,9 (condition 1), 6 cas
// améliorés mais la Hongrie passe de 14,9 à 23,6 : suivre plus vite ses propres hausses, c'est
// aussi suivre plus vite sa propre erreur là où elle est structurelle. Les plis n'ont jamais
// choisi une mémoire plus courte.
// SECONDE FAMILLE, DÉCLARÉE AVANT TOUT PASSAGE : les grandes surprises ré-ancrent. La mémoire
// reste celle en place (12 ans) tant que la formule se trompe peu sur elle-même ; quand l'écart
// entre la hausse qu'elle vient de faire et son attente dépasse un seuil, l'attente rejoint la
// hausse faite à une mémoire courte. Grille fermée : mémoire rapide ∈ {2, 3} × seuil ∈ {1,5 %,
// 2,5 %} par an, plus le point en place (jamais de ré-ancrage). Même critère, même rotation,
// mêmes conditions d'adoption. Elle ne touche pas aux cas où la formule suit son attente de
// près (Hongrie, Tchéquie) : c'est ce qui la distingue de la première.
import { loadModel } from "../engine/src/load.ts";
import { compileModel } from "../engine/src/engine.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
type G = { memory: number; p: number; fast?: number; threshold?: number };
const GRID: G[] = [];
if (process.env.FAMILY === "2") {
  GRID.push({ memory: 12, p: 0 });   // en place
  for (const fast of [2, 3]) for (const threshold of [0.015, 0.025]) GRID.push({ memory: 12, p: 0, fast, threshold });
} else {
  for (const memory of [2, 3, 6, 12]) for (const p of [0, 0.3, 0.5]) GRID.push({ memory, p });
}
const IN_PLACE = GRID.findIndex((g) => g.memory === 12 && g.p === 0 && !g.fast);

// Le critère de chaque cas pour chaque point de grille.
const worst: number[][] = [];   // worst[caseIdx][gridIdx]
const yearly: number[][] = [];
for (const name of CASES) {
  const spec = loadModel(new URL(`../models/${name}_offre.json`, import.meta.url));
  const sc = spec.scenarios!.cadre!;
  const r = compileModel(spec).run({ steps: spec.view!.steps!, events: sc.events, given: sc.given });
  const s = r.series, obs = s["activite.inflation"]!, gap = s["activite.output_gap"]!;
  const p_ = (id: string) => spec.params[`activite.${id}`]!.value!;
  const pm = (t: number) => (t >= 0 ? r.params["import_price_growth"]![t]! : p_("last_import_price_growth_0"));
  const w = p_("import_price_weight"), lag = p_("import_price_lag"), tension = p_("price_tension");
  const n = Object.keys(spec.vars["activite.inflation"]!.observed!).length;
  const rowW: number[] = [], rowY: number[] = [];
  for (const g of GRID) {
    let expected = p_("expected_inflation_0"), lastMade = p_("expected_inflation_0"), level = 0, w0 = 0;
    const gaps: number[] = [];
    for (let t = 0; t < n; t++) {
      const made = (1 - w) * ((1 - g.p) * expected + g.p * lastMade + tension * gap[t]!)
                 + w * ((1 - lag) * pm(t) + lag * pm(t - 1));
      gaps.push(Math.abs(100 * (made - obs[t]!)));
      level += Math.log((1 + made) / (1 + obs[t]!));
      if (Math.abs(level) > Math.abs(w0)) w0 = level;
      const speed = g.fast !== undefined && Math.abs(made - expected) > g.threshold! ? g.fast : g.memory;
      expected += (made - expected) / speed;
      lastMade = made;
    }
    rowW.push(Math.abs(100 * w0));
    rowY.push(gaps.reduce((a, b) => a + b, 0) / gaps.length);
  }
  worst.push(rowW); yearly.push(rowY);
}

// Validation croisée : choisir sans le cas k, juger sur k.
const sumOver = (idx: number[], g: number) => idx.reduce((a, k) => a + worst[k]![g]!, 0);
const all = CASES.map((_, i) => i);
console.log("cas".padEnd(16) + "en place  retenu    point choisi (sans ce cas)");
let sumHeld = 0, sumBase = 0, better = 0, worse = 0;
const foldWinners: number[] = [];
for (const k of all) {
  const train = all.filter((i) => i !== k);
  let best = 0;
  for (let g = 1; g < GRID.length; g++) if (sumOver(train, g) < sumOver(train, best)) best = g;
  foldWinners.push(best);
  const held = worst[k]![best]!, base = worst[k]![IN_PLACE]!;
  sumHeld += held; sumBase += base;
  if (held < base - 0.3) better++;
  if (held > base + 0.3) worse++;
  console.log(CASES[k]!.padEnd(16) + base.toFixed(1).padStart(7) + held.toFixed(1).padStart(9)
    + `    ${label(GRID[best]!)}`);
}
console.log(`\nSomme des pires écarts : ${sumBase.toFixed(1)} en place → ${sumHeld.toFixed(1)} retenus ; ` +
  `${better} cas améliorés de plus de 0,3, ${worse} dégradés d'autant (sur ${all.length}).`);
const c1 = sumHeld < sumBase, c2 = better >= 6;
console.log(`Condition 1 (somme en baisse) : ${c1 ? "PASSE" : "ÉCHOUE"} ; condition 2 (≥ 6 améliorés) : ${c2 ? "PASSE" : "ÉCHOUE"}.`);

// La valeur à inscrire si adoption : choisie sur les onze cas, mécaniquement.
let final = 0;
for (let g = 1; g < GRID.length; g++) if (sumOver(all, g) < sumOver(all, final)) final = g;
console.log(`\nPoint minimisant la somme sur les onze cas : ${label(GRID[final]!)}` +
  ` (somme ${sumOver(all, final).toFixed(1)} contre ${sumOver(all, IN_PLACE).toFixed(1)} en place).`);
console.log("Stabilité des plis : " + foldWinners.map((g) => label(GRID[g]!)).join(" | "));
function label(g: G) { return g.fast !== undefined ? `ré-ancrage ${g.fast} ans au-delà de ${100 * g.threshold!} %` : `mémoire ${g.memory}, surprise ${g.p}`; }
console.log("\nDétail par cas, pire écart (%) puis erreur annuelle (points), au point retenu sur les onze :");
for (const k of all)
  console.log("  " + CASES[k]!.padEnd(16) + worst[k]![IN_PLACE]!.toFixed(1).padStart(6) + " → " + worst[k]![final]!.toFixed(1).padStart(6)
    + "   " + yearly[k]![IN_PLACE]!.toFixed(2).padStart(5) + " → " + yearly[k]![final]!.toFixed(2).padStart(5));
