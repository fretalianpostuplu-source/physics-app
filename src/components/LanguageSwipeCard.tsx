import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ArrowLeftRight, RotateCw } from 'lucide-react';
import type {
  LanguageDirection,
  LanguageWord,
  LinkedLanguageVariant,
} from '../utils/languageStorage';
import { getCachedLanguageImage, getLanguageImage } from '../utils/languageImages';

interface LanguageSwipeCardProps {
  word: LanguageWord;
  topicName?: string;
  languageName?: string;
  linkedVariants?: LinkedLanguageVariant[];
  direction: LanguageDirection;
  swipeEnabled?: boolean;
  canGoPrev: boolean;
  canGoNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  showUnderlay?: boolean;
}

type SwipePhase = 'idle' | 'leaving-left' | 'leaving-right' | 'entering';

interface FaceState {
  stage: 0 | 1 | 2;
  langId: string | null;
  pairWithBase: boolean;
}

export function LanguageSwipeCard({
  word,
  topicName,
  languageName,
  linkedVariants = [],
  direction,
  swipeEnabled = true,
  canGoPrev,
  canGoNext,
  onPrev,
  onNext,
  showUnderlay = true,
}: LanguageSwipeCardProps) {
  const baseLangId = linkedVariants[0]?.languageId ?? null;

  const [flipCount, setFlipCount] = useState(0);
  const [skipFlipAnim, setSkipFlipAnim] = useState(false);
  const [faceA, setFaceA] = useState<FaceState>({
    stage: 0,
    langId: baseLangId,
    pairWithBase: false,
  });
  const [faceB, setFaceB] = useState<FaceState>({
    stage: 1,
    langId: baseLangId,
    pairWithBase: false,
  });

  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [phase, setPhase] = useState<SwipePhase>('idle');

  const isFaceAVisible = flipCount % 2 === 0;
  const activeFace = isFaceAVisible ? faceA : faceB;

  const variantByLangId = useMemo(() => {
    const map = new Map<string, LinkedLanguageVariant>();
    for (const v of linkedVariants) {
      map.set(v.languageId, v);
    }
    return map;
  }, [linkedVariants]);

  const baseVariant = linkedVariants[0] ?? null;

  const resolveVariant = (langId: string | null): LinkedLanguageVariant | null => {
    if (langId && variantByLangId.has(langId)) {
      return variantByLangId.get(langId) ?? null;
    }
    return baseVariant;
  };

  const activeVariant = resolveVariant(activeFace.langId);
  const activeWord = activeVariant?.word ?? word;

  // Ищем картинку у активного слова, а если её нет — берём у связанного перевода
  const effectiveImageId = useMemo(() => {
    if (activeWord.imageId) return activeWord.imageId;
    if (word.imageId) return word.imageId;
    for (const v of linkedVariants) {
      if (v.word.imageId) return v.word.imageId;
    }
    return undefined;
  }, [activeWord.imageId, word.imageId, linkedVariants]);

  const [imageUrl, setImageUrl] = useState<string | null>(() =>
    getCachedLanguageImage(effectiveImageId)
  );

  useEffect(() => {
    let cancelled = false;
    const cached = getCachedLanguageImage(effectiveImageId);
    setImageUrl(cached);
    if (!effectiveImageId || cached) return;
    void getLanguageImage(effectiveImageId).then((url) => {
      if (!cancelled) setImageUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [effectiveImageId]);

  const pointerRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    startTime: number;
    axis: 'none' | 'x' | 'y';
    moved: boolean;
  } | null>(null);

  const timerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);

  const getMaxStageForFace = (f: FaceState): 1 | 2 => {
    const v = resolveVariant(f.langId);
    const w = v?.word ?? word;
    if (f.pairWithBase && baseVariant && v && v.languageId !== baseVariant.languageId) {
      const hasAnyExample =
        w.example.trim().length > 0 || baseVariant.word.example.trim().length > 0;
      return hasAnyExample ? 2 : 1;
    }
    return w.example.trim().length > 0 ? 2 : 1;
  };

  const flipToState = (nextFace: FaceState) => {
    setSkipFlipAnim(false);
    setFlipCount((prevCount) => {
      const nextCount = prevCount + 1;
      if (nextCount % 2 === 0) {
        setFaceA(nextFace);
      } else {
        setFaceB(nextFace);
      }
      return nextCount;
    });
  };

  const flipToNextStage = () => {
    const maxStage = getMaxStageForFace(activeFace);
    const nextStage = ((activeFace.stage + 1) % (maxStage + 1)) as 0 | 1 | 2;
    flipToState({
      ...activeFace,
      stage: nextStage,
    });
  };

  const handleSelectLanguage = (langId: string) => {
    if (activeFace.langId === langId && !activeFace.pairWithBase) return;
    flipToState({
      stage: 0,
      langId,
      pairWithBase: false,
    });
  };

  const handleTogglePairWithBase = () => {
    if (!baseVariant || !activeFace.langId || activeFace.langId === baseVariant.languageId) {
      return;
    }
    flipToState({
      stage: 0,
      langId: activeFace.langId,
      pairWithBase: !activeFace.pairWithBase,
    });
  };

  const handlersRef = useRef({
    swipeEnabled,
    canGoPrev,
    canGoNext,
    onPrev,
    onNext,
    flipToNextStage,
  });
  handlersRef.current = {
    swipeEnabled,
    canGoPrev,
    canGoNext,
    onPrev,
    onNext,
    flipToNextStage,
  };

  // Сброс при смене карточки или направления
  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
    pointerRef.current = null;
    setSkipFlipAnim(true);
    setFlipCount(0);
    setFaceA({ stage: 0, langId: baseLangId, pairWithBase: false });
    setFaceB({ stage: 1, langId: baseLangId, pairWithBase: false });
    setDragX(0);
    setIsDragging(false);
    setPhase('entering');

    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setPhase('idle');
        setSkipFlipAnim(false);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [word.id, direction, baseLangId]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (safetyTimerRef.current !== null) window.clearTimeout(safetyTimerRef.current);
    };
  }, []);

  const triggerLeave = (dir: 'left' | 'right') => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    if (safetyTimerRef.current !== null) window.clearTimeout(safetyTimerRef.current);
    setDragX(0);
    setIsDragging(false);
    setPhase(dir === 'left' ? 'leaving-left' : 'leaving-right');

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (dir === 'left') {
        handlersRef.current.onNext();
      } else {
        handlersRef.current.onPrev();
      }
      safetyTimerRef.current = window.setTimeout(() => {
        safetyTimerRef.current = null;
        setPhase('idle');
      }, 120);
    }, 200);
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const p = pointerRef.current;
      if (!p || p.id !== e.pointerId) return;

      const dx = e.clientX - p.startX;
      const dy = e.clientY - p.startY;

      if (p.axis === 'none' && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        p.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
        p.moved = true;
      }

      if (handlersRef.current.swipeEnabled && p.axis === 'x') {
        e.preventDefault();
        setIsDragging(true);
        const isBlocked =
          (dx < 0 && !handlersRef.current.canGoNext) ||
          (dx > 0 && !handlersRef.current.canGoPrev);
        setDragX(isBlocked ? dx * 0.25 : dx);
      }
    };

    const onUp = (e: PointerEvent) => {
      const p = pointerRef.current;
      if (!p || p.id !== e.pointerId) return;
      pointerRef.current = null;

      const dx = e.clientX - p.startX;
      const dy = e.clientY - p.startY;
      const dt = Date.now() - p.startTime;

      if (!p.moved && Math.hypot(dx, dy) < 10) {
        setDragX(0);
        setIsDragging(false);
        handlersRef.current.flipToNextStage();
        return;
      }

      if (handlersRef.current.swipeEnabled && p.axis === 'x') {
        const isQuickFlick = dt < 240;
        const threshold = isQuickFlick ? 36 : 60;
        if (dx <= -threshold && handlersRef.current.canGoNext) {
          triggerLeave('left');
          return;
        }
        if (dx >= threshold && handlersRef.current.canGoPrev) {
          triggerLeave('right');
          return;
        }
      }

      setDragX(0);
      setIsDragging(false);
    };

    const onCancel = () => {
      if (!pointerRef.current) return;
      pointerRef.current = null;
      setDragX(0);
      setIsDragging(false);
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onCancel);
    };
  }, []);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (phase !== 'idle') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerRef.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      axis: 'none',
      moved: false,
    };
  };

  const motionStyle: CSSProperties =
    phase === 'leaving-left'
      ? {
          transform: 'translateX(-115%) rotate(-8deg) scale(0.96)',
          opacity: 0,
          transition: 'transform 200ms cubic-bezier(0.4, 0, 0.2, 1), opacity 180ms ease',
        }
      : phase === 'leaving-right'
        ? {
            transform: 'translateX(115%) rotate(8deg) scale(0.96)',
            opacity: 0,
            transition: 'transform 200ms cubic-bezier(0.4, 0, 0.2, 1), opacity 180ms ease',
          }
        : phase === 'entering'
          ? {
              transform: 'translateY(8px) scale(0.97)',
              opacity: 0.35,
              transition: 'none',
            }
          : isDragging
            ? {
                transform: `translateX(${dragX}px) rotate(${(dragX * 0.035).toFixed(2)}deg)`,
                transition: 'none',
              }
            : {
                transform: 'translateX(0px) rotate(0deg)',
                transition: 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out',
              };

  const renderFace = (face: FaceState, isBack: boolean, isVisible: boolean) => {
    const v = resolveVariant(face.langId);
    const faceWord = v?.word ?? word;
    const faceLangName = v?.languageName ?? languageName ?? '';
    const faceTopic = v?.topicName || topicName || 'Карточка';
    const isCrossLangPair = Boolean(
      face.pairWithBase && baseVariant && v && v.languageId !== baseVariant.languageId
    );

    const isForward = direction === 'word-to-translation';

    let primaryText: string;
    let secondaryText: string;
    let primaryBadge: string;
    let secondaryBadge: string;
    let exampleText: string;

    if (isCrossLangPair && baseVariant && v) {
      primaryText = isForward ? baseVariant.word.word : v.word.word;
      secondaryText = isForward ? v.word.word : baseVariant.word.word;
      primaryBadge = isForward ? baseVariant.languageName : v.languageName;
      secondaryBadge = isForward ? v.languageName : baseVariant.languageName;
      exampleText = v.word.example.trim() || baseVariant.word.example.trim();
    } else {
      primaryText = isForward ? faceWord.word : faceWord.translation;
      secondaryText = isForward ? faceWord.translation : faceWord.word;
      primaryBadge = isForward ? faceLangName || 'Слово' : 'Перевод';
      secondaryBadge = isForward ? 'Перевод' : faceLangName || 'Слово';
      exampleText = faceWord.example.trim();
    }

    const hasExample = exampleText.length > 0;
    const currentBadge =
      face.stage === 0
        ? primaryBadge
        : face.stage === 1
          ? secondaryBadge
          : 'Пример';

    const mainText =
      face.stage === 0 ? primaryText : face.stage === 1 ? secondaryText : exampleText;

    const tapHint =
      face.stage === 0
        ? 'Нажмите, чтобы перевернуть'
        : face.stage === 1
          ? hasExample
            ? 'Ещё раз — пример использования'
            : 'Ещё раз — вернуть слово'
          : 'Ещё раз — вернуться в начало';

    const showImageHere = Boolean(imageUrl) && face.stage !== 2;

    const mainFontSize =
      face.stage === 2
        ? 'text-base sm:text-lg leading-relaxed font-medium'
        : showImageHere
          ? mainText.length > 24
            ? 'text-lg leading-snug font-bold'
            : 'text-xl sm:text-2xl leading-snug font-bold'
          : mainText.length > 28
            ? 'text-xl leading-snug font-bold'
            : mainText.length > 16
              ? 'text-2xl leading-snug font-bold'
              : 'text-3xl leading-tight font-bold';

    const hasOtherLangs = linkedVariants.length > 1;
    const canToggleCrossPair = Boolean(
      baseVariant && v && v.languageId !== baseVariant.languageId
    );

    return (
      <div
        style={{
          backfaceVisibility: 'hidden',
          WebkitBackfaceVisibility: 'hidden',
          transform: isBack ? 'rotateY(180deg)' : 'rotateY(0deg)',
          pointerEvents: isVisible ? 'auto' : 'none',
        }}
        className="absolute inset-0 w-full h-full rounded-3xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] p-4 sm:p-5 flex flex-col justify-between shadow-sm overflow-hidden"
      >
        {/* Верхняя часть: тематика + бейдж + быстрые кнопки языковых пар */}
        <div className="shrink-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#4F6F75] dark:text-[#8FB3B8] truncate">
              {faceTopic}
            </span>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full shrink-0 ${
                face.stage === 0
                  ? 'bg-[#0E7490]/10 dark:bg-[#14B8A6]/15 text-[#0E7490] dark:text-[#14B8A6]'
                  : face.stage === 1
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {currentBadge}
            </span>
          </div>

          {hasOtherLangs && (
            <div
              className="flex flex-wrap items-center gap-1.5"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              {linkedVariants.map((variant) => {
                const isSelected =
                  (v?.languageId ?? baseLangId) === variant.languageId && !isCrossLangPair;
                return (
                  <button
                    key={variant.languageId}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectLanguage(variant.languageId);
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border transition-colors touch-manipulation ${
                      isSelected
                        ? 'bg-[#0E7490] dark:bg-[#14B8A6] border-[#0E7490] dark:border-[#14B8A6] text-white dark:text-[#0B1517]'
                        : 'bg-[#F4F7F8] dark:bg-[#0E1A1C] border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] hover:text-[#102A2E] dark:hover:text-[#E6F4F5]'
                    }`}
                  >
                    {variant.languageName}
                  </button>
                );
              })}

              {canToggleCrossPair && baseVariant && v && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleTogglePairWithBase();
                  }}
                  title={`Пара ${baseVariant.languageName} ↔ ${v.languageName}`}
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 transition-colors touch-manipulation ${
                    isCrossLangPair
                      ? 'bg-[#0E7490] dark:bg-[#14B8A6] border-[#0E7490] dark:border-[#14B8A6] text-white dark:text-[#0B1517]'
                      : 'bg-[#F4F7F8] dark:bg-[#0E1A1C] border-[#D8ECEE] dark:border-[#243D42] text-[#0E7490] dark:text-[#14B8A6]'
                  }`}
                >
                  <ArrowLeftRight className="w-3 h-3 shrink-0" />
                  <span>
                    {baseVariant.languageName.slice(0, 3)}↔{v.languageName.slice(0, 3)}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Центральный контент: ассоциативная картинка + текст */}
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-2.5 py-2 px-1">
          {showImageHere && imageUrl && (
            <img
              src={imageUrl}
              alt=""
              draggable={false}
              className="max-h-[120px] w-auto max-w-full rounded-xl object-contain border border-[#D8ECEE]/80 dark:border-[#243D42]/80 pointer-events-none select-none"
            />
          )}

          {face.stage > 0 && (
            <div className="text-xs font-medium text-[#4F6F75] dark:text-[#8FB3B8] line-clamp-2">
              {primaryText}
            </div>
          )}

          <div
            className={`${mainFontSize} text-[#102A2E] dark:text-[#E6F4F5] break-words max-w-full ${
              face.stage === 2 ? 'italic' : ''
            }`}
          >
            {mainText}
          </div>

          {isCrossLangPair && face.stage === 1 && (
            <div className="text-[11px] text-[#4F6F75] dark:text-[#8FB3B8] line-clamp-1">
              ({faceWord.translation})
            </div>
          )}
        </div>

        {/* Нижняя строка: подсказка + иконка переворота (без полосок) */}
        <div className="shrink-0 flex items-center justify-between gap-2 pt-1">
          <span className="text-xs text-[#4F6F75] dark:text-[#8FB3B8] truncate">
            {tapHint}
          </span>
          <RotateCw className="w-4 h-4 shrink-0 text-[#89B0B7] dark:text-[#4B6F76]" />
        </div>
      </div>
    );
  };

  return (
    <div className="relative w-full max-w-[340px]" style={{ perspective: '1100px' }}>
      {showUnderlay && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-3xl bg-white/75 dark:bg-[#162629]/75 border border-[#D8ECEE] dark:border-[#243D42] z-0"
          style={{
            transform:
              phase === 'leaving-left' || phase === 'leaving-right'
                ? 'translateY(0px) scale(1)'
                : 'translateY(10px) scale(0.95)',
            opacity: phase === 'leaving-left' || phase === 'leaving-right' ? 0.95 : 0.65,
            transition: 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out',
          }}
        />
      )}

      <div
        role="button"
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            flipToNextStage();
          } else if (e.key === 'ArrowRight' && canGoNext) {
            triggerLeave('left');
          } else if (e.key === 'ArrowLeft' && canGoPrev) {
            triggerLeave('right');
          }
        }}
        style={motionStyle}
        className="relative z-10 isolate w-full h-[360px] touch-none select-none cursor-pointer focus:outline-none"
      >
        <div
          className="relative w-full h-full"
          style={{
            transform: `rotateY(${flipCount * 180}deg)`,
            transformStyle: 'preserve-3d',
            transition: skipFlipAnim
              ? 'none'
              : 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {renderFace(faceA, false, isFaceAVisible)}
          {renderFace(faceB, true, !isFaceAVisible)}
        </div>
      </div>
    </div>
  );
}
