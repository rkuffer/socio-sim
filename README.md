# socio-sim

Modular socio-economic simulation — early prototype.

- `step0/` — the commons tax-credit model written directly in Python (reference).
- `models/` — models as data (params, stocks, vars, flows, scenarios, explanations, display settings):
  `epargne.json` (smallest useful case), `village.json` (medieval village, counted in grain), `retraites.json` (pay-as-you-go pensions), `commons.json` (commons tax credit), `commons_deciles.json` (the same, detailed by income group), `france.json` (four-sector model of the French economy, anchored on the 2025 national accounts).
- `engine/` — generic TypeScript engine that runs any such model file.
- `ui/` — the browser workbench (node graph, inspector, charts). `cd ui && npm install && npm run build` writes `ui/dist/index.html`.

- `tools/` — the scripts that generated `france.json` and `commons_deciles.json` from their
  real-world anchors. Kept for traceability (paths are hard-coded); the JSON files are the source of truth.

## Run (Node >= 22.6)

    cd engine && npm install
    npm test                      # includes the comparison against step0
    npm run sim -- ../models/commons.json
    npm run sim -- ../models/commons.json --scenario low_crowding --set credit_rate=0.8 --show social_capital,deadweight
    npm run sim -- ../models/commons.json --graph     # nodes + edges for a future node editor

## Model file

- `params`: constants, each with a `status` (`policy`, `calibrated`, `hypothesis`).
- `vars`: formulas, evaluated every step in dependency order. A circular definition is an error:
  feedback must go through a stock.
- `stocks`: `init` (parameters only) and `delta` (change per step). All stocks move simultaneously.
- `flows`: money moving between sectors. At every step each sector's inflows must equal its
  outflows, otherwise the run stops with the sector and step.
- Formulas: `+ - * / ^`, comparisons, `min max exp log abs sqrt if step clamp`, and `t` (step index).

- A stock with a `holder` and/or an `issuer` is financial: its change enters the accounting
  check of those sectors (inflows - outflows = change in assets - change in liabilities).

`step0/` stays the balanced-budget reference: with `debt_financing = 0` the JSON model must
reproduce it exactly, and a test checks that.

- `dimensions` split the population into groups (income deciles, age classes). A param, stock or
  var with `"over": "<dimension>"` holds one value per group; formulas apply group by group, and
  `mean total gini at top_share bottom_share` bring a detailed quantity back to a single number.
  A detailed series is recorded both per group (`groups`) and as its weighted mean (`series`).

Not there yet: unit checking (units are stored but not verified), ageing cohorts, crossing two
dimensions. Detailed models run about ten times slower than single-number ones (closure per group).
