"""
Construit les modèles de test rétrospectif : le modèle France recalé sur une année
passée, et sur un pays donné, pour le comparer à ce qui s'est réellement passé
jusqu'en 2025. Trois cas sont tenus à jour : France 2010, France 2005, Allemagne 2005.

Il réutilise les six blocs de models/blocks/france/ sans toucher à une formule :
seuls changent les valeurs de départ, les conditions extérieures et les valeurs
observées. Les données viennent de data/<pays>_observed.json ; ce qui est posé
faute de source est rassemblé ci-dessous dans PAYS.

    python3 tools/build_backtest.py [allemagne] [2005]     (depuis la racine du dépôt)
"""
import json, os, sys

# Ce qui distingue un pays : ses données, ce qui est posé faute de source, et quelques mots.
# « posé » donne, par année de départ : indemnités de chômage (Md€), part de la dette publique
# détenue à l'étranger, position extérieure nette (Md€).
PAYS = {
    "france": {"nom": "France", "data": "data/france_observed.json", "posé": {2010: (30.0, 0.55, -200.0), 2005: (27.0, 0.45, 0.0), 2025: (40.0, 0.50, -850.0)},
               "épargne_2025": 18.3,   # taux d'épargne de 2025, posé comme dans le premier modèle France (tools/build_france.py) : la série Insee lue s'arrête en 2024
               "emploi_2025": 30.5,   # emploi du modèle 2025, pour garder la même mesure de l'emploi
               "sources": {"SRC_NA": "Insee", "SRC_PUB": "Insee", "SRC_RATE": "Banque de France, moyenne annuelle du TEC 10", "SRC_ALL": "des tableaux de l'Insee", "SRC_SAVING": "observé cette année-là (Insee)"},
               # Activité partielle, en millions d'équivalents temps plein. 2020 : les heures rémunérées du privé ont baissé de 9,4 %,
               # dont 80 % en activité partielle (Insee, Emploi, chômage, revenus du travail 2021), rapporté à 19,5 millions de salariés
               # du privé (ordre de grandeur posé). 2021 : 1 million au premier semestre (Dares : 2 millions de salariés par mois,
               # à mi-temps en moyenne comme en avril), second semestre posé à un cinquième.
               "activite_partielle": {2020: 0.094 * 0.8 * 19.5, 2021: (1.0 + 0.2) / 2}},
    "allemagne": {"nom": "Allemagne", "data": "data/germany_observed.json", "posé": {2005: (50.0, 0.40, 250.0)},
                  "emploi_2025": None,  # pas de modèle 2025 : l'emploi est celui de la population active occupée
                  "sources": {"SRC_NA": "Banque mondiale", "SRC_PUB": "Eurostat", "SRC_RATE": "Eurostat, moyenne annuelle", "SRC_ALL": "de la Banque mondiale et d'Eurostat", "SRC_SAVING": "observé cette année-là (Eurostat, taux d'épargne brut)"},
                  # Taux d'épargne des ménages allemands : 10,8 % en 2019 (IMK, d'après Destatis), 15 % en 2021 (BVR, d'après Destatis) ;
                  # 2020 est posé à 16,2 %, d'après la hausse relevée en Bavière et en Bade-Wurtemberg (+5 à +5,7 points).
                  # Kurzarbeit en équivalents temps plein : 1,22 million en 2020, 0,9 million en 2021 (Bundesagentur für Arbeit).
                  "activite_partielle": {2020: 1.22, 2021: 0.9},
                  "confinement": {2020: 1 - (1 - 0.162) / (1 - 0.108), 2021: 1 - (1 - 0.15) / (1 - 0.108)}},
    # Italie. Posé, ordres de grandeur non relus dans une source : 10 Md€ d'indemnités de chômage, 45 % de la dette publique
    # détenue à l'étranger, position extérieure nette de −250 Md€ en 2005.
    # Cassa integrazione : 4,3 milliards d'heures autorisées en 2020, dont 45 % utilisées (INPS, repris par la UIL) ; en 2021,
    # 840 millions d'heures utilisées de janvier à juillet (idem), la fin de l'année posée à 160 millions. Converties en
    # emplois à temps plein à 2 040 heures par an, la convention de la UIL (260 millions d'heures = 127 000 emplois).
    "italie": {"nom": "Italie", "data": "data/italy_observed.json", "posé": {2005: (10.0, 0.45, -250.0)},
               "emploi_2025": None,
               "sources": {"SRC_NA": "Banque mondiale", "SRC_PUB": "Eurostat", "SRC_RATE": "Eurostat, moyenne annuelle", "SRC_ALL": "de la Banque mondiale et d'Eurostat", "SRC_SAVING": "observé cette année-là (Eurostat, taux d'épargne brut)"},
               "activite_partielle": {2020: 4.3 * 0.45 / 2.04, 2021: (0.84 + 0.16) / 2.04}},
    # Suède, en couronnes. Tout ce qui suit est posé, ordres de grandeur non relus dans une source : 35 Md kr d'indemnités
    # de chômage, 35 % de la dette publique détenue à l'étranger, position extérieure nette de −600 Md kr en 2005 ;
    # chômage partiel (korttidsarbete) de 0,12 puis 0,03 million d'équivalents temps plein. Pas de confinement donné à
    # part : la règle commune (hausse du taux d'épargne depuis 2019) donne 0,8 %, la Suède n'ayant pas confiné.
    "suede": {"nom": "Suède", "data": "data/sweden_observed.json", "posé": {2005: (35.0, 0.35, -600.0)},
              "emploi_2025": None,
              "tournures": {"La France": "La Suède", "la France": "la Suède", "en France": "en Suède", "euros courants": "couronnes courantes", "milliards d'euros": "milliards de couronnes",
                            "milliers d'euros": "milliers de couronnes", "d'euros": "de couronnes", "en euros": "en couronnes", "euros": "couronnes", "Md€": "Md kr", "k€": "k kr", "€": " kr"},
              "sources": {"SRC_NA": "Eurostat", "SRC_PUB": "Eurostat", "SRC_RATE": "Eurostat, moyenne annuelle", "SRC_ALL": "d'Eurostat", "SRC_SAVING": "observé cette année-là (Eurostat, taux d'épargne brut)"},
              "activite_partielle": {2020: 0.12, 2021: 0.03}},
}
# Espagne. Posé, ordres de grandeur non relus dans une source : 14 Md€ d'indemnités de chômage, 45 % de la dette publique
# détenue à l'étranger, position extérieure nette de −500 Md€ en 2005 ; chômage partiel (ERTE) de 0,9 puis 0,35 million
# d'équivalents temps plein.
PAYS["espagne"] = {"nom": "Espagne", "data": "data/spain_observed.json", "posé": {2005: (14.0, 0.45, -500.0)}, "emploi_2025": None,
                   "sources": {"SRC_NA": "Eurostat", "SRC_PUB": "Eurostat", "SRC_RATE": "Eurostat, moyenne annuelle", "SRC_ALL": "d'Eurostat et de la Banque mondiale", "SRC_SAVING": "observé cette année-là (Eurostat, taux d'épargne brut)"},
                   "activite_partielle": {2020: 0.9, 2021: 0.35}}
# Pologne, en zlotys. Tout est posé, ordres de grandeur non relus dans une source : 6 Md zł d'indemnités de chômage,
# 30 % de la dette publique détenue à l'étranger, position extérieure nette de −450 Md zł en 2005 ; chômage partiel de
# 0,3 puis 0,05 million d'équivalents temps plein.
PAYS["pologne"] = {"nom": "Pologne", "data": "data/poland_observed.json", "posé": {2005: (6.0, 0.30, -450.0)}, "emploi_2025": None,
                   "tournures": {"La France": "La Pologne", "la France": "la Pologne", "en France": "en Pologne", "euros courants": "zlotys courants", "milliards d'euros": "milliards de zlotys",
                                 "milliers d'euros": "milliers de zlotys", "d'euros": "de zlotys", "en euros": "en zlotys", "euros": "zlotys", "Md€": "Md zł", "k€": "k zł", "€": " zł"},
                   "sources": {"SRC_NA": "Eurostat", "SRC_PUB": "Eurostat", "SRC_RATE": "Eurostat, moyenne annuelle", "SRC_ALL": "d'Eurostat et de la Banque mondiale", "SRC_SAVING": "observé cette année-là (Eurostat, taux d'épargne brut)"},
                   "activite_partielle": {2020: 0.3, 2021: 0.05}}
# Tchéquie, en couronnes. Tout est posé, ordres de grandeur non relus dans une source : 10 Md Kč d'indemnités
# de chômage, 30 % de la dette publique détenue à l'étranger, position extérieure nette de −1 000 Md Kč en 2005 ;
# chômage partiel (programme Antivirus) de 0,15 puis 0,03 million d'équivalents temps plein.
PAYS["tchequie"] = {"nom": "Tchéquie", "data": "data/czechia_observed.json", "posé": {2005: (10.0, 0.30, -1000.0)}, "emploi_2025": None,
                    "tournures": {"La France": "La Tchéquie", "la France": "la Tchéquie", "en France": "en Tchéquie", "euros courants": "couronnes courantes", "milliards d'euros": "milliards de couronnes",
                                  "milliers d'euros": "milliers de couronnes", "d'euros": "de couronnes", "en euros": "en couronnes", "euros": "couronnes", "Md€": "Md Kč", "k€": "k Kč", "€": " Kč"},
                    "sources": {"SRC_NA": "Eurostat", "SRC_PUB": "Eurostat", "SRC_RATE": "Eurostat, moyenne annuelle", "SRC_ALL": "d'Eurostat et de la Banque mondiale", "SRC_SAVING": "observé cette année-là (Eurostat, taux d'épargne brut)"},
                    "activite_partielle": {2020: 0.15, 2021: 0.03}}
