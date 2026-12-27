import type { Formula } from '../types/models';
import type { FuncNode, MathNode } from './formulaAst';
import { fromMathNodes, isRelationOp, serializeAst } from './formulaAst';

export interface TokenTile {
  id: string;
  nodes: MathNode[];
  key: string;
}

export type SkeletonNode =
  | { type: 'char'; value: string }
  | { type: 'slot'; slotId: string; expectedKey: string; expectedNodes: MathNode[] }
  | { type: 'frac'; num: SkeletonNode[]; den: SkeletonNode[] }
  | { type: 'sqrt'; index?: SkeletonNode[]; body: SkeletonNode[] }
  | { type: 'paren'; bracket?: 'round' | 'square'; body: SkeletonNode[] }
  | { type: 'abs'; body: SkeletonNode[] }
  | { type: 'group'; body: SkeletonNode[] }
  | { type: 'func'; name: FuncNode['name']; base?: SkeletonNode[]; arg: SkeletonNode[] }
  | { type: 'diff'; target: SkeletonNode[]; variable?: SkeletonNode[] }
  | { type: 'integral'; target: SkeletonNode[]; variable?: SkeletonNode[] }
  | {
      type: 'sum';
      top: SkeletonNode[];
      fromVar: SkeletonNode[];
      fromVal: SkeletonNode[];
      target: SkeletonNode[];
      symbol?: '=' | '→';
    }
  | { type: 'limit'; variable: SkeletonNode[]; to: SkeletonNode[]; target: SkeletonNode[] }
  | { type: 'sub'; body: SkeletonNode[] }
  | { type: 'sup'; body: SkeletonNode[] }
  | { type: 'vec'; body: SkeletonNode[] };

export interface FormulaPuzzle {
  skeleton: SkeletonNode[];
  slotIds: string[];
  tiles: TokenTile[];
}

const makeSlotId = () => `slot_${Math.random().toString(36).slice(2, 9)}`;
const makeTileId = () => `tile_${Math.random().toString(36).slice(2, 9)}`;

function isChar(n: MathNode | undefined, value: string): boolean {
  return n?.type === 'char' && n.value === value;
}

function isWhitespace(n: MathNode): boolean {
  return n.type === 'char' && /^\s+$/.test(n.value);
}

function isMulOp(n: MathNode): boolean {
  return n.type === 'char' && (n.value === '·' || n.value === '*' || n.value === '×');
}

function isAddSign(n: MathNode): boolean {
  return n.type === 'char' && (n.value === '+' || n.value === '-' || n.value === '−' || n.value === '±');
}

function normalizeSign(value: string): string {
  return value === '−' ? '-' : value;
}

function isDigitChar(n: MathNode | undefined): boolean {
  return n?.type === 'char' && /^[0-9]+(?:\.[0-9]+)?$/.test(n.value);
}

function isLetterLikeChar(n: MathNode | undefined): boolean {
  if (!n || n.type !== 'char') return false;
  if (isWhitespace(n) || isMulOp(n) || isAddSign(n)) return false;
  if (isRelationOp(n.value) || [',', '…', '%', '°', '!', '∞', '(', ')', '[', ']', '|'].includes(n.value)) return false;
  return !isDigitChar(n);
}

function keyOf(nodes: MathNode[]): string {
  return serializeAst(nodes).replace(/\s+/g, '').trim();
}

type TermUnit =
  | { kind: 'atom'; nodes: MathNode[] }
  | { kind: 'visible'; node: MathNode }
  | { kind: 'structural'; node: MathNode };

function isSingleAtom(nodes: MathNode[]): boolean {
  const cleaned = nodes.filter((n) => !isWhitespace(n));
  if (cleaned.length === 0) return false;
  if (cleaned.some((n) => isAddSign(n) || isChar(n, '=') || isChar(n, '…'))) return false;
  const units = tokenizeTerm(cleaned);
  return units.length === 1 && units[0].kind === 'atom';
}

