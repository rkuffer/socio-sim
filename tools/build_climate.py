"""
Écrit models/climat.json à partir de data/climate_observed.json.

Le modèle est hors économie : il sert à éprouver le moteur sur un système physique, où ce qui
se conserve est du carbone et non de l'argent.

    python3 tools/build_climate.py     (depuis la racine du dépôt)
"""
import json

D = json.load(open("data/climate_observed.json"))["series"]
S = lambda n: {int(y): v for y, v in D[n]["values"].items()}
FOSSIL, CO2, WARMING = S("fossil_emissions_gtc"), S("co2_ppm"), S("warming_c")
START, END = 1959, 2100
LAST = max(FOSSIL)                      # dernière année d'émissions connues (2025 est une projection)

# ---------------------------------------------------------------- constantes et ancrages
GTC_PER_PPM = 2.124        # une ppm de CO2 pèse 2,124 GtC (rapport des masses atmosphère / CO2)
PRE_PPM = 278.0            # concentration préindustrielle, carottes de glace
LAND = 1.2                 # POSÉ : émissions dues au changement d'usage des terres, GtC/an
F2X = 3.71                 # POSÉ : forçage radiatif d'un doublement du CO2, W/m²
ECS = 3.3                  # anticipation : réchauffement à l'équilibre pour un doublement, °C
REMAINING = 0.25           # POSÉ : part du carbone émis qui reste dans l'air une fois l'océan à niveau
PUITS_0 = 120.0            # POSÉ : ce que l'océan et la végétation avaient déjà repris en 1959, GtC
# Le taux d'absorption se déduit de la SEULE année de départ, comme les ancrages des tests
# économiques : ce qui est émis en 1959 moins ce qui reste dans l'air, rapporté à l'excès de CO2
# net du reflux. Aucune année postérieure n'entre dans le calcul.
growth = (CO2[START + 1] - CO2[START]) * GTC_PER_PPM
sink = FOSSIL[START] + LAND - growth
excess = (CO2[START] - PRE_PPM) * GTC_PER_PPM
RATIO = REMAINING / (1 - REMAINING)
UPTAKE = round(sink / (excess - RATIO * PUITS_0), 5)

P = lambda value, label, doc, unit, status="calibrated", **k: {"value": value, "label": label, "doc": doc, "unit": unit, "status": status, **k}
SEEN = lambda s, first=START: {str(y): v for y, v in s.items() if y >= first}

