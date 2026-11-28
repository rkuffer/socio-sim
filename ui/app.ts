/**
 * Atelier des communs — interface du modèle.
 *
 * Le graphe est déduit des formules : un lien existe quand une formule lit un
 * nom. Modifier une formule recâble donc le graphe. Chaque changement relance
 * la simulation complète.
 */
import {
  compileModel,
  type CompiledModel,
  type GraphEdge,
  type GraphNode,
  type ModelSpec,
  type RunResult,
  type Status,
} from "../engine/src/engine.ts";
import commonsJson from "../models/commons.json";
import decilesJson from "../models/commons_deciles.json";
import epargneJson from "../models/epargne.json";
import franceJson from "../models/france.json";
import retraitesJson from "../models/retraites.json";
import villageJson from "../models/village.json";

/** Les modèles proposés, du plus simple au plus riche. L'interface ne sait rien de leur sujet. */
const MODELS: Record<string, ModelSpec> = {
  epargne: epargneJson as unknown as ModelSpec,
  village: villageJson as unknown as ModelSpec,
  retraites: retraitesJson as unknown as ModelSpec,
  commons: commonsJson as unknown as ModelSpec,
  commons_deciles: decilesJson as unknown as ModelSpec,
  france: franceJson as unknown as ModelSpec,
};
let modelKey = "commons";
let ORIGINAL = MODELS[modelKey]!;
let STEPS = ORIGINAL.view?.steps ?? 120;
/** Nombre de pas par an, pour graduer le temps en années. */
let STEPS_PER_YEAR = ORIGINAL.view?.steps_per_year ?? 1;
const totalYears = () => STEPS / STEPS_PER_YEAR;
/** Nom d'un pas de temps : l'année civile si le modèle en déclare une de départ, sinon « an 3 ». */
function timeLabel(t: number): string {
  const start = ORIGINAL.view?.start_year;
  return start !== undefined ? String(start + Math.floor(t / STEPS_PER_YEAR)) : `an ${fmt(t / STEPS_PER_YEAR)}`;
}
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

const STATUS_LABEL: Record<Status, string> = {
  policy: "Levier",
  hypothesis: "Hypothèse",
  calibrated: "Calibrable",
  accounting: "Comptable",
};
const KIND_LABEL = { param: "Paramètre", var: "Variable", stock: "Stock" } as const;

// ---------------------------------------------------------------- état

let spec = clone(ORIGINAL);
let model: CompiledModel;
let result: RunResult;
let graph: { nodes: GraphNode[]; edges: GraphEdge[] };
let runError: string | null = null;
let activeScenario: string | null = null;
let selected: string | null = "credit_rate";
let hovered: string | null = null;
let pinned: string[] = [];
const positions = new Map<string, { x: number; y: number }>();
const view = { x: 0, y: 0, k: 1 };
/** Carte de sensibilité : deux paramètres balayés, un indicateur observé en fin de simulation. */
const sweep = { x: "", y: "", z: "" };

/** Référence fixe : le modèle choisi, avec ses réglages d'origine. */
let reference = compileModel(clone(ORIGINAL)).run({ steps: STEPS });

/** Tournures qui dépendent du pas de temps du modèle. */
function timeWords() {
  const unit = spec.time_unit;
  if (unit === "trimestre") return { each: "Chaque trimestre", index: "le numéro du trimestre", per: "par trimestre" };
  if (unit === "an") return { each: "Chaque année", index: "le numéro de l'année", per: "par an" };
  return { each: "À chaque pas", index: "le numéro du pas", per: "par pas" };
}

// ---------------------------------------------------------------- outils DOM

type Child = Node | string | null | undefined | false;
type Attrs = Record<string, unknown>;

function setAttrs(node: Element, attrs: Attrs) {
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false || value === null) continue;
    if (key.startsWith("on") && typeof value === "function")
      node.addEventListener(key.slice(2), value as EventListener);
    else if (key === "value") (node as HTMLInputElement).value = String(value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
}
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Child[]) {
  const node = document.createElement(tag);
  setAttrs(node, attrs);
  for (const k of kids) if (k) node.append(k);
  return node;
}
function svg(tag: string, attrs: Attrs = {}, ...kids: Child[]) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  setAttrs(node, attrs);
  for (const k of kids) if (k) node.append(k);
  return node;
}
const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

function fmt(v: number): string {
  if (!Number.isFinite(v)) return "—";
  if (Math.abs(v) < 1e-9) v = 0; // évite d'afficher « -0 »
  const a = Math.abs(v);
  const digits = a >= 1000 ? 0 : a >= 100 ? 1 : a >= 10 ? 2 : 3;
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits }).format(v);
}
const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

// ---------------------------------------------------------------- modèle

function entry(id: string) {
  return spec.params[id] ?? spec.vars[id] ?? spec.stocks[id];
}
const labelOf = (id: string) => entry(id)?.label || id;
const nodeOf = (id: string) => graph.nodes.find((n) => n.id === id);

/** Compile et simule `candidate`. L'adopte si tout passe, sinon renvoie l'erreur. */
function adopt(candidate: ModelSpec): string | null {
  try {
    const compiled = compileModel(candidate);
    const run = compiled.run({ steps: STEPS });
    spec = candidate;
    model = compiled;
    result = run;
    graph = compiled.graph();
    runError = null;
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** Relance la simulation après un simple changement de valeur. */
let lastRunMs = 1;
function rerun() {
  try {
    const started = performance.now();
    result = model.run({ steps: STEPS });
    lastRunMs = performance.now() - started;
    runError = null;
  } catch (e) {
    runError = (e as Error).message;
  }
}

/**
 * Règle les paramètres sur un scénario sans toucher à la structure : chaque
 * paramètre reprend sa valeur d'origine, puis le scénario applique les siennes.
 * Les variables ajoutées ou les formules modifiées sont conservées.
 */
function setScenario(name: string) {
  for (const [key, p] of Object.entries(spec.params)) {
    const original = ORIGINAL.params[key];
    if (!original) continue;
    if (original.value !== undefined) p.value = original.value;
    if (original.values) p.values = [...original.values];
  }
  for (const [key, value] of Object.entries(ORIGINAL.scenarios?.[name]?.overrides ?? {}))
    if (spec.params[key]?.over) spec.params[key]!.values = groupLabels(key)!.map(() => value);
    else if (spec.params[key]) spec.params[key]!.value = value;
  activeScenario = name;
  rerun();
}
function applyScenario(name: string) {
  setScenario(name);
  touch();
  renderAll();
}

/**
 * Charge un modèle. S'il a un brouillon enregistré, on reprend là où la
 * personne s'était arrêtée ; sinon on part de ses réglages d'origine.
 */
function loadModel(key: string) {
  modelKey = key;
  ORIGINAL = MODELS[key]!;
  $<HTMLSelectElement>("model").value = key;
  STEPS = ORIGINAL.view?.steps ?? 120;
  STEPS_PER_YEAR = ORIGINAL.view?.steps_per_year ?? 1;
  reference = compileModel(clone(ORIGINAL)).run({ steps: STEPS });
  selected = null;
  hovered = null;

  const draft = drafts.get(key);
  let saved: ModelSpec | null = null;
  try { saved = draft ? (JSON.parse(draft.json) as ModelSpec) : null; } catch { saved = null; }
  const resumed = saved !== null && adopt(saved) === null;
  if (!resumed) adopt(clone(ORIGINAL));

  const view = spec.view ?? {};
  pinned = (view.pinned ?? Object.keys(spec.stocks)).filter((id) => result.series[id]);
  Object.assign(sweep, view.sweep ?? { x: "", y: "", z: "" });
  activeScenario = null;
  if (resumed) activeScenario = draft!.scenario ?? null;
  else {
    const start = view.start ?? Object.keys(ORIGINAL.scenarios ?? {})[0];
    if (start) setScenario(start);
  }
  layout();
  for (const [id, [x, y]] of Object.entries((resumed && draft!.positions) || {}))
    if (positions.has(id)) positions.set(id, { x, y });
  try { localStorage.setItem(`${LOCAL_KEY}/dernier`, key); } catch { /* sans stockage, on ne retient pas le dernier modèle */ }
  renderAll();
  fit("start");
}

// ---------------------------------------------------------------- sauvegarde

/**
 * Un brouillon est l'état d'un modèle tel que la personne l'a laissé : le
 * modèle complet, le scénario actif et la place des nœuds. Il est gardé dans
 * le navigateur, et aussi dans le stockage de la page quand elle en dispose,
 * ce qui le rend durable et lisible depuis un autre appareil.
 */
type Draft = { json: string; saved_at: string; scenario?: string | null; positions?: Record<string, [number, number]> };
const drafts = new Map<string, Draft>();
const BUILT_IN = new Set(Object.keys(MODELS));
const LOCAL_KEY = "atelier-simulation/brouillons";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let store: any = null;
let storeState: "idle" | "saving" | "saved" | "error" = "idle";

function readLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return;
    for (const [key, draft] of Object.entries(JSON.parse(raw) as Record<string, Draft>))
      if (typeof draft?.json === "string" && typeof draft.saved_at === "string") drafts.set(key, draft);
  } catch { /* stockage absent ou illisible : on s'en passe */ }
}
function writeLocal() {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(Object.fromEntries(drafts)));
    localStorage.setItem(`${LOCAL_KEY}/dernier`, modelKey);
  } catch { /* idem */ }
}
/**
 * Quand un modèle fourni a été revu depuis le brouillon, le brouillon ne doit
 * pas masquer la nouvelle version. Il n'est pas jeté pour autant : il devient
 * un modèle à part, que la personne retrouve dans le menu.
 */
function setAsideStaleDrafts(): string[] {
  const moved: string[] = [];
  for (const [key, draft] of [...drafts]) {
    if (!BUILT_IN.has(key)) continue;
    let saved: ModelSpec;
    try { saved = JSON.parse(draft.json) as ModelSpec; } catch { drafts.delete(key); continue; }
    if ((saved.version ?? 0) === (MODELS[key]!.version ?? 0)) continue;
    const aside = `import-${key}-v${saved.version ?? 0}`;
    saved.title = `${saved.title ?? key} (votre version précédente)`;
    drafts.set(aside, { ...draft, json: JSON.stringify(saved) });
    drafts.delete(key);
    moved.push(key, aside);
  }
  return moved;
}

/** Les brouillons qui ne correspondent à aucun modèle fourni sont des modèles importés. */
function registerImports() {
  for (const [key, draft] of drafts) {
    if (BUILT_IN.has(key)) continue;
    try { MODELS[key] = JSON.parse(draft.json) as ModelSpec; } catch { drafts.delete(key); }
  }
}

/** À appeler après tout changement fait par la personne. */
function touch() {
  spec.view = { ...spec.view, pinned: [...pinned], sweep: { ...sweep } };
  drafts.set(modelKey, {
    json: JSON.stringify(spec),
    saved_at: new Date().toISOString(),
    scenario: activeScenario,
    positions: Object.fromEntries([...positions].map(([id, p]) => [id, [Math.round(p.x), Math.round(p.y)] as [number, number]])),
  });
  writeLocal();
  scheduleRemote(modelKey);
  renderSaveState();
}

