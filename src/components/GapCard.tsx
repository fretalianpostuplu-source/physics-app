import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { TASK9_VOWELS, type GapSegment } from '../data/russian/task9';
import { TASK10_TILES } from '../data/russian/task10';
import { TASK15_TILES } from '../data/russian/task15';
import type { AnyGapCard } from '../utils/russianStorage';

interface GapCardProps {
  card: AnyGapCard;
  placed: Record<number, string>;
  onChangePlaced: (
    updater: (prev: Record<number, string>) => Record<number, string>
  ) => void;
  status: 'idle' | 'correct' | 'wrong';
  revealed?: boolean;
}

interface DragState {
  letter: string;
  fromGapIndex: number | null;
  offsetY: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
}

function splitIntoWordChunks(segments: GapSegment[]): GapSegment[][] {
  const chunks: GapSegment[][] = [[]];

  for (const seg of segments) {
    if (seg.type === 'gap') {
      chunks[chunks.length - 1].push(seg);
    } else {
      const parts = seg.text.split(' ');
      parts.forEach((part, idx) => {
        if (idx > 0) {
          chunks.push([]);
        }
        if (part.length > 0) {
          chunks[chunks.length - 1].push({ type: 'text', text: part });
        }
      });
    }
  }

  return chunks.filter((chunk) => chunk.length > 0);
}

function getWordSizing(
  card: AnyGapCard,
  isMultiWordPhrase: boolean
): {
  textClass: string;
  slotClass: string;
} {
  if (card.task === 15) {
    if (isMultiWordPhrase) {
      if (card.answerWord.length > 36) {
        return {
          textClass: 'text-[16px]',
          slotClass: 'w-[34px] h-[26px] text-[14px] mx-[1px]',
        };
      }
      return {
        textClass: 'text-[19px]',
        slotClass: 'w-[38px] h-[28px] text-[15px] mx-[1.5px]',
      };
    }

    const textLen = card.answerWord.length - card.answers.join('').length;
    const visualLen = textLen + card.answers.length * 2.4;

    if (visualLen <= 10) {
      return {
        textClass: 'text-[24px]',
        slotClass: 'w-[42px] h-[34px] text-[18px] mx-[2px]',
      };
    }
    if (visualLen <= 14) {
      return {
        textClass: 'text-[20px]',
        slotClass: 'w-[38px] h-[30px] text-[16px] mx-[1.5px]',
      };
    }
    if (visualLen <= 18) {
      return {
        textClass: 'text-[18px]',
        slotClass: 'w-[36px] h-[28px] text-[15px] mx-[1px]',
      };
    }
    return {
      textClass: 'text-[16px]',
      slotClass: 'w-[34px] h-[26px] text-[14px] mx-[1px]',
    };
  }

  const textLen = card.answerWord.length - card.answers.length;
  const visualLen = textLen + card.answers.length * 1.9;

  if (visualLen <= 9) {
    return {
      textClass: 'text-[26px]',
      slotClass: 'w-[32px] h-[34px] text-[21px] mx-[2px]',
    };
  }
  if (visualLen <= 12) {
    return {
      textClass: 'text-[22px]',
      slotClass: 'w-[28px] h-[30px] text-[18px] mx-[1.5px]',
    };
  }
  if (visualLen <= 15) {
    return {
      textClass: 'text-[19px]',
      slotClass: 'w-[25px] h-[27px] text-[16px] mx-[1px]',
    };
  }
  if (visualLen <= 18) {
    return {
      textClass: 'text-[16px]',
      slotClass: 'w-[22px] h-[25px] text-[14px] mx-[1px]',
    };
  }
  return {
    textClass: 'text-[14.5px]',
    slotClass: 'w-[20px] h-[23px] text-[13px] mx-[0.5px]',
  };
}

