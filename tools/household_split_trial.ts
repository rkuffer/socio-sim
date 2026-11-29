// Jugement de la séparation de l'investissement des ménages (2026-11-29, 18 h 30).
//     mkdir -p /tmp/before && cp models/*_offre.json /tmp/before/ && cp models/blocks/france/menages_prix.json /tmp/before/
//     for a in "" 2005 "allemagne 2005" …; do SPLIT=1 python3 tools/build_backtest.py $a; done   # l'essai, dans models/
//     cd engine && BEFORE=/tmp/before node ../tools/household_split_trial.ts
//     git checkout models/                                                                  # puis on revient
// BEFORE : un dossier contenant les modèles « offre » d'avant le changement (copie faite avant de régénérer),
// et l'ancien bloc menages_prix.json (git show).
// Règle d'adoption, écrite avant le passage (régime 2 : la vitesse et la part de 6 % ont été choisies par
// validation croisée, la référence des entreprises en découle par soustraction) : l'investissement privé
// libéré seul (le reste donné) — et le PIB avec lui — voit son erreur cumulée sur les onze cas baisser, et une
// majorité de cas s'améliorer. Les passages tout libres sont rapportés, ils ne décident pas.
import { readFileSync } from "node:fs";
import { compileModel, type ModelSpec } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005",
               "espagne_2005", "pologne_2005", "tchequie_2005", "hongrie_2005", "japon_2005", "etatsunis_2005"];
const before = process.env.BEFORE ?? "/tmp/before";
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
function measure(spec: ModelSpec, inv: string[]) {
  const steps = spec.view!.steps!, start = spec.time!.start!, model = compileModel(spec);
  const all = { ...spec.vars, ...spec.stocks } as Record<string, { observed?: Record<string, number> }>;
  const gdp = all["activite.output"]!.observed!, invObs = all["entreprises.investment"]!.observed!;
  const gap = (series: Record<string, Float64Array>, id: string, kind: "pib" | "%" | "pt") => {
    const pts = Object.entries(all[id]!.observed!).map(([d, v]) => [Number(d) - start, v, gdp[d]!] as const).filter(([t]) => t > 0 && t < steps);
    return mean(pts.map(([t, v, y]) => Math.abs(kind === "pib" ? 100 * (series[id]![t]! - v) / y : kind === "pt" ? 100 * (series[id]![t]! - v) : 100 * (series[id]![t]! / v - 1))));
  };
  void invObs;
  const cadre = spec.scenarios!.cadre!, reel = spec.scenarios!.reel!;
  const alone = model.run({ steps, events: cadre.events, given: cadre.given!.filter((id) => !inv.includes(id)) });
  const free = model.run({ steps, overrides: reel.overrides, events: reel.events });
  return [gap(alone.series, "entreprises.investment", "pib"), gap(alone.series, "activite.output", "%"),
          gap(free.series, "activite.output", "%"), gap(free.series, "activite.unemployment_rate", "pt")];
}
const loadBefore = (name: string) => {
  // Les modèles d'avant lisent leurs blocs depuis le dépôt : seuls les fichiers de modèle ont été copiés.
  const raw = JSON.parse(readFileSync(`${before}/${name}_offre.json`, "utf8"));
  // Le bloc des ménages a changé avec le patrimoine logement : l'ancien est copié à côté des modèles d'avant.
  const old = new URL("../models/blocks/france/.menages_prix_before.json", import.meta.url);
  writeFileSync(old, readFileSync(`${before}/menages_prix.json`, "utf8"));
  raw.modules.menages.use = "blocks/france/.menages_prix_before";
  const tmp = new URL(`../models/.before_${name}.json`, import.meta.url);
  require_write(tmp, raw);
  return loadModel(tmp);
};
import { writeFileSync, unlinkSync } from "node:fs";
function require_write(url: URL, raw: unknown) { writeFileSync(url, JSON.stringify(raw)); }
const rows: number[][][] = [];
console.log("cas              investissement libéré seul (pts PIB)   PIB (%)          | tout libre : PIB (%)      chômage (pts)");
for (const name of CASES) {
  const b = measure(loadBefore(name), ["entreprises.investment"]);
  unlinkSync(new URL(`../models/.before_${name}.json`, import.meta.url));
  unlinkSync(new URL("../models/blocks/france/.menages_prix_before.json", import.meta.url));
  const a = measure(loadModel(new URL(`../models/${name}_offre.json`, import.meta.url)), ["entreprises.business_investment", "entreprises.household_investment"]);
  rows.push([b, a]);
  const c = (i: number) => `${b[i]!.toFixed(2)} → ${a[i]!.toFixed(2)}`.padEnd(15);
  console.log(name.padEnd(17) + c(0).padEnd(38) + c(1) + "  | " + c(2).padEnd(24) + c(3));
}
const sum = (k: number, j: number) => rows.reduce((s, r) => s + r[k]![j]!, 0);
const better = (j: number) => rows.filter((r) => r[1]![j]! < r[0]![j]! - 0.02).length;
console.log(`\nSommes : investissement libéré seul ${sum(0, 0).toFixed(2)} → ${sum(1, 0).toFixed(2)} (${better(0)}/11 améliorés) ; PIB libéré seul ${sum(0, 1).toFixed(2)} → ${sum(1, 1).toFixed(2)} (${better(1)}/11) ;`);
console.log(`tout libre : PIB ${sum(0, 2).toFixed(2)} → ${sum(1, 2).toFixed(2)} (${better(2)}/11), chômage ${sum(0, 3).toFixed(2)} → ${sum(1, 3).toFixed(2)} (${better(3)}/11).`);
