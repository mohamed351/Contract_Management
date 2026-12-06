/**
 * Minimal OData v4 `$filter` parser.
 *
 * Covers what ArGrid (components/grid/odata.ts) and react-my-report emit:
 *   eq ne gt ge lt le · and or not · ( … )
 *   contains / startswith / endswith / substringof (v2)
 *   tolower(x) / toupper(x) / cast(x, 'Edm.String')
 *   literals: 'string' (with '' escapes), numbers,
 *   true / false / null, ISO dates, GUIDs.
 */

export type Literal = string | number | boolean | null | Date;

export type Operand =
  | { kind: "field"; name: string; ignoreCase: boolean }
  | { kind: "literal"; value: Literal };

export type FilterNode =
  | { kind: "and" | "or"; left: FilterNode; right: FilterNode }
  | { kind: "not"; node: FilterNode }
  | { kind: "compare"; op: CompareOp; left: Operand; right: Operand }
  | { kind: "func"; fn: StringFn; field: Operand; value: Operand };

export type CompareOp = "eq" | "ne" | "gt" | "ge" | "lt" | "le";
export type StringFn = "contains" | "startswith" | "endswith";

export class ODataError extends Error {
  status = 400 as const;
}

type Token =
  | { t: "str"; v: string }
  | { t: "num"; v: number }
  | { t: "date"; v: Date }
  | { t: "id"; v: string }
  | { t: "(" | ")" | "," };

const COMPARE = new Set(["eq", "ne", "gt", "ge", "lt", "le"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?/;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t" || c === "\n") { i++; continue; }
    if (c === "(" || c === ")" || c === ",") { out.push({ t: c }); i++; continue; }

    if (c === "'") {
      let v = "";
      i++;
      for (;;) {
        if (i >= src.length) throw new ODataError("Unterminated string literal in $filter");
        if (src[i] === "'") {
          if (src[i + 1] === "'") { v += "'"; i += 2; continue; }
          i++;
          break;
        }
        v += src[i++];
      }
      out.push({ t: "str", v });
      continue;
    }

    const rest = src.slice(i);
    const guid = GUID.exec(rest);
    if (guid) { out.push({ t: "str", v: guid[0] }); i += guid[0].length; continue; }
    const date = ISO_DATE.exec(rest);
    if (date && date[0].length >= 10) {
      const d = new Date(date[0]);
      if (Number.isNaN(d.getTime())) throw new ODataError(`Invalid date literal: ${date[0]}`);
      out.push({ t: "date", v: d });
      i += date[0].length;
      continue;
    }
    const num = /^-?\d+(\.\d+)?([eE][+-]?\d+)?[mMdDfFlL]?/.exec(rest);
    if (num) { out.push({ t: "num", v: parseFloat(num[0]) }); i += num[0].length; continue; }

    const id = /^[A-Za-z_$][\w$]*(\/[A-Za-z_$][\w$]*)*/.exec(rest);
    if (id) { out.push({ t: "id", v: id[0] }); i += id[0].length; continue; }

    throw new ODataError(`Unexpected character '${c}' in $filter at position ${i}`);
  }
  return out;
}

class Parser {
  private pos = 0;
  constructor(private readonly tokens: Token[]) {}

  parse(): FilterNode {
    const node = this.or();
    if (this.pos < this.tokens.length) throw new ODataError("Unexpected trailing tokens in $filter");
    return node;
  }

  private peek() { return this.tokens[this.pos]; }
  private next() { return this.tokens[this.pos++]; }
  private isKeyword(kw: string) {
    const t = this.peek();
    return t?.t === "id" && t.v.toLowerCase() === kw;
  }
  private expect(t: "(" | ")" | ",") {
    const tok = this.next();
    if (tok?.t !== t) throw new ODataError(`Expected '${t}' in $filter`);
  }

  private or(): FilterNode {
    let left = this.and();
    while (this.isKeyword("or")) { this.pos++; left = { kind: "or", left, right: this.and() }; }
    return left;
  }

  private and(): FilterNode {
    let left = this.unary();
    while (this.isKeyword("and")) { this.pos++; left = { kind: "and", left, right: this.unary() }; }
    return left;
  }

  private unary(): FilterNode {
    if (this.isKeyword("not")) { this.pos++; return { kind: "not", node: this.unary() }; }
    return this.primary();
  }

  private primary(): FilterNode {
    const t = this.peek();
    if (t?.t === "(") {
      this.pos++;
      const node = this.or();
      this.expect(")");
      return node;
    }
    if (t?.t === "id") {
      const name = t.v.toLowerCase();
      if (["contains", "startswith", "endswith", "substringof"].includes(name) && this.tokens[this.pos + 1]?.t === "(") {
        this.pos += 2;
        let a = this.operand();
        this.expect(",");
        let b = this.operand();
        this.expect(")");
        if (name === "substringof") [a, b] = [b, a]; // v2: substringof('val', Field)
        const node: FilterNode = { kind: "func", fn: name === "substringof" ? "contains" : (name as StringFn), field: a, value: b };
        // Tolerate `contains(...) eq true|false`
        const after = this.peek();
        if (after?.t === "id" && (after.v === "eq" || after.v === "ne")) {
          this.pos++;
          const rhs = this.operand();
          if (rhs.kind !== "literal" || typeof rhs.value !== "boolean") throw new ODataError("Expected boolean after function comparison");
          return (after.v === "eq") === rhs.value ? node : { kind: "not", node };
        }
        return node;
      }
    }
    const left = this.operand();
    const op = this.next();
    if (op?.t !== "id" || !COMPARE.has(op.v.toLowerCase())) throw new ODataError("Expected comparison operator in $filter");
    const right = this.operand();
    return { kind: "compare", op: op.v.toLowerCase() as CompareOp, left, right };
  }

  private operand(): Operand {
    const t = this.next();
    if (!t) throw new ODataError("Unexpected end of $filter");
    switch (t.t) {
      case "str": return { kind: "literal", value: t.v };
      case "num": return { kind: "literal", value: t.v };
      case "date": return { kind: "literal", value: t.v };
      case "id": {
        const lower = t.v.toLowerCase();
        if (lower === "true" || lower === "false") return { kind: "literal", value: lower === "true" };
        if (lower === "null") return { kind: "literal", value: null };
        if (lower === "datetime" || lower === "datetimeoffset" || lower === "guid") {
          const s = this.next();
          if (s?.t !== "str") throw new ODataError(`Expected string after ${t.v}`);
          return { kind: "literal", value: lower === "guid" ? s.v : new Date(s.v) };
        }
        if ((lower === "tolower" || lower === "toupper" || lower === "trim") && this.peek()?.t === "(") {
          this.pos++;
          const inner = this.operand();
          this.expect(")");
          return inner.kind === "field" ? { ...inner, ignoreCase: true } : inner;
        }
        if (lower === "cast" && this.peek()?.t === "(") {
          this.pos++;
          const inner = this.operand();
          if (this.peek()?.t === ",") { this.pos++; this.operand(); }
          this.expect(")");
          return inner;
        }
        return { kind: "field", name: t.v, ignoreCase: false };
      }
      default:
        throw new ODataError(`Unexpected '${t.t}' in $filter`);
    }
  }
}

export function parseFilter(src: string): FilterNode {
  return new Parser(tokenize(src)).parse();
}