function tokenizeTerm(nodes: MathNode[]): TermUnit[] {
  const units: TermUnit[] = [];
  let i = 0;

  while (i < nodes.length) {
    const n = nodes[i];

    if (isWhitespace(n) || isMulOp(n)) {
      i++;
      continue;
    }

    // Нижнее троеточие "..." или "…" остаётся в скелете
    if (isChar(n, '.') && isChar(nodes[i + 1], '.') && isChar(nodes[i + 2], '.')) {
      units.push({ kind: 'visible', node: { type: 'char', value: '…' } });
      i += 3;
      continue;
    }
    if (isChar(n, '…') || isChar(n, ',')) {
      units.push({ kind: 'visible', node: n });
      i++;
      continue;
    }

    // Числа и проценты (отдельно от букв: 2π -> [2] и [π], но 100% -> [100%])
    if (isDigitChar(n)) {
      const atom: MathNode[] = [n];
      i++;
      while (i < nodes.length) {
        const next = nodes[i];
        if (isDigitChar(next)) {
          atom.push(next);
          i++;
        } else if ((isChar(next, '.') || isChar(next, ',')) && isDigitChar(nodes[i + 1])) {
          atom.push(next);
          i++;
        } else {
          break;
        }
      }
      if (isChar(nodes[i], '%')) {
        atom.push(nodes[i]);
        i++;
      }
      while (nodes[i]?.type === 'sup') {
        atom.push(nodes[i]);
        i++;
      }
      units.push({ kind: 'atom', nodes: atom });
      continue;
    }

    // Δ + следующая величина (например ΔT, Δl, Δx₁)
    if (isChar(n, 'Δ')) {
      const atom: MathNode[] = [n];
      i++;
      if (isLetterLikeChar(nodes[i]) || nodes[i]?.type === 'vec') {
        atom.push(nodes[i]);
        i++;
      }
      while (nodes[i]?.type === 'sub' || nodes[i]?.type === 'sup') {
        atom.push(nodes[i]);
        i++;
      }
      units.push({ kind: 'atom', nodes: atom });
      continue;
    }

    // Обычная величина / символ + её индексы и степени (q₁, r², R_З², F_А)
    if (n.type === 'char') {
      const atom: MathNode[] = [n];
      i++;
      while (nodes[i]?.type === 'sub' || nodes[i]?.type === 'sup') {
        atom.push(nodes[i]);
        i++;
      }
      units.push({ kind: 'atom', nodes: atom });
      continue;
    }

    // Явно объединённая величина (например x(t), p_пара(T)) — единая плитка
    if (n.type === 'group') {
      const atom: MathNode[] = [n];
      i++;
      while (nodes[i]?.type === 'sub' || nodes[i]?.type === 'sup') {
        atom.push(nodes[i]);
        i++;
      }
      units.push({ kind: 'atom', nodes: atom });
      continue;
    }

    // Вектор — единая плитка вместе с возможными индексами/степенями
    if (n.type === 'vec') {
      const atom: MathNode[] = [n];
      i++;
      while (nodes[i]?.type === 'sub' || nodes[i]?.type === 'sup') {
        atom.push(nodes[i]);
        i++;
      }
      units.push({ kind: 'atom', nodes: atom });
      continue;
    }

    // Модуль одиночной величины (|q₁|) — единая плитка, сложный модуль — в скелет
    if (n.type === 'abs') {
      if (isSingleAtom(n.body)) {
        const atom: MathNode[] = [n];
        i++;
        while (nodes[i]?.type === 'sub' || nodes[i]?.type === 'sup') {
          atom.push(nodes[i]);
          i++;
        }
        units.push({ kind: 'atom', nodes: atom });
      } else {
        units.push({ kind: 'structural', node: n });
        i++;
      }
      continue;
    }

    // Функция (например sin(2α), cos(α)) — единая плитка вместе с аргументом и возможной степенью
    if (n.type === 'func') {
      const atom: MathNode[] = [n];
      i++;
      while (nodes[i]?.type === 'sup') {
        atom.push(nodes[i]);
        i++;
      }
      units.push({ kind: 'atom', nodes: atom });
      continue;
    }

    // Отдельно стоящие степени/индексы (например, после скобки (a+b)²)
    if (n.type === 'sup' || n.type === 'sub') {
      units.push({ kind: 'visible', node: n });
      i++;
      continue;
    }

    // Структурные конструкции: frac, sqrt, paren, diff, integral, sum, limit
    units.push({ kind: 'structural', node: n });
    i++;
  }

  return units;
}

