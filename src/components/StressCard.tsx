import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { StressCard as StressCardData } from '../data/russian/task4';

interface StressCardProps {
  card: StressCardData;
  status: 'idle' | 'correct' | 'wrong';
  revealed?: boolean;
  onAnswer: (isCorrect: boolean) => void;
}

function getWordSizeClasses(length: number): { text: string; padX: string } {
  if (length <= 8) return { text: 'text-[30px] tracking-[0.02em]', padX: 'px-[2px]' };
  if (length <= 10) return { text: 'text-[26px] tracking-[0.01em]', padX: 'px-[1.5px]' };
  if (length <= 12) return { text: 'text-[22px] tracking-normal', padX: 'px-[1px]' };
  if (length <= 14) return { text: 'text-[19px] tracking-normal', padX: 'px-[1px]' };
  return { text: 'text-[17px] tracking-normal', padX: 'px-[0.5px]' };
}

export function StressCard({ card, status, revealed = false, onAnswer }: StressCardProps) {
  const [dragging, setDragging] = useState(false);
  const [dragPos, setDragPos] = useState({ x: 0, y: 0 });
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const wordRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDragging(false);
    setHoveredIndex(null);
    setSelectedIndex(null);
  }, [card.id]);

  const isAnswered = status !== 'idle' || revealed;
  const isCorrect = status === 'correct';
  const displayWord = isAnswered ? card.answerWord : card.promptWord;
  const { text: wordTextClass, padX } = getWordSizeClasses(displayWord.length);

  const getTouchOffset = (pointerType: string) => (pointerType === 'touch' ? -44 : 0);

  const findVowelUnderPoint = (x: number, y: number): number | null => {
    const direct = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-vowel-index]');
    if (direct?.dataset.vowelIndex !== undefined) {
      return Number(direct.dataset.vowelIndex);
    }

    const container = wordRef.current;
    if (!container) return null;

    const vowels = container.querySelectorAll<HTMLElement>('[data-vowel-index]');
    let bestIdx: number | null = null;
    let bestDist = Infinity;

    for (const el of vowels) {
      const rect = el.getBoundingClientRect();
      if (
        x >= rect.left - 6 &&
        x <= rect.right + 6 &&
        y >= rect.top - 22 &&
        y <= rect.bottom + 22
      ) {
        const cx = (rect.left + rect.right) / 2;
        const dist = Math.abs(x - cx);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = Number(el.dataset.vowelIndex);
        }
      }
    }
    return bestIdx;
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (isAnswered) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    const targetY = e.clientY + getTouchOffset(e.pointerType);
    setDragging(true);
    setDragPos({ x: e.clientX, y: targetY });
    setHoveredIndex(findVowelUnderPoint(e.clientX, targetY));
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.preventDefault();

    const targetY = e.clientY + getTouchOffset(e.pointerType);
    setDragPos({ x: e.clientX, y: targetY });
    setHoveredIndex(findVowelUnderPoint(e.clientX, targetY));
  };

  const handlePointerUp = () => {
    if (!dragging) return;
    setDragging(false);

    if (hoveredIndex !== null && !isAnswered) {
      setSelectedIndex(hoveredIndex);
      onAnswer(hoveredIndex === card.stressIndex);
    }
    setHoveredIndex(null);
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-6 py-2 select-none">
      {/* Слово строго в одну строчку */}
      <div className="w-full flex flex-col items-center gap-1.5">
        <div
          ref={wordRef}
          className={`flex flex-nowrap items-baseline justify-center whitespace-nowrap font-medium leading-none text-[#102A2E] dark:text-[#E6F4F5] ${wordTextClass}`}
        >
          {[...displayWord].map((char, idx) => {
            const isVowel = card.vowelIndices.includes(idx);
            const isHovered = dragging && hoveredIndex === idx;
            const isRightLetter = isAnswered && idx === card.stressIndex;
            const isWrongChoice =
              isAnswered && !revealed && idx === selectedIndex && !isCorrect;

            let letterClass = 'text-inherit';
            if (isRightLetter) {
              letterClass = 'text-emerald-600 dark:text-emerald-400 font-bold';
            } else if (isWrongChoice) {
              letterClass = 'text-red-500 dark:text-red-400 font-semibold';
            }

            const hoverBg = isHovered
              ? 'bg-[#0E7490]/15 dark:bg-[#14B8A6]/20 text-[#0E7490] dark:text-[#14B8A6]'
              : 'bg-transparent';

            return (
              <span
                key={idx}
                {...(isVowel ? { 'data-vowel-index': idx } : {})}
                className={`relative inline-flex flex-col items-center py-2 rounded-md transition-colors duration-100 ${padX} ${letterClass} ${hoverBg}`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute -top-2 text-[0.72em] leading-none transition-opacity duration-100 ${
                    isHovered || isRightLetter || isWrongChoice ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  ´
                </span>
                {isRightLetter ? char.toUpperCase() : char}
              </span>
            );
          })}
        </div>

        {card.hint && (
          <div className="text-sm text-[#4F6F75] dark:text-[#8FB3B8]">
            ({card.hint})
          </div>
        )}
      </div>

      {/* Плитка ударения */}
      <div className="min-h-[60px] flex items-center justify-center">
        {!isAnswered ? (
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`w-14 h-14 rounded-xl border-[1.5px] border-[#C5E2E6] dark:border-[#2C484E] bg-[#F2F9FA] dark:bg-[#1B2E32] text-[#102A2E] dark:text-[#E6F4F5] flex items-center justify-center text-3xl touch-none select-none shadow-sm transition-opacity ${
              dragging ? 'opacity-25 cursor-grabbing' : 'opacity-100 cursor-grab'
            }`}
            aria-label="Перетащите ударение на нужную гласную"
          >
            ´
          </div>
        ) : (
          <div
            className={`text-sm font-medium text-center ${
              isCorrect
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-500 dark:text-red-400'
            }`}
          >
            {isCorrect
              ? 'Верно'
              : revealed
                ? 'Слово пропущено'
                : 'Ошибка — правильное ударение выделено выше'}
          </div>
        )}
      </div>

      {/* Плавающая плитка через портал (чтобы CSS-анимации карточки не сбивали координаты) */}
      {dragging &&
        createPortal(
          <div
            className="fixed pointer-events-none z-50 w-13 h-13 rounded-xl border-[1.5px] border-[#0E7490] dark:border-[#14B8A6] bg-[#F2F9FA] dark:bg-[#1B2E32] text-[#102A2E] dark:text-[#E6F4F5] flex items-center justify-center text-3xl shadow-lg opacity-95"
            style={{
              left: dragPos.x,
              top: dragPos.y,
              transform: 'translate(-50%, -50%) scale(1.06)',
            }}
          >
            ´
          </div>,
          document.body
        )}
    </div>
  );
}