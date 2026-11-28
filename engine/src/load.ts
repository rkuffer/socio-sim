/**
 * Lecture d'un modèle depuis le disque. Un modèle fait de modules cite ses blocs
 * par un chemin relatif à son propre dossier (`"use": "blocks/france/menages"`) ;
 * on les lit, puis on aplatit l'assemblage.
 */
import { readFileSync } from "node:fs";
import type { ModelSpec } from "./engine.ts";
import { type BlockSpec, flatten } from "./modules.ts";

export function loadModel(path: string | URL): ModelSpec {
  const url = path instanceof URL ? path : new URL(path, `file://${process.cwd()}/`);
  const spec = JSON.parse(readFileSync(url, "utf8")) as ModelSpec;
  const library: Record<string, BlockSpec> = {};
  for (const { use } of Object.values(spec.modules ?? {}))
    library[use] ??= JSON.parse(readFileSync(new URL(`${use}.json`, url), "utf8")) as BlockSpec;
  return flatten(spec, library);
}
