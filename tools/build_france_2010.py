"""
Construit models/france_2010.json : le modèle France recalé sur 2010, pour le
comparer à ce qui s'est réellement passé jusqu'en 2025.

Il réutilise les six blocs de models/blocks/france/ sans toucher à une formule :
seuls changent les valeurs de départ, les conditions extérieures et les valeurs
observées. Les données viennent de data/france_observed.json ; ce qui est posé
faute de source est rassemblé ci-dessous sous POSÉ.

    python3 tools/build_france_2010.py     (depuis la racine du dépôt)
"""
import json

D = json.load(open("data/france_observed.json"))["series"]
S = lambda name: {int(y): v for y, v in D[name]["values"].items() if v is not None}
YEARS = list(range(2010, 2026))
GDP, GI = S("gdp_bn"), S("public_investment_bn")
C, GC, X, M = S("household_consumption_bn"), S("government_consumption_bn"), S("exports_bn"), S("imports_bn")
DEFL, LF = S("gdp_deflator_growth_pct"), S("labour_force_m")
SPEND, REV, DEF = S("public_spending_pct_gdp"), S("public_revenue_pct_gdp"), S("deficit_pct_gdp")
DEBT, DEBT_PCT, U = S("public_debt_bn"), S("public_debt_pct_gdp"), S("unemployment_rate_pct")
INT = S("interest_payments_bn")
RATE = S("bond_yield_10y_pct")

# ---------------------------------------------------------------- POSÉ, faute de source lue
SAVING_RATE = S("household_saving_rate_pct")[2010] / 100   # lu : Insee, tableau 2.104
BENEFITS = 30.0             # indemnités de chômage en 2010, Md€
FOREIGN = 0.55              # part de la dette publique détenue à l'étranger
NIIP = -200.0               # position extérieure nette de la France fin 2010, Md€
EMPLOYMENT_2025 = 30.5      # emploi du modèle 2025, pour garder la même mesure de l'emploi

# ---------------------------------------------------------------- tendances 2010-2025 (déduites des séries)
n = 15
avg = lambda a, b: (b / a) ** (1 / n) - 1
nominal = avg(GDP[2010], GDP[2025])
inflation = sum(DEFL[y] for y in range(2011, 2026)) / n / 100
employed = lambda y: LF[y] * (1 - U[y] / 100)
labor = avg(LF[2010], LF[2025])
productivity = nominal - inflation - avg(employed(2010), employed(2025))
world = avg(X[2010], X[2025]) - inflation
trend = labor + productivity + inflation

# ---------------------------------------------------------------- point de départ 2010
Y = GDP[2010]
G = GC[2010] + GI[2010]
I = Y - C[2010] - G - X[2010] + M[2010]
T = REV[2010] / 100 * Y
TR = SPEND[2010] / 100 * Y - G - INT[2010]
YD = C[2010] / (1 - SAVING_RATE)
R = Y + TR + INT[2010] * (1 - FOREIGN) - T - YD
foreign_assets = NIIP + DEBT[2010] * FOREIGN
wealth = SAVING_RATE * YD / trend          # patrimoine stable par rapport au revenu
firm_debt = wealth - DEBT[2010] * (1 - FOREIGN) - foreign_assets
c_w = 0.03
c_y = (C[2010] - c_w * wealth) / YD
kappa = firm_debt / Y
dep = I / (kappa * Y) - trend
E0 = EMPLOYMENT_2025 * employed(2010) / employed(2025)
u0 = U[2010] / 100
LF0 = E0 / (1 - u0)
b0 = BENEFITS / (LF0 * u0)

