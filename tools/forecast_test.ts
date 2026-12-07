// Test de prévision (2026-12-07 ; Rodolphe : « la priorité est de faire progresser nos modèles vers des prédictions
// réalistes »). Les tests historiques donnent au modèle, année après année, ce qui s'est réellement passé (prix,
// demande mondiale, budget voté, population active…) : ils mesurent sa cohérence quand on lui fournit le contexte,
// pas sa capacité à prévoir. Ici, on part d'une année O, on ne donne au modèle que ce qu'on savait en O, et on
// compare ce qu'il annonce pour O+1 … O+4 à ce qui s'est passé.
//
//     cd engine && node ../tools/forecast_test.ts            # les onze cas d'offre
//     CASES=france_2010 node ../tools/forecast_test.ts      # un seul cas
//
// Protocole, écrit avant le premier passage :
// - Jusqu'à O, le scénario « Cadré par les faits » : les comportements observés sont donnés, les conditions sont les
//   conditions observées. L'état du modèle en O est ainsi proche du réel (PIB à 0,3–0,7 % près sous ce scénario).
// - Après O, tout est libéré : les grandeurs données perdent leurs points observés postérieurs à O. La tendance des
//   prix intérieurs devient l'ancrage de la formule des prix (activite.trend_given = 1), comme sous « Conditions réelles ».
// - Conditions connues en O (variante « prévision ») :
//   · les croissances (population active, demande mondiale, prix étrangers) : moyenne des valeurs observées connues en
//     O, c'est-à-dire des événements datés de O−5 à O−1 (une croissance datée y mène de y à y+1) ; trois ans au moins ;
//   · la tendance des prix intérieurs : la valeur centrée datée O−3, qui couvre exactement les cinq hausses connues
//     en O (celles de O−4 à O) ;
//   · la productivité : sa croissance observée moyenne sur la même fenêtre (PIB en volume par emploi), au lieu de la
//     moyenne de toute la période que le modèle porte aujourd'hui (connue seulement après coup) ;
//   · les niveaux (parts budgétaires, taux d'impôt, taux à dix ans, part importée, part distribuée, détenteurs de la
//     dette) : leur valeur de O, tenue ensuite (« à politique et à conditions inchangées ») ;
//   · confinements et activité partielle : rien après O.
// - Trois références sur les mêmes couples (O, O+h) :
//   · « naïve » : le PIB nominal continue au rythme moyen de la même fenêtre, le chômage reste celui de O ;
//   · « conditions observées » : le même modèle libéré en O, mais avec les vraies conditions après O (et la
//     productivité de toute la période, comme dans les tests historiques) : ce que le modèle ferait s'il connaissait
//     l'avenir de son environnement ;
//   · « prévision, productivité après coup » : la prévision, sauf la productivité laissée à la moyenne de la période.
//     L'écart avec la prévision mesure ce que coûte de devoir deviner la productivité.
// - Couples retenus : O de START+3 à 2024, h de 1 à 4, O+h ≤ 2025, sans 2020 ni 2021 dans la fenêtre (O+h ≤ 2019 ou
//   O ≥ 2022) : ni le modèle ni la règle naïve ne peuvent connaître une pandémie, et ces années écraseraient le reste.
// - Mesures : PIB nominal (écart en % du niveau observé), taux de chômage (écart en points), par horizon, en valeur
//   absolue moyenne et en biais. Rien n'est réglé ici : c'est un instrument de mesure, pas un essai.
// Ajouté après le premier passage, et décidé avant de le lancer (le premier passage montrait un saut dès O+1 même
// avec les vraies conditions : les constantes des formules sont calées sur l'année de départ, 2005 ou 2010, et ont
// dérivé depuis) : deux variantes « recalées en O ». Après O, chaque formule de comportement est multipliée par le
// rapport moyen observé / formule des trois années O−2..O (consommation, emploi, investissement des entreprises et des
// ménages) ; pour la hausse des prix, l'écart moyen en points est ajouté. C'est la correction que pratiquent les
// prévisionnistes (facteurs d'ajustement), et l'équivalent de ce que fait le générateur pour france.json, calé sur
// les comptes de son année de départ. Le taux apparent de la dette n'est pas recalé (erreur propre 0,2 point).
// Ajoutés au même moment, avant le passage : (1) l'écart sur le PIB nominal est partagé entre niveau des prix (hausses
// simulées cumulées contre hausses observées) et volume ; (2) une décomposition : sur la prévision recalée, une seule
// famille de conditions reprend ses vraies valeurs après O (prix, demande mondiale, budget, taux, population active,
// parts mesurées). Ce que l'écart perd alors est ce que coûte d'avoir dû deviner cette famille.
import { readFileSync } from "node:fs";
import { compileModel, SolverError, type ModelSpec, type EventSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const ALL = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005", "espagne_2005",
             "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const CASES = process.env.CASES ? process.env.CASES.split(",") : ALL;
const H = 4;
const GROWTHS = ["activite.labor_growth", "exterieur.world_growth", "import_price_growth"];
const ONE_OFF = ["menages.consumption_restraint", "activite.idle_share"];
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
type Obs = Record<string, number>;
type Pair = { kase: string; origin: number; h: number; gdp: Record<string, number>; u: Record<string, number>; price: Record<string, number>; real: Record<string, number> };

const keep = (o: number, y: number) => (y <= 2019 || o >= 2022) && y <= 2025;
const VARIANTS = ["prevision", "naive", "observees", "prod_apres_coup", "prevision_recalee", "observees_recalee"] as const;
const RATIO = ["menages.consumption", "activite.employment", "entreprises.business_investment", "entreprises.household_investment"];
const SHIFT = ["activite.inflation"];
const FAMILIES: Record<string, (k: string) => boolean> = {
  "prix": (k) => k === "activite.inflation_trend" || k === "import_price_growth",
  "demande mondiale": (k) => k === "exterieur.world_growth",
  "budget": (k) => k.startsWith("etat."),
  "taux": (k) => k === "dette.base_rate",
  "population active": (k) => k === "activite.labor_growth",
  "parts mesurées": (k) => ["exterieur.import_share", "entreprises.distributed_share", "activite.wage_share", "activite.net_production_tax_share"].includes(k) || (k.startsWith("dette.") && k !== "dette.base_rate"),
};
const famRuns: Record<string, Pair[]> = Object.fromEntries(Object.keys(FAMILIES).map((f) => [f, []]));
type Variant = (typeof VARIANTS)[number];
const pairs: Pair[] = [];
const failures: string[] = [];

for (const kase of CASES) {
  const spec = loadModel(new URL(`../models/${kase}_offre.json`, import.meta.url));
  const start = spec.time!.start!, steps = spec.view!.steps!;
  const data = JSON.parse(readFileSync(new URL(`../${(spec as { data_file?: string }).data_file}`, import.meta.url), "utf8")).series;
  const S = (k: string): Obs => Object.fromEntries(Object.entries(data[k].values as Record<string, number | null>)
    .filter(([, v]) => v !== null).map(([y, v]) => [y, v as number]));
  const GDP = S("gdp_bn"), DEFL = S("gdp_deflator_growth_pct"), LF = S("labour_force_m"), U = S("unemployment_rate_pct");
  const emp = (y: number) => LF[y]! * (1 - U[y]! / 100);
  // Croissance de la productivité datée y : celle qui mène de y à y+1 (PIB en volume par personne en emploi).
  const prod = (y: number) => (GDP[y + 1]! / GDP[y]!) / (1 + DEFL[y + 1]! / 100) / (emp(y + 1) / emp(y)) - 1;
  const nominal = (y: number) => GDP[y + 1]! / GDP[y]! - 1;

  const all = { ...spec.vars, ...spec.stocks } as Record<string, { observed?: Obs }>;
  const gdpObs = all["activite.output"]!.observed!, uObs = all["activite.unemployment_rate"]!.observed!;
  const cadre = spec.scenarios!.cadre!, reel = spec.scenarios!.reel!;
  const at = (events: EventSpec[], y: number) => events.find((e) => e.at === y)?.set ?? {};
  const productivityPeriod = spec.params!["productivity_growth"]!.value as number;

  for (let o = start + 3; o <= 2024; o++) {
    const hs = Array.from({ length: H }, (_, i) => i + 1).filter((h) => keep(o, o + h));
    if (!hs.length) continue;
    const win = Array.from({ length: 5 }, (_, i) => o - 5 + i).filter((y) => y >= start);
    // Copie du modèle où les grandeurs données n'ont plus de points après O.
    const cut: ModelSpec = JSON.parse(JSON.stringify(spec));
    const cutAll = { ...cut.vars, ...cut.stocks } as Record<string, { observed?: Obs }>;
    for (const id of cadre.given!) {
      const n = cutAll[id]!;
      n.observed = Object.fromEntries(Object.entries(n.observed!).filter(([d]) => Number(d) <= o));
    }
    const model = compileModel(cut);
    // Recalage en O : ce que les formules faisaient de travers sur O−2..O, avec les vraies entrées (scénario cadre).
    const framed = model.run({ steps, events: cadre.events, given: cadre.given, overrides: cadre.overrides });
    const recal: ModelSpec = JSON.parse(JSON.stringify(cut));
    for (const id of [...RATIO, ...SHIFT]) {
      const obs = cutAll[id]!.observed!, years = [o - 2, o - 1, o].filter((y) => obs[y] !== undefined);
      const f = (y: number) => framed.formula![id]![y - start]!;
      const v = (recal.vars as Record<string, { expr: string }>)[id]!;
      v.expr = RATIO.includes(id) ? `(${v.expr}) * ${mean(years.map((y) => obs[y]! / f(y)))}` : `(${v.expr}) + ${mean(years.map((y) => obs[y]! - f(y)))}`;
    }
    const recalModel = compileModel(recal);
    const before = (cadre.events ?? []).filter((e) => e.at < o);
    const levelsAtO = { ...at(cadre.events!, o) };
    // Tendance des prix : la valeur centrée datée O−3 (fenêtre O−5..O−1 des hausses datées, connues en O).
    const trendKnown = at(reel.events!, o - 3)["activite.inflation_trend"] ?? at(reel.events!, start)["activite.inflation_trend"]!;
    const growthKnown = Object.fromEntries(GROWTHS.map((g) => [g, mean(win.map((y) => at(reel.events!, y)[g]!))]));
    const prodKnown = mean(win.map(prod));
    const forecastEvents = (prodValue: number): EventSpec[] => [...before, {
      at: o, set: { ...levelsAtO, ...growthKnown, "activite.inflation_trend": trendKnown, productivity_growth: prodValue,
                    ...Object.fromEntries(ONE_OFF.map((k) => [k, levelsAtO[k] ?? 0])) } },
      { at: o + 1, set: Object.fromEntries(ONE_OFF.map((k) => [k, 0])) }];
    // Conditions observées : les événements du cadre continuent, la tendance des prix est la tendance centrée.
    const observedEvents: EventSpec[] = (cadre.events ?? []).map((e) => e.at < o ? e
      : { at: e.at, set: { ...e.set, "activite.inflation_trend": at(reel.events!, e.at)["activite.inflation_trend"]! } });
    const runs: Partial<Record<Variant, Record<string, Float64Array>>> = {};
    const go = (v: Variant, events: EventSpec[], m = model) => {
      try {
        runs[v] = m.run({ steps, events, given: cadre.given, overrides: { ...cadre.overrides, "activite.trend_given": 1 } }).series;
      } catch (err) {
        failures.push(`${kase} O=${o} ${v} : ${err instanceof SolverError ? "solveur" : (err as Error).message.slice(0, 80)}`);
      }
    };
    go("prevision", forecastEvents(prodKnown));
    go("prod_apres_coup", forecastEvents(productivityPeriod));
    go("observees", observedEvents);
    go("prevision_recalee", forecastEvents(prodKnown), recalModel);
    go("observees_recalee", observedEvents, recalModel);
    const famSeries: Record<string, Record<string, Float64Array> | undefined> = {};
    for (const [fam, inFam] of Object.entries(FAMILIES)) {
      const fc = forecastEvents(prodKnown);
      const obsAt = (y: number) => Object.fromEntries(Object.entries(observedEvents.find((e) => e.at === y)?.set ?? {}).filter(([k]) => inFam(k)));
      const events = fc.map((e) => e.at === o ? { at: o, set: { ...Object.fromEntries(Object.entries(e.set).filter(([k]) => !inFam(k))), ...obsAt(o) } } : e);
      for (const e of observedEvents) if (e.at > o) {
        const set = obsAt(e.at), same = events.find((x) => x.at === e.at);
        if (same) same.set = { ...same.set, ...set }; else events.push({ at: e.at, set });
      }
      try { famSeries[fam] = recalModel.run({ steps, events: events.sort((a, b) => a.at - b.at), given: cadre.given, overrides: { ...cadre.overrides, "activite.trend_given": 1 } }).series; }
      catch { failures.push(`${kase} O=${o} famille ${fam}`); }
    }
    const g0 = mean(win.map(nominal));
    for (const h of hs) {
      const y = o + h, t = y - start;
      if (gdpObs[y] === undefined) continue;
      const p: Pair = { kase, origin: o, h, gdp: {}, u: {}, price: {}, real: {} };
      const inflObs = all["activite.inflation"]!.observed!;
      const level = (series: (y: number) => number) => { let l = 1; for (let s = o + 1; s < y; s++) l *= 1 + series(s); return l; };
      const obsLevel = level((s) => inflObs[s]!);
      for (const v of ["prevision", "observees", "prod_apres_coup", "prevision_recalee", "observees_recalee"] as const) {
        const s = runs[v];
        if (!s) continue;
        p.gdp[v] = 100 * (s["activite.output"]![t]! / gdpObs[y]! - 1);
        p.price[v] = 100 * (level((x) => s["activite.inflation"]![x - start]!) / obsLevel - 1);
        p.real[v] = 100 * ((1 + p.gdp[v]! / 100) / (1 + p.price[v]! / 100) - 1);
        if (uObs[y] !== undefined) p.u[v] = 100 * (s["activite.unemployment_rate"]![t]! - uObs[y]!);
      }
      p.gdp.naive = 100 * (gdpObs[o]! * (1 + g0) ** h / gdpObs[y]! - 1);
      for (const [fam, s] of Object.entries(famSeries)) if (s) famRuns[fam]!.push({ kase, origin: o, h, gdp: { prevision_recalee: 100 * (s["activite.output"]![t]! / gdpObs[y]! - 1) },
        u: uObs[y] !== undefined ? { prevision_recalee: 100 * (s["activite.unemployment_rate"]![t]! - uObs[y]!) } : {}, price: {}, real: {} });
      if (uObs[y] !== undefined && uObs[o] !== undefined) p.u.naive = 100 * (uObs[o]! - uObs[y]!);
      pairs.push(p);
    }
  }
}

const fmt = (x: number) => x.toFixed(2).padStart(6);
const stat = (sel: Pair[], key: "gdp" | "u", v: Variant) => {
  const xs = sel.map((p) => p[key][v]).filter((x): x is number => x !== undefined);
  return xs.length ? { mae: mean(xs.map(Math.abs)), bias: mean(xs), n: xs.length } : null;
};
const label: Record<Variant, string> = { prevision: "prévision", naive: "naïve", observees: "conditions observées", prod_apres_coup: "prév., productivité après coup",
                                     prevision_recalee: "prévision recalée en O", observees_recalee: "cond. observées, recalée" };
for (const [key, title, unit] of [["gdp", "PIB nominal", "% du niveau"], ["u", "Taux de chômage", "points"]] as const) {
  console.log(`\n${title} — écart absolu moyen (biais entre parenthèses), ${unit}`);
  console.log("horizon".padEnd(32) + Array.from({ length: H }, (_, i) => `h=${i + 1}`.padEnd(17)).join(""));
  for (const v of VARIANTS) {
    const cells = Array.from({ length: H }, (_, i) => {
      const s = stat(pairs.filter((p) => p.h === i + 1), key, v);
      return s ? `${fmt(s.mae)} (${s.bias.toFixed(2)})`.padEnd(17) : "".padEnd(17);
    });
    console.log(label[v].padEnd(32) + cells.join(""));
  }
  const n = Array.from({ length: H }, (_, i) => `n=${stat(pairs.filter((p) => p.h === i + 1), key, "naive")?.n ?? 0}`.padEnd(17));
  console.log("".padEnd(32) + n.join(""));
}
const stat2 = (sel: Pair[], key: "price" | "real", v: Variant) => {
  const xs = sel.map((p) => p[key][v]).filter((x): x is number => x !== undefined);
  return xs.length ? `${fmt(mean(xs.map(Math.abs)))} (${mean(xs).toFixed(2)})`.padEnd(17) : "".padEnd(17);
};
for (const [key, title] of [["price", "Niveau des prix"], ["real", "PIB en volume"]] as const) {
  console.log(`\n${title} — écart absolu moyen (biais), %`);
  for (const v of ["prevision", "prevision_recalee", "observees_recalee"] as const)
    console.log(label[v].padEnd(32) + Array.from({ length: H }, (_, i) => stat2(pairs.filter((p) => p.h === i + 1), key, v)).join(""));
}
console.log("\nDécomposition sur la prévision recalée : une seule famille de conditions reprend ses vraies valeurs après O");
console.log("PIB nominal (%), puis chômage (pts), écart absolu moyen par horizon");
const row = (sel: Pair[], key: "gdp" | "u") => Array.from({ length: H }, (_, i) => (stat(sel.filter((p) => p.h === i + 1), key, "prevision_recalee")?.mae ?? NaN).toFixed(2).padStart(6)).join("");
console.log("toutes devinées".padEnd(22) + row(pairs, "gdp") + "   |" + row(pairs, "u"));
for (const [fam, sel] of Object.entries(famRuns)) console.log(fam.padEnd(22) + row(sel, "gdp") + "   |" + row(sel, "u"));
console.log("toutes observées".padEnd(22) + Array.from({ length: H }, (_, i) => (stat(pairs.filter((p) => p.h === i + 1), "gdp", "observees_recalee")?.mae ?? NaN).toFixed(2).padStart(6)).join("")
  + "   |" + Array.from({ length: H }, (_, i) => (stat(pairs.filter((p) => p.h === i + 1), "u", "observees_recalee")?.mae ?? NaN).toFixed(2).padStart(6)).join(""));
console.log("\nPar cas, horizons 1 à 3 confondus — PIB (%) puis chômage (pts), écart absolu moyen : prévision recalée / naïve / conditions observées recalée");
for (const kase of CASES) {
  const sel = pairs.filter((p) => p.kase === kase && p.h <= 3);
  const c = (key: "gdp" | "u") => (["prevision_recalee", "naive", "observees_recalee"] as const).map((v) => stat(sel, key, v)?.mae.toFixed(2) ?? "—").join(" / ");
  console.log(kase.padEnd(16) + c("gdp").padEnd(26) + c("u"));
}
const beats = (key: "gdp" | "u", v: Variant) => {
  const sel = pairs.filter((p) => p[key][v] !== undefined && p[key].naive !== undefined);
  return `${sel.filter((p) => Math.abs(p[key][v]!) < Math.abs(p[key].naive!)).length}/${sel.length}`;
};
for (const v of ["prevision", "prevision_recalee"] as const)
  console.log(`Couples où « ${label[v]} » fait mieux que la règle naïve : PIB ${beats("gdp", v)}, chômage ${beats("u", v)}`);
if (failures.length) console.log(`\nÉchecs (${failures.length}) :\n  ` + failures.join("\n  "));