const remoteTimers = new Map<string, number>();
const remoteBusy = new Set<string>();
const remoteAgain = new Set<string>();
/** Regroupe une rafale de changements en une seule écriture distante. */
function scheduleRemote(key: string) {
  if (!store) return;
  storeState = "saving";
  window.clearTimeout(remoteTimers.get(key));
  remoteTimers.set(key, window.setTimeout(() => void pushRemote(key), 1500));
}
/** Une seule écriture à la fois par document ; un changement survenu entre-temps relance. */
async function pushRemote(key: string) {
  if (remoteBusy.has(key)) { remoteAgain.add(key); return; }
  remoteBusy.add(key);
  try {
    const draft = drafts.get(key);
    const ref = store.doc(`drafts/${key}`);
    if (draft) await ref.set({ ...draft, title: MODELS[key]?.title ?? key });
    else await ref.delete();
    storeState = "saved";
  } catch {
    storeState = "error";
  }
  remoteBusy.delete(key);
  if (remoteAgain.delete(key)) void pushRemote(key);
  else renderSaveState();
}

/** Branche le stockage durable s'il existe, puis réconcilie : la version la plus récente gagne. */
async function connectStore() {
  try {
    store = (await (window as unknown as { claude?: { use(name: string): Promise<unknown> } }).claude?.use("db")) ?? null;
  } catch { store = null; }
  if (!store) return renderSaveState();
  try {
    const snapshot = await Promise.race([
      store.collection("drafts").get(),
      new Promise((_, reject) => window.setTimeout(() => reject(new Error("timeout")), 10000)),
    ]);
    const remote = new Map<string, string>();
    let currentChanged = false;
    for (const doc of snapshot.docs) {
      const data = doc.data() as Partial<Draft> | undefined;
      if (!data || typeof data.json !== "string" || typeof data.saved_at !== "string") continue;
      remote.set(doc.id, data.saved_at);
      const local = drafts.get(doc.id);
      if (local && local.saved_at >= data.saved_at) continue;
      drafts.set(doc.id, { json: data.json, saved_at: data.saved_at, scenario: data.scenario ?? null, positions: data.positions });
      if (doc.id === modelKey) currentChanged = true;
    }
    const moved = setAsideStaleDrafts();
    if (moved.includes(modelKey)) currentChanged = true;
    for (const key of moved) if (!drafts.has(key)) void pushRemote(key); // efface l'ancien brouillon distant
    for (const [key, draft] of drafts) if ((remote.get(key) ?? "") < draft.saved_at) void pushRemote(key);
    storeState = "saved";
    writeLocal();
    registerImports();
    renderPicker();
    if (currentChanged) loadModel(modelKey);
  } catch {
    storeState = "error";
  }
  renderSaveState();
}

let revertArmed = 0;
function renderSaveState() {
  const has = drafts.has(modelKey);
  $("save-state").textContent = !has ? ""
    : !store ? "Modifications gardées dans ce navigateur"
    : storeState === "saving" ? "Enregistrement…"
    : storeState === "error" ? "Enregistrement distant impossible, copie gardée dans ce navigateur"
    : "Modifications enregistrées";
  const button = $<HTMLButtonElement>("revert");
  button.hidden = !has;
  button.textContent = revertArmed ? "Confirmer : effacer mes modifications" : BUILT_IN.has(modelKey) ? "Revenir à l'original" : "Supprimer ce modèle";
}
/** Efface le brouillon du modèle courant. Demande une confirmation par un second clic. */
function revert() {
  if (!revertArmed) {
    revertArmed = window.setTimeout(() => { revertArmed = 0; renderSaveState(); }, 4000);
    return renderSaveState();
  }
  window.clearTimeout(revertArmed);
  revertArmed = 0;
  const key = modelKey;
  drafts.delete(key);
  if (!BUILT_IN.has(key)) { delete MODELS[key]; modelKey = "commons"; }
  writeLocal();
  if (store) void pushRemote(key);
  renderPicker();
  loadModel(modelKey);
}

function renderPicker() {
  $("model").replaceChildren(...Object.entries(MODELS).map(([key, m]) =>
    el("option", { value: key, selected: key === modelKey }, (m.title ?? m.name) + (BUILT_IN.has(key) ? "" : " (importé)"))));
}

/** Le modèle tel qu'on peut le copier : complet, avec ses réglages d'affichage. */
function exportText() {
  return JSON.stringify({ ...spec, view: { ...spec.view, pinned: [...pinned], sweep: { ...sweep } } }, null, 2);
}

function openDialog(mode: "copy" | "paste", text = "") {
  const area = $<HTMLTextAreaElement>("dialog-text"), ok = $<HTMLButtonElement>("dialog-ok"), err = $("dialog-err");
  err.hidden = true;
  area.value = text;
  area.readOnly = mode === "copy";
  $("dialog-title").textContent = mode === "copy" ? "Copier le modèle" : "Coller un modèle";
  $("dialog-help").textContent = mode === "copy"
    ? "Le presse-papiers n'est pas accessible ici. Sélectionnez tout le texte et copiez-le."
    : "Collez le texte JSON d'un modèle : celui obtenu par « Copier le modèle », ou un modèle écrit à la main. Il s'ajoutera à la liste des modèles.";
  ok.hidden = mode === "copy";
  $<HTMLDialogElement>("dialog").showModal();
  area.focus();
  if (mode === "copy") area.select();
}

function importModel(text: string): string | null {
  let parsed: ModelSpec;
  try {
    parsed = JSON.parse(text) as ModelSpec;
  } catch (e) {
    return `Ce texte n'est pas du JSON valide : ${(e as Error).message}`;
  }
  if (!parsed || typeof parsed !== "object" || !parsed.params || !parsed.stocks || !parsed.vars)
    return "Il manque au moins une des sections « params », « stocks » ou « vars ».";
  try {
    compileModel(parsed).run({ steps: parsed.view?.steps ?? 120 });
  } catch (e) {
    return `Le modèle ne tourne pas : ${(e as Error).message}`;
  }
  const key = `import-${Date.now().toString(36)}`;
  MODELS[key] = parsed;
  drafts.set(key, { json: JSON.stringify(parsed), saved_at: new Date().toISOString(), scenario: null });
  modelKey = key;
  writeLocal();
  scheduleRemote(key);
  renderPicker();
  loadModel(key);
  return null;
}

function initSaving() {
  $("revert").addEventListener("click", revert);
  $("paste").addEventListener("click", () => openDialog("paste"));
  $("copy").addEventListener("click", async () => {
    const button = $("copy");
    try {
      await navigator.clipboard.writeText(exportText());
      button.textContent = "Copié ✓";
      window.setTimeout(() => { button.textContent = "Copier le modèle"; }, 2000);
    } catch {
      openDialog("copy", exportText());
    }
  });
  $("dialog-close").addEventListener("click", () => $<HTMLDialogElement>("dialog").close());
  $("dialog-ok").addEventListener("click", () => {
    const error = importModel($<HTMLTextAreaElement>("dialog-text").value);
    if (!error) return $<HTMLDialogElement>("dialog").close();
    $("dialog-err").textContent = error;
    $("dialog-err").hidden = false;
  });
}

// ---------------------------------------------------------------- disposition du graphe

const NODE_W = 196;
const nodeH = (n: GraphNode) => (n.kind === "param" ? 44 : 54);
const LAYER_GAP = 240;
const ROW_GAP = 14;

/** Disposition en couches de gauche à droite, selon les dépendances. */
function layout() {
  const layer = new Map<string, number>();
  const readers = new Map<string, string[]>();
  for (const e of graph.edges) (readers.get(e.from) ?? readers.set(e.from, []).get(e.from)!).push(e.to);

  for (const id of model.order) {
    let l = 1;
    for (const e of graph.edges)
      if (e.to === id && e.kind === "reads" && spec.vars[e.from]) l = Math.max(l, (layer.get(e.from) ?? 0) + 1);
    layer.set(id, l);
  }
  const sourceLayer = (id: string) => {
    const ls = (readers.get(id) ?? []).map((r) => layer.get(r)).filter((l): l is number => l !== undefined);
    return ls.length ? Math.min(...ls) - 1 : 0;
  };
  for (const id of Object.keys(spec.stocks)) layer.set(id, sourceLayer(id));
  for (const id of Object.keys(spec.params)) layer.set(id, sourceLayer(id));
  const minLayer = Math.min(...layer.values());

  const columns = new Map<number, GraphNode[]>();
  for (const n of graph.nodes) {
    const l = layer.get(n.id)! - minLayer;
    (columns.get(l) ?? columns.set(l, []).get(l)!).push(n);
  }
  const place = (col: GraphNode[], l: number) => {
    const total = col.reduce((sum, n) => sum + nodeH(n) + ROW_GAP, -ROW_GAP);
    let y = -total / 2;
    for (const n of col) {
      positions.set(n.id, { x: l * LAYER_GAP, y });
      y += nodeH(n) + ROW_GAP;
    }
  };
  positions.clear();
  const layers = [...columns.keys()].sort((a, b) => a - b);
  for (const l of layers) place(columns.get(l)!, l);

  // Réduction des croisements : chaque nœud se rapproche de la moyenne de ses voisins.
  const neighbours = new Map<string, string[]>();
  for (const e of graph.edges) {
    (neighbours.get(e.from) ?? neighbours.set(e.from, []).get(e.from)!).push(e.to);
    (neighbours.get(e.to) ?? neighbours.set(e.to, []).get(e.to)!).push(e.from);
  }
  const centre = (id: string) => positions.get(id)!.y + nodeH(nodeOf(id)!) / 2;
  for (let sweep = 0; sweep < 10; sweep++) {
    for (const l of sweep % 2 ? [...layers].reverse() : layers) {
      const col = columns.get(l)!;
      const target = new Map(
        col.map((n) => {
          const ns = (neighbours.get(n.id) ?? []).filter((m) => positions.get(m)!.x !== l * LAYER_GAP);
          return [n.id, ns.length ? ns.reduce((s, m) => s + centre(m), 0) / ns.length : centre(n.id)];
        }),
      );
      col.sort((a, b) => target.get(a.id)! - target.get(b.id)!);
      place(col, l);
    }
  }
}

/**
 * Cadre le graphe. "all" montre tout, quitte à rétrécir ; "start" garde une
 * taille lisible et se cale sur la gauche, là où sont les leviers.
 */
function fit(mode: "all" | "start" = "all") {
  const box = $("canvas").getBoundingClientRect();
  if (!box.width || !positions.size) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of graph.nodes) {
    const p = positions.get(n.id)!;
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x + NODE_W); y1 = Math.max(y1, p.y + nodeH(n));
  }
  const pad = 28;
  const bottom = 56; // place de la légende
  const fitWidth = (box.width - 2 * pad) / (x1 - x0);
  const fitHeight = (box.height - pad - bottom) / (y1 - y0);
  view.k = mode === "all" ? Math.min(fitWidth, fitHeight, 1.15) : Math.max(Math.min(fitHeight, 0.82), Math.min(fitWidth, 0.82));
  view.x = mode === "all" || fitWidth >= view.k ? (box.width - (x1 - x0) * view.k) / 2 - x0 * view.k : pad - x0 * view.k;
  view.y = pad + (box.height - pad - bottom - (y1 - y0) * view.k) / 2 - y0 * view.k;
  applyView();
}
function applyView() {
  $("viewport").setAttribute("transform", `translate(${view.x},${view.y}) scale(${view.k})`);
}
function zoomAt(cx: number, cy: number, factor: number) {
  const k = Math.min(2.5, Math.max(0.15, view.k * factor));
  view.x = cx - ((cx - view.x) * k) / view.k;
  view.y = cy - ((cy - view.y) * k) / view.k;
  view.k = k;
  applyView();
}

