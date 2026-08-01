/**
 * Safe expression language for calculated values and rich visibility rules.
 *
 * A tiny parser + AST evaluator — schemas NEVER execute arbitrary code.
 * Grammar (JS-like, whitelisted):
 *
 *   literals   1  2.5  'text'  "text"  true  false  null
 *   paths      price   customer.name   items.*.qty   (missing → null)
 *   operators  + - * / %   == != > >= < <=   && || !   ( )
 *   functions  if(c,a,b) min max round floor ceil abs len sum avg
 *              concat number string contains empty
 *
 * Paths resolve through a host-supplied resolver, so engines can scope them
 * (e.g. row-local first inside repeatable groups). `*` fans out over arrays.
 */

export class ExpressionError extends Error {
  constructor(
    message: string,
    readonly position: number,
  ) {
    super(message);
    this.name = 'ExpressionError';
  }
}

export type PathResolver = (path: string) => unknown;

export type CompiledExpression = (resolve: PathResolver) => unknown;

const MAX_LENGTH = 1000;
const MAX_TOKENS = 300;
const MAX_DEPTH = 40;

// ── tokenizer ─────────────────────────────────────────────────────────────

type Token =
  | { kind: 'num'; value: number; pos: number }
  | { kind: 'str'; value: string; pos: number }
  | { kind: 'ident'; value: string; pos: number }
  | { kind: 'op'; value: string; pos: number };

const OPERATORS = ['==', '!=', '>=', '<=', '&&', '||', '(', ')', ',', '+', '-', '*', '/', '%', '>', '<', '!', '.'];

function tokenize(source: string): Token[] {
  if (source.length > MAX_LENGTH) {
    throw new ExpressionError(`Expression longer than ${MAX_LENGTH} characters.`, 0);
  }
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i]!;
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9]/.test(ch)) {
      const match = /^\d+(\.\d+)?/.exec(source.slice(i))!;
      tokens.push({ kind: 'num', value: Number(match[0]), pos: i });
      i += match[0].length;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const end = source.indexOf(ch, i + 1);
      if (end === -1) throw new ExpressionError('Unterminated string.', i);
      tokens.push({ kind: 'str', value: source.slice(i + 1, end), pos: i });
      i = end + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const match = /^[A-Za-z_][A-Za-z0-9_-]*/.exec(source.slice(i))!;
      tokens.push({ kind: 'ident', value: match[0], pos: i });
      i += match[0].length;
      continue;
    }
    const op = OPERATORS.find((candidate) => source.startsWith(candidate, i));
    if (!op) throw new ExpressionError(`Unexpected character "${ch}".`, i);
    tokens.push({ kind: 'op', value: op, pos: i });
    i += op.length;
  }
  if (tokens.length > MAX_TOKENS) {
    throw new ExpressionError(`Expression has more than ${MAX_TOKENS} tokens.`, 0);
  }
  return tokens;
}

// ── parser (recursive descent → closure tree) ─────────────────────────────

type Node = (resolve: PathResolver) => unknown;

const FUNCTIONS: Record<string, (args: unknown[]) => unknown> = {
  if: (a) => (truthy(a[0]) ? a[1] : a[2]),
  min: (a) => Math.min(...flatNums(a)),
  max: (a) => Math.max(...flatNums(a)),
  round: (a) => {
    const digits = toNumber(a[1] ?? 0);
    const factor = 10 ** digits;
    return Math.round(toNumber(a[0]) * factor) / factor;
  },
  floor: (a) => Math.floor(toNumber(a[0])),
  ceil: (a) => Math.ceil(toNumber(a[0])),
  abs: (a) => Math.abs(toNumber(a[0])),
  len: (a) => {
    const value = a[0];
    if (typeof value === 'string' || Array.isArray(value)) return value.length;
    return 0;
  },
  sum: (a) => flatNums(a).reduce((total, n) => total + n, 0),
  avg: (a) => {
    const nums = flatNums(a);
    return nums.length === 0 ? 0 : nums.reduce((t, n) => t + n, 0) / nums.length;
  },
  concat: (a) => a.map((v) => (v === null || v === undefined ? '' : String(v))).join(''),
  number: (a) => toNumber(a[0]),
  string: (a) => (a[0] === null || a[0] === undefined ? '' : String(a[0])),
  contains: (a) => {
    const [haystack, needle] = a;
    if (typeof haystack === 'string') return haystack.includes(String(needle));
    if (Array.isArray(haystack)) return haystack.some((item) => looseEquals(item, needle));
    return false;
  },
  empty: (a) => {
    const value = a[0];
    if (value === null || value === undefined || value === '') return true;
    if (Array.isArray(value)) return value.length === 0;
    return false;
  },
};

