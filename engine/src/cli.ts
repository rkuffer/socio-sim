/**
 * Run a model file from the command line.
 *
 *   node src/cli.ts <model.json> [--scenario name] [--set param=value ...]
 *                   [--steps n] [--show a,b,c] [--out result.json] [--graph]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { compileModel, type EventSpec, type ModelSpec } from "./engine.ts";

const args = process.argv.slice(2);
const file = args.shift();
if (!file) {
  console.error("usage: cli.ts <model.json> [--scenario name] [--set p=v] [--steps n] [--show a,b] [--out file] [--graph]");
  process.exit(2);
}

const spec = JSON.parse(readFileSync(file, "utf8")) as ModelSpec;
const model = compileModel(spec);

let steps = spec.view?.steps ?? 120;
let scenarios: string[] = [];
let show: string[] | undefined;
let out: string | undefined;
const sets: Record<string, number> = {};

while (args.length) {
  const flag = args.shift()!;
  if (flag === "--graph") {
    const { nodes, edges } = model.graph();
    console.log(JSON.stringify({ nodes, edges }, null, 2));
    process.exit(0);
  }
  const value = args.shift();
  if (value === undefined) throw new Error(`${flag} needs a value`);
  if (flag === "--steps") steps = Number(value);
  else if (flag === "--scenario") scenarios.push(value);
  else if (flag === "--show") show = value.split(",");
  else if (flag === "--out") out = value;
  else if (flag === "--set") {
    const [name, raw] = value.split("=");
    sets[name!] = Number(raw);
  } else throw new Error(`Unknown option ${flag}`);
}

if (scenarios.length === 0) scenarios = Object.keys(spec.scenarios ?? {});
const cases: [string, Record<string, number>, EventSpec[]][] = scenarios.length
  ? scenarios.map((name) => {
      const scenario = spec.scenarios?.[name];
      if (!scenario) throw new Error(`Unknown scenario "${name}"`);
      return [name, { ...scenario.overrides, ...sets }, scenario.events ?? []];
    })
  : [["run", sets, []]];

const columns = show ?? Object.keys(spec.stocks);
const results: Record<string, Record<string, number[]>> = {};

console.log(`${spec.name}: ${model.order.length} variables, ${Object.keys(spec.stocks).length} stocks, ` +
  `sectors ${model.sectors.join(", ")} — ${steps} steps`);
console.log(["final values".padEnd(16), ...columns.map((c) => c.padStart(18))].join(""));
for (const [name, overrides, events] of cases) {
  const { series } = model.run({ steps, overrides, events });
  results[name] = Object.fromEntries(Object.entries(series).map(([k, v]) => [k, [...v]]));
  console.log([name.padEnd(16), ...columns.map((c) => {
    const s = series[c];
    if (!s) throw new Error(`Unknown series "${c}"`);
    return s[steps - 1]!.toFixed(3).padStart(18);
  })].join(""));
}

if (out) {
  writeFileSync(out, JSON.stringify(results));
  console.log(`wrote ${out}`);
}
