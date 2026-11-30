// Essai : boucle prix-salaires fondée sur les coûts, d'après Mésange (2026-11-30).
//     cd engine && node ../tools/price_wage_trial.ts
//
// Postulat unique, valeurs posées AVANT le premier passage (règle d'adoption, cas 1 : une seule
// variante, aucune valeur choisie sur nos données ; jugée sur les onze cas, sans cas neuf).
// Tout est en logarithmes, annuel ; p = déflateur du PIB, w = rémunération par salarié (D1 par
// emploi, cotisations employeurs comprises), q = PIB en volume par emploi, pm = prix importés,
// pc = prix à la consommation = p + m·(pm − p), m = poids des importations du modèle.
//
//  Salaires (homogénéité dynamique : l'indexation somme à 1 en deux ans, comme Mésange où
//  l'élasticité aux prix vaut 0,59 à un an et 1 à deux ans) :
//    w_t = w_{t−1} + 0,6·Δpc_t + 0,4·Δpc_{t−1} + g
//          + λw·( q_t + c_w − β·(u_t − u_ref) − (w_{t−1} − pc_{t−1}) )
//    g = la croissance tendancielle de la productivité du modèle ; λw = 0,3 (Mésange : un point de
//    chômage coûte 0,6 % de salaire à un an, 1,1 à deux, 1,8 à cinq, 2 à long terme) ; β = 2
//    (2 % par point) ; u_ref = le chômage de référence du modèle ; c_w tel que le salaire réel du
//    départ soit sur sa cible.
//  Prix (MCE en niveau sur le coût salarial unitaire, marge constante, homogénéité dynamique ;
//  Mésange : les prix de production transmettent les salaires à 0,44 de leur effet de long terme
//  à un an, 0,8 à deux ans) :
//    p_t = p_{t−1} + Δulc_{t−1} + λp·( ulc_{t−1} − μ − p_{t−1} ) + tension·écart_t
//    ulc = w − q ; μ = log de la part des salaires dans le PIB l'année précédant l'essai ;
//    λp = 0,45 ; tension et écart de production comme dans le modèle (court terme seulement).
//  Pas d'anticipation d'inflation. L'ancrage nominal passe par pc (prix importés) dans les salaires.
//
// Jugé SEUL : prix et salaires libérés ensemble, tout le reste observé (chômage, productivité,
// prix importés, écart de production du scénario cadré). Critère, écrit avant de lancer :
//   pire écart cumulé du niveau des prix, mêmes années que la formule en place ;
//   adopté si (1) la somme sur les onze cas baisse et (2) au moins six cas s'améliorent de plus
//   de 0,3 point. Rapporté sans droit de veto : l'écart final, et le pire écart du salaire par
//   tête simulé contre l'observé (un contrôle libre : la formule n'a jamais vu les salaires).
import { readFileSync } from "node:fs";
import { loadModel } from "../engine/src/load.ts";
import { compileModel } from "../engine/src/engine.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const LW = Number(process.env.LW ?? 0.3), LP = Number(process.env.LP ?? 0.45), BETA = Number(process.env.BETA ?? 2);
const D1 = JSON.parse(readFileSync(new URL("../data/collected/compensation.json", import.meta.url), "utf8")).d1 as Record<string, Record<string, number>>;
const sums = { place: 0, trial: 0, wage: 0 };
let improved = 0;
const rows: string[] = [];
for (const name of CASES) {
  const spec = loadModel(new URL(`../models/${name}_offre.json`, import.meta.url));
  const country = name.replace(/_\d{4}$/, "");
  const data = JSON.parse(readFileSync(new URL(`../${(spec as { data_file?: string }).data_file}`, import.meta.url), "utf8")).series;
  const S = (k: string) => Object.fromEntries(Object.entries(data[k].values as Record<string, number>).map(([y, v]) => [+y, v])) as Record<number, number>;
  const gdp = S("gdp_bn"), defl = S("gdp_deflator_growth_pct"), lf = S("labour_force_m"), u = S("unemployment_rate_pct");
  const d1 = Object.fromEntries(Object.entries(D1[country]!).map(([y, v]) => [+y, v / 1000])) as Record<number, number>;
  const sc = spec.scenarios!.cadre!;
  const r = compileModel(spec).run({ steps: spec.view!.steps!, events: sc.events, given: sc.given });
  const s = r.series, obs = s["activite.inflation"]!, gap = s["activite.output_gap"]!;
  const p_ = (id: string) => spec.params[`activite.${id}`]!.value!;
  const start = spec.time!.start!;
  const pm = (t: number) => (t >= 0 ? r.params["import_price_growth"]![t]! : p_("last_import_price_growth_0"));
  const w = p_("import_price_weight"), lag = p_("import_price_lag"), tension = p_("price_tension"), uref = p_("unemployment_ref");
  const g = spec.params["productivity_growth"]!.value!;
  const yearsObs = Object.keys(spec.vars["activite.inflation"]!.observed!).map(Number).sort((a, b) => a - b);
  const real = (y: number) => gdp[y]! / gdp[y - 1]! / (1 + defl[y]! / 100) - 1;
  const emp = (y: number) => lf[y]! * (1 - u[y]! / 100);
  const usable = yearsObs.filter((y) => d1[y] !== undefined && d1[y - 1] !== undefined && gdp[y - 1] !== undefined && lf[y - 4] !== undefined);
  // --- Formule en place, jugée seule (comme price_costs.ts / price_cv.ts).
  const imp = (t: number) => w * ((1 - lag) * pm(t) + lag * pm(t - 1));
  let level = 0, worstPlace = 0, expected = p_("expected_inflation_0");
  for (const y of usable) {
    const t = y - start;
    const made = (1 - w) * (expected + tension * gap[t]!) + imp(t);
    level += Math.log((1 + made) / (1 + obs[t]!));
    if (Math.abs(level) > Math.abs(worstPlace)) worstPlace = level;
    expected += (made - expected) / p_("inflation_memory");
  }
  // --- Essai. Niveaux observés en log, base l'année précédant la première année jugée.
  const y0 = usable[0]! - 1;
  const lp: Record<number, number> = { [y0]: 0 }, lpm: Record<number, number> = { [y0]: 0 };
  const lq: Record<number, number> = {};
  let accReal = 0;
  for (let y = y0 - 2; y <= usable[usable.length - 1]!; y++) {
    if (y > y0) { lp[y] = lp[y - 1]! + Math.log(1 + defl[y]! / 100); lpm[y] = lpm[y - 1]! + Math.log(1 + pm(y - start)); }
  }
  for (let y = y0 - 1; y >= y0 - 2; y--) { lp[y] = lp[y + 1]! - Math.log(1 + defl[y + 1]! / 100); lpm[y] = lpm[y + 1]! - Math.log(1 + pm(y + 1 - start)); }
  void accReal;
  for (let y = y0 - 2; y <= usable[usable.length - 1]!; y++) lq[y] = Math.log(gdp[y]! / Math.exp(lp[y]!) / emp(y));
  const lwObs = (y: number) => Math.log(d1[y]! / emp(y));
  const lpc = (p: number, pmv: number) => p + w * (pmv - p);
  const mu = lwObs(y0) - lq[y0]! - lp[y0]!;                       // log de la part des salaires
  const cw = (lwObs(y0) - lpc(lp[y0]!, lpm[y0]!)) - lq[y0]! + BETA * (u[y0]! / 100 - uref);
  const P: Record<number, number> = { [y0]: lp[y0]!, [y0 - 1]: lp[y0 - 1]! };
  const W: Record<number, number> = { [y0]: lwObs(y0), [y0 - 1]: lwObs(y0 - 1) };
  const PC = (y: number) => lpc(P[y]!, lpm[y]!);
  let worstTrial = 0, worstWage = 0, lastP = 0, lastW = 0;
  for (const y of usable) {
    const t = y - start;
    const ulc1 = W[y - 1]! - lq[y - 1]!, ulc2 = W[y - 2]! - lq[y - 2]!;
    P[y] = P[y - 1]! + (ulc1 - ulc2) + LP * (ulc1 - mu - P[y - 1]!) + tension * gap[t]!;
    const dpc = PC(y) - PC(y - 1), dpc1 = PC(y - 1) - PC(y - 2);
    const target = lq[y]! + cw - BETA * (u[y]! / 100 - uref);
    W[y] = W[y - 1]! + 0.6 * dpc + 0.4 * dpc1 + g + LW * (target - (W[y - 1]! - PC(y - 1)));
    lastP = P[y]! - lp[y]!; lastW = W[y]! - lwObs(y);
    if (Math.abs(lastP) > Math.abs(worstTrial)) worstTrial = lastP;
    if (Math.abs(lastW) > Math.abs(worstWage)) worstWage = lastW;
  }
  const a = Math.abs(100 * worstPlace), b = Math.abs(100 * worstTrial);
  if (a - b > 0.3) improved++;
  sums.place += a; sums.trial += b; sums.wage += Math.abs(100 * worstWage);
  rows.push(name.padEnd(16) + (100 * worstPlace).toFixed(1).padStart(10) + (100 * worstTrial).toFixed(1).padStart(10)
    + (100 * lastP).toFixed(1).padStart(10) + (100 * worstWage).toFixed(1).padStart(12) + (100 * lastW).toFixed(1).padStart(10)
    + `   ${usable[0]}–${usable[usable.length - 1]}`);
}
console.log(`λw=${LW} λp=${LP} β=${BETA}`);
console.log("cas".padEnd(16) + "en place     essai   final   salaire pire   final   années   (pire écart cumulé du niveau, %)");
for (const row of rows) console.log(row);
console.log(`\nSomme des pires écarts de prix : en place ${sums.place.toFixed(1)}, essai ${sums.trial.toFixed(1)} ; `
  + `cas améliorés de plus de 0,3 point : ${improved}/11. Salaire par tête, somme des pires écarts : ${sums.wage.toFixed(1)}.`);
console.log(sums.trial < sums.place && improved >= 6 ? "Critère : ADOPTÉ" : "Critère : NON ADOPTÉ");
