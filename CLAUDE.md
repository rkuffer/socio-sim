# socio-sim — context for Claude

A modular socio-economic simulation: a generic stock-and-flow engine, a browser workbench to
explore and edit models, and a small library of models. Started on 2026-11-28 as an exploration
with Rodolphe (GitHub `rkuffer`), who owns the project and its direction.

## Working agreements

- **Language.** Discuss in French. Everything a person reads in the workbench is French: labels,
  explanations (`doc`), guides, error messages, code comments. Identifiers, file names, test names
  and commit messages are English.
- **Git.** Push directly to `main`, one commit per step, with a message that says what changed and why.
- **Claude runs the code.** Rodolphe does not run it locally. Build, test and check here, then
  publish the workbench so he can try it.
- **Report plainly.** Say what was verified and how, what was not, and which numbers are measured,
  deduced or simply posited. Surprising model results are reported as such, with the hypothesis
  they hang on.
- **Explain as you go.** Rodolphe is a developer, not an economist. Every notion in a model carries
  a plain-language `doc`. New concepts are explained before they are built on.
- **What stays out of this repository.** The claude.ai project "socio-sim" holds working notes
  between Rodolphe and Claude that are not for publication. Never copy a project document into
  the repository; only this file is mirrored there, one way, from here.
- **Design before large changes.** For anything that reshapes the engine or the model format,
  propose the design and the decisions that are his, then build.
- **Good sense over the letter of a condition** (Rodolphe, 2026-12-01: « privilégier le bon sens au respect
  borné des conditions, de façon raisonnable »). Conditions are still written before a run, and still
  reported as met or missed; when one is missed by a little and everything else points the other way, judge
  the whole and say why, rather than refusing by reflex. What stays firm: no tuning after seeing results
  passed off as posited, and every verdict traced.

## Layout

- `engine/` — TypeScript engine, no dependencies at run time. `src/expr.ts` (formula language),
  `src/engine.ts` (compile and run), `src/modules.ts` (blocks and flattening), `src/given.ts` (given or computed), `src/load.ts`
  (reads a model and its blocks from disk), `src/cli.ts`, `test/engine.test.ts`.
- `ui/` — the workbench: `app.ts` (plain TypeScript and SVG, no framework), `index.template.html`,
  `build.mjs` (esbuild bundles engine, UI and models into one self-contained `dist/index.html`).
- `models/` — one JSON file per model. They are the source of truth. `models/blocks/<model>/`
  holds the blocks a modular model assembles.
- `data/` — observed series with their sources, for back-testing. `france_observed.json` says
  per series where it comes from, and lists what is posited or still `missing`;
  `germany_observed.json` does the same for the second country (debt and bond yields still
  missing). `italy_observed.json` (2026-11-29) is written by `tools/read_country.py italie` from
  `data/collected/italy.json` (World Bank and Eurostat saving-rate figures read by hand, kept as
  read) and the Eurostat files, in national currency. `sweden_observed.json` likewise (`read_country.py suede`),
  but with national accounts and labour market from Eurostat's API (`nama_10_gdp`, one item per call; calls
  may be made in parallel): the World Bank API refused every Swedish call that day. `data/eurostat/` holds Eurostat exports, read by `tools/read_eurostat.py`. Note: Eurostat's
  interest (D41) includes the FISIM correction, the French series taken from Insee does not
  (50.7 against 54.0 bn in 2010). `data/insee/`
  `climate_observed.json` (2026-11-29) is outside economics: emissions, CO2 concentration and
  temperature, written by `tools/read_climate.py` from `data/collected/climate.json`. `data/insee/`
  holds Insee's own spreadsheets, unmodified; `tools/read_insee.py` reads them into the JSON
  (needs openpyxl) and checks two accounting identities on the way.
- `step0/` — the first Python prototype. `export_reference.py` produces `engine/test/reference.json`,
  which the engine must reproduce.
- `tools/` — scripts that generated `france.json` and `commons_deciles.json` from real-world
  anchors (paths hard-coded; kept to trace where values come from). `build_backtest.py` is
  live: it regenerates the back-test models from `data/` for a country and a start year
  (`build_backtest.py`, `build_backtest.py 2005`, `build_backtest.py allemagne 2005`; run from
  the repository root), and `france.json` itself with `build_backtest.py france 2025`. What differs between countries is in its `PAYS` table. `calibrate_supply.ts` fits or re-applies
  the supply-side settings. `formula_errors.ts` measures each formula's own error with observed inputs. `lever_responses.ts` applies Mésange's variant shocks to the France models (the third check). `unemployment_measure.ts` measures how employment reacts to output, in the data and in the forecast setting. `forecast_decomposition.ts` splits the model's own forecast error by formula; `business_investment_diag.ts`, `consumption_diag.ts` and `income_diag.ts` diagnose business investment, consumption and household disposable income on four-year windows. `forecast_test.ts` is the forecast test: start at a year O, give the model only what was known at O, compare years O+1 to O+4 with what happened. The `*_trial.ts` scripts replay one trial each and print its pre-written verdict. `read_prestart.py` writes `data/pre_start.json`, what was known before each start year.

## Commands (Node >= 22.6)

    cd engine && npm install && npm run typecheck && npm test
    npm run sim -- ../models/france.json            # run every scenario of a model
    cd ui && npm install && npm run build           # type-checks, then writes ui/dist/index.html
    cd engine && node ../tools/calibrate_supply.ts  # refit the supply-side variant (add --write to save)

Visual check: headless Chrome on `ui/dist/index.html`
(`google-chrome --headless=new --no-sandbox --screenshot=... --window-size=1440,1000 file://...`).
To open a given model or node in a test copy, insert calls after `void connectStore();` in the bundle.

## The published workbench

- Artifact "Atelier de simulation", slug `2fb5bec4-5cdd-49d1-bad3-6087b6da77c1`,
  https://claude.ai/artifact/6thm7fgQcqLTrqwpqzgW6c — republish `ui/dist/index.html` as `index.html`
  after each step (read the current version first; it declares the `db` capability).
- **Saving is the person's decision** (Rodolphe, 2026-11-29: automatic saving piled up models
  nobody meant to keep). A change is a trial held in memory for the session (`working`), shown as
  "Essais non enregistrés" with "Enregistrer" and "Annuler mes essais"; reloading the page forgets
  it. Switching scenario alone is not a trial. Only "Enregistrer" (and pasting a model) writes a
  saved version: per model, in the browser and in the artifact's database (collection `drafts`,
  one document per model key). Reading one from here shows what Rodolphe chose to keep. The
  documents are large: read one by path rather than listing the collection. Drafts written by the
  earlier automatic saving are still there, most of them set aside as "(votre version
  précédente)" by today's version bumps; each can be removed with "Supprimer ce modèle".
- **Two views** (2026-11-29), switched in the header. "Résultats" opens first: a side column
  (the guide's first paragraph, then the model's main levers as sliders) and, in all the remaining
  space, large charts grouped by theme. "Modèle" is the graph and editing view, with the band of
  pinned curves, as before. Clicking a chart title in Résultats opens that notion in Modèle.
  The two lists are separate by decision: pins are the user's working tool, `view.indicators`
  (`[{label, items}]`) and `view.levers` (plain params) are chosen per model as representative of
  its subject (tested: every model declares them). Shares and rates are shown as percentages;
  a curve with observed points is drawn neutral (no favourable/unfavourable colour) and its card
  gives the mean gap to the observed. Deferred by Rodolphe: comparing scenarios side by side
  (readability). Block texts are written for France and euros: a model used elsewhere carries
  `view.wording` (phrase → phrase), which `flatten` applies to labels, docs and units, never to
  formulas (tested); the generator writes it for every country but France.