model = {
  "name": "climat",
  "version": 1,
  "title": "Carbone et température, 1959–2100",
  "description": "Un modèle hors économie : le carbone s'accumule dans l'air, l'océan et la végétation en reprennent une part, et la température suit avec retard.",
  "time_unit": "an",
  "time": {"start": START, "steps_per_year": 1},
  "guide": [
    "Ce modèle n'a rien d'économique : il sert à voir si le moteur tient sur un système physique. Ce qui s'y conserve est du carbone, pas de l'argent, et le contrôle de cohérence du moteur le vérifie à chaque pas, comme il vérifie ailleurs les comptes d'un pays.",
    "Trois mécanismes seulement. Le carbone émis s'ajoute à celui qui est déjà dans l'air. L'océan et la végétation en reprennent une part chaque année, et en rendent une part de ce qu'ils ont déjà pris : ils s'équilibrent avec l'air au lieu d'absorber sans fin. Et le CO2 retient la chaleur, ce qui réchauffe la surface — lentement, parce que l'océan profond met des siècles à se mettre à niveau.",
    "Ces deux équilibres lents sont ce que le modèle apprend. Le scénario « Émissions arrêtées en 2026 » ne ramène pas le climat d'avant : la teneur de l'air redescend d'une cinquantaine de ppm puis s'arrête, loin au-dessus de son niveau préindustriel, et la température se stabilise au lieu de revenir. Rien n'a été réglé pour obtenir ce résultat : il vient de la forme des deux mécanismes.",
    "Ce qui est donné au modèle : les émissions fossiles, année par année, telles qu'elles ont été mesurées jusqu'en 2025. Ce qu'il calcule : la concentration et la température. Le scénario « Cadré par les faits » lui donne aussi les deux, pour que chaque formule montre son erreur propre.",
    "Ce qui manque, et qu'il faut savoir avant de lire les courbes : les émissions dues à la déforestation sont posées à une valeur constante faute d'avoir trouvé la série mondiale ; les autres gaz à effet de serre et les aérosols, de signes opposés, ne sont pas représentés ; et la part reprise par l'océan est déduite de la seule année 1959. Un modèle à quatre stocks ne remplace pas un modèle de climat.",
  ],
  "units": {
    "GtC": "des milliards de tonnes de carbone.",
    "GtC/an": "des milliards de tonnes de carbone par an.",
    "ppm": "des parties par million : le nombre de molécules de CO2 pour un million de molécules d'air sec.",
    "°C": "des degrés, comptés depuis la moyenne de 1850-1900.",
    "W/m²": "des watts par mètre carré : l'énergie retenue en plus, par unité de surface de la Terre.",
    "par an": "une part reprise chaque année.",
    "an": "des années.",
  },
  "sectors": {"atmosphere": "Atmosphère", "puits": "Océan et végétation", "dehors": "Sous-sol et forêts"},
  "open_sectors": ["dehors"],
  "params": {
    "emissions_fossiles": P(round(FOSSIL[START], 3), "Émissions fossiles", "Le carbone rejeté chaque année en brûlant charbon, pétrole et gaz, ciment compris. C'est la grandeur donnée au modèle : les scénarios y inscrivent ce qui a été mesuré, puis ce qu'on veut essayer pour la suite. Source : Global Carbon Project, via Our World in Data.", "GtC/an", "policy", min=0, max=15, step=0.1),
    "emissions_terres": P(LAND, "Émissions dues aux terres", "Le carbone rejeté en défrichant et en déforestant. POSÉ à 1,2 GtC/an, constant : la série mondiale n'a pas été trouvée. C'est environ un dixième du total, et le curseur permet d'en mesurer le poids.", "GtC/an", "calibrated", min=0, max=3, step=0.1),
    "taux_absorption": P(UPTAKE, "Part reprise chaque année", f"La part de l'excès de carbone accumulé dans l'air que l'océan et la végétation reprennent en un an. Déduite de la seule année {START} : ce qui a été émis cette année-là, moins ce qui est resté dans l'air, rapporté à l'excès d'alors diminué du reflux. Aucune année postérieure n'a servi à la fixer.", "par an", "calibrated", min=0.01, max=0.1, step=0.002),
    "part_remanente": P(REMAINING, "Part qui reste dans l'air à la fin", "Une fois l'océan et la végétation remis à niveau, la part du carbone émis qui reste dans l'atmosphère. POSÉ à un quart : l'océan n'absorbe pas indéfiniment, il s'équilibre avec l'air. C'est ce qui fait qu'arrêter les émissions ne ramène pas la teneur d'avant.", "part", "hypothesis", min=0.05, max=0.5, step=0.05),
    "carbone_puits_0": P(PUITS_0, f"Carbone déjà repris en {START}", f"Ce que l'océan et la végétation avaient déjà absorbé avant {START}. POSÉ à 120 GtC, ordre de grandeur non relu dans une source : environ la moitié de ce qui avait été émis depuis le début de l'ère industrielle.", "GtC", "calibrated", min=50, max=250, step=10),
    "concentration_preindustrielle": P(PRE_PPM, "Concentration préindustrielle", "La teneur de l'air en CO2 avant l'ère industrielle, mesurée dans les bulles d'air des carottes de glace. Elle sert de point zéro : c'est l'excès au-dessus d'elle qui est repris par l'océan, et qui réchauffe.", "ppm"),
    "gtc_par_ppm": P(GTC_PER_PPM, "Carbone par ppm", "Combien de milliards de tonnes de carbone il faut ajouter à l'atmosphère pour en élever la teneur d'une ppm. C'est une conversion d'unités, fixée par la masse de l'atmosphère.", "GtC"),
    "forcage_doublement": P(F2X, "Chaleur retenue si le CO2 double", "L'énergie supplémentaire retenue par la Terre, par mètre carré, si la teneur de l'air en CO2 double. C'est une propriété de la molécule, calculée en laboratoire et par les modèles de rayonnement, et c'est le seul endroit où la physique du CO2 entre dans ce modèle.", "W/m²", min=2.5, max=4.5, step=0.05),
    "sensibilite_climat": P(ECS, "Réchauffement final si le CO2 double", "De combien la Terre se réchauffe, une fois tout stabilisé, si la teneur en CO2 double. C'est le chiffre le plus discuté de la science du climat : le GIEC le situe probablement entre 2,5 et 4 °C. Déplacez le curseur pour voir ce que l'incertitude change.", "°C", "hypothesis", min=1.5, max=5, step=0.1),
    "autres_forcages": P(0, "Autres causes, en part du CO2", "Ce que les autres gaz à effet de serre (méthane, protoxyde d'azote) ajoutent, moins ce que les poussières industrielles renvoient vers l'espace, exprimé en part de l'effet du CO2. À 0, le modèle ne compte que le CO2 et suppose donc que les deux se compensent — ce qui est à peu près vrai sur la période, mais reste une simplification.", "part", "hypothesis", min=-0.4, max=0.6, step=0.05),
    "capacite_surface": P(7.3, "Inertie de la surface", "Combien d'énergie il faut accumuler pour réchauffer d'un degré la surface et la couche d'océan qui s'y mélange. C'est elle qui fait que la température ne saute pas d'un coup quand la chaleur retenue augmente.", "W/m²", "hypothesis", min=3, max=15, step=0.5),
    "capacite_profonde": P(106, "Inertie de l'océan profond", "La même chose pour l'océan profond, bien plus massif : il met des siècles à se mettre à niveau, et tant qu'il est en retard il tire la surface vers le bas.", "W/m²", "hypothesis", min=40, max=200, step=5),
    "echange_ocean": P(0.73, "Échange avec l'océan profond", "La vitesse à laquelle la chaleur de la surface descend vers l'océan profond.", "W/m²", "hypothesis", min=0.2, max=2, step=0.05),
    "carbone_air_0": P(round(CO2[START] * GTC_PER_PPM, 1), f"Carbone dans l'air en {START}", f"Ce que contenait l'atmosphère en {START} : {CO2[START]} ppm mesurés à Mauna Loa, convertis en milliards de tonnes de carbone.", "GtC"),
    "temperature_0": P(WARMING[START], f"Réchauffement en {START}", f"De combien la Terre s'était déjà réchauffée en {START} par rapport à la moyenne de 1850-1900. Source : Met Office, HadCRUT 5.", "°C"),
    "temperature_profonde_0": P(0.1, f"Réchauffement de l'océan profond en {START}", "POSÉ : l'océan profond avait alors pris une petite part du réchauffement de surface. Aucune mesure n'a été cherchée ; le chiffre pèse peu sur la suite.", "°C", "hypothesis", min=0, max=0.4, step=0.05),
  },
  "stocks": {
    "carbone_air": {"init": "carbone_air_0", "delta": "emissions_totales - absorption_nette", "holder": "atmosphere", "unit": "GtC", "status": "accounting",
      "label": "Carbone dans l'air", "doc": "Tout le carbone présent dans l'atmosphère sous forme de CO2. Il augmente de ce qu'on émet et diminue de ce que l'océan et la végétation reprennent. C'est le stock central du modèle."},
    "carbone_puits": {"init": "carbone_puits_0", "delta": "absorption_nette", "holder": "puits", "unit": "GtC", "status": "accounting",
      "label": "Carbone repris par l'océan et la végétation", "doc": "Tout le carbone que l'océan et la végétation ont repris à l'atmosphère depuis l'ère industrielle. Plus il est gros, plus ils en rendent : c'est ce reflux qui les empêche d'absorber indéfiniment. Il sert aussi à ce que le carbone soit conservé, et que le moteur puisse le vérifier."},
    "temperature": {"init": "temperature_0", "delta": "(forcage - retroaction * temperature - echange_ocean * (temperature - temperature_profonde)) / capacite_surface", "unit": "°C", "status": "hypothesis",
      "label": "Réchauffement", "doc": "De combien la surface de la Terre s'est réchauffée depuis 1850-1900. Elle monte tant que la chaleur retenue dépasse ce que la Terre renvoie en se réchauffant, et ce que l'océan profond lui prend.", "better": "lower", "threshold": 1.5,
      "observed_doc": "HadCRUT 5 du Met Office, moins la moyenne de 1850-1900 calculée dans la même série.", "observed": SEEN(WARMING)},
    "temperature_profonde": {"init": "temperature_profonde_0", "delta": "echange_ocean * (temperature - temperature_profonde) / capacite_profonde", "unit": "°C", "status": "hypothesis",
      "label": "Réchauffement de l'océan profond", "doc": "De combien l'océan profond s'est réchauffé. Il suit la surface avec des siècles de retard, et c'est ce retard qui ralentit le réchauffement de surface."},
  },
  "vars": {
    "emissions_totales": {"expr": "emissions_fossiles + emissions_terres", "unit": "GtC/an", "status": "accounting",
      "label": "Émissions totales", "doc": "Tout le carbone rejeté dans l'année : les combustibles fossiles et le ciment, plus la déforestation."},
    "concentration": {"expr": "carbone_air / gtc_par_ppm", "unit": "ppm", "status": "accounting",
      "label": "Teneur de l'air en CO2", "doc": "La même chose que le carbone dans l'air, exprimée comme on la mesure : en parties par million. C'est le chiffre que donne l'observatoire de Mauna Loa.",
      "observed_doc": "Moyennes annuelles de Mauna Loa (NOAA). Une seule station : la moyenne mondiale est inférieure de 1 à 2 ppm.", "observed": SEEN(CO2)},
    "absorption_nette": {"expr": "taux_absorption * (concentration - concentration_preindustrielle) * gtc_par_ppm - taux_retour * carbone_puits", "unit": "GtC/an", "status": "hypothesis",
      "label": "Repris par l'océan et la végétation", "doc": "Ce que l'océan et la végétation retirent de l'air chaque année, net de ce qu'ils lui rendent. Ils en reprennent d'autant plus que l'air en contient, et en rendent d'autant plus qu'ils en ont déjà pris. Si les émissions cessent, les deux finissent par s'égaler et l'absorption s'arrête, bien avant que l'air soit revenu à son niveau préindustriel."},
    "taux_retour": {"expr": "taux_absorption * part_remanente / (1 - part_remanente)", "unit": "par an", "status": "accounting",
      "label": "Part rendue chaque année", "doc": "La part de ce qu'ils ont repris que l'océan et la végétation rendent à l'air chaque année. Elle se déduit des deux autres : c'est elle qui fixe le point où les deux s'équilibrent."},
    "forcage": {"expr": "forcage_doublement / log(2) * log(concentration / concentration_preindustrielle) * (1 + autres_forcages)", "unit": "W/m²", "status": "calibrated",
      "label": "Chaleur retenue en plus", "doc": "L'énergie que la Terre retient en plus, par mètre carré, du fait du CO2 accumulé. Elle croît comme le logarithme de la concentration : chaque doublement ajoute autant que le précédent, ce qui veut dire que les premières tonnes comptent plus que les dernières."},
    "retroaction": {"expr": "forcage_doublement / sensibilite_climat", "unit": "W/m²", "status": "accounting",
      "label": "Ce que la Terre renvoie en se réchauffant", "doc": "De combien l'énergie renvoyée vers l'espace augmente quand la Terre se réchauffe d'un degré. C'est l'autre façon d'écrire la sensibilité du climat : plus la Terre renvoie, moins elle se réchauffe."},
    "rechauffement_equilibre": {"expr": "forcage / retroaction", "unit": "°C", "status": "accounting",
      "label": "Réchauffement déjà engagé", "doc": "Le réchauffement qui finirait par arriver si la teneur en CO2 restait à son niveau du moment et qu'on laissait tout se stabiliser. L'écart avec la température du moment mesure ce qui est engagé mais pas encore arrivé."},
  },
  "flows": [
    {"from": "dehors", "to": "atmosphere", "value": "emissions_totales", "label": "Émissions"},
    {"from": "atmosphere", "to": "puits", "value": "absorption_nette", "label": "Repris par l'océan et la végétation"},
  ],
}