# ---------------------------------------------------------------- conditions réelles, année par année
# Une croissance datée de l'année y est celle qui mène de y à y+1 : c'est ainsi que le modèle
# fait avancer ses niveaux. La dernière année reprend la précédente.
nxt = lambda y: min(y + 1, 2025)
infl = {y: DEFL[nxt(y)] / 100 for y in YEARS}
lab = {y: LF[nxt(y)] / LF[y] - 1 if y < 2025 else LF[2025] / LF[2024] - 1 for y in YEARS}
wor = {y: (X[y + 1] / X[y] - 1 if y < 2025 else X[2025] / X[2024] - 1) - infl[y] for y in YEARS}
# Les leviers sont des parts du PIB potentiel : on refait le calcul du modèle pour le connaître.
pot, lf, ben = {2010: Y}, {2010: LF0}, {2010: b0}
for y in YEARS[:-1]:
    pot[y + 1] = pot[y] * (1 + productivity + infl[y]) * (1 + lab[y])
    lf[y + 1] = lf[y] * (1 + lab[y])
    ben[y + 1] = ben[y] * (1 + productivity + infl[y])
spend_share, transfer_share = {}, {}
for y in YEARS:
    g = GC[y] + GI[y]
    tr = SPEND[y] / 100 * GDP[y] - g - INT[y]
    spend_share[y] = g / pot[y]
    transfer_share[y] = (tr - ben[y] * lf[y] * U[y] / 100) / pot[y]
r4 = lambda v: round(v, 4)
events = [{"at": y, "set": {
    "inflation": r4(infl[y]), "activite.labor_growth": r4(lab[y]), "exterieur.world_growth": r4(wor[y]),
    "etat.tax_share": r4(REV[y] / 100), "etat.spending_share": r4(spend_share[y]), "etat.transfer_share": r4(transfer_share[y]),
    "dette.base_rate": r4(RATE[y] / 100)}} for y in YEARS]

# Variante de diagnostic : on donne aussi au modèle la part importée observée, qu'il ne sait pas expliquer.
events_trade = [{"at": e["at"], "set": {**e["set"], "exterieur.import_share": r4(M[e["at"]] / (GDP[e["at"]] + M[e["at"]]))}} for e in events]