- **Given or computed** (2026-11-29, `engine/src/given.ts`, `provenance(spec, {steps, overrides, events})`).
  In a looped model structure cannot tell, so it is an experiment: rerun with every belief shifted
  (×0.9; a second run also wakes beliefs set at zero, to 0.05) and see which curves did not move.
  A belief is a param read by formulas, not `policy`, with no dated values; params read only by
  stock `init` are the starting point. `given` = unmoved; `given_now` = unmoved only while a zero
  belief stays zero (`dormant(id)` names it: exports in the supply models, price sensitivity 0);
  `computed` otherwise, and `leansOn(id, depth)` lists the given notions and fed params within
  `depth` formulas. Shown only in models carrying `observed` points: result cards (a "donné au
  modèle" mark replaces the mean gap; computed cards name up to four fed sources) and the notion
  card in the Modèle view. Tested on the 2005 back-tests. No share is computed ("GDP is 60 % given"
  cannot be said).
- **Time units** (2026-12-05): a model without a calendar whose `time_unit` is neither `an` nor `trimestre` (`jour`, `semaine`) is counted in its own step in the workbench ("400 jours simulés", axes ending in "60 semaines"); keep `steps_per_year: 1` for such models.
- **Bump a model's `version` whenever a built-in model changes.** A saved draft of an older version
  is then set aside as "(votre version précédente)" instead of hiding the new model.

## Model format, in short

- `params` (`value`, or `values` + `over` for one value per group), `stocks` (`init` reads params
  only, `delta` is the change per step), `vars` (`expr`), `flows` between `sectors`, `scenarios`
  (parameter overrides and dated `events`), `dimensions`, `guide`, `units`, `view` (display
  settings), `groups`, `time`.
- Every node has `label`, `doc`, `unit`, and a `status`: `policy` (a lever), `hypothesis`
  (a belief to vary), `calibrated` (measurable, value approximate), `accounting` (true by construction).
- `groups` are visual only: `{label, doc, parent?, headline?}`, and each node may name a `group`.
  The workbench opens on the collapsed overview when a model has groups (boxes you enter, a
  breadcrumb, "Tout à plat" for the old flat view). Links between two boxes are merged; inside a
  group, neighbouring groups sit on the edges and links between them are hidden. The computation
  never sees groups. `france.json` and `commons_deciles.json` have them; the other models do not.
- **Modules.** A block (`models/blocks/...`) is a closed small model: `inputs` (names it reads
  outside), `outputs` (its notions others may read), its own `params`/`stocks`/`vars`/`flows`
  (sectors are the model's), `label`, `doc`, `headline`. A model lists `modules: {name: {use,
  inputs: {input: "module.output" | top-level name}}}`; an unwired input takes the model's own
  notion of the same name (the "general conditions"). `flatten(spec, library)` renames every
  notion `module.notion` (identifiers may contain dots) and yields an ordinary model in which
  each module is a group with `module: true` and `outputs`. `compileModel` refuses an unflattened
  model, and enforces privacy on the flat one: a formula may read another module's notion only
  if it is listed in that module's `outputs`. A module use may carry `with: {notion: number |
  {fields}}` to retouch a block's values, series, labels or `observed` data — never its formulas. Always load models through `loadModel` (disk) or
  `flatten` (workbench). Wiring is and stays formula-based: Rodolphe ruled out mouse wiring
  (2026-11-28) as hard to constrain and ill-suited to the complexity aimed at.
- **Time as data.** `time: {start, steps_per_year}` is the calendar; with a `start`, every date in
  a model is a year (2027, 2026.5), otherwise a step number (`calendarOf`, `stepOf`, `dateOf`).
  A scalar param may carry `series` (date → value, `between: "hold"` by default or `"linear"`;
  `value` holds before the first date) and `from`, the date from which a setting of it takes
  effect. A scenario may add `events: [{at, set: {param: value}}]`. One rule orders them all:
  **a change replaces whatever was planned after it** (series < override at `from` < events by date).
  `run()` returns `params`, the timeline of each param that varies. Vars and stocks may carry
  `observed` (date → measured value): drawn as points with the mean gap, never used in the computation.
  In the workbench, a slider on a param with `from` writes the series point at that date, and a
  scenario's events are written into the params' `series`, so the param card shows one timeline.
- **Given notions.** `run({given: [...]})`, a scenario's `given`, or the model's top-level `given`
  (the current setting, which the workbench edits and a scenario replaces): each listed var or
  stock takes its `observed` value at the dates where one exists, its formula elsewhere. The
  formula is still computed; `RunResult.formula[id]` is what it made with the inputs actually
  used, so `formula − series` is the formula's own error. Refused: a notion without observed
  values, one detailed by group, a stock held or owed by a sector. `observed_doc` says where
  derived observed values come from. In the workbench a notion can be switched only if some
  scenario of the model lists it; the Résultats side column has the "Cadrage par les faits"
  panel (a checkbox and the error per notion, "Tout donner / Tout libérer"), cards and the
  notion card carry a "donné / calculé" switch, and a thin green line shows what the formula
  would have made. A combination that breaks the accounts is undone.
- Indicators may declare `better: "higher" | "lower"` and a `threshold`; curves turn green or red.
- **Witnesses** (2026-11-29): a var or stock may declare `witness: true` — a quantity that must be
  zero, measuring what a guarding `max`/`min` in a formula swallows. Rule of writing: **every bound
  that protects a formula from its own error carries a witness**; bounds that are real limits of
  the world (no more land than there is, no more repaid than is owed) do not. The workbench reads
  a witness as `better: lower` at threshold 0, shows a red banner "Hors du domaine de validité"
  above both views as soon as one is awake (label, worst value, years; the label opens the notion),
  and **withdraws the favourable/unfavourable verdict from every other curve** while it is.
  `stress_test.ts` flags on the model's witnesses. Tested: witnesses are scalar (a detailed one is
  summed into a scalar witness), every model shipped without observed points keeps them at zero in
  all its scenarios, and each one wakes when its guard is pushed. Current witnesses:
  `activite.main_doeuvre_manquante`, `exterieur.demande_butee`, `eviction_excessive` (commons,
  commons_deciles: the crowding-out guard on motivation), `recolte_sans_surplus` (village: the
  `max(1, harvest − seed)` guard; it also wakes when the village dies out), `retraite_trop_courte`
  (retraites: `max(1, life_expectancy − retirement_age)`; out of reach of the sliders, kept for
  formula edits).
- Formulas: `+ - * / ^`, comparisons, `min max exp log abs sqrt if step clamp`, `t` (step index),
  and over a dimension `mean total gini at top_share bottom_share`.
- **A feedback loop goes through a stock, unless the model declares `"simultaneous": true`** (2026-12-01).
  Without the declaration the engine rejects instantaneous circular definitions, as before (most are
  typos). With it, variables that read each other within a step form a *simultaneous block* (strongly
  connected components, Tarjan; `CompiledModel.blocks`), solved together at each step by a damped Newton
  search on f(x) − x = 0, starting from the previous step's solution; at the first step from each var's
  `guess` (a formula reading params only, like a stock's `init`; 0 without it), followed by 50 in-order
  passes (each unknown takes what its formula returns). A step is kept if it lowers the sum of squared
  gaps, each scaled by its size at the start of the search (scaling by the current value let a diverging
  search look converged); when Newton's direction leads nowhere (a kink: `max`, the production ceiling),
  the plain step x ← f(x), then in-order passes, are tried before giving up. The rest of the model is
  computed in order as before, and a model without loops follows the very same path (tested: identical
  series). A given notion observed at a step is not an unknown: it cuts the loop, and `formula` still
  records what its formula made. No solution, no number, or no convergence throws `SolverError` (block,
  step) — never a silent approximation. Refused: a notion detailed by group inside a loop. The accounting
  check runs after the solve, unchanged. `flatten` renames `guess`; `with` cannot retouch it.
- **Accounting.** At every step, for each sector: inflows − outflows = change in its assets −
  change in its liabilities. Stocks declare `holder` / `issuer`. `open_sectors` are exempt
  (they create or absorb what circulates). A model that does not balance does not run.
- A test checks that every model compiles, balances, runs under each scenario, and documents
  every node.

## Models

| File | What it is | Notes |
|---|---|---|
| `epargne.json` | Savings account, 5 nodes | The elementary brick: a stock, a formula, a loop. No accounting. |
| `boutique.json` | A shop's stock, weekly, 60 weeks | Small model 2 (2026-12-05): a balancing loop with a delivery delay oscillates. Two stocks (shelf, orders in transit), first-order delay; the lever "prise en compte des commandes en route" (0 → 1) removes the waves. Version 2 (same day, Rodolphe saw lost sales stay at zero everywhere): the stock target is in weeks of sales (1.5) instead of a fixed 200 crates, and the demand jump is its own lever (`hausse_demande`, from week 5) instead of an event that overwrote the demand slider. Lost sales: +20 % 3 crates over 2 weeks, slow delivery 26 over 4, +50 % 148 over 7, careful shopkeeper 0. Values posited for the example. No accounting. |
| `epidemie.json` | SIR epidemic, daily, 400 days | Small model 3: conservation. Three compartments declared as sectors, two flows: the engine checks that nobody appears or vanishes. Contaminations written `S × (1 − exp(−β I / N))` so a day can never infect more than remain (the plain product broke the accounts at R0 6, duration 2). Peak 23 352 sick without restrictions, 21 967 with restrictions days 30–90 (only delayed), 5 414 with restrictions to day 150 then 0.4. |
| `sim.json` | Godley and Lavoie's SIM, yearly | Small model 4: the simultaneous solver on the book's model, as shipped in the tests (Table 3.4 reproduced, stationary state G/θ = 100). Scenarios from the stationary state: spending 20 → 25 gives 125, tax 20 → 25 % gives 80. |
| `epargne_dix.json` | The savings account for ten households | Small model 5: a dimension and the aggregates `mean gini top_share bottom_share at`. Finding written into its guide: at equal rates compound interest leaves the Gini unchanged (equal deposits lower it) while the gap in euros grows; with a 4-point return advantage for the richest the Gini dips for about twenty years, then the richest's share ends above its start (43 → 47 % in 60 years). Starting sums posited. |
| `pecherie.json` | A fishery: fish stock and fleet, yearly | Small model 6: two loops and a tipping point (logistic growth with an Allee threshold at 100 kt, catch `(P + growth) × (1 − exp(−q × boats))`, fleet growth bounded by `(revenue − cost) / (revenue + cost)`, so no guard and no witness). Open access collapses around year 17; a quota of 60 kt from the start holds the stock near 730 kt with 400 boats earning just their costs; a moratorium from year 14 saves it, the same from year 17 does not. Starting stock is a share of capacity (an absolute value above capacity made the yearly logistic blow up). All values posited. |
| `village.json` | Medieval village, counted in grain | Malthusian ceiling emerges. Uses open sectors. Textbook orders of magnitude, unsourced. |
| `retraites.json` | Pay-as-you-go pensions | Demonstration only: departures and deaths are smoothed, so age reforms act too fast. Needs cohorts. |
| `commons.json` | Commons tax credit, one adult | Must stay equal to `step0` when `debt_financing = 0` (tested). |
| `commons_deciles.json` | Same, 11 income groups | D1–D9, 90–99, top 1 %. Anchored roughly on WID 2023 income shares and DGFiP income-tax concentration (tested). Two credit rates (time, goods) and a time-for-money trade-off. With flat groups it must equal `commons.json` (tested). |
| `france_2010.json` | The same six blocks re-anchored on 2010, with observed points to 2025 | Generated by `tools/build_backtest.py`; do not edit by hand. Scenario `reel` feeds prices, labour force, exports, rates and the budget actually voted; `reel_commerce` also feeds the observed import share (diagnostic); `tendances` feeds nothing. Finding (tested as a guard): GDP within 1 % until 2019, then +9 to 10 % too high from 2022 (unchanged when Insee data replaced the first estimates); unemployment about 2 points too low before 2020 and at zero after. Feeding the observed import share cuts the 2025 GDP error to +3.5 % but opens a −5 % gap by 2019: the early fit rests on offsetting errors (imports too low, domestic demand too low). Interest paid is 20–40 % too high in 2013–2020: the rate paid on debt falls about 0.3 point too slowly, on a debt that is itself too high. |
| `france_2010_offre.json` | The same back-test with blocks swapped (six since version 30, `dette_detenteurs` included) (`activite_emploi` since version 13, `exterieur_offre`, `entreprises_ecart` since version 15, `menages_prix`) | Inflation is computed (expectations + capacity pressure + foreign prices) instead of given; exports and the import bill react to relative prices. Generated by `build_backtest.py`; four sensitivities and the yearly budget shares are fitted by `tools/calibrate_supply.ts` on 2010–2019 and kept in the file (`calibrated`, `budget_shares`). First run, imports modelled: bar set beforehand **not met** (GDP gap on 2022–2025 4.9 % against 3 %, lowest unemployment 4.6 % against 5 %; imports 12–22 % too low after 2019; flat fit). Second run, as agreed with Rodolphe: **the import share is given year by year**, like foreign prices — the model no longer claims to explain trade. Then GDP gap 2.3 % and lowest unemployment 5.7 %: within the bar, but on a weaker test, and unemployment is now too high (mean gap 2.7 points on 2022–2025, 12.5 % simulated in 2022 against 7.3 %). Fitted values changed completely between the two runs (price tension 1.2 → 0.1), which says how weakly sixteen years pin them down. Since version 3 (2026-11-28) foreign prices pass into domestic prices a year later (`import_price_lag: 1`, posited, not fitted): GDP mean gap 0.9 % on 2010–2019, 1.9 % on 2020–2025, worst year 2023 (−4.8 %); inflation gap 2020–2025 1.75 → 0.56 point; unemployment 2022 10.2 % simulated against 7.3 %, 2023 11.5 % against 7.4 %. **Version 5 (2026-11-28, evening; version 6 adds the lockdowns, see the trials of 2026-11-29 for current figures):** starting expectations come from the five years before the start (`data/pre_start.json`), capital is revalued, the start-year investment gap fades, and demand above what the labour force can produce is imported. GDP mean gap 1.1 % on 2010–2019, 2.3 % on 2020–2025 (worst: +4.2 % in 2020, −2.9 % in 2023); unemployment gap 0.7 and 1.8 points (2023: 11.3 % simulated against 7.4 %). Not used by `france.json`. |
| `france_2005.json`, `france_2005_offre.json` | The second historical case: same blocks, start in 2005 | Same generator (`build_backtest.py 2005`), no new fitting: the supply variant keeps the four sensitivities fitted on the 2010 case (`calibrate_supply.ts --model france_2005_offre --keep` only adjusts budget shares). Supply variant: GDP within 4 % every year for 21 years (mean gap 2.4 % on 2005–2009, 1.7 % on 2010–2019, 2.2 % on 2020–2025, with the one-year delay on foreign prices); it misses the depth of 2009 (GDP 3.2 % too high, unemployment 2.4 points too low). **Version 5:** GDP within 5 % every year, mean gap 2.5 / 0.8 / 2.1 % on the three periods; it now misses the 2007–2008 boom (GDP 4 % too low) and unemployment is worse than before (mean gap 1.5 / 1.5 / 2.4 points against 0.7 / 0.8 / 1.9): starting expectations taken from 2000–2005 (nominal growth 3.6 %) fall back, and investment with them. Demand-led: drifts 2–4 % high through the 2010s and ends 12 % too high with unemployment at zero. Posited 2005 anchors: benefits 27 bn, foreign share of debt 0.45, net foreign position 0. |
| `allemagne_2005.json`, `allemagne_2005_offre.json` | Another country: Germany 2005–2025, same blocks | `build_backtest.py allemagne 2005`; no formula changed, and the supply variant keeps the four sensitivities fitted on France (`calibrate_supply.ts --model allemagne_2005_offre --keep`). National accounts from the World Bank (one revision behind Eurostat after 2012, up to 1.3 %), public accounts, debt and yields from Eurostat. Posited: benefits 50 bn, foreign share of debt 0.40, net foreign position +250 bn. Supply variant (with the one-year delay on foreign prices): GDP within 5 % every year except 2020 (6 %), mean gap 1.1 % on 2005–2009, 2.5 % on 2010–2019, 2.5 % on 2020–2025. **Unemployment did not transfer** until version 5: 4 to 5 points too high in 2010–2013. **Version 5:** GDP mean gap 1.1 / 2.4 / 2.5 %, unemployment gap 0.5 / 1.3 / 1.4 points (was 1.9 / 3.2 / 2.0), within 1.5 points every year to 2013; from 2015 simulated unemployment sits on the 2 % floor (observed 3 to 4.6 %): the model overheats, private investment 2 to 4 points of GDP too high in 2013–2019, and the ceiling hides it. Demand-led: GDP 12–15 % too high at the end. |
| `italie_2005.json`, `italie_2005_offre.json` | The fourth case, never looked at before: Italy 2005–2025 | `read_country.py italie`, `read_prestart.py`, `build_backtest.py italie 2005`, `calibrate_supply.ts --model italie_2005_offre --keep --write`; nothing retouched. Posited: benefits 10 bn, foreign share of debt 0.45, net foreign position −250 bn; short-time work 0.95 and 0.49 million FTE (INPS hours as quoted by UIL, 2,040 hours a job; the end of 2021 posited). **The adopted formulas do not transfer** — see "Fourth case" below. Supply variant, all free: GDP mean gap 1.8 / 5.1 / 3.3 %, unemployment 1.7 / 2.9 / 3.3 points. Demand-led: 1.9 / 3.2 / 10.6 %, GDP 17 % too high in 2025, unemployment at zero. |
| `suede_2005.json`, `suede_2005_offre.json` | The fifth case, outside the euro: Sweden 2005–2025, in kronor | Same chain as Italy, nothing retouched. **Everything but the data is posited**: benefits 35 bn kr, foreign share of debt 0.35, net foreign position −600 bn kr, short-time work 0.12 and 0.03 million FTE. Labour force is 15–64, the unemployment rate 15–74. Supply variant, all free: GDP mean gap 1.4 / 1.4 / 2.2 %, unemployment 0.4 / 2.5 / 4.9 points (3 % simulated against 8 %). Demand-led: 1.2 / 1.7 / 7.9 %. See "Fifth case" below. |
| `espagne_2005.json`, `espagne_2005_offre.json` | The sixth case: Spain 2005–2025, a boom then a collapse | `read_country.py espagne` (national accounts from Eurostat, labour market from the World Bank: Eurostat's unemployment series starts in 2009), nothing retouched. All posited beyond the data: benefits 14 bn, foreign share of debt 0.45, net foreign position −500 bn, short-time work 0.9 and 0.35 million FTE. **The model prolongs the boom**: supply variant GDP mean gap 4.2 / 24.4 / 17.6 %, unemployment 2.7 / 8.1 / 5.8 points; demand-led 3.9 / 13.2 / 17.4 %. See "Sixth case" below. |
| `pologne_2005.json`, `pologne_2005_offre.json` | The seventh case: Poland 2005–2025, in zlotys, a catching-up economy outside the euro | `read_country.py pologne` (Eurostat national accounts, World Bank labour market; total capital formation deduced from the identity, not read), nothing retouched. All posited beyond the data: benefits 6 bn zł, foreign share of debt 0.30, net foreign position −450 bn zł, short-time work 0.3 and 0.05 million FTE. Supply variant, all free: GDP mean gap 2.9 / 6.9 / 6.4 %, unemployment 3.9 / 4.6 / 4.3 points. See "Seventh case" below. |
| `tchequie_2005.json`, `tchequie_2005_offre.json` | The eighth case: Czechia 2005–2025, in korunas, named in advance as the fresh case of the price-norm trial | `read_country.py tchequie` (Eurostat national accounts and saving rate via the API; labour market from the World Bank — the lowercase `country/cz` URL answers where `country/CZ` is refused; Eurostat's LFS tables carry Czech data only from 2009), nothing retouched. All posited beyond the data: benefits 10 bn Kč, foreign share of debt 0.30, net foreign position −1,000 bn Kč, short-time work (Antivirus) 0.15 and 0.03 million FTE. All free: demand-led GDP mean gap 0.9 / 7.9 / 6.3 %, unemployment 2.5 / 4.8 / 2.6 points, missing labour force up to 8.2 %; supply GDP 2.2 / 2.1 / 11.3 %, unemployment 1.0 / 1.8 / 0.2 points, demand over the ceiling up to 7.9 % (the real economy did run at 2 % unemployment in 2017–2019). The simulated price level ends 15.6 % too low: the deflator of a catching-up economy outruns consumer prices, as in Sweden. |
| `hongrie_2005.json`, `hongrie_2005_offre.json` | The ninth case: Hungary 2005–2025, in forints, named in advance as the fresh case of the corrected price-norm candidate | `read_country.py hongrie` (same chain as Czechia: Eurostat via the API, World Bank labour via lowercase `country/hu`; 2025 values provisional), nothing retouched. All posited beyond the data: benefits 90 bn Ft, foreign share of debt 0.50, net foreign position −19,000 bn Ft, short-time work 0.05 and 0.01 million FTE. Pre-start anchors are the highest of the nine: expected inflation 6.45 %, expected nominal growth 11.1 %. All free: demand-led GDP mean gap 7.3 / 13.3 / 13.0 %, missing labour force up to 14.9 %; supply GDP 3.0 / 8.8 / 6.9 %, unemployment 2.7 / 3.6 / 1.4 points, demand over the ceiling up to 8.1 %. |
| `japon_2005.json`, `japon_2005_offre.json` | The tenth case, the first outside Europe: Japan 2005–2025, in yen | `read_country.py japon`: national accounts and general-government accounts from the **OECD SDMX API** (reachable with WebFetch, `format=jsondata`; dataflows `DSD_NAMAIN10@DF_TABLE1_EXPENDITURE` and `DSD_NASEC10@DF_TABLE12`, gross saving rate deduced from `DSD_NASEC10@DF_TABLE14` as B8G/(B6G+D8), the Eurostat concept), labour market from the World Bank (lowercase `country/jp`), gross public debt from the IMF WEO and 10-year yields from the OECD, both read on FRED. **Filled, and flagged in the sources:** public flows for 2025 hold the 2024 share of GDP (posited); debt for 2024–2025 is the previous year plus the deficit (deduced). All posited beyond the data: benefits 1,500 bn ¥, foreign share of debt 0.10, net foreign position +180,000 bn ¥, short-time work 0.8 and 0.4 million FTE. Pre-start anchors: expected inflation **−1.35 %**, expected nominal growth −0.2 %. All free, supply: GDP mean gap 3.0 / 7.5 / 15.5 %, unemployment 2.7 / 1.3 / 0.4 points (8.7 % simulated in 2008 against 4.0), demand over the ceiling up to 5.1 % from 2018; demand-led: GDP 2.5 / 8.5 / 21.4 %, missing labour force up to 26.6 %. **Price level 21.7 % too low by 2025**, the worst of the ten: expectations anchored on pre-2005 deflation, kept by the 12-year memory, while the deflator rose after 2013 (consumption-tax rises, then 2022). **Saving rate followed without any demographic term**: simulated within about 1 point of observed in most years 2005–2019 (10.7 → 8.6 % against 10.8 → 8.4 % to 2013), while the 65+ share rose from 20.3 to 28.6 % (World Bank `SP.POP.65UP.TO.ZS`). Public debt is 48 points of GDP off with the deficit given: IMF gross debt moves for reasons other than the deficit. |
| `etatsunis_2005.json`, `etatsunis_2005_offre.json` | The eleventh case: the United States 2005–2025, in dollars | `read_country.py etatsunis`: OECD SDMX for national and government accounts and the saving rate (B8G/B6G — the OECD publishes no D8 for the US, so no pension adjustment), labour force and unemployment from the BLS survey as annual averages computed by FRED (`fredgraph.csv?id=CLF16OV|UNRATE&fq=Annual&fam=avg`; the World Bank API answered no US call that day, whatever the URL form), debt (IMF) and yields (OECD) on FRED. Public accounts reach 2025; debt for 2025 deduced. Posited: benefits 30 bn $, foreign share of debt 0.25, net foreign position −1,900 bn $, short-time work 0.2 and 0.05 million FTE. All free, supply: GDP mean gap 2.9 / 9.8 / 3.2 %, unemployment 1.4 / 3.3 / 0.9 points; demand-led 3.3 / 9.2 / 3.9 %, missing labour force up to 4.6 %. **The model misses the Great Recession entirely**: GDP +10.7 % in 2010 and +12.8 % in 2013, unemployment 3.3 % simulated in 2010 against 9.6 %. Real households cut spending and saved (8.3 % in 2005, 11.5 % in 2010, 13.1 % in 2019); the model's kept spending (saving 5.0 % simulated in 2013). Consumption is the worst own error (bias +2.8 points of GDP). The crisis was a household balance-sheet shock — house prices, debt — and the model's "wealth" has neither: the same hole found by the wealth-target trial. Two of the eleven cases (US 2008, Spain 2008) fail on exactly this. |
| `climat.json` | **Outside economics**: carbon and temperature, 1959–2100 | Generated by `tools/build_climate.py` from `data/climate_observed.json`; four stocks, seven formulas. Carbon is conserved and the engine's own accounting check verifies it (tested: break a flow and it refuses). Emissions are given year by year; concentration and temperature are computed. The uptake rate comes from the start year alone, as in the back-tests. Scenarios: `cadre` (both given), `reel` (emissions held after 2025), `zero_2050`, `arret` (stopped in 2026). See "Outside economics" below. |
| `france.json` | France in five sectors, 2025–2050 | Since version 14 (2026-12-03) the six blocks of the supply back-tests (`activite_partage`, `menages_revenu_logement`, `entreprises_partage_logement`, `etat_assiettes`, `dette_detenteurs`, `exterieur_offre`), simultaneous, written by `build_backtest.py france 2025` (projection mode); do not edit by hand. Starts on the Insee 2025 accounts (tested). What the back-tests are given year by year is a slider here: domestic price trend 1.7 %, foreign prices 1.7 %, world demand 1 %, labour force 0.2 %, productivity 0.8 % (the version-1 hypotheses). The demand-led version 13 survives as `tools/france_demand_base.json`, the skeleton the demand-led back-tests are built from. 2025 is identical in every scenario: levers declare `from: 2026`. |

**Outside economics: carbon and temperature (2026-11-29).** Rodolphe asked what non-economic
subjects the engine could take; he picked this one. Built in one step, nothing refitted afterwards.
- **The engine is generic, and its accounting check is not money-shaped after all.** Stocks declare
  a `holder`, flows move between sectors: naming the sectors atmosphere, sinks and an open "ground
  and forests" makes the engine verify carbon conservation at every step, exactly as it verifies a
  country's accounts. A test breaks one flow and asserts the engine refuses. The temperature stocks
  carry no holder and stay out of the check, which is right: heat is not conserved here.
- Mechanisms: carbon in the air grows with emissions and falls with a net uptake, `uptake × excess
  − return × what the sinks already hold`; a two-box climate (surface, deep ocean) with the
  radiative forcing of CO2. Posited, the same for every run: land-use emissions 1.2 GtC/yr (no
  world series found), the long-run airborne fraction 0.25, the sinks' 1959 stock 120 GtC, the
  deep ocean's 1959 warming 0.1 °C. Climate sensitivity 3.3 °C is a `hypothesis` with a slider.
  The uptake rate (0.0402/yr) is **deduced from 1959 alone**, no later year enters it.
- Results, emissions given and nothing else: concentration within 0.6 % over 64 years (419.4 ppm
  simulated in 2023 against 421.1 observed), warming mean gap 0.142 °C (1.26 against 1.46 in 2023,
  the model running cool at the end). Own errors: concentration 4.2 ppm cumulated, warming 0.09 °C
  a year, which is about the year-to-year noise the model cannot reproduce.
- **The first sink formula was wrong out of sample and the model said so.** A plain relaxation
  toward the preindustrial level fits the history (6.3 ppm) but sends CO2 back to 313 ppm by 2100
  once emissions stop — absurd. Adding the return flux (the sinks give back what they hold) both
  improves the history (2.1 ppm) and leaves 363 ppm in 2100. Four combinations of the two posited
  values all beat the first formula on both counts, so the mechanism is doing the work, not the
  tuning. Same lesson as the economic anchors, in one afternoon instead of a day.
- Scenarios in 2100: emissions held, 543 ppm and 2.27 °C; zero in 2050, 382 ppm and 1.21 °C after
  a peak at 1.46; stopped in 2026, 363 ppm and 1.03 °C after a peak at 1.33. The 0.4 °C fall after
  a hard stop is probably too much — climate models give roughly a plateau — but the shape (a peak,
  then no return to the old climate) is the right one and nothing was tuned to produce it.
- Not represented: other greenhouse gases and aerosols (a `autres_forcages` slider, 0 by default,
  which assumes they cancel), the slow geological sinks, anything regional. Units (GtC, ppm, °C,
  W/m²) are stored and still not checked — a physical model is where that debt starts to bite.
- Workbench change it forced: a gap in percent assumes a true zero. A warming counted from a chosen
  average has none, so the cards showed "48,7 %" for a 0.14 °C error. `absoluteGap` now reads the
  gap in the notion's own unit when the observed values come near zero, which covers anomalies and
  flows starting at zero, and leaves shares and amounts as they were.

## Known limits and debts

- Units are stored, not checked.
- One dimension per quantity; no crossing (age × income), no ageing cohorts.
- Detailed models run about ten times slower (one closure call per group).
- The simultaneous-equation solver is used by the eleven supply models since version 24 (the spending-income
  loop); no within-period price or wage adjustment yet. No forward-looking expectations (Dynare-style), by choice.
  The workbench shows a `SolverError` like any other error and does not yet draw a block as such.
- No randomness. No series on a param detailed by group, no CSV import.
- In the France blocks, a growth rate dated year y carries the level from y to y+1 (levels are stocks).
- `tools/build_*.py` predate groups and dated levers: the JSON files are ahead of them.
- The graph is hand-drawn SVG with a simple layered layout. Flat, ~90 nodes is its limit; groups
  are the answer. One saved layout per view (`layouts` in a draft, keyed by group id, `*` = flat).
  Wiring is done by editing formulas, by decision (see Modules).
- The workbench edits the flattened model: its JSON view and drafts are flat, and an edit made
  there cannot be written back into block files. Only France is modular.
- The repository has no licence yet.

## Agreed direction

Rodolphe wants the effort spent on what makes the tool versatile and open to gradual
complexification, with `france.json` as a candidate backbone onto which mechanisms such as the
commons credit can be grafted (a "Russian doll" interface: groups you can enter). Agreed order:

1. ~~Visual groups: collapse nodes into boxes, no change to the computation.~~ Done 2026-11-28.
   Not done: creating, renaming or deleting a group from the workbench (JSON view only), and
   nested groups have code paths but no model uses them yet, so they are untested on screen.
2. ~~Time as data: series of dated values and scheduled events.~~ Done 2026-11-28.
   2 bis, not started: back-test France from 2010 — re-anchor on the 2010 Insee accounts, collect
   fifteen years of observed series, fill `observed`. A data job, not an engine job.
   Done 2026-11-28 as `france_2010.json`. GDP and its components, debt, saving rate and labour
   force and public accounts (interest included) now come from Insee spreadsheets Rodolphe
   supplied; 10-year yields are annual averages of the Banque de France TEC 10 (daily file from
   Rodolphe, deliberately not stored in the repository: its terms of reuse are unclear). Still
   posited: three 2010 anchors (benefits, foreign share of debt, net foreign position).
   Rate paid on debt, tried and not adopted: replacing the 10-year rate by a mix of maturities
   (1 to 10 years) halves the 2010–2019 error and doubles the 2020–2025 one.
   Imports, tried and not adopted (2026-11-28): (a) separate import contents for domestic demand
   and exports fit well (2.3 % out of sample) but only with absurd coefficients (imports ≈ 0.9 ×
   exports), the two being collinear; (b) a share drifting upward, fitted on 2010–2019, overshoots
   by 9 % after 2020 because openness stopped rising. No one-line fix: imports need the
   price/supply side of step 5, or must be treated as a given.
   Insee's long series cannot be downloaded from here: ask Rodolphe for the xlsx. World Bank API
   calls must be made one at a time, with the `country/FR` form of the URL. Next for this
   thread: decide what the test calls for (a variable import share, a supply side — step 5).
3. ~~Real modules with input and output ports, flattened before the engine runs; `france.json`
   split into blocks as the proof.~~ Done 2026-11-28 (all 357 series identical to the unsplit model).
   Not done: a block used twice in one model (allowed by the format, untested); saving workbench
   edits back into blocks; grafting the commons credit onto France, which needs an adapter
   (euros per adult per quarter vs billions per year) and the arbiter question below.
4. Fast columns, several dimensions, ageing cohorts.
5. A solver for simultaneous equations (supply side, interchangeable macro closure), then unit checking.
   Solver built 2026-12-01 (see "Solver" below); its first uses and unit checking remain.
   Supply side tried without a solver on 2026-11-28 (lagged price adjustment through stocks):
   see `france_2010_offre.json`. It halves the late error but misses the bar, and leaves imports
   unexplained; with the import share given as a condition it lands within the bar on GDP, with
   unemployment still poorly tracked. Rodolphe's concern (2026-11-28): working on France
   2010–2025 alone risks short-sightedness; a second historical case should be kept alongside.
   First answer: France from 2005 (done, settings transfer without refitting). Second: Germany
   from 2005 (done): GDP transfers, unemployment does not.
   Labour market, tried and not adopted (2026-11-28), bar written before the run (German
   unemployment gap 2010–2019 under 1.5 points, French 2022–2025 under 1.5, no GDP gap worse by
   0.5): block `activite_emploi` (employment closes its gap to output gradually, normal
   productivity drifts toward observed; `calibrate_supply.ts --labour`). Fitted on France
   2010–2019 it improves France (0.9 → 0.3 point in sample, 2.6 → 1.5 on 2022–2025 from 2005)
   and worsens Germany (3.1 → 4.5). Also tried: starting price expectations from the two
   previous years instead of the period average — worse GDP everywhere, Germany unchanged.
   Lead tested below (explains little): with nominal GDP about right, any error in the model's price level
   becomes an employment error one for one; German unemployment may be a price-level problem. Eurostat's data API is reachable from here with WebFetch, and only with it (the shell's proxy
   refuses ec.europa.eu): one country per call, e.g.
   `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/nasa_10_ki?format=JSON&na_item=SRG_S14_S15&sector=S14_S15&unit=PC&geo=DE`.
   A spreadsheet or TSV from the data browser, asked of Rodolphe, is the fallback; its SDMX
   structure file holds no figures, only the dimensions and the period the table covers. Rodolphe agreed the rule: fit on 2010–2019, judge on 2020–2025, replace nothing
   in `france.json` unless the bar is met.

**Priority set by Rodolphe (2026-11-28, evening):** spend whatever time it takes refining the
models, and the engine if needed, until they track historical data; proceed by trial and error,
bar written before each run, expecting the answer to be more dynamic mechanisms. Grafting
mechanisms (commons credit) onto the backbone is postponed: a simulator that simulates badly is
of little interest.

Diagnostic behind the next trial (2026-11-28, demand-led models, scenario `reel_commerce`, so
prices and import share both observed): the price-level lead explains little — German
unemployment stays 3–5 points too high in 2008–2013. Breaking the GDP gap down by component of
demand: consumption within 1 point of GDP until 2017, up to 2.6 off later (3 to 5 in 2020–2021), public spending and exports exact
(given); **the gap is private investment** (computed as the residual GDP − C − G − X + M, so it
includes housing and inventories): 2 to 7 points of GDP too low in Germany 2006–2013 and 2 to
5.4 in France 2011–2019, then 3 to 5 too high from 2023.

Revalued capital, tried and not adopted (2026-11-28), bar written before the run (mean
investment gap under 2 points of GDP in Germany 2006–2013 and France 2020–2025, no GDP gap worse
by 0.5): block `entreprises_capital` (capital at replacement cost: it grows with prices;
investment follows expected growth in volume; depreciation raised by expected inflation so the
first year is unchanged; `calibrate_supply.ts --capital`, with `--set real_rate=1` etc.).
Three outcomes, to be kept apart:
(1) prices and import share observed, original settings, nothing fitted: bar met — investment
gap 3.6 → 1.4 (Germany 2006–2013), 2.6 → 1.5 and 2.1 → 1.0 (France 2020–2025, the two starts);
mean GDP gap over the whole run 2.4 → 1.3, 1.8 → 1.5, 1.9 → 1.2 %; German unemployment gap
2006–2013 3.0 → 1.2. Worse: France 2005–2009 GDP 1.6 → 2.1, French unemployment 2010–2019 from
2005 0.6 → 1.9.
(2) same test with speed, rate effect and price memory fitted on France 2010–2019 as the rule
says: bar missed — in sample 0.7, out of sample worse than the unfitted block (rate effect runs
to the edge of its range, 8). The fit is what fails, not the mechanism.
(3) supply variants (model computes its prices): worse everywhere, GDP gap up 0.1 to 1.1.
Cause found afterwards: two price expectations moving at different speeds — the block's own
(3 years) against the model's (fitted memory 12 years) — so after a price surge the block
believes expected growth in volume has fallen. With `price_trend_time=12` the block is about
neutral in the supply variants (France slightly better, Germany GDP 2010–2019 0.4 worse). If
it is taken up again, it should read the model's expected inflation instead of keeping its own.

Delayed pass-through of foreign prices, tried, bar missed by little, **adopted all the same in
the three supply models** (lag 1, other settings kept): Rodolphe left the choice to Claude and
asked to keep going by trial and error (2026-11-28). Bar written before: on the three supply cases, 2022
inflation gap under 2 points, 2022 unemployment within 3 points, no GDP gap worse by 0.5.
Observation behind it: import prices jump in 2022 (+17 %), the GDP deflator in 2023; the price
formula passed them through in the same year (too high in 2021, 4 to 5 points too low in 2022).
`activite_offre` now has `import_price_lag` (share passed a year later; default 0, so no model
changed) and `calibrate_supply.ts --lag` adds it to the search.
(a) lag 1, other settings kept: 2022 inflation gap −4.4/−4.3/−5.4 → −0.2/−0.2/−0.8; mean
inflation gap 2020–2025 1.75 → 0.56, 1.75 → 0.50, 1.66 → 1.35; 2022 unemployment gap 5.2 → 2.9,
4.1 → 1.7, 6.1 → 3.6 (Germany misses the bar by 0.6); GDP gaps 0.0 to 0.25 worse. The
unemployment error moves to 2023 (2.7 → 4.1, 1.7 → 2.9, 2.4 → 4.0).
(b) refitted on France 2010–2019 as the rule says: the fit picks lag 1 and price tension 0.3;
France fine, Germany much worse (unemployment gap 2020–2025 2.2 → 4.9, GDP 2.2 → 3.5).
Third time a refit on France 2010–2019 helps France and harms the other cases. Wider window
tried and not adopted: fitted on France 2005–2019 (tension 0.45, memory 12, import sensitivity
0, export 0.5) France 2005 improves out of sample (GDP 2020–2025 2.2 → 1.1) but France 2010
worsens (0.9 → 1.7 on 2010–2019) and Germany collapses (unemployment gap 2010–2019 3.2 → 5.8,
GDP 2020–2025 2.5 → 4.8). The window is not the problem: sensitivities fitted on France do not
suit Germany. The four fitted values stay as they were (0.1, 12, 0.25, 0).
Price-level lead, tested directly and refuted (2026-11-28): lowering Germany's starting price
expectation from 2.2 % (the 2005–2025 mean, inflated by 2022–2024) to about 1 % (what was
observed in 2005–2011) removes the price drift, but nominal GDP falls with it (3 to 5 % too
low) and unemployment in 2008–2013 stays 3.5 to 5 points too high. Nominal demand follows
prices; the shortfall is in volume. A wage block was therefore not built: wages reacting to
unemployment with prices following unit labour costs is algebraically the present price
equation, unless structural unemployment itself moves.

Start-year investment trough, tried and not adopted (2026-11-28). Finding: private investment
was 16.5 % of GDP in both France 2010 and Germany 2005 against 18.1 % on average over the run
(France 2005: 17.5 %). The generator derives depreciation from the start year alone, so a
trough at the start becomes a permanent shortfall. Block `entreprises_creux` (used by no
model): depreciation from the period-mean share — hindsight, like trend growth — and the
start-year gap as a stock that fades in 3 years (`calibrate_supply.ts --trough`). Bar written
before: investment gap under 2 points (Germany 2006–2013, France 2010 on 2011–2019), German
unemployment gap 2010–2019 under 2.5, no GDP gap worse by 0.5. Outcome: investment gap France
2010 1.5 → 0.9, French GDP gap 2022–2025 2.5 → 1.7, German unemployment 3.2 → 2.3; but GDP
bar missed — Germany 2010–2019 2.5 → 4.1 (up to +8.6 % in 2020), France 2005 1.7 → 2.3.
What this shows: the adopted German run holds its GDP through two offsetting errors,
investment too low and prices about 1 point a year too high. Correcting both (trough plus a
starting expectation of 1.2 %, a value picked by hand, not a rule) gives the best German GDP
so far (1.4 / 1.2 / 2.4 % on the three periods) and unemployment gap 2.2 on 2010–2019, but
simulated unemployment then hits zero in 2021, 2024 and 2025: German prices of 2022–2023 are
under-predicted by 1.5 to 2.5 points, real output is too high.
Starting expectations without hindsight, production ceiling, revalued capital: **adopted
together in the three supply models, version 5** (2026-11-28, evening). Bar set before the
runs (not announced to Rodolphe beforehand): German unemployment gap 2010–2019 under 2.5
points, no mean GDP gap worse by 0.5, simulated unemployment never at zero. Met: 1.25 points;
largest GDP worsening +0.4 (France 2010, 2020–2025); unemployment floors at 2 %.
- `data/pre_start.json` (written by `tools/read_prestart.py`): for each case, expected
  inflation and expected nominal growth are the means of the five years leading to the start,
  and the "usual" investment share is the mean of the five years before. France from the
  Insee tables (back to 1949); Germany from the World Bank, where the investment share is
  total gross capital formation, public included (components before 2004 not collected).
  Values: France 2010 1.58 % / 2.53 % / trough 8.0 %; France 2005 1.87 % / 3.64 % / −2.8 %;
  Germany 2005 1.19 % / 1.78 % / 11.2 %. The models held 1.55 / 2.62, 1.56 / 2.62, 2.22 / 2.91
  (period means, known only afterwards). Productivity growth is still a period mean.
- Depreciation is no longer the start year's residual: usual share / capital ratio − expected
  growth + expected inflation. The first year still lands on the observed accounts (checked in the runs: first-year GDP gap 0.0 in the three cases; no test asserts it).
- Production ceiling in `activite_offre` / `exterieur_offre`: `capacity` = productivity ×
  labour force × (1 − `unemployment_floor`, 2 %, posited); imports = max(usual share of
  demand, demand − capacity). Before it, employment could exceed the labour force unnoticed.
- `entreprises_capital` with `price_trend_time` = the model's `inflation_memory`.
  `calibrate_supply.ts --rule/--trough/--capital` now refuse these models (already applied).
What it costs: France 2005 unemployment is worse (see table); Germany sits on the floor from
2015. `entreprises_creux` and `activite_emploi` remain trial blocks used by no model.
Trials of 2026-11-29 (morning), on the version-5 supply models:
- Rate effect on investment (2 → 1 → 0): little changes; not the cause of the German
  overheating. Not adopted.
- Accelerator (how far investment departs from a fixed usual share of expected output; scanned
  1, 0.6, 0.3, 0): Germany stays on the floor even at 0, so the overheating is not driven by
  investment. At 0.3 France 2005 unemployment improves (1.5 / 1.5 / 2.4 → 0.9 / 1.1 / 2.3) and
  the rest barely moves. Bar missed (Germany off the floor), value would be chosen with all
  three cases in view: not adopted, formula change not kept.
- **Lockdowns given as a real condition: adopted** (menages `consumption_restraint`, in every
  model using the block, 0 by default; scenario `reel` sets it for 2020 and 2021 and back to 0
  in 2022; supply models version 6, demand-led back-tests 5, `france.json` 6). It is the share
  of usual consumption that could not take place, read from the rise of the household saving
  rate over 2019: France 6.8 % and 5.2 % (Insee, measured); Germany 6.1 % and 4.7 %, from a
  saving rate of 10.8 % in 2019 and 15 % in 2021 (IMK and BVR, both quoting Destatis) and
  **16.2 % posited for 2020** (from the rise seen in Bavaria and Baden-Württemberg). The high
  French saving of 2022–2024 is not fed: that is behaviour, not prevention.
  Bar (2020 GDP gap under 3 %, nothing worse by 0.5): GDP 2020 +4.2 → +1.2 and +2.1 → −1.0 in
  France, +6.2 → +4.5 in Germany (misses); mean GDP gap 2020–2025 2.3 → 1.4, 2.1 → 2.1,
  2.5 → 2.3. **Unemployment gets worse**: 13.0 % and 14.7 % simulated in France in 2020
  against 8.0 %, mean gap 2020–2025 1.8 → 2.3 and 2.4 → 3.2. Adopted all the same: the earlier
  2020 unemployment was right only because GDP was 4 % too high. What is missing is short-time
  work: in 2020 jobs were kept while output fell.
- Gradual employment (`activite_emploi`) replayed with posited speeds 0.3 / 0.5 / 0.7, no
  drift: France 2010 unemployment gap 2010–2019 0.7 → 0.2, but nothing gained after 2020
  (the error moves to 2021–2024) and Germany 2005–2009 worsens (0.5 → 1.0–1.5). Not adopted.
- **Short-time work given as a real condition: adopted** (`idle_share` in the three activity
  blocks, 0 by default: the share of people in employment paid without working; employment =
  output / productivity / (1 − idle_share), and the production ceiling excludes them; scenario
  `reel` sets it for 2020 and 2021; supply models version 7, demand-led back-tests 6,
  `france.json` 7). Germany: 1.22 and 0.9 million full-time equivalents (Bundesagentur für
  Arbeit), 2.9 % and 2.2 % of employment. France 2020: private paid hours fell 9.4 %, 80 % of
  it in activité partielle (Insee), applied to **19.5 million private employees (posited order
  of magnitude)**: 5.3 %. France 2021: 2.1 %, from 1 million FTE in the first half (Dares) and
  **a second half posited at a fifth of that**.
  Bar (French 2020 unemployment gap under 2.5 points, German within 1.5, mean gap 2020–2025
  back to its level before the lockdowns, GDP unharmed): French 2020 gap 4.9 → 0.0 and
  6.6 → 1.8; mean unemployment gap 2020–2025 2.3 → 1.4 and 3.2 → 2.1 (before the lockdowns:
  1.8 and 2.4); Germany 2020 −1.9, on the floor as before (misses), GDP 2020 +4.5 → +3.1.
- **Households who see prices at once: adopted in the supply models** (block `menages_prix`,
  version 8; four blocks now differ from the demand-led back-tests). Expected income =
  last income × (1 + expected growth + `price_awareness` × (last year's inflation − the slow
  price trend)); awareness 1, posited, not fitted; the trend moves at the model's
  `inflation_memory`. Bar (French 2023 GDP gap at least 1 point better, unemployment gap 2023
  under 2.5 in France 2010, nothing worse by 0.5): 2023 GDP −3.0 → −2.0 and −4.9 → −3.9,
  unemployment gap 3.5 → 2.5 (on the line); every period mean equal or slightly better.
Current figures (supply models, version 8), mean gaps per period, GDP % then unemployment
points: France 2010 1.0 / 1.2 and 0.6 / 1.2; France 2005 2.5 / 0.7 / 2.1 and 1.4 / 1.5 / 1.9;
Germany 1.1 / 2.5 / 2.1 and 0.5 / 1.2 / 1.5.
- German overheating, two leads checked, nothing adopted. (a) Wealth: refuted — household
  wealth stays near 3.7 to 3.9 times GDP (foreign assets rise from 38 to 82 % of GDP, firms'
  debt falls as much), so the wealth effect does not grow. (b) The posited saving rate: with
  10.5 % (Destatis' net rate) instead of 16.5 %, GDP gap 2010–2019 falls from 2.5 to 1.4 % and
  the consumption gap from 2.1 to 1.0 %, but 2020–2025 worsens (2.1 → 2.7) and unemployment
  still sits on the floor from 2016. Not adopted: 16.5 % is the gross concept, the one the
  French models use (Insee); 10.5 % is net. It shows how much this posited anchor weighs — a
  measured German gross saving rate (Eurostat) is worth asking Rodolphe for.
  Puzzle left: in that run German GDP is 2 to 4 % too low after 2021 while unemployment is
  still on the floor, so the error is in prices or in the productivity measure, not in demand.
- **German saving rate: measured, no longer posited** (2026-11-29). Eurostat `nasa_10_ki`,
  gross rate, same concept as the Insee series used for France (France 2024: Eurostat 18.04
  against Insee 18.21, and about 0.4 point below Insee each year since 2019). Germany 2005:
  **16.35 %, against the 16.5 % posited** — the anchor was right, and yesterday's 10.5 % test
  was indeed the wrong concept (net). Results barely move. The observed saving rate is now
  carried as `observed` points on `menages.saving_rate` in every back-test, France included:
  it enters no computation, it is a new free check.
  What it shows: simulated saving falls short of observed, by 1.65 points a year on average in
  Germany (15.6 % simulated in 2025 against 18.9 % observed, and the gap widens from 2014),
  and in France in 2022 (12.4 % against 16.9 %). The model's households consume what their
  income and wealth dictate; real households saved more. **This is the German overheating,
  measured directly on the household side** — and it also fits the French 2022 shortfall.
Saving rate, investigated 2026-11-29 (afternoon), **nothing adopted, bar not met** (bar written
before: German mean gap under 1 point, French 2022 under 2.5, nothing worse by 0.5). Four steps,
each refuting the next-simplest explanation:
- The income forecast error is the most correlated driver (−0.62 over the 56 observed years, −0.80
  in Germany) but carries almost no weight: giving households a perfect forecast of their own
  income for the year (counterfactual computed from the run, not a block) cuts the mean gap from
  1.65 to 1.53 in Germany and 1.16 to 1.15 in France 2005. Correlation without magnitude.
- What remains is a drift, not a reaction. Observed saving rises about 2 points between the first
  and second half of each run (France 14.9 → 16.2, Germany 16.8 → 18.9), with a level shift after
  2021 that has not come back; the model's rate is near-constant by construction. Real rates have
  the wrong sign before 2020 (falling while saving rises), inflation fits France (+0.69) not
  Germany (+0.13).
- **Not the counterpart of the investment error.** Scanning `rate_effect` (0, 2, 6) and
  `investment_speed` (0.03, 0.06, 0.12) moves the German investment gap from 1.4 to 4.3 points of
  GDP while the saving gap stays at 1.77–1.83: the saving rate is scale-free, the two errors are
  independent. `consumption_wealth` (0.02, 0.04) is not the lever either — it wrecks consumption
  (gap 1.7 → 6–9 %) because `consumption_income` is calibrated on the start year and no longer
  compensates.
- **What the data asks for, computed exactly**: the share of expected income households would have
  had to consume each year to land on the observed saving rate. It is nearly constant year to year
  and drifts slowly down: Germany 0.668 (2005) → 0.650 (2009) → ~0.65 → 0.636 (2025), inscribed
  0.6682; France 2005 0.700 → ~0.690 → 0.679, inscribed 0.7001; France 2010 0.661 → 0.657,
  inscribed 0.6612 (no drift, and indeed that case has no bias: −0.16). Each case's bias is
  exactly the gap between its start-year propensity and the period mean.
  So the consumption function has the right shape — the required propensity reacts to nothing —
  and the whole error is a slow thriftiness drift of about 0.03 over twenty years in Germany,
  0.02 in France. No variable the model tracks has that shape. The usual explanation is the
  age structure (the 50–64 cohort saves most, and it swelled in Germany over exactly this
  period), which the model cannot represent: **this is evidence for step 4 (ageing cohorts)**,
  as the price/employment work was evidence for step 5. A posited drift would be hindsight;
  feeding a measured demographic series as a real condition (like the labour force) is the
  cheap test, and the discriminating question is whether one coefficient fits both countries —
  France's propensity fell 0.02 against Germany's 0.032 for similar rises in old-age dependency.
- Tooling kept: `calibrate_supply.ts` reports the saving-rate gap as a zero-weight target (an
  independent referee, it never enters the fit), and its mean no longer returns NaN when a series
  stops before the end of the window (France's saving rate ends in 2024).
Which lead pays most, decided 2026-11-29 on three measurements (Rodolphe asked Claude to choose
between demography, the German floor and French employment): **none of the three as stated — the
price equation**, judged on the cumulated price level.
- Ceiling of the saving lead: imposing the observed saving rate exactly (propensity recomputed
  each year, four passes) leaves Germany on the 2 % floor 9 years out of 21 (11 before), and
  makes France worse (France 2005 GDP gap 2020–2025 2.1 → 3.6, unemployment 1.9 → 2.3). So the
  line above, "this is the German overheating", is **refuted**: the saving drift is real but
  correcting it alone removes demand from runs whose volume is already too low. A straight
  drift of the propensity plus slower investment (speed 0.03, rate effect 0) takes Germany to
  4 floor years and GDP gap 0.9 % on 2010–2019, but 3.2 % on 2020–2025 — hindsight settings,
  recorded as a ceiling, not adopted.
- Decomposition of the GDP gap into price level and volume (price level = simulated yearly
  rises cumulated against the observed deflator): in France the simulated price level is 3.3 %
  too high by 2013 and 4.3 % by 2019, nominal GDP about right, so volume is 4 to 6 % too low —
  that is the French unemployment error of the 2010s (France 2005: 10.6 % simulated in 2019
  against 8.5 %). In Germany the level is +2 % in 2019 then −4.7 % in 2025: nominal GDP 3 %
  too low with real output 2 % too high, hence the floor after 2021. The yearly inflation gap
  (0.5 to 0.7 point) looked fine because it was judged year by year; errors of the same sign
  cumulate. This revises "price-level lead refuted" (2026-11-28), which was tested on German
  unemployment of 2008–2013 only.
- Where the level error is made: around import-price swings, in both countries. The 4 to 5 %
  rises of 2010–2011 did not reach the GDP deflator (simulated +1.3 / +1.4 points too high in
  2011–2012 in France, +1.0 / +1.2 in Germany); 2009 is over-predicted by 2.1 in France; the
  2022 shock passes about right in France with the one-year lag, but Germany is under-predicted
  in 2021, 2022 and 2024 (−1.5, −2.7, −1.5): prices rose in the same year and stayed high after,
  while expected inflation (memory 12 years) barely moves (1.3 → 1.6 %).
- First trial, **bar missed, not adopted** (bar: price-level gap in 2019 under 1.5 % in the French
  cases, France 2005 unemployment gap 2010–2019 under 1.0, fewer German floor years, nothing
  worse by 0.5): refitting the four sensitivities on France 2010–2019 with the price level in
  the loss (`calibrate_supply.ts --level 1`) picks tension 1.2 and export sensitivity 0.5; the
  2019 level gap only falls from 4.3 to 2.4 %, and out of sample it derails (inflation gap
  2020–2025 0.5 → 3.4, unemployment 3.6 % simulated in 2021). Fourth refit on France 2010–2019
  that fails outside it: the formula's import channel is what is wrong, not its settings.
- Tooling kept: `calibrate_supply.ts` prints the price-level gap per year, `--level W` adds it
  to the loss, and `--set` now routes the two trade sensitivities to the `exterieur` module.
**Method changed by Rodolphe (2026-11-29, late morning): start from a model framed by observed
figures and free mechanisms one at a time**, instead of imagining mechanisms that steer a free
simulation toward the observations. Reason, visible in everything above: in a free run a
formula's error mixes its own with those of its inputs, errors offset (three cases found),
cumulate unseen (the price level) and get absorbed by refits that then fail elsewhere.
First instrument: `tools/formula_errors.ts` (`cd engine && node ../tools/formula_errors.ts
[model ...]`). It replays a model year by year, replacing every observable notion by its
observed value as soon as it is computed; what the formula had just computed is its own error.
Unobserved notions (capital, wealth, expectations) stay computed, from observed inputs. Trend
productivity is deliberately not replaced (it is the model's belief). Fed formulas (budget,
exports) and identities are left out. Own error, mean absolute, per period (France 2010 from
2010; the other two from 2005), then bias, then the same notion's gap in the free run:
- Private investment (points of GDP): France 2010 0.9 / 1.0, bias +0.2, free 0.9; France 2005
  2.5 / 2.1 / 3.6, bias −2.5, free 2.7; Germany 1.4 / 2.0 / 2.0, bias +0.5, free 2.0. **The
  worst formula in all three cases**, and its error is its own (same size as in the free run).
  Caveat: observed investment is the residual of GDP, so it carries inventories and housing.
- Employment = output / trend productivity (%; about as many points of unemployment): France
  2010 2.4 / 0.7, bias +1.7, free 0.9; France 2005 1.4 / 1.8 / 0.6, bias +1.1, free 1.8;
  Germany 2.0 / 0.9 / 1.2, bias 0.0, free 1.2. In France 2010 the formula alone is 2.4 % off
  in 2010–2019 while the free run shows 0.9: its excess of jobs is hidden by the volume
  shortfall that the price drift creates — a fourth pair of offsetting errors.
- Household consumption (points of GDP): 0.6 / 0.8, bias −0.1; 0.8 / 0.7 / 1.6, bias +0.8;
  0.9 / 1.0 / 1.7, bias +1.1 (the thriftiness drift).
- Price rise (points a year): 0.6 / 0.5; 1.0 / 0.7 / 0.5; 0.5 / 0.5 / 1.3, bias −0.4 in
  Germany. Same size as in the free run: the price error is the formula's own, not inherited.
- Disposable income 0.4 to 0.9 point of GDP (bias −0.3 to −0.5: the fixed retained share);
  imports 0.1 to 0.5 (1.3 in Germany 2020–2025) with the share given; public debt as last
  year's debt plus the deficit 0.5 to 2.1 points of GDP a year (stock-flow adjustments the
  model does not have; cumulated, 2.2 / 6.1 / 9.8 in the free runs); rate paid on debt 0.1 to
  0.3 point.
**Given notions, built 2026-11-29** (design agreed with Rodolphe; see "Model format"). The six
back-tests open on a scenario `cadre` ("Cadré par les faits"), version 9 (demand-led) and 11
(supply). Given in value: consumption, private investment, employment, the rate paid on debt,
and the price rise in the supply variants. Lesson learnt while building, now a rule of the
generator: **what follows GDP closely is given as a share, not in euros** (import share, share
of income retained by firms — fed year by year by the scenario's events — and the budget shares).
Given in euros, taxes, imports and retained income no longer fall when simulated GDP falls, and
freeing consumption and investment sent GDP 10.6 % off instead of 1.8 %.
Under `cadre`: GDP lands on the observed GDP in the demand-led models (0.01 %); in the supply
variants it is 0.3 to 0.7 % off, which is the import formula's own error (the observed share is
multiplied by a relative-price term, 1 to 1.9 % on imports). Own errors shown in the workbench,
in % of the notion: consumption 1.1 to 2.1, investment 5 to 14, employment 1.3 to 1.8, price rise
0.6 to 0.7 point, rate paid on debt 0.2 point. Public debt is not givable (decided: give the
deficit, let debt cumulate): its gap stays visible, 4 to 5 % in France, 19 % in Germany, where
debt moved for reasons other than the deficit. Not done: a "debt adjustments" item; nothing
checks that an identity is not put in a `given` list — the curated lists are the guard.
**Investment as a slowly moving share of expected GDP: adopted in the three supply models,
version 12** (2026-11-29), the first formula chosen on its own error. Bar written before: own
error under 1.2 point of GDP in the three cases (it was 0.9 / 2.6 / 1.9), bias under 0.5, nothing
set per country; then, freed alone with the rest given, no worse on GDP than the old formula.
What the framed run showed: the observed investment share is very stable (16 to 20 % of GDP,
about 18 % everywhere), while the capital-target formula ties it to expected growth and a fixed
capital ratio (France 2005: stuck at 15.5 % once expected growth fell back).
Formulas compared on own error (points of GDP, France 2010 / France 2005 / Germany): old 0.92 /
2.61 / 1.92; usual share × expected GDP 0.86 / 1.38 / 1.09; last year's share returning toward
the usual one at 0.25 a year **0.73 / 0.95 / 1.00**, bias −0.2 / −0.3 / −0.2 (0.1 and 0.5 give
0.74 / 0.92 / 1.11 and 0.73 / 1.03 / 0.92, so the posited value is not critical). An accelerator
on last year's growth surprise adds nothing (1 to 3 tried); a rate effect helps France slightly
at 1 and hurts Germany. Warning kept in mind: a formula that reads last year's observed value is
flattered by a one-step test (plain persistence scores 0.76 / 0.94 / 1.18), so the second half
of the bar is the real one — investment freed alone: its gap 0.99 → 0.90, 2.84 → 1.43, 2.08 →
1.20 points of GDP, GDP gap 0.91 → 0.78, 1.98 → 1.05, 1.37 → 1.05 %. Bar met.
Block `entreprises_part` ("Entreprises, part investie"): `usual_share` (mean of the five years
before the start, from `data/pre_start.json`), `share_return` 0.25 (posited), `investment_share_0`
set so the first year lands on the accounts, `rate_effect` kept as a lever at 0. Capital is
still tracked, for the record only. `entreprises_capital` stays in the repository, unused.
All free (`reel`), mean gaps per period, GDP % then unemployment points — the new current figures:
France 2010 0.6 / 1.5 and 0.5 / 1.3 (was 1.0 / 1.2 and 0.6 / 1.2); France 2005 2.1 / 1.6 / 1.3
and 0.6 / 0.8 / 1.8 (was 2.5 / 0.7 / 2.1 and 1.4 / 1.5 / 1.9); Germany 1.4 / 1.4 / 2.8 and
0.9 / 1.1 / 1.5 (was 1.1 / 2.5 / 2.1 and 0.5 / 1.2 / 1.5), on the 2 % floor 7 years instead of
11, reached in 2017 instead of 2015. Worse in places, and expected: French GDP 2010–2019 from
2005 (0.7 → 1.6) and consumption there (1.9 → 2.4 %), because investment 2.5 points too low was
hiding consumption too high (the thriftiness drift); Germany 2020–2025 GDP (2.1 → 2.8), where
the price level is the open problem. France 2005 still misses the 2007–2008 boom, by 3 % (was 4).
**Gradual employment: adopted in the three supply models, version 13** (2026-11-29). Bar written
before: own error under 1 % in the three cases (it was 1.8 / 1.6 / 1.3), bias under 0.5 %, nothing
per country and no added hindsight; then, freed alone, an unemployment gap that does not worsen.
What the framed run showed: employment moves far less than output (Germany 2009: output −4.9 %,
employment −0.3 %), so "employment = output / trend productivity" overreacts every year; and the
trend itself, a period mean (0.5 % a year in France), is wrong in each half (1 % a year in
2010–2019, then −2.6 % in 2022), so the formula drifts to +4.4 % by 2019 and snaps back.
Block `activite_emploi`, rewritten (the 2026-11-28 trial of the same name made employment react
a year late and let the drift move potential output; both changed): employment = last year's
employment grown with the labour force, plus `employment_speed` 0.5 of the gap to the employment
needed for this year's output at the usual productivity; `usual_productivity` follows the trend
and closes `productivity_drift` 0.1 of its gap to what is observed. It serves employment only:
potential output keeps the trend. Both values posited, the same everywhere; speeds 0.5 to 0.7
with drift 0.1 to 0.2 all pass, 0.3 fails Germany freed alone (employment lags a growing
labour market).
Own error (%): 1.83 → 0.75, 1.59 → 0.59, 1.31 → 0.57; bias +0.3 / +0.2 / −0.1. Freed alone,
unemployment gap (points): 1.67 → 1.29, 1.46 → 1.03, 1.24 → 0.89. Bar met.
One-step tests flatter slow adjustment again (speed 0.2 scores 0.3 % one-step and 2.5 % alone in
Germany): the stand-alone column is the one to read.
All free (`reel`), the current figures, mean gaps per period, GDP % then unemployment points:
France 2010 0.6 / 1.5 and 0.35 / 1.2; France 2005 2.2 / 1.6 / 1.3 and 0.6 / 0.6 / 1.9; Germany
1.4 / 1.5 / 2.7 and 1.2 / 1.0 / 0.6. **Germany no longer touches the 2 % unemployment floor**
(7 years before, 11 before the investment change): simulated unemployment bottoms at 2.9 %
against 3.1 observed. Cost: the German fall of 2007–2014 is followed too slowly (1.5 to 2 points
too high). GDP is unchanged, as expected: employment feeds back on demand only through benefits.
Left in the formula: the trend of productivity is still a period mean, known only afterwards.
Own errors now, per period (`formula_errors.ts`): investment 0.6–1.7 points of GDP, consumption
0.6–1.7 with a bias of +0.8 / +1.1 in France 2005 and Germany, price rise 0.5–1.3 point,
employment 0.4–0.8 %. **Consumption is now the worst formula** (see below: examined, nothing found).
**Consumption, examined on own error 2026-11-29: bar not met, nothing adopted.** Bar written
before: own error under 0.8 point of GDP in the three cases (0.5 / 0.9 / 1.1 over the years where
disposable income is observed), bias under 0.4, nothing per country, no hindsight; then freed alone,
no worse on GDP. For this formula one-step and stand-alone errors are the same thing unless it
reads its own past. Five leads, all refuted or inconclusive (points of GDP, France 2010 / France
2005 / Germany, stand-alone, bias in brackets; current formula 0.52 (−0.13) / 0.92 (+0.77) /
1.09 (+1.04)):
- Habit (last year's consumed share weighing 0.3 to 0.7): better one-step, not alone — 0.61 to
  1.25 / 0.86 to 1.17 / 0.75 to 0.98. A habit cannot create a drift once it feeds on itself.
- Weight of wealth (0.02, 0.01, 0, with the income share recalibrated on the first year — the
  morning's test had not recalibrated it and proved nothing): each step down improves Germany
  and France 2005 a little and worsens France 2010 as much (0 gives 0.82 (−0.55) / 0.86 (+0.59) /
  0.83 (+0.58)). In France 2010 the wealth term is what follows the rise of the consumed share.
- Interest rate, nominal or real (0.3 to 1 % of consumption per point): worse everywhere.
- Price awareness (adopted 2026-11-29 on free-run GDP): on own error it is a wash, 0.52 against
  0.50 without, 0.92 against 1.02, 1.09 against 0.97. Kept, with that caveat.
- **Demography, the discriminating test announced this morning, fails.** Share of people aged 65
  and over (World Bank `SP.POP.65UP.TO.ZS`, read 2026-11-29: France 16.4 % in 2005, 16.8 in 2010,
  22.5 in 2025; Germany 18.9 in 2005, 20.6 in 2010, 23.7 in 2025). The slope of the required
  consumed share against it is +0.10 % per point in France from 2010, −0.56 in France from 2005,
  −0.98 in Germany: opposite signs for the same country depending on the start year. A common
  coefficient of 0.8 % per point gives 1.15 (−1.12) / 0.67 (−0.10) / 0.49 (+0.19). The 50–64
  share was not tested (twelve World Bank calls, one at a time).
What this settles: the French "drift" is mostly a start-year effect (the consumed share was high
in 2005, 86.0 %, and low in 2010, 84.2 %, against about 85.5 % through the 2010s), which is why
the two French cases have biases of opposite sign; only Germany has a real fall (83.6 % in 2005,
82 % in 2018, 80 % after 2022), and both countries a step down after 2020 that nothing the
model knows explains. Anchoring the share on the years before the start, as for investment,
would help France 2005, hurt Germany (its pre-start saving was lower still) and unbalance
France 2010: not tried further. Consumption stays as it is.
**Price rise, examined on own error 2026-11-29: bar missed, nothing adopted, one candidate kept
for an out-of-sample test.** Bar written before: the formula freed alone (it feeds on its own past
rises; output gap, unemployment and foreign prices given) keeps the cumulated price-level gap
under 2.5 % every year in the three cases, yearly error under 0.6 point, nothing per country.
Current formula, alone: yearly error 0.64 / 0.70 / 0.76 point; price level, worst gap then final
gap, +5.8 / +3.5 %, +7.9 / +6.1 %, −5.7 / −5.7 % (France 2010, France 2005, Germany).
- The yearly error hardly moves whatever is tried (0.55 to 0.75 one-step): about 0.6 point a year
  is noise this kind of formula does not reach. The level drift comes from a small bias of
  constant sign.
- **The import channel is not the cause** (this corrects the morning's reading). Passing half or
  a quarter of foreign prices makes France worse (+9.7 and +10.6 % for France 2005); spreading
  the pass-through over two or three years changes nothing; a threshold (only swings beyond 4 or
  6 % pass) worsens France and helps Germany a little.
- Where the French bias comes from, averaged over 2010–2019 with observed inputs: observed rise
  1.08 % a year, formula 1.36 to 1.40 = expected 1.36 to 1.47 (the 12-year memory keeps it
  there) + tension +0.09 to +0.14 + foreign −0.14 to −0.16. **The tension has the wrong sign**:
  the measured output gap is +1.2 to +1.8 % while unemployment (9.6 %) is above its reference
  (8.9 or 9.3 %), because potential output uses a productivity trend that is too low for those
  years. In Germany the same measure says +7 to +9 % (unemployment falling from 11 to 3.4 %),
  which at tension 0.1 adds 0.6 to 0.7 point a year and happens to help. Germany 2020–2024:
  observed 4.38 % a year, formula 3.07 — domestic prices rose far more than foreign prices
  passed through explain.
- A stronger tension on the output gap (0.3, 0.5) explodes Germany (+21 %, +47 %).
- Candidate, best of a grid of nineteen: tension read on unemployment (0.1 × (reference −
  unemployment)), last year's rise weighing 0.3 in what is expected, memory 6 years. Alone:
  yearly error 0.63 / 0.63 / 0.59; level +4.3 / +1.3 %, +5.4 / +2.2 %, +3.1 / −1.5 %. Better
  than the current formula in the three cases, still outside the bar (the French hump of the
  2010s remains), and its three pieces each help one country only (unemployment tension helps
  France and worsens Germany to −7.1 %; persistence or the shorter memory helps Germany and
  leaves France as it is). Chosen with the three cases in view, it is not adopted: it should be
  judged on a case never looked at.
Rodolphe's impression (2026-11-29): with everything freed, the curves now run parallel to the
observed ones far more than a few iterations ago. Agreed, with the caveats given to him: much of
demand is fed, trends are easy, and the posited values were kept after seeing these three cases.
**Fourth case: Italy 2005–2025, run with nothing retouched (2026-11-29).** Rodolphe asked for
more test countries, the easiest to source first, and one outside the euro (Sweden, below). Bar written before the run: own errors under
the bars the formulas were adopted on (investment 1.2 point of GDP, employment 1 %), all free
GDP gap under 3 % and unemployment under 2 points per period, price candidate better than the
current formula. **Missed on every count but the one-step errors.**
- Own errors (one step, inputs observed) look like the other cases: investment 1.6 / 1.1 / 2.1
  points of GDP, employment 0.5 / 0.8 / 1.0 %, price rise 0.7 / 0.7 / 0.9, consumption 0.9 / 1.7 /
  2.1. Once more the one-step test flatters.
- Freed alone: investment 3.1 points of GDP on average, 4 to 6 too high every year 2012–2020 —
  the Italian share fell for good after 2011 and the formula pulls it back to the pre-2005
  usual share; GDP then 2.6 % off. Employment 1.5 %, always too low (1.2 to 2.8 % in 2009–2019).
  Consumption 2.1 points, 2 to 4 too low from 2011. Price rise 0.8 point, GDP 1.0 %.
- All free: GDP +4.6 to +6.7 % in 2012–2019 (+10 % in 2020), unemployment 2 to 4 points too
  high all along (15 % simulated in 2014 against 12.7), price level +7.5 % by 2014, simulated
  saving rate 3 to 8 points above observed from 2010.
- What Italy shows that the three cases could not: (1) **starting expectations taken from the
  five years before the start are wrong when a regime ends**: 2.85 % inflation and 3.8 % nominal
  growth expected in 2005, 1.2 % and about 1.5 % observed after; the 12-year memory keeps the
  error alive (expected inflation still 2.1 % on average in 2010–2019); (2) a "usual" investment
  share is not a constant of a country; (3) **disposable income is the worst formula here**, own
  error 0.7 / 2.0 / 7.8 points of GDP, bias +3.2: the share of income not reaching households
  (deduced) rises from 9 % of GDP in 2005 to 12 % in 2019 and 18–20 % in 2021–2023, against a
  stable 11–12 % in France and Germany. Two causes probable, neither checked: Eurostat flags a
  break in the Italian saving-rate series in 2010 (14.7 → 12.4 %), and the model sends all
  public spending other than purchases and interest to households, capital transfers included
  (the building tax credits of 2021–2023).
- **Price candidate: refuted out of sample.** Italy, freed alone, price level worst / final:
  current formula +10.1 / +6.6 %, candidate +10.7 / +7.6 %, yearly error 0.74 against 0.80.
  Dropped. Persistence alone or memory 6 alone do a little better on the final level (+3.6,
  +2.4) but not on the worst.
- Tooling: `formula_errors.ts` reads the model's `data_file`; `read_prestart.py` adds the
  collected countries; a guard test records the Italian finding.
**Fifth case: Sweden 2005–2025 (2026-11-29), same bar as Italy.** GDP passes, the rest does not.
- All free: GDP within 3.1 % every year but 2022 (−4.4 %). Unemployment falls to 3 % while the
  observed rate stays near 8 %: the simulated price level is 9 % too low by 2022 (domestic
  prices under-predicted nearly every year, bias −0.6 point), so volume and jobs are too high.
  Price formula freed alone: level −12.7 %; the dropped candidate does worse here too (−14.2).
- Own errors: employment 0.6 / 0.4 / 1.0 % (alone 0.8 %: transfers); investment 2.0 / 1.1 / 1.2
  points of GDP, alone 2.0, too low from 2015 (the Swedish share rose, the reverse of Italy);
  **consumption 2.2 / 5.3 / 7.2 points of GDP, bias +5.2**, alone 5.9 with GDP 4.5 % off, hidden
  in the free run by disposable income 4 points too low.
- Cause of the consumption error: the gross saving rate was 5.0 % in 2005 and 12 to 19 % from
  2010. The generator anchors the consumed share, and household wealth (saving rate × income /
  trend growth: 0.6 times GDP here against 3.8 in Germany, with a depreciation rate of 53 % as
  a by-product), on the start year alone. Same family as Italy's lessons: **an anchor read on
  one year or on the five before is not a constant**. Not checked: how much of the Swedish rise
  is pension saving counted in the gross rate rather than behaviour.
- Public debt: 27 to 38 % off even with the deficit given (5 % in France): Swedish debt does
  not follow the deficit. The "debt adjustments" item matters more here than anywhere.
Across five cases, what transfers: gradual employment (own error under 1 % everywhere), GDP in
the supply variant except Italy. What does not: anything anchored on the start (expectations,
usual investment share, consumed share, wealth), and the price level, off by 6 to 13 % in four
cases out of five with either sign.
**Start anchors, first trial: investment and the cost of money (2026-11-29). Bar missed, not
adopted, the best lead so far.** Bar written before: investment freed alone under 2.0 points of
GDP in Italy and 1.5 in Sweden, the three older cases no worse by 0.2, GDP freed alone no worse
by 0.3, all free nothing worse by 0.5, one setting for all. Trial block `entreprises_ecart`
(used by no model; `tools/investment_gap_trial.ts` replays the comparison): the share investment
returns to is no longer a constant, `target = usual × (1 − gap_effect × (market rate − felt
growth − reference gap))`, felt growth being realised nominal growth smoothed over a few years.
- With the model's own growth expectation instead of felt growth: Italy barely moves (3.2 →
  2.95): the expectation hardly falls, and Italian yields fell after 2014 while investment stayed low.
- With each case's own usual share and start-year gap as reference: Italy, Sweden and France
  improve, Germany worsens steadily (1.2 → 1.9 at effect 4): its start-year gap (rate 3.35 %,
  expected growth 1.8 %) was itself abnormal. A start anchor again.
- **With a reference common to all — 18 % of GDP when the rate equals growth — effect 3, memory
  2 years**: investment freed alone 0.67 / 1.06 / 1.01 / 2.56 / 1.26 points of GDP (France 2010,
  France 2005, Germany, Italy, Sweden) against 0.90 / 1.43 / 1.20 / 3.24 / 2.08: better in all
  five, with no value taken from the country's own past. Effects 2 to 5 and memory 4 give the
  same picture. GDP freed alone 0.70 / 1.06 / 1.11 / 2.18 / 1.20 against 0.78 / 1.05 / 1.05 /
  2.71 / 0.98.
- Why the bar is missed: Italy stays at 2.56 (investment 4 to 6 points too high in 2013–2020 is
  now 3 to 5, and 2021–2023 is missed the other way, the building tax credits); and all free,
  France 2005 GDP goes from 1.7 to 2.6 % and unemployment worsens in Italy and Sweden (2.9 →
  3.5, 2.8 → 3.3). The common 18 % alone (effect 0) already does that to France 2005: its own
  low usual share was offsetting consumption too high.
- Caveat: 18 %, effect 3 and memory 2 were chosen with the five cases in view. A sixth case
  would be the test.
**Sixth case: Spain 2005–2025 (2026-11-29), and the out-of-sample test of the investment trial.**
Rodolphe validated adding it. Anchors read on 2000–2005: expected inflation 4.1 %, expected
nominal growth 7.5 %, private investment 25 % of GDP with a usual share close to it.
- All free: GDP +17 to +33 % in 2009–2019, price level +30 % by 2018, unemployment 14 points
  too low in 2011–2013 (12 % simulated against 26 %). The largest failure of the six, and the
  purest form of the lesson: the start anchors carry a boom forward.
- Own errors, the worst of the six: disposable income 3.5 / 6.6 / 4.2 points of GDP, investment
  3.1 / 1.9 / 1.6, consumption 1.5 / 1.9 / 3.5, price rise 1.4 / 1.2 / 1.8 points, employment
  2.1 / 1.7 / 1.8 %. Freed alone: investment 8.0 points (9 to 16 too high in 2009–2015, GDP
  5.6 % off), **employment 3.6 %** — gradual employment, the one formula that had passed in
  five cases, does not hold in Spain, where jobs follow output far more closely.
- **Investment trial, on this case it had never seen** (`entreprises_ecart`, common reference
  18 %, memory 2): investment freed alone 8.0 → 3.7 with the common reference alone (effect 0),
  3.4 / 3.2 / 3.1 at effect 2 / 3 / 4; GDP freed alone 5.6 → 2.6. With Spain's own usual share
  as reference: 4.9. So out of sample the common reference is confirmed strongly, the
  rate-minus-growth effect weakly but in the right direction. Still 5 to 8 points too high in
  2009–2013: nothing in the formula makes a share fall from 25 % to 13 % in five years.
  All free the trial takes Spanish GDP from 18.5 to 10.5 % mean gap.
Method, Rodolphe's question (2026-11-29): why reject on a threshold fixed beforehand rather than
keep what goes in the right direction? Answer given, **nothing changed for now**: the bar is
there to stop post-hoc rationalising, its level is arbitrary; a better pair would be a direction
criterion written beforehand (the formula judged alone worsens in no case) plus a case never
looked at. The free-run clause of the last bar was inconsistent with the morning's adoption of
the investment share (a better piece unmasks errors the old one offset).
**Rule changed with Rodolphe's agreement (2026-11-29, "si tu juges le changement de règle
pertinent je te suis"): a formula is adopted on (1) direction, written beforehand — judged alone
(freed alone, the rest given) it worsens in no case — and (2) confirmation on a case that did
not serve to choose it.** Thresholds are no longer the test. The free runs are reported, with
their costs, but do not veto: they mix the errors of every formula.
**Investment following the cost of money: adopted in the six supply models, version 15**
(2026-11-29), first use of that rule. Block `entreprises_ecart`: reference share 18 % of GDP
when the market rate equals felt growth, `gap_effect` 3, `growth_memory` 2 years,
`share_return` 0.25 — four posited values, the same everywhere, none read on the country's past
(tested). Investment freed alone, points of GDP, before → after: France 2010 0.90 → 0.67,
France 2005 1.43 → 1.06, Germany 1.20 → 1.01, Italy 3.24 → 2.56, Sweden 2.08 → 1.26, Spain
(never looked at when the values were chosen) 7.99 → 3.23. GDP with investment freed alone:
0.78 → 0.70, 1.05 → 1.06, 1.05 → 1.11, 2.71 → 2.18, 0.98 → 1.20, 5.64 → 2.61.
All free, the current figures, mean gaps per period, GDP % then unemployment points:
France 2010 0.7 / 1.4 and 0.3 / 0.9; France 2005 2.1 / 2.7 / 1.6 and 0.5 / 0.4 / 1.3; Germany
1.6 / 1.1 / 3.0 and 1.5 / 1.2 / 0.6; Italy 1.8 / 3.6 / 2.6 and 1.9 / 3.7 / 3.1; Sweden 1.3 /
1.4 / 1.4 and 0.4 / 3.0 / 5.3; Spain 4.0 / 16.5 / 9.0 and 2.5 / 6.9 / 7.5.
Costs, all in the free runs: France 2005 GDP 2010–2019 1.6 → 2.7 (its low usual share was
offsetting consumption too high); unemployment worse in Italy 2010–2019 (2.9 → 3.7), Sweden
(2.5 → 3.0, 4.9 → 5.3) and Spain after 2020 (5.8 → 7.5), and German unemployment of 2008–2010
(2.1 → 2.4 points too high). Better: French unemployment in both cases, Italian and Spanish
GDP, Swedish GDP after 2020. `entreprises_part` stays in the repository, unused.
**Start anchors, second trial: what expected inflation returns to (2026-11-29). Not adopted.**
Direction criterion written before (in `tools/price_anchor_trial.ts`): the price formula
replayed alone, the worst cumulated price-level gap worsens in no case (0.3 tolerance); then a
fresh case, chosen before the runs: Poland. Variants: start at a common value instead of the
five pre-start years; a yearly pull of the expectation toward a common norm (1.5 or 2 %);
shorter memory.
- Six known cases, worst level gap, in place: +5.8 / +7.9 / −5.7 / +10.1 / −12.7 / +24.2 %
  (France 2010, France 2005, Germany, Italy, Sweden, Spain). Own start with a pull of 0.2 a year
  toward 1.5 %: +5.4 / +5.4 / −4.1 / −6.1 / −12.5 / +9.0, no case worse; pulls 0.1 and 0.4
  pass too. A 2 % norm fails France and Germany (+7 to +9). Starting at the norm fails Italy.
  Memory 3 or 6 passes but gains little. Sweden moves under no variant: its bias is elsewhere.
- Poland, never seen: in place +12.0 % worst, +2.9 final; pull 0.2 toward 1.5 %: −9.9 / −9.9,
  yearly error 1.59 against 1.51. Better on the written criterion, but the error only changes
  sign: Polish prices rise faster than 1.5 % a year. A 2 % norm does better there (worst 7.5).
  **So the pull is supported, the common norm is not**: 1.5 % is a euro-area number.
- Lead: the norm is what the country's central bank announces (known beforehand, not
  hindsight), less the usual gap between consumer prices and the GDP deflator. Needs the
  targets as data and yet another fresh case.
**Seventh case: Poland 2005–2025 (2026-11-29), and a counter-example.** Chosen before the price
trial as its fresh case. All free: GDP 8 to 10 % too high in 2013–2021, unemployment 4 to 9
points too high in 2014–2020 (12 % simulated against 4 to 9), price level +13 % by 2018. Own
errors: price rise 1.6 / 1.2 / 1.9 points, employment 2.5 / 1.6 / 0.7 %, investment 2.3 / 1.0 /
2.9 points of GDP, disposable income 1.7 / 3.3 / 6.7.
**The investment formula adopted the same day does worse here than the one it replaced**:
freed alone 3.22 points of GDP against 1.95 (common reference alone, effect 0: 2.37; effect 1,
2: 2.62, 2.91 — the rate-minus-growth effect goes the wrong way in Poland, where it went the
right way in Spain). Probable reason, not tested: public investment is 4.5 to 5.7 % of GDP
there, about twice the other cases, so private investment sits near 16 % with rates below
growth; a reference on total investment might be the common one. **Kept all the same, on
Claude's judgment, and flagged to Rodolphe**: over seven cases the adopted formula is better in
six and the summed error is 13.0 against 18.8; but "worsens in no case" is no longer true, the
rate effect is not established (one fresh case for, one against), and the direction rule as
written cannot survive a growing number of cases — restated below.
**Adoption rule, restated with Rodolphe's agreement (2026-11-29, 16:00): a formula is adopted
when, judged alone (freed alone, the rest given), on conditions written before the runs:
(1) the summed error over all known cases falls, (2) a majority of cases improve, and (3) a
fresh case, named before the runs and never used to choose anything, improves.** This replaces
"worsens in no case", which a single atypical country could veto. The free runs are still
reported with their costs and still do not veto.
**Fresh case for the price-norm trial, named before any run: Czechia** (koruna, inflation-
targeting central bank outside the euro, full Eurostat coverage — the UK was the alternative
but Eurostat coverage breaks around Brexit).
**Pull toward the announced central-bank target: refuted on the fresh case, not adopted**
(2026-11-29, evening). `data/inflation_targets.json` holds the targets as announced (ECB
"below, but close to, 2 %" read as 1.9, a posited reading; Riksbank 2 %; NBP 2.5 %; CNB 3 %
then 2 % from 2010) with sources, and the pre-start HICP needed for the deflator correction.
On the seven known cases (`price_anchor_trial.ts`), both variants passed conditions 1 and 2:
raw target, pull 0.2 — summed worst price-level gap 78.4 → 55.8 points, 4/7 improved, one
degraded (France 2010, +1.0); corrected by the pre-start deflator−HICP wedge — 78.4 → 62.3,
6/7 improved. The raw variant was retained on the lower sum. **Czechia then refuted it**:
worst level gap −15.3 → −15.6 where condition 3 required an improvement. Cause, same family
as Sweden: in a catching-up economy the GDP deflator outruns the CPI the central bank
targets (Czech pre-start wedge +0.66 point), so a pull toward a CPI target drags
expectations further below a deflator that is already under-predicted.
**Pre-registered candidate, refuted on its own fresh case: the corrected variant** (pull 0.2
toward target + pre-start deflator−HICP wedge). Over the eight cases then known it passed
conditions 1 and 2 (summed worst gap 93.7 → 72.4, 7/8 improved, France 2010 the one
degradation; Czechia −15.3 → −10.1). Its fresh case, named before any collection: Hungary
(MNB targets verified and inscribed first: December targets to 2006 — 4 % for 2005, 3.5 %
for 2006 — then a continuous 3 % from January 2007, announced 22 August 2005). **Hungary's
verdict: worst price-level gap −14.9 → −29.0 %.** Condition 3 fails by a factor of two.
**The whole "pull toward the announced target" family is closed: two fresh cases, two
refutations.** What the pair of refutations teaches: an announced target anchors the GDP
deflator only where the central bank roughly hits it (the euro cases, Sweden, Poland); in
Czechia and Hungary the deflator decoupled from the CPI target for a decade or more, and any
pull toward the target drags expectations away from prices that the formula already
under-predicts. A "pull only where the bank is credible" variant would need credibility
known in advance — a new candidate, not a rescue of this one. The rule did its work: each
fresh case was decisive and never tuned on.
**Adoption rule, third version, agreed with Rodolphe (2026-11-29, 16:30): what calls for a
fresh case is the number of variants tried, not the novelty of the postulate.** The risk the
rule guards against is choosing by hand among many variants after seeing results.
(1) **One postulate, values posited beforehand, a single variant:** judged on the whole stock of
cases (summed error down, a majority improved), no fresh case needed — the lockdowns and
short-time work were adopted this way, correctly.
(2) **A choice among variants, or fitted values:** cross-validation over the stock — choose with
all cases but one, judge on the one left out, rotate through every case; each case is then a
fresh case for a choice made without it. The choice must be mechanical (criterion and grid
written beforehand), never by eye.
(3) **A fresh case** only for heavy changes or when cross-validation leaves doubt.
**Slider bounds per country (2026-11-29, found while adding Japan).** Every back-test but France
2010 had inherited the French 2025 slider bounds from the blocks, with the inscribed value outside
them (Hungary 16 such params, Japan 15: GDP 537,385 bn ¥ in a 2,500–3,500 slider; Poland's
productivity growth above its maximum). Touching such a slider would have made the value jump, and
the stress test had been pushing meaningless values. `build_backtest.py` now applies `rebound`:
for each setting outside its bounds, the bounds are moved around the inscribed value — scaled for
amounts (units Md…, M, k…), widened by a quarter of the range otherwise. Values unchanged, only
the ranges. Versions: demand-led back-tests 13/14, supply 19. With honest ranges Japan showed two
pair divergences, both bounded where measured, in the blocks: `dette.risk_sensitivity` max 0.1 →
0.05 (at 0.07 with all debt held abroad, Japan's 2.4×GDP debt spirals and output turns negative),
`activite.idle_share` max 0.3 → 0.2 (0.3 with price tension 0.9 breaks Japan's accounts; observed
2020 values are 3 to 5 %). `france.json` version 12. Stress test: 84,975 simulations, **0 absurd**,
21,749 flagged (not comparable with the earlier 16,890: the ranges changed).
Next cases, agreed: outside Europe — Japan first (twenty years of flat prices, zero rates, the
fastest ageing, and a saving rate that *fell* with age, the reverse of Germany: the case that
would decide the demographic lead), then the United States as a whole, Canada or Australia,
Korea. Not US states (no own currency, central bank or measured inter-state trade: the model's
foreign sector would mean nothing). Developing countries later: they would show where the model
stops holding more than test its formulas.
**Consumption aiming at a wealth target, suggested by the climate model: refuted before being
built (2026-11-29).** The carbon sink was fixed by making the destination of the relaxation depend
on an accumulated stock rather than on a constant; consumption has the same fragile shape (a fixed
propensity, wealth entering only as a level at 0.03). The measurement that would license the build
(`tools/consumption_wealth_trial.ts`, part 1): in the framed run, the share of expected income
households would have had to consume, against their wealth-to-income ratio, case by case.
- Slopes: +0.049 / +0.010 / +0.014 / +0.022 / **−0.074** / +0.056 / **−0.068** (France 2010,
  France 2005, Germany, Italy, Sweden, Spain, Poland). Opposite signs. Intercepts 0.54 to 1.03.
  Wealth ratios 1.1 (Poland) to 8.1 (Italy) times income. No common pair exists, so a wealth
  target with values common to all countries cannot be written. Not built.
- **Why, and it matters more than the trial**: the model's `wealth` is not household wealth. It is
  `public debt held at home + firm debt + net foreign assets` — what other sectors owe residents,
  dominated by the public debt, which is why Italy comes out "rich" and Poland "poor".
  Against Eurostat (`nasa_10_f_bs`, S14, consolidated, read 2026-11-29; part 2 of the tool), in
  multiples of GDP: France 2010 model 3.97 against 2.04 gross assets and 1.34 net financial
  position, 2024 model 3.82 against 2.40 and 1.69; Germany 2005 model 3.85 against 1.75 and 1.08,
  2024 model 3.64 against 2.10 and 1.61. Two to three times too large on either concept, and
  **moving the wrong way**: measured wealth gains 0.35 to 0.53 point of GDP over the period while
  the model's loses 0.15 to 0.21. The model has no equity at market value and no pension claims,
  which is most of what grew.
- What this settles: any wealth mechanism is built on sand until `menages.wealth` means something
  measurable. Two ways out, both bigger than a formula: carry households' financial assets as a
  stock of their own with revaluation (equity prices), or stop calling this variable wealth and
  give the consumption function another anchor. Also refutes, in passing, the hope I had raised
  that this would explain the German saving drift: the measured ratio rises there, so a target
  gap narrows, which pushes consumption up, not down.
**Out-of-regime test, the one the game's users will perform (2026-11-29).** Every trial so far
judged the models where history took them. `tools/stress_test.ts` instead pushes each workbench
slider to both its bounds, then crosses them two at a time (`PAIRS=all`), and keeps only what is
absurd — a number that is no longer one, a negative output or employment, an unemployment rate
outside [0, 1] — never what is merely implausible. 61 395 simulations over every model.
- **208 absurd results, from four causes only.** (1) `entreprises.investment_speed` at its old
  maximum 0.3, in the demand-led back-tests: the investment-demand loop diverges and output
  oscillates between −14 000 and +12 000 bn in Italy. It is a pair effect — 0.3 alone is fine
  everywhere; worst pair (with `consumption_income` 0.95, Italy) holds to 0.18. (2)
  `activite.price_tension` at its old maximum 1.5, in the supply models: the price-capacity loop
  diverges (a price level of 1e25). It breaks at 1.1 in Italy, 1.3 in Sweden and France 2005,
  1.5 in Germany and Spain, and holds at 0.9 everywhere. **This explains the refits that
  "derailed out of sample" (2026-11-29, morning): one picked tension 1.2, past the stability
  boundary.** (3) `work_hours_0` at 0 in `commons_deciles`: no hours worked, no wages, the
  accounting refuses. (4) `hours_gap` divided by a top decile contributing no hours at all.
- **The backbone is clean**: `france.json` shows no absurdity over 2 450 trials, and so do
  `climat`, `village`, `retraites`, `epargne`, `commons`. The supply variants are far more robust
  than the demand-led ones (the capacity ceiling bounds them), their one weakness being the price
  tension.
- Fixed by **bounding the sliders where the model stops meaning anything**, each bound measured,
  not guessed: `investment_speed` max 0.3 → 0.15 (inscribed value 0.06), `price_tension` 1.5 →
  0.9 (inscribed 0.1 to 0.3), `work_hours_0` min 0 → 20, and `hours_gap` returns 0 when its
  denominator does. A slider is a promise that the value is usable; past these points the model
  has nothing to say, and saying so is honest, not a patch. Re-run: **0 absurd over the same
  61 395 simulations.** A test does the single-slider sweep (2 475 runs, 2 seconds) as a guard.
- My own flag was mislabelled, and the label hid the worse thing (found the same day, when
  Rodolphe asked whether the floor was sweeping dust under the carpet). See just below.

**What the unemployment clamp was hiding, now measured (2026-11-29).** Rodolphe asked whether the
2 % floor was not a way of hiding a drift. It is not a floor on the rate: `unemployment_floor`
appears only in `capacity` (the production ceiling of the supply blocks), and the rate is
`max(0, labor_force − employment) / labor_force` in every activity block. **That `max(0, …)` is the
clamp**, and in the demand-led models it was swallowing a large overshoot while the workbench
displayed full employment. Measured under `reel`, worst year: France 2010 +2.3 %, France 2005
+4.1 %, Germany +9.8 %, Italy +11.1 %, Sweden +0.5 %, Spain +7.6 %, **Poland +19.6 %** — all shown
as 0.00 % unemployment. The supply models: zero years, in all six. The ceiling Rodolphe suspected
of masking is what keeps them honest.
- Two notions added, both 0 when nothing is wrong, both `better: lower` with `threshold: 0` so the
  card turns red: `activite.main_doeuvre_manquante` (`max(0, employment − labor_force) /
  labor_force`, in the three activity blocks) and `exterieur.demande_butee` (in `exterieur_offre`:
  the demand above the ceiling that the model assumes was imported, as a share of demand;
  `imports_ordinaires` was split out of `imports` to express it). Both are in `view.indicators` of
  every back-test and of `france.json`. Versions: `france.json` 10, demand-led back-tests 11/12,
  supply 17.
- What `demande_butee` shows, under `reel`: Germany 10 years out of 21, up to 3.0 % of demand;
  Sweden 4 years, up to 2.0 %; Poland 2 years, up to 3.6 %; France, Italy and Spain never. **That
  is the German "overheating" named at last**: the model wants more output than the country can
  make, and the ceiling posts the excess to imports instead of saying so.
- **`france.json` is not clean after all.** The stress test above reported no absurdity for the
  backbone; with the new measure, 794 of its 2 450 trials employ people who do not exist, up to
  **+45 %** of the labour force (lower the tax share and raise world demand), all with 0 %
  unemployment on screen. The earlier "no absurdity" was true and useless: nothing in the model was
  impossible, because the clamp had already made the impossible look fine.
- `stress_test.ts` now flags on these two notions instead of on "unemployment at or below the
  floor", and **only on what a slider adds** to the base run: under `reel` several models already
  overshoot before any slider is touched, so counting every trial said nothing about the slider.
  The figure of 11 286 flags was wrong twice over. Now: 61 395 simulations, 0 absurd, 16 890
  flagged, and the clean models stay clean (`climat`, `commons`, `commons_deciles`, `epargne`,
  `retraites`, `village`: 0). A test records the measured overshoot per model.
- Decided with Rodolphe the same afternoon: no ceiling for `france.json` while prices cannot
  react (excess demand would vanish into imports, a false lesson); a banner instead, and the
  overshoot of the demand-led back-tests stays their grade. Then generalised as witnesses (see
  "Model format"). Versions: `france.json` 11, demand-led back-tests 12/13, supply 18, commons 3,
  commons_deciles 7, village 3, retraites 3.
- Formerly the open question for Rodolphe: whether the demand-led family should get the
  capacity ceiling too. It would bound them, but it would also make them supply models in all but
  the price equation, and the demand-led runs are the reference the supply variants are judged
  against. For now the overshoot is measured and shown, not prevented.
**Price equation, examined under the cross-validation regime and closed at the parameter level
(2026-11-29, 17:00; Rodolphe: « occupe-toi de l'équation des prix »).** `tools/price_cv.ts`
carries the protocol, written before any run: criterion = worst cumulated price-level gap,
formula judged alone; leave-one-out over the eleven cases; adoption if the summed held-out
error falls and at least six cases improve by more than 0.3 point.
- **Family 1, refused:** expectations that follow the formula's own last rise faster (grid:
  memory {2, 3, 6, 12} × surprise weight {0, 0.3, 0.5}). Sum 137.9 → 141.9; six cases improve
  (Japan 20.0 → 10.7, Spain 24.2 → 15.7, Germany 5.7 → 3.7) but Hungary 14.9 → 23.6, Czechia
  and the US also degrade: following one's own rises faster is following one's own structural
  error faster. No fold ever chose a shorter memory.
- **Family 2, refused:** big surprises re-anchor (memory stays 12 until |made − expected|
  passes a threshold {1.5 %, 2.5 %}, then {2, 3} years). Nine folds of eleven choose "in
  place"; held out, Hungary 14.9 → 30.0 and Japan 20.0 → 31.5. Selection unstable, adoption
  refused — the CV worked exactly as intended.
- **Why no such family can pass, measured** (`tools/price_required.ts`): the expectation the
  formula would have needed — required = (observed − import term)/(1 − w) − tension × gap —
  **rises between the first and second half of the run in all eleven cases** (+0.4 to +3.9
  points; Czechia and Hungary +3.9, Japan +2.1, Germany +1.3, both French cases +0.5 to
  +1.0). A one-signed drift across every country and both halves of the 2005–2025 period
  (the post-2021 surge persisting into the deflator beyond the import channel, plus the
  catching-up wedge where productivity grows fast) cannot be produced by any anchor, pull,
  memory or surprise term that reads only the model's own prices. The start anchors also
  overshoot the first half where a regime had just ended (Spain inscribed 4.1 % against 1.4 %
  required, Italy 2.9 against 1.7, Hungary 6.5 against 4.7).
- **What this points to, left as a design decision:** the missing channel is domestic costs —
  wages following productivity and realized prices, unit labour costs feeding the deflator.
  This revises the 2026-11-28 note "a wage block is algebraically the present price
  equation": that equivalence assumed a fixed productivity pass-through, and the eleven-case
  drift refutes it. A wage/cost block is a structural change (new stocks in the blocks, a
  wage series per country to collect), so it goes through a design proposal to Rodolphe
  before anything is built. With today's two CV refusals, the target-pull double refusal and
  the four earlier refits, the "expectations + tension + import prices" family is explored
  and documented: the price equation stays as it is until the cost channel exists.
**Cost channel, measured before any design (2026-11-29, 17:15; `tools/price_costs.ts`,
compensation of employees D1 in `data/collected/compensation.json`, Eurostat and OECD).**
- The drift of the required expectation is carried by unit labour costs (D1 / real GDP): drift
  of ULC growth between halves against required drift, points — France 2010 1.0 / 1.0, Germany
  1.2 / 1.2, Spain 2.9 / 2.5, Poland 3.4 / 3.3, Hungary 5.4 / 5.4, US 1.3 / 1.5, Czechia 3.7 /
  4.5. Caveat: partly accounting — where the wage share of GDP is stable, the deflator follows
  ULC by construction.
- Ceiling (observed ULC in place of the expectation, formula judged alone — what a perfect wage
  model would give, not a model): summed worst price-level gap 141.1 → 100.9 (−28 %). Large gains
  in seven cases (Japan 26.7 → 3.7, Spain 23.3 → 6.8, Czechia 13.1 → 4.2, Sweden 12.5 → 4.8,
  France 2010 5.8 → 2.4, Italy 7.2 → 4.4, France 2005 7.7 → 5.0); worse in four — exactly those
  where the wage share moved (Germany +4.1 points, Poland +4.5, Hungary −3.0, US −3.0): there
  margins, not wages, carried the deflator. ("In place" sums 141.1 here against 137.9 in
  `price_cv.ts`: three early years are dropped for lack of pre-start productivity.)
- **The simplest wage postulate fails badly**, values posited before the run: wages per head rise
  with last year's prices (the formula's own) plus the past three years' productivity → summed
  gap 212.3; adding unemployment pressure (β = 0.5) makes wages and prices spiral (907.7). A
  wage equation fully indexed on the model's own prices inherits and amplifies their error.
- Reading: the cost channel is the right place, but its value is bounded (about −28 % of the
  price-level error even if wages were perfect) and its difficulty is the wage equation itself
  (partial indexation, productivity sharing) plus the behaviour of margins in four cases out of
  eleven. Reported to Rodolphe with the household balance sheet as the alternative.
- **A common wage equation exists, and closing it on the model's prices brings back a common
  inflation anchor** (`tools/wage_equation.ts`, same evening; Rodolphe: "privilégie l'option qui
  nous rapproche le plus de notre objectif"). On observed data only, wage per head growth minus
  past productivity = α + a × last year's inflation + β × (unemployment − reference): all cases
  α 0.79 point, a 0.66, β −0.14, and **each leave-one-out fold gives nearly the same values**
  (a 0.56 to 0.70, β −0.13 to −0.17). Out of sample it beats the naive rule only a little (summed
  mean absolute error 20.6 against 22.1 points): yearly wage growth is noisy, about 2 points.
  Fed into the price formula judged alone, each case with the coefficients estimated without it:
  summed worst price-level gap **272.5**, worse than the formula in place (141.1) and than the
  naive rule (212.3). Reason, algebraic: with partial indexation and a constant, prices settle
  where π = α + aπ, that is α / (1 − a) ≈ 2.3 % a year for every country — the common-norm
  family already refuted (Japan 26.7 → 33.4, Spain 23.3 → 44.3). The observed unit labour costs
  of the ceiling carry the inflation level; a wage equation cannot supply it. **What sets the
  price level is the nominal anchor, not the cost channel**: the cost block is not built.
**Household balance sheet, measured before building (2026-11-29, evening). Rodolphe validated
four decisions (revaluation in the engine, house prices given first, housing and debt before
equities, replace the model's "wealth"); the engine part is built, the block is not, on evidence.**
- Engine: a stock may declare `revaluation`, a change that is a price change and not a
  transaction — added to the stock, kept out of the sector check, recorded in
  `RunResult.revaluations`, renamed by `flatten`, not retouchable through `with`, shown on the
  stock card (tested). No model uses it yet.
- Data (`data/collected/household_balance.json`, all OECD SDMX, one call per series for the ten
  countries, read with WebFetch): household loans and financial assets (`DSD_NASEC20@DF_T720R_A`,
  S1M, non-consolidated; France matches Eurostat's consolidated loans within 0.01 %), household
  gross fixed capital formation (`DSD_NASEC10@DF_TABLE14`, P51G N11G, mostly dwellings), dwellings
  at the start years (`DSD_NASEC10@DF_TABLE9B`, N111N: structures only, the land is published for
  none of the ten), nominal house price index (`DSD_AN_HOUSE_PRICES@DF_HOUSE_PRICES`; Czechia from
  2008, Hungary from 2007). Gaps and fills are flagged in the file's `sources`.
- **Consumption does not follow the measured balance sheet** (`tools/household_balance_trial.ts`):
  the consumed share of expected income, as a change from the first year, against changes in net
  financial wealth, housing wealth, debt and new credit, all over expected income; common
  coefficients, leave-one-out. Mean held-out error, points of consumed share: constant share 3.07,
  the model's present wealth term 3.25, best combination 3.22 to 3.69 — **nothing beats the
  constant**. Wealth coefficients come out negative (−0.026 to −0.041): measured wealth rose
  relative to income in all eleven cases (net financial +0.4 to +2.1 times income) while the
  consumed share fell in eight. Saving builds wealth; wealth does not raise spending at this scale.
  New credit alone (+0.12) improves six cases (US 3.01 → 2.15) but wrecks Spain (2.38 → 5.78).
  In passing: **the model's present wealth term is worse than none** (3.25 against 3.07; the
  constant share wins in six cases, ties in Japan).
- **Housing investment does not follow house prices either** (`tools/housing_investment_trial.ts`):
  household investment as a share of GDP, judged alone from its start share, grid on return speed,
  real house-price effect, lag and reference, chosen by leave-one-out. Every fold picks a house-price
  effect of 0. What helps is the familiar pattern: **a share returning toward a common 6 % of GDP**
  (speed 0.1 or 0.25): summed error 14.35 → 12.81 points of GDP, 6 of 11 cases improved (Spain
  4.94 → 2.68, US 2.58 → 1.08, Germany 0.49 → 0.26; worse in Sweden 0.34 → 2.44, Hungary, Japan,
  Poland). Spain's share went from 9.9 % in 2005 to 3.0 % in 2015; prices explain none of the fall.
- So the two 2008 failures are not fixed by giving the model a measured balance sheet: what the
  data show is household investment collapsing toward a common level, not a wealth or house-price
  channel. The block was not built; options put to Rodolphe: split household investment out of
  private investment as a share returning to a common reference (business investment's 18 % would
  then need its own reference), and drop the wealth term from consumption.
**The two options, judged (2026-11-29, 18:30–19:00; Rodolphe: « vas y »). Neither adopted.**
- **Household investment split from business investment** (blocks `entreprises_logement` and
  `menages_logement`, used by no model; `SPLIT=1 build_backtest.py` builds the trial,
  `tools/household_split_trial.ts` judges it). Household investment is a share of expected output
  returning to a common 6 % at 0.25 a year (chosen by cross-validation), paid by households from
  their saving (a flow households → firms); business investment keeps the cost-of-money formula
  with a reference of 18 − 6 = 12 %, and only it is financed through `firm_debt`. Households'
  dwellings become a stock (measured at the start, structures only; worn 2 % a year, posited;
  revalued with general inflation — first use of `revaluation`) and enter `wealth`, with the
  income share recalibrated so the first year does not move. Without that, wealth lost the housing
  households pay for and the free runs drifted (unemployment worse in ten cases).
  Rule written before the run: private investment freed alone, summed error down **and** a
  majority of cases improved. Investment freed alone 27.99 → 27.14 points of GDP, but **5 of 11
  improved** (three near-ties: France 2005 +0.01, Germany +0.03, Italy +0.01; worse in Sweden
  1.26 → 1.42 and Czechia 3.25 → 3.49): **not adopted**. GDP freed alone 24.94 → 23.52, 8 of 11
  better (Japan 6.73 → 6.19, US 1.85 → 1.64, Spain 2.61 → 2.45). All free: GDP 55.6 → 49.6, 9 of
  11 better (Spain 11.9 → 9.7, US 6.6 → 4.9), unemployment 27.6 → 29.3, 9 of 11 worse (France
  2010 0.53 → 1.04): lower output now meets employment formulas that were tuned on the old level.
- **Consumption without the wealth term** (`tools/consumption_nowealth_trial.ts`, regime 1, the
  income share recalibrated on the first year): consumption freed alone 23.30 → 25.55 points of
  GDP, 3 of 11 improved — **refuted**, against the share-based measure of the same afternoon
  (3.07 against 3.25). In the model the wealth term carries nominal growth through the stocks
  (Italy 2.17 → 3.53, Japan 0.85 → 1.41, both with a large public debt held at home); the share
  measure, taken relative to the first year, could not see that. A lesson on method: a measure
  outside the model licenses a build only after the model itself has judged it.
**Change of regime, agreed with Rodolphe (2026-11-29, 18:20): build on what is consensual first,
keep history as the target and as a witness, not as the judge of each piece.** His point: in a
system that feeds on itself no single formula fixes every case, and a true mechanism can worsen
the scores by unmasking another error (the housing split did exactly that). Eleven countries over
twenty years cannot arbitrate between mechanisms; and economic theory is partly belief, so it
must not steer silently either. Three levels, to be kept apart in every model:
1. **Accounting** — true by definition, no school disputes it: every expense is someone's income,
   a stock is the sum of its flows, every financial asset is someone's debt, sector balances sum
   to zero. Enters freely; the engine checks it. Status `accounting`.
2. **Structures and institutions** — facts one can describe and measure: who pays what to whom
   under which rule (tax bases, benefits, pensions), dwellings exist and wear out, people age one
   year a year, debts have maturities, income splits into wages and profits. Enter because they
   are true, with measured values; required only: accounts balance, no witness wakes, no massive
   damage to the back-tests. A cost in the scores is recorded as an error revealed elsewhere.
   Status `calibrated`.
3. **Behaviours** — where schools diverge (how much households spend, what firms invest, how
   prices and wages are set, what adjusts when plans do not match). No neutral choice exists and a
   model without behaviour does not move. So: the simplest documented rule, status `hypothesis`
   with a slider; interchangeable blocks where schools diverge (the demand-led and supply families
   are already that); numbers chosen on data stay under the cross-validation rule above.
The eleven back-tests are replayed at every version as a dashboard. A third check is to be built:
responses to levers within the ranges the literature gives. Caveat told to Rodolphe: even level 2
orients by what it leaves out; saying what is missing is part of each block's `doc`.
**Income split and taxes by base: built and kept, the first step of the new regime (2026-11-29, 19:00–20:00;
Rodolphe: « je valide ce programme, tu peux commencer par le point 1 »).** Levels 1 and 2 only — the GDP
income identity and the tax system as the law writes it. Nothing here is a behaviour.
- **What the model now holds.** GDP = wages + gross operating surplus and mixed income + taxes on production
  net of subsidies (the identity; checked against Eurostat in the eight European cases, within 0.25 point
  every year). Each levy sits on the base the law gives it and is paid by the sector that owes it:
  social contributions on the wage bill, income tax on household income, corporate tax on the surplus,
  production taxes on output (paid by firms, with subsidies flowing back to them), other revenue the
  residual. Households no longer "receive" the VAT and the corporate tax before paying them.
  Blocks `activite_partage`, `etat_assiettes`, `entreprises_partage`, `menages_partage`; the supply models
  now swap five blocks instead of four. Version 21. `france.json` and the demand-led back-tests are unchanged
  (their blocks would need the same treatment; not done).
- **Data** (`data/collected/income_split.json`, read 2026-11-29 with WebFetch; `tools/read_income_split.py`
  turns it into `data/income_split.json`): income side from Eurostat `nama_10_gdp` in % of GDP (D1, D2X3,
  B2A3G) and from the OECD income table for Japan and the US; tax receipts from Eurostat `gov_10a_taxag`
  (S13, % of GDP, one decimal) and OECD `DF_TABLE12`; and, for the "who pays" split, the current taxes
  **paid** by households (D5, uses of S14_S15) from Eurostat `nasa_10_nf_tr` and OECD `DF_TABLE14` — the
  same concept in all ten countries, which the D51A/D51B split is not (Germany, Spain and Hungary do not
  publish it). Eurostat rejects a repeated `na_item` parameter: filtering keeps only the first, so the whole
  table has to be fetched per country. Flagged in the file: the US D2X3 collapse of 2020 (the Paycheck
  Protection Program is recorded as subsidies) and the US capital tax of 2017 (the one-off repatriation tax).
- **What the measurement shows about the countries**, all of it structural and none of it a model choice:
  the wage share runs from 37 % of GDP (Italy, Poland, where self-employment puts the income in the surplus)
  to 52–54 % (France, Germany, US); social contributions take 35 % of the wage bill in France and 8 % in
  Sweden, which taxes income instead (17.7 % of GDP against 8.8 % in France); production taxes are 21 % of
  GDP in Sweden and 7 % in the US, which has no VAT.
- **Checks, written before the runs.** (1) The accounts balance: the engine accepts all eleven cases under all
  three scenarios — the real test of the structure, since the first version did not balance until the
  subsidies were taken out of household transfers and given their own flow. (2) First year exact: simulated
  revenue and household income land on the observed accounts in all eleven cases (Japan 0.04 % off, the rest
  below 0.01 %). (3) Witnesses unchanged: worst 0.081 → 0.084. (4) The framed scenario is untouched
  (GDP gap 9.98 → 9.98 summed), which confirms the identity changes nothing where everything is given.
- **The eleven back-tests, free runs, summed mean gaps** (reported, not a veto): GDP 55.6 → 51.2 % with
  5/11 improved — **Spain 11.9 → 8.1 and the US 6.6 → 5.2, the two cases that fail on 2008**; consumption
  31.5 → 28.2; deficit 32.2 → 30.9 with 7/11 improved; unemployment 27.6 → 28.1, flat. Worse: France 2010
  (0.99 → 1.28), France 2005 (2.34 → 2.75) and Sweden (1.44 → 2.18), where household income used to be
  pinned to the observed path year by year and is now computed from a constant distributed share.
- **A new free check, and it is harsh**: household income, computed instead of fed, is off by 1.5 points of
  GDP in France and Germany but 4.7 in Hungary, 5.7 in Italy, 8.8 in Poland and 9.1 in Spain. The share of
  the surplus that reaches households is not a constant in those countries. That is the next structural
  question, and it is the same one Italy raised in the morning.
- Slider bound, measured again: `price_tension` max 0.9 → 0.7. Crossed with an import-price elasticity of 1,
  0.8 makes the price-capacity loop diverge in Spain, which it did not before (the split lowers the Spanish
  level). 0.7 holds in all eleven cases and in the full pair sweep: 107,355 simulations, 0 absurd.
- Workbench: `ui/app.ts` lists the blocks it bundles by hand — a new block must be added there or the page
  dies at startup with "bloc introuvable". The local visual check needs a server (`python3 -m http.server`
  in `ui/dist`): from `file://` Chrome runs nothing and the screenshot shows only the static header.
  The five tax rates are now levers in the Résultats column.
