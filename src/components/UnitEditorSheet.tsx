import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { backspaceAt, deserializeAst, insertAt, moveCursor, serializeAst, type Cursor, type MathNode, type Slot } from '../utils/formulaAst';

interface Props { unit: string; unitIndex?: number; onDone: (unit: string) => void; onClose: () => void }
interface UnitDraft { variableIndex: number; ast: Slot; cursor: Cursor; tab: 'si' | 'rus' | 'eng' }

const DRAFT_KEY = 'physics-unit-draft-v1';
const units = ['м', 'с', 'кг', 'Н', 'Дж', 'Вт', 'Па', 'А', 'В', 'Ом', 'Кл', 'Тл', 'Гц', 'рад', 'К', 'моль', 'Вб', 'Ф', 'Гн', 'эВ', 'к', 'М', 'мк', 'н', 'см'];
const base = 'rounded-xl border border-[#D8ECEE] bg-white text-[#102A2E] transition-all duration-75 active:scale-[0.92] active:brightness-125 dark:active:bg-teal-500/30 active:bg-slate-300/80 active:ring-1 active:ring-teal-400/50 dark:border-[#243D42] dark:bg-[#162629] dark:text-[#E6F4F5]';
const supMap: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' };

function haptic(ms: number) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore unsupported environments
  }
}