# Hongrie, en forints. Tout est posé, ordres de grandeur non relus dans une source : 90 Md Ft d'indemnités
# de chômage, 50 % de la dette publique détenue à l'étranger (une large part en devises à l'époque), position
# extérieure nette de −19 000 Md Ft en 2005 ; chômage partiel de 0,05 puis 0,01 million d'équivalents temps plein.
PAYS["hongrie"] = {"nom": "Hongrie", "data": "data/hungary_observed.json", "posé": {2005: (90.0, 0.50, -19000.0)}, "emploi_2025": None,
                   "tournures": {"La France": "La Hongrie", "la France": "la Hongrie", "en France": "en Hongrie", "euros courants": "forints courants", "milliards d'euros": "milliards de forints",
                                 "milliers d'euros": "milliers de forints", "d'euros": "de forints", "en euros": "en forints", "euros": "forints", "Md€": "Md Ft", "k€": "k Ft", "€": " Ft"},
                   "sources": {"SRC_NA": "Eurostat", "SRC_PUB": "Eurostat", "SRC_RATE": "Eurostat, moyenne annuelle", "SRC_ALL": "d'Eurostat et de la Banque mondiale", "SRC_SAVING": "observé cette année-là (Eurostat, taux d'épargne brut)"},
                   "activite_partielle": {2020: 0.05, 2021: 0.01}}
# Japon, en yens, le premier cas hors d'Europe. Tout est posé, ordres de grandeur non relus dans une source :
# 1 500 Md¥ d'indemnités de chômage, 10 % de la dette publique détenue à l'étranger (elle l'est surtout par les
# Japonais et la banque centrale), position extérieure nette de +180 000 Md¥ en 2005 ; chômage partiel (subventions
# d'ajustement de l'emploi) de 0,8 puis 0,4 million d'équivalents temps plein.
PAYS["japon"] = {"nom": "Japon", "data": "data/japan_observed.json", "posé": {2005: (1500.0, 0.10, 180000.0)}, "emploi_2025": None,
                 "tournures": {"La France": "Le Japon", "la France": "le Japon", "en France": "au Japon", "euros courants": "yens courants", "milliards d'euros": "milliards de yens",
                               "milliers d'euros": "milliers de yens", "d'euros": "de yens", "en euros": "en yens", "euros": "yens", "Md€": "Md¥", "k€": "k¥", "€": " ¥"},
                 "sources": {"SRC_NA": "l'OCDE", "SRC_PUB": "l'OCDE et le FMI", "SRC_RATE": "l'OCDE, moyenne annuelle", "SRC_ALL": "de l'OCDE, du FMI et de la Banque mondiale", "SRC_SAVING": "observé cette année-là (OCDE, taux d'épargne brut déduit)"},
                 "activite_partielle": {2020: 0.8, 2021: 0.4}}
# États-Unis, en dollars. Tout est posé, ordres de grandeur non relus dans une source : 30 Md$ d'indemnités de
# chômage, 25 % de la dette publique détenue à l'étranger, position extérieure nette de −1 900 Md$ en 2005 ;
# chômage partiel de 0,2 puis 0,05 million d'équivalents temps plein (le chômage partiel y est rare : en 2020 les
# entreprises ont licencié plutôt que gardé des salariés sans activité).
PAYS["etatsunis"] = {"nom": "États-Unis", "data": "data/united_states_observed.json", "posé": {2005: (30.0, 0.25, -1900.0)}, "emploi_2025": None,
                     "tournures": {"La France": "Les États-Unis", "la France": "les États-Unis", "en France": "aux États-Unis", "euros courants": "dollars courants", "milliards d'euros": "milliards de dollars",
                                   "milliers d'euros": "milliers de dollars", "d'euros": "de dollars", "en euros": "en dollars", "euros": "dollars", "Md€": "Md$", "k€": "k$", "€": " $"},
                     "sources": {"SRC_NA": "l'OCDE", "SRC_PUB": "l'OCDE et le FMI", "SRC_RATE": "l'OCDE, moyenne annuelle", "SRC_ALL": "de l'OCDE, du FMI et du BLS", "SRC_SAVING": "observé cette année-là (OCDE, taux d'épargne brut déduit)"},
                     "activite_partielle": {2020: 0.2, 2021: 0.05}}
for pays in PAYS.values():   # les blocs sont écrits pour la France : ce qu'il faut y lire à la place
    if pays["nom"] != "France": pays.setdefault("tournures", {"La France": "L'" + pays["nom"], "la France": "l'" + pays["nom"], "en France": "en " + pays["nom"]})
args = sys.argv[1:]
KEY = next((a for a in args if a in PAYS), "france")
START = int(next((a for a in args if a.isdigit()), 2010))
P_ = PAYS[KEY]

D = json.load(open(P_["data"]))["series"]
S = lambda name: {int(y): v for y, v in D[name]["values"].items() if v is not None}
YEARS = list(range(START, 2026))
GDP, GI = S("gdp_bn"), S("public_investment_bn")
C, GC, X, M = S("household_consumption_bn"), S("government_consumption_bn"), S("exports_bn"), S("imports_bn")
DEFL, LF = S("gdp_deflator_growth_pct"), S("labour_force_m")
SPEND, REV, DEF = S("public_spending_pct_gdp"), S("public_revenue_pct_gdp"), S("deficit_pct_gdp")
DEBT, DEBT_PCT, U = S("public_debt_bn"), S("public_debt_pct_gdp"), S("unemployment_rate_pct")
INT = S("interest_payments_bn")
RATE = S("bond_yield_10y_pct")

# ---------------------------------------------------------------- POSÉ, faute de source lue
SAVING_RATE = S("household_saving_rate_pct").get(START, P_.get(f"épargne_{START}")) / 100   # France : lu (Insee, tableau 2.104) ; Allemagne : posé
BENEFITS, FOREIGN, NIIP = P_["posé"][START]
# Détenteurs de la dette publique mesurés (2026-12-01) : la part détenue à l'étranger n'est plus posée quand la série
# existe (BCE pour les huit pays européens, FRED pour les États-Unis, Banque du Japon par points pour le Japon).
HOLD = json.load(open("data/collected/debt_holders.json"))["shares"].get(KEY) if os.environ.get("HOLDERS", "1") == "1" else None
if HOLD: FOREIGN = HOLD["abroad"][str(START)]

# ---------------------------------------------------------------- tendances 2010-2025 (déduites des séries)
n = 2025 - START
avg = lambda a, b: (b / a) ** (1 / n) - 1
employed = lambda y: LF[y] * (1 - U[y] / 100)
# Projection (départ 2025, le modèle France) : il n'y a pas de suite observée, les tendances sont les hypothèses du
# modèle France, posées (population active +0,2 %, productivité +0,8 %, prix +1,7 %, demande étrangère +1 % par an).
PROJ = n == 0
if PROJ:
    labor, productivity, inflation, world = 0.002, 0.008, 0.017, 0.01
    nominal = (1 + labor) * (1 + productivity + inflation) - 1
else:
    nominal = avg(GDP[START], GDP[2025])
    inflation = sum(DEFL[y] for y in range(START + 1, 2026)) / n / 100
    labor = avg(LF[START], LF[2025])
    productivity = nominal - inflation - avg(employed(START), employed(2025))
    world = avg(X[START], X[2025]) - inflation
trend = labor + productivity + inflation

# ---------------------------------------------------------------- point de départ 2010
Y = GDP[START]
G = GC[START] + GI[START]
I = Y - C[START] - G - X[START] + M[START]
T = REV[START] / 100 * Y
TR = SPEND[START] / 100 * Y - G - INT[START]
YD = C[START] / (1 - SAVING_RATE)
R = Y + TR + INT[START] * (1 - FOREIGN) - T - YD
foreign_assets = NIIP + DEBT[START] * FOREIGN
wealth = SAVING_RATE * YD / trend          # patrimoine stable par rapport au revenu
firm_debt = wealth - DEBT[START] * (1 - FOREIGN) - foreign_assets
c_w = 0.03
c_y = (C[START] - c_w * wealth) / YD
kappa = firm_debt / Y
dep = I / (kappa * Y) - trend
E0 = P_["emploi_2025"] * employed(START) / employed(2025) if P_["emploi_2025"] else employed(START)
u0 = U[START] / 100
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
pot, lf, ben = {START: Y}, {START: LF0}, {START: b0}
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
# Confinements de 2020 et 2021 : la part de la consommation habituelle qui n'a pas pu se faire, lue dans la hausse
# du taux d'épargne des ménages par rapport à 2019. C'est une condition donnée, comme la météo, pas un résultat.
if "confinement" in P_: LOCKDOWN = P_["confinement"]
else:
    saving = S("household_saving_rate_pct")
    LOCKDOWN = {y: 1 - (100 - saving[y]) / (100 - saving[2019]) for y in (2020, 2021)}
# Activité partielle des mêmes années : la part des personnes en emploi payées sans travailler.
IDLE = {y: fte / (LF[y] * (1 - U[y] / 100)) for y, fte in P_["activite_partielle"].items()}
events = [{"at": y, "set": {
    "inflation": r4(infl[y]), "activite.labor_growth": r4(lab[y]), "exterieur.world_growth": r4(wor[y]),
    "etat.tax_share": r4(REV[y] / 100), "etat.spending_share": r4(spend_share[y]), "etat.transfer_share": r4(transfer_share[y]),
    "dette.base_rate": r4(RATE[y] / 100),
    **({"menages.consumption_restraint": r4(LOCKDOWN.get(y, 0)), "activite.idle_share": r4(IDLE.get(y, 0))} if y in (2020, 2021, 2022) else {})}} for y in YEARS]