**Price-wage loop on costs, after Mésange: judged and refused (2026-11-30; Rodolphe validated the
program after a reading of Mésange's 2017 working paper, `tools/price_wage_trial.ts`).** One postulate,
values posited before the run from Mésange's dynamic elasticities (rule, case 1): wages per head indexed on
consumption prices with dynamic homogeneity (0.6 this year, 0.4 last year), the trend productivity, and an
error correction at 0.3 a year toward productivity minus 2 % per point of unemployment above the model's
reference; the GDP deflator in error correction at 0.45 a year on unit labour costs with a constant margin
(the wage share of the year before), plus the model's tension term, no expected inflation; consumption
prices = deflator and import prices weighted by the model's import weight. Judged alone (prices and
wages freed, everything else observed), criterion written in the file: summed worst price-level gap
**141.1 → 545.6**, 2 of 11 cases improved. Wages per head, a free check, as far off (476 summed).
- Diagnostic, not a variant: without the unemployment term, 247.0, still 2 of 11.
- **Why, measured:** with full homogeneity the only nominal anchor is the import price, and over
  2005–2025 the GDP deflator outran import prices in 9 cases out of 11 — by 0.3 to 2.7 points a year,
  9 to 55 % cumulated (Hungary 2.7, Czechia 2.2, US 1.4, Germany 1.1, Poland 1.0; the reverse only in
  Spain −0.3 and Japan −1.3). Domestic prices rise faster than imported ones (services, catching up),
  so a loop pinned to import prices drifts down; the unemployment term, divided by the import weight
  in the long run, amplifies it (Spain −157 %, Italy −89 %).
