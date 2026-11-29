// Mesure préalable au canal des coûts (2026-11-29, 17 h 15), avant toute conception.
//     cd engine && node ../tools/price_costs.ts
//
// Question : la dérive de l'attente requise par la formule des prix (tools/price_required.ts,
// +0,4 à +3,9 points dans les onze cas) est-elle portée par les coûts salariaux unitaires ?
// Ce que l'outil mesure, écrit avant de le lancer :
//  1. la dérive (2e moitié − 1re moitié) des coûts salariaux unitaires observés (rémunération des
//     salariés / PIB en volume), à comparer à celle de l'attente requise ;
//  2. la part des salaires dans le PIB au départ et à la fin (si elle est stable, le déflateur suit
//     les coûts salariaux unitaires par simple comptabilité : la question devient alors celle des
//     salaires, pas des prix) ;
//  3. un PLAFOND : la formule des prix jugée seule, avec les coûts salariaux unitaires OBSERVÉS à la
//     place de l'attente. C'est ce que donnerait un canal des coûts parfait ; ce n'est pas un modèle ;
//  4. un postulat de salaires, unique, valeurs posées avant le passage : le salaire par tête monte
//     comme les prix de l'an passé (ceux que la formule a faits) plus la productivité des trois
//     années passées (connue à l'époque) ; les coûts unitaires en découlent avec la productivité de
//     l'année. Deux variantes posées : sans pression du chômage (β = 0) et avec β = 0,5 par point
//     d'écart entre le chômage de référence du modèle et le chômage observé.
// Critère : pire écart cumulé du niveau des prix, comme price_cv.ts. Aucune adoption ici : c'est le
// test qui dit si une conception du canal des coûts a des chances.
import { readFileSync } from "node:fs";
import { loadModel } from "../engine/src/load.ts";
import { compileModel } from "../engine/src/engine.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const D1 = JSON.parse(readFileSync(new URL("../data/collected/compensation.json", import.meta.url), "utf8")).d1 as Record<string, Record<string, number>>;
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const sums = { place: 0, ceiling: 0, rule0: 0, rule5: 0, cv: 0 };
// 5. (ajout 17 h 40) l'équation estimée par tools/wage_equation.ts, avec pour chaque cas les
//    coefficients estimés SANS lui (validation croisée) : w = g + α + a·π₋₁(formule) + β·(u − u_ref).
const FOLDS = JSON.parse(readFileSync("/tmp/wage_folds.json", "utf8")) as Record<string, number[]>;
console.log("cas".padEnd(16) + "dérive requise  dérive CSU  part salaires     pire écart : en place  plafond  salaires β=0  β=0,5  estimée");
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
  const pm = (t: number) => (t >= 0 ? r.params["import_price_growth"]![t]! : p_("last_import_price_growth_0"));
  const w = p_("import_price_weight"), lag = p_("import_price_lag"), tension = p_("price_tension"), uref = p_("unemployment_ref");
  const start = spec.time!.start!;
  const yearsObs = Object.keys(spec.vars["activite.inflation"]!.observed!).map(Number).sort((a, b) => a - b);
  // Observés : croissance réelle, productivité, CSU (en taux annuels).
  const real = (y: number) => gdp[y]! / gdp[y - 1]! / (1 + defl[y]! / 100) - 1;
  const emp = (y: number) => lf[y]! * (1 - u[y]! / 100);
  const prod = (y: number) => (1 + real(y)) / (emp(y) / emp(y - 1)) - 1;
  const ulc = (y: number) => (d1[y]! / d1[y - 1]!) / (1 + real(y)) - 1;
  const usable = yearsObs.filter((y) => d1[y] !== undefined && d1[y - 1] !== undefined && gdp[y - 1] !== undefined && lf[y - 4] !== undefined);
  const imp = (t: number) => w * ((1 - lag) * pm(t) + lag * pm(t - 1));
  const req = usable.map((y) => { const t = y - start; return (obs[t]! - imp(t)) / (1 - w) - tension * gap[t]!; });
  const csu = usable.map(ulc);
  const h = Math.floor(usable.length / 2);
  const drift = (a: number[]) => 100 * (mean(a.slice(h)) - mean(a.slice(0, h)));
  // Niveau des prix cumulé, pire écart, pour une règle donnant le terme intérieur.
  const worst = (domestic: (t: number, y: number, lastMade: number) => number) => {
    let level = 0, w0 = 0, lastMade = p_("expected_inflation_0"), expected = p_("expected_inflation_0");
    for (const y of usable) {
      const t = y - start;
      const dom = domestic(t, y, lastMade);
      const made = (1 - w) * ((Number.isNaN(dom) ? expected : dom) + tension * gap[t]!) + imp(t);
      level += Math.log((1 + made) / (1 + obs[t]!));
      if (Math.abs(level) > Math.abs(w0)) w0 = level;
      expected += (made - expected) / p_("inflation_memory");
      lastMade = made;
    }
    return Math.abs(100 * w0);
  };
  const place = worst(() => NaN);
  const ceiling = worst((_t, y) => ulc(y));
  const pastProd = (y: number) => mean([prod(y - 1), prod(y - 2), prod(y - 3)]);
  const rule = (beta: number) => worst((_t, y, lastMade) => (1 + lastMade + pastProd(y) + beta * (uref - u[y]! / 100)) / (1 + prod(y)) - 1);
  const r0 = rule(0), r5 = rule(0.5);
  const [fa, fb, fc] = FOLDS[name]!;
  const rcv = worst((_t, y, lastMade) => (1 + fa! + fb! * lastMade + pastProd(y) + fc! * (u[y]! / 100 - uref)) / (1 + prod(y)) - 1);
  sums.cv += rcv;
  sums.place += place; sums.ceiling += ceiling; sums.rule0 += r0; sums.rule5 += r5;
  const share = (y: number) => 100 * d1[y]! / gdp[y]!;
  const last = usable[usable.length - 1]!;
  console.log(name.padEnd(16) + drift(req).toFixed(1).padStart(8) + " pt" + drift(csu).toFixed(1).padStart(10) + " pt"
    + `   ${share(start).toFixed(1)} → ${share(last).toFixed(1)} %`.padEnd(20)
    + place.toFixed(1).padStart(14) + ceiling.toFixed(1).padStart(9) + r0.toFixed(1).padStart(13) + r5.toFixed(1).padStart(8) + rcv.toFixed(1).padStart(8));
}
console.log(`\nSomme des pires écarts : en place ${sums.place.toFixed(1)}, plafond (CSU observés) ${sums.ceiling.toFixed(1)}, ` +
  `salaires β=0 ${sums.rule0.toFixed(1)}, β=0,5 ${sums.rule5.toFixed(1)}, estimée (validation croisée) ${sums.cv.toFixed(1)}.`);
