"""
Écrit data/<pays>_observed.json pour un pays ajouté après la France et l'Allemagne.

Deux sources : data/collected/<pays>.json (comptes nationaux de la Banque mondiale et taux
d'épargne d'Eurostat, relevés à la main parce que ces deux API ne répondent pas aux scripts)
et les fichiers Eurostat de data/eurostat/ (comptes publics, dette, taux à dix ans).
Tout est en monnaie nationale, en milliards.

    python3 tools/read_country.py italie     (depuis la racine du dépôt ; demande openpyxl)
"""
import json, sys
from read_eurostat import main, edp, yields

PAYS = {
    "italie": {"file": "italy", "eurostat": "Italy", "geo": "IT", "name": "Italian"},
    "suede": {"file": "sweden", "eurostat": "Sweden", "geo": "SE", "name": "Swedish"},
    "espagne": {"file": "spain", "eurostat": "Spain", "geo": "ES", "name": "Spanish"},
    "pologne": {"file": "poland", "eurostat": "Poland", "geo": "PL", "name": "Polish"},
    "tchequie": {"file": "czechia", "eurostat": "Czechia", "geo": "CZ", "name": "Czech"},
    "hongrie": {"file": "hungary", "eurostat": "Hungary", "geo": "HU", "name": "Hungarian"},
}
key = next((a for a in sys.argv[1:] if a in PAYS), None)
if key is None: sys.exit("pays attendu : " + ", ".join(PAYS))
P = PAYS[key]
raw = json.load(open(f"data/collected/{P['file']}.json"))
money = raw["currency"]
bn = {"euro": "billion euros", "krona": "billion kronor", "zloty": "billion zlotys", "koruna": "billion korunas", "forint": "billion forints"}[money]
FIRST = 2004

series = {}
if "worldbank" in raw:
    wb = raw["worldbank"]["indicators"]
    def world_bank(name, code, unit, scale, digits):
        series[name] = {"unit": unit, "source": f"World Bank, World Development Indicators, indicator {code}, read {raw['read']} (database updated {raw['worldbank']['database_updated']}) — https://api.worldbank.org/v2/country/{P['geo']}/indicator/{code}",
                        "values": {y: round(v * scale, digits) for y, v in sorted(wb[code].items()) if int(y) >= FIRST}}
    world_bank("gdp_bn", "NY.GDP.MKTP.CN", f"{bn}, current prices", 1e-9, 1)
    world_bank("household_consumption_bn", "NE.CON.PRVT.CN", f"{bn}, households and non-profits", 1e-9, 1)
    world_bank("government_consumption_bn", "NE.CON.GOVT.CN", bn, 1e-9, 1)
    world_bank("exports_bn", "NE.EXP.GNFS.CN", f"{bn}, goods and services", 1e-9, 1)
    world_bank("imports_bn", "NE.IMP.GNFS.CN", f"{bn}, goods and services", 1e-9, 1)
    world_bank("imports_volume_bn", "NE.IMP.GNFS.KN", f"{bn} at constant prices", 1e-9, 1)
    world_bank("gdp_deflator_growth_pct", "NY.GDP.DEFL.KD.ZG", "% per year", 1, 3)
    world_bank("labour_force_m", "SL.TLF.TOTL.IN", "million people, ILO modelled estimate", 1e-6, 3)
    world_bank("unemployment_rate_pct", "SL.UEM.TOTL.ZS", "% of labour force, ILO modelled estimate", 1, 3)
    price = {y: wb["NE.IMP.GNFS.CN"][y] / wb["NE.IMP.GNFS.KN"][y] for y in wb["NE.IMP.GNFS.CN"]}
    NATIONAL = "National accounts from the World Bank"
