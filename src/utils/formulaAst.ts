import type { MathNode as StoredNode, MathOperatorNode, RelationOp } from '../types/models';

export type { RelationOp };
export const RELATION_OPS: readonly RelationOp[] = ['=', '<', '>', '≤', '≥', '≈', '≠'];
export function isRelationOp(value: string): value is RelationOp {
  return (RELATION_OPS as readonly string[]).includes(value);
}

export type Slot = MathNode[];
export interface CharNode { type: 'char'; value: string }
export interface FuncNode { type: 'func'; name: 'sin' | 'cos' | 'tg' | 'ctg' | 'ln' | 'lg' | 'log' | 'arcsin' | 'arccos' | 'arctg' | 'arcctg' | 'sinh' | 'cosh' | 'tanh' | 'coth'; base?: Slot; arg: Slot }
export interface FracNode { type: 'frac'; num: Slot; den: Slot }
export interface SqrtNode { type: 'sqrt'; body: Slot; index?: Slot }
export interface SupNode { type: 'sup'; body: Slot }
export interface SubNode { type: 'sub'; body: Slot }
export interface VecNode { type: 'vec'; body: Slot }
export interface AbsNode { type: 'abs'; body: Slot }
export interface ParenNode { type: 'paren'; body: Slot; bracket?: 'round' | 'square' }
export interface GroupNode { type: 'group'; body: Slot }
export interface DiffNode { type: 'diff'; target: Slot; variable?: Slot }
export interface IntegralNode { type: 'integral'; target: Slot; variable?: Slot }
export interface SumNode { type: 'sum'; top: Slot; fromVar: Slot; fromVal: Slot; target: Slot; symbol?: '=' | '→' }
export interface LimitNode { type: 'limit'; variable: Slot; to: Slot; target: Slot }

export type MathNode =
  | CharNode
  | FuncNode
  | FracNode
  | SqrtNode
  | SupNode
  | SubNode
  | VecNode
  | AbsNode
  | ParenNode
  | GroupNode
  | DiffNode
  | IntegralNode
  | SumNode
  | LimitNode;
export interface Cursor { path: string[]; index: number }
export type Direction = 'left' | 'right' | 'up' | 'down';

export function serializeAst(nodes: Slot): string {
  return nodes.map(n => {
    switch (n.type) {
      case 'char': return n.value === '−' ? '-' : n.value;
      case 'func': return n.base !== undefined ? `${n.name}_(${serializeAst(n.base)})(${serializeAst(n.arg)})` : `${n.name}(${serializeAst(n.arg)})`;
      case 'frac': return `frac(${serializeAst(n.num)},${serializeAst(n.den)})`;
      case 'sqrt': return n.index !== undefined ? `root(${serializeAst(n.index)},${serializeAst(n.body)})` : `sqrt(${serializeAst(n.body)})`;
      case 'sup': return `^(${serializeAst(n.body)})`;
      case 'sub': return `_(${serializeAst(n.body)})`;
      case 'vec': return `vec(${serializeAst(n.body)})`;
      case 'abs': return `abs(${serializeAst(n.body)})`;
      case 'paren': return n.bracket === 'square' ? `[${serializeAst(n.body)}]` : `(${serializeAst(n.body)})`;
      case 'group': return `group(${serializeAst(n.body)})`;
      case 'diff': return n.variable !== undefined ? `diff(${serializeAst(n.target)},${serializeAst(n.variable)})` : `diff(${serializeAst(n.target)})`;
      case 'integral': return n.variable !== undefined ? `int(${serializeAst(n.target)},${serializeAst(n.variable)})` : `int(${serializeAst(n.target)})`;
      case 'sum': return `sum(${serializeAst(n.top)},${serializeAst(n.fromVar)},${serializeAst(n.fromVal)},${serializeAst(n.target)})`;
      case 'limit': return `lim(${serializeAst(n.variable)},${serializeAst(n.to)},${serializeAst(n.target)})`;
    }
  }).join('');
}