// ---------------------------------------------------------------- rendu du graphe

function edgePath(e: GraphEdge): string {
  const a = positions.get(e.from)!, b = positions.get(e.to)!;
  const sx = a.x + NODE_W, sy = a.y + nodeH(nodeOf(e.from)!) / 2;
  const tx = b.x, ty = b.y + nodeH(nodeOf(e.to)!) / 2;
  if (tx > sx + 10) {
    const dx = Math.max(40, (tx - sx) / 2);
    return `M${sx},${sy} C${sx + dx},${sy} ${tx - dx},${ty} ${tx},${ty}`;
  }
  // Lien de retour : il contourne par le haut ou par le bas.
  const bulge = (sy + ty) / 2 > 0 ? 170 : -170;
  return `M${sx},${sy} C${sx + 170},${sy + bulge} ${tx - 170},${ty + bulge} ${tx},${ty}`;
}

function sparkline(series: Float64Array, x: number, y: number, w: number, h: number): string {
  let lo = Infinity, hi = -Infinity;
  for (const v of series) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const span = hi - lo || 1;
  const flat = hi - lo < 1e-9 * Math.max(1, Math.abs(hi));
  let d = "";
  for (let t = 0; t < series.length; t += 2) {
    const py = flat ? y + h / 2 : y + h - ((series[t]! - lo) / span) * h;
    d += `${t ? "L" : "M"}${(x + (t / (series.length - 1)) * w).toFixed(1)},${py.toFixed(1)}`;
  }
  return d;
}

function renderGraph() {
  scheduleJson();
  const focus = hovered ?? selected;
  const near = new Set<string>(focus ? [focus] : []);
  const edges = $("edges"), nodes = $("nodes");
  edges.replaceChildren();
  nodes.replaceChildren();

  for (const e of graph.edges) {
    const on = focus !== null && (e.from === focus || e.to === focus);
    if (on) near.add(e.from), near.add(e.to);
    edges.append(svg("path", { class: `edge ${e.kind === "changes" ? "changes" : ""} ${on ? "on" : ""}`, d: edgePath(e) }));
  }
  // On n'estompe le reste qu'au survol ; la sélection se contente de souligner ses liens.
  $("graph").classList.toggle("focus", hovered !== null);

  for (const n of graph.nodes) {
    const p = positions.get(n.id)!;
    const h = nodeH(n);
    const status = n.status ?? "accounting";
    const series = result.series[n.id];
    const value = n.kind === "param" ? paramValue(n.id) : series![STEPS - 1]!;
    const column = groupValues(n.id, STEPS - 1);
    const rx = n.kind === "param" ? h / 2 : n.kind === "var" ? 8 : 1;
    const g = svg(
      "g",
      {
        class: `node ${n.id === selected ? "sel" : ""} ${focus && !near.has(n.id) ? "far" : ""}`,
        transform: `translate(${p.x},${p.y})`,
        tabindex: 0,
        role: "button",
        "data-id": n.id,
        "aria-label": `${KIND_LABEL[n.kind]} ${labelOf(n.id)}, ${STATUS_LABEL[status]}`,
        onkeydown: (ev: KeyboardEvent) => {
          if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); select(n.id); }
        },
      },
      svg("title", {}, `${labelOf(n.id)}${entry(n.id)?.doc ? ` — ${entry(n.id)!.doc!.split(". ")[0]}.` : ""}`),
      // Une grandeur détaillée par tranche est dessinée en pile.
      column && svg("rect", { class: "stack", x: 7, y: 7, width: NODE_W, height: h, rx }),
      column && svg("rect", { class: "stack", x: 3.5, y: 3.5, width: NODE_W, height: h, rx }),
      svg("rect", { class: "body", width: NODE_W, height: h, rx }),
      n.kind === "stock" && svg("rect", { class: "inner", x: 3.5, y: 3.5, width: NODE_W - 7, height: h - 7 }),
      svg("circle", { class: `st-${status}`, cx: 16, cy: 16, r: 4.5 }),
      svg("text", { x: 27, y: 20, "font-weight": 500 }, truncate(labelOf(n.id), 27)),
    );
    const unit = n.unit ? ` ${n.unit}` : "";
    if (n.kind === "param") {
      g.append(svg("text", { class: "val", x: 27, y: 35 }, (column ? "moy. " : "") + fmt(value) + unit));
      if (column) g.append(svg("path", { class: "bars", d: miniBars(column, NODE_W - 70, 26, 54, 12) }));
    } else {
      g.append(
        column
          ? svg("path", { class: `bars ${VERDICT_CLASS[verdict(n.id)]}`, d: miniBars(column, 14, 28, 74, 16) })
          : svg("path", { class: `spark ${VERDICT_CLASS[verdict(n.id)]}`, d: sparkline(series!, 14, 28, 74, 16) }),
        // Une unité trop longue recouvrirait la mini-courbe : on ne garde alors que le nombre.
        svg("text", { class: "val", x: NODE_W - 12, y: 42, "text-anchor": "end" }, (fmt(value) + unit).length > 15 ? fmt(value) : fmt(value) + unit),
      );
    }
    nodes.append(g);
  }
}

// ---------------------------------------------------------------- souris sur le graphe

let drag: { id: string | null; startX: number; startY: number; ox: number; oy: number; moved: boolean } | null = null;

function initCanvasEvents() {
  const root = $<SVGSVGElement>("graph");
  root.addEventListener("pointerdown", (ev) => {
    const id = (ev.target as Element).closest?.(".node")?.getAttribute("data-id") ?? null;
    const origin = id ? positions.get(id)! : view;
    drag = { id, startX: ev.clientX, startY: ev.clientY, ox: origin.x, oy: origin.y, moved: false };
    root.setPointerCapture(ev.pointerId);
  });
  const hover = (id: string | null) => {
    if (id === hovered) return;
    hovered = id;
    renderGraph();
  };
  root.addEventListener("pointerleave", () => { if (!drag) hover(null); });
  root.addEventListener("pointermove", (ev) => {
    if (!drag) return hover((ev.target as Element).closest?.(".node")?.getAttribute("data-id") ?? null);
    const dx = ev.clientX - drag.startX, dy = ev.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    if (drag.id) {
      positions.set(drag.id, { x: drag.ox + dx / view.k, y: drag.oy + dy / view.k });
      renderGraph();
    } else {
      root.classList.add("panning");
      view.x = drag.ox + dx;
      view.y = drag.oy + dy;
      applyView();
    }
  });
  const end = () => {
    if (!drag) return;
    const { id, moved } = drag;
    drag = null;
    root.classList.remove("panning");
    if (!moved) select(id);
    else if (id) touch(); // un nœud a été déplacé
  };
  root.addEventListener("pointerup", end);
  root.addEventListener("pointercancel", () => { drag = null; root.classList.remove("panning"); });
  root.addEventListener(
    "wheel",
    (ev) => {
      ev.preventDefault();
      const box = root.getBoundingClientRect();
      zoomAt(ev.clientX - box.left, ev.clientY - box.top, Math.exp(-ev.deltaY * 0.0015));
    },
    { passive: false },
  );
  const centreZoom = (f: number) => {
    const box = root.getBoundingClientRect();
    zoomAt(box.width / 2, box.height / 2, f);
  };
  $("zoom-in").addEventListener("click", () => centreZoom(1.25));
  $("zoom-out").addEventListener("click", () => centreZoom(0.8));
  $("fit").addEventListener("click", () => fit("all"));
  $("home").addEventListener("click", () => fit("start"));
}

function select(id: string | null) {
  selected = id;
  hovered = null;
  renderGraph();
  renderInspector();
}

// ---------------------------------------------------------------- courbes

/**
 * Sens de lecture d'un indicateur : dans quel sens il est favorable, et par
 * rapport à quoi (son seuil s'il en a un, sinon la simulation de référence).
 */
function readingOf(id: string) {
  const item = spec.vars[id] ?? spec.stocks[id];
  const ref = reference.series[id];
  if (!item?.better || (item.threshold === undefined && !ref)) return null;
  const threshold = item.threshold;
  return {
    sign: item.better === "lower" ? -1 : 1,
    threshold,
    base: (t: number) => threshold ?? ref![t]!,
    against: threshold !== undefined ? `au seuil de ${fmt(threshold)}` : "à la référence",
  };
}
/** +1 favorable, -1 défavorable, 0 neutre ou sans sens de lecture, au pas `t`. */
function verdict(id: string, t = STEPS - 1, series = result.series[id]): -1 | 0 | 1 {
  const reading = readingOf(id);
  if (!reading || !series) return 0;
  const gap = reading.sign * (series[t]! - reading.base(t));
  const tolerance = 1e-7 * Math.max(1, Math.abs(reading.base(t)));
  return gap > tolerance ? 1 : gap < -tolerance ? -1 : 0;
}
const VERDICT_CLASS = { "1": "good", "0": "", "-1": "bad" } as const;

/**
 * Découpe une courbe en tronçons favorables, défavorables et neutres, en
 * coupant exactement là où elle croise sa base. Chaque tronçon fournit son
 * tracé et la surface qui le sépare de la base.
 */
