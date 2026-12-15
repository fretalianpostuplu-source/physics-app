import type { Formula } from '../types/models';
import type { MathNode } from './formulaAst';
import { fromMathNodes, serializeAst } from './formulaAst';

export interface TokenTile {
  id: string;
  nodes: MathNode[];
  key: string;
}

export type SkeletonNode =
  | { type: 'frac' }
  | { type: 'sup' }
  | { type: 'sub' }
  | { type: 'sqrt' }
  | { type: 'paren' }
  | { type: 'func' }
  | { type: 'deriv' }
  | { type: 'integral' }
  | { type: 'sum' }
  | { type: 'limit' }
  | { type: 'char'; value: string }
  | { type: 'vec' }
  | { type: 'slot'; slotId: string; expectedKey: string; expectedNodes: MathNode[] };

export interface FormulaPuzzle {
  skeleton: SkeletonNode[];
  slotIds: string[];
  tiles: TokenTile[];
}

const nodeId = () => `slot_${Math.random().toString(36).slice(2, 9)}`;

function isOp(n: MathNode, value: string): boolean {
  return n.type === 'char' && n.value === value;
}

function isMul(n: MathNode): boolean {
  return isOp(n, '·') || isOp(n, '*') || isOp(n, '×');
}

function keyOf(nodes: MathNode[]): string {
  return serializeAst(nodes);
}

function normalizeKey(key: string): string {
  return key.replace(/\s+/g, ' ').trim();
}

function tileId() {
  return `tile_${Math.random().toString(36).slice(2, 9)}`;
}

function splitByMul(nodes: MathNode[]): MathNode[][] {
  const groups: MathNode[][] = [];
  let cur: MathNode[] = [];
  for (const n of nodes) {
    if (isMul(n)) {
      if (cur.length) { groups.push(cur); cur = []; }
    } else {
      cur.push(n);
    }
  }
  if (cur.length) groups.push(cur);
  return groups;
}

function splitByAdd(nodes: MathNode[]): MathNode[][] {
  const groups: MathNode[][] = [];
  let cur: MathNode[] = [];
  for (const n of nodes) {
    if (isOp(n, '+') || isOp(n, '-') || isOp(n, '−')) {
      if (cur.length) { groups.push(cur); cur = []; }
      groups.push([n]);
    } else {
      cur.push(n);
    }
  }
  if (cur.length) groups.push(cur);
  return groups;
}

function isPlainNumber(n: MathNode): boolean {
  if (n.type !== 'char') return false;
  return /^[0-9.,]+$/.test(n.value);
}

function isPercentNumber(nodes: MathNode[]): boolean {
  if (nodes.length < 2) return false;
  const last = nodes[nodes.length - 1];
  if (!isOp(last, '%')) return false;
  return nodes.slice(0, -1).every(isPlainNumber);
}

function hasStructural(nodes: MathNode[]): boolean {
  return nodes.some(n =>
    n.type === 'frac' || n.type === 'sqrt' || n.type === 'paren' ||
    n.type === 'func' || n.type === 'diff' || n.type === 'integral' ||
    n.type === 'sum' || n.type === 'limit'
  );
}

function isShortFuncArg(nodes: MathNode[]): boolean {
  if (nodes.length !== 1) return false;
  return nodes[0].type === 'char';
}

