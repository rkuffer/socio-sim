// Essai du 29 novembre 2026 : la consommation devrait-elle viser un rapport patrimoine / revenu,
// comme l'absorption du carbone vise un équilibre plutôt qu'un niveau fixe ?
// Mesure avant de construire, en deux parties :
//  1. dans chaque cas, la part du revenu attendu que les ménages auraient dû consommer pour tomber
//     sur la consommation observée, confrontée à leur patrimoine : une pente et une ordonnée par
//     pays. Un mécanisme commun demande qu'elles se ressemblent.
//  2. le patrimoine du modèle confronté à celui qu'Eurostat mesure (France et Allemagne).
//     cd engine && node ../tools/consumption_wealth_trial.ts
import { loadModel } from "../engine/src/load.ts";
import { compileModel } from "../engine/src/engine.ts";

const CASES = ["france_2010", "france_2005", "allemagne_2005", "italie_2005", "suede_2005", "espagne_2005", "pologne_2005"];
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const framed = (name: string) => {
  const spec = loadModel(new URL(`../models/${name}_offre.json`, import.meta.url));
  const sc = spec.scenarios!.cadre!;
  return { spec, start: spec.time!.start!, run: compileModel(spec).run({ steps: spec.view!.steps!, events: sc.events, given: sc.given }) };
};

console.log("cas              années   part consommée requise      patrimoine / revenu      pente   ordonnée  part inscrite");
for (const name of CASES) {
  const { spec, start, run } = framed(name);
  const seen = spec.vars["menages.consumption"]!.observed!;
  const years = Object.keys(seen).map(Number).filter((y) => y > start);
  const share = years.map((y) => seen[y]! / run.series["menages.expected_income"]![y - start]!);
  const ratio = years.map((y) => run.series["menages.wealth"]![y - start]! / run.series["menages.expected_income"]![y - start]!);
  const mx = mean(ratio), my = mean(share);
  const slope = ratio.reduce((s, x, i) => s + (x - mx) * (share[i]! - my), 0) / ratio.reduce((s, x) => s + (x - mx) ** 2, 0);
  const span = (a: number[]) => `${a[0]!.toFixed(3)} → ${a[a.length - 1]!.toFixed(3)}`;
  console.log(name.padEnd(16), String(years.length).padStart(4), "  ", span(share).padEnd(22), span(ratio).padEnd(22),
    slope.toFixed(4).padStart(8), (my - slope * mx).toFixed(3).padStart(10), spec.params["menages.consumption_income"]!.value!.toFixed(4).padStart(9));
}

// Eurostat, nasa_10_f_bs, ménages (S14), comptes consolidés, millions d'unités nationales, relevé le
// 29 novembre 2026 : actifs financiers (finpos=ASS, na_item=F) puis engagements (finpos=LIAB).
const EUROSTAT: Record<string, { assets: string; liabilities: string }> = {
  france_2010: {
    assets: "2010:4077827;2011:4117668;2012:4278915;2013:4463749;2014:4663594;2015:4888699;2016:5228654;2017:5469417;2018:5428435;2019:5926687;2020:6223341;2021:6728700;2022:6393779;2023:6885221;2024:7047270",
    liabilities: "2010:1404310;2011:1450473;2012:1419789;2013:1445478;2014:1478913;2015:1530113;2016:1576739;2017:1658791;2018:1733895;2019:1797078;2020:1878809;2021:1968313;2022:2058666;2023:2087506;2024:2073786" },
  allemagne_2005: {
    assets: "2005:4061578;2006:4060260;2007:4280065;2008:4090671;2009:4253213;2010:4424050;2011:4466357;2012:4679592;2013:4902805;2014:5140839;2015:5394244;2016:5920891;2017:6287757;2018:6556435;2019:7128453;2020:7589543;2021:8152910;2022:7903170;2023:8440741;2024:9097576",
    liabilities: "2005:1552872;2006:1551232;2007:1531394;2008:1517231;2009:1515077;2010:1519878;2011:1537364;2012:1554228;2013:1565629;2014:1587486;2015:1622304;2016:1670725;2017:1728980;2018:1758153;2019:1842736;2020:1917416;2021:2017712;2022:2105222;2023:2122848;2024:2136502" },
};
const parse = (s: string) => Object.fromEntries(s.split(";").map((p) => [Number(p.split(":")[0]), Number(p.split(":")[1]) / 1000]));
console.log("\npatrimoine des ménages, en multiples du PIB : ce que le modèle en fait, ce qu'Eurostat en mesure");
for (const [name, data] of Object.entries(EUROSTAT)) {
  const { spec, start, run } = framed(name);
  const assets = parse(data.assets), liabilities = parse(data.liabilities);
  const gdp = spec.vars["activite.output"]!.observed!;
  const years = Object.keys(assets).map(Number).filter((y) => gdp[y] !== undefined);
  const row = (y: number) => `${y} : modèle ${(run.series["menages.wealth"]![y - start]! / gdp[y]!).toFixed(2)}`
    + `, actifs bruts ${(assets[y]! / gdp[y]!).toFixed(2)}, position nette ${((assets[y]! - liabilities[y]!) / gdp[y]!).toFixed(2)}`;
  console.log(name.padEnd(16), row(years[0]!), " | ", row(years[years.length - 1]!));
}