function readingParts(id: string, cur: Float64Array, px: (t: number) => number, py: (v: number) => number): SVGElement[] {
  const reading = readingOf(id)!;
  type Piece = { state: -1 | 0 | 1; top: [number, number][]; bottom: [number, number][] };
  const pieces: Piece[] = [];
  const add = (state: -1 | 0 | 1, a: [number, number, number], b: [number, number, number]) => {
    let piece = pieces[pieces.length - 1];
    if (!piece || piece.state !== state) pieces.push((piece = { state, top: [[a[0], a[1]]], bottom: [[a[0], a[2]]] }));
    piece.top.push([b[0], b[1]]);
    piece.bottom.push([b[0], b[2]]);
  };
  const gapAt = (t: number) => {
    const gap = reading.sign * (cur[t]! - reading.base(t));
    return Math.abs(gap) <= 1e-7 * Math.max(1, Math.abs(reading.base(t))) ? 0 : gap;
  };
  for (let t = 0; t < cur.length - 1; t++) {
    const g0 = gapAt(t), g1 = gapAt(t + 1);
    const a: [number, number, number] = [px(t), py(cur[t]!), py(reading.base(t))];
    const b: [number, number, number] = [px(t + 1), py(cur[t + 1]!), py(reading.base(t + 1))];
    if (g0 * g1 < 0) {
      const f = g0 / (g0 - g1);
      const y = a[1] + (b[1] - a[1]) * f;
      const mid: [number, number, number] = [a[0] + (b[0] - a[0]) * f, y, y];
      add(Math.sign(g0) as -1 | 1, a, mid);
      add(Math.sign(g1) as -1 | 1, mid, b);
    } else add(Math.sign(g0 + g1) as -1 | 0 | 1, a, b);
  }
  const path = (points: [number, number][]) => points.map(([x, y], k) => `${k ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  return [
    ...pieces.filter((p) => p.state).map((p) =>
      svg("path", { class: `area ${VERDICT_CLASS[p.state]}`, d: `${path(p.top)}${path([...p.bottom].reverse()).replace("M", "L")}Z` })),
    ...pieces.map((p) => svg("path", { class: `cur ${VERDICT_CLASS[p.state]}`, d: path(p.top) })),
  ];
}

/** Graduations de l'axe du temps, en années rondes. */
function yearTicks(): number[] {
  const total = totalYears();
  const step = [1, 2, 5, 10, 20, 25, 50, 100].find((size) => total / size <= 4) ?? total;
  const ticks: number[] = [];
  for (let year = 0; year <= total + 1e-9; year += step) ticks.push(year);
  return ticks;
}

function chart(id: string, height: number, removable: boolean): HTMLElement {
  const cur = result.series[id]!;
  const ref = reference.series[id];
  const W = 348, L = 48, R = 14, T = 16, B = 20;
  let lo = Infinity, hi = -Infinity;
  for (const s of ref ? [cur, ref] : [cur]) for (const v of s) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const reading = readingOf(id);
  if (reading?.threshold !== undefined) { lo = Math.min(lo, reading.threshold); hi = Math.max(hi, reading.threshold); }
  const final = verdict(id);
  const pad = (hi - lo) * 0.1 || Math.max(Math.abs(hi) * 0.05, 0.05);
  lo -= pad; hi += pad;
  const px = (t: number) => L + (t / (STEPS - 1)) * (W - L - R);
  const py = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (height - T - B);
  const line = (s: Float64Array) => Array.from(s, (v, t) => `${t ? "L" : "M"}${px(t).toFixed(1)},${py(v).toFixed(1)}`).join("");

  const cross = svg("line", { class: "cross", y1: T, y2: height - B, visibility: "hidden" });
  const tip = el("div", { class: "tip", hidden: true });
  const plot = svg(
    "svg",
    { viewBox: `0 0 ${W} ${height}`, role: "img", "aria-label": `${labelOf(id)} sur ${fmt(totalYears())} ans` },
    ...[0, 0.5, 1].flatMap((f) => {
      const v = lo + pad + f * (hi - lo - 2 * pad);
      return [
        svg("line", { class: "grid", x1: L, x2: W - R, y1: py(v), y2: py(v) }),
        svg("text", { class: "axis", x: L - 6, y: py(v) + 3.5, "text-anchor": "end" }, fmt(v)),
      ];
    }),
    ...yearTicks().map((year, k, all) =>
      svg("text", { class: "axis", x: px(Math.min(year * STEPS_PER_YEAR, STEPS - 1)), y: height - 5, "text-anchor": "middle" }, ORIGINAL.view?.start_year !== undefined ? String(ORIGINAL.view.start_year + year) : k === all.length - 1 ? `${year} ans` : String(year)),
    ),
    ref && svg("path", { class: "refl", d: line(ref) }),
    reading?.threshold !== undefined && svg("line", { class: "thr", x1: L, x2: W - R, y1: py(reading.threshold), y2: py(reading.threshold) }),
    ...(reading ? readingParts(id, cur, px, py) : [svg("path", { class: "cur", d: line(cur) })]),
    svg("circle", { class: `end ${VERDICT_CLASS[final]}`, cx: px(STEPS - 1), cy: py(cur[STEPS - 1]!), r: 4 }),
    svg("text", { class: "endlab", x: W - R, y: Math.max(11, py(cur[STEPS - 1]!) - 8), "text-anchor": "end" }, fmt(cur[STEPS - 1]!)),
    cross,
  );
  plot.addEventListener("pointermove", (ev) => {
    const box = plot.getBoundingClientRect();
    const x = ((ev.clientX - box.left) / box.width) * W;
    const t = Math.round(Math.min(1, Math.max(0, (x - L) / (W - L - R))) * (STEPS - 1));
    cross.setAttribute("x1", String(px(t)));
    cross.setAttribute("x2", String(px(t)));
    cross.setAttribute("visibility", "visible");
    tip.hidden = false;
    tip.textContent = `${timeLabel(t)} · ${fmt(cur[t]!)}` + (ref ? ` · référence ${fmt(ref[t]!)}` : "");
    const left = (px(t) / W) * box.width;
    tip.style.left = left > box.width / 2 ? "" : `${left + 8}px`;
    tip.style.right = left > box.width / 2 ? `${box.width - left + 8}px` : "";
  });
  plot.addEventListener("pointerleave", () => { cross.setAttribute("visibility", "hidden"); tip.hidden = true; });

  const unit = [nodeOf(id)?.unit, nodeOf(id)?.over ? "moyenne" : ""].filter(Boolean).join(" · ");
  return el(
    "div",
    { class: "chart" },
    el(
      "div",
      { class: "chart-head" },
      el("button", { class: "name", type: "button", onclick: () => select(id) }, labelOf(id)),
      el("span", { class: "unit" }, unit),
      final !== 0 && el("span", { class: `verdict ${VERDICT_CLASS[final]}`, title: `En fin de simulation, comparé ${reading!.against}` },
        final > 0 ? "✓ favorable" : "✕ défavorable"),
      removable && el("button", { class: "x", type: "button", "aria-label": `Retirer ${labelOf(id)}`, onclick: () => togglePin(id) }, "×"),
    ),
    plot,
    tip,
  );
}

function renderCharts() {
  const box = $("charts");
  box.replaceChildren(...pinned.filter((id) => result.series[id]).map((id) => chart(id, 112, true)));
  if (!box.children.length) box.append(el("p", { class: "note" }, "Aucune courbe épinglée. Cliquez une variable ou un stock dans le graphe, puis « Épingler la courbe »."));
}
function togglePin(id: string) {
  pinned = pinned.includes(id) ? pinned.filter((p) => p !== id) : [...pinned, id];
  touch();
  renderPanel();
  renderInspector();
}

// ---------------------------------------------------------------- carte de sensibilité

/** Plage de réglage d'un paramètre, élargie si sa valeur actuelle en sort. */
function rangeOf(id: string): [number, number] {
  const p = spec.params[id]!;
  const v = paramValue(id);
  return [Math.min(p.min ?? 0, v), Math.max(p.max ?? Math.max(1, v * 2), v)];
}

let sweepTimer = 0;

let sweepToken = 0;
type SweepData = { n: number; grid: Float64Array; x0: number; x1: number; y0: number; y1: number };

function renderPanel() {
  renderCharts();
  window.clearTimeout(sweepTimer);
  sweepToken++; // abandonne un calcul fin encore en cours
  // La carte coûte des centaines de simulations : on ne la calcule que si elle est dépliée.
  if (!$<HTMLDetailsElement>("map-box").open) return;
  // La résolution dépend de la durée d'une simulation : aperçu grossier tout de
  // suite, carte fine dès que les réglages se stabilisent.
  const ms = Math.max(0.05, lastRunMs);
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.floor(v)));
  renderMap(clamp(Math.sqrt(100 / ms), 5, 11));
  const fine = clamp(Math.sqrt(1500 / ms), 9, 31);
  sweepTimer = window.setTimeout(() => void refineMap(fine), 180);
}

function sweepData(n: number): SweepData {
  const [x0, x1] = rangeOf(sweep.x), [y0, y1] = rangeOf(sweep.y);
  return { n, grid: new Float64Array(n * n).fill(NaN), x0, x1, y0, y1 };
}
/** Calcule une ligne de la carte : la valeur finale de l'indicateur, NaN si la simulation échoue. */
function sweepRow(d: SweepData, j: number) {
  for (let i = 0; i < d.n; i++) {
    const overrides = { [sweep.x]: d.x0 + ((i + 0.5) / d.n) * (d.x1 - d.x0), [sweep.y]: d.y0 + ((j + 0.5) / d.n) * (d.y1 - d.y0) };
    try {
      d.grid[j * d.n + i] = model.run({ steps: STEPS, overrides, record: [sweep.z] }).series[sweep.z]![STEPS - 1]!;
    } catch {
      d.grid[j * d.n + i] = NaN;
    }
  }
}
function computeSweep(n: number): SweepData {
  const data = sweepData(n);
  for (let j = 0; j < n; j++) sweepRow(data, j);
  return data;
}
/** Carte fine, calculée par petits morceaux pour que la page reste réactive. */
async function refineMap(n: number) {
  const token = sweepToken;
  const data = sweepData(n);
  let slice = performance.now();
  for (let j = 0; j < n; j++) {
    sweepRow(data, j);
    if (performance.now() - slice < 40) continue;
    await new Promise((resolve) => window.setTimeout(resolve));
    if (token !== sweepToken) return;
    slice = performance.now();
  }
  renderMap(n, data);
}

type Rgb = [number, number, number];
function token(name: string): Rgb {
  const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim().replace("#", "");
  return [0, 2, 4].map((k) => parseInt(hex.slice(k, k + 2), 16)) as Rgb;
}
const mix = (a: Rgb, b: Rgb, f: number) => `rgb(${a.map((c, k) => Math.round(c + (b[k]! - c) * f)).join(",")})`;

/** Segments de la ligne de niveau `level`, par la méthode des carrés mobiles. */
function contour(grid: Float64Array, n: number, level: number, at: (i: number, j: number) => [number, number]): string {
  let d = "";
  const cross = (ia: number, ja: number, ib: number, jb: number) => {
    const a = grid[ja * n + ia]!, b = grid[jb * n + ib]!;
    const f = (level - a) / (b - a);
    const [xa, ya] = at(ia, ja), [xb, yb] = at(ib, jb);
    return `${(xa + (xb - xa) * f).toFixed(1)},${(ya + (yb - ya) * f).toFixed(1)}`;
  };
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const corners: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      if (corners.some(([ci, cj]) => Number.isNaN(grid[cj * n + ci]!))) continue;
      const points: string[] = [];
      for (let k = 0; k < 4; k++) {
        const [ia, ja] = corners[k]!, [ib, jb] = corners[(k + 1) % 4]!;
        if (grid[ja * n + ia]! > level !== grid[jb * n + ib]! > level) points.push(cross(ia, ja, ib, jb));
      }
      for (let k = 0; k + 1 < points.length; k += 2) d += `M${points[k]}L${points[k + 1]}`;
    }
  return d;
}

function renderMap(n: number, data?: SweepData) {
  const box = $("tab-map");
  const params = Object.keys(spec.params).filter((id) => !spec.params[id]!.over); // un curseur par axe : nombres seuls
  const series = [...Object.keys(spec.stocks), ...Object.keys(spec.vars)];
  if (!params.includes(sweep.x)) sweep.x = params[0]!;
  if (!params.includes(sweep.y)) sweep.y = params.find((p) => p !== sweep.x) ?? params[0]!;
  if (!result.series[sweep.z]) sweep.z = series[0]!;

  const picker = (key: "x" | "y" | "z", label: string, ids: string[]) => {
    const groups = new Map<string, string[]>();
    for (const id of ids) {
      const group = key === "z" ? KIND_LABEL[nodeOf(id)!.kind] : STATUS_LABEL[nodeOf(id)?.status ?? "accounting"];
      (groups.get(group) ?? groups.set(group, []).get(group)!).push(id);
    }
    const select = el("select", { id: `sweep-${key}`, onchange: () => { sweep[key] = select.value; touch(); renderPanel(); } },
      ...[...groups].map(([group, members]) =>
        el("optgroup", { label: group }, ...members.map((id) => el("option", { value: id, selected: id === sweep[key] }, labelOf(id))))),
    );
    return [el("label", { for: `sweep-${key}` }, label), select];
  };
  const controls = el("div", { class: "map-controls" },
    ...picker("z", "Indicateur", series),
    ...picker("x", "Horizontal", params),
    ...picker("y", "Vertical", params),
  );
  if (sweep.x === sweep.y)
    return box.replaceChildren(controls, el("p", { class: "note" }, "Choisissez deux paramètres différents pour les deux axes."));

  const { grid, x0, x1, y0, y1 } = data ?? computeSweep(n);
  const last = STEPS - 1;
  const reading = readingOf(sweep.z);
  const sign = reading?.sign ?? 1;
  const origin = reading?.threshold ?? reference.series[sweep.z]?.[last] ?? result.series[sweep.z]![last]!;
  const originLabel = reading?.threshold !== undefined ? "seuil" : "référence";
  let span = 0, above = 0, below = 0, valid = 0;
  for (const v of grid) {
    if (Number.isNaN(v)) continue;
    valid++;
    span = Math.max(span, Math.abs(v - origin));
    const tolerance = 1e-6 * Math.max(1, Math.abs(origin));
    if (sign * (v - origin) > tolerance) above++;
    else if (sign * (v - origin) < -tolerance) below++;
  }

  const W = 348, L = 46, T = 8, S = 290, H = T + S + 40;
  const cell = S / n;
  const at = (i: number, j: number): [number, number] => [L + (i + 0.5) * cell, T + S - (j + 0.5) * cell];
  const neg = token("--div-neg"), mid = token("--div-mid"), pos = token("--div-pos");
  const cells: Child[] = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const v = grid[j * n + i]!;
      const fill = Number.isNaN(v) ? undefined : mix(mid, sign * (v - origin) >= 0 ? pos : neg, span ? Math.abs(v - origin) / span : 0);
      cells.push(svg("rect", { x: L + i * cell, y: T + S - (j + 1) * cell, width: cell + 0.5, height: cell + 0.5, fill, class: fill ? undefined : "void" }));
    }

  const here = { x: paramValue(sweep.x), y: paramValue(sweep.y) };
  const hx = L + ((here.x - x0) / (x1 - x0)) * S, hy = T + S - ((here.y - y0) / (y1 - y0)) * S;
  const tip = el("div", { class: "tip", hidden: true });
  const plot = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img",
      "aria-label": `${labelOf(sweep.z)} en fin de simulation selon ${labelOf(sweep.x)} et ${labelOf(sweep.y)}` },
    ...cells,
    svg("path", { class: "frontier", d: contour(grid, n, origin, at) }),
    svg("circle", { class: "here", cx: hx, cy: hy, r: 5.5 }),
    ...[0, 0.5, 1].flatMap((f) => [
      svg("text", { class: "axis", x: L + f * S, y: T + S + 14, "text-anchor": f === 0 ? "start" : f === 1 ? "end" : "middle" }, fmt(x0 + f * (x1 - x0))),
      svg("text", { class: "axis", x: L - 6, y: T + S - f * S + (f === 1 ? 9 : f === 0 ? 0 : 4), "text-anchor": "end" }, fmt(y0 + f * (y1 - y0))),
    ]),
    svg("text", { class: "axis-title", x: L + S / 2, y: H - 6, "text-anchor": "middle" }, truncate(labelOf(sweep.x), 46)),
    svg("text", { class: "axis-title", "text-anchor": "middle", transform: `translate(11,${T + S / 2}) rotate(-90)` }, truncate(labelOf(sweep.y), 40)),
  );
  const locate = (ev: PointerEvent | MouseEvent) => {
    const r = plot.getBoundingClientRect();
    const fx = (((ev.clientX - r.left) / r.width) * W - L) / S, fy = 1 - (((ev.clientY - r.top) / r.height) * H - T) / S;
    if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return null;
    return { fx, fy, x: x0 + fx * (x1 - x0), y: y0 + fy * (y1 - y0), left: ev.clientX - r.left, width: r.width, top: ev.clientY - r.top };
  };
  plot.addEventListener("pointermove", (ev) => {
    const p = locate(ev);
    tip.hidden = !p;
    if (!p) return;
    const v = grid[Math.min(n - 1, Math.floor(p.fy * n)) * n + Math.min(n - 1, Math.floor(p.fx * n))]!;
    tip.textContent = `${fmt(p.x)} ; ${fmt(p.y)} → ${Number.isNaN(v) ? "simulation impossible" : fmt(v)}`;
    tip.style.top = `${Math.max(0, p.top - 30)}px`;
    tip.style.left = p.left > p.width / 2 ? "" : `${p.left + 10}px`;
    tip.style.right = p.left > p.width / 2 ? `${p.width - p.left + 10}px` : "";
  });
  plot.addEventListener("pointerleave", () => { tip.hidden = true; });
  // Un clic sur la carte adopte ce couple de valeurs.
  plot.addEventListener("click", (ev) => {
    const p = locate(ev);
    if (!p) return;
    spec.params[sweep.x]!.value = +p.x.toPrecision(4);
    spec.params[sweep.y]!.value = +p.y.toPrecision(4);
    activeScenario = null;
    rerun();
    touch();
    renderAll();
  });

  const pct = (k: number) => `${Math.round((100 * k) / Math.max(1, valid))} %`;
  const summary = span === 0
    ? "Sur cette plage, ces deux paramètres ne changent pas l'indicateur."
    : (reading
        ? `${labelOf(sweep.z)} finit du côté favorable sur ${pct(above)} de la plage, défavorable sur ${pct(below)}, comparé ${reading.against}.`
        : `${labelOf(sweep.z)} finit au-dessus de la référence sur ${pct(above)} de la plage, en dessous sur ${pct(below)}.`) +
      (above && below ? " Le trait noir marque la bascule." : "");
  box.replaceChildren(
    controls,
    el("div", { class: "map" }, plot, tip),
    el("div", { class: "scale" }, el("div", { class: `scale-bar ${sign < 0 ? "rev" : ""}` }),
      el("span", {}, fmt(origin - span)), el("span", {}, `${originLabel} ${fmt(origin)}`), el("span", {}, fmt(origin + span))),
    el("p", { class: "map-summary" }, summary),
    el("p", { class: "note" }, `Valeur ${ORIGINAL.view?.start_year !== undefined ? `en ${timeLabel(STEPS - 1)}` : `au bout de ${fmt(totalYears())} ans`}, tous les autres réglages restant ceux en cours. ${reading ? "Bleu : favorable, orange : défavorable." : "Bleu : au-dessus de la référence, orange : en dessous."} Le point blanc est votre réglage ; cliquez la carte pour en choisir un autre.`),
  );
}

// ---------------------------------------------------------------- grandeurs détaillées par tranche

/** Libellés des tranches d'une grandeur détaillée ; `null` pour un nombre seul. */
function groupLabels(id: string): string[] | null {
  const over = entry(id)?.over;
  return over ? spec.dimensions?.[over]?.labels ?? null : null;
}
function groupWeights(id: string): number[] {
  const dim = spec.dimensions![entry(id)!.over!]!;
  return dim.weights ?? dim.labels.map(() => 1 / dim.labels.length);
}
/** Les valeurs d'un paramètre détaillé, une par tranche. */
function paramValues(id: string, source = spec): number[] | null {
  const p = source.params[id];
  const labels = groupLabels(id);
  if (!p || !labels) return null;
  return p.values ?? labels.map(() => p.value ?? 0);
}
/** La valeur d'un paramètre ; pour un paramètre détaillé, sa moyenne pondérée. */
function paramValue(id: string): number {
  const values = paramValues(id);
  if (!values) return spec.params[id]?.value ?? 0;
  const w = groupWeights(id);
  return values.reduce((sum, v, i) => sum + v * w[i]!, 0) / w.reduce((a, b) => a + b, 0);
}
/** Les valeurs par tranche d'une grandeur au pas `t`, dans une simulation donnée. */
function groupValues(id: string, t: number, run = result): number[] | null {
  if (spec.params[id]) return paramValues(id);
  return run.groups[id]?.map((g) => g[t]!) ?? null;
}

/** Mini-histogramme d'un nœud : une barre par tranche. */
function miniBars(values: number[], x: number, y: number, w: number, h: number): string {
  const lo = Math.min(0, ...values), hi = Math.max(0, ...values);
  const span = hi - lo || 1;
  const slot = w / values.length;
  const zero = y + h - ((0 - lo) / span) * h;
  return values.map((v, i) => {
    const top = y + h - ((v - lo) / span) * h;
    return `M${(x + i * slot).toFixed(1)},${Math.min(top, zero).toFixed(1)}h${(slot - 1.5).toFixed(1)}v${Math.max(1, Math.abs(top - zero)).toFixed(1)}h${(-(slot - 1.5)).toFixed(1)}z`;
  }).join("");
}

/**
 * Répartition par tranche : une barre par tranche, un trait pour la valeur
 * de référence. Si la grandeur a un sens de lecture, chaque barre est verte
 * ou rouge selon qu'elle fait mieux ou moins bien que sa référence.
 */
function distribution(id: string, t: number, gaps = false): SVGElement {
  const labels = groupLabels(id)!;
  let cur = groupValues(id, t)!;
  let ref = spec.params[id] ? paramValues(id, ORIGINAL) : reference.groups[id]?.map((g) => g[t]!) ?? null;
  if (gaps && ref) {
    // Vue en écarts : chaque barre montre ce que la tranche gagne ou perd par rapport à la référence.
    cur = cur.map((v, i) => v - ref![i]!);
    ref = ref.map(() => 0);
  }
  const better = (spec.vars[id] ?? spec.stocks[id])?.better;
  const sign = better === "lower" ? -1 : 1;
  const W = 348, H = 168, L = 48, R = 8, T = 12, B = 22;
  let lo = Math.min(0, ...cur, ...(ref ?? [])), hi = Math.max(0, ...cur, ...(ref ?? []));
  if (hi === lo) hi = lo + 1;
  hi += (hi - lo) * 0.08;
  const py = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const slot = (W - L - R) / labels.length;
  const tip = svg("title");
  return svg(
    "svg",
    { viewBox: `0 0 ${W} ${H}`, role: "img", class: "dist", "aria-label": `${labelOf(id)} par tranche` },
    tip,
    ...[lo, (lo + hi / 1.08) / 2, hi / 1.08].flatMap((v) => [
      svg("line", { class: "grid", x1: L, x2: W - R, y1: py(v), y2: py(v) }),
      svg("text", { class: "axis", x: L - 6, y: py(v) + 3.5, "text-anchor": "end" }, fmt(v)),
    ]),
    lo < 0 && svg("line", { class: "thr", x1: L, x2: W - R, y1: py(0), y2: py(0) }),
    ...labels.flatMap((label, i) => {
      const x = L + i * slot + slot * 0.14, w = slot * 0.72;
      const v = cur[i]!, r = ref?.[i];
      const gap = r === undefined ? 0 : sign * (v - r);
      const state = !better || r === undefined || Math.abs(gap) <= 1e-7 * Math.max(1, Math.abs(r)) ? "" : gap > 0 ? "good" : "bad";
      return [
        svg("rect", { class: `bar ${state}`, x, y: Math.min(py(v), py(0)), width: w, height: Math.max(1, Math.abs(py(v) - py(0))), rx: 2 },
          svg("title", {}, gaps ? `${label} : ${v > 0 ? "+" : ""}${fmt(v)} par rapport à la référence` : `${label} : ${fmt(v)}${r === undefined ? "" : ` (référence ${fmt(r)})`}`)),
        r !== undefined && !gaps && svg("line", { class: "reftick", x1: x - 3, x2: x + w + 3, y1: py(r), y2: py(r) }),
        svg("text", { class: "axis group", x: x + w / 2, y: H - 6, "text-anchor": "middle" }, label),
      ];
    }),
  );
}

/** Bloc « répartition par tranche » d'une fiche, avec son curseur de temps. */
function distributionBlock(id: string): HTMLElement {
  const dimension = spec.dimensions![entry(id)!.over!]!;
  const holder = el("div", { class: "chart" });
  const when = el("span", { class: "unit" });
  const hasReference = !spec.params[id] && !!reference.groups[id];
  // Pour un indicateur qui a un sens de lecture, on montre d'abord qui gagne et qui perd.
  let gaps = hasReference && !!(spec.vars[id] ?? spec.stocks[id])?.better;
  const modes = el("div", { class: "seg", role: "group", "aria-label": "Ce que montrent les barres" });
  const drawModes = () => modes.replaceChildren(
    el("button", { type: "button", "aria-pressed": String(!gaps), onclick: () => { gaps = false; drawModes(); draw(Number(slider.value)); } }, "Valeurs"),
    el("button", { type: "button", "aria-pressed": String(gaps), onclick: () => { gaps = true; drawModes(); draw(Number(slider.value)); } }, "Écarts à la référence"));
  const draw = (t: number) => {
    holder.replaceChildren(distribution(id, t, gaps));
    when.textContent = spec.params[id] ? "" : `au bout de ${fmt((t + 1) / STEPS_PER_YEAR)} an${(t + 1) / STEPS_PER_YEAR >= 2 ? "s" : ""}`;
  };
  const slider = el("input", { type: "range", id: "dist-time", min: 0, max: STEPS - 1, step: 1, value: STEPS - 1, "aria-label": "Moment observé",
    oninput: () => draw(Number(slider.value)) });
  draw(STEPS - 1);
  drawModes();
  return el("div", { class: "field" },
    el("div", { class: "chart-head" }, el("span", { class: "lab", style: "font-weight:500;color:var(--ink);font-size:13px" }, `Par ${(dimension.label ?? "tranche").toLowerCase()}`), when),
    hasReference && modes,
    holder,
    !spec.params[id] && el("div", { class: "slider", style: "grid-template-columns:1fr" }, slider),
    el("p", { class: "note" }, "Une barre par tranche. En valeurs, le trait pointillé est la référence ; en écarts, la barre montre ce que la tranche gagne ou perd. Le curseur choisit le moment observé, et le survol d'une barre donne son chiffre."));
}

/** Saisie d'un paramètre détaillé : une valeur par tranche. */
function groupInputs(id: string, onChange: () => void): HTMLElement {
  const labels = groupLabels(id)!;
  const p = spec.params[id]!;
  return el("div", { class: "group-inputs", style: `grid-template-rows:repeat(${Math.ceil(labels.length / 2)},auto)` }, ...labels.map((label, i) => {
    const input = el("input", { type: "number", step: "any", id: `group-${i}`, value: paramValues(id)![i] });
    input.addEventListener("input", () => {
      const v = Number(input.value);
      if (input.value.trim() === "" || !Number.isFinite(v)) return;
      p.values = [...paramValues(id)!];
      p.values[i] = v;
      onChange();
    });
    return el("div", { class: "pair" }, el("label", { for: `group-${i}` }, label), input);
  }));
}

// ---------------------------------------------------------------- vue JSON

/** La zone de travail montre soit le graphe, soit le texte JSON du même modèle. */
let canvasView: "graph" | "json" = "graph";
let jsonEditing = false;
let jsonTimer = 0;

function setCanvasView(view: "graph" | "json") {
  canvasView = view;
  jsonEditing = false;
  $("canvas").classList.toggle("json-mode", view === "json");
  for (const button of document.querySelectorAll<HTMLButtonElement>("#canvas-view button"))
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
  if (view === "json") renderJson();
  else fit("start");
}

/** Redessine la vue JSON un court instant après le dernier changement, si elle est affichée. */
function scheduleJson() {
  if (canvasView !== "json" || jsonEditing) return;
  window.clearTimeout(jsonTimer);
  jsonTimer = window.setTimeout(renderJson, 150);
}

/** Colore un texte JSON : clés, chaînes, nombres. Le texte n'est jamais interprété comme du HTML. */
function highlightJson(text: string): HTMLElement {
  const pre = el("pre", { class: "json-text", tabindex: 0, "aria-label": "Texte JSON du modèle" });
  const token = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+\.?\d*(?:[eE][+-]?\d+)?)|\b(true|false|null)\b/g;
  let last = 0;
  for (const match of text.matchAll(token)) {
    const start = match.index!;
    if (start > last) pre.append(text.slice(last, start));
    const [, str, colon, num, word] = match;
    if (str && colon) {
      // Une clé à quatre espaces de retrait est l'identifiant d'un paramètre, d'un stock ou d'une variable.
      const isNode = text.slice(Math.max(0, start - 5), start) === "\n    ";
      pre.append(el("span", { class: "k", "data-node": isNode ? str.slice(1, -1) : undefined }, str), colon);
    } else if (str) pre.append(el("span", { class: "s" }, str));
    else pre.append(el("span", { class: "n" }, num ?? word ?? ""));
    last = start + match[0].length;
  }
  pre.append(text.slice(last));
  return pre;
}

function renderJson() {
  if (canvasView !== "json") return;
  const box = $("json-view");
  const err = el("div", { class: "err", role: "alert", hidden: true });
  const text = exportText();
  const size = `${fmt(text.split("\n").length)} lignes`;

  if (jsonEditing) {
    const area = el("textarea", { class: "json-edit", id: "json-edit", spellcheck: "false", "aria-label": "Texte JSON du modèle, modifiable" });
    area.value = text;
    const apply = () => {
      let parsed: ModelSpec;
      try {
        parsed = JSON.parse(area.value) as ModelSpec;
      } catch (e) {
        err.textContent = `Ce texte n'est pas du JSON valide : ${(e as Error).message}`;
        err.hidden = false;
        return;
      }
      if (!parsed || typeof parsed !== "object" || !parsed.params || !parsed.stocks || !parsed.vars) {
        err.textContent = "Il manque au moins une des sections « params », « stocks » ou « vars ».";
        err.hidden = false;
        return;
      }
      jsonEditing = false;
      const ok = edit((candidate) => {
        for (const key of Object.keys(candidate)) delete (candidate as unknown as Record<string, unknown>)[key];
        Object.assign(candidate, parsed);
      }, err);
      if (!ok) { jsonEditing = true; return; }
      // Les courbes et la carte suivent ce que dit le texte appliqué.
      if (parsed.view?.pinned) pinned = parsed.view.pinned.filter((id) => result.series[id]);
      if (parsed.view?.sweep) Object.assign(sweep, parsed.view.sweep);
      touch();
      renderAll();
    };
    box.replaceChildren(
      el("div", { class: "json-bar" },
        el("span", { class: "note" }, "Modifiez le texte puis appliquez. Le modèle est vérifié avant d'être adopté."),
        el("button", { class: "btn", type: "button", onclick: apply }, "Appliquer"),
        el("button", { class: "btn", type: "button", onclick: () => { jsonEditing = false; renderJson(); } }, "Annuler")),
      err,
      area);
    area.focus();
    return;
  }

  const pre = highlightJson(text);
  box.replaceChildren(
    el("div", { class: "json-bar" },
      el("span", { class: "note" }, `Le modèle en cours, tel que le moteur le lit. ${size}. Il suit vos réglages en direct.`),
      el("button", { class: "btn", type: "button", onclick: () => { jsonEditing = true; renderJson(); } }, "Modifier le texte")),
    pre);
  // Si un nœud est choisi, on amène sa définition sous les yeux.
  const hit = selected ? pre.querySelector<HTMLElement>(`[data-node="${CSS.escape(selected)}"]`) : null;
  if (hit) {
    hit.classList.add("hit");
    box.scrollTop = hit.offsetTop - 70;
  }
}

