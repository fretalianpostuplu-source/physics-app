import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { db } from '../db/database';
import { Formula, FormulaVariable, Folder, type MathNode as StoredNode } from '../types/models';
import { MathRenderer, UnitRenderer } from './MathRenderer';
import { MathAstCanvas } from './MathAstCanvas';
import { MathKeyboard } from './MathKeyboard';
import { SymbolEditorSheet } from './SymbolEditorSheet';
import { UnitEditorSheet } from './UnitEditorSheet';
import {
  backspaceAt,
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

  useEffect(() => {
    try {
      const draftData = {
        formula: formula
          ? {
              id: formula.id,
              title: formula.title,
              folderId: formula.folderId,
              lhs: formula.lhs,
              rhsParts: formula.rhsParts,
              relations: formula.relations,
              variables: formula.variables,
              hiddenVariables: formula.hiddenVariables,
              enabled: formula.enabled,
              masteryCount: formula.masteryCount,
              totalAttempts: formula.totalAttempts,
              correctAttempts: formula.correctAttempts,
            }
          : undefined,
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
  const [symbolEditor, setSymbolEditor] = useState<number | 'new' | null>(null);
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

  const setCursorSync = (nextCursor: Cursor) => {
    cursorRef.current = nextCursor;
    setCursor(nextCursor);
  };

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

  const patchVariable = (index: number, patch: Partial<FormulaVariable>) =>
    setVariables((current) => current.map((v, i) => (i === index ? { ...v, ...patch } : v)));

  const handleSymbolDone = async (tileKey: string, node: StoredNode) => {
    const target = symbolEditor;
    setSymbolEditor(null);
    if (target === 'new') {
      const symbols = await db.symbols.toArray();
      const exactSaved = symbols.find((s) => s.tileKey === tileKey);
      const baseKey = normalizeSymbolKey(tileKey);
      const fallbackSaved =
        !exactSaved && baseKey
          ? symbols.find((s) => normalizeSymbolKey(s.tileKey) === baseKey)
          : undefined;
      const matched = exactSaved ?? fallbackSaved;
      setVariables((current) => [
        ...current,
        {
          tileKey,
          node,
          description: matched?.defaultDescription ?? '',
          unit: matched?.defaultUnit ?? '',
          isAuto: false,
          isManual: true,
        },
      ]);
    } else if (typeof target === 'number') {
      patchVariable(target, { tileKey, node });
    }
  };

  return (
    <section className="fixed inset-0 z-[100] mx-auto flex h-dvh w-full max-w-[360px] flex-col overflow-hidden bg-[#EDF6F7] text-[#102A2E] dark:bg-[#0E1A1C] dark:text-[#E6F4F5]">
      <header className="shrink-0 border-b border-[#D8ECEE] bg-white px-3 pt-[max(0.5rem,env(safe-area-inset-top,0px))] pb-2 dark:border-[#243D42] dark:bg-[#0B1517]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.removeItem('physics-formula-draft-v1');
              } catch {}
              onCancel();
            }}
            aria-label="Закрыть"
            className="rounded-lg p-2"
          >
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
            <MathAstCanvas ast={ast} cursor={cursor} onCursorChange={setCursorSync} />
          </main>
          <MathKeyboard
            onInsert={insert}
            onInsertSequence={insertSequence}
            onMove={move}
            onBackspace={erase}
            onClear={() => {
              astRef.current = [];
              const resetCursor = { path: [], index: 0 };
              cursorRef.current = resetCursor;
              setAst([]);
              setCursor(resetCursor);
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
                    onClick={() => setSymbolEditor('new')}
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
                    <div className="flex items-center justify-between gap-2">
                      {!v.isAuto ? (
                        <button
                          type="button"
                          onClick={() => setSymbolEditor(i)}
                          aria-label="Изменить обозначение величины"
                          className="flex items-center gap-2 rounded-xl border border-[#D8ECEE] bg-white px-3 py-1.5 dark:border-[#243D42] dark:bg-[#162629]"
                        >
                          <MathRenderer nodes={[v.node]} className="text-black dark:text-white" />
                          <Pencil size={14} className="text-[#0E7490] dark:text-[#14B8A6]" />
                        </button>
                      ) : (
                        <MathRenderer nodes={[v.node]} className="text-black dark:text-white" />
                      )}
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
      {symbolEditor !== null && (
        <SymbolEditorSheet
          initialNode={typeof symbolEditor === 'number' ? variables[symbolEditor]?.node : undefined}
          onClose={() => setSymbolEditor(null)}
          onDone={(tileKey, node) => {
            void handleSymbolDone(tileKey, node);
          }}
        />
      )}
    </section>
  );
}
