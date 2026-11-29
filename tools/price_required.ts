//     cd engine && node ../tools/price_required.ts
// Ce que l'attente d'inflation aurait dû valoir, année par année, pour que la formule tombe juste :
// requise(t) = (observée(t) − w × prix étrangers) / (1 − w) − tension × écart de production.
// Si la requise dérive au fil des ans, aucune constante ni aucun mécanisme nourri des seuls prix
// du modèle ne peut la produire ; le manque est ailleurs (coûts intérieurs).
import { loadModel } from "../engine/src/load.ts";
import { compileModel } from "../engine/src/engine.ts";
const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
console.log("cas".padEnd(16) + "inscrite   requise 1re moitié   2e moitié   dérive   prod. (tendance)");
for (const name of CASES) {
  const spec = loadModel(new URL(`../models/${name}_offre.json`, import.meta.url));
  const sc: any = spec.scenarios!.cadre!;
  const r = compileModel(spec).run({ steps: spec.view!.steps!, events: sc.events, given: sc.given });
  const s = r.series, obs = s["activite.inflation"]!, gap = s["activite.output_gap"]!;
  const p_ = (id: string) => spec.params[`activite.${id}`]!.value!;
  const pm = (t: number) => (t >= 0 ? r.params["import_price_growth"]![t]! : p_("last_import_price_growth_0"));
  const w = p_("import_price_weight"), lag = p_("import_price_lag"), tension = p_("price_tension");
  const n = Object.keys(spec.vars["activite.inflation"]!.observed!).length;
  const req: number[] = [];
  for (let t = 0; t < n; t++)
    req.push((obs[t]! - w * ((1 - lag) * pm(t) + lag * pm(t - 1))) / (1 - w) - tension * gap[t]!);
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const h = Math.floor(n / 2), m1 = mean(req.slice(0, h)), m2 = mean(req.slice(h));
  console.log(name.padEnd(16) + (100 * p_("expected_inflation_0")).toFixed(1).padStart(6) + " %"
    + (100 * m1).toFixed(1).padStart(12) + " %" + (100 * m2).toFixed(1).padStart(10) + " %"
    + (100 * (m2 - m1)).toFixed(1).padStart(8) + " pt"
    + (100 * (spec.params["productivity_growth"]?.value ?? NaN)).toFixed(1).padStart(8) + " %");
}
