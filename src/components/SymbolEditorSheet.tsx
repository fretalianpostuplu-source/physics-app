import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { MathNode as StoredNode } from '../types/models';
import {
  backspaceAt,
  fromMathNodes,
  getSlot,
  hasEmptySlot,
  insertAt,
  moveCursor,
  serializeAst,
  toMathNodes,
  type Cursor,
  type MathNode as VisualNode,
  type Slot,
} from '../utils/formulaAst';
import { MathAstCanvas } from './MathAstCanvas';
import { MathKeyboard } from './MathKeyboard';

interface SymbolEditorSheetProps {
  initialNode?: StoredNode;
  onDone: (tileKey: string, node: StoredNode) => void;
  onClose: () => void;
}

const makeId = () => `sym_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

function nodeToInitialAst(node?: StoredNode): Slot {
  if (!node) return [];
  if (node.type === 'group') {
    const out: Slot = fromMathNodes(node.content);
    if (node.sub) out.push({ type: 'sub', body: fromMathNodes(node.sub) });
    if (node.sup) out.push({ type: 'sup', body: fromMathNodes(node.sup) });
    return out;
  }
  return fromMathNodes([node]);
}

export function SymbolEditorSheet({ initialNode, onDone, onClose }: SymbolEditorSheetProps) {
  const [ast, setAst] = useState<Slot>(() => nodeToInitialAst(initialNode));
  const [cursor, setCursor] = useState<Cursor>(() => ({ path: [], index: nodeToInitialAst(initialNode).length }));
  const [error, setError] = useState('');
  const astRef = useRef(ast);
  const cursorRef = useRef(cursor);

  useEffect(() => {
    astRef.current = ast;
  }, [ast]);

  useEffect(() => {
    cursorRef.current = cursor;
  }, [cursor]);

  const clone = (value: Slot): Slot => structuredClone(value) as Slot;

  const setCursorSync = (nextCursor: Cursor) => {
    cursorRef.current = nextCursor;
    setCursor(nextCursor);
  };

  const insert = (node: VisualNode) => {
    setError('');
    const next = clone(astRef.current);
    const nextCursor = insertAt(next, cursorRef.current, node);
    astRef.current = next;
    cursorRef.current = nextCursor;
    setAst(next);
    setCursor(nextCursor);
  };

  const insertSequence = (nodes: VisualNode[]) => {
    setError('');
    const next = clone(astRef.current);
    let nextCursor = cursorRef.current;
    for (const node of nodes) nextCursor = insertAt(next, nextCursor, node);
    astRef.current = next;
    cursorRef.current = nextCursor;
    setAst(next);
    setCursor(nextCursor);
  };

  const insertDivision = () => {
    setError('');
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
    setError('');
    const next = clone(astRef.current);
    const nextCursor = backspaceAt(next, cursorRef.current);
    astRef.current = next;
    cursorRef.current = nextCursor;
    setAst(next);
    setCursor(nextCursor);
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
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
      } else if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        insert({ type: 'char', value: event.key === '-' ? '−' : event.key });
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleDone = () => {
    if (ast.length === 0) {
      setError('Введите обозначение величины.');
      return;
    }
    if (hasEmptySlot(ast)) {
      setError('Заполните пустые слоты.');
      return;
    }
    const stored = toMathNodes(ast);
    if (stored.length === 0) {
      setError('Введите обозначение величины.');
      return;
    }
    const node: StoredNode =
      stored.length === 1
        ? stored[0]
        : { id: makeId(), type: 'group', content: stored };
    const tileKey = serializeAst(ast).trim();
    if (!tileKey) {
      setError('Введите обозначение величины.');
      return;
    }
    onDone(tileKey, node);
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Обозначение величины"
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-[360px] flex-col overflow-hidden rounded-t-3xl border border-[#D8ECEE] bg-[#EDF6F7] text-[#102A2E] shadow-2xl dark:border-[#243D42] dark:bg-[#0E1A1C] dark:text-[#E6F4F5]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#D8ECEE] bg-white px-3 py-2.5 dark:border-[#243D42] dark:bg-[#0B1517]">
          <button type="button" onClick={onClose} aria-label="Закрыть" className="rounded-lg p-1.5">
            <X size={20} />
          </button>
          <h2 className="flex-1 text-sm font-bold">Обозначение величины</h2>
          <button
            type="button"
            onClick={handleDone}
            className="rounded-xl bg-[#0E6B74] px-4 py-1.5 text-sm font-semibold text-white dark:bg-[#14B8A6] dark:text-[#0B1517]"
          >
            Готово
          </button>
        </div>

        <div className="space-y-2 p-3">
          <MathAstCanvas
            ast={ast}
            cursor={cursor}
            onCursorChange={setCursorSync}
            minHeightClass="min-h-24"
            textSizeClass="text-2xl"
            placeholder="Введите величину"
          />
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </p>
          )}
        </div>

        <MathKeyboard
          onInsert={insert}
          onInsertSequence={insertSequence}
          onMove={move}
          onBackspace={erase}
          onClear={() => {
            setError('');
            astRef.current = [];
            const resetCursor = { path: [], index: 0 };
            cursorRef.current = resetCursor;
            setAst([]);
            setCursor(resetCursor);
          }}
          onDivide={insertDivision}
        />
      </section>
    </div>
  );
}
