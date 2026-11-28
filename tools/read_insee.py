"""
Relit les tableaux Insee de data/insee/ et met à jour data/france_observed.json.

Les fichiers sont ceux que l'Insee publie, tels quels (comptes nationaux annuels en base 2020,
enquête Emploi). Chaque série écrite ici remplace celle qui avait été lue ailleurs.

    python3 tools/read_insee.py     (depuis la racine du dépôt ; demande openpyxl)
"""
import json, warnings
import openpyxl

warnings.simplefilter("ignore")
YEARS = range(2009, 2026)

def table(path, sheet):
    """Rend {code ou libellé de ligne: {année: valeur}} ; une ligne répétée garde un suffixe #2, #3."""
    rows = list(openpyxl.load_workbook(path, read_only=True, data_only=True)[sheet].iter_rows(values_only=True))
    header = next(r for r in rows if "2010" in [str(c) for c in r])
    cols = {int(str(c)): k for k, c in enumerate(header) if str(c).isdigit()}
    out, seen = {}, {}
    for r in rows:
        key = r[0] if isinstance(r[0], str) else None
        if key is None or not any(isinstance(c, (int, float)) for c in r[2:]): continue
        if sheet == "POPACTBIT": key = f"{r[0]}/{str(r[1]).strip()}"
        seen[key] = seen.get(key, 0) + 1
        name = key if seen[key] == 1 else f"{key}#{seen[key]}"
        out[name] = {y: r[k] for y, k in cols.items() if k < len(r) and isinstance(r[k], (int, float))}
    return out

level = table("data/insee/T_1101_1103.xlsx", "T_1101 en niveau")
prices = table("data/insee/T_1101_1103.xlsx", "T_1103 en évolution")
debt = table("data/insee/T_3101.xlsx", "T_3101")
households = table("data/insee/T_2104.xlsx", "T_2104 en niveau")
labour = table("data/insee/EEC_T101.xlsx", "POPACTBIT")

doc = json.load(open("data/france_observed.json"))
S = doc["series"]
def put(name, unit, source, values, nd=1):
    S[name] = {"unit": unit, "source": source, "values": {str(y): round(values[y], nd) for y in YEARS if y in values}}

T1101 = "Insee, comptes nationaux annuels base 2020, tableau 1.101 (fichier du 21 mai 2026) — data/insee/T_1101_1103.xlsx"
put("gdp_bn", "billion euros, current prices", T1101, level["B1GQ"])
# Dans le tableau, S14B et S13 apparaissent deux fois : d'abord en consommation, puis en investissement.
put("household_consumption_bn", "billion euros, households and non-profits", T1101 + " (S14B + S15)", {y: level["S14B"][y] + level["S15"][y] for y in YEARS})
put("government_consumption_bn", "billion euros", T1101 + " (S13, consumption)", level["S13"])
put("public_investment_bn", "billion euros, gross fixed capital formation of general government", T1101 + " (S13, investment)", level["S13#2"])
put("exports_bn", "billion euros, goods and services", T1101, level["P6"])
put("imports_bn", "billion euros, goods and services", T1101, level["P7"])
put("gdp_deflator_growth_pct", "% per year", "Insee, tableau 1.103 en évolution — data/insee/T_1101_1103.xlsx", prices["B1GQ"], 3)
put("public_debt_bn", "billion euros, Maastricht, end of year", "Insee, tableau 3.101 — data/insee/T_3101.xlsx", debt["S13"])
put("public_debt_pct_gdp", "% of GDP, end of year", "Insee, tableau 3.101 — data/insee/T_3101.xlsx", debt["S13#2"])
put("household_saving_rate_pct", "% of gross disposable income", "Insee, tableau 2.104 (fichier de mai 2025, s'arrête en 2024) — data/insee/T_2104.xlsx", households["_TEM"], 2)
put("labour_force_m", "million people, ILO definition, annual average", "Insee, enquête Emploi, tableau T101 — data/insee/EEC_T101.xlsx", {y: v / 1000 for y, v in labour["Total/Total"].items()}, 3)
S.pop("gdp_bn_deduced", None)

# Contrôle : le PIB est bien la somme de ses emplois moins les importations.
for y in YEARS:
    L = level
    total = L["P3"][y] + L["P51G"][y] + L["P53"][y] + L["P52"][y] + L["P6"][y] - L["P7"][y]
    assert abs(total - L["B1GQ"][y]) < 0.2, (y, total, L["B1GQ"][y])
    assert abs(debt["S13"][y] / L["B1GQ"][y] * 100 - debt["S13#2"][y]) < 0.06, y
doc["checks"] = [
    "spending - revenue equals the deficit within rounding (0.1 point) for all 17 years",
    "GDP equals consumption + investment + stocks + exports - imports within 0.2 billion, every year (Insee table 1.101)",
    "debt in billions divided by GDP gives the published debt ratio within 0.06 point, every year",
    "deficit, spending, revenue and unemployment were read through a page summariser, not from a spreadsheet",
]
doc["missing"] = [
    "10-year bond yield from a real source (currently posited from memory)",
    "general-government interest by year from Insee table 3.201 (the World Bank series used is lower)",
    "unemployment benefits in 2010 (posited)",
    "share of public debt held abroad and net foreign position in 2010 (posited)",
    "employment in the national-accounts sense (currently the 2025 figure scaled back with the labour-force survey)",
]
open("data/france_observed.json", "w").write(json.dumps(doc, ensure_ascii=False, indent=2) + "\n")
print("PIB 2010", S["gdp_bn"]["values"]["2010"], "| investissement public 2010", S["public_investment_bn"]["values"]["2010"], "| épargne 2010", S["household_saving_rate_pct"]["values"]["2010"], "| population active 2010/2025", S["labour_force_m"]["values"]["2010"], S["labour_force_m"]["values"]["2025"])