# Scénario « Cadré par les faits » : tout ce qui est observable est donné au modèle à la place de ses formules.
# Il faut donc une valeur observée pour chaque grandeur, dans le sens que le modèle lui donne.
SAVING = S("household_saving_rate_pct")
INVEST = {y: GDP[y] - C[y] - GC[y] - GI[y] - X[y] + M[y] for y in YEARS}                 # ce qui reste du PIB
SPENDING = {y: GC[y] + GI[y] for y in YEARS}
TAXES = {y: REV[y] / 100 * GDP[y] for y in YEARS}
TRANSFERS = {y: SPEND[y] / 100 * GDP[y] - SPENDING[y] - INT[y] for y in YEARS}
EMPLOYED = {y: lf[y] * (1 - U[y] / 100) for y in YEARS}                                  # avec la population active du modèle
# Ce que les entreprises gardent : ce qu'il faut pour que le revenu disponible soit celui qu'on déduit de la
# consommation et du taux d'épargne observés.
RETAINED = {y: GDP[y] + TRANSFERS[y] + INT[y] * (1 - FOREIGN) - TAXES[y] - C[y] / (1 - SAVING[y] / 100) for y in YEARS if y in SAVING}
APPARENT = {y: INT[y] / DEBT[y] for y in YEARS}
# Ne sont données en valeur que les grandeurs de comportement. Ce qui suit le PIB de près (recettes, importations,
# revenus gardés par les entreprises) est donné en part, par les conditions du scénario : donné en euros, cela ne
# baisserait plus quand le PIB simulé baisse, et libérer une seule grandeur ferait dérailler toutes les autres.
GIVEN = ["menages.consumption", "entreprises.investment", "activite.employment", "dette.apparent_rate"]
RETAINED_SHARE = {y: RETAINED[y] / GDP[y] for y in RETAINED}
SEEN = lambda series, doc, nd=1: {"observed": {str(y): round(v, nd) for y, v in series.items()}, "observed_doc": doc}

# Variante de diagnostic : on donne aussi au modèle la part importée observée, qu'il ne sait pas expliquer.
events_trade = [{"at": e["at"], "set": {**e["set"], "exterieur.import_share": r4(M[e["at"]] / (GDP[e["at"]] + M[e["at"]]))}} for e in events]

share = lambda y: 100 * M[y] / (GDP[y] + M[y])
fr = lambda x, nd=0: f"{x:.{nd}f}".replace(".", ",")
obs = lambda series, scale=1, nd=1: {str(y): round(series[y] * scale, nd) for y in YEARS if y in series}
P = lambda value, label, doc: {"value": value, "label": label, "doc": doc}
# Le squelette du modèle France tiré par la demande (version 13, avant son passage aux blocs d'offre) : les tests
# tirés par la demande en reprennent les entrées des blocs, les unités et les groupes.
base = json.load(open("tools/france_demand_base.json"))
model = {
  "name": f"{KEY}_{START}",
  "version": 15 if KEY == "france" else 16,   # hors France : les textes des blocs sont relus pour le pays (view.wording)
  "title": "France 2010–2025, à l'épreuve des faits",
  "description": "Le modèle France recalé sur les comptes de 2010 et comparé à ce qui s'est réellement passé jusqu'en 2025.",
  "time_unit": "an",
  "time": {"start": START, "steps_per_year": 1},
  "guide": [
    "C'est un test, pas une prévision. Les six blocs sont exactement ceux du modèle France : aucune formule n'a été changée. Seuls le point de départ (les comptes de 2010) et les conditions extérieures diffèrent.",
    "Les points sur les courbes sont les valeurs observées. La fiche de chaque indicateur donne l'écart moyen entre la simulation et ces points.",
    "Le scénario « Cadré par les faits » est le point de départ : les grandeurs de comportement que l'on sait observer (consommation, investissement, emploi, taux payé sur la dette) sont données au modèle à la place de leurs formules, et les parts qui suivent le PIB (part importée, part des revenus gardée par les entreprises, budgets) lui sont données année par année. Chaque carte montre alors, en trait fin, ce que la formule aurait donné avec de vraies entrées : c'est son erreur propre. L'interrupteur « donné / calculé » d'une grandeur la rend à sa formule ; on voit aussitôt ce que le modèle perd.",
    "Le scénario « Conditions réelles » libère tout. Il donne seulement au modèle, année après année, ce qu'il ne cherche pas à expliquer : la hausse des prix, la population active, la demande étrangère, les taux d'intérêt, les choix budgétaires effectivement faits (recettes, dépenses, prestations), et, pour les confinements de 2020 et 2021, la consommation empêchée et les emplois maintenus sans activité. Le modèle doit alors retrouver le reste : la consommation, l'investissement, les importations, le PIB, le chômage, le déficit et la dette.",
    f"Le modèle suppose qu'une part fixe de la demande est importée. C'est faux sur la période : cette part est passée de {fr(share(START))} % au départ à {fr(share(2019))} % en 2019, puis {fr(share(2022))} % en 2022 avec la flambée de l'énergie, et {fr(share(2025), 1)} % en 2025. Le scénario « Conditions réelles, part importée comprise » la lui donne aussi : il sert à voir ce qui reste à expliquer une fois le commerce extérieur mis de côté.",
    "Le scénario « Tendances de 2010 prolongées » ne lui donne rien : la politique de 2010 est maintenue et tout croît à son rythme moyen. C'est la simulation de référence, en pointillés.",
    "Le PIB et ses composantes, les comptes publics, la dette, le taux d'épargne et la population active viennent SRC_ALL. Restent posés faute de source lue : les indemnités de chômage, la part de la dette détenue à l'étranger, la position extérieure. Les taux d'intérêt à dix ans viennent de : SRC_RATE. Le détail est dans data/france_observed.json.",
    "Une croissance datée d'une année est celle qui mène à l'année suivante : la hausse des prix écrite en 2019 est celle de 2020.",
  ],
  "units": base["units"],
  "view": {"steps": len(YEARS), "pinned": ["activite.output", "activite.unemployment_rate", "etat.deficit_ratio", "dette.debt_ratio", "menages.consumption"],
           "sweep": {"x": "menages.consumption_income", "y": "entreprises.investment_speed", "z": "activite.unemployment_rate"},
           "indicators": [
             {"label": "Activité et emploi", "items": ["activite.output", "activite.unemployment_rate", "activite.employment", "activite.main_doeuvre_manquante"]},
             {"label": "Ménages et entreprises", "items": ["menages.consumption", "menages.saving_rate", "entreprises.investment"]},
             {"label": "Finances publiques", "items": ["etat.deficit_ratio", "dette.debt_ratio", "dette.interest"]},
             {"label": "Échanges avec l'étranger", "items": ["exterieur.exports", "exterieur.imports", "exterieur.trade_ratio"]}],
           # Les budgets sont donnés année par année : les régler n'aurait pas de sens. On met sous la main les croyances du modèle.
           "levers": ["menages.consumption_wealth", "entreprises.investment_speed", "entreprises.rate_effect", "activite.expectation_time"],
           "start": "cadre", "reference_label": "tendances de 2010 prolongées", "money_unit": "Md€", "flow_note": base["view"]["flow_note"]},
  "sectors": base["sectors"],
  "params": {
    "inflation": {**base["params"]["inflation"], "value": r4(inflation), "doc": "La hausse annuelle des prix du PIB. La valeur de départ est la moyenne observée de 2010 à 2025 ; le scénario « Conditions réelles » donne la hausse de chaque année."},
    "productivity_growth": {**base["params"]["productivity_growth"], "value": r4(productivity), "doc": "De combien augmente chaque année ce que produit une personne en emploi, hors hausse des prix. C'est la moyenne observée de 2010 à 2025, gardée constante : elle sert à définir le PIB potentiel."},
  },
  "stocks": {}, "vars": {}, "flows": [],
  "modules": {
    "activite": {"use": "blocks/france/activite", "inputs": base["modules"]["activite"]["inputs"], "with": {
      "output_0": P(round(Y, 1), "PIB de 2010", "La richesse produite en France en 2010, en milliards d'euros. Source : SRC_NA."),
      "employment_0": P(round(E0, 2), "Emploi en 2010", "Le nombre de personnes en emploi en 2010, en millions, mesuré comme dans le modèle 2025 : l'emploi de 2025 ramené à 2010 selon l'évolution observée." if P_["emploi_2025"] else "Le nombre de personnes en emploi en 2010, en millions : la population active moins les chômeurs. Source : SRC_NA."),
      "labor_growth": r4(labor), "unemployment_ref": P(u0, "Chômage de référence", "Le taux de chômage de 2010. Il sert à définir le PIB potentiel."),
      "expected_growth_0": P(r4(trend), "Croissance attendue en 2010", "Le rythme de croissance, prix compris, sur lequel ménages et entreprises comptaient. Posé égal à la moyenne observée de 2010 à 2025."),
      "output": {"observed": obs(GDP)}, "unemployment_rate": {"observed": obs(U, 0.01, 3)},
      "employment": SEEN(EMPLOYED, "Déduit : la population active du modèle, moins la part au chômage observée.", 3)}},
    "menages": {"use": "blocks/france/menages", "inputs": base["modules"]["menages"]["inputs"], "with": {
      "income_0": P(round(YD, 1), "Revenu disponible des ménages en 2010", "Déduit de la consommation de 2010 et du taux d'épargne SRC_SAVING."),
      "consumption_income": r4(c_y), "consumption": {"observed": obs(C)},
      # Le taux d'épargne n'entre pas dans le calcul : c'est un résultat qu'on compare à l'observé.
      "saving_rate": {"observed": {str(y): round(v / 100, 4) for y, v in S("household_saving_rate_pct").items() if y >= START}}}},
    "entreprises": {"use": "blocks/france/entreprises", "inputs": base["modules"]["entreprises"]["inputs"], "with": {
      "firm_debt_0": P(round(firm_debt, 1), "Créances des ménages sur les entreprises fin 2010", "Déduit, pas mesuré : choisi pour que le patrimoine des ménages reste stable par rapport à leur revenu."),
      "retained_share": round(R / Y, 5), "capital_ratio": round(kappa, 3), "depreciation": r4(dep),
      "investment": SEEN(INVEST, "Déduit : ce qui reste du PIB une fois retirés la consommation, les dépenses publiques et le solde des échanges. Il contient donc le logement, les variations de stocks et l'écart statistique."),
      "retained": SEEN(RETAINED, "Déduit : ce qu'il faut pour retrouver le revenu disponible des ménages, lui-même tiré de la consommation et du taux d'épargne observés.")}},
    "etat": {"use": "blocks/france/etat", "inputs": base["modules"]["etat"]["inputs"], "with": {
      "spending_share": {"value": r4(spend_share[START]), "from": START + 1}, "transfer_share": {"value": r4(transfer_share[START]), "from": START + 1},
      "tax_share": {"value": r4(REV[START] / 100), "from": START + 1},
      "benefit_0": P(round(b0, 2), "Indemnité moyenne par chômeur en 2010", f"En milliers d'euros par an. Ordre de grandeur posé : {BENEFITS:.0f} milliards d'indemnités cette année-là."),
      "deficit_ratio": {"observed": obs(DEF, 0.01, 3)},
      "public_spending": SEEN(SPENDING, "Consommation et investissement des administrations publiques. Source : SRC_NA."),
      "transfers": SEEN(TRANSFERS, "Déduit : les dépenses publiques totales, moins la consommation et l'investissement publics, moins les intérêts."),
      "taxes": SEEN(TAXES, "Les recettes publiques. Source : SRC_PUB.")}},
    "dette": {"use": "blocks/france/dette", "inputs": base["modules"]["dette"]["inputs"], "with": {
      "debt_0": P(DEBT[START], "Dette publique fin 2010", f"Ce que les administrations publiques devaient fin 2010 : {DEBT_PCT[START]:.0f} % du PIB. Source : SRC_PUB."),
      "apparent_rate_0": P(r4(INT[START] / DEBT[START]), "Taux payé sur la dette en 2010", "Les intérêts versés en 2010 rapportés à la dette."),
      "base_rate_0": P(r4(RATE[START] / 100), "Taux d'intérêt de marché en 2010", "Le taux des emprunts d'État à dix ans en 2010. Source : SRC_RATE."),
      "base_rate": {"value": r4(RATE[START] / 100), "from": START + 1, "doc": "Le taux auquel l'État emprunte, hors prime de risque. Le scénario « Conditions réelles » donne le taux de chaque année ; source : SRC_RATE."},
      "foreign_share": FOREIGN,
      "debt_ratio": {"observed": obs(DEBT_PCT, 0.01, 3)}, "public_debt": {"observed": obs(DEBT)}, "interest": {"observed": obs(INT)},
      "apparent_rate": SEEN(APPARENT, "Déduit : les intérêts versés dans l'année, rapportés à la dette de fin d'année.", 5)}},
    "exterieur": {"use": "blocks/france/exterieur", "inputs": base["modules"]["exterieur"]["inputs"], "with": {
      "exports_0": P(X[START], "Exportations de 2010", "Ce que la France a vendu au reste du monde en 2010. Source : SRC_NA."),
      "foreign_assets_0": P(round(foreign_assets, 1), "Avoirs à l'étranger fin 2010", f"Ordre de grandeur posé : une position extérieure totale de la France de {NIIP:.0f} milliards."),
      "world_growth": r4(world), "import_share": r4(M[START] / (C[START] + G + I + X[START])),
      "imports": {"observed": obs(M)}, "exports": {"observed": obs(X)}}},
  },
  "groups": base["groups"],
  "scenarios": {
    "cadre": {"label": "Cadré par les faits", "overrides": {}, "given": GIVEN, "events": [
        {"at": e["at"], "set": {**e["set"], **({"entreprises.retained_share": round(RETAINED_SHARE[e["at"]], 5)} if e["at"] in RETAINED_SHARE else {})}} for e in events_trade]},
    "reel": {"label": "Conditions réelles", "overrides": {}, "events": events},
    "reel_commerce": {"label": "Conditions réelles, part importée comprise", "overrides": {}, "events": events_trade},
    "tendances": {"label": "Tendances de 2010 prolongées", "overrides": {}},
  },
}
def rebound(spec):
    """Les blocs portent les bornes de curseur de la France 2025. Un autre pays, ou une autre année, inscrit souvent
    une valeur hors de ces bornes (le PIB japonais dans un curseur de 2 500 à 3 500 Md€) : toucher le curseur ferait
    sauter la valeur. Pour chaque réglage hors de ses bornes, on les déplace autour de la valeur inscrite : à la même
    échelle pour un montant (milliards, millions de personnes, milliers par personne), élargies sinon."""
    def fix(p, value, ref):
        lo, hi = p.get("min"), p.get("max")
        if lo is None or hi is None or value is None or lo <= value <= hi: return None
        unit = p.get("unit", "")
        if (unit.startswith("Md") or unit == "M" or unit.startswith("k")) and ref and value * ref > 0:
            k = value / ref
            lo, hi = sorted((lo * k, hi * k))
        elif unit.startswith("Md") or unit == "M" or unit.startswith("k"):
            lo, hi = value - 0.5 * abs(value), value + 0.5 * abs(value)
        else:
            span = hi - lo
            lo, hi = min(lo, value - 0.25 * span), max(hi, value + 0.25 * span)
        sig = lambda x: float(f"{x:.3g}")
        return {"min": sig(lo), "max": sig(hi)}
    for name, p in spec.get("params", {}).items():
        b = fix(p, p.get("value"), p.get("value"))
        if b: p.update(b)
    for mod in spec.get("modules", {}).values():
        block = json.load(open(f"models/{mod['use']}.json"))
        mod.setdefault("with", {})
        for name, p in block.get("params", {}).items():
            w = mod["with"].get(name)
            value = w if isinstance(w, (int, float)) else (w or {}).get("value", p.get("value"))
            merged = {**p, **(w if isinstance(w, dict) else {})}
            b = fix(merged, value, p.get("value"))
            if not b: continue
            if isinstance(w, dict): w.update(b)
            else: mod["with"][name] = {"value": value, **b}
    return spec

