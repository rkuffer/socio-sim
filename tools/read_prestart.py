"""
Écrit data/pre_start.json : ce qu'on savait AVANT l'année de départ d'un test historique.

Sert à poser les anticipations de départ sans regarder la suite : la hausse des prix et la
croissance attendues sont les moyennes des cinq années qui mènent au départ, et l'investissement
« habituel » est la part moyenne des cinq années précédentes.

    python3 tools/read_prestart.py     (depuis la racine du dépôt ; demande openpyxl)

France : tableaux Insee de data/insee/, qui remontent à 1949. L'investissement privé y est
calculé comme dans les tests (PIB − consommation − dépense publique − exportations + importations).
Allemagne : Banque mondiale, relevé le 28 novembre 2026. Faute des composantes avant 2004,
l'investissement est la formation brute de capital totale (NE.GDI.TOTL.ZS), public compris.
"""
import json, os, warnings
import openpyxl

warnings.simplefilter("ignore")

def table(sheet):
    rows = list(openpyxl.load_workbook("data/insee/T_1101_1103.xlsx", read_only=True, data_only=True)[sheet].iter_rows(values_only=True))
    header = next(r for r in rows if "2010" in [str(c) for c in r])
    cols = {int(str(c)): k for k, c in enumerate(header) if str(c).isdigit()}
    out, seen = {}, {}
    for r in rows:
        key = r[0] if isinstance(r[0], str) else None
        if key is None or not any(isinstance(c, (int, float)) for c in r[2:]): continue
        seen[key] = seen.get(key, 0) + 1
        out[key if seen[key] == 1 else f"{key}#{seen[key]}"] = {y: r[k] for y, k in cols.items() if k < len(r) and isinstance(r[k], (int, float))}
    return out

L, P = table("T_1101 en niveau"), table("T_1103 en évolution")
YEARS = range(1999, 2011)
france = {
    "gdp_bn": {y: round(L["B1GQ"][y], 1) for y in YEARS},
    "gdp_deflator_growth_pct": {y: round(P["B1GQ"][y], 3) for y in YEARS},
    # S13 apparaît deux fois dans le tableau : consommation, puis investissement.
    "investment_share_pct": {y: round(100 * (L["B1GQ"][y] - L["S14B"][y] - L["S15"][y] - L["S13"][y] - L["S13#2"][y] - L["P6"][y] + L["P7"][y]) / L["B1GQ"][y], 2) for y in YEARS},
}
germany = {
    "gdp_bn": {2000: 2129.66, 2001: 2195.53, 2002: 2223.36, 2003: 2240.81, 2004: 2293.04, 2005: 2325.71},
    "gdp_deflator_growth_pct": {2000: -0.343, 2001: 1.433, 2002: 1.499, 2003: 1.322, 2004: 1.155, 2005: 0.535},
    "investment_share_pct": {2000: 23.96, 2001: 22.76, 2002: 20.15, 2003: 19.58, 2004: 19.02, 2005: 18.74},
}

def collected(name):
    """Un pays relevé à la main (data/collected/) : formation brute de capital totale, public compris."""
    raw = json.load(open(f"data/collected/{name}.json"))
    years = range(2000, 2006)
    if "worldbank" in raw:
        wb = raw["worldbank"]["indicators"]
        gdp, capital = wb["NY.GDP.MKTP.CN"], wb["NE.GDI.TOTL.CN"]
        prices = {y: wb["NY.GDP.DEFL.KD.ZG"][str(y)] for y in years}
    else:
        na = (raw.get("eurostat_national_accounts") or raw["national_accounts"])["series"]
        gdp, capital = na["B1GQ.CP_MNAC"], na["P5G.CP_MNAC"]
        level = lambda y: gdp[str(y)] / na["B1GQ.CLV20_MNAC"][str(y)]
        prices = {y: (level(y) / level(y - 1) - 1) * 100 for y in years if str(y - 1) in gdp}
    scale = 1e9 if "worldbank" in raw else 1e3
    return {
        "gdp_bn": {y: round(gdp[str(y)] / scale, 2) for y in years},
        "gdp_deflator_growth_pct": {y: round(v, 3) for y, v in prices.items()},
        "investment_share_pct": {y: round(100 * capital[str(y)] / gdp[str(y)], 2) for y in years},
    }
OTHERS = {"italie": "italy", "suede": "sweden", "espagne": "spain", "pologne": "poland", "tchequie": "czechia", "hongrie": "hungary", "japon": "japan", "etatsunis": "united_states"}
others = {key: collected(name) for key, name in OTHERS.items() if os.path.exists(f"data/collected/{name}.json")}

def rule(series, start):
    """Les trois valeurs de départ, calculées avec ce qu'on connaissait l'année de départ."""
    share = series["investment_share_pct"]
    usual = sum(share[y] for y in range(start - 5, start)) / 5
    return {
        "expected_inflation": round(sum(series["gdp_deflator_growth_pct"][y] for y in range(start - 4, start + 1)) / 500, 4),
        "expected_growth": round((series["gdp_bn"][start] / series["gdp_bn"][start - 5]) ** 0.2 - 1, 4),
        "investment_slack": round(1 - share[start] / usual, 4),
    }

doc = {
    "about": "Ce qu'on savait avant l'année de départ des tests historiques. Écrit par tools/read_prestart.py.",
    "sources": {
        "france": "Insee, comptes nationaux annuels base 2020, tableaux 1.101 et 1.103 — data/insee/T_1101_1103.xlsx",
        "germany": "World Bank, World Development Indicators (NY.GDP.MKTP.CN, NY.GDP.DEFL.KD.ZG, NE.GDI.TOTL.ZS), read 28 November 2026",
        **{OTHERS[key]: f"World Bank or Eurostat national accounts, as collected — data/collected/{OTHERS[key]}.json" for key in others},
    },
    "note": "investment_share_pct: France, private investment as the residual used in the back-tests; Germany and the countries added later, total gross capital formation, public included (components before 2004 were not collected).",
    "series": {"france": {k: {str(y): v for y, v in s.items()} for k, s in france.items()}, "germany": {k: {str(y): v for y, v in s.items()} for k, s in germany.items()},
               **{OTHERS[key]: {k: {str(y): v for y, v in s.items()} for k, s in data.items()} for key, data in others.items()}},
    "rule": {"france_2005": rule(france, 2005), "france_2010": rule(france, 2010), "allemagne_2005": rule(germany, 2005), **{f"{key}_2005": rule(data, 2005) for key, data in others.items()}},
}
open("data/pre_start.json", "w").write(json.dumps(doc, ensure_ascii=False, indent=2) + "\n")
print(json.dumps(doc["rule"], indent=1))