function collectTiles(slot: MathNode[]): { tiles: TokenTile[]; skeleton: SkeletonNode[] } {
  const tiles: TokenTile[] = [];
  const skeleton: SkeletonNode[] = [];

  const pushChar = (n: MathNode) => {
    skeleton.push({ type: 'char', value: n.type === 'char' ? n.value : '?' });
  };

  const pushSlot = (nodes: MathNode[]) => {
    const id = nodeId();
    const key = keyOf(nodes);
    tiles.push({ id: tileId(), nodes, key });
    skeleton.push({ type: 'slot', slotId: id, expectedKey: key, expectedNodes: nodes });
  };

  const emitGroup = (group: MathNode[]) => {
    if (group.length === 0) return;
    if (isPercentNumber(group)) { pushSlot(group); return; }
    if (group.every(isPlainNumber)) {
      for (const n of group) pushSlot([n]);
      return;
    }
    if (hasStructural(group)) {
      for (const n of group) {
        if (n.type === 'frac') skeleton.push({ type: 'frac' });
        else if (n.type === 'sqrt') skeleton.push({ type: 'sqrt' });
        else if (n.type === 'paren') skeleton.push({ type: 'paren' });
        else if (n.type === 'func') skeleton.push({ type: 'func' });
        else if (n.type === 'diff') skeleton.push({ type: 'deriv' });
        else if (n.type === 'integral') skeleton.push({ type: 'integral' });
        else if (n.type === 'sum') skeleton.push({ type: 'sum' });
        else if (n.type === 'limit') skeleton.push({ type: 'limit' });
        else pushSlot([n]);
      }
      return;
    }
    let buf: MathNode[] = [];
    const flush = () => { if (buf.length) { pushSlot(buf); buf = []; } };
    for (const n of group) {
      if (isPlainNumber(n)) { flush(); pushSlot([n]); }
      else buf.push(n);
    }
    flush();
  };

  const terms = splitByAdd(slot);
  for (let ti = 0; ti < terms.length; ti++) {
    const term = terms[ti];
    const isSign = term.length === 1 && (isOp(term[0], '+') || isOp(term[0], '-') || isOp(term[0], '−'));
    if (isSign) {
      pushChar(term[0]);
      continue;
    }
    const mulGroups = splitByMul(term);
    for (let gi = 0; gi < mulGroups.length; gi++) {
      const g = mulGroups[gi];
      if (g.length === 1 && g[0].type === 'func' && isShortFuncArg(g[0].arg)) {
        pushSlot(g);
        continue;
      }
      if (g.length === 1 && g[0].type === 'func') {
        skeleton.push({ type: 'func' });
        const { tiles: innerTiles, skeleton: innerSk } = collectTiles(g[0].arg);
        tiles.push(...innerTiles);
        skeleton.push(...innerSk);
        continue;
      }
      emitGroup(g);
    }
  }
  return { tiles, skeleton };
}

export function buildFormulaPuzzle(formula: Formula, allFormulas: Formula[], minTiles = 12): FormulaPuzzle {
  const rhsChains: MathNode[][] = formula.rhsParts.filter(p => p.length > 0).map(fromMathNodes);
  const tileMap = new Map<string, TokenTile>();
  const skeleton: SkeletonNode[] = [];
  const slotIds: string[] = [];

  for (let ci = 0; ci < rhsChains.length; ci++) {
    if (ci > 0) skeleton.push({ type: 'char', value: '=' });
    const { tiles, skeleton: partSk } = collectTiles(rhsChains[ci]);
    for (const t of tiles) if (!tileMap.has(t.key)) tileMap.set(t.key, t);
    for (const sn of partSk) {
      if (sn.type === 'slot') slotIds.push(sn.slotId);
      skeleton.push(sn);
    }
  }

  const answerTiles = [...tileMap.values()];
  const trapByKey: Record<string, string[]> = { 'r²': ['r'], 'cos α': ['sin α'], 'q₁': ['q₂'] };
  const trapKeys: string[] = [];
  for (const t of answerTiles) { const tr = trapByKey[t.key]; if (tr) trapKeys.push(...tr); }

  const reserve = ['m', 'v', 't', 'F', 'a', 'U', 'I', 'R', 'T', 'p', 'V', 'ρ', 'g', 'h', '2', 'π', '100%'];
  const tileSet = new Set(answerTiles.map(t => t.key));
  for (const k of trapKeys) if (!tileSet.has(k)) { tileSet.add(k); reserve.push(k); }

  const extraKeys = new Set<string>();
  for (const f of allFormulas) {
    if (f.id === formula.id) continue;
    for (const part of [f.lhs, ...f.rhsParts]) {
      for (const n of fromMathNodes(part)) {
        if (n.type === 'char' && /^[A-Za-zА-Яа-я]$/.test(n.value)) extraKeys.add(n.value);
      }
    }
  }
  for (const k of extraKeys) if (!tileSet.has(k)) { tileSet.add(k); reserve.push(k); }
  for (const k of reserve) if (!tileSet.has(k)) tileSet.add(k);

  const allTiles = [...answerTiles];
  const addedKeys = new Set(answerTiles.map(t => normalizeKey(t.key)));
  let attempts = 0;
  const maxAttempts = Math.max(reserve.length * 4 + 10, 100);
  while (
    allTiles.length < Math.max(minTiles, answerTiles.length) &&
    attempts < maxAttempts
  ) {
    attempts++;
    const k = reserve[Math.floor(Math.random() * reserve.length)];
    const nk = normalizeKey(k);
    if (addedKeys.has(nk)) continue;
    allTiles.push({ id: tileId(), nodes: [{ type: 'char', value: k }], key: k });
    addedKeys.add(nk);
  }

  for (let i = allTiles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [allTiles[i], allTiles[j]] = [allTiles[j], allTiles[i]];
  }

  return { skeleton, slotIds, tiles: allTiles };
}