// ---------------------------------------------------------------- explications

const STATUS_HELP: Record<Status, string> = {
  policy: "un choix du décideur. C'est ce que vous testez.",
  hypothesis: "une croyance sur le comportement des gens ou de la société. Aucune donnée ne la tranche : faites-la varier pour voir si vos conclusions tiennent.",
  calibrated: "une grandeur qu'on pourrait mesurer dans des statistiques. La valeur donnée ici est un ordre de grandeur plausible, pas une donnée réelle.",
  accounting: "une addition ou une définition, vraie par construction, sans hypothèse cachée.",
};
const KIND_HELP = {
  param: "un nombre fixé pour toute la simulation, que vous réglez au curseur.",
  var: "une grandeur recalculée à chaque pas de temps à partir d'autres, selon sa formule.",
  stock: "une grandeur qui s'accumule. À chaque pas de temps on lui ajoute sa variation, donc sa valeur dépend de tout son passé. C'est par les stocks que passent l'inertie et les boucles du modèle.",
} as const;
const UNIT_HELP: Record<string, string> = {
  part: "une proportion entre 0 et 1 : 0,5 veut dire 50 %.",
  "trim.": "une durée en trimestres : 4 font un an.",
  "/trim.": "une proportion par trimestre.",
  indice: "un indice sans unité, où 1 est le niveau de départ.",
  "h/trim.": "des heures par adulte et par trimestre.",
  "€/trim.": "des euros par adulte et par trimestre.",
  "€/h": "des euros par heure.",
  "€": "des euros par adulte.",
  "part du PIB annuel": "une proportion de la production d'une année.",
};
const FUNCTION_HELP: Record<string, string> = {
  step: "step(a, b) vaut 0 tant que a est plus petit que b, puis 1 : c'est un interrupteur.",
  max: "max(a, b) garde le plus grand des deux. max(0, x) empêche x de devenir négatif.",
  min: "min(a, b) garde le plus petit des deux : c'est un plafond.",
  if: "if(condition, a, b) vaut a quand la condition est vraie, b sinon.",
  clamp: "clamp(x, bas, haut) maintient x entre deux bornes.",
  exp: "exp(x) est l'exponentielle de x.",
  log: "log(x) est le logarithme naturel de x.",
  abs: "abs(x) est la valeur de x sans son signe.",
  sqrt: "sqrt(x) est la racine carrée de x.",
  mean: "mean(x) ramène une grandeur détaillée à un seul nombre : la moyenne de ses tranches, pondérée par leur taille.",
  total: "total(x) additionne les tranches, chacune comptée pour sa taille.",
  gini: "gini(x) mesure l'inégalité entre tranches : 0 si toutes ont autant, proche de 1 si une seule a tout.",
  at: "at(x, n) prend la valeur de la n-ième tranche.",
  top_share: "top_share(x, n) est la part du total qui revient aux n tranches du haut.",
  bottom_share: "bottom_share(x, n) est la part du total qui revient aux n tranches du bas.",
};
const OPERATOR_WORDS: Record<string, string> = {
  "*": " × ", "/": " ÷ ", "+": " + ", "-": " − ", "^": " puissance ", ",": ", ",
  "<": " < ", ">": " > ", "<=": " ≤ ", ">=": " ≥ ", "==": " = ", "!=": " ≠ ",
};