else:
    # Tout Eurostat : comptes nationaux (nama_10_gdp) et marché du travail (enquête emploi).
    na, lab = raw["eurostat_national_accounts"], raw.get("eurostat_labour") or raw["labour"]
    def eurostat(name, code, unit):
        series[name] = {"unit": unit, "source": f"Eurostat, nama_10_gdp, {code.replace('.', ', ')}, read {raw['read']} (data of {na['updated']}) — {na['url']}",
                        "values": {y: round(v / 1000, 1) for y, v in sorted(na["series"][code].items()) if int(y) >= FIRST}}
    eurostat("gdp_bn", "B1GQ.CP_MNAC", f"{bn}, current prices")
    eurostat("household_consumption_bn", "P31_S14_S15.CP_MNAC", f"{bn}, households and non-profits")
    eurostat("government_consumption_bn", "P3_S13.CP_MNAC", bn)
    eurostat("exports_bn", "P6.CP_MNAC", f"{bn}, goods and services")
    eurostat("imports_bn", "P7.CP_MNAC", f"{bn}, goods and services")
    eurostat("imports_volume_bn", "P7.CLV20_MNAC", f"{bn} at 2020 prices (chain-linked)")
    deflator = {y: na["series"]["B1GQ.CP_MNAC"][y] / na["series"]["B1GQ.CLV20_MNAC"][y] for y in na["series"]["B1GQ.CP_MNAC"]}
    series["gdp_deflator_growth_pct"] = {"unit": "% per year", "source": "DEDUCED: GDP at current prices divided by GDP in chain-linked volumes (Eurostat, nama_10_gdp), year on year",
                                         "values": {y: round((deflator[y] / deflator[str(int(y) - 1)] - 1) * 100, 3) for y in sorted(deflator) if str(int(y) - 1) in deflator and int(y) >= FIRST}}
    if "eurostat_labour" in raw:
        lf_unit, u_unit = "million people aged 15 to 64, labour force survey", "% of the labour force aged 15 to 74, labour force survey"
        lf_source, u_source = f"Eurostat, lfsi_emp_a, persons in the labour force, read {raw['read']} (data of {lab['updated']}). {lab['note']}", f"Eurostat, une_rt_a, read {raw['read']} (data of {lab['updated']})"
    else:
        lf_unit, u_unit = lab["lf_unit"], lab["u_unit"]
        lf_source = u_source = f"{lab['source']}, read {raw['read']} (database updated {lab['updated']})"
    series["labour_force_m"] = {"unit": lf_unit, "source": lf_source, "values": {y: round(v / 1000, 3) for y, v in sorted(lab["labour_force_ths"].items()) if int(y) >= FIRST}}
    series["unemployment_rate_pct"] = {"unit": u_unit, "source": u_source, "values": {y: v for y, v in sorted(lab["unemployment_rate_pct"].items()) if int(y) >= FIRST}}
    price = {y: na["series"]["P7.CP_MNAC"][y] / na["series"]["P7.CLV20_MNAC"][y] for y in na["series"]["P7.CP_MNAC"]}
    NATIONAL = "National accounts from Eurostat, labour market from " + ("Eurostat" if "eurostat_labour" in raw else "the World Bank")
series["import_price_growth_pct"] = {"unit": "% per year", "source": "DEDUCED: imports at current prices divided by imports at constant prices, year on year",
                                     "values": {y: round((price[y] / price[str(int(y) - 1)] - 1) * 100, 3) for y in sorted(price) if int(y) > FIRST}}

GOV = "Eurostat, gov_10a_main, general government, million units of national currency (data of 21 October 2026, extracted 28 November 2026) — data/eurostat/gov_10a_main.xlsx"
def public(name, unit, item, sign=1):
    values = main[("Million units of national currency", "General government", item)][P["eurostat"]]
    series[name] = {"unit": unit, "source": GOV + f", item « {item} »", "values": {str(y): round(sign * v / 1000, 1) for y, v in sorted(values.items())}}
public("public_spending_bn", f"{bn}, total expenditure of general government", "Total general government expenditure")
public("public_revenue_bn", f"{bn}, total revenue of general government", "Total general government revenue")
public("deficit_bn", f"{bn}, net borrowing of general government", "Net lending (+)/net borrowing (-)", -1)
public("interest_payments_bn", f"{bn}, interest paid by general government", "Interest, expenditure")
public("public_investment_bn", f"{bn}, gross fixed capital formation of general government", "Gross fixed capital formation")
public("social_benefits_bn", f"{bn}, social benefits other than in kind", "Social benefits other than social transfers in kind, expenditure")
debt = {y: v / 1000 for y, v in edp[f"A,MIO_NAC,S13,GD,{P['geo']}"].items() if y >= FIRST}
series["public_debt_bn"] = {"unit": f"{bn}, Maastricht, end of year", "source": "Eurostat, gov_10dd_edpt1, general government, national currency (data file supplied 28 November 2026) — data/eurostat/gov_10dd_edpt1.tsv.gz, item GD",
                            "values": {str(y): round(v, 1) for y, v in debt.items()}}