def dated(node):
    """Les textes sont écrits pour 2010 : on y met l'année de départ. Les clés (années observées) ne bougent pas."""
    if isinstance(node, str):
        text = node.replace("2010", str(START))
        for mark, source in P_["sources"].items(): text = text.replace(mark, source)
        if KEY != "france":   # « le modèle France » reste le nom du modèle d'origine
            text = text.replace("la dette, le taux d'épargne et la population active", "la dette et la population active").replace("data/france_observed.json", P_["data"])
            text = text.replace("du modèle France", "du modèle d'origine")
            for old, new in sorted(P_["tournures"].items(), key=lambda kv: -len(kv[0])): text = text.replace(old, new)
            text = text.replace("France", P_["nom"]).replace("du modèle d'origine", "du modèle France")
        return text
    if isinstance(node, list): return [dated(x) for x in node]
    if isinstance(node, dict): return {k: (dated(v) if k in ("label", "doc", "observed_doc", "title", "description", "guide", "reference_label") or isinstance(v, (dict, list)) and k != "observed" else v) for k, v in node.items()}
    return node
if KEY != "france":
    model["view"]["wording"] = P_["tournures"]
    model["view"]["money_unit"] = P_["tournures"].get("Md€", "Md€")
for sc in ("cadre", "reel", "reel_commerce"): model["scenarios"][sc]["overrides"]["dette.risk_sensitivity"] = 0  # voir plus bas, « taux tout compris »
if not PROJ: open(f"models/{KEY}_{START}.json", "w").write(json.dumps(dated(rebound(model)), ensure_ascii=False, indent=2) + "\n")

# ---------------------------------------------------------------- variante : le côté offre
# Mêmes comptes de départ, deux blocs remplacés. La hausse des prix n'est plus donnée au modèle :
# il la calcule. On lui donne à la place les prix étrangers. Les valeurs réglées par
# tools/calibrate_supply.ts (sensibilités, parts budgétaires) sont reprises du fichier existant.
import copy, os
# Essai du 29 novembre 2026, non adopté (5 cas sur 11 améliorés sur l'investissement libéré seul) : la séparation
# de l'investissement des ménages, activée par SPLIT=1 (tools/household_split_trial.ts la juge).
SPLIT = os.environ.get("SPLIT", "1") == "1"   # adopté le 2026-12-01 (variante B) ; SPLIT=0 pour l'ancien assemblage
NOWEALTH = os.environ.get("NOWEALTH", "0") == "1"   # essai : consommation sans terme de patrimoine
ECM = os.environ.get("ECM", "0") == "1"   # essai : consommation à correction d'erreur
COST = os.environ.get("COST", "0") == "1"   # essai : investissement sur le coût du capital
PM = S("import_price_growth_pct")
pm = {y: PM[nxt(y)] / 100 for y in YEARS}
supply = copy.deepcopy(model)
supply.update(name=f"{KEY}_{START}_offre", version=35 if os.environ.get("PARTAGE", "1") == "1" else (20 if SPLIT else 19), data_file=P_["data"], title="France 2010–2025, avec un côté offre",
              description="Le même test, avec quatre blocs remplacés : les prix réagissent à la tension sur les capacités et aux prix étrangers.")