- What this closes: Mésange is built for variants around a baseline whose inflation is posited; its
  homogeneous price-wage system determines relative prices, not the nominal level. With the target-pull
  family, the expectation families and the common wage equation, every candidate anchor the model can
  compute has now been refuted on the eleven cases. **The domestic inflation trend is not explained by
  anything the model holds.** Options put to Rodolphe: give it as a condition (as the import share is),
  keeping a cost loop for the dynamics around it; or leave the price equation as it is.

**Domestic price trend given as a condition: adopted (2026-11-30; Rodolphe: « prendre l'inflation intérieure
comme donnée historique semble effectivement sage », to be re-examined once the rest of the model holds).**
A condition, like the import share, not a behaviour; no adoption criterion, the dashboard is reported.
- Block `activite_partage`: `price_anchor` = `trend_given × inflation_trend + (1 − trend_given) ×
  expected_inflation`, used in place of `expected_inflation` in the price formula. `trend_given` is 0 by
  default, so every other use is unchanged (tested: under `tendances` the anchor is the model's own
  expectation). Supply models version 23 (22 was the faulty first build); demand-led back-tests and `france.json` untouched.
- `build_backtest.py`: under `reel`, `trend_given = 1` and each year's `inflation_trend` is the observed
  GDP-deflator rise averaged over five years centred on the year (window posited, hindsight assumed),
  less the import-price part as the formula counts it (import weight, one-year lag), divided by
  (1 − weight). The formula then explains only the deviations: capacity tension and foreign-price shocks.