function parseUnitAst(unit: string): Slot {
  try {
    const normalized = (!unit.includes('frac(') ? unit.replace(/([^/\s]+)\/([^/\s]+)/g, 'frac($1,$2)') : unit).replace(
      /[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g,
      (value) => `^(${value.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]/g, (char) => supMap[char] ?? char)})`,
    );
    return deserializeAst(normalized);
  } catch {
    return unit.split('').map((value) => ({ type: 'char' as const, value }));
  }
}

function readDraft(variableIndex: number): UnitDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UnitDraft>;
    if (
      parsed.variableIndex === variableIndex &&
      Array.isArray(parsed.ast) &&
      parsed.cursor &&
      Array.isArray(parsed.cursor.path) &&
      parsed.cursor.path.every((p): p is string => typeof p === 'string') &&
      typeof parsed.cursor.index === 'number' &&
      (parsed.tab === 'si' || parsed.tab === 'rus' || parsed.tab === 'eng')
    ) {
      return { variableIndex, ast: parsed.ast, cursor: parsed.cursor, tab: parsed.tab };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function UnitEditorSheet({ unit, unitIndex = 0, onDone, onClose }: Props) {
  const [initialDraft] = useState<UnitDraft | null>(() => readDraft(unitIndex));
  const [ast, setAst] = useState<Slot>(() => initialDraft?.ast ?? parseUnitAst(unit));
  const [cursor, setCursor] = useState<Cursor>(() => initialDraft?.cursor ?? { path: [], index: ast.length });
  const [tab, setTab] = useState<'si' | 'rus' | 'eng'>(() => initialDraft?.tab ?? 'si');
  const [shift, setShift] = useState<'off' | 'once' | 'locked'>('off');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const caretRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ variableIndex: unitIndex, ast, cursor, tab }));
    } catch {
      // ignore storage errors
    }
  }, [unitIndex, ast, cursor, tab]);

  useLayoutEffect(() => {
    const container = scrollRef.current;
    const caretEl = caretRef.current;
    if (!container || !caretEl) return;
    const cRect = container.getBoundingClientRect();
    const kRect = caretEl.getBoundingClientRect();
    const pad = 28;
    if (kRect.right > cRect.right - pad) {
      container.scrollLeft += kRect.right - (cRect.right - pad);
    } else if (kRect.left < cRect.left + pad) {
      container.scrollLeft -= cRect.left + pad - kRect.left;
    }
  }, [cursor, ast]);

  const clearDraft = () => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // ignore storage errors
    }
  };
  const handleDone = () => { haptic(10); clearDraft(); onDone(serializeAst(ast)); };
  const handleClose = () => { clearDraft(); onClose(); };
  const clone = (nodes: Slot): Slot => JSON.parse(JSON.stringify(nodes)) as Slot;
  const insert = (node: MathNode) => { const next = clone(ast); const nextCursor = insertAt(next, cursor, node); setAst(next); setCursor(nextCursor); };
  const chars = (value: string) => insert({ type: 'char', value });
  const move = (direction: 'left' | 'right') => setCursor((c) => moveCursor(ast, c, direction));
  const erase = () => { const next = clone(ast); const nextCursor = backspaceAt(next, cursor); setAst(next); setCursor(nextCursor); };

  const render = (nodes: Slot, path: string[] = []): ReactNode => {
    const isCurrentSlot = cursor.path.join('/') === path.join('/');
    const caret = (idx: number, keyId: string) =>
      isCurrentSlot && cursor.index === idx ? (
        <i ref={caretRef} key={keyId} className="mx-px h-[1.15em] w-[2px] shrink-0 animate-pulse bg-[#0E7490]" />
      ) : null;
    const renderNode = (node: MathNode, idx: number): ReactNode => {
      if (node.type === 'char') {
        return (
          <span
            key={idx}
            onClick={(e) => { e.stopPropagation(); setCursor({ path, index: idx + 1 }); }}
            onMouseDown={(e) => e.preventDefault()}
            className={`cursor-pointer ${node.value === ' ' ? 'inline-block w-2' : node.value === '=' ? 'px-1' : ''}`}
          >
            {node.value === ' ' ? '\u00a0' : node.value === '-' ? '−' : node.value}
          </span>
        );
      }
      if (node.type === 'frac') {
        return (
          <span
            key={idx}
            onClick={(e) => { e.stopPropagation(); setCursor({ path, index: idx + 1 }); }}
            onMouseDown={(e) => e.preventDefault()}
            className="inline-grid grid-rows-[1fr_auto_1fr] justify-items-center align-middle mx-1 text-sm"
          >
            <span
              onClick={(e) => { e.stopPropagation(); setCursor({ path: [...path, `${idx}:num`], index: node.num.length }); }}
              onMouseDown={(e) => e.preventDefault()}
              className="self-end inline-flex items-center justify-center pb-0.5 min-w-6 px-1 cursor-pointer"
            >
              {render(node.num, [...path, `${idx}:num`])}
            </span>
            <span aria-hidden="true" className="w-full justify-self-stretch h-[1.5px] bg-current my-[1px]" />
            <span
              onClick={(e) => { e.stopPropagation(); setCursor({ path: [...path, `${idx}:den`], index: node.den.length }); }}
              onMouseDown={(e) => e.preventDefault()}
              className="self-start inline-flex items-center justify-center pt-1 min-w-6 px-1 cursor-pointer"
            >
              {render(node.den, [...path, `${idx}:den`])}
            </span>
          </span>
        );
      }
      if (node.type === 'paren') {
        const open = node.bracket === 'square' ? '[' : '(';
        const close = node.bracket === 'square' ? ']' : ')';
        return (
          <span
            key={idx}
            onClick={(e) => { e.stopPropagation(); setCursor({ path: [...path, `${idx}:body`], index: node.body.length }); }}
            onMouseDown={(e) => e.preventDefault()}
            className="inline-flex items-center cursor-pointer"
          >
            <span>{open}</span>
            {render(node.body, [...path, `${idx}:body`])}
            <span>{close}</span>
          </span>
        );
      }
      if (node.type === 'sup') {
        return (
          <span
            key={idx}
            onClick={(e) => { e.stopPropagation(); setCursor({ path: [...path, `${idx}:body`], index: node.body.length }); }}
            onMouseDown={(e) => e.preventDefault()}
            className="self-start mb-[0.75em] ml-[0.03em] text-[0.7em] leading-none inline-flex items-center cursor-pointer"
          >
            {render(node.body, [...path, `${idx}:body`])}
          </span>
        );
      }
      if (node.type === 'sub') {
        return (
          <sub
            key={idx}
            onClick={(e) => { e.stopPropagation(); setCursor({ path: [...path, `${idx}:body`], index: node.body.length }); }}
            onMouseDown={(e) => e.preventDefault()}
            className="text-[0.7em] cursor-pointer"
          >
            {render(node.body, [...path, `${idx}:body`])}
          </sub>
        );
      }
      return (
        <span
          key={idx}
          onClick={(e) => { e.stopPropagation(); setCursor({ path: [...path, `${idx}:body`], index: 'body' in node ? node.body.length : 0 }); }}
          onMouseDown={(e) => e.preventDefault()}
          className="cursor-pointer"
        >
          {render('body' in node ? node.body : [], [...path, `${idx}:body`])}
        </span>
      );
    };

    const items: ReactNode[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const next = nodes[i + 1];
      const isBase = node.type !== 'sup' && !(node.type === 'char' && (node.value === ' ' || node.value === '·' || node.value === '='));
      if (isBase && next?.type === 'sup') {
        items.push(
          <span key={`g${i}`} className="inline-flex">
            <span
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => { e.stopPropagation(); setCursor({ path, index: i + 1 }); }}
              className="self-end inline-flex items-center"
            >
              {caret(i, `c${i}`)}
              {renderNode(node, i)}
              {caret(i + 1, `c${i + 1}`)}
            </span>
            {renderNode(next, i + 1)}
          </span>,
        );
        i++;
        continue;
      }
      items.push(
        <span
          key={`n${i}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => { e.stopPropagation(); setCursor({ path, index: i + 1 }); }}
          className="inline-flex items-center"
        >
          {caret(i, `c${i}`)}
          {node.type === 'sup' ? <span className="inline-flex">{renderNode(node, i)}</span> : renderNode(node, i)}
        </span>,
      );
    }

    const nested = path.length > 0;
    return (
      <span
        onClick={(e) => { e.stopPropagation(); setCursor({ path, index: nodes.length }); }}
        onMouseDown={(e) => e.preventDefault()}
        className={`inline-flex items-center justify-center cursor-pointer ${nested ? 'min-h-[1.2em] min-w-[1em]' : 'min-h-6 min-w-4'}`}
      >
        {nodes.length === 0 && (
          <span className={`inline-block rounded-sm border border-dashed border-[#8FB3B8] ${nested ? 'h-[1.05em] min-w-[1.05em]' : 'h-5 min-w-5'}`} />
        )}
        {items}
        {caret(nodes.length, 'cend')}
      </span>
    );
  };

  const key = (label: string, action: () => void, small = false) => (
    <button
      type="button"
      key={label}
      aria-label={label === '←' ? 'Влево' : label === '→' ? 'Вправо' : undefined}
      onClick={() => { haptic(10); action(); }}
      onMouseDown={e => e.preventDefault()}
      className={`${base} flex min-h-9 items-center justify-center ${small ? 'text-xs' : 'text-sm font-medium'}`}
    >
      {label === '←' ? (
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
          <path d="M19 12H5m0 0 6-6m-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : label === '→' ? (
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
          <path d="M5 12h14m0 0-6-6m6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        label
      )}
    </button>
  );
  const typeLetter = (letter: string) => { chars(shift === 'off' ? letter : letter.toUpperCase()); if (shift === 'once') setShift('off'); };
  const switchLayout = (layout: 'si' | 'rus' | 'eng') => setTab(layout);
  const toggleShift = () => { haptic(10); setShift(current => current === 'off' ? 'once' : current === 'once' ? 'locked' : 'off'); };
  const shiftKey = <button type="button" onClick={toggleShift} onMouseDown={e => e.preventDefault()} className={`${base} relative flex min-h-9 items-center justify-center px-1 text-sm font-medium ${shift === 'locked' ? 'bg-[#B8E5E8] ring-2 ring-[#0E7490] dark:bg-[#164B50]' : shift === 'once' ? 'bg-[#D8ECEE] dark:bg-[#243D42]' : ''}`}>⇧{shift === 'locked' && <i className="absolute bottom-1 h-0.5 w-3 rounded bg-current" />}</button>;
  const letterKey = (letter: string) => <button type="button" key={letter} onClick={() => { haptic(10); typeLetter(letter); }} onMouseDown={e => e.preventDefault()} className={`${base} flex min-h-9 items-center justify-center px-0.5 text-xs font-medium`}>{shift === 'off' ? letter : letter.toUpperCase()}</button>;
  const space = key('Пробел', () => chars(' '));
  const bottomRow = (
    <div className="mt-1 grid grid-cols-6 gap-1">
      {key('=', () => chars('='))}
      <div className="col-span-5 grid">{space}</div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40" onClick={handleClose}>
      <section role="dialog" aria-modal="true" aria-label="Единица измерения" onClick={e => e.stopPropagation()} className="flex max-h-[88dvh] w-full max-w-[360px] flex-col overflow-y-auto rounded-t-3xl border border-[#D8ECEE] bg-[#F5FAFA] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-[#102A2E] shadow-2xl dark:border-[#243D42] dark:bg-[#0B1517] dark:text-[#E6F4F5]">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Единица измерения</h2>
          <button type="button" onClick={handleDone} onMouseDown={e => e.preventDefault()} className="rounded-xl bg-[#0E6B74] px-4 py-2 text-sm font-semibold text-white dark:bg-[#14B8A6] dark:text-[#0B1517]">Готово</button>
        </div>
        <div
          ref={scrollRef}
          className="mb-3 flex min-h-20 items-center overflow-x-auto overscroll-x-contain rounded-2xl border border-[#D8ECEE] bg-white py-3 text-xl dark:border-[#243D42] dark:bg-[#162629] cursor-pointer"
          onClick={() => setCursor({ path: [], index: ast.length })}
          onMouseDown={e => e.preventDefault()}
        >
          <div className="shrink-0 w-max min-w-full flex items-center justify-center px-4">
            {ast.length ? render(ast) : <span className="inline-flex items-center gap-2"><i ref={caretRef} className="h-[1.15em] w-[2px] shrink-0 animate-pulse bg-[#0E7490]" /><span className="text-sm text-[#8FA9AD]">Единица измерения</span></span>}
          </div>
        </div>
        <div className="mb-2 grid grid-cols-7 gap-1">
          {key('СИ', () => switchLayout('si'), true)}
          {key('RUS', () => switchLayout('rus'), true)}
          {key('ENG', () => switchLayout('eng'), true)}
          {key('AC', () => { setAst([]); setCursor({ path: [], index: 0 }); }, true)}
          {key('←', () => move('left'), true)}
          {key('→', () => move('right'), true)}
          {key('⌫', erase, true)}
        </div>
        {tab === 'si' ? (
          <>
            <div className="grid grid-cols-6 gap-1">
              <button type="button" aria-label="Вставить дробь" onClick={() => { haptic(10); insert({ type: 'frac', num: [], den: [] }); }} onMouseDown={e => e.preventDefault()} className={`${base} flex min-h-9 items-center justify-center`}>
                <svg viewBox="0 0 24 24" className="h-6 w-6">
                  <rect x="8" y="1" width="8" height="7" rx="1" fill="none" stroke="currentColor" strokeDasharray="2 1.5" />
                  <path d="M3 12h18" stroke="currentColor" strokeWidth="1.5" />
                  <rect x="8" y="16" width="8" height="7" rx="1" fill="none" stroke="currentColor" strokeDasharray="2 1.5" />
                </svg>
              </button>
              {key('□ⁿ', () => insert({ type: 'sup', body: [] }))}
              {key('·', () => chars('·'))}
              {key('−', () => chars('−'))}
              {key('(□)', () => insert({ type: 'paren', body: [] }))}
              {key('°', () => chars('°'))}
              {key('%', () => chars('%'))}
              {['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'].map(v => key(v, () => chars(v)))}
              {units.map(v => key(v, () => chars(v), true))}
            </div>
            {bottomRow}
          </>
        ) : (
          <>
            <div className="space-y-1">
              {tab === 'rus' ? (
                <>
                  <div className="grid grid-cols-12 gap-1">{'йцукенгшщзхъ'.split('').map(letterKey)}</div>
                  <div className="mx-auto grid w-[92%] grid-cols-11 gap-1">{'фывапролджэ'.split('').map(letterKey)}</div>
                  <div className="mx-auto grid w-[84%] grid-cols-10 gap-1">{shiftKey}{'ячсмитьбю'.split('').map(letterKey)}</div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-10 gap-1">{'qwertyuiop'.split('').map(letterKey)}</div>
                  <div className="mx-auto grid w-[90%] grid-cols-9 gap-1">{'asdfghjkl'.split('').map(letterKey)}</div>
                  <div className="mx-auto grid w-[80%] grid-cols-8 gap-1">{shiftKey}{'zxcvbnm'.split('').map(letterKey)}</div>
                </>
              )}
            </div>
            {bottomRow}
          </>
        )}
      </section>
    </div>
  );
}
