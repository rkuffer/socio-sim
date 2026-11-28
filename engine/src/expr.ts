/**
 * Petit langage d'expressions arithmétiques utilisé par les fichiers de modèle.
 *
 * Il accepte les nombres, les identifiants, + - * / ^, les comparaisons (qui
 * valent 1 ou 0), les parenthèses et une liste fixe de fonctions. Une
 * expression est analysée en arbre, jamais évaluée comme du JavaScript : un
 * fichier de modèle ne peut donc pas exécuter de code arbitraire.
 */

export type Ast =
  | { kind: "num"; value: number }
  | { kind: "id"; name: string }
  | { kind: "neg"; arg: Ast }
  | { kind: "bin"; op: string; left: Ast; right: Ast }
  | { kind: "call"; fn: string; args: Ast[] };

export class ExprError extends Error {}

const FUNCTIONS: Record<string, { arity: number; impl: (...a: number[]) => number }> = {
  min: { arity: 2, impl: Math.min },
  max: { arity: 2, impl: Math.max },
  exp: { arity: 1, impl: Math.exp },
  log: { arity: 1, impl: Math.log },
  abs: { arity: 1, impl: Math.abs },
  sqrt: { arity: 1, impl: Math.sqrt },
  /** if(condition, alors, sinon) — les deux branches sont évaluées. */
  if: { arity: 3, impl: (c, a, b) => (c !== 0 ? a : b) },
  /** step(x, x0) vaut 1 dès que x atteint x0, 0 avant. */
  step: { arity: 2, impl: (x, x0) => (x >= x0 ? 1 : 0) },
  clamp: { arity: 3, impl: (x, lo, hi) => Math.min(hi, Math.max(lo, x)) },
  // Agrégations : elles prennent une grandeur détaillée par tranche et rendent un seul nombre.
  // Leur calcul est fait dans compile(), ces entrées ne servent qu'à l'analyse.
  mean: { arity: 1, impl: () => NaN },
  total: { arity: 1, impl: () => NaN },
  gini: { arity: 1, impl: () => NaN },
  at: { arity: 2, impl: () => NaN },
  top_share: { arity: 2, impl: () => NaN },
  bottom_share: { arity: 2, impl: () => NaN },
};
const AGGREGATES = new Set(["mean", "total", "gini", "at", "top_share", "bottom_share"]);

const BINARY: Record<string, { prec: number; rightAssoc?: boolean; impl: (a: number, b: number) => number }> = {
  "<": { prec: 1, impl: (a, b) => (a < b ? 1 : 0) },
  "<=": { prec: 1, impl: (a, b) => (a <= b ? 1 : 0) },
  ">": { prec: 1, impl: (a, b) => (a > b ? 1 : 0) },
  ">=": { prec: 1, impl: (a, b) => (a >= b ? 1 : 0) },
  "==": { prec: 1, impl: (a, b) => (a === b ? 1 : 0) },
  "!=": { prec: 1, impl: (a, b) => (a !== b ? 1 : 0) },
  "+": { prec: 2, impl: (a, b) => a + b },
  "-": { prec: 2, impl: (a, b) => a - b },
  "*": { prec: 3, impl: (a, b) => a * b },
  "/": { prec: 3, impl: (a, b) => a / b },
  "^": { prec: 5, rightAssoc: true, impl: (a, b) => a ** b },
};
const NEG_PREC = 4; // plus prioritaire que * mais moins que ^ : -a^b = -(a^b)

const TOKEN = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)|(<=|>=|==|!=|[-+*/^()<>,]))/y;

type Token = { type: "num" | "id" | "op" | "end"; text: string; pos: number };

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  TOKEN.lastIndex = 0;
  let pos = 0;
  while (pos < src.length) {
    if (/^\s*$/.test(src.slice(pos))) break;
    TOKEN.lastIndex = pos;
    const m = TOKEN.exec(src);
    if (!m) throw new ExprError(`Caractère inattendu à la position ${pos} dans "${src}"`);
    const type = m[1] !== undefined ? "num" : m[2] !== undefined ? "id" : "op";
    tokens.push({ type, text: m[1] ?? m[2] ?? m[3]!, pos });
    pos = TOKEN.lastIndex;
  }
  tokens.push({ type: "end", text: "", pos: src.length });
  return tokens;
}