- **Corrected the same afternoon (version 23).** The figures first reported (GDP 51.2 → 44.0 %) were wrong
  twice over: the models had been regenerated without `calibrate_supply.ts --keep` (the generator rewrites the
  transfer shares with the demand-led values, 8 to 10 % too low for the supply models), and the calibration
  itself replayed `reel` without its `overrides`, so it fitted the shares on a run where the trend was not given.
  Both fixed: the tool and five tests now pass the scenario's overrides; the chain is always generator, then
  calibration. **After every `build_backtest.py`, run `calibrate_supply.ts --model X_offre --keep --write` for
  each supply model.**
- Dashboard against version 21 (before the trend), eleven free runs, summed mean gaps: yearly inflation
  13.6 → 9.4 points (10/11 better), deficit 30.9 → 25.1 (8/11), unemployment 28.1 → 27.9 (6/11); **GDP
  51.2 → 54.6 % (3/11) and consumption 28.2 → 47.0 points of GDP (1/11)**. Japan GDP 8.7 → 4.3, Czechia
  4.9 → 3.4, Spain 8.1 → 6.3; France 2010 1.3 → 2.6, France 2005 2.8 → 4.0, Germany 2.0 → 4.3, Sweden
  2.2 → 5.8, Poland 6.3 → 8.5. Framed scenario untouched (9.98).