supply["guide"] = [
    "Le scénario « Cadré par les faits » est le point de départ : les grandeurs de comportement que l'on sait observer (consommation, investissement, emploi, hausse des prix, taux payé sur la dette) sont données au modèle à la place de leurs formules, et chaque carte montre en trait fin ce que la formule aurait donné. L'interrupteur « donné / calculé » rend une grandeur à sa formule. « Conditions réelles » libère tout.",
    "C'est le même test que « France 2010–2025, à l'épreuve des faits », avec quatre blocs remplacés : « Production, prix et emploi progressif », « Reste du monde, avec prix », « Entreprises, part investie » et « Ménages, attentifs aux prix ». Les deux autres sont inchangés.",
    "La hausse des prix n'est plus donnée au modèle : il la calcule, à partir de la hausse attendue, de la tension sur les capacités (production au-dessus ou au-dessous du potentiel) et des prix étrangers. Ce sont les prix étrangers qu'on lui donne, année par année, avec la population active, la demande étrangère, les taux et les budgets votés.",
    f"La part importée de la demande est donnée elle aussi, année par année. Elle a beaucoup bougé sur la période ({fr(share(START))} % au départ, {fr(share(2022))} % en 2022, {fr(share(2025), 1)} % en 2025), pour des raisons que le modèle ne représente pas : ce que la France achète a changé, ses chaînes de production se sont internationalisées, l'énergie a flambé. Le modèle ne prétend donc pas expliquer le commerce extérieur ; on juge ce qu'il vaut sur le reste.",
    "Les anticipations de départ ne regardent pas la suite : la hausse des prix et la croissance attendues en 2010 sont les moyennes des cinq années précédentes, et la part habituelle de l'investissement est celle de ces mêmes années.",
    "Le pays ne peut pas produire plus que ce que sa population active permet : quand la demande dépasse ce plafond, le surplus est importé. L'investissement est une part du PIB attendu, celle de l'an passé, qui revient lentement vers sa part habituelle. L'emploi ne suit la production qu'à moitié dans l'année.",
    "La hausse des prix étrangers met un an à passer dans les prix intérieurs : les prix importés ont bondi en 2022, les prix intérieurs en 2023. Ce retard est posé, pas réglé.",
    "Quatre sensibilités ont été réglées sur les années FIT_FROM à 2019 du test qui part de FIT_FROM. Les années 2020 à 2025 n'ont pas servi au réglage : c'est sur elles qu'il faut juger.",
    "Les points sur les courbes sont les valeurs observées. Une croissance datée d'une année est celle qui mène à l'année suivante.",
]
supply["params"] = {
    "productivity_growth": model["params"]["productivity_growth"],
    "import_price_growth": {"value": r4(inflation if PROJ else sum(pm.values()) / len(pm)), "min": -0.05, "max": 0.2, "unit": "/an", "status": "hypothesis", "group": "conditions",
        "label": "Hausse des prix étrangers", "doc": "De combien montent chaque année les prix de ce que la France importe. C'est une donnée : le modèle ne cherche pas à l'expliquer. La valeur de départ est la moyenne observée de 2010 à 2025 ; le scénario « Conditions réelles » donne la hausse de chaque année, dont la flambée de 2022."},
}
supply["groups"]["conditions"]["doc"] = "Ce qui s'impose à tous les acteurs à la fois : les gains de productivité et les prix étrangers. Tous les modules peuvent les lire."
mods = supply["modules"]
HH_INT = 1 - FOREIGN   # part des intérêts de la dette qui entre dans le revenu des ménages
# Détenteurs de la dette publique (étape 1 des mécanismes financiers, 2026-12-01, par défaut ; HOLDERS=0 pour l ancien assemblage). Les ménages en
# direct, le secteur financier (compté avec les entreprises), la banque centrale (un secteur à part, qui rend ses
# intérêts à l'État) et l'étranger. Parts posées pour l'essai, en attendant la série historique par détenteur.
if os.environ.get("HOLDERS", "1") == "1":
    CB0 = HOLD["cb"][str(START)] if HOLD else {"japon": 0.12, "etatsunis": 0.08}.get(KEY, 0.03)
    mods["dette"]["use"] = "blocks/france/dette_detenteurs"
    mods["dette"]["with"]["cb_share"] = CB0
    mods["dette"]["with"]["fin_share"] = HOLD["fin"][str(START)] if HOLD else round(0.85 * (1 - FOREIGN - CB0), 4)
    mods["etat"]["inputs"] = {**mods["etat"]["inputs"], "interest": "dette.interest_net"}
    supply["sectors"] = {**supply["sectors"], "central_bank": "Banque centrale"}
    HH_INT = (1 - FOREIGN - CB0) - mods["dette"]["with"]["fin_share"] * (1 - 0.5)   # direct + moitié du secteur financier
# Emploi progressif : il ne comble dans l'année que la moitié de l'écart avec l'emploi qu'il faudrait pour produire,
# et la productivité que les entreprises tiennent pour normale se rapproche lentement de ce qu'elles constatent.
# Les deux valeurs sont posées, les mêmes partout ; jugée sur son erreur propre, la formule fait mieux dans les trois cas.
mods["activite"]["use"] = "blocks/france/activite_emploi"   # remplacé par activite_partage plus bas si PARTAGE
# Vitesses et effets recalés une fois par validation croisée le 2026-12-01 (tools/refit_cv.ts) : emploi 0,7 (0,5 avant),
# retour des parts investies 0,5 (0,25), effet taux − croissance 1 (3), tension 0,05 (0,1), prix importés 0 (0,25).
# Emploi recalé le 2026-12-07 par validation croisée avec la prévision dans le critère (tools/refit_employment_cv.ts) :
# vitesse 0,4 (0,7 avant), révision de la productivité habituelle 0,05 (0,1).
mods["activite"]["with"].update(employment_speed=0.4, productivity_drift=0.05)
# Les prix étrangers passent dans les prix intérieurs avec un an de retard (constaté en 2022-2023).
mods["activite"]["with"].update(import_price_lag=1, last_import_price_growth_0=r4(PM[START] / 100), expected_inflation_0=r4(inflation), import_price_weight=r4(M[START] / (GDP[START] + M[START])),
                                inflation={"observed": {str(y): round(DEFL[y + 1] / 100, 4) for y in YEARS[:-1]}})
# Anticipations de départ : ce qu'on savait l'année de départ (data/pre_start.json), pas la moyenne de la suite.
BEFORE = json.load(open("data/pre_start.json"))["rule"][f"{KEY}_{START}"] if not PROJ else {"expected_inflation": inflation, "expected_growth": r4(GDP[START] / GDP[START - 1] - 1), "investment_slack": 0}
# Projection : la croissance attendue au départ est celle de 2025 elle-même (la moyenne des cinq années précédentes
# partirait du creux de 2020) ; elle rejoint ensuite la tendance posée.
mods["activite"]["with"]["expected_inflation_0"] = BEFORE["expected_inflation"]
mods["activite"]["with"]["expected_growth_0"] = P(BEFORE["expected_growth"], "Croissance attendue en 2010", "Le rythme de croissance, prix compris, sur lequel ménages et entreprises comptaient : la moyenne des cinq années qui mènent à 2010.")
# Entreprises : l'investissement est une part du PIB attendu, celle de l'an passé, qui revient lentement vers une
# part visée. Cette part visée n'est plus lue sur le passé du pays (l'Italie, la Suède et l'Espagne ont montré qu'une
# part « habituelle » n'est pas une constante) : c'est 18 % du PIB quand emprunter coûte ce que la croissance rapporte,
# moins quand le taux dépasse la croissance que les entreprises viennent de vivre, plus dans le cas inverse.
# Les quatre valeurs (18 %, effet 3, mémoire 2 ans, retour 0,25) sont posées, les mêmes partout.
usual_share = I / Y / (1 - BEFORE["investment_slack"])   # ne sert plus qu'à l'usure du capital, pour mémoire
# L'investissement des ménages (surtout le logement, OCDE) est séparé de celui des entreprises : il revient vers une part
# commune de 6 % du PIB (choisie par validation croisée sur onze pays, tools/housing_investment_trial.ts), et la
# référence des entreprises devient 18 % − 6 % = 12 %. Les deux valeurs sont les mêmes partout.
HB = json.load(open("data/collected/household_balance.json"))["household_investment_mio"][KEY]
HH = {y: HB[str(y)] / 1000 for y in YEARS if str(y) in HB}
HH_REF, HH_RETURN = 0.06, 0.5
RETURN, NORM, GAP_EFFECT, GROWTH_MEMORY = 0.5, 0.18 - (HH_REF if SPLIT else 0), 1, 2
target_0 = NORM * (1 - GAP_EFFECT * (RATE[START] / 100 - BEFORE["expected_growth"]))
I_B = I - (HH[START] if SPLIT else 0)
DW = json.load(open("data/collected/household_balance.json"))["household_dwellings_mio"][KEY]
if str(START) in DW: H0 = DW[str(START)] / 1000
else:   # déduit : le dernier stock mesuré, prolongé comme le modèle le fait (usure 2 %, investissement des ménages, hausse des prix du PIB)
    HBALL = json.load(open("data/collected/household_balance.json"))["household_investment_mio"][KEY]
    last = max(int(y) for y in DW)
    H0 = DW[str(last)] / 1000
    for y in range(last + 1, START + 1): H0 = H0 * (1 - 0.02) * (1 + DEFL[y] / 100) + HBALL[str(y)] / 1000
    print("logements déduits", last, "→", START, round(H0, 1))