obs = lambda series, scale=1, nd=1: {str(y): round(series[y] * scale, nd) for y in YEARS if y in series}
P = lambda value, label, doc: {"value": value, "label": label, "doc": doc}
base = json.load(open("models/france.json"))
model = {
  "name": "france_2010",
  "version": 4,
  "title": "France 2010–2025, à l'épreuve des faits",
  "description": "Le modèle France recalé sur les comptes de 2010 et comparé à ce qui s'est réellement passé jusqu'en 2025.",
  "time_unit": "an",
  "time": {"start": 2010, "steps_per_year": 1},
  "guide": [
    "C'est un test, pas une prévision. Les six blocs sont exactement ceux du modèle France : aucune formule n'a été changée. Seuls le point de départ (les comptes de 2010) et les conditions extérieures diffèrent.",
    "Les points sur les courbes sont les valeurs observées. La fiche de chaque indicateur donne l'écart moyen entre la simulation et ces points.",
    "Le scénario « Conditions réelles » donne au modèle, année après année, ce qu'il ne cherche pas à expliquer : la hausse des prix, la population active, la demande étrangère, les taux d'intérêt, et les choix budgétaires effectivement faits (recettes, dépenses, prestations). Le modèle doit alors retrouver le reste : la consommation, l'investissement, les importations, le PIB, le chômage, le déficit et la dette.",
    "Le modèle suppose qu'une part fixe de la demande est importée. C'est faux sur la période : cette part est passée de 22 % en 2010 à 25 % en 2019, puis 28 % en 2022 avec la flambée de l'énergie, avant de revenir à 25,5 %. Le scénario « Conditions réelles, part importée comprise » la lui donne aussi : il sert à voir ce qui reste à expliquer une fois le commerce extérieur mis de côté.",
    "Le scénario « Tendances de 2010 prolongées » ne lui donne rien : la politique de 2010 est maintenue et tout croît à son rythme moyen. C'est la simulation de référence, en pointillés.",
    "Le PIB et ses composantes, les comptes publics, la dette, le taux d'épargne et la population active viennent des tableaux de l'Insee. Restent posés faute de source lue : les indemnités de chômage, la part de la dette détenue à l'étranger, la position extérieure. Les taux d'intérêt sont les moyennes annuelles du TEC 10 de la Banque de France. Le détail est dans data/france_observed.json.",
    "Une croissance datée d'une année est celle qui mène à l'année suivante : la hausse des prix écrite en 2019 est celle de 2020.",
  ],
  "units": base["units"],
  "view": {"steps": 16, "pinned": ["activite.output", "activite.unemployment_rate", "etat.deficit_ratio", "dette.debt_ratio", "menages.consumption"],
           "sweep": {"x": "menages.consumption_income", "y": "entreprises.investment_speed", "z": "activite.unemployment_rate"},
           "start": "reel", "reference_label": "tendances de 2010 prolongées", "money_unit": "Md€", "flow_note": base["view"]["flow_note"]},
  "sectors": base["sectors"],
  "params": {
    "inflation": {**base["params"]["inflation"], "value": r4(inflation), "doc": "La hausse annuelle des prix du PIB. La valeur de départ est la moyenne observée de 2010 à 2025 ; le scénario « Conditions réelles » donne la hausse de chaque année."},
    "productivity_growth": {**base["params"]["productivity_growth"], "value": r4(productivity), "doc": "De combien augmente chaque année ce que produit une personne en emploi, hors hausse des prix. C'est la moyenne observée de 2010 à 2025, gardée constante : elle sert à définir le PIB potentiel."},
  },
  "stocks": {}, "vars": {}, "flows": [],
  "modules": {
    "activite": {"use": "blocks/france/activite", "inputs": base["modules"]["activite"]["inputs"], "with": {
      "output_0": P(round(Y, 1), "PIB de 2010", "La richesse produite en France en 2010, en milliards d'euros. Source : Insee."),
      "employment_0": P(round(E0, 2), "Emploi en 2010", "Le nombre de personnes en emploi en 2010, en millions, mesuré comme dans le modèle 2025 : l'emploi de 2025 ramené à 2010 selon l'évolution observée."),
      "labor_growth": r4(labor), "unemployment_ref": P(u0, "Chômage de référence", "Le taux de chômage de 2010. Il sert à définir le PIB potentiel."),
      "expected_growth_0": P(r4(trend), "Croissance attendue en 2010", "Le rythme de croissance, prix compris, sur lequel ménages et entreprises comptaient. Posé égal à la moyenne observée de 2010 à 2025."),
      "output": {"observed": obs(GDP)}, "unemployment_rate": {"observed": obs(U, 0.01, 3)}}},
    "menages": {"use": "blocks/france/menages", "inputs": base["modules"]["menages"]["inputs"], "with": {
      "income_0": P(round(YD, 1), "Revenu disponible des ménages en 2010", "Déduit de la consommation de 2010 et du taux d'épargne observé cette année-là (15,8 %, Insee)."),
      "consumption_income": r4(c_y), "consumption": {"observed": obs(C)}}},
    "entreprises": {"use": "blocks/france/entreprises", "inputs": base["modules"]["entreprises"]["inputs"], "with": {
      "firm_debt_0": P(round(firm_debt, 1), "Créances des ménages sur les entreprises fin 2010", "Déduit, pas mesuré : choisi pour que le patrimoine des ménages reste stable par rapport à leur revenu."),
      "retained_share": round(R / Y, 5), "capital_ratio": round(kappa, 3), "depreciation": r4(dep)}},
    "etat": {"use": "blocks/france/etat", "inputs": base["modules"]["etat"]["inputs"], "with": {
      "spending_share": {"value": r4(spend_share[2010]), "from": 2011}, "transfer_share": {"value": r4(transfer_share[2010]), "from": 2011},
      "tax_share": {"value": r4(REV[2010] / 100), "from": 2011},
      "benefit_0": P(round(b0, 2), "Indemnité moyenne par chômeur en 2010", "En milliers d'euros par an. Ordre de grandeur posé : 30 milliards d'indemnités en 2010."),
      "deficit_ratio": {"observed": obs(DEF, 0.01, 3)}}},
    "dette": {"use": "blocks/france/dette", "inputs": base["modules"]["dette"]["inputs"], "with": {
      "debt_0": P(DEBT[2010], "Dette publique fin 2010", "Ce que les administrations publiques devaient fin 2010 : 86 % du PIB. Source : Insee."),
      "apparent_rate_0": P(r4(INT[2010] / DEBT[2010]), "Taux payé sur la dette en 2010", "Les intérêts versés en 2010 rapportés à la dette."),
      "base_rate_0": P(r4(RATE[2010] / 100), "Taux d'intérêt de marché en 2010", "Le taux des emprunts d'État à dix ans en 2010. Source : Banque de France, moyenne annuelle du TEC 10."),
      "base_rate": {"value": r4(RATE[2010] / 100), "from": 2011, "doc": "Le taux auquel l'État emprunte, hors prime de risque. Le scénario « Conditions réelles » donne le taux de chaque année ; ce sont les moyennes annuelles du TEC 10 (Banque de France)."},
      "foreign_share": FOREIGN,
      "debt_ratio": {"observed": obs(DEBT_PCT, 0.01, 3)}, "public_debt": {"observed": obs(DEBT)}, "interest": {"observed": obs(INT)}}},
    "exterieur": {"use": "blocks/france/exterieur", "inputs": base["modules"]["exterieur"]["inputs"], "with": {
      "exports_0": P(X[2010], "Exportations de 2010", "Ce que la France a vendu au reste du monde en 2010. Source : Insee."),
      "foreign_assets_0": P(round(foreign_assets, 1), "Avoirs à l'étranger fin 2010", "Ordre de grandeur posé pour que la position extérieure totale de la France soit négative d'environ 200 milliards."),
      "world_growth": r4(world), "import_share": r4(M[2010] / (C[2010] + G + I + X[2010])),
      "imports": {"observed": obs(M)}, "exports": {"observed": obs(X)}}},
  },
  "groups": base["groups"],
  "scenarios": {
    "reel": {"label": "Conditions réelles", "overrides": {}, "events": events},
    "reel_commerce": {"label": "Conditions réelles, part importée comprise", "overrides": {}, "events": events_trade},
    "tendances": {"label": "Tendances de 2010 prolongées", "overrides": {}},
  },
}
open("models/france_2010.json", "w").write(json.dumps(model, ensure_ascii=False, indent=2) + "\n")