function splitAdditive(nodes: MathNode[]): Array<{ sign: string; nodes: MathNode[] }> {
  const terms: Array<{ sign: string; nodes: MathNode[] }> = [];
  let currentSign = '+';
  let cur: MathNode[] = [];

  for (const n of nodes) {
    if (isWhitespace(n)) continue;
    if (isAddSign(n) && n.type === 'char') {
      if (cur.length > 0) {
        terms.push({ sign: currentSign, nodes: cur });
        cur = [];
      }
      currentSign = normalizeSign(n.value);
    } else {
      cur.push(n);
    }
  }
  if (cur.length > 0) {
    terms.push({ sign: currentSign, nodes: cur });
  }
  return terms;
}

function toPlainSkeleton(nodes: MathNode[]): SkeletonNode[] {
  const out: SkeletonNode[] = [];
  for (const n of nodes) {
    if (isWhitespace(n)) continue;
    switch (n.type) {
      case 'char':
        out.push({ type: 'char', value: n.value });
        break;
      case 'sub':
        out.push({ type: 'sub', body: toPlainSkeleton(n.body) });
        break;
      case 'sup':
        out.push({ type: 'sup', body: toPlainSkeleton(n.body) });
        break;
      case 'vec':
        out.push({ type: 'vec', body: toPlainSkeleton(n.body) });
        break;
      case 'frac':
        out.push({ type: 'frac', num: toPlainSkeleton(n.num), den: toPlainSkeleton(n.den) });
        break;
      case 'sqrt':
        out.push({
          type: 'sqrt',
          ...(n.index ? { index: toPlainSkeleton(n.index) } : {}),
          body: toPlainSkeleton(n.body),
        });
        break;
      case 'paren':
        out.push({
          type: 'paren',
          ...(n.bracket ? { bracket: n.bracket } : {}),
          body: toPlainSkeleton(n.body),
        });
        break;
      case 'abs':
        out.push({ type: 'abs', body: toPlainSkeleton(n.body) });
        break;
      case 'group':
        out.push({ type: 'group', body: toPlainSkeleton(n.body) });
        break;
      case 'func':
        out.push({
          type: 'func',
          name: n.name,
          ...(n.base ? { base: toPlainSkeleton(n.base) } : {}),
          arg: toPlainSkeleton(n.arg),
        });
        break;
      case 'diff':
        out.push({
          type: 'diff',
          target: toPlainSkeleton(n.target),
          ...(n.variable ? { variable: toPlainSkeleton(n.variable) } : {}),
        });
        break;
      case 'integral':
        out.push({
          type: 'integral',
          target: toPlainSkeleton(n.target),
          ...(n.variable ? { variable: toPlainSkeleton(n.variable) } : {}),
        });
        break;
      case 'sum':
        out.push({
          type: 'sum',
          top: toPlainSkeleton(n.top),
          fromVar: toPlainSkeleton(n.fromVar),
          fromVal: toPlainSkeleton(n.fromVal),
          target: toPlainSkeleton(n.target),
          ...(n.symbol ? { symbol: n.symbol } : {}),
        });
        break;
      case 'limit':
        out.push({
          type: 'limit',
          variable: toPlainSkeleton(n.variable),
          to: toPlainSkeleton(n.to),
          target: toPlainSkeleton(n.target),
        });
        break;
    }
  }
  return out;
}