mods["entreprises"]["use"] = "blocks/france/entreprises_logement" if SPLIT else "blocks/france/entreprises_ecart"
mods["entreprises"]["inputs"] = {**mods["entreprises"]["inputs"], "inflation": "activite.inflation"}
mods["entreprises"]["with"].update(
    usual_share=NORM, share_return=RETURN, gap_effect=GAP_EFFECT, growth_memory=GROWTH_MEMORY, rate_growth_gap_0=0,
    felt_growth_0=P(BEFORE["expected_growth"], "Croissance ressentie en 2010", "La croissance du PIB, prix compris, des cinq années qui mènent à 2010."),
    investment_share_0=P(round((I_B / Y - RETURN * target_0) / (1 - RETURN), 5), "Part investie par les entreprises, héritée en 2010" if SPLIT else "Part investie héritée en 2010",
                         "Choisie pour que l'investissement des entreprises de 2010 soit celui des comptes." if SPLIT else "Choisie pour que l'investissement de 2010 soit celui des comptes."),
depreciation=P(r4(usual_share / kappa - BEFORE["expected_growth"] + BEFORE["expected_inflation"]), "Usure du capital", "La part du capital à remplacer chaque année. Déduite de la part habituelle de l'investissement dans le PIB. Elle ne sert plus qu'à tenir le capital à jour, pour mémoire."))
if SPLIT: mods["entreprises"]["with"].update(
    household_share_ref=HH_REF, household_return=HH_RETURN, housing_depreciation=0.02, household_rate_effect=float(os.environ.get("HRATE", "1")),
    housing_0=P(round(H0, 1), "Logements des ménages fin 2010", "La valeur des logements des ménages fin 2010, constructions seules (le terrain n'est pas publié). Source : OCDE, comptes de patrimoine non financier par secteur."),
    household_share_0=P(round(HH[START] / Y, 5), "Part du PIB investie par les ménages en 2010", "L'investissement des ménages de 2010 rapporté au PIB. Source : OCDE, comptes par secteur (formation brute de capital fixe des ménages et des institutions à leur service)."),
    household_investment=SEEN(HH, "Formation brute de capital fixe des ménages et des institutions sans but lucratif à leur service, surtout du logement. Source : OCDE, comptes par secteur (DSD_NASEC10, tableau 14)."),
    business_investment=SEEN({y: INVEST[y] - HH[y] for y in HH}, "Déduit : l'investissement privé (ce qui reste du PIB) moins l'investissement des ménages. Il contient donc les variations de stocks et l'écart statistique."))
mods["etat"]["inputs"] = {**mods["etat"]["inputs"], "inflation": "activite.inflation"}
mods["exterieur"]["use"] = "blocks/france/exterieur_offre"
mods["exterieur"]["inputs"] = {**{k: v for k, v in mods["exterieur"]["inputs"].items() if k != "foreign_share"}, "inflation": "activite.inflation", "capacity": "activite.capacity", "abroad_purchases": "dette.abroad_purchases"}
mods["exterieur"]["with"]["world_growth"] = r4(world if PROJ else avg(X[START], X[2025]) - sum(pm.values()) / len(pm))
wor_s = {y: (X[y + 1] / X[y] - 1 if y < 2025 else X[2025] / X[2024] - 1) - pm[y] for y in YEARS}
supply["scenarios"] = {
    "cadre": {"label": "Cadré par les faits", "overrides": {},
              "given": ([g for g in GIVEN if g != "entreprises.investment"] + ["entreprises.business_investment", "entreprises.household_investment"] if SPLIT else GIVEN) + ["activite.inflation"], "events": []},
    "reel": {"label": "Conditions réelles", "overrides": {}, "events": [
        {"at": e["at"], "set": {**{k: v for k, v in e["set"].items() if k != "inflation"}, "import_price_growth": r4(pm[e["at"]]), "exterieur.world_growth": r4(wor_s[e["at"]]),
                                "exterieur.import_share": r4(M[e["at"]] / (GDP[e["at"]] + M[e["at"]]))}} for e in events]},
    "tendances": {"label": "Tendances de 2010 prolongées", "overrides": {}},
}
# Tendance des prix intérieurs donnée (2026-11-30, décidé avec Rodolphe) : sur onze cas, rien de ce que le modèle
# contient n'explique le rythme de fond de l'inflation d'un pays. Sous « Conditions réelles », l'ancrage de la formule
# des prix devient la tendance observée : moyenne sur cinq ans centrée (posée) de la hausse des prix du PIB, dont on
# retire la part des prix étrangers telle que la formule la compte (poids des importations, un an de retard). La
# formule n'explique plus que les écarts : tension sur les capacités et chocs de prix étrangers.
W_IMP = M[START] / (GDP[START] + M[START])
imp_term = {y: pm.get(y - 1, PM[START] / 100) for y in YEARS}
def window(y): return [x for x in range(y - 2, y + 3) if x in YEARS]
mean_ = lambda xs: sum(xs) / len(xs)
TREND = {y: (mean_([infl[x] for x in window(y)]) - W_IMP * mean_([imp_term[x] for x in window(y)])) / (1 - W_IMP) for y in YEARS}
supply["scenarios"]["reel"]["overrides"] = {"activite.trend_given": 1}
# Taux observé = taux tout compris (2026-12-01) : le taux à dix ans observé contient déjà la prime que les marchés
# demandaient. Lui ajouter la prime du modèle la comptait deux fois (Japon : 1 à 4,7 points de trop, une charge
# d'intérêts de 12 % du PIB simulée contre 1,2 % observée). Quand le taux est donné, la prime du modèle est éteinte.
for sc in ("cadre", "reel"): supply["scenarios"][sc]["overrides"]["dette.risk_sensitivity"] = 0
for e in supply["scenarios"]["reel"]["events"]: e["set"]["activite.inflation_trend"] = r4(TREND[e["at"]])
# Sous « Conditions réelles », les parts des détenteurs suivent la série mesurée année par année : la part de fin
# d'année y fixe la répartition du bilan de fin d'année y (le stock de l'année y + 1).
if HOLD and os.environ.get("HOLDERS", "1") == "1":
    for e in supply["scenarios"]["reel"]["events"]:
        y = str(e["at"])
        if y in HOLD["cb"]:
            e["set"].update({"dette.foreign_share": HOLD["abroad"][y], "dette.cb_share": HOLD["cb"][y], "dette.fin_share": HOLD["fin"][y]})
supply["view"]["pinned"] = ["activite.output", "activite.unemployment_rate", "activite.inflation", "exterieur.imports", "etat.deficit_ratio"]
supply["view"]["indicators"][0]["items"] = ["activite.output", "activite.unemployment_rate", "activite.inflation", "activite.main_doeuvre_manquante"]
if SPLIT: supply["view"]["indicators"][1]["items"] = ["menages.consumption", "menages.saving_rate", "entreprises.business_investment", "entreprises.household_investment"]
supply["view"]["indicators"][3]["items"] = ["exterieur.exports", "exterieur.imports", "exterieur.demande_butee"]
supply["view"]["levers"] = ["activite.price_tension", "activite.inflation_memory", "activite.import_price_lag", "menages.price_awareness", "entreprises.gap_effect", "activite.employment_speed", "activite.unemployment_floor"]
supply["view"]["sweep"] = {"x": "activite.price_tension", "y": "exterieur.import_price_sensitivity", "z": "activite.unemployment_rate"}
# Ce que le réglage a fixé est gardé d'une génération à l'autre.
# Les sensibilités sont toujours celles réglées sur le cas 2010 : un autre départ ne les retouche pas.
path, fitted = f"models/{KEY}_{START}_offre.json", "models/france_2010_offre.json"
if os.path.exists(fitted):
    ref = json.load(open(fitted))
    for module, names in ref.get("calibrated", {}).items():
        for name in names: mods[module]["with"][name] = ref["modules"][module]["with"][name]
    supply["calibrated"] = ref.get("calibrated", {})
