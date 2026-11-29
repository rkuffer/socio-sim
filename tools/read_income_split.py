#!/usr/bin/env python3
"""Lit data/collected/income_split.json et en tire, pour chaque cas, le partage du PIB par revenus et
les taux d'imposition par assiette. Écrit data/income_split.json. Rien n'est posé ici : tout est mesuré,
sauf ce que les commentaires signalent comme déduit.
    python3 tools/read_income_split.py
Conventions suivies (comptabilité nationale, les mêmes dans les onze cas) :
  PIB = salaires (D1) + excédent brut et revenu mixte (B2A3G) + impôts nets sur la production (D2X3).
  L'État reçoit D2 brut ; la différence D2 − D2X3 est le montant des subventions aux producteurs.
  Les ménages paient D5 (part « ménages » des comptes de secteur) et les cotisations D61 ;
  les entreprises paient le reste de D5 et les impôts sur la production.
  Le reste des recettes publiques (revenus de la propriété, ventes de services, et les subventions
  qui sortent du total par construction) est un résidu, marqué déduit.
"""
import json, sys

CASES = {"france": [2010, 2005], "allemagne": [2005], "italie": [2005], "suede": [2005], "espagne": [2005],
         "pologne": [2005], "tchequie": [2005], "hongrie": [2005], "japon": [2005], "etatsunis": [2005]}
DATA = {"france": "data/france_observed.json", "allemagne": "data/germany_observed.json",
        "italie": "data/italy_observed.json", "suede": "data/sweden_observed.json",
        "espagne": "data/spain_observed.json", "pologne": "data/poland_observed.json",
        "tchequie": "data/czechia_observed.json", "hongrie": "data/hungary_observed.json",
        "japon": "data/japan_observed.json", "etatsunis": "data/united_states_observed.json"}
src = json.load(open("data/collected/income_split.json"))
out = {"about": "Partage du PIB par revenus et taux d'imposition par assiette, par pays. Écrit par "
                "tools/read_income_split.py depuis data/collected/income_split.json.",
       "sources": src["sources"], "pays": {}}
for country, starts in CASES.items():
    obs = json.load(open(DATA[country]))["series"]
    G = {int(y): v for y, v in obs["gdp_bn"]["values"].items()}
    REV = {int(y): v for y, v in obs["public_revenue_pct_gdp"]["values"].items()}
    # Parts du PIB : mesurées en points de PIB (Europe) ou tirées des montants (OCDE).
    if country in src["income_shares_pc_gdp"]:
        inc = {n: {int(y): v / 100 for y, v in d.items()} for n, d in src["income_shares_pc_gdp"][country].items()}
    else:
        m = src["income_mio_nac"][country]
        inc = {n: {int(y): v / 1000 / G[int(y)] for y, v in d.items() if int(y) in G} for n, d in m.items()}
    if country in src["tax_receipts_pc_gdp"]:
        tax = {n: {int(y): v / 100 for y, v in d.items()} for n, d in src["tax_receipts_pc_gdp"][country].items()}
    else:
        m = src["tax_receipts_mio_nac"][country]
        tax = {n: {int(y): v / 1000 / G[int(y)] for y, v in d.items() if int(y) in G} for n, d in m.items()}
    hh5 = {int(y): v / 1000 / G[int(y)] for y, v in src["household_income_taxes_mio_nac"][country].items() if int(y) in G}
    years = sorted(set(inc["D1"]) & set(tax["D2"]) & set(hh5) & set(REV))
    r = lambda v: round(v, 5)
    row = {
        "wage_share": {y: r(inc["D1"][y]) for y in years},
        "net_production_tax_share": {y: r(inc["D2X3"][y]) for y in years},
        "production_tax_share": {y: r(tax["D2"][y]) for y in years},
        "subsidy_share": {y: r(tax["D2"][y] - inc["D2X3"][y]) for y in years},
        "contribution_rate": {y: r(tax["D61"][y] / inc["D1"][y]) for y in years},
        "household_income_tax_share": {y: r(hh5[y]) for y in years},
        "firm_tax_share": {y: r(max(0.0, tax["D5"][y] - hh5[y]) + tax.get("D91", {}).get(y, 0.0)) for y in years},
        "other_revenue_share": {y: r(REV[y] / 100 - tax["D2"][y] - tax["D5"][y] - tax["D61"][y] - tax.get("D91", {}).get(y, 0.0)) for y in years},
    }
    out["pays"][country] = row
json.dump(out, open("data/income_split.json", "w"), ensure_ascii=False, indent=1)
print(f"{'cas':11s} {'année':>5s}  salaires  impôts prod.  subv.  cotis./sal.  IR mén.  impôts entr.  autres rec.")
for country, starts in CASES.items():
    row = out["pays"][country]
    for y in starts:
        f = lambda k: row[k].get(y, float('nan'))
        print(f"{country:11s} {y:5d}  {f('wage_share'):8.3f}  {f('net_production_tax_share'):12.3f}  "
              f"{f('subsidy_share'):5.3f}  {f('contribution_rate'):11.3f}  {f('household_income_tax_share'):7.3f}  "
              f"{f('firm_tax_share'):12.3f}  {f('other_revenue_share'):11.3f}")