export function parse(src: string): Ast {
  const tokens = tokenize(src);
  let i = 0;
  const peek = () => tokens[i]!;
  const next = () => tokens[i++]!;
  const fail = (msg: string): never => {
    throw new ExprError(`${msg} à la position ${peek().pos} dans "${src}"`);
  };
  const expect = (text: string) => {
    if (peek().text !== text) fail(`"${text}" attendu`);
    next();
  };

  function primary(): Ast {
    const tok = next();
    if (tok.type === "num") return { kind: "num", value: Number(tok.text) };
    if (tok.type === "id") {
      if (peek().text !== "(") return { kind: "id", name: tok.text };
      const fn = FUNCTIONS[tok.text];
      if (!fn) throw new ExprError(`Fonction inconnue "${tok.text}" dans "${src}"`);
      next();
      const args: Ast[] = [];
      if (peek().text !== ")") {
        do args.push(expression(0));
        while (peek().text === "," && next());
      }
      expect(")");
      if (args.length !== fn.arity)
        throw new ExprError(`${tok.text}() prend ${fn.arity} argument(s), ${args.length} fourni(s) dans "${src}"`);
      return { kind: "call", fn: tok.text, args };
    }
    if (tok.text === "(") {
      const inner = expression(0);
      expect(")");
      return inner;
    }
    if (tok.text === "-") return { kind: "neg", arg: expression(NEG_PREC) };
    if (tok.text === "+") return expression(NEG_PREC);
    i--;
    return fail(tok.type === "end" ? "Fin d'expression inattendue" : `"${tok.text}" inattendu`);
  }

  function expression(minPrec: number): Ast {
    let left = primary();
    for (;;) {
      const op = BINARY[peek().text];
      if (peek().type !== "op" || !op || op.prec < minPrec) return left;
      const text = next().text;
      const right = expression(op.rightAssoc ? op.prec : op.prec + 1);
      left = { kind: "bin", op: text, left, right };
    }
  }

  const ast = expression(0);
  if (peek().type !== "end") fail(`"${peek().text}" inattendu`);
  return ast;
}

/** Noms lus par une expression. */
export function dependencies(ast: Ast, into = new Set<string>()): Set<string> {
  switch (ast.kind) {
    case "id":
      into.add(ast.name);
      break;
    case "neg":
      dependencies(ast.arg, into);
      break;
    case "bin":
      dependencies(ast.left, into);
      dependencies(ast.right, into);
      break;
    case "call":
      for (const a of ast.args) dependencies(a, into);
      break;
  }
  return into;
}

/** Valeurs en cours : `s` pour les grandeurs à un seul nombre, `v` pour celles détaillées par tranche. */
export interface Ctx {
  s: Float64Array;
  v: Float64Array[];
}
/** Une formule compilée. `i` est le numéro de la tranche ; il est ignoré par une formule sans détail. */
export type Compiled = (ctx: Ctx, i: number) => number;

export interface Scope {
  /** Où lire un nom, et sur quelle dimension il est détaillé (`null` : un seul nombre). */
  resolve(name: string): { slot: number; dim: string | null };
  /** Poids de chaque tranche d'une dimension. */
  weights(dim: string): Float64Array;
}

/**
 * Transforme un arbre en fonction. Renvoie aussi la dimension du résultat :
 * une opération entre une grandeur détaillée et un nombre s'applique tranche
 * par tranche ; deux grandeurs détaillées doivent l'être sur la même dimension.
 */