# ---------------------------------------------------------------- partage du revenu et impôts par assiette
# Niveau 1 et 2 du régime convenu avec Rodolphe (2026-11-29) : la comptabilité et les structures d'abord.
# Le PIB se partage en salaires, excédent et impôts sur la production (identité, vérifiée dans les onze cas) ;
# chaque prélèvement porte sur l'assiette que la loi lui donne, et c'est le secteur qui le doit qui le paie.
# Tout est mesuré (data/income_split.json) sauf la part de l'excédent distribuée aux ménages, déduite de
# la première année, et les autres recettes, résidu du total observé.
PARTAGE = os.environ.get("PARTAGE", "1") == "1"
if PARTAGE:
    SPL = json.load(open("data/income_split.json"))["pays"][KEY]
    def spl(name, y):
        d = SPL[name]
        return d[str(y)] if str(y) in d else d[str(max(int(k) for k in d))]
    w0, npt0, sub0 = spl("wage_share", START), spl("net_production_tax_share", START), spl("subsidy_share", START)
    cot0, hh0, ft0 = spl("contribution_rate", START), spl("household_income_tax_share", START), spl("firm_tax_share", START)
    # Les autres recettes observées comprennent ce que la banque centrale reverse à l'État ; le modèle verse ce
    # reversement à part (dette.remittance). On le retire du résidu pour ne pas le compter deux fois (2026-12-03).
    HOLDING = os.environ.get("HOLDERS", "1") == "1"
    def cb_of(y):
        if not HOLDING: return 0
        if HOLD: return HOLD["cb"].get(str(y - 1), HOLD["cb"][str(START)]) if y > START else HOLD["cb"][str(START)]
        return CB0
    rem = lambda y: cb_of(y) * INT[y] / GDP[y]
    oth = lambda y: spl("other_revenue_share", y) - rem(y)
    oth0 = oth(START)
    wages0, npt_bn = w0 * Y, npt0 * Y
    surplus0 = Y - wages0 - npt_bn
    # Les subventions aux producteurs sortent des prestations : elles étaient versées aux ménages jusqu'ici.
    hh_taxes0 = cot0 * wages0 + hh0 * Y + oth0 * Y
    income0 = YD + hh_taxes0 - (TR - sub0 * Y) - INT[START] * HH_INT
    dist0 = (income0 - wages0) / surplus0
    mods["activite"]["use"] = "blocks/france/activite_partage"
    mods["activite"]["with"].update(
        wage_share=P(r4(w0), "Part des salaires dans le PIB en 2010", "La part du PIB versée aux salariés en 2010, cotisations patronales comprises. Source : SRC_INCOME."),
        net_production_tax_share=P(r4(npt0), "Part des impôts sur la production en 2010", "Les impôts sur la production et les importations de 2010, nets des subventions, en part du PIB. Source : SRC_INCOME."),
        wages=SEEN({y: spl("wage_share", y) * GDP[y] for y in YEARS}, "Déduit : la part des salaires observée appliquée au PIB observé. Source de la part : SRC_INCOME."))
    mods["etat"]["use"] = "blocks/france/etat_assiettes"
    mods["etat"]["inputs"] = {**mods["etat"]["inputs"], "wages": "activite.wages", "gross_surplus": "activite.gross_surplus",
                              "household_income": "menages.household_income", "net_production_taxes": "activite.net_production_taxes"}
    del mods["etat"]["with"]["tax_share"]
    mods["etat"]["with"].update(
        contribution_rate={"value": r4(cot0), "from": START + 1}, household_income_tax_rate={"value": r4(hh0 * Y / income0), "from": START + 1},
        firm_tax_rate={"value": r4(ft0 * Y / surplus0), "from": START + 1}, other_revenue_rate={"value": r4(oth0), "from": START + 1},
        subsidy_share={"value": r4(sub0), "from": START + 1})
    mods["entreprises"]["use"] = "blocks/france/entreprises_partage_logement" if SPLIT else "blocks/france/entreprises_partage"
    mods["entreprises"]["inputs"] = {**mods["entreprises"]["inputs"], "gross_surplus": "activite.gross_surplus", "firm_taxes": "etat.firm_taxes"}
    # Part décidée mesurée sur la production attendue (2026-12-08, correction d'écriture) : la part que les entreprises
    # reportent d'une année sur l'autre est celle qu'elles ont décidée (investissement / production attendue), et non
    # plus celle qu'on constate après coup sur la production réalisée, qui accumulait les erreurs d'anticipation.
    # BASIS=0 pour l'ancienne écriture.
    if SPLIT: mods["entreprises"]["with"]["share_basis"] = float(os.environ.get("BASIS", "1"))
    del mods["entreprises"]["with"]["retained_share"]
    del mods["entreprises"]["with"]["retained"]
    mods["entreprises"]["with"]["distributed_share"] = P(round(dist0, 5), "Part de l'excédent qui va aux ménages en 2010",
        "Déduit : ce qu'il faut pour que le revenu des ménages de 2010 soit celui qu'on tire de la consommation et du taux d'épargne observés.")
    # Part distribuée donnée comme condition historique (2026-12-01, niveau 2) : sous « Conditions réelles », elle suit
    # année par année l'évolution mesurée dans les comptes des ménages (leur excédent et leur revenu net de la
    # propriété, rapportés à l'excédent de l'économie), en partant de la part déduite de la première année.
    # Les onze cas (Japon et États-Unis : OCDE, jusqu’en 2024 ; la part garde ensuite sa dernière valeur). DISTRIBUTED=0 pour l’ancien assemblage.
    HP = json.load(open("data/collected/household_primary.json"))["household_primary_mio_nac"].get(KEY)
    if HP and os.environ.get("DISTRIBUTED", "1") == "1":
        def measured(y):
            d = str(y)
            return (HP["B2A3G"][d] + HP["D4_received"][d] - HP["D4_paid"][d]) / 1000 / ((1 - spl("wage_share", y) - spl("net_production_tax_share", y)) * GDP[y])
        for e in supply["scenarios"]["reel"]["events"]:
            if e["at"] > START and str(e["at"]) in HP["B2A3G"]:
                e["set"]["entreprises.distributed_share"] = round(dist0 * measured(e["at"]) / measured(START), 5)
    # Les ménages règlent la moitié de leur dépense sur le revenu de l'année (adopté le 2026-12-01 sous la règle
    # révisée) : la boucle dépense → revenu → dépense se ferme dans l'année, résolue par le solveur.
    mods["menages"]["use"] = "blocks/france/menages_revenu_courant"
    supply["simultaneous"] = True
    mods["menages"]["inputs"] = {**{k: v for k, v in mods["menages"]["inputs"].items() if k not in ("output", "retained", "taxes")},
                                 "wages": "activite.wages", "distributed": "entreprises.distributed", "household_taxes": "etat.household_taxes"}
    HH_INCOME = {y: C[y] / (1 - SAVING[y] / 100) + spl("contribution_rate", y) * spl("wage_share", y) * GDP[y]
                 + (spl("household_income_tax_share", y) + oth(y)) * GDP[y]
                 - (TRANSFERS[y] - spl("subsidy_share", y) * GDP[y]) - INT[y] * HH_INT for y in YEARS if y in SAVING}
    mods["menages"]["with"]["household_income"] = SEEN(HH_INCOME, "Déduit : ce qu'il faut pour retrouver le revenu disponible des ménages, lui-même tiré de la consommation et du taux d'épargne observés, une fois retirés les prélèvements et les prestations observés.")
    # Les conditions réelles donnent désormais les cinq taux à la place du taux de prélèvement unique, et la part des
    # salaires. Appelé à la fin, une fois les parts budgétaires reprises et les événements de « cadre » construits.
    def partage_events():
      for sc in ("reel", "cadre"):
        for e in supply["scenarios"][sc]["events"]:
            y = e["at"]
            e["set"].pop("etat.tax_share", None)
            e["set"].pop("entreprises.retained_share", None)
            e["set"].update({"activite.wage_share": r4(spl("wage_share", y)), "activite.net_production_tax_share": r4(spl("net_production_tax_share", y)),
                             "etat.contribution_rate": r4(spl("contribution_rate", y)), "etat.subsidy_share": r4(spl("subsidy_share", y)),
                             "etat.household_income_tax_rate": r4(spl("household_income_tax_share", y) * GDP[y] / HH_INCOME[y]) if y in HH_INCOME else r4(hh0 * Y / income0),
                             "etat.firm_tax_rate": r4(spl("firm_tax_share", y) * GDP[y] / (GDP[y] * (1 - spl("wage_share", y) - spl("net_production_tax_share", y)))),
                             "etat.other_revenue_rate": r4(oth(y))})
            # Les prestations ne portent plus les subventions aux producteurs.
            if "etat.transfer_share" in e["set"]:
                e["set"]["etat.transfer_share"] = r4(e["set"]["etat.transfer_share"] - spl("subsidy_share", y) * GDP[y] / pot[y])
    mods["etat"]["with"]["transfer_share"] = {"value": r4(transfer_share[START] - sub0 * Y / pot[START]), "from": START + 1}
    # Base budgétaire (2026-12-03) : les dépenses et les transferts sont des parts d'une base qui part de la production
    # possible de départ et croît de la croissance nominale attendue, au lieu de la production possible de l'année.
    mods["etat"]["with"]["budget_base_0"] = round(pot[START], 1)
    mods["etat"]["inputs"] = {**mods["etat"]["inputs"], "growth_expectation": "activite.growth_expectation"}
    # Le revenu des ménages n'est pas « donnable » : c'est les salaires plus l'excédent distribué, et le donner
    # ferait recevoir aux ménages autre chose que ce que les entreprises versent — les comptes s'en aperçoivent.
    # Ses points observés restent affichés : c'est un contrôle libre de plus.
    supply["view"]["indicators"].append({"label": "Partage du revenu et prélèvements",
        "items": ["activite.wages", "menages.household_income", "etat.social_contributions", "etat.firm_taxes"]})
    supply["view"]["levers"] = ["etat.contribution_rate", "etat.household_income_tax_rate", "etat.firm_tax_rate", "activite.wage_share"] + supply["view"]["levers"]
    print(dict(wage_share=r4(w0), surplus_share=r4(surplus0 / Y), distributed_share=round(dist0, 4),
               income_share=r4(income0 / Y), hh_tax_rate=r4(hh0 * Y / income0), firm_tax_rate=r4(ft0 * Y / surplus0)))

# Ménages attentifs aux prix : quand les prix viennent d'accélérer, ils comptent que leurs revenus suivront.
if not PARTAGE: mods["menages"]["use"] = "blocks/france/menages_prix"
mods["menages"]["inputs"] = {**mods["menages"].get("inputs", {}), "inflation": "activite.inflation"}
# Les logements des ménages entrent dans leur patrimoine : la part du revenu consommée est recalée pour que la
# première année ne bouge pas.
if SPLIT:
    mods["menages"]["use"] = "blocks/france/menages_revenu_logement" if PARTAGE else "blocks/france/menages_logement"
    mods["menages"]["inputs"]["housing"] = "entreprises.housing"
    mods["menages"].setdefault("with", {})["consumption_income"] = r4(c_y - c_w * H0 / YD)
# Essai du 1er décembre : la consommation sans terme de patrimoine (NOWEALTH=1). La part du revenu consommée est
# recalée pour que la première année ne bouge pas.
# Essai du 1er décembre (14 h 40) : la part investie visée suit le coût réel du capital (Mésange) au lieu de l'écart
# entre taux et croissance (COST=1). La hausse des prix ressentie part de celle attendue au départ.
if COST:
    mods["entreprises"]["use"] = "blocks/france/entreprises_cout_capital"
    mods["entreprises"]["with"]["felt_inflation_0"] = BEFORE["expected_inflation"]
# Essai du 1er décembre (après-midi) : la consommation revient vers la formule habituelle au lieu de la suivre
# (ECM=1). La part dépensée l'an dernier sert d'habitude ; elle part de la part observée la première année.
if ECM:
    mods["menages"]["use"] = "blocks/france/menages_correction"
    mods["menages"].setdefault("with", {}).update(consumed_share_0=r4(C[START] / YD), target_return=float(os.environ.get("ECM_RETURN", "0.5")))
if NOWEALTH:
    mods["menages"].setdefault("with", {}).update(consumption_wealth=0, consumption_income=r4(C[START] / YD))
mods["menages"].setdefault("with", {}).update(price_awareness=1, price_trend_0=BEFORE["expected_inflation"], price_trend_time=mods["activite"]["with"]["inflation_memory"])
# Cadré par les faits : les mêmes conditions que « Conditions réelles », avant le recalage des parts budgétaires
# (les budgets y sont donnés directement en euros).
supply["scenarios"]["cadre"]["events"] = [
    {"at": e["at"], "set": {**e["set"], **({"entreprises.retained_share": round(RETAINED_SHARE[e["at"]], 5)} if e["at"] in RETAINED_SHARE and not PARTAGE else {})}} for e in supply["scenarios"]["reel"]["events"]]