const aliases: Record<string, string> = { alpha: 'α', beta: 'β', gamma: 'γ', Delta: 'Δ', epsilon: 'ε', eta: 'η', lambda: 'λ', mu: 'μ', nu: 'ν', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω', Omega: 'Ω' };
const tokenRegex = /(?:lambda|alpha|beta|gamma|Delta|epsilon|eta|nu|mu|pi|rho|sigma|tau|phi|omega|Omega|frac|sqrt|root|vec|abs|group|arcsin|arccos|arcctg|arctg|sinh|cosh|tanh|coth|sin|cos|ctg|tg|log|ln|lg|diff|integral|int|limit|lim|sum|\d+(?:\.\d+)?|[A-Za-z]|[\p{Script=Greek}]|[\p{Script=Cyrillic}]|[\s=+\-−·×*,./^_()\[\]|±∞√°%→<>≤≥≈≠!'])/gu;

export function deserializeAst(text: string): Slot {
  const tokens: string[] = []; let end = 0;
  for (const m of text.matchAll(tokenRegex)) { if (text.slice(end, m.index).trim()) throw new Error('Неизвестный символ формулы'); tokens.push(m[0]); end = (m.index ?? 0) + m[0].length; }
  if (text.slice(end).trim()) throw new Error('Неизвестный символ формулы');
  let p = 0; const peek = () => tokens[p]; const take = () => tokens[p++];
  const expect = (s: string) => { if (take() !== s) throw new Error(`Ожидался символ ${s}`); };
  const seq = (stops: string[] = []): Slot => {
    const a: Slot = []; while (p < tokens.length && !stops.includes(peek())) {
      const t = take();
      if (['=', '<', '>', '≤', '≥', '≈', '≠', '+', '-', '−', '·', '×', '±', ','].includes(t)) { a.push({ type: 'char', value: t }); continue; }
      if (t === '^' || t === '_') { let body: Slot; if (peek() === '(') { take(); body = seq([')']); expect(')'); } else body = [atom(take())]; a.push({ type: t === '^' ? 'sup' : 'sub', body }); continue; }
      p--; a.push(atom());
    } return a;
  };
  const atom = (given?: string): MathNode => {
    const t = given ?? take();
    if (t === 'frac') { expect('('); const num = seq([',']); expect(','); const den = seq([')']); expect(')'); return { type: 'frac', num, den }; }
    if (t === 'root') { expect('('); const index = seq([',']); expect(','); const body = seq([')']); expect(')'); return { type: 'sqrt', index, body }; }
    if (t === 'sqrt' || t === '√') { let index: Slot | undefined; if (peek() === '[') { take(); index = seq([']']); expect(']'); } if (peek() === '(') { take(); const body = seq([')']); expect(')'); return { type: 'sqrt', ...(index !== undefined ? { index } : {}), body }; } return { type: 'sqrt', ...(index !== undefined ? { index } : {}), body: [atom()] }; }
    if (t === 'diff') {
      expect('(');
      const target = seq([',', ')']);
      let variable: Slot | undefined;
      if (peek() === ',') { take(); variable = seq([')']); }
      expect(')');
      return { type: 'diff', target, ...(variable !== undefined ? { variable } : {}) };
    }
    if (t === 'integral' || t === 'int') {
      expect('(');
      const target = seq([',', ')']);
      let variable: Slot | undefined;
      if (peek() === ',') { take(); variable = seq([')']); }
      expect(')');
      return { type: 'integral', target, ...(variable !== undefined ? { variable } : {}) };
    }
    if (t === 'sum') {
      expect('(');
      const top = seq([',']); expect(',');
      const fromVar = seq([',']); expect(',');
      const fromVal = seq([',']); expect(',');
      const target = seq([')']); expect(')');
      return { type: 'sum', top, fromVar, fromVal, target };
    }
    if (t === 'limit' || t === 'lim') {
      expect('(');
      const variable = seq([',']); expect(',');
      const to = seq([',']); expect(',');
      const target = seq([')']); expect(')');
      return { type: 'limit', variable, to, target };
    }
    if (t === 'vec' || t === 'abs' || t === 'group') { expect('('); const body = seq([')']); expect(')'); return { type: t, body } as VecNode | AbsNode | GroupNode; }
    if (t === '(') { const body = seq([')']); expect(')'); return { type: 'paren', body }; }
    if (t === '[') { const body = seq([']']); expect(']'); return { type: 'paren', body, bracket: 'square' }; }
    if (['sin', 'cos', 'tg', 'ctg', 'ln', 'lg', 'log', 'arcsin', 'arccos', 'arctg', 'arcctg', 'sinh', 'cosh', 'tanh', 'coth'].includes(t)) {
      let base: Slot | undefined;
      if (peek() === '_') { take(); if (peek() === '(') { take(); base = seq([')']); expect(')'); } else base = [atom()]; }
      else if (t === 'log') { base = []; }
      let arg: Slot;
      if (peek() === '(') { take(); arg = seq([')']); expect(')'); } else arg = p < tokens.length ? [atom()] : [];
      return { type: 'func', name: t as FuncNode['name'], ...(base !== undefined ? { base } : {}), arg };
    }
    return { type: 'char', value: aliases[t] ?? t };
  };
  return seq();
}

export function fromMathNodes(nodes: StoredNode[]): Slot {
  const out: Slot = [];
  for (const n of nodes) {
    if (n.type === 'symbol') {
      if (n.prefix) out.push({ type: 'char', value: n.prefix });
      const baseSlot: Slot = n.base ? [{ type: 'char', value: n.base }] : [];
      if (n.abs) {
        const absBody: Slot = n.vector ? [{ type: 'vec', body: baseSlot }] : [...baseSlot];
        if (n.sub) absBody.push({ type: 'sub', body: fromMathNodes(n.sub) });
        out.push({ type: 'abs', body: absBody });
        if (n.sup) out.push({ type: 'sup', body: fromMathNodes(n.sup) });
      } else {
        if (n.vector) out.push({ type: 'vec', body: baseSlot });
        else out.push(...baseSlot);
        if (n.sub) out.push({ type: 'sub', body: fromMathNodes(n.sub) });
        if (n.sup) out.push({ type: 'sup', body: fromMathNodes(n.sup) });
      }
    } else if (n.type === 'vec') {
      out.push({ type: 'vec', body: fromMathNodes(n.content) });
      if (n.sub) out.push({ type: 'sub', body: fromMathNodes(n.sub) });
      if (n.sup) out.push({ type: 'sup', body: fromMathNodes(n.sup) });
    } else if (n.type === 'group') {
      out.push({ type: 'group', body: fromMathNodes(n.content) });
      if (n.sub) out.push({ type: 'sub', body: fromMathNodes(n.sub) });
      if (n.sup) out.push({ type: 'sup', body: fromMathNodes(n.sup) });
    } else if (n.type === 'operator') {
      out.push({ type: 'char', value: n.value === '-' ? '−' : n.value });
    } else if (n.type === 'fraction') {
      out.push({ type: 'frac', num: fromMathNodes(n.num), den: fromMathNodes(n.den) });
      if (n.sup) out.push({ type: 'sup', body: fromMathNodes(n.sup) });
    } else if (n.type === 'root') {
      out.push({ type: 'sqrt', ...(n.index ? { index: fromMathNodes(n.index) } : {}), body: fromMathNodes(n.content) });
      if (n.sup) out.push({ type: 'sup', body: fromMathNodes(n.sup) });
    } else if (n.type === 'parens') {
      if (n.kind === 'round' && n.content.length === 0 && (n.sup || n.sub)) {
        if (n.sub) out.push({ type: 'sub', body: fromMathNodes(n.sub) });
        if (n.sup) out.push({ type: 'sup', body: fromMathNodes(n.sup) });
      } else {
        out.push(
          n.kind === 'abs'
            ? { type: 'abs', body: fromMathNodes(n.content) }
            : { type: 'paren', body: fromMathNodes(n.content), ...(n.kind === 'square' ? { bracket: 'square' as const } : {}) },
        );
        if (n.sub) out.push({ type: 'sub', body: fromMathNodes(n.sub) });
        if (n.sup) out.push({ type: 'sup', body: fromMathNodes(n.sup) });
      }
    } else if (n.type === 'func') {
      out.push({
        type: 'func',
        name: (['sin', 'cos', 'tg', 'ctg', 'ln', 'lg', 'log', 'arcsin', 'arccos', 'arctg', 'arcctg', 'sinh', 'cosh', 'tanh', 'coth'].includes(n.name) ? n.name : 'ln') as FuncNode['name'],
        ...(n.base ? { base: fromMathNodes(n.base) } : {}),
        arg: fromMathNodes(n.arg),
      });
      if (n.sup) out.push({ type: 'sup', body: fromMathNodes(n.sup) });
    } else if (n.type === 'diff') {
      out.push({ type: 'diff', target: fromMathNodes(n.target), ...(n.variable ? { variable: fromMathNodes(n.variable) } : {}) });
    } else if (n.type === 'integral') {
      out.push({ type: 'integral', target: fromMathNodes(n.target), ...(n.variable ? { variable: fromMathNodes(n.variable) } : {}) });
    } else if (n.type === 'sum') {
      out.push({
        type: 'sum',
        top: fromMathNodes(n.top),
        fromVar: fromMathNodes(n.fromVar),
        fromVal: fromMathNodes(n.fromVal),
        target: fromMathNodes(n.target),
        ...(n.symbol ? { symbol: n.symbol } : {}),
      });
    } else if (n.type === 'limit') {
      out.push({ type: 'limit', variable: fromMathNodes(n.variable), to: fromMathNodes(n.to), target: fromMathNodes(n.target) });
    }
  }
  return out;
}

const nodeId = () => `visual_${Math.random().toString(36).slice(2, 9)}`;

function toStored(nodes: Slot): StoredNode[] {
  const out: StoredNode[] = [];
  for (const n of nodes) {
    if (n.type === 'char') {
      if (['=', '<', '>', '≤', '≥', '≈', '≠', '+', '−', '-', '·', '×', '±'].includes(n.value)) {
        out.push({ id: nodeId(), type: 'operator', value: (n.value === '−' ? '-' : n.value) as MathOperatorNode['value'] });
      } else {
        out.push({ id: nodeId(), type: 'symbol', base: n.value });
      }
    } else if (n.type === 'frac') {
      out.push({ id: nodeId(), type: 'fraction', num: toStored(n.num), den: toStored(n.den) });
    } else if (n.type === 'sqrt') {
      out.push({ id: nodeId(), type: 'root', ...(n.index !== undefined ? { index: toStored(n.index) } : {}), content: toStored(n.body) });
    } else if (n.type === 'paren') {
      out.push({ id: nodeId(), type: 'parens', kind: n.bracket === 'square' ? 'square' : 'round', content: toStored(n.body) });
    } else if (n.type === 'abs') {
      out.push({ id: nodeId(), type: 'parens', kind: 'abs', content: toStored(n.body) });
    } else if (n.type === 'group') {
      out.push({ id: nodeId(), type: 'group', content: toStored(n.body) });
    } else if (n.type === 'func') {
      out.push({ id: nodeId(), type: 'func', name: n.name, ...(n.base !== undefined ? { base: toStored(n.base) } : {}), arg: toStored(n.arg) });
    } else if (n.type === 'diff') {
      out.push({ id: nodeId(), type: 'diff', target: toStored(n.target), ...(n.variable !== undefined ? { variable: toStored(n.variable) } : {}) });
    } else if (n.type === 'integral') {
      out.push({ id: nodeId(), type: 'integral', target: toStored(n.target), ...(n.variable !== undefined ? { variable: toStored(n.variable) } : {}) });
    } else if (n.type === 'sum') {
      out.push({
        id: nodeId(),
        type: 'sum',
        top: toStored(n.top),
        fromVar: toStored(n.fromVar),
        fromVal: toStored(n.fromVal),
        target: toStored(n.target),
        ...(n.symbol !== undefined ? { symbol: n.symbol } : {}),
      });
    } else if (n.type === 'limit') {
      out.push({ id: nodeId(), type: 'limit', variable: toStored(n.variable), to: toStored(n.to), target: toStored(n.target) });
    } else if (n.type === 'vec') {
      const body = toStored(n.body);
      if (body.length === 1 && body[0]?.type === 'symbol') {
        out.push({ ...body[0], vector: true });
      } else {
        out.push({ id: nodeId(), type: 'vec', content: body });
      }
    } else if (n.type === 'sup' || n.type === 'sub') {
      const prev = out[out.length - 1];
      const storedBody = toStored(n.body);
      const field = n.type === 'sup' ? 'sup' : 'sub';
      if (prev && (prev.type === 'symbol' || prev.type === 'parens' || prev.type === 'vec' || prev.type === 'group')) {
        prev[field] = storedBody;
      } else if (n.type === 'sup' && prev && (prev.type === 'func' || prev.type === 'root' || prev.type === 'fraction')) {
        prev.sup = storedBody;
      } else {
        out.push({ id: nodeId(), type: 'symbol', base: '', [field]: storedBody });
      }
    }
  }
  return out;
}

export function toMathNodes(nodes: Slot): StoredNode[] { return toStored(nodes); }

export function splitRelationEquation(nodes: Slot): { parts: Slot[]; relations: RelationOp[] } {
  const parts: Slot[] = [[]];
  const relations: RelationOp[] = [];
  for (const n of nodes) {
    if (n.type === 'char' && isRelationOp(n.value)) {
      relations.push(n.value);
      parts.push([]);
    } else {
      parts[parts.length - 1].push(n);
    }
  }
  return { parts, relations };
}

export function splitEquation(nodes: Slot): Slot[] {
  return splitRelationEquation(nodes).parts;
}

export function normalizeSymbolKey(raw: string): string {
  let s = raw.trim();
  while (s.startsWith('|') && s.endsWith('|') && s.length > 2) s = s.slice(1, -1).trim();
  if (s.startsWith('abs(') && s.endsWith(')')) s = s.slice(4, -1).trim();
  if (s.startsWith('Δvec(') && s.endsWith(')')) s = 'Δ' + s.slice(5, -1).trim();
  else if (s.startsWith('vec(') && s.endsWith(')')) s = s.slice(4, -1).trim();
  s = s.replace(/\^\([^)]*\)|\^[^\s_]+/g, '');
  s = s.replace(/_\([^)]*\)|_[^\s^]+/g, '');
  return s.trim();
}

function isPureNumericSlot(slot: Slot): boolean {
  return slot.length > 0 && slot.every(n => n.type === 'char' && /^[0-9.,+\-−]$/.test(n.value));
}

const NON_VAR_TOKENS = new Set([
  '=', '<', '>', '≤', '≥', '≈', '≠',
  '+', '−', '-', '·', '×', '±', '/', '÷',
  ',', '…', '.', '%', '°', '!', '∞', '→', "'",
  'const', 'rad',
]);

function isNonVariableChar(value: string): boolean {
  const v = value.trim();
  return !v || NON_VAR_TOKENS.has(v) || /^[0-9]+(?:[.,][0-9]+)?$/.test(v);
}

export function extractSymbols(nodes: Slot): Array<{ tileKey: string; node: StoredNode }> {
  const found = new Map<string, { tileKey: string; node: StoredNode }>();
  const add = (tileKey: string, node: StoredNode) => { if (tileKey && !found.has(tileKey)) found.set(tileKey, { tileKey, node }); };

  const collectTrailing = (slot: Slot, startIndex: number): { subs: SubNode[]; endIndex: number } => {
    const subs: SubNode[] = [];
    let idx = startIndex;
    while (slot[idx + 1]?.type === 'sub' || slot[idx + 1]?.type === 'sup') {
      const next = slot[++idx];
      if (next.type === 'sub') {
        subs.push(next);
      } else if (next.type === 'sup' && !isPureNumericSlot(next.body)) {
        walk(next.body);
      }
    }
    return { subs, endIndex: idx };
  };

  const walk = (slot: Slot, vector = false) => {
    for (let i = 0; i < slot.length; i++) {
      const n = slot[i];
      if (n.type === 'char') {
        if (isNonVariableChar(n.value)) continue;

        if (n.value === 'Δ' && !vector) {
          const next = slot[i + 1];
          if (next?.type === 'char' && !isNonVariableChar(next.value) && next.value !== 'Δ') {
            i++;
            const { subs, endIndex } = collectTrailing(slot, i);
            i = endIndex;
            const node = toStored([{ type: 'char', value: next.value }, ...subs])[0];
            const subSuffix = subs.map(s => `_${serializeAst(s.body)}`).join('');
            if (node?.type === 'symbol') {
              add(`Δ${next.value}${subSuffix}`, { ...node, prefix: 'Δ' });
            }
            continue;
          }
          if (next?.type === 'vec') {
            i++;
            const { subs, endIndex } = collectTrailing(slot, i);
            i = endIndex;
            const subSuffix = subs.map(s => `_${serializeAst(s.body)}`).join('');
            if (next.body.length === 1 && next.body[0].type === 'char' && !isNonVariableChar(next.body[0].value)) {
              const charVal = next.body[0].value;
              const node = toStored([{ type: 'char', value: charVal }, ...subs])[0];
              if (node?.type === 'symbol') {
                add(`Δvec(${charVal}${subSuffix})`, { ...node, prefix: 'Δ', vector: true });
              }
            } else {
              add(`Δvec(${serializeAst(next.body)}${subSuffix})`, {
                id: nodeId(),
                type: 'symbol',
                prefix: 'Δ',
                base: serializeAst(next.body),
                vector: true,
                ...(subs.length ? { sub: toStored(subs.flatMap(s => s.body)) } : {}),
              });
            }
            continue;
          }
          if (next?.type === 'paren' || next?.type === 'abs') {
            continue;
          }
          if (next?.type === 'group' && next.body.length > 0) {
            i++;
            const { subs, endIndex } = collectTrailing(slot, i);
            i = endIndex;
            const subSuffix = subs.map(s => '_' + serializeAst(s.body)).join('');
            add('Δ' + serializeAst(next.body) + subSuffix, {
              id: nodeId(),
              type: 'group',
              content: [{ id: nodeId(), type: 'symbol', base: 'Δ' }, ...toStored(next.body)],
              ...(subs.length ? { sub: toStored(subs.flatMap(s => s.body)) } : {}),
            });
            continue;
          }
        }

        const { subs, endIndex } = collectTrailing(slot, i);
        i = endIndex;
        const node = toStored([{ type: 'char', value: n.value }, ...subs])[0];
        const subSuffix = subs.map(s => `_${serializeAst(s.body)}`).join('');
        if (vector && node?.type === 'symbol') add(`vec(${n.value}${subSuffix})`, { ...node, vector: true });
        else if (!vector && node?.type === 'symbol') add(`${n.value}${subSuffix}`, node);
      } else if (n.type === 'frac') { walk(n.num); walk(n.den); }
      else if (n.type === 'func') { if (n.base && !isPureNumericSlot(n.base)) walk(n.base); walk(n.arg); }
      else if (n.type === 'diff') { walk(n.target); if (n.variable) walk(n.variable); }
      else if (n.type === 'integral') { walk(n.target); if (n.variable) walk(n.variable); }
      else if (n.type === 'sum') { walk(n.top); walk(n.fromVar); walk(n.fromVal); walk(n.target); }
      else if (n.type === 'limit') { walk(n.variable); walk(n.to); walk(n.target); }
      else if (n.type === 'vec') {
        const { subs, endIndex } = collectTrailing(slot, i);
        i = endIndex;
        const subSuffix = subs.map(s => `_${serializeAst(s.body)}`).join('');
        if (n.body.length === 1 && n.body[0].type === 'char' && !isNonVariableChar(n.body[0].value)) {
          const charNode = n.body[0];
          const node = toStored([{ type: 'char', value: charNode.value }, ...subs])[0];
          if (node?.type === 'symbol') add(`vec(${charNode.value}${subSuffix})`, { ...node, vector: true });
        } else if (
          n.body.length >= 2 &&
          n.body[0].type === 'char' &&
          n.body[0].value === 'Δ' &&
          n.body[1].type === 'char' &&
          !isNonVariableChar(n.body[1].value)
        ) {
          const innerSubs = n.body.slice(2).filter((x): x is SubNode => x.type === 'sub');
          const allSubs = [...innerSubs, ...subs];
          const allSubSuffix = allSubs.map(s => `_${serializeAst(s.body)}`).join('');
          add(`vec(Δ${n.body[1].value}${allSubSuffix})`, {
            id: nodeId(),
            type: 'vec',
            content: toStored(n.body.slice(0, 2)),
            ...(allSubs.length ? { sub: toStored(allSubs.flatMap(s => s.body)) } : {}),
          });
        } else {
          walk(n.body, true);
          for (const sub of subs) walk(sub.body);
        }
      }
      else if (n.type === 'group') {
        const { subs, endIndex } = collectTrailing(slot, i);
        i = endIndex;
        if (n.body.length > 0) {
          const subSuffix = subs.map(s => `_${serializeAst(s.body)}`).join('');
          const key = `${serializeAst(n.body)}${subSuffix}`;
          add(key, {
            id: nodeId(),
            type: 'group',
            content: toStored(n.body),
            ...(subs.length ? { sub: toStored(subs.flatMap(s => s.body)) } : {}),
          });
        }
      }
      else if (n.type === 'abs') walk(n.body, vector);
      else if (n.type === 'paren') walk(n.body, vector);
      else if (n.type === 'sqrt') { if (n.index && !isPureNumericSlot(n.index)) walk(n.index); walk(n.body); }
      else if (n.type === 'sup') { if (!isPureNumericSlot(n.body)) walk(n.body); }
      else if (n.type === 'sub') walk(n.body);
    }
  };
  walk(nodes);
  return [...found.values()];
}

export function makeNode(type: 'char' | 'frac' | 'sqrt' | 'sup' | 'sub' | 'vec' | 'abs' | 'paren' | 'group' | 'func' | 'diff' | 'integral' | 'sum' | 'limit', value = '□'): MathNode {
  if (type === 'char') return { type, value };
  if (type === 'frac') return { type, num: [], den: [] };
  if (type === 'func') return { type, name: value as FuncNode['name'], ...(value === 'log' ? { base: [] } : {}), arg: [] };
  if (type === 'diff') return { type, target: [] };
  if (type === 'integral') return { type, target: [] };
  if (type === 'sum') return { type, top: [], fromVar: [], fromVal: [], target: [] };
  if (type === 'limit') return { type, variable: [], to: [], target: [] };
  if (type === 'paren') return { type, body: [], ...(value === 'square' ? { bracket: 'square' as const } : {}) };
  return { type, body: [] } as Exclude<MathNode, CharNode | FracNode | FuncNode | DiffNode | IntegralNode | SumNode | LimitNode | ParenNode>;
}

export function hasEmptySlot(nodes: Slot): boolean {
  return nodes.some(n => {
    if (n.type === 'char') return n.value === '□';
    if (n.type === 'frac') return !n.num.length || !n.den.length || hasEmptySlot(n.num) || hasEmptySlot(n.den);
    if (n.type === 'func') return (n.base !== undefined && (!n.base.length || hasEmptySlot(n.base))) || !n.arg.length || hasEmptySlot(n.arg);
    if (n.type === 'sqrt') return (n.index !== undefined && (!n.index.length || hasEmptySlot(n.index))) || !n.body.length || hasEmptySlot(n.body);
    if (n.type === 'diff') return !n.target.length || hasEmptySlot(n.target) || (n.variable !== undefined && (!n.variable.length || hasEmptySlot(n.variable)));
    if (n.type === 'integral') return !n.target.length || hasEmptySlot(n.target) || (n.variable !== undefined && (!n.variable.length || hasEmptySlot(n.variable)));
    if (n.type === 'sum') return !n.top.length || hasEmptySlot(n.top) || !n.fromVar.length || hasEmptySlot(n.fromVar) || !n.fromVal.length || hasEmptySlot(n.fromVal) || !n.target.length || hasEmptySlot(n.target);
    if (n.type === 'limit') return !n.variable.length || hasEmptySlot(n.variable) || !n.to.length || hasEmptySlot(n.to) || !n.target.length || hasEmptySlot(n.target);
    if ('body' in n) return !n.body.length || hasEmptySlot(n.body);
    return false;
  });
}

export function getSlot(root: Slot, path: string[]): Slot {
  let slot = root;
  for (const part of path) {
    const [raw, key] = part.split(':');
    const n = slot[Number(raw)];
    if (!n) return slot;
    if (n.type === 'frac') slot = key === 'num' ? n.num : n.den;
    else if (n.type === 'func') slot = key === 'base' ? (n.base ?? []) : n.arg;
    else if (n.type === 'sqrt') slot = key === 'index' ? (n.index ?? []) : n.body;
    else if (n.type === 'diff') slot = key === 'variable' ? (n.variable ?? []) : n.target;
    else if (n.type === 'integral') slot = key === 'variable' ? (n.variable ?? []) : n.target;
    else if (n.type === 'sum') slot = key === 'top' ? n.top : key === 'fromVar' ? n.fromVar : key === 'fromVal' ? n.fromVal : n.target;
    else if (n.type === 'limit') slot = key === 'variable' ? n.variable : key === 'to' ? n.to : n.target;
    else if ('body' in n) slot = n.body;
  }
  return slot;
}

export function insertAt(root: Slot, cursor: Cursor, node: MathNode): Cursor {
  let currPath = [...cursor.path];
  let currIndex = cursor.index;

  while (currPath.length > 0) {
    const last = currPath[currPath.length - 1];
    const [parentRaw, key] = last.split(':');
    if (parentRaw === undefined) break;
    const parentPath = currPath.slice(0, -1);
    const parent = getSlot(root, parentPath)[Number(parentRaw)];
    if (!parent) break;

    if (node.type === 'char' && isRelationOp(node.value)) {
      const slotNow = getSlot(root, currPath);
      if (
        ((parent.type === 'sub' || parent.type === 'sup') && key === 'body') ||
        (parent.type === 'group' && key === 'body' && slotNow.length > 0)
      ) {
        currPath = parentPath;
        currIndex = Number(parentRaw) + 1;
        continue;
      }
    }

    if (node.type === 'char' && (node.value === '·' || node.value === '*' || node.value === '×')) {
      const slot = getSlot(root, currPath);
      if ((parent.type === 'sub' || parent.type === 'sup') && key === 'body' && slot.length > 0) {
        currPath = parentPath;
        currIndex = Number(parentRaw) + 1;
        continue;
      }
    }

    if (node.type === 'sup') {
      const slot = getSlot(root, currPath);
      if (parent.type === 'sub' && key === 'body' && currIndex === slot.length && slot.length > 0) {
        currPath = parentPath;
        currIndex = Number(parentRaw) + 1;
        continue;
      }
    }

    break;
  }

  const slot = getSlot(root, currPath), at = currIndex;
  if (node.type === 'sup' && at > 0 && slot[at - 1].type === 'sup') {
    const prevSup = slot[at - 1] as SupNode;
    prevSup.body.push(node);
    const nestedIdx = prevSup.body.length - 1;
    return { path: [...currPath, `${at - 1}:body`, `${nestedIdx}:body`], index: node.body.length };
  }
  slot.splice(at, 0, node);
  if (node.type === 'frac') return { path: [...currPath, `${at}:num`], index: 0 };
  if (node.type === 'func') return node.base !== undefined && !node.base.length ? { path: [...currPath, `${at}:base`], index: 0 } : { path: [...currPath, `${at}:arg`], index: 0 };
  if (node.type === 'sqrt') return node.index !== undefined && !node.index.length ? { path: [...currPath, `${at}:index`], index: 0 } : { path: [...currPath, `${at}:body`], index: 0 };
  if (node.type === 'diff') {
    const hasVar = node.variable !== undefined && node.variable.length > 0;
    return hasVar ? { path: [...currPath, `${at}:target`], index: 0 } : { path: [...currPath, `${at}:variable`], index: 0 };
  }
  if (node.type === 'integral') return { path: [...currPath, `${at}:target`], index: 0 };
  if (node.type === 'sum') return { path: [...currPath, `${at}:fromVar`], index: 0 };
  if (node.type === 'limit') return { path: [...currPath, `${at}:variable`], index: 0 };
  if (node.type === 'sup' && node.body.length > 0) return { path: currPath, index: at + 1 };
  if (node.type === 'sup' || node.type === 'sub' || node.type === 'vec' || node.type === 'abs' || node.type === 'paren' || node.type === 'group') return { path: [...currPath, `${at}:body`], index: 0 };
  return { path: currPath, index: at + 1 };
}

function getCalculusSlotOrder(node: MathNode): string[] | null {
  if (node.type === 'diff') return node.variable !== undefined ? ['variable', 'target'] : ['target'];
  if (node.type === 'integral') return node.variable !== undefined ? ['target', 'variable'] : ['target'];
  if (node.type === 'sum') return ['fromVar', 'fromVal', 'top', 'target'];
  if (node.type === 'limit') return ['variable', 'to', 'target'];
  return null;
}

function isCalculusEmpty(node: MathNode): boolean {
  if (node.type === 'diff') return !node.target.length && (node.variable === undefined || !node.variable.length);
  if (node.type === 'integral') return !node.target.length && (node.variable === undefined || !node.variable.length);
  if (node.type === 'sum') return !node.top.length && !node.fromVar.length && !node.fromVal.length && !node.target.length;
  if (node.type === 'limit') return !node.variable.length && !node.to.length && !node.target.length;
  return false;
}

function getCalculusSlots(node: MathNode): Array<{ key: string; slot: Slot }> {
  if (node.type === 'diff') {
    const res: Array<{ key: string; slot: Slot }> = [];
    if (node.variable !== undefined) res.push({ key: 'variable', slot: node.variable });
    res.push({ key: 'target', slot: node.target });
    return res;
  }
  if (node.type === 'integral') {
    const res: Array<{ key: string; slot: Slot }> = [];
    res.push({ key: 'target', slot: node.target });
    if (node.variable !== undefined) res.push({ key: 'variable', slot: node.variable });
    return res;
  }
  if (node.type === 'sum') {
    return [
      { key: 'fromVar', slot: node.fromVar },
      { key: 'fromVal', slot: node.fromVal },
      { key: 'top', slot: node.top },
      { key: 'target', slot: node.target },
    ];
  }
  if (node.type === 'limit') {
    return [
      { key: 'variable', slot: node.variable },
      { key: 'to', slot: node.to },
      { key: 'target', slot: node.target },
    ];
  }
  return [];
}

export function moveCursor(root: Slot, cursor: Cursor, direction: Direction): Cursor {
  const slot = getSlot(root, cursor.path);
  if (direction === 'up' || direction === 'down') {
    const last = cursor.path.at(-1); if (last) {
      const [raw] = last.split(':'); const i = Number(raw); const parent = getSlot(root, cursor.path.slice(0, -1))[i];
      if (parent?.type === 'frac') { const key = direction === 'up' ? 'num' : 'den'; const target = parent[key]; return { path: [...cursor.path.slice(0, -1), `${i}:${key}`], index: target.length }; }
    }
  }
  const parentPath = cursor.path.slice(0, -1), lastPath = cursor.path.at(-1), [parentRaw, parentKey] = lastPath?.split(':') ?? [];
  if (lastPath && parentRaw !== undefined) {
    const parent = getSlot(root, parentPath)[Number(parentRaw)];
    if (parent?.type === 'sqrt') {
      if (direction === 'left' && cursor.index === 0) return { path: parentPath, index: Number(parentRaw) };
      if (direction === 'right' && parentKey === 'index' && parent.index !== undefined && cursor.index >= parent.index.length) return { path: [...parentPath, `${parentRaw}:body`], index: 0 };
      if (direction === 'right' && parentKey === 'body' && cursor.index >= parent.body.length) return { path: parentPath, index: Number(parentRaw) + 1 };
    } else if (parent?.type === 'func') {
      if (direction === 'left' && parentKey === 'base' && cursor.index === 0) return { path: parentPath, index: Number(parentRaw) };
      if (direction === 'right' && parentKey === 'base' && parent.base !== undefined && cursor.index >= parent.base.length) return { path: [...parentPath, `${parentRaw}:arg`], index: 0 };
      if (direction === 'left' && parentKey === 'arg' && cursor.index === 0) return parent.base !== undefined ? { path: [...parentPath, `${parentRaw}:base`], index: parent.base.length } : { path: parentPath, index: Number(parentRaw) };
      if (direction === 'right' && parentKey === 'arg' && cursor.index >= parent.arg.length) return { path: parentPath, index: Number(parentRaw) + 1 };
    } else if (parent?.type === 'frac') {
      if (direction === 'right' && parentKey === 'num' && cursor.index >= parent.num.length) return { path: [...parentPath, `${parentRaw}:den`], index: 0 };
      if (direction === 'left' && parentKey === 'den' && cursor.index === 0) return { path: [...parentPath, `${parentRaw}:num`], index: parent.num.length };
      if (direction === 'left' && parentKey === 'num' && cursor.index === 0) return { path: parentPath, index: Number(parentRaw) };
      if (direction === 'right' && parentKey === 'den' && cursor.index >= parent.den.length) return { path: parentPath, index: Number(parentRaw) + 1 };
    } else if (parent && parentKey) {
      const order = getCalculusSlotOrder(parent);
      if (order) {
        const idx = order.indexOf(parentKey);
        if (direction === 'left' && cursor.index === 0) {
          if (idx > 0) {
            const prevKey = order[idx - 1];
            const prevSlot = getSlot(root, [...parentPath, `${parentRaw}:${prevKey}`]);
            return { path: [...parentPath, `${parentRaw}:${prevKey}`], index: prevSlot.length };
          }
          return { path: parentPath, index: Number(parentRaw) };
        }
        if (direction === 'right' && cursor.index >= slot.length) {
          if (idx >= 0 && idx < order.length - 1) {
            const nextKey = order[idx + 1];
            return { path: [...parentPath, `${parentRaw}:${nextKey}`], index: 0 };
          }
          return { path: parentPath, index: Number(parentRaw) + 1 };
        }
      }
    }
  }
  if (lastPath && parentRaw !== undefined && direction === 'left' && cursor.index === 0) { const i = Number(parentRaw), parent = getSlot(root, parentPath)[i]; if (parent && parent.type !== 'frac' && parent.type !== 'func' && parent.type !== 'diff' && parent.type !== 'integral' && parent.type !== 'sum' && parent.type !== 'limit') return { path: parentPath, index: i }; }
  if (lastPath && parentRaw !== undefined && direction === 'right') { const i = Number(parentRaw), parent = getSlot(root, parentPath)[i]; const child = parent && 'body' in parent ? parent.body : undefined; if (parent && parent.type !== 'frac' && parent.type !== 'sqrt' && parent.type !== 'func' && child && cursor.index >= child.length) return { path: parentPath, index: i + 1 }; }
  if (direction === 'left' && cursor.index > 0) {
    const i = cursor.index - 1, n = slot[i];
    if (n?.type === 'frac') return { path: [...cursor.path, `${i}:den`], index: n.den.length };
    if (n?.type === 'func') return { path: [...cursor.path, `${i}:arg`], index: n.arg.length };
    if (n?.type === 'sqrt') return n.index !== undefined ? { path: [...cursor.path, `${i}:index`], index: n.index.length } : { path: [...cursor.path, `${i}:body`], index: n.body.length };
    const nOrder = n ? getCalculusSlotOrder(n) : null;
    if (nOrder) {
      const lastKey = nOrder[nOrder.length - 1];
      const targetSlot = getSlot(root, [...cursor.path, `${i}:${lastKey}`]);
      return { path: [...cursor.path, `${i}:${lastKey}`], index: targetSlot.length };
    }
    if (n?.type === 'sup' || n?.type === 'sub' || n?.type === 'vec' || n?.type === 'abs' || n?.type === 'paren' || n?.type === 'group') return { path: [...cursor.path, `${i}:body`], index: n.body.length };
    return { ...cursor, index: i };
  }
  if (direction === 'right' && cursor.index < slot.length) {
    const i = cursor.index, n = slot[i];
    if (n?.type === 'frac') return { path: [...cursor.path, `${i}:num`], index: 0 };
    if (n?.type === 'func') return n.base !== undefined ? { path: [...cursor.path, `${i}:base`], index: 0 } : { path: [...cursor.path, `${i}:arg`], index: 0 };
    if (n?.type === 'sqrt') return n.index !== undefined ? { path: [...cursor.path, `${i}:index`], index: 0 } : { path: [...cursor.path, `${i}:body`], index: 0 };
    const nOrder = n ? getCalculusSlotOrder(n) : null;
    if (nOrder) {
      const firstKey = nOrder[0];
      return { path: [...cursor.path, `${i}:${firstKey}`], index: 0 };
    }
    if (n?.type === 'sup' || n?.type === 'sub' || n?.type === 'vec' || n?.type === 'abs' || n?.type === 'paren' || n?.type === 'group') return { path: [...cursor.path, `${i}:body`], index: 0 };
    return { ...cursor, index: i + 1 };
  }
  if (cursor.path.length) { const index = Number(parentRaw); return { path: parentPath, index: direction === 'left' ? index : index + 1 }; } return cursor;
}

export function backspaceAt(root: Slot, cursor: Cursor): Cursor {
  const slot = getSlot(root, cursor.path);

  const enterFraction = (path: string[], index: number, node: FracNode): Cursor => {
    if (!node.num.length && !node.den.length) {
      getSlot(root, path).splice(index, 1);
      return { path, index };
    }
    const key = node.den.length ? 'den' : 'num';
    const target = node[key];
    const nestedIndex = target.length - 1;
    const nested = target[nestedIndex];
    if (nested?.type === 'frac') return enterFraction([...path, `${index}:${key}`], nestedIndex, nested);
    return { path: [...path, `${index}:${key}`], index: target.length };
  };

  if (cursor.index > 0) {
    const prevIndex = cursor.index - 1;
    const prevNode = slot[prevIndex];

    if (prevNode?.type === 'frac') return enterFraction(cursor.path, prevIndex, prevNode);

    if (prevNode?.type === 'func') {
      if (prevNode.arg.length > 0) return { path: [...cursor.path, `${prevIndex}:arg`], index: prevNode.arg.length };
      if (prevNode.base && prevNode.base.length > 0) return { path: [...cursor.path, `${prevIndex}:base`], index: prevNode.base.length };
      slot.splice(prevIndex, 1);
      return { ...cursor, index: prevIndex };
    }

    if (prevNode?.type === 'sqrt') {
      if (prevNode.body.length > 0) return { path: [...cursor.path, `${prevIndex}:body`], index: prevNode.body.length };
      if (prevNode.index && prevNode.index.length > 0) return { path: [...cursor.path, `${prevIndex}:index`], index: prevNode.index.length };
      slot.splice(prevIndex, 1);
      return { ...cursor, index: prevIndex };
    }

    if (prevNode?.type === 'diff' || prevNode?.type === 'integral' || prevNode?.type === 'sum' || prevNode?.type === 'limit') {
      if (isCalculusEmpty(prevNode)) {
        slot.splice(prevIndex, 1);
        return { ...cursor, index: prevIndex };
      }
      const calcSlots = getCalculusSlots(prevNode);
      const lastSlot = calcSlots[calcSlots.length - 1];
      return { path: [...cursor.path, `${prevIndex}:${lastSlot.key}`], index: lastSlot.slot.length };
    }

    if (
      prevNode?.type === 'paren' ||
      prevNode?.type === 'abs' ||
      prevNode?.type === 'vec' ||
      prevNode?.type === 'group' ||
      prevNode?.type === 'sup' ||
      prevNode?.type === 'sub'
    ) {
      if (prevNode.body.length > 0) return { path: [...cursor.path, `${prevIndex}:body`], index: prevNode.body.length };
      slot.splice(prevIndex, 1);
      return { ...cursor, index: prevIndex };
    }

    slot.splice(prevIndex, 1);
    return { ...cursor, index: prevIndex };
  }

  if (cursor.path.length > 0) {
    const path = cursor.path.slice(0, -1);
    const last = cursor.path.at(-1)!;
    const [raw, key] = last.split(':');
    const index = Number(raw);
    const parent = getSlot(root, path)[index];

    if (parent?.type === 'frac' && (key === 'num' || key === 'den')) {
      if (!parent.num.length && !parent.den.length) {
        getSlot(root, path).splice(index, 1);
        return { path, index };
      }
      if (key === 'den' && !parent.den.length && parent.num.length)
        return { path: [...path, `${index}:num`], index: parent.num.length };
      if (key === 'num' && !parent.num.length && parent.den.length)
        return { path: [...path, `${index}:den`], index: parent.den.length };
      return cursor;
    }

    if (parent?.type === 'func') {
      if (key === 'arg') {
        if (parent.arg.length > 0) return { path, index };
        if (parent.base !== undefined) return { path: [...path, `${index}:base`], index: parent.base.length };
        getSlot(root, path).splice(index, 1);
        return { path, index };
      }
      if (key === 'base') {
        const hasSymbols = (parent.base?.length ?? 0) > 0 || parent.arg.length > 0;
        if (hasSymbols) return { path, index };
        getSlot(root, path).splice(index, 1);
        return { path, index };
      }
    }

    if (parent?.type === 'diff' || parent?.type === 'integral' || parent?.type === 'sum' || parent?.type === 'limit') {
      const calcSlots = getCalculusSlots(parent);
      const slotIdx = calcSlots.findIndex(s => s.key === key);
      if (slotIdx > 0) {
        const prevSlot = calcSlots[slotIdx - 1];
        return { path: [...path, `${index}:${prevSlot.key}`], index: prevSlot.slot.length };
      }
      if (slotIdx === 0) {
        if (isCalculusEmpty(parent)) {
          getSlot(root, path).splice(index, 1);
          return { path, index };
        }
        return { path, index };
      }
    }

    getSlot(root, path).splice(index, 1);
    return { path, index };
  }

  return cursor;
}