- **Error revealed, not created, and kept on that ground (regime of 2026-11-29):** with prices on their trend
  and transfers right, consumption is 5 to 11 % too high in France and Germany from 2012 on while the simulated
  saving rate stays close to the observed one — household income is too high. Prices that drifted too high
  (France) or too low (Sweden) were hiding it. GDP follows: France 2005 3 to 6 % too high from 2009, Germany 1
  to 9 %. Guards restated to these findings (France 2005, Germany, Italy 4.0 %, Sweden, Spain above the path
  all decade, the clamp: German demand over the ceiling 3.6 → 0.6 %, Polish 4.1 → 1.5 %).
- **Productivity trend given year by year: refused (same afternoon), the lead closed.** Diagnosis that
  motivated it: the measured output gap stays positive for years (potential uses the period-mean
  productivity). Criterion written in the generator before the first run: summed GDP and unemployment gaps
  fall and a majority of cases improve on GDP. Variant 1 gave the five-year centred observed productivity to
  `productivity_growth`, which also drives expected growth and benefit indexation — it moved demand, not just
  the measure (and was judged with the faulty calibration). Variant 2, declared the last before running, gave
  it only to the `productivity` stock (potential, capacity, employment): against the corrected baseline GDP
  54.57 → 54.60 (4/11), unemployment 27.9 → 30.1 (4/11), inflation better in no case. Not kept.
- For `france.json` and any projection, the trend becomes a hypothesis to set (as Mésange posits its
  baseline inflation), once the backbone gets the supply blocks.

**Household income too high: measured, nothing built (2026-11-30, late afternoon).** `entreprises.distributed_share`
(the share of the gross surplus that reaches households) is a start anchor, deduced from the first year alone.
- The share each case would have needed, year by year in the framed run ((deduced observed household income −
  wages) / gross surplus), first half → second half of the run: France 2010 0.60 → 0.59, France 2005 0.60 → 0.58,
  Germany 0.63 → 0.59, Italy 0.75 → 0.65, Poland 0.67 → 0.58, Spain 0.53 → 0.53; rising in Sweden 0.42 → 0.44,
  Czechia 0.48 → 0.52, the US 0.65 → 0.66. The inscribed start-year value often sits near the period maximum.
- **Ceiling, not a model:** feeding that exact required share year by year in the free runs takes summed GDP
  54.6 → 49.0 (7/11) and consumption 47.0 → 41.4 (7/11); Sweden (5.8 → 8.0) and the US (5.3 → 6.6) get worse,
  unemployment 27.9 → 29.2. A measured series from the sector accounts (households' B2A3G and net property
  income) could at best approach this: not collected, the lead is worth about a tenth of the GDP error.
- Freed alone from the framed run (summed GDP gap, framed 9.98): consumption 19.4, investment 24.9, price rise
  25.9 (in `cadre` the price formula still anchors on the model's own expectations: the trend is only in `reel`),
  employment and the rate on debt 9.98 (no effect on GDP). All free 54.6: no single culprit, and the errors
  compound through the demand–income loop.

**Lever responses, the third check: first run (2026-11-30; Rodolphe: « ok »).** `tools/lever_responses.ts`
applies to `france.json` (from 2026, scenario `inchange`) and `france_2010_offre` (from 2011, `reel` and
`tendances`) the shocks the Mésange working paper (DG Trésor 2017) quantifies as variants, and compares the
gap to the baseline: GDP %, unemployment points, at 1, 2, 5 years and at the end (24 years for France, 14
for the supply model, against Mésange's long run). Nothing fitted; the mapping of each shock is written at
the top of the tool. Mésange is a model, not a fact: this says where we sit against one reference.
- **Short run, in range.** Public spending +1 pt of GDP: GDP +0.74 to +0.78 the first year, +0.94 to +1.02
  the second (Mésange 0.78, 1.06); unemployment −0.6 to −0.9 at two years (−0.61). World demand +1 %:
  +0.21 to +0.24, then +0.27 to +0.31 (0.27, 0.32). Taxes −1 pt: from the second year +0.47 to +0.53
  (0.83), unemployment about right; but **nothing in the first year** (Mésange 0.41): consumption reads last
  year's income.
- **Long run, out of range: demand effects never fade, they grow.** Spending +1 pt: +1.1 % after 24 years
  in `france.json`, +1.7 to +2.1 % after 14 in the supply model, against +0.16 in Mésange; unemployment
  stays 0.7 to 1 point lower (−0.05). World demand +0.2 to +0.5 against +0.05. Nothing crowds out: the
  price tension is 0.1 to 0.3, the market rate does not move, and with the trend given (`reel`) prices
  cannot react at all. In Mésange the crowding-out goes through prices and wages (competitiveness).
- **The interest rate, wrong sign in the long run in `france.json`.** +100 bp: GDP −0.3 to −0.4 for five
  years (Mésange −0.17 to −1.00), then **+0.83 % in 2050, unemployment −0.78** (Mésange −3.06 and +1.36).
  Decomposed: investment −0.5 pt of GDP throughout, but the interest bill grows to +4.6 pts of GDP by 2050
  (the debt reprices and snowballs, no fiscal rule closes the gap: deficit +4 pts), and the half paid to
  residents raises household income and consumption (+1.6 pts). The supply model keeps the sign (−0.33 at
  14 years) for the same reason, smaller. Mésange's −3 comes from the cost of capital lowering the capital
  stock, which our investment-share formula barely does.
- **Supply shocks act as fiscal expansions.** Labour force or efficiency +1 %: GDP +1.26 the first year in
  `france.json`, +0.37 in the supply model (Mésange +0.04), and unemployment falls (−0.4) where Mésange has
  it rise (+0.66) before output catches up. Cause: public spending and transfers are shares of *potential*,
  so a larger potential is spent at once. The two shocks give the same numbers in the supply model.
- **What the models cannot tell apart.** Income tax and social contributions give identical responses
  (both paid by households; no employer contribution, no labour cost, so Mésange's long-run 1.73 for an
  employer cut has no counterpart); in `france.json` VAT and income tax are one lever with opposite signs.
- Reading: the short run is where a demand model is right, and it is; the long run needs what the eleven
  cases also asked for — prices and wages that move and a closure (fiscal rule, rate reacting) — and the
  rule tying spending to potential should be questioned before levers on supply are shown in the workbench.

**Precautionary saving, after Mésange's short-run consumption: judged and refused (2026-11-30, 15:45;
Rodolphe: « vas y »).** Announced as Mésange's whole consumption equation; two of its three pieces cannot be
tried here: this year's income makes an instantaneous loop (consumption → GDP → income) that the engine refuses
until it has a solver (step 5), and the gradual return toward a target share is the habit already refused on
2026-11-29. What remained was the new piece, unemployment. Block `menages_precaution` (used by no model;
`tools/precaution_trial.ts`): consumption × (1 − `precaution` × (last year's unemployment − usual
unemployment)), the usual level following last year's rate over `unemployment_memory` years. Rule, case 1,
values posited before the run: precaution 0.4 (0.4 % less consumption per point above the usual level), memory
5 years; adopted if consumption freed alone falls in summed error and a majority of cases improve.
- Consumption freed alone 19.73 → 20.88 points of GDP, **3 of 11 improved** (Spain 3.85 → 3.49, Czechia,
  Japan): refused. GDP freed with it 19.44 → 20.12; all free GDP 54.6 → 56.3, unemployment flat.
- Why: the effect is symmetric, and where unemployment fell for a decade it makes households spend more —
  Germany (11 → 3 %) 1.34 → 1.73, Poland (18 → 3 %) 2.54 → 3.18 — while what those two cases need is the
  reverse (the thriftiness drift). The US, where unemployment doubled in 2009, barely moves (1.99 → 2.01).
  An asymmetric variant (only rises count) is a choice among variants and would go to cross-validation; not tried.
- Kept: `activite_partage` now lists `unemployment_rate` among its outputs (no computation changes).
- What remains of Mésange's equation, this year's income, waits for the solver. It is also what would give a
  tax cut its first-year effect in the lever check.

**Fiscal rule: set aside (2026-12-01).** Proposed by Claude after the lever check; Rodolphe objected that
it would bring arbitrary political choices into the experiments. Agreed: no neutral rule exists
(instrument, speed, debt target are political), it plays no part in the back-tests (the voted budget is
given), and it would mask rather than fix the long-run gap with Mésange, which comes from prices and wages
not reacting. If built one day, it is a visible setting left to the user ("no rule" by default), never a
choice the model makes.

**Solver: step 5 of the agreed order, engine part built (2026-12-01; design proposed, Rodolphe: « ça me
convient »).** Why now: the last two days of trials all stopped at the same wall — this year's income cannot
enter consumption (so a tax cut does nothing in its first year), and prices and wages cannot adjust within
the year. Three decisions, his: loops must be **declared** by the model (`simultaneous`), an unsolved block
**stops** the run with an error rather than showing an approximation, and the first version is limited to
**scalar** notions. Mechanics in "Model format".
- External reference, as lead 7 of the notebook suggested: Godley and Lavoie's model SIM (*Monetary
  Economics*, ch. 3), written inline in the tests. The engine gives the book's Table 3.4 to the published
  decimal (first period Y 38.5, T 7.7, YD 30.8, C 18.5; then H 12.3 and Y 47.9), the closed form
  G / (1 − α1(1 − θ)) to 1e-9, the stationary state Y* = G/θ = 100, and the accounts balance at every step.
- Also tested: `france.json`, `france_2010_offre` and `commons_deciles` give bit-identical series with the
  declaration on (no block found); a kinked block (`max`) converges; a division by zero from the default
  start asks for a `guess`; x = y + 1, y = x and x = x² + 1 stop with `SolverError`. 56 tests.
- Speed unchanged where there is no loop. No model changed, no version bumped.
- Not done: SIM as a shipped workbench model (it would need the graph to draw a loop); a dedicated display
  of a block and of a solver failure in the workbench.
- Step 2 done, see just below; (3) the lever check replayed on whatever is kept.

**Consumption reading this year's income, first use of the solver: refused by the written rule, with a
split verdict (2026-12-01; Rodolphe: « go »).** Block `menages_revenu_courant` (used by no model;
`tools/current_income_trial.ts`): spending follows `current_income_weight` × this year's disposable income +
the rest × expected income. Rule, case 1, one value posited before the run: weight 0.5 (in Mésange a tax cut
does in its first year about half of its second-year effect). Nothing else changed; no `guess` was needed.
- The solver held on real models: a block of 20 notions (consumption → demand → output → wages and surplus →
  income and taxes → consumption), solved every year in the eleven cases, framed and free, accounts balanced.
- **History: about neutral, slightly worse.** Consumption freed alone 19.73 → 20.08 points of GDP, 3 of 11
  improved (Czechia 1.35 → 1.14, Hungary 1.28 → 1.14, Spain); the US worst (1.99 → 2.31). The rule asked for a
  lower sum and a majority: refused. All free: GDP 54.6 → 54.7, unemployment 27.9 → 27.8, **saving rate
  33.0 → 31.2 with 9 of 11 improved** (reported, not deciding).
- **Lever check: clearly better.** Income-tax cut of 1 point of GDP, France 2010, GDP at 1, 2 and 5 years:
  +0.00 / +0.52 / +0.86 → **+0.27 / +0.63 / +0.88** (Mésange +0.41 / +0.83 / +0.81).
- Reading: the eleven histories cannot tell the two behaviours apart (a difference of 0.35 on 19.7), while
  the response to a lever can. Not adopted, since the rule was written before; the question put to Rodolphe
  is whether the lever check should count in the rule for behaviours history does not discriminate.

**Adoption rule, fourth version, agreed with Rodolphe (2026-12-01, 11:50; « je valide »).** His point: the
method blocked every attempt; a model must grow more complex to progress, and a first complexification need
not improve the scores before its settings are revisited. Agreed, and the fault was mine: the regime of
2026-11-29 already said history is a witness, not a judge, yet every behaviour kept being gated on improving
it — on a signal the eleven cases often cannot give (0.35 on 19.7 is noise), and inside a model whose
settings were fitted around the old piece. The rule now:
1. **Structural corrections enter by default** (accounting, calendar, simultaneity), provided nothing breaks
   massively: accounts balance, no witness wakes.
2. **A behaviour enters with three things**: a grounding (a published reference or a recognised model), a
   lever check that moves toward the references, and a history that does not degrade by more than **5 %**
   of the summed error, written before the run. History guards against damage; it no longer has to improve.
3. **Settings are refitted periodically, not after each trial**: in one go, on a declared list of adjustable
   params, by cross-validation (case 2 of the previous rule, unchanged).
4. Everything stays traced and reversible.
Applied to the recent trials: current income passes (+1.8 %, levers clearly better), the household-investment
split would pass on investment (−3 %; levers not measured), precautionary saving fails (+5.8 %).

**Consumption on this year's income: adopted in the eleven supply models, version 24** (2026-12-01, first
use of the fourth rule). `build_backtest.py` now assembles `menages_revenu_courant` (weight 0.5) and sets
`simultaneous: true`; the chain generator → `calibrate_supply.ts --keep --write` was rerun for the eleven
cases; the demand-led back-tests came out identical. Each supply model holds one simultaneous block of 20
notions. Free runs against version 23, summed mean gaps: GDP 54.57 → 54.62 (+0.1 %), consumption 47.0 →
47.7 points of GDP (+1.4 %), unemployment 27.9 → 27.9, deficit 25.1 → 24.7; inside the 5 % tolerance.
Lever check, France 2010, GDP in the first year (Mésange in brackets): income tax −1 pt 0 → +0.27 (+0.41),
VAT / production taxes +1 pt 0 → −0.15 (−0.32), public spending +1 pt +0.76 → +0.83 (+0.78); the long run is
unchanged (still out of range, see the lever check). Guards restated by a few tenths (France 2005 at most
6.7 % in 2020, Germany 2011 0.9 %, Spain 2013 14.1 %). The first build met the solver's limits — Hungary under
`tendances` stalled at a kink, the slider sweep failed from a zero start, and scaling gaps by the current
value let x = y + 1, y = x "converge" at −9e8 — all three fixed in the engine (see "Model format") and tested.
Stress test, every slider and every pair: 115,209 simulations, 0 absurd (a solver failure counts as absurd).
The workbench bundles the block and runs the solver in the browser (checked on screen, accounts balanced).

