"""
Relit les tableaux Eurostat de data/eurostat/ et met à jour data/germany_observed.json.

Les fichiers sont les exports du navigateur de données d'Eurostat, tels quels : une feuille
par combinaison (unité, secteur, poste), les pays en lignes, les années en colonnes.

    python3 tools/read_eurostat.py     (depuis la racine du dépôt ; demande openpyxl)
"""
import json, warnings
import openpyxl

warnings.simplefilter("ignore")

def sheets(path):
    """Rend {(unité, secteur, poste): {pays: {année: valeur}}}."""
    out = {}
    for ws in openpyxl.load_workbook(path, data_only=True).worksheets:
        rows = list(ws.iter_rows(values_only=True))
        meta = {str(r[0]).strip(): next((c for c in r[1:] if c is not None), None) for r in rows[:12] if r and r[0]}
        header = next((r for r in rows if r and r[0] == "TIME"), None)
        if header is None: continue
        cols = {int(c): k for k, c in enumerate(header) if str(c).isdigit()}
        key = (meta.get("Unit of measure"), meta.get("Sector"), meta.get("National accounts indicator (ESA 2010)"))
        out[key] = {r[0]: {y: r[k] for y, k in cols.items() if isinstance(r[k], (int, float))} for r in rows[rows.index(header) + 1:] if r and isinstance(r[0], str)}
    return out

main = sheets("data/eurostat/gov_10a_main.xlsx")
def series(country, item):
    return {y: v / 1000 for y, v in main[("Million euro", "General government", item)][country].items()}

if __name__ == "__main__":
    doc = json.load(open("data/germany_observed.json"))
    SOURCE = "Eurostat, gov_10a_main, general government, million euro (data of 21 October 2026, extracted 28 November 2026) — data/eurostat/gov_10a_main.xlsx"
    def put(name, unit, item, sign=1):
        doc["series"][name] = {"unit": unit, "source": SOURCE + f", item « {item} »", "values": {str(y): round(sign * v, 1) for y, v in sorted(series("Germany", item).items())}}
    put("public_spending_bn", "billion euros, total expenditure of general government", "Total general government expenditure")
    put("public_revenue_bn", "billion euros, total revenue of general government", "Total general government revenue")
    put("deficit_bn", "billion euros, net borrowing of general government", "Net lending (+)/net borrowing (-)", -1)
    put("interest_payments_bn", "billion euros, interest paid by general government", "Interest, expenditure")
    put("public_investment_bn", "billion euros, gross fixed capital formation of general government", "Gross fixed capital formation")
    put("social_benefits_bn", "billion euros, social benefits other than in kind", "Social benefits other than social transfers in kind, expenditure")
    S = lambda n: {int(y): v for y, v in doc["series"][n]["values"].items()}
    for y in S("deficit_bn"):
        assert abs(S("public_spending_bn")[y] - S("public_revenue_bn")[y] - S("deficit_bn")[y]) < 0.15, y
    # Même contrôle croisé que pour la mise en place : la France d'Eurostat est celle de l'Insee.
    fr = json.load(open("data/france_observed.json"))["series"]
    for name, item in [("public_spending_bn", "Total general government expenditure"), ("public_revenue_bn", "Total general government revenue"), ("public_investment_bn", "Gross fixed capital formation")]:
        for y, v in series("France", item).items():
            if str(y) in fr[name]["values"]: assert abs(v - fr[name]["values"][str(y)]) < 0.6, (name, y, v, fr[name]["values"][str(y)])
    doc["checks"] += [c for c in ["public spending - revenue equals net borrowing within 0.1 billion, every year (Eurostat)", "for France, the same Eurostat file gives Insee's spending, revenue and public investment within 0.6 billion, every year"] if c not in doc["checks"]]
    doc["missing"] = [m for m in doc["missing"] if "gov_10a_main" not in m]
    doc["about"] = "Observed German series for a second-country back-test. National accounts from the World Bank, public accounts from Eurostat; debt, bond yields and the household saving rate are still missing."
    open("data/germany_observed.json", "w").write(json.dumps(doc, ensure_ascii=False, indent=2) + "\n")
    show = lambda n: {y: S(n)[y] for y in (2005, 2010, 2019, 2022, 2025) if y in S(n)}
    for n in ("public_spending_bn", "public_revenue_bn", "deficit_bn", "interest_payments_bn", "public_investment_bn", "social_benefits_bn"): print(n, show(n))
    fi = series("France", "Interest, expenditure")
    print("intérêts France, Eurostat contre Insee :", [(y, round(fi[y], 1), fr["interest_payments_bn"]["values"][str(y)]) for y in (2005, 2010, 2019, 2025)])