# ---------------------------------------------------------------- scénarios
real = [{"at": y, "set": {"emissions_fossiles": round(FOSSIL[y], 3)}} for y in range(START, LAST + 1)]
stop = real + [{"at": LAST + 1, "set": {"emissions_fossiles": 0, "emissions_terres": 0}}]
decline = real + [{"at": y, "set": {"emissions_fossiles": round(FOSSIL[LAST] * (2050 - y) / (2050 - LAST), 3),
                                    "emissions_terres": round(LAND * (2050 - y) / (2050 - LAST), 3)}} for y in range(LAST + 1, 2051)]
model["scenarios"] = {
  "cadre": {"label": "Cadré par les faits", "overrides": {}, "events": real, "given": ["concentration", "temperature"],
            "doc": "La concentration et la température prennent leurs valeurs mesurées à la place de leurs formules. Chaque carte montre alors en trait fin ce que la formule aurait donné : c'est son erreur propre, sans les erreurs des autres."},
  "reel": {"label": "Émissions observées, puis inchangées", "overrides": {}, "events": real,
           "doc": f"Les émissions mesurées jusqu'en {LAST}, puis maintenues à ce niveau. Tout le reste est calculé."},
  "zero_2050": {"label": "Zéro émission en 2050", "overrides": {}, "events": decline,
                "doc": "Les émissions mesurées, puis une baisse en ligne droite jusqu'à zéro en 2050, déforestation comprise."},
  "arret": {"label": "Émissions arrêtées en 2026", "overrides": {}, "events": stop,
            "doc": "Tout s'arrête du jour au lendemain. Physiquement impossible, mais c'est l'essai qui montre le mieux l'inertie : ce qui est déjà émis continue d'agir."},
}
model["view"] = {
  "steps": END - START + 1, "start": "cadre", "reference_label": f"émissions de {START} prolongées",
  "money_unit": "GtC", "flow_note": "en milliards de tonnes de carbone par an",
  "pinned": ["concentration", "temperature", "emissions_totales", "rechauffement_equilibre"],
  "indicators": [
    {"label": "Le climat", "items": ["temperature", "rechauffement_equilibre", "forcage"]},
    {"label": "Le carbone", "items": ["concentration", "emissions_totales", "absorption_nette"]},
    {"label": "Les stocks", "items": ["carbone_air", "carbone_puits", "temperature_profonde"]},
  ],
  "levers": ["sensibilite_climat", "taux_absorption", "emissions_terres", "autres_forcages", "capacite_surface"],
}
open("models/climat.json", "w").write(json.dumps(model, ensure_ascii=False, indent=2) + "\n")
print(f"taux d'absorption déduit de {START} : {UPTAKE}  (émis {FOSSIL[START] + LAND:.2f}, resté {growth:.2f}, excès {excess:.0f} GtC)")