/** Réécrit une formule avec les libellés à la place des identifiants. */
function plainFormula(lead: string, expr: string): HTMLElement {
  const box = el("div", { class: "plain" }, el("span", { class: "lead" }, lead));
  const used = new Set<string>();
  const tokens = expr.matchAll(/([A-Za-z_][A-Za-z0-9_]*)|(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|(<=|>=|==|!=|[-+*/^()<>,])/g);
  for (const [, name, number, operator] of tokens) {
    if (name && entry(name))
      box.append(el("button", { class: "ref", type: "button", onclick: () => select(name) }, labelOf(name)));
    else if (name === "t") box.append(timeWords().index);
    else if (name) { box.append(el("code", {}, name)); used.add(name); }
    else if (number) box.append(fmt(Number(number)));
    else if (operator) box.append(OPERATOR_WORDS[operator] ?? operator);
  }
  for (const fn of used)
    if (FUNCTION_HELP[fn]) box.append(el("span", { class: "fn-note" }, FUNCTION_HELP[fn]!));
  return box;
}

/** Explication de la notion, puis rappel de ce que veulent dire sa nature, son statut et son unité. */
function explanation(node: GraphNode): HTMLElement[] {
  const doc = entry(node.id)?.doc;
  const status = node.status ?? "accounting";
  const facts: [string, string][] = [
    [KIND_LABEL[node.kind], KIND_HELP[node.kind]],
    [STATUS_LABEL[status], STATUS_HELP[status]],
  ];
  if (node.over)
    facts.push([`Détaillé par ${(spec.dimensions?.[node.over]?.label ?? node.over).toLowerCase()}`,
      "sa valeur est une colonne, un nombre par tranche. Sa formule s'applique à chaque tranche séparément, et les courbes montrent la moyenne."]);
  const unitHelp = node.unit && (spec.units?.[node.unit] ?? UNIT_HELP[node.unit]);
  if (unitHelp) facts.push([`Unité « ${node.unit} »`, unitHelp]);
  const id = node.id;
  const docBox = el("div", { class: "doc-box" });
  const show = () => docBox.replaceChildren(
    el("p", { class: "doc" }, doc ?? "Pas encore d'explication pour cette notion."),
    el("button", { class: "link", type: "button", onclick: () => write() }, doc ? "Modifier l'explication" : "Rédiger une explication"));
  const write = () => {
    const area = el("textarea", { class: "doc-edit", id: "doc-edit", "aria-label": "Explication de la notion" });
    area.value = doc ?? "";
    docBox.replaceChildren(area, el("div", { class: "actions", style: "margin-top:8px" },
      el("button", { class: "btn", type: "button", onclick: () => edit((c) => {
        const item = (c.params[id] ?? c.vars[id] ?? c.stocks[id])!;
        if (area.value.trim()) item.doc = area.value.trim();
        else delete item.doc;
      }) }, "Enregistrer"),
      el("button", { class: "btn", type: "button", onclick: show }, "Annuler")));
    area.focus();
  };
  show();
  return [
    docBox,
    el("details", { class: "facts" },
      el("summary", {}, "Comment lire cette fiche"),
      el("dl", {}, ...facts.flatMap(([term, text]) => [el("dt", {}, term), el("dd", {}, text)]))),
  ];
}

// ---------------------------------------------------------------- inspecteur

/** Applique une modification de structure ; affiche l'erreur dans `errBox` si elle échoue. */
function edit(change: (candidate: ModelSpec) => void, errBox?: HTMLElement): boolean {
  const candidate = clone(spec);
  change(candidate);
  const error = adopt(candidate);
  if (error) {
    if (errBox) { errBox.textContent = error; errBox.hidden = false; }
    return false;
  }
  activeScenario = null;
  for (const n of graph.nodes) if (!positions.has(n.id)) positions.set(n.id, newNodePosition());
  for (const id of [...positions.keys()]) if (!nodeOf(id)) positions.delete(id);
  touch();
  renderAll();
  return true;
}
function newNodePosition() {
  const box = $("canvas").getBoundingClientRect();
  return { x: (box.width / 2 - view.x) / view.k - NODE_W / 2, y: (box.height / 2 - view.y) / view.k - 27 };
}

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const formulasOf = (s: ModelSpec): { get: () => string; set: (v: string) => void }[] => [
  ...Object.values(s.vars).map((v) => ({ get: () => v.expr, set: (x: string) => void (v.expr = x) })),
  ...Object.values(s.stocks).flatMap((k) => [
    { get: () => k.init, set: (x: string) => void (k.init = x) },
    { get: () => k.delta, set: (x: string) => void (k.delta = x) },
  ]),
  ...(s.flows ?? []).map((f) => ({ get: () => f.value, set: (x: string) => void (f.value = x) })),
];

function rename(oldId: string, newId: string, errBox: HTMLElement) {
  if (newId === oldId) return;
  if (!IDENT.test(newId) || newId === "t") {
    errBox.textContent = "Un identifiant commence par une lettre et ne contient que des lettres, chiffres et _.";
    errBox.hidden = false;
    return;
  }
  if (entry(newId)) {
    errBox.textContent = `"${newId}" existe déjà.`;
    errBox.hidden = false;
    return;
  }
  const word = new RegExp(`\\b${oldId}\\b`, "g");
  const pos = positions.get(oldId) ?? newNodePosition();
  const ok = edit((c) => {
    for (const section of [c.params, c.vars, c.stocks] as Record<string, unknown>[]) {
      if (!(oldId in section)) continue;
      const rebuilt = Object.entries(section).map(([k, v]) => [k === oldId ? newId : k, v] as const);
      for (const k of Object.keys(section)) delete section[k];
      for (const [k, v] of rebuilt) section[k] = v;
    }
    for (const f of formulasOf(c)) f.set(f.get().replace(word, newId));
  }, errBox);
  if (!ok) return;
  positions.set(newId, pos);
  pinned = pinned.map((p) => (p === oldId ? newId : p));
  selected = newId;
  renderAll();
}

function remove(id: string, errBox: HTMLElement) {
  const users = graph.edges.filter((e) => e.from === id).map((e) => labelOf(e.to));
  const inFlows = (spec.flows ?? []).some((f) => new RegExp(`\\b${id}\\b`).test(f.value));
  if (users.length || inFlows) {
    errBox.textContent = `Encore utilisé par : ${[...new Set(users), ...(inFlows ? ["un flux monétaire"] : [])].join(", ")}. Retirez-le d'abord de ces formules.`;
    errBox.hidden = false;
    return;
  }
  selected = null;
  pinned = pinned.filter((p) => p !== id);
  edit((c) => { delete c.params[id]; delete c.vars[id]; delete c.stocks[id]; });
}

function addNode(kind: "var" | "param") {
  let n = 1;
  const base = kind === "var" ? "variable" : "parametre";
  while (entry(`${base}_${n}`)) n++;
  const id = `${base}_${n}`;
  selected = id;
  edit((c) => {
    if (kind === "var") c.vars[id] = { expr: "0", status: "hypothesis", label: `Nouvelle variable ${n}` };
    else c.params[id] = { value: 1, min: 0, max: 2, status: "hypothesis", label: `Nouveau paramètre ${n}` };
  });
}

function chips(title: string, ids: string[]) {
  if (!ids.length) return null;
  return el(
    "div",
    { class: "field" },
    el("span", { class: "lab" }, title),
    el(
      "div",
      { class: "chips" },
      ...[...new Set(ids)].map((id) =>
        el("button", { class: "chip", type: "button", onclick: () => select(id) },
          el("i", { class: `dot st-${nodeOf(id)?.status ?? "accounting"}` }), labelOf(id)),
      ),
    ),
  );
}

function formulaField(id: string, label: string, read: (s: ModelSpec) => string, write: (s: ModelSpec, v: string) => void) {
  const err = el("div", { class: "err", hidden: true, role: "alert" });
  const area = el("textarea", { class: "formula", id: `f-${id}-${label.length}`, spellcheck: "false" });
  area.value = read(spec);
  const commit = () => {
    if (area.value.trim() === read(spec)) return;
    err.hidden = true;
    edit((c) => write(c, area.value.trim()), err);
  };
  area.addEventListener("change", commit);
  area.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); commit(); }
  });
  return el("div", { class: "field" }, el("label", { for: area.id }, label), area, err);
}