if os.path.exists(path):
    kept = json.load(open(path))
    if "budget_shares" in kept:
        supply["budget_shares"] = kept["budget_shares"]
        for e in supply["scenarios"]["reel"]["events"]: e["set"].update(kept["budget_shares"][str(e["at"])])
if PARTAGE: partage_events()
if not PROJ: open(path, "w").write(json.dumps(dated(rebound(supply)), ensure_ascii=False, indent=2).replace("FIT_FROM", "2010") + "\n")

# ---------------------------------------------------------------- le modèle France (projection depuis 2025)
# `build_backtest.py france 2025` écrit models/france.json : les mêmes blocs que les tests historiques, ancrés sur
# les comptes de 2025, sans points observés ni conditions réelles. Ce qui était donné année par année devient une
# hypothèse réglable : la tendance des prix intérieurs, les prix étrangers, la demande étrangère, la population active.
if PROJ:
    old = base
    fr_ = dated(rebound(supply))
    def strip(node):
        if isinstance(node, dict):
            return {k: strip(v) for k, v in node.items() if k not in ("observed", "observed_doc")}
        return node
    for m in fr_["modules"].values():
        m["with"] = {k: v for k, v in ((k, strip(v)) for k, v in m.get("with", {}).items()) if v != {}}
    A, E, ET, D_, X_ = (fr_["modules"][k]["with"] for k in ("activite", "etat", "entreprises", "dette", "exterieur"))
    A["trend_given"] = 1
    A["expected_growth_0"]["doc"] = "Le rythme de croissance, prix compris, sur lequel ménages et entreprises comptaient au départ : celui de 2025 (Insee). La moyenne des cinq années précédentes partirait du creux de 2020. Les attentes rejoignent ensuite la croissance que l'économie réalise."
    ET["felt_growth_0"]["doc"] = "La croissance du PIB, prix compris, de 2025 (Insee)."
    A["expected_inflation_0"] = {"value": inflation, "label": "Hausse des prix attendue en 2025", "doc": "Posée égale à la tendance des prix intérieurs."}
    A["inflation_trend"] = {"value": inflation, "status": "hypothesis", "min": -0.01, "max": 0.05, "label": "Tendance des prix intérieurs",
        "doc": "Le rythme de fond de la hausse des prix du PIB, hors tension sur les capacités et hors chocs de prix étrangers. Sur onze pays et vingt ans, rien de ce que le modèle contient n'explique ce rythme (voir les tests historiques) : c'est donc une hypothèse à régler, comme la font les modèles de prévision. 0,017 fait 1,7 % par an, la valeur du premier modèle France."}
    X_["world_growth"] = {"value": world, "status": "hypothesis", "label": "Croissance de la demande étrangère",
        "doc": "De combien augmente chaque année, hors prix, ce que le reste du monde achèterait à la France si ses prix suivaient ceux de l'étranger. Hypothèse : 1 % par an."}
    fr_["modules"]["activite"]["with"]["labor_growth"] = {"value": labor, "status": "hypothesis", "label": "Croissance de la population active",
        "doc": "De combien le nombre de personnes qui travaillent ou cherchent un emploi augmente chaque année. Hypothèse : 0,2 % par an."}
    fr_["params"]["productivity_growth"] = {**old["params"]["productivity_growth"], "value": productivity,
        "doc": "De combien augmente chaque année ce que produit une personne en emploi, hors hausse des prix. Hypothèse : 0,8 % par an, proche du rythme récent. Elle fixe la production possible : la demande peut la dépasser un temps, et les prix montent alors."}
    fr_["params"]["import_price_growth"]["doc"] = "De combien montent chaque année les prix de ce que la France importe. C'est une donnée : le modèle ne cherche pas à l'expliquer. Hypothèse : comme la tendance des prix intérieurs, 1,7 % par an, pour que la compétitivité ne bouge pas d'elle-même."
    for k in ("data_file", "budget_shares"): fr_.pop(k, None)
    # Bornes mesurées sur 25 ans (outil stress_test.ts, deux curseurs à la fois) : des prix étrangers montant de plus de
    # 6 % par an pendant 25 ans font diverger la boucle prix-importations ; une dette détenue à plus de 80 % à
    # l'étranger, avec une part importée de 40 %, rend la consommation négative.
    fr_["params"]["import_price_growth"].update(min=-0.02, max=0.05)
    D_["foreign_share"] = {"value": D_["foreign_share"]["value"] if isinstance(D_["foreign_share"], dict) else D_["foreign_share"], "min": 0, "max": 0.8}
    base_tax, base_spend = E["household_income_tax_rate"]["value"], E["spending_share"]["value"]
    tax_up = r4(base_tax + 0.02 * Y / income0)   # +2 points de PIB d'impôt sur le revenu en 2025
    step = lambda k: {"etat.household_income_tax_rate": r4(base_tax + 0.005 * k * Y / income0), "etat.spending_share": r4(base_spend - 0.005 * k)}
    fr_.update(name="france", version=16, title=old["title"],
        description="L'économie française réduite à cinq acteurs : ménages, entreprises, administrations publiques, banque centrale, reste du monde. Un pas par an, de 2025 à 2050, en milliards d'euros courants. Les mêmes blocs que les tests historiques, ancrés sur les comptes de 2025.",
        time={"start": 2025, "steps_per_year": 1}, scenarios={
        "inchange": {"label": "Politique inchangée", "overrides": {}},
        "recettes": {"label": "Impôt sur le revenu +2 points de PIB", "overrides": {"etat.household_income_tax_rate": tax_up}},
        "depenses": {"label": "Dépenses −2 points", "overrides": {"etat.spending_share": r4(base_spend - 0.02)}},
        "effort": {"label": "Les deux à la fois", "overrides": {"etat.household_income_tax_rate": tax_up, "etat.spending_share": r4(base_spend - 0.02)}},
        "taux": {"label": "Taux de marché à 5,5 %", "overrides": {"dette.base_rate": 0.055}},
        "monde": {"label": "Demande étrangère en panne", "overrides": {"exterieur.world_growth": 0.0}},
        "progressif": {"label": "Les deux, étalés sur quatre ans", "overrides": {}, "events": [{"at": 2025 + k, "set": step(k)} for k in (1, 2, 3, 4)]}})
    fr_["guide"] = [
        "Ce modèle réduit l'économie française à cinq acteurs qui s'échangent de l'argent : les ménages, les entreprises (banques comprises), les administrations publiques, la banque centrale et le reste du monde. Il part des comptes de 2025 et avance année par année jusqu'en 2050.",
        "Ce sont les six blocs des tests historiques, ceux qui ont été confrontés à onze pays de 2005 à 2025 : la production se partage en salaires, excédent et impôts sur la production ; chaque impôt porte sur son assiette ; les prix montent avec la tension sur les capacités et les prix étrangers ; l'emploi suit la production avec retard ; les ménages dépensent pour moitié sur le revenu de l'année.",
        "Rien ne se perd : ce qu'un acteur dépense en plus de ce qu'il gagne, un autre doit le lui prêter. Le moteur vérifie cette égalité chaque année pour les cinq acteurs.",
        "Ce que les tests historiques recevaient année par année devient ici une hypothèse réglable, en orange : la tendance des prix intérieurs, les prix étrangers, la demande étrangère, la population active, les gains de productivité.",
        "L'année 2025 est observée : elle est la même dans tous les scénarios, et les leviers n'agissent qu'à partir de 2026. Le scénario de départ prolonge la politique de 2025 sans rien changer.",
        "D'où viennent les chiffres : le point de départ reprend les comptes de l'Insee pour 2025 (PIB, consommation, échanges, dépenses et recettes publiques, dette, intérêts, chômage), le partage du revenu et les impôts par assiette d'Eurostat, les détenteurs de la dette de la BCE. Restent posés : le taux d'épargne de 2025 (18,3 %, la série lue s'arrête en 2024), les indemnités de chômage, la position extérieure ; la valeur des logements des ménages est prolongée depuis 2011.",
        "Ce que le modèle ne sait pas faire : ni salaires qui réagissent, ni taux de change, ni banque centrale qui fixe son taux, ni règle budgétaire. À long terme, une relance ne s'efface pas comme dans les modèles de référence. C'est un outil pour comprendre des enchaînements, pas pour prévoir.",
    ]
    v = fr_["view"]
    v.update(steps=26, start="inchange", reference_label="politique inchangée",
             pinned=["activite.growth", "activite.unemployment_rate", "activite.inflation", "etat.deficit_ratio", "dette.debt_ratio"],
             sweep={"x": "etat.household_income_tax_rate", "y": "etat.spending_share", "z": "dette.debt_ratio"},
             levers=["etat.household_income_tax_rate", "etat.contribution_rate", "etat.spending_share", "etat.transfer_share", "dette.base_rate",
                     "exterieur.world_growth", "activite.inflation_trend", "productivity_growth"])
    v["indicators"][0]["items"] = ["activite.growth", "activite.unemployment_rate", "activite.inflation", "activite.main_doeuvre_manquante"]
    v["indicators"][2]["items"] = ["etat.deficit_ratio", "dette.debt_ratio", "dette.interest_ratio", "dette.market_rate"]
    v["indicators"][3]["items"] = ["exterieur.trade_ratio", "exterieur.foreign_assets", "exterieur.demande_butee"]
    open("models/france.json", "w").write(json.dumps(fr_, ensure_ascii=False, indent=2) + "\n")
    print("models/france.json écrit, version", fr_["version"])
print(dict(Y=round(Y, 1), I=round(I, 1), G=round(G, 1), TR=round(TR, 1), YD=round(YD, 1), R=round(R, 1), wealth=round(wealth), firm_debt=round(firm_debt), c_y=r4(c_y), kappa=round(kappa, 3), dep=r4(dep), E0=round(E0, 2), b0=round(b0, 2)))
print(dict(nominal=r4(nominal), inflation=r4(inflation), labor=r4(labor), productivity=r4(productivity), world=r4(world)))