series["bond_yield_10y_pct"] = {"unit": "% per year, annual average, 10-year government bonds (EMU convergence criterion)",
                                "source": "Eurostat, irt_lt_mcby_a (data file supplied 28 November 2026) — data/eurostat/irt_lt_mcby_a.tsv.gz",
                                "values": {str(y): round(v, 3) for y, v in yields[f"A,MCBY,{P['geo']}"].items() if y >= FIRST}}
S = lambda n: {int(y): v for y, v in series[n]["values"].items()}
gdp = S("gdp_bn")
def ratio(name, unit, values):
    series[name] = {"unit": unit, "source": "DEDUCED: the series in billions divided by GDP", "values": {str(y): round(values[y] / gdp[y] * 100, 2) for y in sorted(values) if y in gdp}}
ratio("public_debt_pct_gdp", "% of GDP, end of year", debt)
ratio("public_spending_pct_gdp", "% of GDP", S("public_spending_bn"))
ratio("public_revenue_pct_gdp", "% of GDP", S("public_revenue_bn"))
ratio("deficit_pct_gdp", "% of GDP", S("deficit_bn"))
saving = raw["eurostat_saving_rate"]
series["household_saving_rate_pct"] = {"unit": "% of gross disposable income (gross saving rate, B8G/(B6G+D8Net))",
    "source": f"Eurostat, nasa_10_ki, gross household saving rate (SRG_S14_S15), sector S14_S15, read {raw['read']} — {saving['url']}" + (f" ({saving['note']})" if saving.get("note") else ""),
    "values": {y: v for y, v in sorted(saving["values"].items()) if int(y) >= 2000}}

# Recoupements entre sources.
gdp_edp = {y: v / 1000 for y, v in edp[f"A,MIO_NAC,S1,B1GQ,{P['geo']}"].items() if y in gdp}
gaps = {y: gdp[y] / gdp_edp[y] - 1 for y in gdp_edp}
worst = max(gaps, key=lambda y: abs(gaps[y]))
for y in S("deficit_bn"): assert abs(S("public_spending_bn")[y] - S("public_revenue_bn")[y] - S("deficit_bn")[y]) < 0.5, y
d41 = {y: v / 1000 for y, v in edp[f"A,MIO_NAC,S13,D41PAY,{P['geo']}"].items() if y in S("interest_payments_bn")}
interest = max(abs(d41[y] - S("interest_payments_bn")[y]) / S("interest_payments_bn")[y] for y in d41)
doc = {
    "about": f"Observed {P['name']} series for a back-test. {NATIONAL}; public accounts, debt, bond yields and the household saving rate from Eurostat. In {bn}.",
    "collected": raw["read"],
    "note": "Written by tools/read_country.py from data/collected/ and data/eurostat/. Do not edit by hand.",
    "series": series,
    "checks": [
        f"GDP: the national accounts used here against Eurostat's EDP table, largest gap {gaps[worst] * 100:+.1f} % (in {worst}); components and GDP are kept from the same source",
        "public spending - revenue equals net borrowing within 0.5 billion, every year (Eurostat)",
        f"interest paid: the two Eurostat tables differ by {interest * 100:.1f} % at most",
    ],
    "missing": ["unemployment benefits, foreign share of public debt and net foreign position in the start year (posited in tools/build_backtest.py)"],
}
open(f"data/{P['file']}_observed.json", "w").write(json.dumps(doc, ensure_ascii=False, indent=2) + "\n")
for c in doc["checks"]: print("-", c)
for n in ("gdp_bn", "public_spending_pct_gdp", "public_revenue_pct_gdp", "public_debt_pct_gdp", "bond_yield_10y_pct", "interest_payments_bn", "import_price_growth_pct"):
    print(n, {y: S(n)[y] for y in (2005, 2012, 2019, 2022, 2025) if y in S(n)})