**Household-investment split, rejudged under the fourth rule: two variants, condition 3 missed by a little,
decision left to Rodolphe (2026-12-01, 12:05; « vas y »).** The 2026-11-29 blocks were built on blocks since
replaced, so the split was rebuilt on today's: `entreprises_partage_logement` and `menages_revenu_logement`
(used by no model; `SPLIT=1 build_backtest.py`, `HRATE=3` for variant B; `tools/housing_split_v24_trial.ts`
judges against a copy of version 24). Nothing refitted: 6 % of GDP and 0.25 a year (cross-validated on
11-29), dwellings worn 2 % a year (posited). Conditions written before: (1) accounts balance, witnesses no
worse; (2) investment freed alone and free-run GDP no worse than +5 %; (3) the lever check does not move away
from Mésange (summed distance over the eight shocks, France 2010, both scenarios).
- **Variant A** (housing ignores rates): investment alone 27.98 → 27.14 (−3.0 %), free GDP 54.6 → 45.2
  (**−17 %**, 10/11 better), unemployment −7.8 %, consumption 47.7 → 36.3 (**−24 %**, 11/11 better); witnesses
  equal or lower. Levers: distance 17.0 → 17.9 (+5 %): the rate shock halves (−0.33 → −0.19 at five years:
  housing was made rate-blind and business investment's reference shrinks from 18 to 12 %), the tax shocks
  lose about a tenth (+0.27 → +0.24 the first year). Condition 3 missed.
- **Variant B**, decided after seeing A and posited before its run (one more variant, said as such): housing
  reacts to rate minus felt growth like business investment (`household_rate_effect` 3, the business value).
  Investment alone −2.9 % (7/11), free GDP −14 % (10/11), consumption −23 % (11/11), unemployment −7 %. Levers:
  the rate shock is back to version 24 (−0.32 at five years), distance 17.0 → 17.45 (+2.5 %), the tax shocks
  still a tenth weaker. Condition 3 missed, by less.
- Why the tax shocks weaken: households' dwellings enter `wealth`, so the income share is recalibrated lower
  on the first year (c_y − c_w × housing / income); a lower marginal propensity means a smaller tax multiplier.
  The wealth term again — the measured balance sheet already said it is worth less than nothing.
- Why the history gains so much more than on 11-29: household investment now comes out of household income,
  which absorbs the excess of household income found on 11-30 (consumption 5 to 11 % too high in France and
  Germany); and the budget shares are refitted in the same run, which the 11-29 trial did not do.
- Shipped models left at version 24. Put to Rodolphe: adopt B (large, broad history gain against a lever
  check 2.5 % further from one reference model), or keep the rule's letter.
- **Adopted, variant B, version 25** (Rodolphe, 12:09: « Adoptons B »). `build_backtest.py` now assembles the
  split by default (`SPLIT=0` for the old assembly; `household_rate_effect` 3); chain rerun for the eleven
  cases, demand-led back-tests unchanged, the models identical to trial B. In `cadre`, investment is given as
  two notions (business, households); the workbench shows both (Spain: household investment's own error 50 %,
  the formula cannot follow a collapse from 10 % to 3 % of GDP). Guards restated: France 2005 GDP after 2009
  between +1.2 and +4.9 %, Germany 2011 +0.3 % and unemployment within 2.5 points, Italy 2010–2019 2.9 %, Spain
  11 to 13 % too high in 2010–2013 then on the path (−0.2 % in 2018); the investment tests now judge the sum of
  the two formulas (own error 0.82 / 0.95 / 1.15 point of GDP in the three first cases, bias under 0.1).
  Stress test: 132,105 simulations, 0 absurd.

**Consumption without the wealth term, rejudged on version 25: refused (2026-12-01, 13:30; Rodolphe: « oui »).**
One postulate, no value to set: `consumption_wealth` 0, the income share recalibrated on the first year
(`NOWEALTH=1 build_backtest.py`, off by default; `tools/consumption_nowealth_v25_trial.ts`). Hope: since
consumption reads this year's income, the term was no longer needed to carry nominal growth.
- History, far beyond the 5 %: consumption freed alone 14.7 → 20.7 points of GDP (+41 %, 1 of 11 improved,
  Czechia); free GDP 47.0 → 53.6 % (+14 %, only Japan better); free consumption +33 %, 0 of 11; witnesses
  slightly higher (Japan 0 → 0.019).
- Levers, France 2010, first and second year (Mésange): income-tax cut +0.24 / +0.56 → **+0.36 / +0.82**
  (+0.41 / +0.83), VAT −0.13 → −0.19 (−0.32): the short run comes almost onto the reference. The long run moves
  away (spending +1.75 → +1.93 at 14 years against +0.16).
- Reading (deduced, not tested separately): the wealth term does two jobs. It lowers the marginal propensity to
  spend income (0.61 against about 0.85 without it), which history likes and Mésange's short run does not; and
  it anchors consumption on a slowly moving stock, a crude error correction. History rejects losing the anchor.
  What both seem to ask for is Mésange's shape: a high short-run response to income around a long-run target
  that moves slowly. The habit already refused (2026-11-29) was a target on the consumed share, not this.

**Consumption in error correction, after Mésange: conditions met, not adopted on judgment (2026-12-01, 13:45;
Rodolphe left the choice of the next step to Claude).** Block `menages_correction` (used by no model; `ECM=1
build_backtest.py`, `tools/consumption_ecm_trial.ts`): the version-25 formula becomes the target; desired
spending = (1 − return) × last year's consumed share × this year's income + return × target; the lockdown
restraint applies after, so it does not enter the habit. One variant, return 0.5 a year posited from Mésange
(0.16 a quarter). It is the 2026-11-29 habit, redone with this year's income and judged by the fourth rule.
- Conditions written before, all met: accounts and witnesses held; history within 5 % (consumption freed alone
  14.67 → 14.97, +2.0 %, 4 of 11 better; free GDP 47.00 → 47.23, +0.5 %; unemployment −0.3 %); lever distance to
  Mésange 57.25 → 56.89.
- **Not adopted: the shape is the reverse of the reference.** Income-tax cut, France 2010 `reel`, GDP at 1 and 2
  years: +0.24 / +0.56 → **+0.50 / +0.60** (Mésange +0.41 / +0.83). The effect now peaks in the first year and
  fades, where Mésange's builds. Cause: the habit spends about 0.82 of a new euro of income at once, while the
  target spends about 0.31 (0.61 × the half weight on this year's income; the wealth term carries the rest of
  consumption), so the pull toward the target undoes the habit. In Mésange the long-run elasticity to income is
  1 and the short run is below it. The distance improved by netting an overshoot against an undershoot; the
  history did not move. Good sense over the letter, in the refusing direction this time.
- What it adds to the previous trial: every route to a high response to income runs into the wealth term,
  which holds about a quarter of consumption and leaves income a low long-run propensity. History keeps that
  term because, without it, consumption follows income too closely (deduced, not tested: computed household
  income is itself 1.5 to 9 points of GDP off, see "Household income too high", and the stock damps its
  errors). The upstream fix is household income, not the consumption function.

**Share of the surplus reaching households, given from the household accounts: adopted, version 26 (2026-12-01,
14:00; Rodolphe: « ok, on fait quoi du coup ? » after the two consumption trials pointed upstream).** Structure
(level 2), entered under point 1 of the fourth rule. Under `reel` (and `cadre`, which copies its events),
`entreprises.distributed_share` follows each year the movement measured in the household accounts, starting from
the share deduced from the first year: share(y) = share(start) × m(y) / m(start), m = (households' B2A3G + D4
received − D4 paid) / (the economy's gross surplus from `income_split`). Data: `data/collected/household_primary.json`
(Eurostat `nasa_10_nf_tr`, S14_S15, CP_MNAC; B2A3G is filed under direct=PAID). Japan and the United States
added the same afternoon, version 27 (Rodolphe: « retente l'appel OCDE ») from OECD SDMX `DSD_NASEC10@DF_TABLE14`,
key `A.<country>.S1M...B2A3G+D4...XDC....` (the first try used a wrong key), 2003–2024; 2025 holds the 2024 share.
`DISTRIBUTED=0` gives the old assembly. Nothing fitted.
- Checked before building: mean gap to the share the framed run would have required, constant → measured, France
  2010 0.024 → 0.005, France 2005 0.014 → 0.008, Germany 0.020 → 0.012, Italy 0.074 → 0.018, Sweden 0.100 → 0.010,
  Spain 0.075 → 0.014, Poland 0.094 → 0.016; slightly worse in Czechia (0.028 → 0.033) and Hungary (0.038 →
  0.051), where the drift still has the right sign. The level differs (about 0.06 lower in France: interest on
  public debt is a separate flow in the model, and the deduced income carries other gaps); only the movement is used.
- Dashboard, eleven free runs (`tools/distributed_share_trial.ts`): household income 40.9 → 25.8 points of GDP
  (−37 %, 7/11 better; Italy 5.2 → 1.4, Poland 10.5 → 3.5, Spain 6.3 → 2.9); GDP 47.0 → 42.3 % (−10 %, 8/11);
  consumption 36.6 → 29.2 (−20 %, 8/11); saving rate 31.8 → 29.2 (8/11); unemployment 25.9 → 27.3 (+5 %, 4/11;
  Poland 3.5 → 5.3, Sweden 2.1 → 3.2). Lever distance unchanged (57.25 → 57.31). Accounts balance; stress test
  132,105 simulations, 0 absurd.
- Japan and the United States (version 27), checked the same way before building: mean gap to the required share,
  constant → measured, US 0.039 → 0.017, Japan 0.011 → 0.017 (worse, like Czechia and Hungary: kept, the same rule
  for all). **Then the reverse in the free runs**: Japan improves (household income 3.3 → 2.9, GDP 4.8 → 4.4 %), the
  US worsens (household income 2.3 → 3.8 points of GDP, GDP 4.2 → 5.4 %, consumption 2.7 → 3.8) — the constant share
  was offsetting the US run's GDP, already too high for want of the 2008 recession. Totals against version 25, eleven
  cases: household income 40.9 → 26.9 (−34 %, 8/11), GDP 47.0 → 43.1 % (−8 %, 9/11), consumption 36.6 → 30.7
  (−16 %), saving rate 31.8 → 28.8 (10/11), unemployment 25.9 → 27.4 (+6 %, 5/11). Tests unchanged, stress test 0 absurd.
- Costs, recorded as errors revealed: **Sweden worse everywhere** (household income 1.1 → 4.6, GDP 5.3 → 7.6 %): its
  measured property income rises steeply (D4 received 118 → 590 bn kr), and the constant share had been offsetting
  another error. Witnesses: Hungary's demand over the ceiling 3.4 → 4.4 % of demand, Sweden 0 → 0.5 %; Germany's and
  Poland's fall (0.6 → 0, 1.5 → 0.5 %). Guards restated: France 2005 from 2009 +0.6 to +5.1 %, Germany unemployment
  within 3 points, Italy 2010–2019 GDP 2.9 → 1.4 %, Spain 6.5 to 8.2 % too high in 2010–2013 then −3.8 % in 2018.

**Periodic refit by cross-validation: done once, adopted, version 28 (2026-12-01, 14:15; Rodolphe: « ok »).**
Point 3 of the fourth rule, after three structural changes the same day. `tools/refit_cv.ts` carries the protocol,
written before any run: five declared settings, a grid of three values each with the current one in the middle —
`price_tension` 0.05 / 0.1 / 0.3, `employment_speed` 0.3 / 0.5 / 0.7, `gap_effect` = `household_rate_effect`
1 / 3 / 5, `share_return` = `household_return` 0.1 / 0.25 / 0.5, `import_price_sensitivity` 0 / 0.25 / 0.5 (243
combinations); criterion per case = mean free-run GDP gap (%) + mean unemployment gap (points) under `reel`;
leave-one-out; adopt if the held-out sum falls and at least six cases improve. Left out: what is calibrated on the
first year (consumed share, wealth weight), the current-income weight just taken from Mésange, and the given conditions.
- **Verdict: adopt.** Held-out sum 70.4 → 53.6 (−24 %), 10 of 11 cases better (Czechia worse, 3.8 → 4.9); 9 folds of
  11 pick the same combination, the one chosen on all eleven: **tension 0.05, employment speed 0.7, rate-minus-growth
  effect 1, return of the invested shares 0.5, import-price sensitivity 0**. Four of the five sit at the edge of the
  grid: the grid was not widened afterwards (that would be a second choice made after seeing results); a later
  refit can declare a wider one.
- Rejudged after refitting the budget shares (`calibrate_supply --keep`, which the search held fixed, as said
  beforehand), against version 27: free GDP 43.1 → 28.3 % (−34 %, **11 of 11 better**), household income 26.9 → 22.0,
  consumption 30.7 → 26.4 (10/11), unemployment 27.4 → 26.1 (5/11; worse in Hungary 2.2 → 3.0, Czechia 1.1 → 1.6);
  witnesses fall (Hungary 4.4 → 0.4 %, Czechia 2.4 → 0.2 %). Germany 3.2 → 1.5 %, Hungary 5.3 → 1.7 %, Japan 4.4 → 2.5 %.
- **Cost, and a real one: the rate lever loses its long-run sign in the supply model.** Lever distance to Mésange
  57.3 → 58.0 (+1 %), but +100 bp now gives +0.2 % of GDP after 14 years (−0.3 before, Mésange −3.1) and lower
  unemployment: with the rate effect on investment at 1 instead of 3, the interest paid to residents (already the
  cause in `france.json`) outweighs it. History prefers a weak rate effect; the reference needs a strong one. The
  fix is not to tune it back but the channel itself — lead 3 of the notebook, a cost of capital à la Jorgenson.
- Slider bound measured again: `price_tension` max 0.7 → 0.6 (at 0.7 with import-price sensitivity 1 Spain's
  price-capacity loop diverges under `reel`; 0.6 holds in the eleven cases and three scenarios). Stress test
  132,105 simulations, 0 absurd. Guards restated (France 2005 from 2009 −0.1 to +4.9 %, Germany GDP from 2009 within
  −0.9 / +4.5 % and unemployment within 3.3 points, Sweden mean GDP 4.8 %, Poland's demand over the ceiling 0.1 %).

**Business investment on the real cost of capital, after Mésange: refused (2026-12-01, 14:40; Rodolphe: « next »).**
Block `entreprises_cout_capital` (used by no model; `COST=1 build_backtest.py`, `tools/cost_of_capital_trial.ts`):
target share = 12 % × ((reference real rate + wear and premium) / cost)^elasticity, cost = market rate − felt
inflation (smoothed over two years) + wear and premium. One variant, values posited before the run: elasticity
0.44 (Mésange), wear and premium 0.10, reference real rate 0.02; household investment unchanged.
- **Levers: clearly better.** +100 bp, France 2010 `reel`, GDP at 1 / 2 / 5 years / 14 years: −0.05 / −0.10 /
  −0.08 / +0.21 → **−0.19 / −0.32 / −0.42 / −0.30** (Mésange −0.17 / −0.60 / −1.00 / −3.06): the long-run sign
  comes back and the first year lands on the reference. Lever distance 57.95 → 55.04 (−5 %).
- **History: far beyond the tolerance.** Free GDP 28.3 → 32.0 % (+13 %, 4 of 11 better; Germany 1.5 → 2.6, France
  2010 1.1 → 1.6, Sweden 5.0 → 6.1, US 3.9 → 4.5); household income +10 %, consumption +5 %; unemployment +1 %;
  witnesses up a little (all under 1 % of demand). Condition 2 missed by much, not by a little: refused.
- Why, computed with observed inputs rather than simulated: real rates fell by about 3 points over the period
  (France: 10-year rate 3.1 → 0.1 % for inflation near 1 %), so the cost falls from 0.12 to 0.09 and the formula
  wants an investment share about 13 % higher (12 → 13.6 % of GDP). The eleven histories show no such rise. Second
  verdict of the day, by another road, that history over 2005–2025 does not support a strong rate effect on
  investment; the reference model is estimated on older French data with a premium and tax terms we lack.
- What this leaves: the rate lever's wrong long-run sign does not come from investment alone. Its other half is
  that all interest on public debt held at home is paid into household disposable income (`interest_home`), where
  a third is spent — while most of it goes to banks, insurers and the central bank. That is structure, measurable
  (households' interest received, D41, in the sector accounts), and the next thing to check.

**Observed yields already price the risk: the model's premium switched off when the rate is given, version 29
(demand-led back-tests 14/15) (2026-12-01, 15:00).** Found while checking, before banking stage 1, whether measured
household property income double-counts the model's `interest_home` (answer: barely — the two do not move together;
in 2023 the measured D4 rises while the model's interest, repricing slowly, stays flat). The bigger double count was
elsewhere: under `reel` the base rate is the observed 10-year yield, which already contains whatever premium markets
asked, and `dette.risk_premium` was added on top. Japan: +1.1 to +4.7 points every year, interest bill 12.8 % of GDP
simulated in 2024 against 1.2 % observed, 90 % of it paid to households; Italy +1.4 points at most, France +0.5.
Structural correction (rule point 1): `dette.risk_sensitivity` 0 in `cadre`, `reel` (and `reel_commerce`); the premium
stays for projections. Japan's interest bill now lands on the observed one (1.4 against 1.4 % of GDP in 2021), its
consumption gap falls 3.2 → 1.4 points of GDP and the saving rate 2.4 → 1.0; **its GDP gap rises 2.5 → 5.0 % and
unemployment 1.5 → 3.3 points**: the phantom interest income was holding up Japanese demand (GDP now 5 to 8 % too low
after 2017), an error revealed. The other ten cases are unchanged to a few hundredths. Lever distance 57.97, unchanged.
Tests pass, stress test 0 absurd.

**Holders of the public debt, banking stage 1: built and adopted as structure, version 30 (2026-12-01, 15:45;
Rodolphe validated the stage and the separate central bank, left the scope to Claude: the eleven supply models).**
Block `dette_detenteurs` (assembled by default, `HOLDERS=0` for the old one). Four holders instead of two: households
directly (`debt_households`), the financial sector (`debt_fin`, held by `firms`: banks, insurers and funds are
corporations in the national accounts, so no new sector to balance), the central bank (`debt_cb`, a new sector
`central_bank`) and the rest of the world. Each holder's stock follows its share of the debt, `share × (debt + deficit)`.
The central bank pays with `reserves` (held by the financial sector) and remits all its interest to the state the same
year (`remittance`); the state's deficit now reads `interest_net`. The financial sector finances its titles and
reserves with households' `deposits` and passes `fin_pass` (0.5, posited, a slider) of its interest to them; the rest is
its margin. `interest_home` is now direct plus passed interest; `debt_home` is direct holdings plus deposits, so
household wealth is unchanged at the start. Not represented, said in the block's doc: interest paid on reserves (which
wiped out central-bank profits in 2023–2025), gains and losses on titles.
- **Shares posited, the history not yet fed.** Eurostat's holder table (`gov_10dd_ggd`, `sector2`) has the breakdown
  only from 2020 (France 2024: central bank 21.7 % of GDP, banks 17.8, other financial 12.2, abroad 59.7, households and
  firms directly 1.2). The ECB's GFS series go back further (`GFS.A.N.<country>.W2.S13.S121.C.L.LE.GD.T._Z.XDC_R_GD._T.F.V.N._T`)
  but neither the ECB API nor DBnomics is reachable without Rodolphe's approval, asked and unanswered. So the shares are
  constant: central bank 0.03 (Japan 0.12, US 0.08), financial sector 0.85 of the rest of domestic holdings, foreign
  share as before. The rise of central-bank holdings after 2015 is therefore not in the runs yet.
- Checks: accounts balance in the eleven cases and three scenarios; witnesses no worse. Dashboard against version 29:
  free GDP 30.9 → 31.2 % (+1.1 %, 5/11), unemployment +1.5 %, consumption +0.8 %, household income +6 % (Germany 0.88 →
  1.18, Sweden 3.0 → 3.7, US 2.7 → 3.0 points of GDP). Lever distance to Mésange 57.97 → 57.22. **The rate lever loses its
  wrong long-run sign in the supply model**: +100 bp, GDP after 14 years +0.24 / +0.21 → +0.02 / −0.02 (`reel` /
  `tendances`), unemployment −0.19 → −0.04; Mésange −3.06 stays far, the investment channel being weak (see the
  cost-of-capital trial). `france.json` keeps the old block until it gets the supply blocks. Tests pass (the swapped
  blocks are now six), stress test 0 absurd.

**Holders of the public debt, measured year by year: version 31 (demand-led back-tests 15/16, `france.json` 13)
(2026-12-01, 16:15; Rodolphe added `data-api.ecb.europa.eu` to the allowed domains).** The ECB's API is now reachable
from the shell: `curl "https://data-api.ecb.europa.eu/service/data/GFS/A.N.FR+DE+...W2+W1.S13..C.L.LE.GD.T._Z.XDC_R_GD._T.F.V.N._T?format=csvdata"`
(one call, eight countries, 2003–2025, every holder sector). Kept as read in `data/collected/ecb_gfs_debt_holders.csv`;
`data/collected/debt_holders.json` holds the shares per case, with sources: central bank (S121), financial sector
(S12T other MFIs + S12P other financial institutions, insurers and funds included), non-financial residents (S1U),
abroad (W1). United States from FRED (FDHBFRBN, FDHBFIN over FYGFDPUN, read with WebFetch on `fred.stlouisfed.org/data/<id>.txt`;
the shell cannot reach FRED): federal shares applied to all public debt, and the split of the rest posited 85 / 15.
Japan from Bank of Japan flow-of-funds points quoted by the Ministry of Finance (end 2019, 2024, 2025) and 2012
posited, interpolated between: the weakest of the eleven, flagged in the file.
- **The posited foreign shares were off**, now replaced by the measured start-year share in both families: France 2010
  0.548 (posited 0.50), France 2005 0.515 (0.45), Germany 0.500 (0.40), Italy 0.384 (0.45), Sweden 0.297 (0.35), Spain
  0.475 (0.45), Poland 0.421 (0.30), Czechia 0.269 (0.30), Hungary 0.461 (0.50), US 0.431 (0.25), Japan 0.08 (0.10).
- Under `reel` (and `cadre`), the three shares follow the series year by year: the central bank's share rises from
  1 to 3 % before 2015 to 18 to 24 % in 2020–2024 in the euro cases, Sweden peaks at 18 % then falls to 4 %; Czechia
  stays at 0. So that the foreign share can move, `exterieur_offre` now reads `abroad_purchases` (the titles bought
  by the rest of the world in the year, from the debt block) instead of `deficit × foreign_share`; `dette` gained the
  same notion (identical numbers, hence `france.json` 13).
- Dashboard against version 30: neutral (free GDP 31.21 → 31.21, unemployment +0.3 %, household income +0.4 %);
  the gross interest bill is unchanged by construction. Lever check: +100 bp after 14 years, France 2010 `reel`,
  +0.02 → −0.07 % of GDP (Mésange −3.06), distance 57.22 → 57.11. Tests pass, stress test 0 absurd.

**Public spending on a budget base, not on this year's potential: adopted as structure, version 32 (2026-12-03;
Rodolphe: « si le 3 est léger pourquoi pas le faire avant d'attaquer le 1 »).** In `etat_assiettes`, public spending and
transfers were shares of this year's potential output, so a supply shock (labour force or efficiency +1 %) was spent
at once and acted as a fiscal expansion (lever check, 2026-11-30). They are now shares of `budget_base`: last year's
potential revalued by the expected nominal growth (`activite.growth_expectation`) — a budget is voted ahead, and a
surprise in labour force or productivity enters spending only the next year. Conditions written before: accounts
balance and witnesses hold, history within 5 %, supply shocks closer to Mésange.
- First variant (a base growing only with expected growth, never re-anchored): history +69 % on free GDP. Second
  variant (the lagged base above, declared before its run): +7 %. **Both figures were the calibration's fault, not the
  variants'**: `calibrate_supply.ts` divided observed spending by simulated potential to set the yearly shares. It now
  divides by `etat.budget_base` when the model has one, and fits the framed scenario `cadre` on its own base too (it
  used to keep the generator's shares, which are relative to observed potential: framed GDP had drifted 0.2 to 0.5 %
  off). With the tool fixed, the lagged variant leaves every history and the framed scenario identical (the budget is
  given under `reel` and `cadre`); the first variant was not rejudged, since a base that never meets the economy again
  drifts away from it in long projections.
- Lever check, France 2010 `reel`: labour force +1 %, GDP the first year +0.37 → **+0.13** (Mésange +0.04) and
  **unemployment now rises** at two years (−0.40 → +0.42; Mésange +0.66); efficiency the same. Lever distance 57.11 →
  56.07. Public spending +1 pt still never fades in the long run (+1.31 % after 14 years against +0.16): that needs
  prices and wages that react, not a budget rule. Tests pass, stress test 0 absurd (817 flags against 780).

**`france.json` on the supply blocks, version 14; central-bank remittance no longer counted twice, supply back-tests
version 33 (2026-12-03; Rodolphe left the order to Claude).** Structure, rule point 1.
- `build_backtest.py france 2025` now runs a projection mode (`PROJ`, start 2025, no later data): trends are the posited
  hypotheses of the first France model; expected nominal growth starts at 2025's own (1.9 %, the five-year mean would start
  from the 2020 trough); the 2025 saving rate stays posited at 18.3 % (Insee's series read stops in 2024); households'
  dwellings, measured only to 2011, are carried forward with the model's own rule (wear 2 %, household investment, GDP
  prices: 4,920 bn); benefits 40 bn and net foreign position −850 bn as before, foreign share of debt measured (0.54).
  `activite.trend_given` is 1 and the domestic price trend a hypothesis slider. Scenarios mapped onto the new levers:
  "Recettes +2 points" becomes +2 points of GDP of income tax, the spending cuts act on the share of the budget base.
- **Double count found and removed:** observed "other revenue" includes what the central bank hands back to the state,
  and the holders block pays that as a flow of its own (`dette.remittance`, all its interest). The residual is now net of
  it (the start-of-year central-bank share × interest), in the eleven back-tests too. France 2025: 10.7 bn. Dashboard
  against version 32: neutral (free GDP 31.21 → 31.19, unemployment 28.44 → 28.43, household income −0.6 %).
- France 2025 lands on the accounts (deficit 151.7 against 152.5, revenue with remittance 52.2 % of GDP, growth 0.9 %).
  Unchanged policy to 2050: growth about 1 %, inflation 1.65–1.7 %, unemployment 7.7 → 8.8 %, saving rate 18.3 → 21.4 %,
  debt 116 → 217 % of GDP, interest 9.7 % of GDP. 2026 growth dips to 0.3 % (expectations start at 2025's slow growth).
- Lever check, France from 2026 (distance to Mésange 22.0 → 17.6, with one more shock counted, contributions): labour force
  +1 % now raises unemployment (+0.44 at two years; Mésange +0.66; was −0.40) and gives +0.12 the first year (was +1.26);
  the rate shock keeps a wrong long-run sign but small (+0.83 → +0.11 in 2050, Mésange −3.06) and is weaker in the short run
  (−0.32 → −0.05 the first year, Mésange −0.17); income tax now acts in the first year (0 → +0.21, Mésange +0.41);
  public spending never fades, worse than before (+1.11 → +1.51 after 24 years, Mésange +0.16).
- Slider bounds measured over 25 years: foreign prices −2 to +5 % a year (above 6 % with import-price sensitivity 1 the
  price-import loop diverges), foreign share of debt at most 0.8 (with import share 0.4 consumption turns negative).
  Stress test, every model: 148,497 simulations, 0 absurd. Tests changed: flows 9 → 16, outputs bound 30 → 50, the
  witness woken in France is now `exterieur.demande_butee` (the ceiling keeps employment within the labour force).

**Bank credit to households, measured before any design: the data do not license it (2026-12-03, 09:30; Rodolphe:
« ok » to measuring first).** `tools/credit_measure.ts`: credit impulse (Biggs, Mayer and Pick 2010: the change in new
household credit over GDP, from the OECD loans in `household_balance.json`) and the credit flow itself, against the
own errors of consumption and household investment in the framed scenario (formula with observed inputs minus
observed, points of GDP), 202 case-years. If the model lacked a credit channel, its error should be positive when the
impulse is negative. Correlation with the summed error: impulse +0.04, flow +0.13 — nil, and of the wrong sign; per
case from −0.13 to +0.37, the US +0.28 and Spain +0.37 (the two 2008 failures, wrong sign). The worst impulses (US 2008
−6.6 points of GDP, Spain 2008 −5.6, Hungary 2009 −8.0) come with own errors of +1.2, −1.9 and +3.2. A common slope
cuts the mean absolute error 2.74 → 2.22 in sample, almost all of it the intercept, not the credit term.
- Where the 2008 gap of the free runs comes from, by freeing one given notion at a time (mean GDP gap 2009–2013):
  US framed 0.0, consumption freed alone +3.1 %, business investment +2.0, household investment +1.0, inflation +0.4,
  all free +8.3; Spain 2.2 / 1.6 / 1.0 / 1.4, all free 4.8. No single culprit: several formulas err a little in the
  same direction and the demand–income loop compounds them, which a one-year own error does not show.
- Nothing built. Stage 2 as a behaviour (credit driving spending) is not supported by these eleven cases; the
  household debt stock as structure (its interest burden) is already in the measured distributed share.

**Forecast test: built, first measurement (2026-12-07; Rodolphe: « la priorité est de faire progresser nos modèles
vers des prédictions réalistes »).** The back-tests feed the model what actually happened (prices, world demand, the
voted budget, labour force…): they measure coherence given the context, not forecasting. `tools/forecast_test.ts`
(`cd engine && node ../tools/forecast_test.ts`, `CASES=…` for a subset; protocol written at the top before the first
run) starts each supply model at a year O framed by the facts (`cadre` up to O, given notions lose their points after O),
then frees everything with only the conditions known at O: growth rates (labour force, world demand, foreign prices,
productivity) at their mean over O−5..O−1, the domestic price trend at its centred value dated O−3 (the five rises
known at O), every level (budget shares, tax rates, rate, measured shares) held at O, no lockdown after O. Pairs (O, O+h),
h = 1…4, without 2020–2021 in the window: 464 pairs over the eleven cases (not independent: windows overlap).
References: the naive rule (nominal GDP at its past mean growth, unemployment unchanged) and the same model given the
real conditions after O. Added after the first pass, decided before running it: variants **re-anchored at O** (each
behavioural formula multiplied by its mean observed/formula ratio over O−2..O; the price rise shifted by its mean gap)
— the first pass showed a jump at O+1 even with real conditions, because the formulas' constants were set on 2005 or
2010 and have drifted since (France 2010, 2014: consumption formula +2.4 %, household investment +5 %, employment +1 %);
re-anchoring is what forecasters do with add-factors and what the generator does for `france.json` on 2025. Also: the
GDP gap split into price level and volume, and a decomposition giving back one family of conditions at a time.
Mean absolute gaps by horizon h = 1 / 2 / 3 / 4 (nominal GDP %, then unemployment points):
- Naive rule: 2.09 / 3.73 / 5.60 / 7.85 and **0.72 / 1.34 / 1.97 / 2.68**.
- Forecast, not re-anchored: 2.60 / 3.96 / 5.42 / 7.10 and 1.69 / 2.31 / 2.56 / 2.77 (biases +1.8 to +4.0 % and −0.9 to
  −2.1 points: too much activity). Better than the naive rule on 229 of 464 pairs for GDP, 146 for unemployment.
- **Forecast re-anchored at O: 2.02 / 3.57 / 5.05 / 6.57 and 1.08 / 1.70 / 2.22 / 2.82**; better than naive on 271/464
  (GDP) and 205/464 (unemployment). Per case, h ≤ 3: worse than naive in both French cases, Germany, Sweden, Poland and
  Hungary; better in Italy, Spain, Czechia and Japan; even in the US.
- Re-anchored with the real conditions: 1.45 / 1.93 / 2.28 / 2.89 and 0.99 / 1.52 / 2.03 / 2.48.
- Price level (re-anchored forecast; h = 1 is zero by construction, the rise of O being given): 1.4 / 2.5 / 3.1 %;
  volume 2.0 / 2.9 / 3.8 / 5.1 %. Re-anchoring the price rise adds noise (not re-anchored: 1.0 / 1.9 / 2.6 %).
- Decomposition (re-anchored, GDP at h = 4, all guessed 6.57, all real 2.89): prices 6.07, world demand 6.00, budget
  5.92, labour force 6.17, rate 6.57 (no effect), measured shares 6.66 (worse: holding them at O offsets other errors).
  No single family carries the cost; the gains do not add up (interactions).
- Productivity guessed from the past or taken from the whole period (hindsight): no difference (6.57 against 6.89 not
  re-anchored, unemployment slightly better with the guess). The lead was wrong.
Reading: about half of the forecast error at two to four years is the cost of guessing the environment, spread over
prices, world demand, budget and labour force; the other half is the model's own. **Unemployment is the weak point**:
even knowing every condition, the model misses it by 1.0 point at one year where "unchanged" misses by 0.7. The
first-year GDP error with everything known (1.45 %) passes to employment at speed 0.7. Not compared yet: the forecasts
institutions published at the time (European Commission). Nothing in the models changed; no version bumped.

**Unemployment, measured before any build (2026-12-07; Rodolphe: « ok »). Nothing adopted; a decision put to him.**
`tools/unemployment_measure.ts` (protocol at the top; `SPEED=…` replays part B and the free back-tests with another
`activite.employment_speed`, a reading only). `lever_responses.ts` now takes `OVERRIDES='{"param": value}'`.
- **Data** (eleven cases, 2005–2025 without 2020–2022, 186 case-years): employment growth on real GDP growth, slope
  0.41 the same year, 0.34 + 0.19 with last year's; per case from 0.17 (Japan), 0.18 (Czechia), 0.21 (Germany), 0.31
  (France) to 0.88 (US) and 1.24 (Spain). **The labour force does not react** (0.03 pooled): keeping it given is right.
  The model closes 0.7 of the gap to needed employment each year, then all of it.
- **Forecast setting** (re-anchored at O, real conditions): unemployment gap at h = 1…4, all free 0.99 / 1.52 / 2.03 /
  2.48 points; **employment alone free (output observed) 0.82 / 1.13 / 1.42 / 1.79** — the employment formula alone,
  given the true output, already misses unemployment by more than "unchanged" (0.72) at one year. Effective
  transmission of the volume GDP error to employment in the free runs: 0.51 / 0.68 / 0.78 / 0.80.
- **Speed scan** (exploratory, not a choice): 0.7 / 0.5 / 0.35 / 0.2 give all free 0.99 / 0.84 / 0.77 / 0.73 at h = 1,
  2.48 / 2.50 / 2.61 / 2.86 at h = 4, with a bias growing at h = 4 (+0.05 / +0.32 / +0.60 / +1.00; employment alone
  +0.45 / +0.70 / +0.94 / +1.23): a slower response uncovers a drift of needed employment over several years (the
  model's usual productivity rises too fast on these windows), which the fast catch-up was hiding. Free back-tests,
  summed: GDP 31.19 / 31.28 / 31.40 / 31.67 %, unemployment 28.43 / 28.49 / 28.87 / 30.14 points.
- **Lever check at 0.35**: GDP responses unchanged; unemployment at two years moves away from Mésange for most shocks
  (income tax −0.39 → −0.23 against −0.45, VAT +0.22 → +0.13 against +0.49, world demand −0.21 → −0.13 against −0.19),
  equal distance for spending (−0.76 → −0.47 against −0.61), closer only for efficiency. Our GDP responses to taxes
  being weaker than Mésange's, a slower employment shrinks unemployment responses further.
- Reading: two problems, not one — a first-year response too strong (data and Mésange about 0.35 a year; the refit of
  2026-12-01 put 0.7 at the edge of its grid, judged on free runs from the start year), and a drift of needed employment
  over several years. Choosing a value is case 2 of the rule (cross-validation, mechanical criterion); the criterion
  itself is the decision put to Rodolphe: whether the forecast test enters it beside the free back-tests.

**Forecast test in the refit criterion; employment refitted, version 34 (`france.json` 15) (2026-12-07; Rodolphe:
« essayons ta proposition »).** Decided: refits are now judged on history and forecast together, at equal weight.
`tools/refit_employment_cv.ts` carries the protocol, written before any run: the two settings of the employment
formula, `employment_speed` 0.2 / 0.3 / 0.4 / 0.5 / 0.6 / 0.7 / 0.85 × `productivity_drift` 0.05 / 0.1 / 0.2 / 0.4 (28
combinations, current 0.7 / 0.1 included); criterion per case = free back-test GDP (%) + unemployment (points) under
`reel` + forecast GDP (%) + unemployment (points), re-anchored at O with conditions known at O, recomputing the
re-anchoring factors for each combination; leave-one-out; adopt if the held-out sum falls and at least six cases
improve.
- **Verdict: adopt.** Held-out sum 121.62 → 118.62 (−2.5 %), 8 of 11 better (worse: Germany 6.60 → 6.73, Poland 16.25 →
  16.78, Czechia 10.27 → 10.42); 10 folds of 11 pick **speed 0.4, revision 0.05** (Poland's fold picks 0.3). The revision
  sits at the edge of the grid; the grid was not widened afterwards. The gain is all in one term: forecast unemployment
  19.60 → 15.83 (11 of 11 better); free back-test GDP 31.19 → 31.26, unemployment 28.43 → 28.49, forecast GDP 42.40 →
  42.56. My reading of the drift was half wrong: a slower revision helps, a faster one does not (the best of each row is
  at 0.05).
- Applied in `build_backtest.py`, chain rerun (generator for the eleven cases and `france 2025`, then `calibrate_supply.ts
  --keep --write` for each supply model); demand-led back-tests unchanged. Dashboard against version 33, free runs: GDP
  +0.1 %, unemployment +0.2 % (6/11 better; Germany 1.07 → 1.44, Poland 4.52 → 5.27 worse; France 2010 1.70 → 1.46,
  Japan 3.40 → 3.08 better), consumption +0.7 %, witnesses unchanged.
- **Forecast test** (re-anchored, conditions known at O), unemployment at h = 1…4: 1.08 / 1.70 / 2.22 / 2.82 → **0.80 /
  1.36 / 1.82 / 2.40 points** (naive 0.72 / 1.34 / 1.97 / 2.68): level with "unchanged" at one and two years, better at
  three and four; pairs better than naive 205 → 256 of 464. GDP unchanged (2.02 / 3.59 / 5.07 / 6.59).
- Lever check: GDP responses unchanged; unemployment at two years smaller, as with 0.35 (spending −0.72 → −0.51 against
  Mésange −0.61, income tax −0.35 → −0.22 against −0.45, VAT +0.19 → +0.12 against +0.49, world demand −0.24 → −0.17
  against −0.19). `france.json` unchanged policy: unemployment 0.1 point lower from 2027 (8.7 % in 2050), GDP identical.
- Stress test, the twelve supply models and `france.json`, every pair: 117,612 simulations, 0 absurd; flags 22,218 →
  22,290 against version 33 on the same models (the 817 recorded on 2026-12-03 was not this count). All models: 148,924
  simulations, 0 absurd. Tests: the guard on the inscribed values restated; 57 pass.

**Which formula makes the model's own error at a few years: measured (2026-12-08; Rodolphe: « cet exercice semble
intéressant »).** Rodolphe set the target the day before: the model's capacity to reproduce measured history, not to
guess its environment. Reference measure from now on: the forecast test **with the real conditions, re-anchored at O**
(GDP 1.45 / 1.94 / 2.28 / 2.87 %, unemployment 0.79 / 1.37 / 1.93 / 2.52 points at h = 1…4). The Commission's published
forecasts, proposed as the next step, were dropped: they would improve the guess of the environment, not the model.
`tools/forecast_decomposition.ts` (protocol at the top): in that setting, one behavioural notion at a time stays given
after O while the others are free, and the reverse (only one free). Mean absolute gaps at h = 1 / 2 / 3 / 4:
- Nominal GDP (%), all free 1.45 / 1.94 / 2.28 / 2.87; with **business investment given 0.94 / 1.16 / 1.41 / 1.56**
  (−46 % at four years), **consumption given 1.07 / 1.33 / 1.47 / 1.80** (−37 %), household investment 1.27 / 1.65 /
  1.95 / 2.51, price rise 1.45 / 1.81 / 1.96 / 2.46, employment and the rate paid on debt no gain. Alone (the others
  right): business investment 0.89 / 1.04 / 1.08 / 1.41, consumption 0.71 / 0.87 / 1.00 / 1.01, household investment
  0.53 / 0.65 / 0.76 / 0.84; their sum exceeds the all-free error, so they partly offset. Floor with everything given:
  0.15 to 0.23 % (the import formula).
- Volume: the price formula alone leaves nominal GDP within 0.6 % but the volume 1.36 / 2.08 / 2.66 % off at two to four
  years — the price-level drift, even with the trend given (the re-anchoring shift on the price rise adds noise, as
  measured on 2026-12-07).
- Unemployment (points), all free 0.79 / 1.37 / 1.93 / 2.52; **the employment formula alone, output exact, 0.60 / 0.99 /
  1.42 / 1.95**: three quarters of the error is the employment formula's own drift, not the GDP error it transmits.
  Business investment given 0.67 / 1.08 / 1.48 / 1.88, consumption 0.70 / 1.19 / 1.67 / 2.12.
- Per case (h = 1…4, GDP % / unemployment points): Spain worst (3.7 / 3.3; consumption given 1.8), the US 2.4 / 2.3
  (consumption given 1.3); business investment weighs most in Italy (1.8 → 0.8), Poland (2.1 → 0.8), Hungary (1.7 → 0.7).
Reading: the order of work is business investment, then consumption for GDP, and the employment formula's multi-year
drift for unemployment. Nothing in the models changed.

**Business investment, diagnosed on four-year windows: a share that is not what it says; refit refused twice (2026-12-08;
Rodolphe: « ok vas y »).** Nothing in the models changed.
- `tools/business_investment_diag.ts`. (A) Framed scenario: observed business investment share against the formula's
  target, by case — the common 12 % fits six cases within 1.1 points but not Sweden (16.0 % observed), Czechia (16.5),
  Hungary (16.1), Japan (17.9) or Spain (13.9); the target follows the observed three-year movements weakly (correlation
  −0.23 to 0.61). (B) Reference setting, business investment alone free: 9.3 / 11.2 / 11.4 / 13.6 % of observed at
  h = 1…4 (bias +3.2 → −4.1); **holding the share of year O beats the formula in all eleven cases** (7.5 / 8.8 / 8.8 /
  10.2 %; the mean share of O−2..O 7.9 / 8.1 / 8.8 / 10.5). (C) Pooled deviations of the observed share from each case's
  mean: rate minus felt growth −0.32 (the formula's sign), felt growth alone +0.20, the surplus share 0.02, public
  investment 0.02 — the Polish public-investment hypothesis of 2026-11-29 is refuted.
- `tools/refit_investment_cv.ts`, protocol written before the run: `share_return` = `household_return` 0 / 0.05 / 0.1 /
  0.25 / 0.5 × `gap_effect` = `household_rate_effect` 0 / 1 / 3, criterion and rule of the 2026-12-07 refit.
  **Not adopted**, three readings, all in favour of the current fast return (0.5): with the forecast on guessed
  conditions (as first written: held-out sum 118.1 → 120.5, 3/11); with the forecast on real conditions (the reference
  measure, switched after the first pass and said so in the file: 97.9 → 99.4, 3/11); without re-anchoring (`RECAL=0`:
  106.7 → 108.5). No return at all is far worse everywhere (criterion 128.5 against 97.9; free back-test GDP 49.7 against
  31.2 %).
- **Why the full model needs the fast return, found and measured:** firms invest a share of *expected* output, but the
  share they carry to the next year (`investment_share` stock, delta `business_investment / output − share`) is measured
  on *realised* output. Each year's expectation error (expected / realised output, 2.21 % mean absolute in the framed
  runs, eleven cases) is written into the share and accumulates: with no return, the business-investment formula alone
  misses by 19.4 % at four years (bias −9.9) where the held share misses by 10.2. The fast pull toward 12 % mostly mends
  this. Next design candidate (one variant, rule point 2): carry the decided share of expected output, so that a slow
  return means a persistent decision.
- **Re-anchoring artefact, checked:** a multiplicative add-factor on a formula that restarts from its own last value
  compounds. `RECAL=0` in `forecast_decomposition.ts`: business investment alone 1.03 / 1.36 / 1.59 / 1.79 % without
  re-anchoring against 0.89 / 1.04 / 1.08 / 1.41 with it, so at the current settings it helps; employment alone 0.79 /
  1.25 / 1.60 / 1.97 points without against 0.60 / 0.99 / 1.42 / 1.95 with — its multi-year drift is the formula's, not
  the factor's. Without re-anchoring the ranking changes: **consumption is then the largest error** (all free 2.22 /
  2.50 / 2.64 / 2.80 % GDP, consumption given 1.10 / 1.25 / 1.39 / 1.58), its constants having drifted since the start year.

**Decided share measured on expected output: adopted as a correction, version 35 (`france.json` 16) (2026-12-08;
Rodolphe: « vas y »).** The fix found the same morning. `entreprises_partage_logement` gained `share_basis` (0 by
default, the old writing; the generator sets 1, `BASIS=0` for the old assembly): the stock `investment_share` now
carries `business_investment / expected_output`, the share firms decided, instead of the share seen afterwards on
realised output. One variant, nothing refitted, conditions written before: accounts balance, no witness wakes, history
and the reference forecast no worse than 5 %. Met.
- Business investment freed alone over the whole run (framed scenario): summed 27.79 → 27.01 points of GDP, 9 of 11
  better (worse: France 2010 0.89 → 0.92, Poland 2.95 → 3.04; the guard of 11-29 on France 2010 raised to 0.95, said in
  the test). On four-year windows (`business_investment_diag.ts`, investment alone): 9.3 / 11.2 / 11.4 / 13.6 → 8.8 /
  10.6 / 10.6 / 12.6 % of observed; holding the share of O still does better (7.5 / 8.8 / 8.8 / 10.2).
- Free back-tests against version 34: GDP 31.24 → 31.10 % (5/11), unemployment 28.49 → 28.19 (5/11), household income
  and consumption flat; witnesses a few thousandths higher where already awake (Poland's demand over the ceiling 0.1 →
  0.5 %, Hungary 0.6 → 0.9 %). Spain's guard restated (2.6 to 5.9 % too high in 2010–2013).
- Reference forecast (real conditions, re-anchored), h = 1…4: GDP 1.45 / 1.94 / 2.28 / 2.87 → **1.43 / 1.93 / 2.22 /
  2.72 %**, unemployment 0.79 / 1.37 / 1.93 / 2.52 → 0.78 / 1.37 / 1.90 / 2.48 points; business investment alone free
  0.89 / 1.04 / 1.08 / 1.41 → 0.90 / 1.04 / 1.03 / 1.32. Forecast on known conditions: GDP 2.00 / 3.60 / 5.10 / 6.55,
  unemployment 0.80 / 1.37 / 1.80 / 2.38. Lever responses barely move. Stress test, every model and pair: 152,308
  simulations, 0 absurd.
- **Slower return, refitted again under the new writing: refused.** `SHARE_BASIS=1 node ../tools/refit_investment_cv.ts`
  (same grid and rule as the morning): every fold keeps the return 0.5 and moves the rate effect to 0; held-out sum
  96.82 → 99.22, 4 of 11 better. Without re-anchoring (`RECAL=0`): return 0.25, effect 0, 7 of 11 better but held-out
  sum +4.1 %. No return at all improves under the new writing (criterion 124.6 against 128.5) but stays far behind. The
  fast pull toward 12 % was not only mending the accounting: the target itself carries information the held share
  lacks over a run of twenty years, while over four years the held share wins. Settings unchanged.

**Consumption, diagnosed on four-year windows: the function is not the problem, the income it reads is (2026-12-08;
Rodolphe: « ok »).** `tools/consumption_diag.ts` (protocol at the top, two lines added after the first pass and said so).
Nothing in the models changed.
- (A) Own error in the framed scenario, % of observed consumption: 1.8 to 3.4 in ten cases, biased upward (France 2010
  +2.3, Germany +2.7, US +2.9), persistent (year-to-year correlation 0.4 to 0.9 in eight cases); Sweden +16 % (the
  start-year saving rate of 5 %). (C) It follows nothing the model knows: change in unemployment 0.26, income surprise
  −0.18, inflation 0.09, real rate 0.00, model wealth / income 0.03 (193 case-years).
- (B) Reference setting, consumption alone free, re-anchored at O, h = 1…4: 1.53 / 1.92 / 2.20 / 2.28 %. Holding the
  saving rate of year O on the **observed** disposable income does far better (1.10 / 1.40 / 1.62 / 1.62), but on the
  **model's** disposable income it does no better than the formula (1.58 / 1.99 / 2.21 / 2.54). The model's disposable
  income, with everything else given, is 2.2 to 2.4 % off the income deduced from observations (bias +1.7 to +2.1).
  Without re-anchoring the formula misses by 4.0 to 4.7 % (bias +2.5 to +3.3).
- **Consumption proportional to income (no wealth term, `NOWEALTH=1`), measured on version 35: refused again.** History
  far beyond the 5 % (free GDP 31.1 → 36.5 %, consumption +35 %, 0 of 11 better, witnesses up), and the reference
  forecast worse too (GDP 1.43 / 1.93 / 2.22 / 2.72 → 1.52 / 2.07 / 2.46 / 2.97 %; consumption alone 1.66 / 2.18 / 2.61
  / 2.89). Models restored to version 35.
- Reading: given the same income, no simple consumption rule beats the present one at a few years. What is left is
  upstream: the movement of the household disposable income the model computes (wages, distributed surplus, transfers,
  interest, taxes). The next diagnostic is that income, component by component, in the same setting.

**Household disposable income, decomposed on four-year windows: the error sits in what the state hands over and takes
beyond taxes (2026-12-08; Rodolphe: « ok »).** `tools/income_diag.ts` (protocol at the top; one line added after the
first pass, said so). Framed scenario, so every share and rate follows the accounts; the error is the movement of
disposable income over h years against the income deduced from observations, split exactly into items (Δitem / income
of O, model minus observed). Nothing in the models changed.
- Disposable income: 0.81 / 1.23 / 1.42 / 1.43 % at h = 1…4 (bias −0.1 to −0.3) — about the gap found in the
  consumption diagnostic between holding the saving rate on observed and on model income.
- Items at h = 4, mean absolute (bias): wages 0.39 (−0.21), property and entrepreneurial income (model: distributed
  surplus + interest received; observed B2A3G + D4 net) 0.66 (+0.38), taxes and contributions 0.25 (+0.12), and
  **transfers minus the "other revenue" the model makes households pay 1.47 (−0.34)** — as large as the whole error.
  Separately the two lines are larger still and offset: other revenue 1.24 (−0.98), transfers 1.23 (+0.64). Hungary
  is worst (3.45, bias −2.0), then Czechia 2.16, Poland 1.82, Japan 1.58, Spain 1.53; France 1.0 to 1.2.
- Why it is structural, not behavioural: the model sends households all public spending other than purchases and
  interest (`etat.transfers`, capital transfers included) and charges them all "other revenue" (sales, property income
  of the state, capital taxes: about 6 % of GDP in France), while the observed transfers line here is a residual. What
  the accounts measure directly — social benefits received by households (D62), other current transfers (D7), capital
  transfers — is not collected yet. That is the next step to propose: collect them and route to households only what
  they receive and pay (level 2, rule point 1).

Not yet examined among the start anchors: the consumed share (Sweden).
Then: the import channel of the price formula (pass-through spread over
several years, or smaller for ordinary swings than for the 2022 shock; persistence after a
surge — wages catching up), bar on the price level itself; then the saving drift again, which
should stop hurting once volume is right; the demographic lead above (needs an age series for both countries, and for France
to 2050 if `france.json` is to use it); a saving rate that rises with something the model knows (interest rates, the
real income shock of 2022, or a drift the model must explain), bar on the saving-rate gap
itself; German unemployment on the floor from 2015 (prices or productivity measure);
French employment after 2021; France 2005's missed 2007-2008 boom.

Open questions to raise when relevant: back-testing the France model from 2005 or 2010;
which licence; whether shared scarce resources (time, tax liability, budget) need an arbiter
in the backbone before two mechanisms are grafted side by side.