function buildSkeletonRecursive(
  nodes: MathNode[],
  tiles: TokenTile[],
  slotIds: string[]
): SkeletonNode[] {
  const skeleton: SkeletonNode[] = [];
  const terms = splitAdditive(nodes);

  const pushSlot = (atomNodes: MathNode[]) => {
    const id = makeSlotId();
    const key = keyOf(atomNodes);
    tiles.push({ id: makeTileId(), nodes: atomNodes, key });
    slotIds.push(id);
    skeleton.push({ type: 'slot', slotId: id, expectedKey: key, expectedNodes: atomNodes });
  };

  terms.forEach((term, idx) => {
    if (idx > 0 || term.sign !== '+') {
      skeleton.push({ type: 'char', value: term.sign === '-' ? '−' : term.sign });
    }

    const units = tokenizeTerm(term.nodes);
    for (const unit of units) {
      if (unit.kind === 'atom') {
        pushSlot(unit.nodes);
        continue;
      }

      if (unit.kind === 'visible') {
        const vn = unit.node;
        if (vn.type === 'char') {
          skeleton.push({ type: 'char', value: vn.value });
        } else if (vn.type === 'sup') {
          skeleton.push({ type: 'sup', body: toPlainSkeleton(vn.body) });
        } else if (vn.type === 'sub') {
          skeleton.push({ type: 'sub', body: toPlainSkeleton(vn.body) });
        }
        continue;
      }

      const sn = unit.node;
      switch (sn.type) {
        case 'frac':
          skeleton.push({
            type: 'frac',
            num: buildSkeletonRecursive(sn.num, tiles, slotIds),
            den: buildSkeletonRecursive(sn.den, tiles, slotIds),
          });
          break;
        case 'sqrt':
          skeleton.push({
            type: 'sqrt',
            ...(sn.index && sn.index.length > 0 ? { index: toPlainSkeleton(sn.index) } : {}),
            body: buildSkeletonRecursive(sn.body, tiles, slotIds),
          });
          break;
        case 'paren':
          skeleton.push({
            type: 'paren',
            ...(sn.bracket ? { bracket: sn.bracket } : {}),
            body: buildSkeletonRecursive(sn.body, tiles, slotIds),
          });
          break;
        case 'abs':
          skeleton.push({
            type: 'abs',
            body: buildSkeletonRecursive(sn.body, tiles, slotIds),
          });
          break;
        case 'func':
          skeleton.push({
            type: 'func',
            name: sn.name,
            ...(sn.base && sn.base.length > 0 ? { base: toPlainSkeleton(sn.base) } : {}),
            arg: buildSkeletonRecursive(sn.arg, tiles, slotIds),
          });
          break;
        case 'diff':
          skeleton.push({
            type: 'diff',
            target: buildSkeletonRecursive(sn.target, tiles, slotIds),
            ...(sn.variable && sn.variable.length > 0 ? { variable: toPlainSkeleton(sn.variable) } : {}),
          });
          break;
        case 'integral':
          skeleton.push({
            type: 'integral',
            target: buildSkeletonRecursive(sn.target, tiles, slotIds),
            ...(sn.variable && sn.variable.length > 0 ? { variable: toPlainSkeleton(sn.variable) } : {}),
          });
          break;
        case 'sum':
          skeleton.push({
            type: 'sum',
            top: toPlainSkeleton(sn.top),
            fromVar: toPlainSkeleton(sn.fromVar),
            fromVal: toPlainSkeleton(sn.fromVal),
            target: buildSkeletonRecursive(sn.target, tiles, slotIds),
            ...(sn.symbol ? { symbol: sn.symbol } : {}),
          });
          break;
        case 'limit':
          skeleton.push({
            type: 'limit',
            variable: toPlainSkeleton(sn.variable),
            to: toPlainSkeleton(sn.to),
            target: buildSkeletonRecursive(sn.target, tiles, slotIds),
          });
          break;
      }
    }
  });

  return skeleton;
}

