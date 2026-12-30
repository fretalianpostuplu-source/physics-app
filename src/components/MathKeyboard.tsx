import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MathNode, FuncNode } from '../utils/formulaAst';

interface Props {
  onInsert: (node: MathNode) => void;
  onInsertSequence: (nodes: MathNode[]) => void;
  onMove: (direction: 'left' | 'right' | 'up' | 'down') => void;
  onBackspace: () => void;
  onClear: () => void;
  onDivide?: () => void;
}

type Tab = 'arithmetic' | 'functions' | 'trig' | 'calculus' | 'abc' | 'rus' | 'greek';

interface PopupState {
  key: string;
  items: string[];
  anchorEl: HTMLElement;
}

function haptic(ms: number) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore unsupported environments
  }
}

const base =
  'rounded-xl border border-[#D8ECEE] bg-white text-[#102A2E] transition-all duration-75 active:scale-[0.92] active:brightness-125 dark:active:bg-teal-500/30 active:bg-slate-300/80 active:ring-1 active:ring-teal-400/50 dark:border-[#243D42] dark:bg-[#162629] dark:text-[#E6F4F5]';
const lowerGreek = 'αβγδεζηθικλμνξοπρστυφχψω'.split('');
const upperGreek = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ'.split('');

export function MathKeyboard({
  onInsert,
  onInsertSequence,
  onMove,
  onBackspace,
  onClear,
  onDivide,
}: Props) {
  const [tab, setTab] = useState<Tab>('arithmetic');
  const [letterLang, setLetterLang] = useState<'abc' | 'rus'>('abc');
  const [shift, setShift] = useState<'off' | 'once' | 'lock'>('off');
  const [popup, setPopup] = useState<PopupState | null>(null);
  const [hoveredChoice, setHoveredChoice] = useState<string | null>(null);
  const [pressedKey, setPressedKey] = useState<string | null>(null);

  const lastClickTimeRef = useRef<Record<string, number>>({});
  const lastGeneralClickTimeRef = useRef<number>(0);
  const holdIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const popupKeyRef = useRef<string | null>(null);
  const popupOpenRef = useRef(false);
  const popupSelectionRef = useRef(false);
  const didOpenPopupRef = useRef(false);
  const insertRef = useRef<(v: string) => void>(() => {});
  const popupRef = useRef<HTMLElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const hoveredChoiceRef = useRef<string | null>(null);
  const pointerStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const pressedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerPressEffect = (keyLabel: string) => {
    haptic(10);
    setPressedKey(keyLabel);
    if (pressedTimerRef.current) clearTimeout(pressedTimerRef.current);
    pressedTimerRef.current = setTimeout(() => {
      setPressedKey(null);
    }, 110);
  };

  const clearHoldTimer = () => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;
    if (holdIntervalRef.current) clearInterval(holdIntervalRef.current);
    holdIntervalRef.current = null;
  };

  const closePopup = () => {
    clearHoldTimer();
    popupKeyRef.current = null;
    popupOpenRef.current = false;
    hoveredChoiceRef.current = null;
    setHoveredChoice(null);
    setPopup(null);
  };

  const choosePopupOption = (value: string) => {
    if (popupSelectionRef.current) return;
    popupSelectionRef.current = true;
    haptic(12);
    didOpenPopupRef.current = false;
    hoveredChoiceRef.current = null;
    if (value === 'English') {
      setLetterLang('abc');
      setTab('abc');
      setShift((s) => (s === 'once' ? 'off' : s));
    } else if (value === 'Русский') {
      setLetterLang('rus');
      setTab('rus');
      setShift((s) => (s === 'once' ? 'off' : s));
    } else {
      insertRef.current(value);
    }
    closePopup();
  };

  const pickChoiceByPointer = (clientX: number, clientY: number): string | null => {
    if (!popupRef.current) return null;
    const choiceEls = Array.from(popupRef.current.querySelectorAll<HTMLElement>('[data-popup-choice]'));
    if (choiceEls.length === 0) return null;

    // Group elements by approximate row (clientY close to rect.top / rect.bottom or center Y)
    // Find the row closest to clientY
    let bestRowY: number | null = null;
    let minRowDist = Infinity;

    const rects = choiceEls.map((el) => ({
      el,
      choice: el.dataset.popupChoice ?? '',
      rect: el.getBoundingClientRect(),
    }));

    for (const item of rects) {
      const centerY = item.rect.top + item.rect.height / 2;
      const dist = Math.abs(centerY - clientY);
      if (dist < minRowDist) {
        minRowDist = dist;
        bestRowY = centerY;
      }
    }

    if (bestRowY === null) return null;

    // Filter items belonging to the closest row (e.g. within 20px vertical distance of bestRowY)
    const rowItems = rects.filter((item) => {
      const centerY = item.rect.top + item.rect.height / 2;
      return Math.abs(centerY - bestRowY!) < 20;
    });

    if (rowItems.length === 0) return null;

    // Find the item in this row whose horizontal center is closest to clientX
    let bestChoice: string | null = null;
    let minXDist = Infinity;

    for (const item of rowItems) {
      const centerX = item.rect.left + item.rect.width / 2;
      const xDist = Math.abs(centerX - clientX);
      if (xDist < minXDist) {
        minXDist = xDist;
        bestChoice = item.choice;
      }
    }

    return bestChoice;
  };

  useLayoutEffect(() => {
    if (!popup || !popupRef.current) return;
    const anchorRect = popup.anchorEl.getBoundingClientRect();
    const popupRect = popupRef.current.getBoundingClientRect();
    const idealLeft = anchorRect.left + anchorRect.width / 2 - popupRect.width / 2;
    const left = Math.min(Math.max(8, idealLeft), window.innerWidth - popupRect.width - 8);
    const top = Math.max(8, anchorRect.top - popupRect.height - 8);

    popupRef.current.style.left = `${left}px`;
    popupRef.current.style.top = `${top}px`;

    if (hoveredChoiceRef.current === null && pointerStartPosRef.current) {
      const initialChoice = pickChoiceByPointer(pointerStartPosRef.current.x, pointerStartPosRef.current.y);
      if (initialChoice) {
        hoveredChoiceRef.current = initialChoice;
        setHoveredChoice(initialChoice);
      }
    }
  }, [popup]);

  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      const keyEl = target?.closest<HTMLElement>('[data-popup-key]');
      if (
        !target?.closest('[data-popup-container]') &&
        !(keyEl?.dataset.popupKey === popupKeyRef.current && !popupOpenRef.current)
      ) {
        didOpenPopupRef.current = false;
        closePopup();
      }
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      if (!popupOpenRef.current) return;
      const choice = pickChoiceByPointer(event.clientX, event.clientY);
      if (choice && choice !== hoveredChoiceRef.current) {
        haptic(8);
      }
      hoveredChoiceRef.current = choice;
      setHoveredChoice(choice);
    };

    const release = (event: PointerEvent) => {
      clearHoldTimer();
      setPressedKey(null);
      if (popupOpenRef.current) {
        const choice = hoveredChoiceRef.current ?? pickChoiceByPointer(event.clientX, event.clientY);
        if (choice) {
          choosePopupOption(choice);
        } else {
          didOpenPopupRef.current = false;
          closePopup();
        }
      } else if (didOpenPopupRef.current) {
        didOpenPopupRef.current = false;
        closePopup();
      }
    };

    const cancel = (_event: PointerEvent) => {
      clearHoldTimer();
      setPressedKey(null);
      didOpenPopupRef.current = false;
      closePopup();
    };

    const handleBlur = () => {
      clearHoldTimer();
      setPressedKey(null);
      didOpenPopupRef.current = false;
      closePopup();
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', handleBlur);
      clearHoldTimer();
    };
  }, []);

  const char = (value: string): MathNode => ({ type: 'char', value });
  const text = (value: string) => onInsert(char(value));

  const insert = (v: string) => {
    if (v === '·10ⁿ') {
      onInsertSequence([char('·'), char('1'), char('0'), { type: 'sup', body: [] }]);
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === 'd/dx') {
      onInsert({ type: 'diff', target: [], variable: [char('x')] });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === 'd/d□') {
      onInsert({ type: 'diff', target: [], variable: [] });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === '∫□dx') {
      onInsert({ type: 'integral', target: [], variable: [char('x')] });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === '∫□d□') {
      onInsert({ type: 'integral', target: [], variable: [] });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === 'Σ') {
      onInsert({ type: 'sum', top: [], fromVar: [], fromVal: [], target: [] });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === 'lim') {
      onInsert({ type: 'limit', variable: [], to: [], target: [] });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === '…') {
      onInsert({ type: 'char', value: '…' });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === '□/□') {
      onInsert({ type: 'frac', num: [], den: [] });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === '÷') {
      onDivide?.();
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === '√□' || v === '³√□' || v === 'ⁿ√□') {
      onInsert({
        type: 'sqrt',
        ...(v === '³√□' ? { index: [char('3')] } : v === 'ⁿ√□' ? { index: [] } : {}),
        body: [],
      });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === '□²' || v === '□ⁿ' || v === '□³' || v === '□⁻¹') {
      onInsert({
        type: 'sup',
        body:
          v === '□²'
            ? [char('2')]
            : v === '□³'
              ? [char('3')]
              : v === '□⁻¹'
                ? [char('−'), char('1')]
                : [],
      });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === '□ₙ') {
      onInsert({ type: 'sub', body: [] });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === '(□)') {
      onInsert({ type: 'paren', body: [] });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === 'GROUP') {
      onInsert({ type: 'group', body: [] });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === '[□]') {
      onInsert({ type: 'paren', bracket: 'square', body: [] });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === '|□|') {
      onInsert({ type: 'abs', body: [] });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === '□⃗') {
      onInsert({ type: 'vec', body: [] });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (
      [
        'sin',
        'cos',
        'tg',
        'ctg',
        'ln',
        'lg',
        'arcsin',
        'arccos',
        'arctg',
        'arcctg',
        'sinh',
        'cosh',
        'tanh',
        'coth',
      ].includes(v)
    ) {
      onInsert({
        type: 'func',
        name: v as FuncNode['name'],
        arg: [],
      });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    if (v === 'log' || v === 'log□') {
      onInsert({
        type: 'func',
        name: 'log',
        base: [],
        arg: [],
      });
      setShift((s) => (s === 'once' ? 'off' : s));
      return;
    }
    text(v);
    setShift((s) => (s === 'once' ? 'off' : s));
  };

  insertRef.current = insert;

  const isLocallyPressed = (label: string) => pressedKey === label;

  const key = (label: string, options: string[] = [], compact = false) => (
    <button
      type="button"
      key={label}
      onPointerDown={(e) => {
        e.preventDefault();
        triggerPressEffect(label);
        didOpenPopupRef.current = false;
        clearHoldTimer();
        pointerStartPosRef.current = { x: e.clientX, y: e.clientY };
        if (options.length) {
          popupSelectionRef.current = false;
          popupKeyRef.current = label;
          const currentAnchor = e.currentTarget;

          holdTimerRef.current = setTimeout(() => {
            didOpenPopupRef.current = true;
            popupOpenRef.current = true;
            haptic(18);
            hoveredChoiceRef.current = null;
            setHoveredChoice(null);
            setPopup({ key: label, items: options, anchorEl: currentAnchor });
          }, 250);
        }
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        clearHoldTimer();
        setPressedKey(null);
        if (!didOpenPopupRef.current && !popupOpenRef.current) {
          popupKeyRef.current = null;
          const now = performance.now();
          const lastTime = lastClickTimeRef.current[label] || 0;
          if (now - lastTime >= 60) {
            lastClickTimeRef.current[label] = now;
            insert(label);
          }
        }
      }}
      onPointerLeave={() => {
        clearHoldTimer();
      }}
      onPointerCancel={() => {
        clearHoldTimer();
        setPressedKey(null);
        didOpenPopupRef.current = false;
        closePopup();
      }}
      data-popup-key={options.length > 0 ? label : undefined}
      className={`${base} touch-none relative flex min-h-10 select-none items-center justify-center ${compact ? 'px-0 text-xs' : 'px-1 text-sm'} font-medium ${
        /^(?:[0-9]|,|=)$/.test(label) ? 'bg-[#E7F1F2] dark:bg-[#243D42]' : ''
      } ${isLocallyPressed(label) ? 'scale-[0.92] brightness-125 bg-slate-300/80 ring-1 ring-teal-400/50 dark:bg-teal-500/30' : ''}`}
    >
      {label === '□/□' ? (
        <svg viewBox="0 0 24 24" className="h-6 w-6" aria-label="Дробь">
          <rect
            x="8"
            y="1"
            width="8"
            height="7"
            rx="1"
            fill="none"
            stroke="currentColor"
            strokeDasharray="2 1.5"
          />
          <path d="M3 12h18" stroke="currentColor" strokeWidth="1.5" />
          <rect
            x="8"
            y="16"
            width="8"
            height="7"
            rx="1"
            fill="none"
            stroke="currentColor"
            strokeDasharray="2 1.5"
          />
        </svg>
      ) : label === '□⃗' ? (
        <svg viewBox="0 0 24 24" className="h-6 w-6" aria-label="Вектор">
          <path d="M6 6h12m0 0-3-2.5M18 6l-3 2.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="7" y="11" width="10" height="10" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2.2 1.6" />
        </svg>
      ) : label === 'GROUP' ? (
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-label="Объединить в величину">
          <rect x="3.5" y="3.5" width="17" height="17" rx="3.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeDasharray="3.2 2.1" />
        </svg>
      ) : (
        label === 'ν' ? (
          <span className="italic inline-block pr-[0.06em]" style={{ fontFamily: "'Cambria Math', 'STIX Two Math', 'Times New Roman', Georgia, serif" }}>
            {label}
          </span>
        ) : (
          label
        )
      )}
      {options.length > 0 && (
        <i className="absolute bottom-1 right-1 h-1 w-1 rounded-full bg-[#0E7490] dark:bg-[#2DD4BF]" />
      )}
    </button>
  );

  const service = (label: string, action: () => void) => {
    const isHoldable = label === '⌫' || label === '←' || label === '→';
    return (
      <button
        key={label}
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          triggerPressEffect(label);
          clearHoldTimer();
          const now = performance.now();
          if (now - lastGeneralClickTimeRef.current < 60) {
            return;
          }
          lastGeneralClickTimeRef.current = now;
          action();

          if (isHoldable) {
            holdTimerRef.current = setTimeout(() => {
              holdIntervalRef.current = setInterval(() => {
                haptic(6);
                action();
              }, 100);
            }, 400);
          }
        }}
        onPointerUp={(e) => {
          e.preventDefault();
          clearHoldTimer();
        }}
        onPointerLeave={() => {
          clearHoldTimer();
        }}
        onPointerCancel={() => {
          clearHoldTimer();
        }}
        aria-label={label === '←' ? 'Влево' : label === '→' ? 'Вправо' : undefined}
        className={`${base} flex min-h-9 items-center justify-center text-sm font-semibold ${isLocallyPressed(label) ? 'scale-[0.92] brightness-125 bg-slate-300/80 ring-1 ring-teal-400/50 dark:bg-teal-500/30' : ''}`}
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
  };

  const toggleShift = () => {
    haptic(10);
    setShift((current) => (current === 'off' ? 'once' : current === 'once' ? 'lock' : 'off'));
  };

  const grid = (items: string[], columns: number) => (
    <div style={{ gridTemplateColumns: `repeat(${columns},minmax(0,1fr))` }} className="grid gap-1">
      {items.map((v) => key(v))}
    </div>
  );

  const tabs: Tab[] = ['arithmetic', 'functions', 'trig', 'calculus'];
  const names = ['+ − / × ÷', 'f(x) e / log ln', 'sin cos / tg ctg', 'lim dx / ∫ Σ ∞'];
  const mathCells = [
    '(□)', '□ₙ', '7', '8', '9', '÷',
    '□/□', '√□', '4', '5', '6', '·',
    '□²', '□⃗', '1', '2', '3', '−',
    'π', '%', '0', ',', '=', '+',
  ];
  const choices: Record<string, string[]> = {
    '(□)': ['|□|', '[□]', 'GROUP'],
    '□ₙ': ['>', '≥', '<', '≤', '≈', '±'],
    '√□': ['³√□', 'ⁿ√□'],
    '·': ['×'],
    '□²': ['□ⁿ', '□³', '□⁻¹'],
    '□⃗': ['|□|', 'x', 'y', 't'],
    'π': ['Δ', 'α', 'ω', 'λ', 'μ', 'ρ', 'φ'],
    '%': ['°', '∞'],
  };
  const func = ['e', 'ln', 'lg', 'log', 'exp', 'f(x)', '!', '·10ⁿ', '|□|', '≈', '∞', 'const', 'GROUP'];
  const trig = ['rad', 'sin', 'cos', 'tg', 'ctg', '°', 'arcsin', 'arccos', 'arctg', 'arcctg', 'sinh', 'cosh', 'tanh', 'coth'];
  const calculus = ['d/dx', 'd/d□', '∫□dx', '∫□d□', 'Σ', 'lim', 'dx', 'dy', 'Δ', '∞', "y'", 'aₙ', '…'];

  return (
    <section
      ref={sectionRef}
      className="w-full max-w-[360px] shrink-0 border-t border-[#D8ECEE] bg-[#F5FAFA] p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] dark:border-[#243D42] dark:bg-[#0B1517]"
    >
      <div className="mb-2 grid grid-cols-6 gap-1">
        <button
          type="button"
          data-popup-key="letter-layout"
          onPointerDown={(e) => {
            e.preventDefault();
            triggerPressEffect('letter-layout');
            didOpenPopupRef.current = false;
            clearHoldTimer();
            pointerStartPosRef.current = { x: e.clientX, y: e.clientY };
            popupSelectionRef.current = false;
            popupKeyRef.current = 'letter-layout';
            const currentAnchor = e.currentTarget;

            holdTimerRef.current = setTimeout(() => {
              didOpenPopupRef.current = true;
              popupOpenRef.current = true;
              haptic(18);
              hoveredChoiceRef.current = null;
              setHoveredChoice(null);
              setPopup({ key: 'letter-layout', items: ['English', 'Русский'], anchorEl: currentAnchor });
            }, 250);
          }}
          onPointerUp={(e) => {
            e.preventDefault();
            clearHoldTimer();
            setPressedKey(null);
            if (!didOpenPopupRef.current && !popupOpenRef.current) {
              popupKeyRef.current = null;
              const now = performance.now();
              if (now - lastGeneralClickTimeRef.current >= 60) {
                lastGeneralClickTimeRef.current = now;
                setTab((t) => {
                  const next = t === letterLang ? 'arithmetic' : letterLang;
                  if (next === 'abc' || next === 'rus') setShift((s) => (s === 'once' ? 'off' : s));
                  return next;
                });
              }
            }
          }}
          onPointerLeave={() => {
            clearHoldTimer();
          }}
          onPointerCancel={() => {
            clearHoldTimer();
            setPressedKey(null);
            didOpenPopupRef.current = false;
            closePopup();
          }}
          className={`${base} touch-none relative flex min-h-9 select-none items-center justify-center text-sm font-semibold ${
            tab === 'abc' || tab === 'rus' ? 'ring-1 ring-[#0E7490] dark:ring-[#2DD4BF]' : ''
          } ${isLocallyPressed('letter-layout') ? 'scale-[0.92] brightness-125 bg-slate-300/80 ring-1 ring-teal-400/50 dark:bg-teal-500/30' : ''}`}
        >
          {letterLang === 'rus' ? 'абв' : 'abc'}
          <i className="absolute bottom-1 right-1 h-1 w-1 rounded-full bg-[#0E7490] dark:bg-[#2DD4BF]" />
        </button>
        {service('αβγ', () =>
          setTab((t) => {
            const next = t === 'greek' ? 'arithmetic' : 'greek';
            if (next === 'greek') setShift((s) => (s === 'once' ? 'off' : s));
            return next;
          })
        )}
        {service('AC', onClear)}
        {service('←', () => onMove('left'))}
        {service('→', () => onMove('right'))}
        {service('⌫', onBackspace)}
      </div>
      <div className="mb-2 grid grid-cols-4 gap-1">
        {tabs.map((value, i) => (
          <button
            key={value}
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              triggerPressEffect(value);
              setTab(value);
            }}
            className={`rounded-full px-1 py-1.5 text-[10px] font-semibold transition-all duration-75 active:scale-[0.92] ${
              tab === value
                ? 'bg-[#102A2E] text-white dark:bg-[#E6F4F5] dark:text-[#0B1517]'
                : 'bg-[#E7F1F2] text-[#4F6F75] dark:bg-[#162629] dark:text-[#8FB3B8]'
            } ${isLocallyPressed(value) ? 'scale-[0.92] brightness-125' : ''}`}
          >
            {names[i]}
          </button>
        ))}
      </div>
      <div className="min-h-[176px]">
        {tab === 'arithmetic' && (
          <div className="grid grid-cols-6 gap-1">
            {mathCells.map((v) => key(v, choices[v] ?? []))}
          </div>
        )}
        {tab === 'functions' && grid(func, 6)}
        {tab === 'trig' && grid(trig, 5)}
        {tab === 'calculus' && grid(calculus, 5)}
        {tab === 'abc' && (
          <div className="space-y-1">
            <div className="grid grid-cols-10 gap-1">
              {'qwertyuiop'.split('').map((v) => key(shift !== 'off' ? v.toUpperCase() : v))}
            </div>
            <div className="mx-auto grid w-[90%] grid-cols-9 gap-1">
              {'asdfghjkl'.split('').map((v) => key(shift !== 'off' ? v.toUpperCase() : v))}
            </div>
            <div className="mx-auto grid w-[80%] grid-cols-8 gap-1">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  toggleShift();
                }}
                className={`${base} relative flex min-h-10 items-center justify-center px-1 text-sm font-medium ${
                  shift === 'lock'
                    ? 'bg-[#B8E5E8] ring-2 ring-[#0E7490] dark:bg-[#164B50]'
                    : shift === 'once'
                      ? 'bg-[#D8ECEE] dark:bg-[#243D42]'
                      : ''
                }`}
              >
                ⇧{shift === 'lock' && <i className="absolute bottom-1 h-0.5 w-3 rounded bg-current" />}
              </button>
              {'zxcvbnm'.split('').map((v) => key(shift !== 'off' ? v.toUpperCase() : v))}
            </div>
          </div>
        )}
        {tab === 'rus' && (
          <div className="space-y-1">
            <div className="grid grid-cols-12 gap-0.5">
              {'йцукенгшщзхъ'.split('').map((v) => {
                const ch = shift !== 'off' ? v.toUpperCase() : v;
                const opts = v === 'е' ? [shift !== 'off' ? 'Ё' : 'ё'] : [];
                return key(ch, opts, true);
              })}
            </div>
            <div className="mx-auto grid w-[92%] grid-cols-11 gap-0.5">
              {'фывапролджэ'.split('').map((v) => key(shift !== 'off' ? v.toUpperCase() : v, [], true))}
            </div>
            <div className="mx-auto grid w-[84%] grid-cols-10 gap-0.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  toggleShift();
                }}
                className={`${base} relative flex min-h-10 items-center justify-center px-0.5 text-sm font-medium ${
                  shift === 'lock'
                    ? 'bg-[#B8E5E8] ring-2 ring-[#0E7490] dark:bg-[#164B50]'
                    : shift === 'once'
                      ? 'bg-[#D8ECEE] dark:bg-[#243D42]'
                      : ''
                }`}
              >
                ⇧{shift === 'lock' && <i className="absolute bottom-1 h-0.5 w-3 rounded bg-current" />}
              </button>
              {'ячсмитьбю'.split('').map((v) => key(shift !== 'off' ? v.toUpperCase() : v, [], true))}
            </div>
          </div>
        )}
        {tab === 'greek' && (
          <div className="space-y-1">
            {[0, 1, 2].map((row) => (
              <div
                key={row}
                className={`mx-auto grid gap-1 ${row === 2 ? 'w-[90%] grid-cols-9' : 'w-[80%] grid-cols-8'}`}
              >
                {row === 2 && (
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      toggleShift();
                    }}
                    className={`${base} relative flex min-h-10 items-center justify-center px-1 text-sm font-medium ${
                      shift === 'lock'
                        ? 'bg-[#B8E5E8] ring-2 ring-[#0E7490] dark:bg-[#164B50]'
                        : shift === 'once'
                          ? 'bg-[#D8ECEE] dark:bg-[#243D42]'
                          : ''
                    }`}
                  >
                    ⇧{shift === 'lock' && <i className="absolute bottom-1 h-0.5 w-3 rounded bg-current" />}
                  </button>
                )}
                {(shift !== 'off' ? upperGreek : lowerGreek).slice(row * 8, row * 8 + 8).map((v) => key(v))}
              </div>
            ))}
          </div>
        )}
      </div>
      {popup &&
        createPortal(
          <span
            ref={popupRef}
            data-popup-container
            style={{
              position: 'fixed',
              left: 0,
              top: 0,
            }}
            className="fixed z-[9999] flex w-max max-w-[344px] flex-wrap items-center gap-1 rounded-xl border border-[#D8ECEE] bg-white p-1 shadow-xl dark:border-[#243D42] dark:bg-[#162629]"
            onClick={(event) => event.stopPropagation()}
          >
            {popup.items.map((item) => {
              const isHovered = hoveredChoice === item;
              return (
                <span
                  data-popup-choice={item}
                  key={item}
                  onPointerEnter={() => {
                    if (hoveredChoiceRef.current !== item) haptic(8);
                    hoveredChoiceRef.current = item;
                    setHoveredChoice(item);
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                  onPointerUp={(event) => {
                    event.stopPropagation();
                    choosePopupOption(item);
                  }}
                  onClick={(event) => {
                    event.stopPropagation();
                    choosePopupOption(item);
                  }}
                  className={`min-w-9 rounded-lg px-2.5 py-2 text-center text-sm font-medium transition-all duration-150 ${
                    isHovered
                      ? 'scale-105 bg-sky-500 text-white shadow-sm dark:bg-[#0EA5E9] dark:text-white'
                      : 'text-[#102A2E] hover:bg-sky-500/15 dark:text-[#E6F4F5] dark:hover:bg-sky-400/20'
                  }`}
                >
                  {item === 'GROUP' ? (
                    <span className="inline-flex items-center gap-1.5">
                      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                        <rect x="3.5" y="3.5" width="17" height="17" rx="3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="3.2 2.1" />
                      </svg>
                      <span className="text-xs">величина</span>
                    </span>
                  ) : (
                    item
                  )}
                </span>
              );
            })}
          </span>,
          document.body
        )}
    </section>
  );
}