function renderInspector() {
  const box = $("inspector");
  const node = selected ? nodeOf(selected) : undefined;
  if (!node) return box.replaceChildren(...overview());

  const id = node.id;
  const item = entry(id)!;
  const err = el("div", { class: "err", hidden: true, role: "alert" });
  const status = el("select", { id: "status", "aria-label": "Statut",
    onchange: () => edit((c) => { (c.params[id] ?? c.vars[id] ?? c.stocks[id])!.status = status.value as Status; }) },
    ...(Object.keys(STATUS_LABEL) as Status[]).map((s) => el("option", { value: s, selected: s === (node.status ?? "accounting") }, STATUS_LABEL[s])),
  );
  const title = el("input", { class: "title-input", id: "label", "aria-label": "Libellé", value: item.label ?? id,
    onchange: () => edit((c) => { (c.params[id] ?? c.vars[id] ?? c.stocks[id])!.label = title.value.trim() || id; }) });
  const ident = el("input", { class: "id-input", id: "ident", "aria-label": "Identifiant utilisé dans les formules", value: id, spellcheck: "false",
    onchange: () => rename(id, ident.value.trim(), err) });

  const parts: Child[] = [
    el("div", { class: "meta" }, el("i", { class: `dot st-${node.status ?? "accounting"}` }), status, el("span", {}, `${KIND_LABEL[node.kind]}${node.unit ? ` · ${node.unit}` : ""}`)),
    title,
    ident,
    ...explanation(node),
  ];

  if (node.kind === "param" && node.over) {
    const block = el("div", {});
    const refresh = () => {
      activeScenario = null;
      rerun();
      touch();
      renderGraph();
      renderPanel();
      renderHeader();
      block.replaceChildren(distributionBlock(id));
    };
    block.append(distributionBlock(id));
    parts.push(el("div", { class: "field" }, el("span", { class: "lab" }, "Valeur de chaque tranche"), groupInputs(id, refresh)), block);
  } else if (node.kind === "param") {
    const p = spec.params[id]!;
    const [min, max] = rangeOf(id);
    const step = p.step ?? (max - min) / 200;
    const number = el("input", { type: "number", id: "num", "aria-label": "Valeur", step: "any", value: p.value ?? 0 });
    const range = el("input", { type: "range", id: "range", "aria-label": labelOf(id), min, max, step, value: p.value ?? 0 });
    const set = (v: number, from: "range" | "number") => {
      if (!Number.isFinite(v)) return;
      p.value = v;
      if (from === "range") number.value = String(+v.toPrecision(6));
      else range.value = String(v);
      activeScenario = null;
      rerun();
      touch();
      renderGraph();
      renderPanel();
      renderHeader();
    };
    range.addEventListener("input", () => set(Number(range.value), "range"));
    number.addEventListener("input", () => set(Number(number.value), "number"));
    const origin = ORIGINAL.params[id]?.value;
    parts.push(
      el("div", { class: "field" }, el("span", { class: "lab" }, "Valeur"), el("div", { class: "slider" }, range, number)),
      origin !== undefined && el("p", { class: "note" }, `Valeur du modèle d'origine : ${fmt(origin)}`),
    );
  } else if (node.kind === "var") {
    if (node.over) parts.push(distributionBlock(id)); // la répartition d'abord : c'est ce qu'on vient chercher
    parts.push(
      plainFormula("Calcul : ", spec.vars[id]!.expr),
      formulaField(id, "Formule", (s) => s.vars[id]!.expr, (s, v) => void (s.vars[id]!.expr = v)),
    );
  } else {
    const stock = spec.stocks[id]!;
    if (node.over) parts.push(distributionBlock(id));
    const sector = (s?: string) => (s ? spec.sectors?.[s] ?? s : null);
    if (stock.holder || stock.issuer)
      parts.push(el("p", { class: "note" },
        [stock.holder && `Avoir des ${sector(stock.holder)}`, stock.issuer && `dette de l'${sector(stock.issuer)}`].filter(Boolean).join(", ") +
        ". Sa variation entre dans le contrôle comptable de ces secteurs."));
    parts.push(
      plainFormula("Au départ : ", stock.init),
      plainFormula(`${timeWords().each}, on lui ajoute : `, stock.delta),
      formulaField(id, "Valeur de départ", (s) => s.stocks[id]!.init, (s, v) => void (s.stocks[id]!.init = v)),
      formulaField(id, `Variation ${timeWords().per}`, (s) => s.stocks[id]!.delta, (s, v) => void (s.stocks[id]!.delta = v)),
    );
  }

  if (node.kind !== "param") {
    const item = (spec.vars[id] ?? spec.stocks[id])!;
    const target = (c: ModelSpec) => (c.vars[id] ?? c.stocks[id])!;
    const sense = el("select", { id: "better", onchange: () => edit((c) => {
        if (sense.value) target(c).better = sense.value as "higher" | "lower";
        else { delete target(c).better; delete target(c).threshold; }
      }) },
      el("option", { value: "", selected: !item.better }, "Sans sens de lecture"),
      el("option", { value: "higher", selected: item.better === "higher" }, "Plus haut, c'est mieux"),
      el("option", { value: "lower", selected: item.better === "lower" }, "Plus bas, c'est mieux"));
    const limit = el("input", { type: "number", id: "threshold", step: "any", placeholder: "référence", "aria-label": "Seuil", value: item.threshold ?? "",
      onchange: () => edit((c) => {
        if (limit.value.trim() === "" || !Number.isFinite(Number(limit.value))) delete target(c).threshold;
        else target(c).threshold = Number(limit.value);
      }) });
    parts.push(el("div", { class: "field" },
      el("label", { for: "better" }, "Lecture de l'indicateur"),
      el("div", { class: "reading" }, sense, item.better ? el("label", { for: "threshold" }, "comparé à") : null, item.better ? limit : null),
      item.better
        ? el("p", { class: "note" }, item.threshold !== undefined
            ? `La courbe est verte du bon côté du seuil ${fmt(item.threshold)}, rouge de l'autre. Videz le seuil pour comparer à la référence.`
            : "La courbe est verte quand elle fait mieux que la simulation de référence, rouge quand elle fait moins bien. Indiquez un seuil pour comparer à une valeur fixe.")
        : null));
  }

  const reads = graph.edges.filter((e) => e.to === id).map((e) => e.from);
  const feeds = graph.edges.filter((e) => e.from === id).map((e) => e.to);
  parts.push(chips(node.kind === "stock" ? "Sa variation dépend de" : "Lit", reads), chips("Alimente", feeds));
  if (node.kind !== "param") parts.push(chart(id, 150, false));
  parts.push(
    err,
    el(
      "div",
      { class: "actions" },
      node.kind !== "param" && el("button", { class: "btn", type: "button", onclick: () => togglePin(id) }, pinned.includes(id) ? "Retirer des courbes épinglées" : "Épingler la courbe"),
      node.kind !== "stock" && el("button", { class: "btn danger", type: "button", onclick: () => remove(id, err) }, "Supprimer"),
    ),
  );
  box.replaceChildren(...parts.filter((p): p is Node => !!p));
}