function generateTrapTiles(answerTiles: TokenTile[]): MathNode[][] {
  const traps: MathNode[][] = [];

  for (const tile of answerTiles) {
    const nodes = tile.nodes;
    // Ловушка: если есть степень (r²), подкидываем без степени (r)
    const hasSup = nodes.some((n) => n.type === 'sup');
    if (hasSup) {
      const withoutSup = nodes.filter((n) => n.type !== 'sup');
      if (withoutSup.length > 0) traps.push(withoutSup);
    } else if (nodes.length >= 1 && nodes[0].type === 'char' && /^[A-Za-zА-Яа-яα-ωΑ-Ω]$/.test(nodes[0].value)) {
      // И наоборот — для обычной буквы можно подкинуть квадрат
      traps.push([...nodes, { type: 'sup', body: [{ type: 'char', value: '2' }] }]);
    }

    // Ловушка для тригонометрии / функций: sin ↔ cos, tg ↔ ctg, ln ↔ log и замена аргумента
    for (const node of nodes) {
      if (node.type === 'func') {
        const fn = node;
        const swapMap: Partial<Record<FuncNode['name'], FuncNode['name']>> = {
          sin: 'cos',
          cos: 'sin',
          tg: 'ctg',
          ctg: 'tg',
          ln: 'log',
          log: 'ln',
        };
        const swappedName = swapMap[fn.name];
        if (swappedName) {
          traps.push(nodes.map((n) => (n === fn ? { ...fn, name: swappedName } : n)));
        }
        if (fn.arg.length > 0) {
          const simpleArg = fn.arg.filter((n) => !(n.type === 'char' && /^[0-9]+$/.test(n.value) && n.value !== '1'));
          if (simpleArg.length > 0 && simpleArg.length < fn.arg.length) {
            traps.push(nodes.map((n) => (n === fn ? { ...fn, arg: simpleArg } : n)));
          }
        }
      }
    }
  }

  return traps;
}

function collectFormulaAtoms(nodes: MathNode[], out: MathNode[][]): void {
  const terms = splitAdditive(nodes);
  for (const term of terms) {
    const units = tokenizeTerm(term.nodes);
    for (const u of units) {
      if (u.kind === 'atom') {
        out.push(u.nodes);
      } else if (u.kind === 'structural') {
        const sn = u.node;
        if (sn.type === 'frac') {
          collectFormulaAtoms(sn.num, out);
          collectFormulaAtoms(sn.den, out);
        } else if (sn.type === 'sqrt' || sn.type === 'paren' || sn.type === 'abs') {
          collectFormulaAtoms(sn.body, out);
        } else if (sn.type === 'func') {
          collectFormulaAtoms(sn.arg, out);
        } else if (sn.type === 'diff' || sn.type === 'integral' || sn.type === 'sum' || sn.type === 'limit') {
          collectFormulaAtoms(sn.target, out);
        }
      }
    }
  }
}