# ---------------------------------------------------------------- variante : le côté offre
# Mêmes comptes de départ, deux blocs remplacés. La hausse des prix n'est plus donnée au modèle :
# il la calcule. On lui donne à la place les prix étrangers. Les valeurs réglées par
# tools/calibrate_supply.ts (sensibilités, parts budgétaires) sont reprises du fichier existant.
import copy, os
PM = S("import_price_growth_pct")
pm = {y: PM[nxt(y)] / 100 for y in YEARS}
supply = copy.deepcopy(model)
supply.update(name="france_2010_offre", version=2, title="France 2010–2025, avec un côté offre",
              description="Le même test, avec deux blocs remplacés : les prix réagissent à la tension sur les capacités et aux prix étrangers.")
supply["guide"] = [
    "C'est le même test que « France 2010–2025, à l'épreuve des faits », avec deux blocs remplacés : « Production, emploi et prix » et « Reste du monde, avec prix ». Les quatre autres sont inchangés.",
    "La hausse des prix n'est plus donnée au modèle : il la calcule, à partir de la hausse attendue, de la tension sur les capacités (production au-dessus ou au-dessous du potentiel) et des prix étrangers. Ce sont les prix étrangers qu'on lui donne, année par année, avec la population active, la demande étrangère, les taux et les budgets votés.",
    "La part importée de la demande est donnée elle aussi, année par année. Elle est passée de 22 % à 28 % puis 25,5 % sur la période, pour des raisons que le modèle ne représente pas : ce que la France achète a changé, ses chaînes de production se sont internationalisées, l'énergie a flambé. Le modèle ne prétend donc pas expliquer le commerce extérieur ; on juge ce qu'il vaut sur le reste.",
    "Quatre sensibilités ont été réglées sur les années 2010 à 2019 seulement. Les années 2020 à 2025 n'ont pas servi au réglage : c'est sur elles qu'il faut juger.",
    "Les points sur les courbes sont les valeurs observées. Une croissance datée d'une année est celle qui mène à l'année suivante.",
]
supply["params"] = {
    "productivity_growth": model["params"]["productivity_growth"],
    "import_price_growth": {"value": r4(sum(pm.values()) / len(pm)), "min": -0.05, "max": 0.2, "unit": "/an", "status": "hypothesis", "group": "conditions",
        "label": "Hausse des prix étrangers", "doc": "De combien montent chaque année les prix de ce que la France importe. C'est une donnée : le modèle ne cherche pas à l'expliquer. La valeur de départ est la moyenne observée de 2010 à 2025 ; le scénario « Conditions réelles » donne la hausse de chaque année, dont la flambée de 2022."},
}
supply["groups"]["conditions"]["doc"] = "Ce qui s'impose à tous les acteurs à la fois : les gains de productivité et les prix étrangers. Tous les modules peuvent les lire."
mods = supply["modules"]
mods["activite"]["use"] = "blocks/france/activite_offre"
mods["activite"]["with"].update(expected_inflation_0=r4(inflation), import_price_weight=r4(M[2010] / (GDP[2010] + M[2010])),
                                inflation={"observed": {str(y): round(DEFL[y + 1] / 100, 4) for y in YEARS[:-1]}})