class Parser {
  private index = 0;
  private depth = 0;

  constructor(private readonly tokens: Token[]) {}

  parse(): Node {
    const node = this.expression();
    if (this.index < this.tokens.length) {
      throw new ExpressionError('Unexpected trailing input.', this.peek()!.pos);
    }
    return node;
  }

  private peek(): Token | undefined { return this.tokens[this.index]; }

  private takeOp(...values: string[]): string | null {
    const token = this.peek();
    if (token?.kind === 'op' && values.includes(token.value)) {
      this.index++;
      return token.value;
    }
    return null;
  }

  private guard<T>(fn: () => T): T {
    if (++this.depth > MAX_DEPTH) throw new ExpressionError('Expression too deep.', 0);
    const result = fn();
    this.depth--;
    return result;
  }

  private expression(): Node { return this.or(); }

  private or(): Node {
    return this.guard(() => {
      let left = this.and();
      while (this.takeOp('||')) {
        const right = this.and();
        const prev = left;
        left = (r) => (truthy(prev(r)) ? true : truthy(right(r)));
      }
      return left;
    });
  }

  private and(): Node {
    return this.guard(() => {
      let left = this.equality();
      while (this.takeOp('&&')) {
        const right = this.equality();
        const prev = left;
        left = (r) => (truthy(prev(r)) ? truthy(right(r)) : false);
      }
      return left;
    });
  }

  private equality(): Node {
    return this.guard(() => {
      let left = this.comparison();
      let op: string | null;
      while ((op = this.takeOp('==', '!='))) {
        const right = this.comparison();
        const prev = left;
        const wanted = op === '==';
        left = (r) => looseEquals(prev(r), right(r)) === wanted;
      }
      return left;
    });
  }

  private comparison(): Node {
    return this.guard(() => {
      let left = this.additive();
      let op: string | null;
      while ((op = this.takeOp('>=', '<=', '>', '<'))) {
        const right = this.additive();
        const prev = left;
        const kind = op;
        left = (r) => {
          const a = toNumber(prev(r));
          const b = toNumber(right(r));
          switch (kind) {
            case '>': return a > b;
            case '>=': return a >= b;
            case '<': return a < b;
            default: return a <= b;
          }
        };
      }
      return left;
    });
  }

  private additive(): Node {
    return this.guard(() => {
      let left = this.multiplicative();
      let op: string | null;
      while ((op = this.takeOp('+', '-'))) {
        const right = this.multiplicative();
        const prev = left;
        const plus = op === '+';
        left = (r) => {
          const a = prev(r);
          const b = right(r);
          if (plus && (typeof a === 'string' || typeof b === 'string')) {
            return `${a ?? ''}${b ?? ''}`;
          }
          return plus ? toNumber(a) + toNumber(b) : toNumber(a) - toNumber(b);
        };
      }
      return left;
    });
  }

  private multiplicative(): Node {
    return this.guard(() => {
      let left = this.unary();
      let op: string | null;
      while ((op = this.takeOp('*', '/', '%'))) {
        const right = this.unary();
        const prev = left;
        const kind = op;
        left = (r) => {
          const a = toNumber(prev(r));
          const b = toNumber(right(r));
          if (kind === '*') return a * b;
          if (kind === '/') return b === 0 ? null : a / b;
          return b === 0 ? null : a % b;
        };
      }
      return left;
    });
  }

  private unary(): Node {
    return this.guard(() => {
      if (this.takeOp('!')) {
        const operand = this.unary();
        return (r) => !truthy(operand(r));
      }
      if (this.takeOp('-')) {
        const operand = this.unary();
        return (r) => -toNumber(operand(r));
      }
      return this.primary();
    });
  }