export function buildFormulaPuzzle(
  formula: Formula,
  allFormulas: Formula[],
  minTiles = 12
): FormulaPuzzle {
  const rhsChains: MathNode[][] = formula.rhsParts
    .filter((p) => p.length > 0)
    .map(fromMathNodes);

  const answerTiles: TokenTile[] = [];
  const skeleton: SkeletonNode[] = [];
  const slotIds: string[] = [];

  for (let ci = 0; ci < rhsChains.length; ci++) {
    if (ci > 0) skeleton.push({ type: 'char', value: formula.relations?.[ci] ?? '=' });
    const partSkeleton = buildSkeletonRecursive(rhsChains[ci], answerTiles, slotIds);
    skeleton.push(...partSkeleton);
  }

  const targetCount = Math.max(minTiles, answerTiles.length);
  const allTiles: TokenTile[] = [...answerTiles];
  const usedKeys = new Set(answerTiles.map((t) => keyOf(t.nodes)));

  const tryAddCandidate = (nodes: MathNode[]): boolean => {
    const key = keyOf(nodes);
    if (!key || usedKeys.has(key)) return false;
    usedKeys.add(key);
    allTiles.push({ id: makeTileId(), nodes, key });
    return true;
  };

  // 1. Сначала добавляем до 3 умных ловушек (r рядом с r², cos α рядом с sin α)
  const traps = generateTrapTiles(answerTiles);
  for (let i = traps.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [traps[i], traps[j]] = [traps[j], traps[i]];
  }
  let trapsAdded = 0;
  for (const trapNodes of traps) {
    if (allTiles.length >= targetCount || trapsAdded >= 3) break;
    if (tryAddCandidate(trapNodes)) trapsAdded++;
  }

  // 2. Затем реальные атомы из других формул базы
  const pool: MathNode[][] = [];
  for (const f of allFormulas) {
    if (f.id === formula.id) continue;
    for (const part of [f.lhs, ...f.rhsParts]) {
      collectFormulaAtoms(fromMathNodes(part), pool);
    }
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  for (const cand of pool) {
    if (allTiles.length >= targetCount) break;
    tryAddCandidate(cand);
  }

  // 3. Резервный набор физических символов, если в базе ещё мало формул
  const reserve = ['m', 't', 'F', 'a', 'U', 'I', 'R', 'T', 'p', 'V', 'ρ', 'g', 'h', '2', 'π', '100%'];
  for (let i = reserve.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [reserve[i], reserve[j]] = [reserve[j], reserve[i]];
  }
  for (const sym of reserve) {
    if (allTiles.length >= targetCount) break;
    tryAddCandidate([{ type: 'char', value: sym }]);
  }

  // Финальное перемешивание (Fisher-Yates)
  for (let i = allTiles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [allTiles[i], allTiles[j]] = [allTiles[j], allTiles[i]];
  }

  return { skeleton, slotIds, tiles: allTiles };
}

// --- Канонизация и коммутативная проверка ---

function canonicalizeUnit(unit: TermUnit): string {
  if (unit.kind === 'atom') {
    return keyOf(unit.nodes);
  }
  if (unit.kind === 'visible') {
    return keyOf([unit.node]);
  }
  const n = unit.node;
  switch (n.type) {
    case 'frac':
      return `frac(${canonicalizeAst(n.num)},${canonicalizeAst(n.den)})`;
    case 'sqrt':
      return n.index && n.index.length > 0
        ? `root(${canonicalizeAst(n.index)},${canonicalizeAst(n.body)})`
        : `sqrt(${canonicalizeAst(n.body)})`;
    case 'paren':
      return `(${canonicalizeAst(n.body)})`;
    case 'abs':
      return `abs(${canonicalizeAst(n.body)})`;
    case 'func':
      return n.base && n.base.length > 0
        ? `${n.name}_(${canonicalizeAst(n.base)})(${canonicalizeAst(n.arg)})`
        : `${n.name}(${canonicalizeAst(n.arg)})`;
    case 'diff':
      return n.variable && n.variable.length > 0
        ? `diff(${canonicalizeAst(n.target)},${canonicalizeAst(n.variable)})`
        : `diff(${canonicalizeAst(n.target)})`;
    case 'integral':
      return n.variable && n.variable.length > 0
        ? `int(${canonicalizeAst(n.target)},${canonicalizeAst(n.variable)})`
        : `int(${canonicalizeAst(n.target)})`;
    case 'sum':
      return `sum(${canonicalizeAst(n.top)},${canonicalizeAst(n.fromVar)},${canonicalizeAst(n.fromVal)},${canonicalizeAst(n.target)})`;
    case 'limit':
      return `lim(${canonicalizeAst(n.variable)},${canonicalizeAst(n.to)},${canonicalizeAst(n.target)})`;
    default:
      return keyOf([n]);
  }
}

function canonicalizeAst(nodes: MathNode[]): string {
  const terms = splitAdditive(nodes);
  const canonicalTerms = terms.map((term) => {
    const units = tokenizeTerm(term.nodes);
    const factors: string[] = [];
    for (let i = 0; i < units.length; i++) {
      let part = canonicalizeUnit(units[i]);
      while (i + 1 < units.length) {
        const nextUnit = units[i + 1];
        if (nextUnit.kind !== 'visible' || (nextUnit.node.type !== 'sup' && nextUnit.node.type !== 'sub')) break;
        i++;
        part += canonicalizeUnit(nextUnit);
      }
      factors.push(part);
    }
    factors.sort();
    return `${term.sign}(${factors.join('*')})`;
  });
  return canonicalTerms.sort().join('|');
}

function reconstructAst(skeleton: SkeletonNode[], placed: Record<string, TokenTile>): MathNode[] {
  const out: MathNode[] = [];
  for (const sn of skeleton) {
    switch (sn.type) {
      case 'slot': {
        const tile = placed[sn.slotId];
        if (tile) out.push(...tile.nodes);
        break;
      }
      case 'char':
        out.push({ type: 'char', value: sn.value });
        break;
      case 'frac':
        out.push({
          type: 'frac',
          num: reconstructAst(sn.num, placed),
          den: reconstructAst(sn.den, placed),
        });
        break;
      case 'sqrt':
        out.push({
          type: 'sqrt',
          ...(sn.index ? { index: reconstructAst(sn.index, placed) } : {}),
          body: reconstructAst(sn.body, placed),
        });
        break;
      case 'paren':
        out.push({
          type: 'paren',
          ...(sn.bracket ? { bracket: sn.bracket } : {}),
          body: reconstructAst(sn.body, placed),
        });
        break;
      case 'abs':
        out.push({ type: 'abs', body: reconstructAst(sn.body, placed) });
        break;
      case 'group':
        out.push({ type: 'group', body: reconstructAst(sn.body, placed) });
        break;
      case 'func':
        out.push({
          type: 'func',
          name: sn.name,
          ...(sn.base ? { base: reconstructAst(sn.base, placed) } : {}),
          arg: reconstructAst(sn.arg, placed),
        });
        break;
      case 'diff':
        out.push({
          type: 'diff',
          target: reconstructAst(sn.target, placed),
          ...(sn.variable ? { variable: reconstructAst(sn.variable, placed) } : {}),
        });
        break;
      case 'integral':
        out.push({
          type: 'integral',
          target: reconstructAst(sn.target, placed),
          ...(sn.variable ? { variable: reconstructAst(sn.variable, placed) } : {}),
        });
        break;
      case 'sum':
        out.push({
          type: 'sum',
          top: reconstructAst(sn.top, placed),
          fromVar: reconstructAst(sn.fromVar, placed),
          fromVal: reconstructAst(sn.fromVal, placed),
          target: reconstructAst(sn.target, placed),
          ...(sn.symbol ? { symbol: sn.symbol } : {}),
        });
        break;
      case 'limit':
        out.push({
          type: 'limit',
          variable: reconstructAst(sn.variable, placed),
          to: reconstructAst(sn.to, placed),
          target: reconstructAst(sn.target, placed),
        });
        break;
      case 'sub':
        out.push({ type: 'sub', body: reconstructAst(sn.body, placed) });
        break;
      case 'sup':
        out.push({ type: 'sup', body: reconstructAst(sn.body, placed) });
        break;
      case 'vec':
        out.push({ type: 'vec', body: reconstructAst(sn.body, placed) });
        break;
    }
  }
  return out;
}

function splitSkeletonByEq(skeleton: SkeletonNode[]): SkeletonNode[][] {
  const parts: SkeletonNode[][] = [[]];
  for (const sn of skeleton) {
    if (sn.type === 'char' && isRelationOp(sn.value)) {
      parts.push([]);
    } else {
      parts[parts.length - 1].push(sn);
    }
  }
  return parts;
}

function hasAnyEmptySlot(skeleton: SkeletonNode[], placed: Record<string, TokenTile>): boolean {
  for (const sn of skeleton) {
    if (sn.type === 'slot' && !placed[sn.slotId]) return true;
    if (sn.type === 'frac' && (hasAnyEmptySlot(sn.num, placed) || hasAnyEmptySlot(sn.den, placed))) return true;
    if (sn.type === 'sqrt' && hasAnyEmptySlot(sn.body, placed)) return true;
    if (sn.type === 'paren' && hasAnyEmptySlot(sn.body, placed)) return true;
    if (sn.type === 'abs' && hasAnyEmptySlot(sn.body, placed)) return true;
    if (sn.type === 'func' && hasAnyEmptySlot(sn.arg, placed)) return true;
    if ((sn.type === 'diff' || sn.type === 'integral' || sn.type === 'sum' || sn.type === 'limit') && hasAnyEmptySlot(sn.target, placed)) return true;
  }
  return false;
}

export function checkPuzzleAnswer(
  skeleton: SkeletonNode[],
  placed: Record<string, TokenTile>,
  formula: Formula
): boolean {
  if (hasAnyEmptySlot(skeleton, placed)) return false;

  const rhsChains = formula.rhsParts.filter((p) => p.length > 0).map(fromMathNodes);
  const skeletonParts = splitSkeletonByEq(skeleton);
  if (skeletonParts.length !== rhsChains.length) return false;

  const builtCanon = skeletonParts.map((part) => canonicalizeAst(reconstructAst(part, placed)));
  const expectedCanon = rhsChains.map(canonicalizeAst);

  const used = new Array<boolean>(expectedCanon.length).fill(false);
  for (const bk of builtCanon) {
    const idx = expectedCanon.findIndex((ek, i) => !used[i] && ek === bk);
    if (idx === -1) return false;
    used[idx] = true;
  }
  return true;
}

function collectWrongInSequence(
  nodes: SkeletonNode[],
  placed: Record<string, TokenTile>,
  wrong: Set<string>
): void {
  // Разбиваем последовательность на слагаемые по +, -, −, ±
  const terms: Array<{ sign: string; items: SkeletonNode[] }> = [];
  let curSign = '+';
  let curItems: SkeletonNode[] = [];

  for (const sn of nodes) {
    if (sn.type === 'char' && ['+', '-', '−', '±'].includes(sn.value)) {
      if (curItems.length > 0) {
        terms.push({ sign: curSign, items: curItems });
        curItems = [];
      }
      curSign = normalizeSign(sn.value);
    } else {
      curItems.push(sn);
    }
  }
  if (curItems.length > 0) {
    terms.push({ sign: curSign, items: curItems });
  }

  // Однослотовые слагаемые с одинаковым знаком '+' можно переставлять между собой
  const plusSingleSlots: Array<Extract<SkeletonNode, { type: 'slot' }>> = [];
  const otherTerms: Array<{ sign: string; items: SkeletonNode[] }> = [];

  for (const term of terms) {
    if (term.sign === '+' && term.items.length === 1 && term.items[0].type === 'slot') {
      plusSingleSlots.push(term.items[0]);
    } else {
      otherTerms.push(term);
    }
  }

  const checkSlotMultiset = (slots: Array<Extract<SkeletonNode, { type: 'slot' }>>) => {
    const expectedCounts = new Map<string, number>();
    for (const s of slots) {
      expectedCounts.set(s.expectedKey, (expectedCounts.get(s.expectedKey) ?? 0) + 1);
    }
    for (const s of slots) {
      const placedTile = placed[s.slotId];
      const placedKey = placedTile ? keyOf(placedTile.nodes) : '';
      const remaining = expectedCounts.get(placedKey) ?? 0;
      if (remaining > 0) {
        expectedCounts.set(placedKey, remaining - 1);
      } else {
        wrong.add(s.slotId);
      }
    }
  };

  if (plusSingleSlots.length > 0) {
    checkSlotMultiset(plusSingleSlots);
  }

  for (const term of otherTerms) {
    const directSlots: Array<Extract<SkeletonNode, { type: 'slot' }>> = [];
    for (const item of term.items) {
      if (item.type === 'slot') {
        directSlots.push(item);
      } else if (item.type === 'frac') {
        collectWrongInSequence(item.num, placed, wrong);
        collectWrongInSequence(item.den, placed, wrong);
      } else if (item.type === 'sqrt' || item.type === 'paren' || item.type === 'abs') {
        collectWrongInSequence(item.body, placed, wrong);
      } else if (item.type === 'func') {
        collectWrongInSequence(item.arg, placed, wrong);
      } else if (
        item.type === 'diff' ||
        item.type === 'integral' ||
        item.type === 'sum' ||
        item.type === 'limit'
      ) {
        collectWrongInSequence(item.target, placed, wrong);
      }
    }
    if (directSlots.length > 0) {
      checkSlotMultiset(directSlots);
    }
  }
}

export function getWrongSlotIds(
  skeleton: SkeletonNode[],
  placed: Record<string, TokenTile>,
  formula: Formula
): Set<string> {
  if (checkPuzzleAnswer(skeleton, placed, formula)) return new Set();
  const wrong = new Set<string>();
  const parts = splitSkeletonByEq(skeleton);
  for (const part of parts) {
    collectWrongInSequence(part, placed, wrong);
  }
  return wrong;
}