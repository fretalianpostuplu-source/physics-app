import React, { useEffect, useState } from 'react';
import type { StressCard as StressCardData } from '../data/russian/task4';

interface StressCardProps {
  card: StressCardData;
  onAnswer: (isCorrect: boolean) => void;
}

export const StressCard: React.FC<StressCardProps> = ({ card, onAnswer }) => {
  const [dragging, setDragging] = useState(false);
  const [dragPos, setDragPos] = useState({ x: 0, y: 0 });
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  // Сброс состояния при переходе к следующему слову
  useEffect(() => {
    setDragging(false);
    setHoveredIndex(null);
    setSelectedIndex(null);
  }, [card.id]);

  const isAnswered = selectedIndex !== null;
  const isCorrect = selectedIndex === card.stressIndex;
  const displayWord = isAnswered ? card.answerWord : card.promptWord;

  const getTouchOffset = (pointerType: string) => (pointerType === 'touch' ? -44 : 0);

  const findVowelUnderPoint = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-vowel-index]');
    if (!el) return null;
    const raw = el.dataset.vowelIndex;
    return raw !== undefined ? Number(raw) : null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isAnswered) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    const targetY = e.clientY + getTouchOffset(e.pointerType);
    setDragging(true);
    setDragPos({ x: e.clientX, y: targetY });
    setHoveredIndex(findVowelUnderPoint(e.clientX, targetY));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;

    const targetY = e.clientY + getTouchOffset(e.pointerType);
    setDragPos({ x: e.clientX, y: targetY });
    setHoveredIndex(findVowelUnderPoint(e.clientX, targetY));
  };

  const handlePointerUp = () => {
    if (!dragging) return;
    setDragging(false);

    if (hoveredIndex !== null) {
      setSelectedIndex(hoveredIndex);
      onAnswer(hoveredIndex === card.stressIndex);
    }
    setHoveredIndex(null);
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '24px',
        padding: '24px 16px',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      {/* Категория (приглушённо) */}
      <div style={{ fontSize: '0.85rem', opacity: 0.55 }}>{card.category}</div>

      {/* Слово по буквам */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          fontSize: 'clamp(1.75rem, 7vw, 2.5rem)',
          fontWeight: 500,
          letterSpacing: '0.04em',
          lineHeight: 1.4,
        }}
      >
        {[...displayWord].map((char, idx) => {
          const isVowel = card.vowelIndices.includes(idx);
          const isHovered = dragging && hoveredIndex === idx;
          const isRightLetter = isAnswered && idx === card.stressIndex;
          const isWrongChoice = isAnswered && idx === selectedIndex && !isCorrect;

          let color = 'inherit';
          if (isRightLetter) color = '#4caf7d';
          if (isWrongChoice) color = '#d96b6b';

          return (
            <span
              key={idx}
              {...(isVowel ? { 'data-vowel-index': idx } : {})}
              style={{
                position: 'relative',
                display: 'inline-flex',
                flexDirection: 'column',
                alignItems: 'center',
                padding: '6px 2px',
                borderRadius: '6px',
                color,
                backgroundColor: isHovered ? 'rgba(128, 128, 128, 0.22)' : 'transparent',
                transition: 'background-color 0.12s ease, color 0.15s ease',
              }}
            >
              {/* Знак ударения над буквой при наведении или после ответа */}
              <span
                style={{
                  position: 'absolute',
                  top: '-10px',
                  fontSize: '0.75em',
                  lineHeight: 1,
                  opacity: isHovered || isRightLetter || isWrongChoice ? 1 : 0,
                  pointerEvents: 'none',
                }}
              >
                ´
              </span>
              {isRightLetter ? char.toUpperCase() : char}
            </span>
          );
        })}
      </div>

      {/* Пояснение для омографов (например, "о книге" / "посла из страны") */}
      {card.hint && (
        <div style={{ fontSize: '0.95rem', opacity: 0.7, marginTop: '-12px' }}>
          ({card.hint})
        </div>
      )}

      {/* Док с перетаскиваемой плиткой ударения */}
      <div style={{ minHeight: '64px', display: 'flex', alignItems: 'center' }}>
        {!isAnswered ? (
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '12px',
              border: '1.5px solid rgba(128, 128, 128, 0.45)',
              backgroundColor: 'rgba(128, 128, 128, 0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '2rem',
              cursor: dragging ? 'grabbing' : 'grab',
              touchAction: 'none',
              opacity: dragging ? 0.25 : 1,
            }}
            aria-label="Перетащите ударение на нужную гласную"
          >
            ´
          </div>
        ) : (
          <div
            style={{
              fontSize: '0.95rem',
              fontWeight: 500,
              color: isCorrect ? '#4caf7d' : '#d96b6b',
            }}
          >
            {isCorrect ? 'Верно' : 'Ошибка — правильное ударение выделено выше'}
          </div>
        )}
      </div>

      {/* Плавающая копия плитки во время перетаскивания */}
      {dragging && (
        <div
          style={{
            position: 'fixed',
            left: dragPos.x,
            top: dragPos.y,
            transform: 'translate(-50%, -50%)',
            width: '52px',
            height: '52px',
            borderRadius: '12px',
            border: '1.5px solid rgba(128, 128, 128, 0.65)',
            backgroundColor: 'rgba(128, 128, 128, 0.25)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '2rem',
            pointerEvents: 'none',
            zIndex: 1000,
          }}
        >
          ´
        </div>
      )}
    </div>
  );
};