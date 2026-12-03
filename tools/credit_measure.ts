// Mesure, avant toute conception (2026-12-03) : le crédit nouveau aux ménages explique-t-il les erreurs propres de la
// consommation et de l'investissement des ménages ? Rien n'est construit ici.
// Impulsion de crédit (Biggs, Mayer et Pick, 2010) : variation du crédit nouveau rapporté au PIB, d'une année sur l'autre.
// On compare, année par année et cas par cas, l'impulsion et l'erreur propre (scénario cadré : la formule calculée avec
// les entrées observées, moins l'observé), en points de PIB.
import { readFileSync } from "node:fs";
import { compileModel } from "../engine/src/engine.ts";
import { loadModel } from "../engine/src/load.ts";
const root = new URL("../", import.meta.url);
const CASES: [string, string][] = [["france_2010", "france"], ["france_2005", "france"], ["allemagne_2005", "allemagne"], ["italie_2005", "italie"], ["suede_2005", "suede"], ["espagne_2005", "espagne"], ["pologne_2005", "pologne"], ["tchequie_2005", "tchequie"], ["hongrie_2005", "hongrie"], ["japon_2005", "japon"], ["etatsunis_2005", "etatsunis"]];
const HB = JSON.parse(readFileSync(new URL("data/collected/household_balance.json", root), "utf8"));
const rows: { c: string; y: number; imp: number; flow: number; eC: number; eH: number }[] = [];
for (const [m, k] of CASES) {
  const spec = loadModel(new URL(`models/${m}_offre.json`, root)); const st = spec.time!.start!, steps = spec.view!.steps!;
  const f = spec.scenarios!.cadre!;
  const r = compileModel(spec).run({ steps, events: f.events, given: f.given, overrides: f.overrides });
  const v: any = spec.vars; const Y = v["activite.output"].observed, C = v["menages.consumption"].observed, H = v["entreprises.household_investment"].observed;
  const L = HB.household_loans_mio[k]; const flow = (y: number) => (L[y] - L[y - 1]) / 1000 / Y[y];
  for (let t = 2; t < steps; t++) {
    const y = st + t; if (!(L[y] && L[y - 1] && L[y - 2] && Y[y] && Y[y - 1] && C[y] && H[y])) continue;
    rows.push({ c: m, y, flow: 100 * flow(y), imp: 100 * (flow(y) - flow(y - 1)),
      eC: 100 * (r.formula["menages.consumption"]![t]! - C[y]) / Y[y], eH: 100 * (r.formula["entreprises.household_investment"]![t]! - H[y]) / Y[y] });
  }
}
const corr = (a: number[], b: number[]) => { const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n;
  let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { sab += (a[i]! - ma) * (b[i]! - mb); saa += (a[i]! - ma) ** 2; sbb += (b[i]! - mb) ** 2; } return sab / Math.sqrt(saa * sbb); };
const slope = (x: number[], yv: number[]) => { const n = x.length, mx = x.reduce((s, z) => s + z, 0) / n, my = yv.reduce((s, z) => s + z, 0) / n;
  let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (x[i]! - mx) * (yv[i]! - my); sxx += (x[i]! - mx) ** 2; } return sxy / sxx; };
const err = rows.map((r) => r.eC + r.eH);
console.log(`${rows.length} années-cas`);
for (const [name, xs] of [["impulsion", rows.map((r) => r.imp)], ["flux", rows.map((r) => r.flow)]] as const) {
  console.log(`${name.padEnd(10)} corr. avec erreur conso ${corr(xs, rows.map((r) => r.eC)).toFixed(2)}, logement ${corr(xs, rows.map((r) => r.eH)).toFixed(2)}, somme ${corr(xs, err).toFixed(2)} ; pente somme ${slope(xs, err).toFixed(2)}`);
}
// Si le crédit manque au modèle, l'erreur (modèle − observé) doit être positive quand l'impulsion est négative :
// corrélation et pente négatives. Par cas :
for (const [m] of CASES) {
  const rs = rows.filter((r) => r.c === m); if (rs.length < 5) continue;
  const e = rs.map((r) => r.eC + r.eH), im = rs.map((r) => r.imp);
  const worst = rs.reduce((a, b) => (b.imp < a.imp ? b : a));
  console.log(`${m.padEnd(15)} corr ${corr(im, e).toFixed(2).padStart(6)} pente ${slope(im, e).toFixed(2).padStart(6)} | pire impulsion ${worst.y} ${worst.imp.toFixed(1)} pt PIB, erreur cette année-là ${(worst.eC + worst.eH).toFixed(1)}`);
}
// Plafond : combien l'erreur absolue baisserait si l'on retirait la part expliquée par une pente commune.
const b = slope(rows.map((r) => r.imp), err), a = err.reduce((s, x) => s + x, 0) / err.length - b * rows.reduce((s, r) => s + r.imp, 0) / rows.length;
const mae = (xs: number[]) => xs.reduce((s, x) => s + Math.abs(x), 0) / xs.length;
console.log(`erreur moyenne absolue (conso + logement, pts PIB) ${mae(err).toFixed(2)} → ${mae(rows.map((r, i) => err[i]! - a - b * r.imp)).toFixed(2)} avec la pente commune (plafond en échantillon)`);