export function slotsEqual(a: MathNode[], b: MathNode[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (keyOf([a[i]]) !== keyOf([b[i]])) return false;
  }
  return true;
}

function normalizedChain(nodes: MathNode[]): string {
  return splitByAdd(nodes).map(g => {
    const hasMul = g.some(isMul);
    const hasAdd = g.some(n => isOp(n, '+') || isOp(n, '-') || isOp(n, '−'));
    if (hasMul && !hasAdd) return flatMulKeys(g).join(',');
    if (hasAdd) return flatAddKeys(g).join(',');
    return keyOf(g);
  }).sort().join('|');
}

function flatMulKeys(nodes: MathNode[]): string[] {
  return splitByMul(nodes).map(g => keyOf(g)).sort();
}

function flatAddKeys(nodes: MathNode[]): string[] {
  return splitByAdd(nodes).map(g => keyOf(g)).sort();
}

export function checkPuzzleAnswer(skeleton: SkeletonNode[], placed: Record<string, TokenTile>, formula: Formula): boolean {
  const rhsChains: MathNode[][] = formula.rhsParts.filter(p => p.length > 0).map(fromMathNodes);
  const built: MathNode[][] = [];
  let cur: MathNode[] = [];
  for (const sn of skeleton) {
    if (sn.type === 'char' && sn.value === '=') { built.push(cur); cur = []; }
    else if (sn.type === 'slot') {
      const t = placed[sn.slotId];
      cur.push(...(t ? t.nodes : []));
    } else {
      cur.push({ type: 'char', value: sn.type });
    }
  }
  built.push(cur);
  if (built.length !== rhsChains.length) return false;
  const restBuilt = built.map(normalizedChain);
  const restChain = rhsChains.map(normalizedChain);
  if (restBuilt.length !== restChain.length) return false;
  const used = new Array(restChain.length).fill(false);
  for (const bk of restBuilt) {
    let found = -1;
    for (let i = 0; i < restChain.length; i++) {
      if (!used[i] && restChain[i] === bk) { found = i; break; }
    }
    if (found === -1) return false;
    used[found] = true;
  }
  return true;
}

export function getWrongSlotIds(skeleton: SkeletonNode[], placed: Record<string, TokenTile>, formula: Formula): Set<string> {
  if (checkPuzzleAnswer(skeleton, placed, formula)) return new Set();
  const wrong = new Set<string>();
  for (const sn of skeleton) {
    if (sn.type === 'slot') {
      const t = placed[sn.slotId];
      if (!t || t.key !== sn.expectedKey) wrong.add(sn.slotId);
    }
  }
  return wrong;
}