export function GapCard({
  card,
  placed,
  onChangePlaced,
  status,
  revealed = false,
}: GapCardProps) {
  const wordRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const lastTapRef = useRef<{ gapIndex: number; time: number } | null>(null);
  const onChangePlacedRef = useRef(onChangePlaced);
  onChangePlacedRef.current = onChangePlaced;

  const [dragging, setDragging] = useState<DragState | null>(null);
  const [hoveredGap, setHoveredGap] = useState<number | null>(null);

  const isLocked = status !== 'idle' || revealed;
  const isMultiWordPhrase = card.answerWord.includes(' ') && card.answerWord.length > 13;
  const { textClass, slotClass } = getWordSizing(card, isMultiWordPhrase);
  const tileOptions =
    card.task === 15 ? TASK15_TILES : card.task === 10 ? TASK10_TILES : TASK9_VOWELS;
  const isTwoTileLayout = tileOptions.length <= 2;

  const findGapAt = (x: number, y: number): number | null => {
    const container = wordRef.current;
    if (!container) return null;

    const slots = container.querySelectorAll<HTMLElement>('[data-gap-index]');
    let bestIdx: number | null = null;
    let bestDist = Infinity;

    for (const slot of slots) {
      const rect = slot.getBoundingClientRect();
      if (
        x >= rect.left - 12 &&
        x <= rect.right + 12 &&
        y >= rect.top - 18 &&
        y <= rect.bottom + 18
      ) {
        const cx = (rect.left + rect.right) / 2;
        const dist = Math.abs(x - cx);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = Number(slot.dataset.gapIndex);
        }
      }
    }
    return bestIdx;
  };

  useEffect(() => {
    dragRef.current = null;
    setDragging(null);
    setHoveredGap(null);
  }, [card.id]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      e.preventDefault();
      const updated: DragState = { ...d, x: e.clientX, y: e.clientY };
      dragRef.current = updated;
      setDragging(updated);

      const hit = findGapAt(e.clientX, e.clientY + updated.offsetY);
      setHoveredGap((prev) => (prev === hit ? prev : hit));
    };

    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      e.preventDefault();

      const movedDist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
      const targetGap = findGapAt(e.clientX, e.clientY + d.offsetY);

      dragRef.current = null;
      setDragging(null);
      setHoveredGap(null);

      // Двойной тап по заполненному слоту очищает его
      if (d.fromGapIndex !== null && movedDist < 10 && targetGap === d.fromGapIndex) {
        const now = Date.now();
        if (
          lastTapRef.current &&
          lastTapRef.current.gapIndex === d.fromGapIndex &&
          now - lastTapRef.current.time < 350
        ) {
          lastTapRef.current = null;
          const idxToClear = d.fromGapIndex;
          onChangePlacedRef.current((prev) => {
            const next = { ...prev };
            delete next[idxToClear];
            return next;
          });
          return;
        }
        lastTapRef.current = { gapIndex: d.fromGapIndex, time: now };
        return;
      }

      lastTapRef.current = null;

      onChangePlacedRef.current((prev) => {
        if (d.fromGapIndex === targetGap) return prev;
        const next = { ...prev };
        if (d.fromGapIndex !== null) {
          delete next[d.fromGapIndex];
        }
        if (targetGap !== null) {
          const occupant = next[targetGap];
          if (d.fromGapIndex !== null && occupant) {
            next[d.fromGapIndex] = occupant;
          }
          next[targetGap] = d.letter;
        }
        return next;
      });
    };

    const onCancel = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setDragging(null);
      setHoveredGap(null);
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, []);

  const startDrag = (
    e: ReactPointerEvent,
    letter: string,
    fromGapIndex: number | null
  ) => {
    if (isLocked) return;
    e.preventDefault();
    e.stopPropagation();
    const offsetY = e.pointerType === 'touch' ? -42 : 0;
    const initial: DragState = {
      letter,
      fromGapIndex,
      offsetY,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
    };
    dragRef.current = initial;
    setDragging(initial);
    setHoveredGap(findGapAt(e.clientX, e.clientY + offsetY));
  };

  const renderSegment = (seg: GapSegment, key: string) => {
    if (seg.type === 'text') {
      return (
        <span key={key} className="whitespace-pre">
          {seg.text}
        </span>
      );
    }

    const placedLetter = placed[seg.gapIndex];
    const isDraggedAway =
      dragging !== null && dragging.fromGapIndex === seg.gapIndex;
    const visibleLetter = isDraggedAway ? undefined : placedLetter;
    const isHovered = dragging !== null && hoveredGap === seg.gapIndex;

    let slotStyle =
      'inline-flex items-center justify-center shrink-0 rounded-lg border-[1.5px] font-semibold transition-colors touch-none select-none ';

    if (status === 'correct') {
      slotStyle +=
        'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    } else if (status === 'wrong' || revealed) {
      const isSlotRight = !revealed && placedLetter === seg.answer;
      slotStyle += isSlotRight
        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
        : 'border-red-500 bg-red-500/15 text-red-600 dark:text-red-400';
    } else if (isHovered) {
      slotStyle +=
        'border-[#0E7490] dark:border-[#14B8A6] bg-[#0E7490]/15 dark:bg-[#14B8A6]/20 text-[#0E7490] dark:text-[#14B8A6]';
    } else if (visibleLetter) {
      slotStyle +=
        'border-[#89B0B7] dark:border-[#3A5D64] bg-[#F2F9FA] dark:bg-[#1B2E32] text-[#102A2E] dark:text-[#E6F4F5] cursor-grab';
    } else {
      slotStyle +=
        'border-[#6C8C92] dark:border-[#3A5960] bg-transparent';
    }

    return (
      <div
        key={key}
        data-gap-index={seg.gapIndex}
        className={`${slotClass} ${slotStyle}`}
        onPointerDown={(e) => {
          if (!placedLetter) return;
          startDrag(e, placedLetter, seg.gapIndex);
        }}
      >
        {revealed ? seg.answer : (visibleLetter ?? '')}
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-5 py-2 select-none">
      {/* Слово (в одну строку) или фраза (аккуратный перенос между словами) */}
      <div className="w-full flex flex-col items-center gap-1.5">
        {isMultiWordPhrase ? (
          <div
            ref={wordRef}
            className={`w-full flex flex-wrap items-center justify-center gap-x-1.5 gap-y-2 font-medium leading-snug text-[#102A2E] dark:text-[#E6F4F5] ${textClass}`}
          >
            {splitIntoWordChunks(card.segments).map((chunk, chunkIdx) => (
              <span
                key={`chunk-${chunkIdx}`}
                className="inline-flex items-center whitespace-nowrap"
              >
                {chunk.map((seg, segIdx) =>
                  renderSegment(seg, `c${chunkIdx}-s${segIdx}`)
                )}
              </span>
            ))}
          </div>
        ) : (
          <div
            ref={wordRef}
            className={`flex flex-nowrap items-center justify-center whitespace-nowrap font-medium leading-none text-[#102A2E] dark:text-[#E6F4F5] ${textClass}`}
          >
            {card.segments.map((seg, idx) => renderSegment(seg, `seg-${idx}`))}
          </div>
        )}

        {card.hint && (
          <div className="text-sm text-[#4F6F75] dark:text-[#8FB3B8]">
            ({card.hint})
          </div>
        )}
      </div>

      {/* Палитра плиток (до ответа) или разбор правильного ответа */}
      {!isLocked ? (
        isTwoTileLayout ? (
          <div className="grid grid-cols-2 gap-3 w-full max-w-[180px]">
            {tileOptions.map((tile) => (
              <div
                key={tile}
                onPointerDown={(e) => startDrag(e, tile, null)}
                className="h-12 rounded-xl border-[1.5px] border-[#C5E2E6] dark:border-[#2C484E] bg-[#F2F9FA] dark:bg-[#1B2E32] text-[#102A2E] dark:text-[#E6F4F5] flex items-center justify-center text-xl font-semibold cursor-grab active:cursor-grabbing touch-none select-none shadow-sm"
              >
                {tile}
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2 w-full max-w-[232px]">
            {tileOptions.map((vowel) => (
              <div
                key={vowel}
                onPointerDown={(e) => startDrag(e, vowel, null)}
                className="h-11 rounded-xl border-[1.5px] border-[#C5E2E6] dark:border-[#2C484E] bg-[#F2F9FA] dark:bg-[#1B2E32] text-[#102A2E] dark:text-[#E6F4F5] flex items-center justify-center text-lg font-medium cursor-grab active:cursor-grabbing touch-none select-none shadow-sm"
              >
                {vowel}
              </div>
            ))}
          </div>
        )
      ) : status === 'correct' ? (
        <div className="text-sm font-medium text-emerald-600 dark:text-emerald-400">
          Верно
        </div>
      ) : (
        <div className="w-full max-h-[150px] overflow-y-auto overscroll-contain touch-pan-y rounded-2xl bg-[#EDF6F7] dark:bg-[#0E1A1C]/80 border border-[#D8ECEE] dark:border-[#243D42] px-3.5 py-3 text-center space-y-1.5">
          <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
            {revealed ? 'Слово пропущено · правильное написание:' : 'Правильное написание:'}
          </div>
          <div className="text-sm sm:text-base font-medium text-[#102A2E] dark:text-[#E6F4F5] leading-snug">
            {card.segments.map((seg, idx) =>
              seg.type === 'text' ? (
                <span key={`ans-t-${idx}`}>{seg.text}</span>
              ) : (
                <span
                  key={`ans-g-${seg.gapIndex}`}
                  className="font-bold text-emerald-600 dark:text-emerald-400"
                >
                  {seg.answer.toUpperCase()}
                </span>
              )
            )}
          </div>
          {card.rule && (
            <p className="text-xs leading-snug text-[#4F6F75] dark:text-[#8FB3B8] pt-0.5">
              {card.rule}
            </p>
          )}
        </div>
      )}

      {/* Плавающая плитка при перетаскивании */}
      {dragging &&
        createPortal(
          <div
            className="fixed pointer-events-none z-50 min-w-[44px] h-11 px-3 rounded-xl border-[1.5px] border-[#0E7490] dark:border-[#14B8A6] bg-[#F2F9FA] dark:bg-[#1B2E32] text-[#102A2E] dark:text-[#E6F4F5] flex items-center justify-center text-lg font-semibold shadow-lg opacity-95"
            style={{
              left: dragging.x,
              top: dragging.y + dragging.offsetY,
              transform: 'translate(-50%, -50%) scale(1.06)',
            }}
          >
            {dragging.letter}
          </div>,
          document.body
        )}
    </div>
  );
}