/** Panneau affiché quand aucun nœud n'est choisi : mode d'emploi et flux monétaires. */
function overview(): HTMLElement[] {
  const last = STEPS - 1;
  const valueAt = (name: string) => result.series[name]?.[last];
  const money = spec.view?.money_unit ?? "";
  const rows = (spec.flows ?? []).map((f) =>
    el("tr", {},
      el("td", {}, f.label ?? f.value, el("small", {}, `${spec.sectors?.[f.from] ?? f.from} → ${spec.sectors?.[f.to] ?? f.to}`)),
      el("td", { class: "num" }, valueAt(f.value) !== undefined ? `${fmt(valueAt(f.value)!)} ${money}` : f.value)),
  );
  const holdings = Object.entries(spec.stocks)
    .filter(([, k]) => k.holder || k.issuer)
    .map(([id, k]) =>
      el("tr", {},
        el("td", {}, k.label ?? id, el("small", {}, [k.holder && `détenu par ${spec.sectors?.[k.holder] ?? k.holder}`, k.issuer && `dû par ${spec.sectors?.[k.issuer] ?? k.issuer}`].filter(Boolean).join(", "))),
        el("td", { class: "num" }, `${fmt(valueAt(id)!)} ${money}`)));
  return [
    el("h2", {}, "Le modèle en bref"),
    ...(spec.guide ?? [spec.description ?? ""]).map((text) => el("p", { class: "doc" }, text)),
    el("h2", { style: "margin-top:16px" }, "Lire et manipuler le graphe"),
    el("dl", { class: "facts-open" },
      ...(Object.keys(KIND_LABEL) as (keyof typeof KIND_LABEL)[]).flatMap((k) => [el("dt", {}, el("i", { class: `shape ${k}` }), KIND_LABEL[k]), el("dd", {}, KIND_HELP[k])]),
      ...(Object.keys(STATUS_LABEL) as Status[]).flatMap((s) => [el("dt", {}, el("i", { class: `dot st-${s}` }), STATUS_LABEL[s]), el("dd", {}, STATUS_HELP[s])]),
      el("dt", {}, el("i", { class: "dash" }), "Lien en pointillés"), el("dd", {}, "ce nœud fait varier un stock. C'est par là que se ferment les boucles."),
    ),
    el("p", { class: "note", style: "margin:10px 0 14px" },
      "Cliquez un nœud pour lire son explication et le régler. Dans une fiche, les noms soulignés mènent aux notions liées. " +
      "Faites glisser un nœud pour le déplacer, le fond pour naviguer, la molette pour zoomer."),
    ...(rows.length ? [el("h2", {}, `Flux monétaires en fin de simulation${spec.view?.flow_note ? `, ${spec.view.flow_note}` : ""}`)] : []),
    el("table", { class: "flows" }, el("tbody", {}, ...rows)),
    ...(holdings.length ? [el("h2", { style: "margin-top:16px" }, "Avoirs et dettes en fin de simulation"), el("table", { class: "flows" }, el("tbody", {}, ...holdings))] : []),
    el("p", { class: "note" }, rows.length
      ? "À chaque pas, ce qui entre dans un secteur moins ce qui en sort doit se retrouver dans ses avoirs ou en moins dans ses dettes, sinon la simulation s'arrête."
      : "Ce modèle ne déclare aucun flux monétaire entre secteurs : il n'y a donc pas de contrôle comptable."),
  ];
}

// ---------------------------------------------------------------- en-tête

function renderHeader() {
  const seg = $("scenarios");
  seg.replaceChildren(
    ...Object.entries(ORIGINAL.scenarios ?? {}).map(([name, s]) =>
      el("button", { type: "button", "aria-pressed": String(activeScenario === name), onclick: () => applyScenario(name) }, s.label ?? name)),
    ...(activeScenario === null ? [el("span", { class: "custom" }, "Réglages personnalisés")] : []),
  );
  const pill = $("balance");
  const audited = (spec.flows ?? []).length > 0;
  pill.className = `pill ${runError ? "bad" : audited ? "ok" : ""}`;
  pill.textContent = runError ? `⚠ ${runError}` : audited ? "✓ Comptes équilibrés à chaque pas" : "Pas de flux déclarés, pas de contrôle comptable";
  const firstYear = ORIGINAL.view?.start_year;
  $("subtitle").textContent = firstYear !== undefined
    ? `De ${firstYear} à ${timeLabel(STEPS - 1)}, par pas d'un ${spec.time_unit ?? "pas"}`
    : `${fmt(totalYears())} ans simulés, par pas d'un ${spec.time_unit ?? "pas"}`;
  $("ref-label").textContent = spec.view?.reference_label ?? "réglages d'origine";
  renderSaveState();
}

function renderAll() {
  renderHeader();
  renderGraph();
  renderInspector();
  renderPanel();
}

// ---------------------------------------------------------------- démarrage

$("balance").addEventListener("click", () => select(null));
for (const button of document.querySelectorAll<HTMLButtonElement>("#canvas-view button"))
  button.addEventListener("click", () => setCanvasView(button.dataset.view as "graph" | "json"));
$("guide").addEventListener("click", () => select(null));
$("map-box").addEventListener("toggle", renderPanel);
$("add-var").addEventListener("click", () => addNode("var"));
$("add-param").addEventListener("click", () => addNode("param"));
initCanvasEvents();
readLocal();
setAsideStaleDrafts();
writeLocal();
registerImports();
try {
  const last = localStorage.getItem(`${LOCAL_KEY}/dernier`);
  if (last && MODELS[last]) modelKey = last;
} catch { /* sans stockage, on ouvre le modèle par défaut */ }
initSaving();
renderPicker();
$<HTMLSelectElement>("model").addEventListener("change", (ev) => loadModel((ev.target as HTMLSelectElement).value));
loadModel(modelKey);
void connectStore();
requestAnimationFrame(() => fit("start"));
