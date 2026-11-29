"""
Écrit data/climate_observed.json à partir de data/collected/climate.json.

Trois séries relevées à la main (émissions fossiles, concentration de CO2, température), plus ce
qu'on en déduit : les émissions en gigatonnes de carbone, et le réchauffement compté depuis
1850-1900 plutôt que depuis la période de référence du fichier de températures.

    python3 tools/read_climate.py     (depuis la racine du dépôt)
"""
import json

raw = json.load(open("data/collected/climate.json"))
V = lambda k: {int(y): v for y, v in raw[k]["values"].items()}
fossil, co2, temp = V("fossil_co2_t"), V("co2_ppm"), V("temperature_anomaly_c")

# Une tonne de CO2 pèse 12/44 de tonne de carbone ; le modèle compte en carbone.
TO_CARBON = 12 / 44 / 1e9
# Moyenne 1850-1900 : l'ère « préindustrielle » de référence. La prendre dans la série même
# dispense de connaître la période de référence du fichier, qui ne la donne pas.
PRE = sum(temp[y] for y in range(1850, 1901)) / 51

series = {
    "fossil_emissions_gtc": {"unit": "milliards de tonnes de carbone par an", "source": "DÉDUIT : " + raw["fossil_co2_t"]["source"] + ", converti en carbone (12/44)",
                             "values": {str(y): round(v * TO_CARBON, 3) for y, v in sorted(fossil.items())}},
    "co2_ppm": {"unit": "ppm", "source": raw["co2_ppm"]["source"], "values": {str(y): v for y, v in sorted(co2.items())}},
    "warming_c": {"unit": "°C par rapport à la moyenne 1850-1900", "source": f"DÉDUIT : {raw['temperature_anomaly_c']['source']}, moins la moyenne 1850-1900 de la même série ({PRE:+.3f})",
                  "values": {str(y): round(v - PRE, 3) for y, v in sorted(temp.items()) if y >= 1900}},
}
doc = {
    "about": "Séries observées pour le modèle du climat : émissions, concentration de CO2, réchauffement.",
    "collected": raw["read"],
    "note": "Écrit par tools/read_climate.py depuis data/collected/. Ne pas modifier à la main.",
    "series": series,
    "checks": [
        f"la moyenne 1850-1900 des anomalies vaut {PRE:+.3f} °C : c'est l'écart entre la référence du fichier et l'ère préindustrielle",
        f"réchauffement observé en 1959 {series['warming_c']['values']['1959']} °C, en 2024 {series['warming_c']['values']['2024']} °C",
        f"émissions fossiles 2024 : {series['fossil_emissions_gtc']['values']['2024']} GtC",
    ],
    "missing": ["les émissions dues au changement d'usage des terres (posées à 1,2 GtC/an dans le modèle)", "la concentration avant 1959 et les forçages autres que le CO2"],
}
open("data/climate_observed.json", "w").write(json.dumps(doc, ensure_ascii=False, indent=2) + "\n")
for c in doc["checks"]: print("-", c)