export function compile(ast: Ast, scope: Scope): { fn: Compiled; dim: string | null } {
  const merge = (a: string | null, b: string | null) => {
    if (a && b && a !== b)
      throw new ExprError(`Impossible de combiner une grandeur détaillée par "${a}" avec une autre détaillée par "${b}"`);
    return a ?? b;
  };
  switch (ast.kind) {
    case "num": {
      const v = ast.value;
      return { fn: () => v, dim: null };
    }
    case "id": {
      const { slot, dim } = scope.resolve(ast.name);
      return dim ? { fn: (ctx, i) => ctx.v[slot]![i]!, dim } : { fn: (ctx) => ctx.s[slot]!, dim: null };
    }
    case "neg": {
      const arg = compile(ast.arg, scope);
      return { fn: (ctx, i) => -arg.fn(ctx, i), dim: arg.dim };
    }
    case "bin": {
      const impl = BINARY[ast.op]!.impl;
      const left = compile(ast.left, scope);
      const right = compile(ast.right, scope);
      const l = left.fn, r = right.fn;
      const dim = merge(left.dim, right.dim);
      // Les quatre opérations courantes ont leur propre fonction : c'est nettement plus rapide
      // que de passer par `impl`, et ce sont elles qui font l'essentiel du temps de calcul.
      switch (ast.op) {
        case "+": return { fn: (ctx, i) => l(ctx, i) + r(ctx, i), dim };
        case "-": return { fn: (ctx, i) => l(ctx, i) - r(ctx, i), dim };
        case "*": return { fn: (ctx, i) => l(ctx, i) * r(ctx, i), dim };
        case "/": return { fn: (ctx, i) => l(ctx, i) / r(ctx, i), dim };
      }
      return { fn: (ctx, i) => impl(l(ctx, i), r(ctx, i)), dim };
    }
    case "call": {
      const args = ast.args.map((a) => compile(a, scope));
      if (AGGREGATES.has(ast.fn)) return { fn: aggregate(ast.fn, args, scope), dim: null };
      const impl = FUNCTIONS[ast.fn]!.impl;
      const fns = args.map((a) => a.fn);
      const dim = args.reduce<string | null>((d, a) => merge(d, a.dim), null);
      if (fns.length === 1) return { fn: (ctx, i) => impl(fns[0]!(ctx, i)), dim };
      const [f0, f1, f2] = fns;
      if (fns.length === 2) return { fn: (ctx, i) => impl(f0!(ctx, i), f1!(ctx, i)), dim };
      return { fn: (ctx, i) => impl(f0!(ctx, i), f1!(ctx, i), f2!(ctx, i)), dim };
    }
  }
}

function aggregate(name: string, args: { fn: Compiled; dim: string | null }[], scope: Scope): Compiled {
  const [x, k] = args;
  if (!x!.dim) throw new ExprError(`${name}() attend une grandeur détaillée par tranche, pas un nombre seul`);
  if (k?.dim) throw new ExprError(`Le second argument de ${name}() doit être un nombre seul`);
  const w = scope.weights(x!.dim);
  const n = w.length;
  const f = x!.fn;
  const weight = w.reduce((a, b) => a + b, 0);
  const total: Compiled = (ctx) => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += w[i]! * f(ctx, i);
    return sum;
  };
  /** Part du total portée par les tranches de `from` à `to` exclu. */
  const share = (ctx: Ctx, from: number, to: number) => {
    let part = 0, all = 0;
    for (let i = 0; i < n; i++) {
      const v = w[i]! * f(ctx, i);
      all += v;
      if (i >= from && i < to) part += v;
    }
    return all === 0 ? 0 : part / all;
  };
  const count = (ctx: Ctx) => Math.min(n, Math.max(0, Math.round(k!.fn(ctx, 0))));
  switch (name) {
    case "total":
      return total;
    case "mean":
      return (ctx) => total(ctx, 0) / weight;
    case "at": // at(x, 3) : la valeur de la 3e tranche
      return (ctx) => f(ctx, Math.min(n - 1, Math.max(0, Math.round(k!.fn(ctx, 0)) - 1)));
    case "top_share": // part du total portée par les k tranches du haut
      return (ctx) => share(ctx, n - count(ctx), n);
    case "bottom_share":
      return (ctx) => share(ctx, 0, count(ctx));
    default: // gini : 0 si tout le monde a autant, proche de 1 si une tranche a tout
      return (ctx) => {
        let gaps = 0, sum = 0;
        for (let i = 0; i < n; i++) {
          const xi = f(ctx, i);
          sum += w[i]! * xi;
          for (let j = 0; j < n; j++) gaps += w[i]! * w[j]! * Math.abs(xi - f(ctx, j));
        }
        return sum === 0 ? 0 : gaps / (2 * weight * sum);
      };
  }
}
