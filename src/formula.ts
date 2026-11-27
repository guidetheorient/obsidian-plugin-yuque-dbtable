/**
 * 极简公式求值器：支持 {字段名} 引用、四则运算、比较、字符串拼接 &
 * 函数：SUM AVG MIN MAX ROUND ABS IF AND OR NOT CONCAT LEN TODAY NOW YEAR MONTH DAY
 */

type Resolver = (name: string) => any;

interface Tok {
  t: "num" | "str" | "ref" | "id" | "op";
  v: string;
}

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === "{") {
      const j = src.indexOf("}", i);
      if (j === -1) throw new Error("unclosed ref");
      out.push({ t: "ref", v: src.slice(i + 1, j).trim() });
      i = j + 1;
      continue;
    }
    if (c === '"' || c === "'") {
      const j = src.indexOf(c, i + 1);
      const s = j === -1 ? src.slice(i + 1) : src.slice(i + 1, j);
      out.push({ t: "str", v: s });
      i = j === -1 ? src.length : j + 1;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      out.push({ t: "num", v: src.slice(i, j) });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      out.push({ t: "id", v: src.slice(i, j) });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (["<=", ">=", "!=", "==", "<>"].includes(two)) {
      out.push({ t: "op", v: two === "<>" ? "!=" : two === "==" ? "=" : two });
      i += 2;
      continue;
    }
    out.push({ t: "op", v: c });
    i++;
  }
  return out;
}

export function evalFormula(src: string, resolve: Resolver): any {
  if (!src || !src.trim()) return "";
  const toks = tokenize(src);
  let p = 0;

  const peek = () => toks[p];
  const eat = (v?: string) => {
    const t = toks[p];
    if (!t) return undefined;
    if (v && t.v !== v) return undefined;
    p++;
    return t;
  };

  const num = (v: any) => {
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    const n = parseFloat(String(v ?? "").replace(/[^\d.\-]/g, ""));
    return isNaN(n) ? 0 : n;
  };
  const str = (v: any) => (v === undefined || v === null ? "" : String(v));

  function parseExpr(): any {
    let left = parseAdd();
    while (peek()?.t === "op" && ["=", "!=", "<", ">", "<=", ">="].includes(peek().v)) {
      const op = eat()!.v;
      const right = parseAdd();
      switch (op) {
        case "=":
          left = String(left) === String(right) || num(left) === num(right);
          break;
        case "!=":
          left = !(String(left) === String(right) || num(left) === num(right));
          break;
        case "<":
          left = num(left) < num(right);
          break;
        case ">":
          left = num(left) > num(right);
          break;
        case "<=":
          left = num(left) <= num(right);
          break;
        case ">=":
          left = num(left) >= num(right);
          break;
      }
    }
    return left;
  }

  function parseAdd(): any {
    let left = parseMul();
    while (peek()?.t === "op" && ["+", "-", "&"].includes(peek().v)) {
      const op = eat()!.v;
      const right = parseMul();
      if (op === "+") left = typeof left === "string" || typeof right === "string" ? str(left) + str(right) : num(left) + num(right);
      else if (op === "-") left = num(left) - num(right);
      else left = str(left) + str(right);
    }
    return left;
  }

  function parseMul(): any {
    let left = parseUnary();
    while (peek()?.t === "op" && ["*", "/", "%"].includes(peek().v)) {
      const op = eat()!.v;
      const right = parseUnary();
      if (op === "*") left = num(left) * num(right);
      else if (op === "/") left = num(right) === 0 ? 0 : num(left) / num(right);
      else left = num(right) === 0 ? 0 : num(left) % num(right);
    }
    return left;
  }

  function parseUnary(): any {
    if (peek()?.t === "op" && peek().v === "-") {
      eat();
      return -num(parseUnary());
    }
    if (peek()?.t === "op" && peek().v === "+") {
      eat();
      return num(parseUnary());
    }
    return parseAtom();
  }

  function parseAtom(): any {
    const t = peek();
    if (!t) throw new Error("unexpected end");
    if (t.t === "num") {
      eat();
      return parseFloat(t.v);
    }
    if (t.t === "str") {
      eat();
      return t.v;
    }
    if (t.t === "ref") {
      eat();
      return resolve(t.v);
    }
    if (t.t === "op" && t.v === "(") {
      eat();
      const v = parseExpr();
      eat(")");
      return v;
    }
    if (t.t === "id") {
      eat();
      const name = t.v.toUpperCase();
      if (peek()?.v === "(") {
        eat("(");
        const args: any[] = [];
        if (peek()?.v !== ")") {
          args.push(parseExpr());
          while (peek()?.v === ",") {
            eat(",");
            args.push(parseExpr());
          }
        }
        eat(")");
        return callFn(name, args, num, str);
      }
      if (name === "TRUE") return true;
      if (name === "FALSE") return false;
      return resolve(t.v);
    }
    throw new Error("bad token " + JSON.stringify(t));
  }

  const v = parseExpr();
  if (typeof v === "number" && !isFinite(v)) return "";
  return v;
}

function callFn(name: string, args: any[], num: (v: any) => number, str: (v: any) => string): any {
  const flat = args.flat ? args.flat() : args;
  switch (name) {
    case "SUM":
      return flat.reduce((a, b) => a + num(b), 0);
    case "AVG":
    case "AVERAGE":
      return flat.length ? flat.reduce((a, b) => a + num(b), 0) / flat.length : 0;
    case "MIN":
      return Math.min(...flat.map(num));
    case "MAX":
      return Math.max(...flat.map(num));
    case "ROUND": {
      const d = args.length > 1 ? num(args[1]) : 0;
      const f = Math.pow(10, d);
      return Math.round(num(args[0]) * f) / f;
    }
    case "ABS":
      return Math.abs(num(args[0]));
    case "IF":
      return args[0] ? args[1] : args[2];
    case "AND":
      return args.every(Boolean);
    case "OR":
      return args.some(Boolean);
    case "NOT":
      return !args[0];
    case "CONCAT":
      return flat.map(str).join("");
    case "LEN":
      return str(args[0]).length;
    case "UPPER":
      return str(args[0]).toUpperCase();
    case "LOWER":
      return str(args[0]).toLowerCase();
    case "TODAY": {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    }
    case "NOW":
      return Date.now();
    case "YEAR":
      return new Date(num(args[0])).getFullYear();
    case "MONTH":
      return new Date(num(args[0])).getMonth() + 1;
    case "DAY":
      return new Date(num(args[0])).getDate();
    default:
      throw new Error("unknown fn " + name);
  }
}