  private primary(): Node {
    const token = this.peek();
    if (!token) throw new ExpressionError('Unexpected end of expression.', 0);

    if (token.kind === 'num') { this.index++; return () => token.value; }
    if (token.kind === 'str') { this.index++; return () => token.value; }
    if (this.takeOp('(')) {
      const inner = this.expression();
      if (!this.takeOp(')')) throw new ExpressionError('Missing closing parenthesis.', token.pos);
      return inner;
    }
    if (token.kind === 'ident') {
      this.index++;
      if (token.value === 'true') return () => true;
      if (token.value === 'false') return () => false;
      if (token.value === 'null') return () => null;

      // function call
      if (this.takeOp('(')) {
        const fn = FUNCTIONS[token.value];
        if (!fn) throw new ExpressionError(`Unknown function "${token.value}".`, token.pos);
        const args: Node[] = [];
        if (!this.takeOp(')')) {
          do {
            args.push(this.expression());
          } while (this.takeOp(','));
          if (!this.takeOp(')')) throw new ExpressionError('Missing closing parenthesis.', token.pos);
        }
        return (r) => fn(args.map((arg) => arg(r)));
      }

      // data path: ident ('.' (ident | *))*
      let path = token.value;
      while (this.takeOp('.')) {
        const next = this.peek();
        if (next?.kind === 'ident') {
          path += `.${next.value}`;
          this.index++;
        } else if (next?.kind === 'op' && next.value === '*') {
          path += '.*';
          this.index++;
        } else {
          throw new ExpressionError('Invalid path segment.', next?.pos ?? token.pos);
        }
      }
      return (resolve) => resolve(path);
    }
    throw new ExpressionError(`Unexpected token "${token.value}".`, token.pos);
  }
}

// ── coercion helpers ──────────────────────────────────────────────────────

function truthy(value: unknown): boolean {
  return value !== null && value !== undefined && value !== false && value !== '' && value !== 0;
}

function toNumber(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'boolean') return value ? 1 : 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function flatNums(args: unknown[]): number[] {
  return args.flatMap((value) => (Array.isArray(value) ? value : [value])).map(toNumber);
}

function looseEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  return String(a) === String(b);
}

// ── public API ────────────────────────────────────────────────────────────

const cache = new Map<string, CompiledExpression>();

/** Compiles an expression (cached). Throws `ExpressionError` on bad syntax. */
export function compileExpression(source: string): CompiledExpression {
  const cached = cache.get(source);
  if (cached) return cached;
  const node = new Parser(tokenize(source)).parse();
  const compiled: CompiledExpression = (resolve) => {
    try {
      return node(resolve);
    } catch {
      return null; // runtime faults degrade to null, never throw at render time
    }
  };
  cache.set(source, compiled);
  return compiled;
}

/** One-shot evaluation against a data object (dot paths, `*` over arrays). */
export function evaluateExpression(source: string, data: Record<string, unknown>): unknown {
  return compileExpression(source)(makeDataResolver(data));
}

/** Builds a resolver over plain data. `a.*.b` collects across array rows. */
export function makeDataResolver(data: Record<string, unknown>): PathResolver {
  return (path) => resolvePath(data, path.split('.'));
}

function resolvePath(scope: unknown, segments: string[]): unknown {
  let current: unknown[] = [scope];
  for (const segment of segments) {
    if (segment === '__proto__' || segment === 'constructor' || segment === 'prototype') {
      return null; // never walk the prototype chain
    }
    const next: unknown[] = [];
    for (const item of current) {
      if (item === null || typeof item !== 'object') continue;
      if (segment === '*') {
        if (Array.isArray(item)) next.push(...item);
      } else if (Object.prototype.hasOwnProperty.call(item, segment)) {
        next.push((item as Record<string, unknown>)[segment]);
      }
    }
    current = next;
  }
  if (current.length === 0) return null;
  return segments.includes('*') ? current : current[0];
}

/** Syntax check without evaluating — used by schema validation/designers. */
export function checkExpression(source: string): ExpressionError | null {
  try {
    new Parser(tokenize(source)).parse();
    return null;
  } catch (error) {
    return error instanceof ExpressionError
      ? error
      : new ExpressionError(String(error), 0);
  }
}
