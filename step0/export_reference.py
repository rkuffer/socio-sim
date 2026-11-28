"""Dump the step-0 Python results as JSON, used as the engine's reference."""
import json
import sys
from dataclasses import asdict

from commons_sim import SCENARIOS, Params, simulate

KEYS = {"Sans politique": "baseline",
        "Crédit 50 %, éviction faible": "low_crowding",
        "Crédit 50 %, éviction forte": "high_crowding"}

base = asdict(Params())
ref = {}
for name, params in SCENARIOS.items():
    overrides = {k: v for k, v in asdict(params).items() if v != base[k]}
    series = {k: v.tolist() for k, v in simulate(params).items()}
    ref[KEYS[name]] = {"overrides": overrides, "series": series}

json.dump(ref, open(sys.argv[1], "w"))
