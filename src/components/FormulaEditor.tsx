import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { db } from '../db/database';
import { Formula, FormulaVariable, Folder } from '../types/models';
import { MathRenderer, UnitRenderer } from './MathRenderer';
import { MathKeyboard } from './MathKeyboard';
import { UnitEditorSheet } from './UnitEditorSheet';
import {
  backspaceAt,
  deserializeAst,
  extractSymbols,
  fromMathNodes,
  getSlot,
  hasEmptySlot,
  insertAt,
  moveCursor,
  normalizeSymbolKey,
  splitRelationEquation,
  toMathNodes,
  type Cursor,
  type MathNode as VisualNode,
  type Slot,
} from '../utils/formulaAst';

interface FormulaEditorProps {
  formula?: Formula;
  defaultFolderId: string | null;
  onCancel: () => void;
  onSaved: () => void;
}

const makeId = () => `n_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
const inputClass =
  'w-full rounded-xl border border-[#D8ECEE] dark:border-[#243D42] bg-[#EDF6F7] dark:bg-[#0E1A1C] px-3 py-2.5 text-sm text-[#102A2E] dark:text-[#E6F4F5] placeholder:text-[#4F6F75] dark:placeholder:text-[#8FB3B8] focus:outline-none focus:ring-2 focus:ring-[#0E7490] dark:focus:ring-[#14B8A6]';
const cardClass =
  'rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] bg-white dark:bg-[#162629] p-4 shadow-sm';
type EditorVariable = FormulaVariable & { isAuto?: boolean };

function flattenFolders(folders: Folder[]) {
  const result: Array<{ folder: Folder; label: string }> = [];
  const walk = (parentId: string | null, depth: number, ancestors: string[]) => {
    folders
      .filter((folder) => folder.parentId === parentId)
      .forEach((folder) => {
        result.push({
          folder,
          label: `${' '.repeat(depth)}${depth ? '↳ ' : ''}${[...ancestors, folder.name].join(' / ')}`,
        });
        walk(folder.id, depth + 1, [...ancestors, folder.name]);
      });
  };
  walk(null, 0, []);
  return result;
}

function hasVisualVector(nodes: Slot): boolean {
  for (const n of nodes) {
    switch (n.type) {
      case 'vec':
        return true;
      case 'frac':
        if (hasVisualVector(n.num)) return true;
        break;
      case 'sup':
      case 'abs':
      case 'paren':
      case 'group':
        if (hasVisualVector(n.body)) return true;
        break;
      case 'func':
        if (hasVisualVector(n.arg)) return true;
        break;
      case 'diff':
      case 'integral':
      case 'sum':
      case 'limit':
        if (hasVisualVector(n.target)) return true;
        break;
      default:
        break;
    }
  }
  return false;
}

function hasVisualRoot(nodes: Slot): boolean {
  for (const n of nodes) {
    if (n.type === 'sqrt') return true;
    if ((n.type === 'paren' || n.type === 'abs' || n.type === 'vec' || n.type === 'group') && hasVisualRoot(n.body)) return true;
    if (n.type === 'frac' && (hasVisualRoot(n.num) || hasVisualRoot(n.den))) return true;
  }
  return false;
}

function formulaToAst(formula: Formula): Slot {
  const out: Slot = [...fromMathNodes(formula.lhs)];
  formula.rhsParts.forEach((part, i) => {
    out.push({ type: 'char', value: formula.relations?.[i] ?? '=' });
    out.push(...fromMathNodes(part));
  });
  return out;
}

function readMatchingDraft(targetId?: string) {
  try {
    const raw = localStorage.getItem('physics-formula-draft-v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed) return null;
    const draftId = parsed.editingId ?? parsed.formula?.id;
    if ((draftId ?? undefined) !== (targetId ?? undefined)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function computeInitialRemoved(
  formula: Formula | undefined,
  draft: { removedKeys?: unknown } | null,
): Set<string> {
  const set = new Set<string>();
  if (Array.isArray(draft?.removedKeys)) {
    for (const k of draft.removedKeys) {
      if (typeof k === 'string') set.add(k);
    }
  }
  if (formula) {
    if (Array.isArray(formula.hiddenVariables)) {
      for (const k of formula.hiddenVariables) set.add(k);
    }
    const varKeys = new Set(formula.variables.map((v) => v.tileKey));
    const initialExtracted = extractSymbols(formulaToAst(formula));
    for (const item of initialExtracted) {
      if (varKeys.has(item.tileKey)) continue;
      if (item.tileKey.startsWith('Δ') && varKeys.has(item.tileKey.slice(1))) continue;
      set.add(item.tileKey);
    }
  }
  return set;
}

export function FormulaEditor({ formula, defaultFolderId, onCancel, onSaved }: FormulaEditorProps) {
  const [initialDraft] = useState(() => readMatchingDraft(formula?.id));
  const removed = useRef<Set<string>>(computeInitialRemoved(formula, initialDraft));
  const [tab, setTab] = useState<'formula' | 'description'>(() =>
    initialDraft?.tab === 'description' ? 'description' : 'formula',
  );
  const [title, setTitle] = useState(() =>
    typeof initialDraft?.title === 'string' ? initialDraft.title : (formula?.title ?? ''),
  );
  const [folderId, setFolderId] = useState(() =>
    typeof initialDraft?.folderId === 'string' ? initialDraft.folderId : (formula?.folderId ?? defaultFolderId ?? ''),
  );
  const [variables, setVariables] = useState<EditorVariable[]>(() =>
    (Array.isArray(initialDraft?.variables) ? initialDraft.variables : (formula?.variables ?? [])).map((v: EditorVariable) => ({
      ...v,
      isAuto: v.isAuto ?? !v.isManual,
    })),
  );
  const [ast, setAst] = useState<Slot>(() =>
    Array.isArray(initialDraft?.ast) ? initialDraft.ast : (formula ? formulaToAst(formula) : []),
  );
  const [cursor, setCursor] = useState<Cursor>({ path: [], index: 0 });
  const astRef = useRef(ast);
  const cursorRef = useRef(cursor);

  const editingId = formula?.id;

  useEffect(() => {
    astRef.current = ast;
  }, [ast]);

  useEffect(() => {
    cursorRef.current = cursor;
  }, [cursor]);

  // Автосохранение черновика в localStorage
  useEffect(() => {
    try {
      const draftData = {
        formula: formula ? { id: formula.id, title: formula.title, folderId: formula.folderId, lhs: formula.lhs, rhsParts: formula.rhsParts, relations: formula.relations, variables: formula.variables, hiddenVariables: formula.hiddenVariables, enabled: formula.enabled, masteryCount: formula.masteryCount, totalAttempts: formula.totalAttempts, correctAttempts: formula.correctAttempts } : undefined,
        defaultFolderId,
        editingId,
        ast,
        tab,
        title,
        folderId,
        variables,
        removedKeys: [...removed.current],
      };
      localStorage.setItem('physics-formula-draft-v1', JSON.stringify(draftData));
    } catch {}
  }, [ast, tab, title, folderId, variables, formula, defaultFolderId, editingId]);
  const [folders, setFolders] = useState<Array<{ folder: Folder; label: string }>>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [unitEditor, setUnitEditor] = useState<number | null>(null);
  const active = useRef(tab);
  active.current = tab;

  useEffect(() => {
    db.folders
      .orderBy('order')
      .toArray()
      .then((items) => setFolders(flattenFolders(items)));
  }, []);

  useEffect(() => {
    if (tab !== 'description') return;
    const extracted = extractSymbols(ast);
    const currentKeys = new Set(extracted.map((item) => item.tileKey));
    const stale = variables.filter((variable) => variable.isAuto && !currentKeys.has(variable.tileKey));
    const retained = variables.filter((variable) => !variable.isAuto || currentKeys.has(variable.tileKey));
    const existing = new Set(retained.map((v) => v.tileKey));
    const additions = extracted.filter(
      (item) => !existing.has(item.tileKey) && !removed.current.has(item.tileKey),
    );
    if (!additions.length) {
      if (retained.length !== variables.length) setVariables(retained);
      return;
    }
    let cancelled = false;
    void db.symbols.toArray().then((symbols) => {
      if (cancelled) return;
      setVariables((current) => {
        const kept = current.filter((v) => !v.isAuto || currentKeys.has(v.tileKey));
        const keys = new Set(kept.map((v) => v.tileKey));
        return [
          ...kept,
          ...additions
            .filter((a) => !keys.has(a.tileKey))
            .map((a) => {
              const exactSaved = symbols.find((s) => s.tileKey === a.tileKey);
              const staleDeltaMatch = a.tileKey.startsWith('Δ')
                ? stale.find((s) => s.tileKey === a.tileKey.slice(1))
                : undefined;
              const baseKey = normalizeSymbolKey(a.tileKey);
              const fallbackSaved =
                !exactSaved && !staleDeltaMatch && baseKey
                  ? symbols.find((s) => normalizeSymbolKey(s.tileKey) === baseKey)
                  : undefined;
              return {
                tileKey: a.tileKey,
                node: exactSaved?.node ?? a.node,
                description:
                  exactSaved?.defaultDescription ||
                  staleDeltaMatch?.description ||
                  fallbackSaved?.defaultDescription ||
                  '',
                unit:
                  exactSaved?.defaultUnit ||
                  staleDeltaMatch?.unit ||
                  fallbackSaved?.defaultUnit ||
                  '',
                isAuto: true,
              };
            }),
        ];
      });
    });
    return () => {
      cancelled = true;
    };
  }, [tab, ast, variables]);

  const clone = (value: Slot): Slot => structuredClone(value) as Slot;
  const insert = (node: VisualNode) => {
    const next = clone(astRef.current);
    const nextCursor = insertAt(next, cursorRef.current, node);
    astRef.current = next;
    cursorRef.current = nextCursor;
    setAst(next);
    setCursor(nextCursor);
  };
  const insertSequence = (nodes: VisualNode[]) => {
    const next = clone(astRef.current);
    let nextCursor = cursorRef.current;
    for (const node of nodes) nextCursor = insertAt(next, nextCursor, node);
    astRef.current = next;
    cursorRef.current = nextCursor;
    setAst(next);
    setCursor(nextCursor);
  };
  const insertDivision = () => {
    const next = clone(astRef.current);
    const slot = getSlot(next, cursorRef.current.path);
    const index = cursorRef.current.index;
    const previous = index > 0 ? slot[index - 1] : undefined;
    const fraction: VisualNode = { type: 'frac', num: previous ? [previous] : [], den: [] };
    if (previous) slot.splice(index - 1, 1, fraction);
    else slot.splice(index, 0, fraction);
    const nextCursor = { path: [...cursorRef.current.path, `${previous ? index - 1 : index}:den`], index: 0 };
    astRef.current = next;
    cursorRef.current = nextCursor;
    setAst(next);
    setCursor(nextCursor);
  };
  const move = (direction: 'left' | 'right' | 'up' | 'down') => {
    const nextCursor = moveCursor(astRef.current, cursorRef.current, direction);
    cursorRef.current = nextCursor;
    setCursor(nextCursor);
  };
  const erase = () => {
    const next = clone(astRef.current);
    const nextCursor = backspaceAt(next, cursorRef.current);
    astRef.current = next;
    cursorRef.current = nextCursor;
    setAst(next);
    setCursor(nextCursor);
  };

  const initializedFormulaIdRef = useRef<string | undefined>(formula?.id);
  useEffect(() => {
    if (formula && initializedFormulaIdRef.current !== formula.id) {
      initializedFormulaIdRef.current = formula.id;
      const initialAst = formulaToAst(formula);
      setAst(initialAst);
      astRef.current = initialAst;
      setTitle(formula.title);
      setFolderId(formula.folderId);
      setVariables(formula.variables.map((v) => ({ ...v, isAuto: !v.isManual })));
      removed.current = computeInitialRemoved(formula, null);
      const initialCursor = { path: [], index: 0 };
      setCursor(initialCursor);
      cursorRef.current = initialCursor;
    }
  }, [formula?.id]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (active.current !== 'formula') return;
      if (event.repeat) return;
      if (
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight' ||
        event.key === 'ArrowUp' ||
        event.key === 'ArrowDown'
      ) {
        event.preventDefault();
        move(event.key.slice(5).toLowerCase() as 'left' | 'right' | 'up' | 'down');
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        erase();
      } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        insert({ type: 'char', value: event.key === '-' ? '−' : event.key });
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const activePath = (path: string[]) => path.join('/') === cursor.path.join('/');
  const caret = (path: string[], index: number, compact = false) =>
    activePath(path) && cursor.index === index ? (
      <span
        className={`mx-[1px] inline-block w-[2px] animate-pulse rounded bg-[#0E6B74] align-middle dark:bg-[#2DD4BF] ${
          compact ? 'h-[1.1em]' : 'h-[1.1em]'
        }`}
      />
    ) : null;

  const renderSlot = (slot: Slot, path: string[], compact = false, suppressHighlight = false): ReactNode => {
    const child = (nodes: Slot, p: string[], small = compact, noHighlight = false) =>
      renderSlot(nodes, p, small, noHighlight);
    const empty =
      slot.length === 0 ? (
        <span
          onClick={(e) => {
            e.stopPropagation();
            setCursor({ path, index: 0 });
          }}
          className={`inline-block ${
            compact ? 'h-[1em] min-w-[0.75em]' : 'h-[1em] min-w-[0.75em]'
          } align-middle ${
            activePath(path) || suppressHighlight ? 'border-0 bg-transparent' : 'border border-[#8FB3B8]/60 dark:border-[#3A5960]'
          } rounded`}
        />
      ) : null;

    const isActive = activePath(path);
    const slotHighlightClass =
      suppressHighlight
        ? ''
        : isActive && path.length > 0
        ? 'rounded px-0.5 bg-[#0E7490]/15 ring-1 ring-[#0E7490]/50 dark:bg-[#14B8A6]/20 dark:ring-[#2DD4BF]/50'
        : isActive
        ? 'rounded bg-[#0E7490]/5 dark:bg-[#14B8A6]/10'
        : '';

    return (
      <span
        className={`inline-flex items-center min-h-[1em] leading-none ${slotHighlightClass}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) setCursor({ path, index: slot.length });
        }}
      >
        {empty}
        {slot.map((n, i) => {
          const basePath = [...path, `${i}:body`];
          const target = () => setCursor({ path, index: i });
          let view: ReactNode;
          switch (n.type) {
            case 'char': {
              const isRel = ['=', '<', '>', '≤', '≥', '≈', '≠'].includes(n.value);
              const isAdd = ['+', '−', '-', '±'].includes(n.value);
              const isMul = ['·', '×'].includes(n.value);
              const isWord = n.value.length > 1;
              view = (
                <span
                  onClick={target}
                  className={`cursor-text ${isRel ? 'px-[3px]' : isAdd ? 'px-[3.2px]' : isMul ? 'px-[2px]' : isWord ? 'px-1' : 'px-0'}`}
                >
                  {n.value}
                </span>
              );
              break;
            }
            case 'frac': {
              const denHasVec = hasVisualVector(n.den);
              view = (
                <span
                  onClick={target}
                  className="inline-grid grid-rows-[1fr_auto_1fr] justify-items-center align-middle mx-0.5 px-0.5 text-[0.88em]"
                >
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setCursor({ path: [...path, `${i}:num`], index: n.num.length });
                    }}
                    className="self-end inline-flex items-center justify-center pt-[0.35em] pb-0.5 min-w-7 px-1 text-center"
                  >
                    {child(n.num, [...path, `${i}:num`])}
                  </span>
                  <span aria-hidden="true" className="w-full justify-self-stretch h-[1.5px] bg-current my-[1px]" />
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setCursor({ path: [...path, `${i}:den`], index: n.den.length });
                    }}
                    className={`self-start inline-flex items-center justify-center ${denHasVec ? 'pt-[0.62em]' : 'pt-1'} min-w-7 px-1 text-center`}
                  >
                    {child(n.den, [...path, `${i}:den`])}
                  </span>
                </span>
              );
              break;
            }
              break;
            case 'sqrt': {
              const bodyPath = [...path, `${i}:body`];
              const indexPath = [...path, `${i}:index`];
              view = (
                <span onClick={target} className="inline-flex items-center ml-0.5 mr-0.5 align-middle">
                  {n.index !== undefined && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setCursor({ path: indexPath, index: n.index!.length });
                      }}
                      className="z-10 self-start pt-[0.06em] text-[0.6em] leading-none mr-[-0.18em]"
                    >
                      {child(n.index, indexPath, true)}
                    </span>
                  )}
                  <span className="inline-flex items-stretch">
                    <span className="relative w-[0.55em] min-w-[7px] shrink-0 self-stretch mt-[0.75px]">
                      <svg
                        viewBox="0 0 14 40"
                        preserveAspectRatio="none"
                        className="absolute inset-0 z-10 h-full w-full overflow-visible pointer-events-none"
                        aria-hidden="true"
                      >
                        <path
                          d="M 1 24 L 4 24 L 7 38 L 13 0 L 16 0"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                        />
                      </svg>
                    </span>
                    <span className={`inline-flex items-center border-t-[1.5px] border-current ${hasVisualVector(n.body) ? 'pt-[0.55em]' : hasVisualRoot(n.body) ? 'pt-[0.28em]' : 'pt-[3px]'} pl-[2px] pr-[3px] leading-none`}>
                      {child(n.body, bodyPath)}
                    </span>
                  </span>
                </span>
              );
              break;
            }
            case 'sup': {
              const prevNode = i > 0 ? slot[i - 1] : undefined;
              if (prevNode?.type === 'func') {
                view = null;
                break;
              }
              const nextNode = i + 1 < slot.length ? slot[i + 1] : undefined;
              if (prevNode?.type === 'sub') {
                view = null;
                break;
              }
              if (nextNode?.type === 'sub') {
                const subNode = nextNode;
                const supPath = basePath;
                const subPath = [...path, `${i + 1}:body`];
                view = (
                  <span className="inline-flex flex-col justify-between items-start ml-[0.06em] leading-none self-center">
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setCursor({ path: supPath, index: n.body.length });
                      }}
                      className="self-start text-[0.68em] leading-none inline-flex items-center"
                    >
                      {child(n.body, supPath, true)}
                    </span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setCursor({ path: subPath, index: subNode.body.length });
                      }}
                      className="self-start text-[0.68em] leading-none inline-flex items-center"
                    >
                      {child(subNode.body, subPath, true)}
                    </span>
                  </span>
                );
                break;
              }
              view = (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    setCursor({ path: basePath, index: n.body.length });
                  }}
                  className="relative -top-[0.42em] ml-[0.04em] text-[0.68em] leading-none inline-flex items-center"
                >
                  {child(n.body, basePath, true)}
                </span>
              );
              break;
            }
            case 'sub': {
              const prevNode = i > 0 ? slot[i - 1] : undefined;
              if (prevNode?.type === 'sup') {
                view = null;
                break;
              }
              const nextNode = i + 1 < slot.length ? slot[i + 1] : undefined;
              if (nextNode?.type === 'sup') {
                const supNode = nextNode;
                const subPath = basePath;
                const supPath = [...path, `${i + 1}:body`];
                view = (
                  <span className="inline-flex flex-col justify-between items-start ml-[0.06em] leading-none self-center">
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setCursor({ path: supPath, index: supNode.body.length });
                      }}
                      className="self-start text-[0.68em] leading-none inline-flex items-center"
                    >
                      {child(supNode.body, supPath, true)}
                    </span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setCursor({ path: subPath, index: n.body.length });
                      }}
                      className="self-start text-[0.68em] leading-none inline-flex items-center"
                    >
                      {child(n.body, subPath, true)}
                    </span>
                  </span>
                );
                break;
              }
              view = (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    setCursor({ path: basePath, index: n.body.length });
                  }}
                  className="relative top-[0.32em] ml-[0.04em] text-[0.68em] leading-none inline-flex items-center"
                >
                  {child(n.body, basePath, true)}
                </span>
              );
              break;
            }
            case 'vec':
              view = (
                <span onClick={target} className="relative inline-flex items-center leading-none px-0.5">
                  <span
                    aria-hidden="true"
                    className="absolute left-1/2 -translate-x-1/2 bottom-full mb-[0.08em] w-[88%] min-w-[0.85em] inline-flex items-center pointer-events-none select-none"
                  >
                    <span className="h-[1.3px] flex-1 bg-current rounded-full" />
                    <svg viewBox="0 0 6 6" className="w-[0.34em] h-[0.34em] -ml-[2px] shrink-0 overflow-visible">
                      <path d="M 1 0.5 L 5 3 L 1 5.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className="inline-flex items-center">{child(n.body, basePath)}</span>
                </span>
              );
              break;
            case 'group': {
              const isGroupActive = activePath(basePath);
              view = (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    setCursor({ path: basePath, index: n.body.length });
                  }}
                  className={`inline-flex items-center mx-0.5 px-1.5 py-0.5 rounded-lg border border-dashed transition-colors ${
                    isGroupActive
                      ? 'border-[#0E7490] bg-[#0E7490]/15 dark:border-[#2DD4BF] dark:bg-[#14B8A6]/20'
                      : 'border-[#0E7490]/65 bg-[#0E7490]/5 dark:border-[#2DD4BF]/55 dark:bg-[#14B8A6]/10'
                  }`}
                >
                  {child(n.body, basePath, compact, true)}
                </span>
              );
              break;
            }
            case 'abs':
              view = (
                <span onClick={target} className="inline-flex items-stretch mx-0.5">
                  <span aria-hidden="true" className="w-[1.5px] shrink-0 self-stretch bg-current" />
                  <span className="inline-flex items-center px-1">
                    {child(n.body, basePath)}
                  </span>
                  <span aria-hidden="true" className="w-[1.5px] shrink-0 self-stretch bg-current" />
                </span>
              );
              break;
            case 'paren': {
              const isSquare = n.bracket === 'square';
              view = (
                <span onClick={target} className="inline-flex items-stretch mx-0.5">
                  {isSquare ? (
                    <span aria-hidden="true" className="w-1.5 shrink-0 self-stretch border-y-[1.5px] border-l-[1.5px] border-current" />
                  ) : (
                    <span className="relative w-[0.32em] min-w-[4px] shrink-0 self-stretch">
                      <svg viewBox="0 0 10 40" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible pointer-events-none" aria-hidden="true"><path d="M 8.5 1 Q 1.5 20 8.5 39" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
                    </span>
                  )}
                  <span className="inline-flex items-center px-0.5">
                    {child(n.body, basePath)}
                  </span>
                  {isSquare ? (
                    <span aria-hidden="true" className="w-1.5 shrink-0 self-stretch border-y-[1.5px] border-r-[1.5px] border-current" />
                  ) : (
                    <span className="relative w-[0.32em] min-w-[4px] shrink-0 self-stretch">
                      <svg viewBox="0 0 10 40" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible pointer-events-none" aria-hidden="true"><path d="M 1.5 1 Q 8.5 20 1.5 39" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
                    </span>
                  )}
                </span>
              );
              break;
            }
            case 'diff': {
              const targetPath = [...path, `${i}:target`];
              const varPath = [...path, `${i}:variable`];
              view = (
                <span onClick={target} className="inline-flex items-center align-middle mx-1">
                  <span className="inline-flex flex-col items-center align-middle text-center">
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setCursor({ path: targetPath, index: n.target.length });
                      }}
                      className="min-w-5 border-b-2 border-current px-1 text-center"
                    >
                      d
                    </span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setCursor({ path: varPath, index: n.variable?.length ?? 0 });
                      }}
                      className="min-w-5 px-1 text-center inline-flex items-center"
                    >
                      <span className="font-sans not-italic">d</span>
                      {n.variable !== undefined ? child(n.variable, varPath, true) : <span className="font-sans not-italic">x</span>}
                    </span>
                  </span>
                  <span className="ml-1 inline-flex items-center">
                    {child(n.target, targetPath)}
                  </span>
                </span>
              );
              break;
            }
            case 'integral': {
              const targetPath = [...path, `${i}:target`];
              const varPath = [...path, `${i}:variable`];
              view = (
                <span onClick={target} className="inline-flex items-stretch mx-0.5">
                  <span className="relative inline-block w-[0.65em] min-w-[10px] min-h-[1.65em] shrink-0 self-stretch mr-0.5">
                    <svg
                      viewBox="0 0 20 60"
                      preserveAspectRatio="none"
                      className="absolute inset-0 h-full w-full overflow-visible pointer-events-none"
                      aria-hidden="true"
                    >
                      <path
                        d="M 16 7 C 14 2 11 3 10.5 12 L 9.5 48 C 9 57 6 58 4 53"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                  </span>
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setCursor({ path: targetPath, index: n.target.length });
                    }}
                    className="self-center inline-flex items-center px-1"
                  >
                    {child(n.target, targetPath)}
                  </span>
                  <span className="self-end inline-flex items-center ml-1 pb-[0.08em] text-[1em] leading-none not-italic">
                    <span className="mr-0.5">d</span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setCursor({ path: varPath, index: n.variable?.length ?? 0 });
                      }}
                      className="inline-flex items-center"
                    >
                      {n.variable !== undefined ? child(n.variable, varPath, true) : <span>x</span>}
                    </span>
                  </span>
                </span>
              );
              break;
            }
            case 'sum': {
              const topPath = [...path, `${i}:top`];
              const fromVarPath = [...path, `${i}:fromVar`];
              const fromValPath = [...path, `${i}:fromVal`];
              const targetPath = [...path, `${i}:target`];
              view = (
                <span onClick={target} className="inline-flex items-center align-middle mx-1">
                  <span className="inline-flex flex-col items-center text-center">
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setCursor({ path: topPath, index: n.top.length });
                      }}
                      className="text-[0.65em] leading-none mb-0.5"
                    >
                      {child(n.top, topPath, true)}
                    </span>
                    <span className="font-serif text-2xl leading-none">Σ</span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setCursor({ path: fromVarPath, index: n.fromVar.length });
                      }}
                      className="text-[0.65em] leading-none mt-0.5 inline-flex items-center gap-0.5"
                    >
                      <span className="inline-flex items-center">{child(n.fromVar, fromVarPath, true)}</span>
                      <span>{n.symbol ?? '='}</span>
                      <span
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setCursor({ path: fromValPath, index: n.fromVal.length });
                        }}
                        className="inline-flex items-center"
                      >
                        {child(n.fromVal, fromValPath, true)}
                      </span>
                    </span>
                  </span>
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setCursor({ path: targetPath, index: n.target.length });
                    }}
                    className="inline-flex items-center ml-1.5"
                  >
                    {child(n.target, targetPath)}
                  </span>
                </span>
              );
              break;
            }
            case 'limit': {
              const varPath = [...path, `${i}:variable`];
              const toPath = [...path, `${i}:to`];
              const targetPath = [...path, `${i}:target`];
              view = (
                <span onClick={target} className="inline-flex items-center align-middle mx-1">
                  <span className="inline-flex flex-col items-center text-center font-sans">
                    <span className="text-sm font-medium leading-tight">lim</span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setCursor({ path: varPath, index: n.variable.length });
                      }}
                      className="text-[0.65em] leading-none mt-0.5 inline-flex items-center gap-0.5 font-serif italic"
                    >
                      <span className="inline-flex items-center">{child(n.variable, varPath, true)}</span>
                      <span className="not-italic font-sans">→</span>
                      <span
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setCursor({ path: toPath, index: n.to.length });
                        }}
                        className="inline-flex items-center"
                      >
                        {child(n.to, toPath, true)}
                      </span>
                    </span>
                  </span>
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setCursor({ path: targetPath, index: n.target.length });
                    }}
                    className="inline-flex items-center ml-1.5"
                  >
                    {child(n.target, targetPath)}
                  </span>
                </span>
              );
              break;
            }
            case 'func': {
              const funcBasePath = [...path, `${i}:base`];
              const funcArgPath = [...path, `${i}:arg`];
              const prevNode = i > 0 ? slot[i - 1] : undefined;
              const prevIsOp =
                prevNode?.type === 'char' &&
                ['=', '<', '>', '≤', '≥', '≈', '≠', '+', '−', '-', '·', '×', '±', ',', ' '].includes(prevNode.value);
              const funcLeadingClass = !prevNode || prevIsOp
                ? ''
                : prevNode.type === 'sub' || prevNode.type === 'sup'
                  ? 'ml-[0.34em]'
                  : 'ml-[0.24em]';
              const nextNode = i + 1 < slot.length ? slot[i + 1] : undefined;
              const hasSup = nextNode?.type === 'sup';
              const supPath = hasSup ? [...path, `${i + 1}:body`] : [];

              view = (
                <span onClick={target} className={`inline-flex items-center not-italic whitespace-nowrap ${funcLeadingClass}`}>
                  <span className="inline-flex self-center font-sans font-medium whitespace-nowrap">
                    <span>{n.name}</span>
                    {n.base !== undefined && (
                      <sub
                        onClick={(e) => {
                          e.stopPropagation();
                          setCursor({ path: funcBasePath, index: n.base!.length });
                        }}
                        className="text-[0.68em] leading-none not-italic font-sans font-normal ml-[0.04em]"
                        style={{ verticalAlign: '-0.22em' }}
                      >
                        {child(n.base, funcBasePath, true)}
                      </sub>
                    )}
                    {hasSup && nextNode && nextNode.type === 'sup' && (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          setCursor({ path: supPath, index: nextNode.body.length });
                        }}
                        className="relative -top-[0.42em] ml-[0.04em] text-[0.68em] leading-none inline-flex items-center not-italic font-sans font-normal"
                      >
                        {child(nextNode.body, supPath, true)}
                      </span>
                    )}
                  </span>
                  <span className={`inline-flex items-stretch ${n.base !== undefined || hasSup ? 'ml-[0.08em]' : 'ml-[1px]'} mr-[1px]`}>
                    <span className="relative w-[0.32em] min-w-[4px] shrink-0 self-stretch">
                      <svg viewBox="0 0 10 40" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible pointer-events-none" aria-hidden="true"><path d="M 8.5 1 Q 1.5 20 8.5 39" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
                    </span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setCursor({ path: funcArgPath, index: n.arg.length });
                      }}
                      className="inline-flex items-center px-0.5"
                    >
                      {child(n.arg, funcArgPath)}
                    </span>
                    <span className="relative w-[0.32em] min-w-[4px] shrink-0 self-stretch">
                      <svg viewBox="0 0 10 40" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible pointer-events-none" aria-hidden="true"><path d="M 1.5 1 Q 8.5 20 1.5 39" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
                    </span>
                  </span>
                </span>
              );
              break;
            }
          }
          return (
            <Fragment key={i}>
              {caret(path, i, compact)}
              {view}
            </Fragment>
          );
        })}
        {caret(path, slot.length, compact)}
      </span>
    );
  };

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Введите название формулы.');
      setTab('description');
      return;
    }
    if (!folderId || !folders.some((f) => f.folder.id === folderId)) {
      setError('Выберите раздел.');
      setTab('description');
      return;
    }
    const { parts, relations } = splitRelationEquation(ast);
    if (parts.length < 2 || parts.some((p) => !p.length)) {
      setError('Добавьте знак равенства или неравенства и обе части формулы.');
      setTab('formula');
      return;
    }
    if (hasEmptySlot(ast)) {
      setError('Заполните пустые слоты формулы.');
      setTab('formula');
      return;
    }
    if (variables.some((v) => !v.tileKey.trim() || !v.description.trim())) {
      setError('Заполните символ и описание величин.');
      return;
    }
    setSaving(true);
    try {
      const storedParts = parts.map(toMathNodes);
      const values = variables.map((v) => ({
        tileKey: v.tileKey.trim(),
        node: v.node,
        description: v.description.trim(),
        unit: v.unit.trim(),
        ...(v.isAuto === false ? { isManual: true } : {}),
      }));
      const valueKeys = new Set(values.map((v) => v.tileKey));
      const currentExtractedKeys = new Set(extractSymbols(ast).map((s) => s.tileKey));
      const hiddenVariables = [...removed.current].filter(
        (k) => currentExtractedKeys.has(k) && !valueKeys.has(k),
      );
      await db.transaction('rw', db.formulas, db.symbols, async () => {
        for (const v of values) {
          const existing = await db.symbols.where('tileKey').equals(v.tileKey).first();
          const data = {
            tileKey: v.tileKey,
            node: v.node,
            defaultDescription: v.description,
            defaultUnit: v.unit,
            category: folders.find((f) => f.folder.id === folderId)?.folder.name ?? '',
          };
          if (existing) await db.symbols.where('id').equals(existing.id).modify(data);
          else await db.symbols.add({ id: makeId(), ...data });
        }
        if (formula) {
          await db.formulas
            .where('id')
            .equals(formula.id)
            .modify((current) => {
              current.folderId = folderId;
              current.title = title.trim();
              current.lhs = storedParts[0];
              current.rhsParts = storedParts.slice(1);
              current.relations = relations;
              current.variables = values;
              current.hiddenVariables = hiddenVariables;
            });
        } else {
          await db.formulas.add({
            id: `formula_${Date.now()}`,
            folderId,
            title: title.trim(),
            lhs: storedParts[0],
            rhsParts: storedParts.slice(1),
            relations,
            variables: values,
            hiddenVariables,
            enabled: true,
            masteryCount: 0,
            totalAttempts: 0,
            correctAttempts: 0,
          });
        }
      });
      try {
        localStorage.removeItem('physics-formula-draft-v1');
      } catch {}
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? `Не удалось сохранить: ${cause.message}` : 'Не удалось сохранить формулу.');
    } finally {
      setSaving(false);
    }
  };

  const addVariable = () =>
    setVariables((current) => [
      ...current,
      { tileKey: 'x', node: { id: makeId(), type: 'symbol', base: 'x' }, description: '', unit: '', isAuto: false, isManual: true },
    ]);
  const patchVariable = (index: number, patch: Partial<FormulaVariable>) =>
    setVariables((current) => current.map((v, i) => (i === index ? { ...v, ...patch } : v)));
  const patchSymbol = (index: number, value: string) =>
    setVariables((current) =>
      current.map((v, i) => {
        if (i !== index) return v;
        try {
          const parsed = toMathNodes(deserializeAst(value));
          return { ...v, tileKey: value, node: parsed[0] ?? v.node };
        } catch {
          return { ...v, tileKey: value };
        }
      }),
    );

  return (
    <section className="fixed inset-0 z-[100] mx-auto flex h-dvh w-full max-w-[360px] flex-col overflow-hidden bg-[#EDF6F7] text-[#102A2E] dark:bg-[#0E1A1C] dark:text-[#E6F4F5]">
      <header className="shrink-0 border-b border-[#D8ECEE] bg-white px-3 pt-[max(0.5rem,env(safe-area-inset-top,0px))] pb-2 dark:border-[#243D42] dark:bg-[#0B1517]">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => {
            try {
              localStorage.removeItem('physics-formula-draft-v1');
            } catch {}
            onCancel();
          }} aria-label="Закрыть" className="rounded-lg p-2">
            <X size={20} />
          </button>
          <h1 className="flex-1 whitespace-nowrap text-base font-bold">
            {formula ? 'Редактировать формулу' : 'Новая формула'}
          </h1>
        </div>
        <div className="mt-2 grid grid-cols-2 rounded-xl bg-[#EDF6F7] p-1 dark:bg-[#162629]">
          {(['formula', 'description'] as const).map((value, i) => (
            <button
              type="button"
              key={value}
              onClick={() => setTab(value)}
              className={`rounded-lg py-1.5 text-sm font-semibold ${
                tab === value ? 'bg-white shadow-sm dark:bg-[#243D42]' : ''
              }`}
            >
              {i ? 'Описание' : 'Формула'}
            </button>
          ))}
        </div>
      </header>
      {tab === 'formula' ? (
        <>
          <main className="min-h-0 flex-1 overflow-y-auto p-3">
            <div className="relative flex min-h-40 items-center overflow-auto rounded-2xl border border-[#D8ECEE] bg-white px-5 py-8 text-2xl text-black shadow-sm dark:border-[#243D42] dark:bg-[#162629] dark:text-white">
              <div className="w-max min-w-full flex items-center justify-center">
                {renderSlot(ast, [])}
              </div>
            </div>
          </main>
          <MathKeyboard
            onInsert={insert}
            onInsertSequence={insertSequence}
            onMove={move}
            onBackspace={erase}
            onClear={() => {
              setAst([]);
              setCursor({ path: [], index: 0 });
            }}
            onDivide={insertDivision}
          />
        </>
      ) : (
        <>
          <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 pb-6">
            <div className="space-y-4">
              <section className={`${cardClass} space-y-3`}>
                <label className="block space-y-1.5">
                  <span className="text-sm font-semibold">Название формулы</span>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className={inputClass}
                    placeholder="Например, энергия фотона"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-semibold">Раздел</span>
                  <select value={folderId} onChange={(e) => setFolderId(e.target.value)} className={inputClass}>
                    <option value="">Выберите раздел</option>
                    {folders.map((f) => (
                      <option key={f.folder.id} value={f.folder.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>
              </section>
              <section className={`${cardClass} space-y-3`}>
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold">Величины</h2>
                  <button
                    type="button"
                    aria-label="Добавить величину"
                    onClick={addVariable}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0E7490] text-white shadow-sm"
                  >
                    <Plus size={18} />
                  </button>
                </div>
                {variables.map((v, i) => (
                  <div
                    key={`${v.tileKey}-${i}`}
                    className="space-y-2 rounded-xl border border-[#D8ECEE] bg-[#EDF6F7]/60 p-3 dark:border-[#243D42] dark:bg-[#0E1A1C]/60"
                  >
                    <div className="flex items-center justify-between">
                      <MathRenderer nodes={[v.node]} className="text-black dark:text-white" />
                      <button
                        type="button"
                        aria-label="Удалить величину"
                        onClick={() => {
                          removed.current.add(v.tileKey);
                          setVariables((items) => items.filter((_, index) => index !== i));
                        }}
                        className="rounded-lg bg-red-50 p-2 text-red-600 dark:bg-red-950/30 dark:text-red-300"
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                    {!v.isAuto && (
                      <input
                        aria-label="Обозначение величины"
                        value={v.tileKey}
                        onChange={(e) => patchSymbol(i, e.target.value)}
                        className={inputClass}
                        placeholder="Обозначение"
                      />
                    )}
                    <input
                      aria-label="Описание величины"
                      value={v.description}
                      onChange={(e) => patchVariable(i, { description: e.target.value })}
                      placeholder="Описание величины"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      aria-label="Единица измерения"
                      onClick={() => setUnitEditor(i)}
                      className="flex min-h-11 w-full items-center justify-center rounded-xl border border-[#D8ECEE] bg-white px-3 py-2 dark:border-[#243D42] dark:bg-[#0E1A1C]"
                    >
                      {v.unit ? (
                        <UnitRenderer unit={v.unit} />
                      ) : (
                        <span className="text-sm text-[#8FA9AD]">Единица измерения</span>
                      )}
                    </button>
                  </div>
                ))}
              </section>
              {error && (
                <p
                  role="alert"
                  className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300"
                >
                  {error}
                </p>
              )}
            </div>
          </main>
          <footer className="shrink-0 border-t border-[#D8ECEE] bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-[#243D42] dark:bg-[#0B1517]">
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="w-full rounded-xl bg-[#0E6B74] px-3 py-3 text-sm font-semibold text-white dark:bg-[#14B8A6] dark:text-[#0B1517]"
            >
              Сохранить
            </button>
          </footer>
        </>
      )}
      {unitEditor !== null && (
        <UnitEditorSheet
          unit={variables[unitEditor]?.unit ?? ''}
          unitIndex={unitEditor}
          onClose={() => setUnitEditor(null)}
          onDone={(unit) => {
            patchVariable(unitEditor, { unit });
            setUnitEditor(null);
          }}
        />
      )}
    </section>
  );
}