mods["etat"]["inputs"] = {**mods["etat"]["inputs"], "inflation": "activite.inflation"}
mods["exterieur"]["use"] = "blocks/france/exterieur_offre"
mods["exterieur"]["inputs"] = {**mods["exterieur"]["inputs"], "inflation": "activite.inflation"}
mods["exterieur"]["with"]["world_growth"] = r4(avg(X[2010], X[2025]) - sum(pm.values()) / len(pm))
wor_s = {y: (X[y + 1] / X[y] - 1 if y < 2025 else X[2025] / X[2024] - 1) - pm[y] for y in YEARS}
supply["scenarios"] = {
    "reel": {"label": "Conditions réelles", "overrides": {}, "events": [
        {"at": e["at"], "set": {**{k: v for k, v in e["set"].items() if k != "inflation"}, "import_price_growth": r4(pm[e["at"]]), "exterieur.world_growth": r4(wor_s[e["at"]]),
                                "exterieur.import_share": r4(M[e["at"]] / (GDP[e["at"]] + M[e["at"]]))}} for e in events]},
    "tendances": {"label": "Tendances de 2010 prolongées", "overrides": {}},
}
supply["view"]["pinned"] = ["activite.output", "activite.unemployment_rate", "activite.inflation", "exterieur.imports", "etat.deficit_ratio"]
supply["view"]["sweep"] = {"x": "activite.price_tension", "y": "exterieur.import_price_sensitivity", "z": "activite.unemployment_rate"}
# Ce que le réglage a fixé est gardé d'une génération à l'autre.
path = "models/france_2010_offre.json"
if os.path.exists(path):
    kept = json.load(open(path))
    for module, names in kept.get("calibrated", {}).items():
        for name in names: mods[module]["with"][name] = kept["modules"][module]["with"][name]
    supply["calibrated"] = kept.get("calibrated", {})
    if "budget_shares" in kept:
        supply["budget_shares"] = kept["budget_shares"]
        for e in supply["scenarios"]["reel"]["events"]: e["set"].update(kept["budget_shares"][str(e["at"])])
open(path, "w").write(json.dumps(supply, ensure_ascii=False, indent=2) + "\n")
print(dict(Y=round(Y, 1), I=round(I, 1), G=round(G, 1), TR=round(TR, 1), YD=round(YD, 1), R=round(R, 1), wealth=round(wealth), firm_debt=round(firm_debt), c_y=r4(c_y), kappa=round(kappa, 3), dep=r4(dep), E0=round(E0, 2), b0=round(b0, 2)))
print(dict(nominal=r4(nominal), inflation=r4(inflation), labor=r4(labor), productivity=r4(productivity), world=r4(world)))
