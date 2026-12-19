import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { ParonymItem } from '../data/russian/task5';

interface ParonymCardProps {
  cardId: string;
  slots: ParonymItem[];
  tiles: string[];
  placed: Record<number, string>;
  onChangePlaced: (
    updater: (prev: Record<number, string>) => Record<number, string>
  ) => void;
  status: 'idle' | 'correct' | 'wrong';
  revealed?: boolean;
}

interface DragState {
  word: string;
  fromSlotIndex: number | null;
  offsetY: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
}

export function ParonymCard({
  cardId,
  slots,
  tiles,
  placed,
  onChangePlaced,
  status,
  revealed = false,
}: ParonymCardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const lastTapRef = useRef<{ slotIndex: number; time: number } | null>(null);
  const onChangePlacedRef = useRef(onChangePlaced);
  onChangePlacedRef.current = onChangePlaced;

  const [dragging, setDragging] = useState<DragState | null>(null);
  const [hoveredSlot, setHoveredSlot] = useState<number | null>(null);

  const isLocked = status !== 'idle' || revealed;
  const isCompact = slots.length >= 3;

  const findSlotAt = (x: number, y: number): number | null => {
    const container = containerRef.current;
    if (!container) return null;

    const rows = container.querySelectorAll<HTMLElement>('[data-paronym-slot]');
    let bestIdx: number | null = null;
    let bestDist = Infinity;

    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      if (
        x >= rect.left - 8 &&
        x <= rect.right + 8 &&
        y >= rect.top - 6 &&
        y <= rect.bottom + 6
      ) {
        const cy = (rect.top + rect.bottom) / 2;
        const dist = Math.abs(y - cy);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = Number(row.dataset.paronymSlot);
        }
      }
    }
    return bestIdx;
  };

  useEffect(() => {
    dragRef.current = null;
    setDragging(null);
    setHoveredSlot(null);
  }, [cardId]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      e.preventDefault();
      const updated: DragState = { ...d, x: e.clientX, y: e.clientY };
      dragRef.current = updated;
      setDragging(updated);

      const hit = findSlotAt(e.clientX, e.clientY + updated.offsetY);
      setHoveredSlot((prev) => (prev === hit ? prev : hit));
    };

    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      e.preventDefault();

      const movedDist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
      const targetSlot = findSlotAt(e.clientX, e.clientY + d.offsetY);

      dragRef.current = null;
      setDragging(null);
      setHoveredSlot(null);

      if (d.fromSlotIndex !== null && movedDist < 10 && targetSlot === d.fromSlotIndex) {
        const now = Date.now();
        if (
          lastTapRef.current &&
          lastTapRef.current.slotIndex === d.fromSlotIndex &&
          now - lastTapRef.current.time < 350
        ) {
          lastTapRef.current = null;
          const idxToClear = d.fromSlotIndex;
          onChangePlacedRef.current((prev) => {
            const next = { ...prev };
            delete next[idxToClear];
            return next;
          });
          return;
        }
        lastTapRef.current = { slotIndex: d.fromSlotIndex, time: now };
        return;
      }

      lastTapRef.current = null;

      onChangePlacedRef.current((prev) => {
        if (d.fromSlotIndex === targetSlot) return prev;
        const next = { ...prev };
        if (d.fromSlotIndex !== null) {
          delete next[d.fromSlotIndex];
        }
        if (targetSlot !== null) {
          const occupant = next[targetSlot];
          if (d.fromSlotIndex !== null && occupant) {
            next[d.fromSlotIndex] = occupant;
          }
          next[targetSlot] = d.word;
        }
        return next;
      });
    };

    const onCancel = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setDragging(null);
      setHoveredSlot(null);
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
    word: string,
    fromSlotIndex: number | null
  ) => {
    if (isLocked) return;
    e.preventDefault();
    e.stopPropagation();
    const offsetY = e.pointerType === 'touch' ? -40 : 0;
    const initial: DragState = {
      word,
      fromSlotIndex,
      offsetY,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
    };
    dragRef.current = initial;
    setDragging(initial);
    setHoveredSlot(findSlotAt(e.clientX, e.clientY + offsetY));
  };

  return (
    <div
      ref={containerRef}
      className={`flex-1 min-h-0 flex flex-col justify-between select-none ${
        isCompact ? 'gap-2 py-1.5' : 'gap-3 py-2'
      }`}
    >
      {/* Строки со значениями и слотами (при экстремально низком экране мягко прокручиваются внутри карточки) */}
      <div
        className={`min-h-0 overflow-y-auto overscroll-contain touch-pan-y ${
          isCompact ? 'space-y-1.5' : 'space-y-2'
        }`}
      >
        {slots.map((item, idx) => {
          const placedWord = placed[idx];
          const isDraggedAway =
            dragging !== null && dragging.fromSlotIndex === idx;
          const visibleWord = isDraggedAway ? undefined : placedWord;
          const isHovered = dragging !== null && hoveredSlot === idx;
          const isSlotCorrect = !revealed && placedWord === item.word;

          let rowBorder =
            'border-[#D8ECEE]/90 dark:border-[#243D42]/90 bg-[#F4F7F8]/70 dark:bg-[#0E1A1C]/50';
          if (isHovered) {
            rowBorder =
              'border-[#0E7490] dark:border-[#14B8A6] bg-[#0E7490]/10 dark:bg-[#14B8A6]/15';
          }

          let slotStyle = isCompact
            ? 'min-h-[26px] px-2 py-0.5 rounded-lg border-[1.5px] inline-flex items-center justify-center text-[13px] font-semibold transition-colors touch-none select-none '
            : 'min-h-[30px] px-2.5 py-0.5 rounded-lg border-[1.5px] inline-flex items-center justify-center text-sm font-semibold transition-colors touch-none select-none ';

          if (status === 'correct') {
            slotStyle +=
              'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
          } else if (revealed) {
            slotStyle +=
              'border-red-500/70 bg-red-500/10 text-[#102A2E] dark:text-[#E6F4F5]';
          } else if (status === 'wrong') {
            slotStyle += isSlotCorrect
              ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : 'border-red-500 bg-red-500/15 text-red-600 dark:text-red-400';
          } else if (isHovered) {
            slotStyle +=
              'border-[#0E7490] dark:border-[#14B8A6] bg-[#0E7490]/15 dark:bg-[#14B8A6]/20 text-[#0E7490] dark:text-[#14B8A6]';
          } else if (visibleWord) {
            slotStyle +=
              'border-[#89B0B7] dark:border-[#3A5D64] bg-[#F2F9FA] dark:bg-[#1B2E32] text-[#102A2E] dark:text-[#E6F4F5] cursor-grab';
          } else {
            slotStyle += isCompact
              ? 'border-dashed border-[#6C8C92] dark:border-[#3A5960] bg-transparent min-w-[96px] text-[11px] font-normal text-[#4F6F75]/70 dark:text-[#8FB3B8]/60'
              : 'border-dashed border-[#6C8C92] dark:border-[#3A5960] bg-transparent min-w-[116px] text-xs font-normal text-[#4F6F75]/70 dark:text-[#8FB3B8]/60';
          }

          return (
            <div
              key={`${cardId}-slot-${idx}`}
              data-paronym-slot={idx}
              className={`rounded-xl border transition-colors ${
                isCompact ? 'px-2.5 py-1.5 space-y-1' : 'px-2.5 py-2 space-y-1.5'
              } ${rowBorder}`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  className={slotStyle}
                  onPointerDown={(e) => {
                    if (!placedWord) return;
                    startDrag(e, placedWord, idx);
                  }}
                >
                  {revealed ? (
                    item.word
                  ) : visibleWord ? (
                    <span className={status === 'wrong' && !isSlotCorrect ? 'line-through' : ''}>
                      {visibleWord}
                    </span>
                  ) : (
                    'слово'
                  )}
                </div>

                {status === 'wrong' && !revealed && !isSlotCorrect && (
                  <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    → {item.word}
                  </span>
                )}
              </div>

              <p
                className={
                  isCompact
                    ? 'text-[11.5px] leading-tight text-[#4F6F75] dark:text-[#8FB3B8]'
                    : 'text-[12px] leading-snug text-[#4F6F75] dark:text-[#8FB3B8]'
                }
              >
                {item.cue}
              </p>
            </div>
          );
        })}
      </div>

      {/* Плитки паронимов или итог ответа */}
      {!isLocked ? (
        <div
          className={`shrink-0 flex flex-wrap items-center justify-center ${
            isCompact ? 'gap-1.5 pt-0.5' : 'gap-2 pt-1'
          }`}
        >
          {tiles.map((word) => {
            const isPlaced = Object.values(placed).includes(word);
            const isBeingDragged =
              dragging !== null &&
              dragging.fromSlotIndex === null &&
              dragging.word === word;

            const tilePad = isCompact
              ? 'px-2.5 py-1.5 text-[13px]'
              : 'px-3 py-2 text-sm';

            if (isPlaced || isBeingDragged) {
              return (
                <div
                  key={word}
                  aria-hidden="true"
                  className={`${tilePad} rounded-xl border border-transparent font-medium invisible pointer-events-none`}
                >
                  {word}
                </div>
              );
            }

            return (
              <div
                key={word}
                onPointerDown={(e) => startDrag(e, word, null)}
                className={`${tilePad} rounded-xl border-[1.5px] border-[#C5E2E6] dark:border-[#2C484E] bg-[#F2F9FA] dark:bg-[#1B2E32] text-[#102A2E] dark:text-[#E6F4F5] font-medium cursor-grab active:cursor-grabbing touch-none select-none shadow-sm`}
              >
                {word}
              </div>
            );
          })}
        </div>
      ) : (
        <div
          className={`shrink-0 text-xs sm:text-sm font-medium text-center ${
            status === 'correct'
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-red-500 dark:text-red-400'
          }`}
        >
          {status === 'correct'
            ? 'Верно'
            : revealed
              ? 'Карточка пропущена · правильные пары выше'
              : 'Ошибка — верные слова отмечены зелёным'}
        </div>
      )}

      {/* Плавающая плитка при перетаскивании */}
      {dragging &&
        createPortal(
          <div
            className="fixed pointer-events-none z-50 px-3 py-1.5 rounded-xl border-[1.5px] border-[#0E7490] dark:border-[#14B8A6] bg-[#F2F9FA] dark:bg-[#1B2E32] text-[#102A2E] dark:text-[#E6F4F5] text-sm font-semibold shadow-lg opacity-95 whitespace-nowrap"
            style={{
              left: dragging.x,
              top: dragging.y + dragging.offsetY,
              transform: 'translate(-50%, -50%) scale(1.05)',
            }}
          >
            {dragging.word}
          </div>,
          document.body
        )}
    </div>
  );
}
