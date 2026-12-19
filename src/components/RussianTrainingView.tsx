import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Star } from 'lucide-react';
import { StressCard } from './StressCard';
import { GapCard } from './GapCard';
import { ParonymCard } from './ParonymCard';
import {
  type ActiveRussianSession,
  type RussianCard,
  type RussianSessionStats,
  getEnabledRussianCards,
  loadRussianFavorites,
  loadRussianFavoritesOnly,
  toggleRussianFavorite,
  loadRussianSession,
  saveRussianSession,
  syncRussianSessionWithCards,
  finishRussianSession,
  shuffleRussianIds,
} from '../utils/russianStorage';

interface RussianTrainingViewProps {
  masteryTarget: number;
  repeatInterval: number;
  onGoToCatalog: () => void;
}

type MasteryRecord = Record<string, number>;
type CheckStatus = 'idle' | 'wrong' | 'correct';
type CardPhase = 'idle' | 'leaving' | 'entering';

function buildMasteryRecord(cards: RussianCard[]): MasteryRecord {
  const rec: MasteryRecord = {};
  for (const c of cards) {
    rec[c.id] = 0;
  }
  return rec;
}

function shuffleList<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function RussianTrainingView({
  masteryTarget,
  repeatInterval,
  onGoToCatalog,
}: RussianTrainingViewProps) {
  const isFavoritesOnly = useMemo(() => loadRussianFavoritesOnly(), []);
  const cards = useMemo(() => getEnabledRussianCards(), []);
  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const cardsRef = useRef(cards);
  cardsRef.current = cards;

  const [favorites, setFavorites] = useState<string[]>(() => loadRussianFavorites());

  const initSessionRef = useRef<ActiveRussianSession | null | undefined>(undefined);
  if (initSessionRef.current === undefined) {
    if (cards.length === 0) {
      initSessionRef.current = null;
    } else {
      const currentIds = cards.map((c) => c.id);
      const saved = loadRussianSession();
      if (saved) {
        const synced = syncRussianSessionWithCards(saved, currentIds);
        if (synced.queue.length > 0) {
          initSessionRef.current = { ...synced, paused: false };
        } else {
          const shuffled = shuffleRussianIds(currentIds);
          initSessionRef.current = {
            cardIds: currentIds,
            queue: shuffled,
            currentId: shuffled[0] ?? null,
            masteryMap: buildMasteryRecord(cards),
            pendingStats: {},
            hasProgress: false,
            paused: false,
            skippedIds: [],
          };
        }
      } else {
        const shuffled = shuffleRussianIds(currentIds);
        initSessionRef.current = {
          cardIds: currentIds,
          queue: shuffled,
          currentId: shuffled[0] ?? null,
          masteryMap: buildMasteryRecord(cards),
          pendingStats: {},
          hasProgress: false,
          paused: false,
          skippedIds: [],
        };
      }
    }
  }

  const initSession = initSessionRef.current;

  const [skippedIds, setSkippedIds] = useState<string[]>(() => initSession?.skippedIds ?? []);
  const skippedIdsRef = useRef<string[]>(skippedIds);
  skippedIdsRef.current = skippedIds;

  const wasSkippedRef = useRef(false);
  const [revealedBySkip, setRevealedBySkip] = useState(false);

  const queueRef = useRef<string[]>(initSession?.queue ?? []);
  const pendingStatsRef = useRef<Record<string, RussianSessionStats>>(
    initSession?.pendingStats ?? {}
  );
  const hasProgressRef = useRef<boolean>(initSession?.hasProgress ?? false);

  const [masteryMap, setMasteryMap] = useState<MasteryRecord>(
    () => initSession?.masteryMap ?? buildMasteryRecord(cards)
  );
  const masteryMapRef = useRef<MasteryRecord>(masteryMap);
  masteryMapRef.current = masteryMap;

  const [deckSize, setDeckSize] = useState<number>(() => initSession?.queue.length ?? 0);
  const [currentId, setCurrentId] = useState<string | null>(() => initSession?.currentId ?? null);
  const currentIdRef = useRef<string | null>(currentId);
  currentIdRef.current = currentId;

  const [roundKey, setRoundKey] = useState(0);
  const [cardPhase, setCardPhase] = useState<CardPhase>('idle');
  const [status, setStatus] = useState<CheckStatus>('idle');
  const [placedGaps, setPlacedGaps] = useState<Record<number, string>>({});
  const [placedParonyms, setPlacedParonyms] = useState<Record<number, string>>({});

  const nextTimerRef = useRef<number | null>(null);
  const leaveTimerRef = useRef<number | null>(null);
  const prevMasteryTargetRef = useRef<number>(masteryTarget);

  useEffect(() => {
    if (initSessionRef.current && !loadRussianSession()) {
      saveRussianSession(initSessionRef.current);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (nextTimerRef.current !== null) window.clearTimeout(nextTimerRef.current);
      if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
    };
  }, []);

  const writeSession = useCallback((overrides?: Partial<ActiveRussianSession>) => {
    const session: ActiveRussianSession = {
      cardIds: cardsRef.current.map((c) => c.id),
      queue: queueRef.current,
      currentId: currentIdRef.current,
      masteryMap: masteryMapRef.current,
      pendingStats: pendingStatsRef.current,
      hasProgress: hasProgressRef.current,
      paused: false,
      skippedIds: skippedIdsRef.current,
      ...overrides,
    };
    saveRussianSession(session);
  }, []);

  useEffect(() => {
    if (cards.length === 0) return;
    if (prevMasteryTargetRef.current === masteryTarget) return;
    prevMasteryTargetRef.current = masteryTarget;

    const updatedMap: MasteryRecord = { ...masteryMapRef.current };
    for (const c of cards) {
      if (updatedMap[c.id] === undefined) {
        updatedMap[c.id] = 0;
      }
    }
    masteryMapRef.current = updatedMap;
    setMasteryMap(updatedMap);

    const skippedSet = new Set(skippedIdsRef.current);
    const activeQueue = queueRef.current.filter(
      (id) => !skippedSet.has(id) && (updatedMap[id] ?? 0) < masteryTarget
    );

    const toAppend: string[] = [];
    for (const c of cards) {
      if (
        !skippedSet.has(c.id) &&
        (updatedMap[c.id] ?? 0) < masteryTarget &&
        !activeQueue.includes(c.id)
      ) {
        toAppend.push(c.id);
      }
    }
    if (toAppend.length > 0) {
      activeQueue.push(...shuffleRussianIds(toAppend));
    }

    queueRef.current = activeQueue;
    setDeckSize(activeQueue.length);

    let nextCurrentId = currentIdRef.current;
    if (!nextCurrentId || !activeQueue.includes(nextCurrentId)) {
      nextCurrentId = activeQueue[0] ?? null;
      currentIdRef.current = nextCurrentId;
      setCurrentId(nextCurrentId);
      setStatus('idle');
      setRevealedBySkip(false);
      setPlacedGaps({});
      setPlacedParonyms({});
      setRoundKey((k) => k + 1);
    }

    writeSession({
      queue: activeQueue,
      currentId: nextCurrentId,
      masteryMap: updatedMap,
    });
  }, [masteryTarget, cards, writeSession]);

  const currentCard = useMemo(
    () => (currentId ? cardById.get(currentId) ?? null : null),
    [currentId, cardById]
  );

  const isCurrentFavorite = currentCard ? favorites.includes(currentCard.id) : false;

  const handleToggleCurrentFavorite = () => {
    if (!currentCard) return;
    setFavorites(toggleRussianFavorite(currentCard.id));
  };

  const paronymRound = useMemo(() => {
    if (!currentCard || currentCard.type !== 'paronym') return null;
    const slots = shuffleList(currentCard.items).slice(0, 3);
    const tiles = shuffleList(slots.map((item) => item.word));
    return { slots, tiles };
  }, [currentCard, roundKey]);

  const activeTotal = Math.max(0, cards.length - skippedIds.length);
  const doneCount = cards.filter(
    (c) => !skippedIds.includes(c.id) && (masteryMap[c.id] ?? 0) >= masteryTarget
  ).length;

  const progressPercent = useMemo(() => {
    if (cards.length === 0) return 0;
    if (activeTotal === 0) return 100;
    const totalSteps = activeTotal * masteryTarget;
    let completedSteps = 0;
    for (const c of cards) {
      if (skippedIds.includes(c.id)) continue;
      completedSteps += Math.min(masteryTarget, masteryMap[c.id] ?? 0);
    }
    return Math.min(100, (completedSteps / totalSteps) * 100);
  }, [cards, masteryMap, masteryTarget, activeTotal, skippedIds]);

  const allLearned =
    cards.length > 0 && currentId === null && (activeTotal === 0 || doneCount >= activeTotal);

  const advanceQueueWithAnimation = useCallback(
    (finishedId: string, mastered: boolean, currentMasteryMap: MasteryRecord) => {
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current);
      }
      setCardPhase('leaving');

      leaveTimerRef.current = window.setTimeout(() => {
        setStatus('idle');
        setRevealedBySkip(false);
        setPlacedGaps({});
        setPlacedParonyms({});

        let nextQueue: string[];
        let currentSkipped = skippedIdsRef.current;

        if (wasSkippedRef.current) {
          if (!currentSkipped.includes(finishedId)) {
            currentSkipped = [...currentSkipped, finishedId];
          }
          skippedIdsRef.current = currentSkipped;
          setSkippedIds(currentSkipped);
          wasSkippedRef.current = false;
          nextQueue = queueRef.current.filter((id) => id !== finishedId);
        } else {
          wasSkippedRef.current = false;
          const rest = queueRef.current.filter((id) => id !== finishedId);
          if (mastered) {
            nextQueue = rest;
          } else {
            const insertPos = Math.min(rest.length, Math.max(1, repeatInterval));
            nextQueue = [...rest.slice(0, insertPos), finishedId, ...rest.slice(insertPos)];
          }
        }

        queueRef.current = nextQueue;
        setDeckSize(nextQueue.length);

        const nextId = nextQueue[0] ?? null;
        currentIdRef.current = nextId;
        setCurrentId(nextId);
        setCardPhase('entering');
        setRoundKey((k) => k + 1);

        writeSession({
          queue: nextQueue,
          currentId: nextId,
          masteryMap: currentMasteryMap,
          skippedIds: currentSkipped,
        });

        if (nextQueue.length === 0) {
          finishRussianSession({
            cardIds: cardsRef.current.map((c) => c.id),
            queue: nextQueue,
            currentId: nextId,
            masteryMap: currentMasteryMap,
            pendingStats: pendingStatsRef.current,
            hasProgress: hasProgressRef.current,
            paused: false,
            skippedIds: currentSkipped,
          });
        }

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setCardPhase('idle');
          });
        });
      }, 300);
    },
    [repeatInterval, writeSession]
  );

  const handleAnswer = useCallback(
    (isCorrect: boolean) => {
      if (!currentId || status !== 'idle' || cardPhase !== 'idle') return;

      hasProgressRef.current = true;
      const existing = pendingStatsRef.current[currentId] || { total: 0, correct: 0 };
      pendingStatsRef.current[currentId] = {
        total: existing.total + 1,
        correct: existing.correct + (isCorrect ? 1 : 0),
      };

      const cur = masteryMapRef.current[currentId] ?? 0;

      if (isCorrect) {
        setStatus('correct');
        const nextMastery = Math.min(masteryTarget, cur + 1);
        const updatedMap = { ...masteryMapRef.current, [currentId]: nextMastery };
        masteryMapRef.current = updatedMap;
        setMasteryMap(updatedMap);

        writeSession({ masteryMap: updatedMap });

        const finishedId = currentId;
        nextTimerRef.current = window.setTimeout(() => {
          advanceQueueWithAnimation(finishedId, nextMastery >= masteryTarget, updatedMap);
        }, 550);
      } else {
        setStatus('wrong');
        const nextMastery = Math.max(0, cur - 1);
        const updatedMap = { ...masteryMapRef.current, [currentId]: nextMastery };
        masteryMapRef.current = updatedMap;
        setMasteryMap(updatedMap);

        writeSession({ masteryMap: updatedMap });
      }
    },
    [currentId, status, cardPhase, masteryTarget, writeSession, advanceQueueWithAnimation]
  );

  const handleSubmit = useCallback(() => {
    if (!currentCard || status !== 'idle' || cardPhase !== 'idle') return;

    if (currentCard.type === 'gap') {
      const isCorrect = currentCard.answers.every(
        (ans, idx) => placedGaps[idx] === ans
      );
      handleAnswer(isCorrect);
      return;
    }

    if (currentCard.type === 'paronym' && paronymRound) {
      const isCorrect = paronymRound.slots.every(
        (item, idx) => placedParonyms[idx] === item.word
      );
      handleAnswer(isCorrect);
    }
  }, [currentCard, paronymRound, placedGaps, placedParonyms, status, cardPhase, handleAnswer]);

  const handleSkip = useCallback(() => {
    if (!currentId || status !== 'idle' || cardPhase !== 'idle') return;
    wasSkippedRef.current = true;
    setRevealedBySkip(true);
    setStatus('wrong');

    const nextSkipped = skippedIdsRef.current.includes(currentId)
      ? skippedIdsRef.current
      : [...skippedIdsRef.current, currentId];
    const remainingQueue = queueRef.current.filter((id) => id !== currentId);

    hasProgressRef.current = true;
    const existing = pendingStatsRef.current[currentId] || { total: 0, correct: 0 };
    pendingStatsRef.current[currentId] = {
      total: existing.total + 1,
      correct: existing.correct,
    };

    const cur = masteryMapRef.current[currentId] ?? 0;
    const nextMastery = Math.max(0, cur - 1);
    const updatedMap = { ...masteryMapRef.current, [currentId]: nextMastery };
    masteryMapRef.current = updatedMap;
    setMasteryMap(updatedMap);

    writeSession({
      queue: remainingQueue,
      currentId: remainingQueue[0] ?? null,
      masteryMap: updatedMap,
      skippedIds: nextSkipped,
      hasProgress: true,
    });
  }, [currentId, status, cardPhase, writeSession]);

  const goNext = useCallback(() => {
    if (!currentId || cardPhase !== 'idle') return;
    if (wasSkippedRef.current) {
      advanceQueueWithAnimation(currentId, true, masteryMapRef.current);
    } else {
      const m = masteryMapRef.current[currentId] ?? 0;
      advanceQueueWithAnimation(currentId, m >= masteryTarget, masteryMapRef.current);
    }
  }, [currentId, cardPhase, masteryTarget, advanceQueueWithAnimation]);

  const restartSession = () => {
    saveRussianSession(null);
    pendingStatsRef.current = {};
    hasProgressRef.current = false;
    wasSkippedRef.current = false;
    setRevealedBySkip(false);
    setStatus('idle');
    setPlacedGaps({});
    setPlacedParonyms({});
    skippedIdsRef.current = [];
    setSkippedIds([]);

    const allIds = cards.map((c) => c.id);
    const shuffled = shuffleRussianIds(allIds);
    const resetRec = buildMasteryRecord(cards);
    const firstId = shuffled[0] ?? null;

    queueRef.current = shuffled;
    currentIdRef.current = firstId;
    masteryMapRef.current = resetRec;
    setDeckSize(shuffled.length);
    setMasteryMap(resetRec);
    setCurrentId(firstId);
    setCardPhase('idle');
    setRoundKey((k) => k + 1);

    saveRussianSession({
      cardIds: allIds,
      queue: shuffled,
      currentId: firstId,
      masteryMap: resetRec,
      pendingStats: {},
      hasProgress: false,
      paused: false,
      skippedIds: [],
    });
  };

  if (cards.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center p-4">
        <p className="mb-4 text-center text-[#4F6F75] dark:text-[#8FB3B8]">
          {isFavoritesOnly
            ? 'В выбранных разделах нет избранных слов'
            : 'Выберите категории галочками во вкладке «Словарь»'}
        </p>
        <button
          onClick={onGoToCatalog}
          className="px-4 py-2 rounded-xl bg-[#0E7490] text-white text-sm transition-colors hover:bg-[#0891B2]"
        >
          К словарю
        </button>
      </div>
    );
  }

  if (allLearned || !currentCard) {
    return (
      <div className="w-full px-4 pt-10 flex flex-col items-center gap-4 text-center">
        <p className="text-lg font-bold text-[#102A2E] dark:text-[#E6F4F5]">
          Все выбранные слова изучены!
        </p>
        <div className="grid grid-cols-2 gap-3 w-full max-w-xs">
          <button
            onClick={restartSession}
            className="px-4 py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] text-sm transition-colors"
          >
            Начать заново
          </button>
          <button
            onClick={onGoToCatalog}
            className="px-4 py-2.5 rounded-xl bg-[#0E7490] text-white text-sm transition-colors hover:bg-[#0891B2]"
          >
            К словарю
          </button>
        </div>
      </div>
    );
  }

  const canSubmit =
    currentCard.type === 'gap'
      ? currentCard.answers.length > 0 &&
        currentCard.answers.every((_, idx) => Boolean(placedGaps[idx]))
      : currentCard.type === 'paronym' && paronymRound
        ? paronymRound.slots.length > 0 &&
          paronymRound.slots.every((_, idx) => Boolean(placedParonyms[idx]))
        : false;

  const needsSubmitButton =
    currentCard.type === 'gap' || currentCard.type === 'paronym';

  const showDeckUnderlay =
    deckSize > 1 || (masteryMap[currentCard.id] ?? 0) < masteryTarget;

  const deckMotionStyle: CSSProperties =
    cardPhase === 'leaving'
      ? {
          transform: 'translateX(-115%) rotate(-7deg) scale(0.96)',
          opacity: 0,
          transition: 'transform 300ms cubic-bezier(0.4, 0, 0.2, 1), opacity 260ms ease',
        }
      : cardPhase === 'entering'
        ? {
            transform: 'translateY(8px) scale(0.97)',
            opacity: 0.25,
            transition: 'none',
          }
        : {
            transform: 'none',
            transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out',
          };

  const cardBorderClass =
    status === 'wrong'
      ? 'border-2 border-red-500 ring-2 ring-red-500/30'
      : status === 'correct'
        ? 'border-2 border-emerald-500 ring-2 ring-emerald-500/25'
        : 'border border-[#D8ECEE] dark:border-[#243D42]';

  const taskLabel =
    currentCard.type === 'gap'
      ? `Задание № ${currentCard.task}`
      : currentCard.type === 'paronym'
        ? 'Задание № 5'
        : 'Задание № 4';

  const footerHint =
    currentCard.type === 'gap'
      ? currentCard.task === 15
        ? 'Перетащите Н или НН в пропуск'
        : currentCard.task === 10
          ? 'Перетащите Е или И в пропуск'
          : 'Перетащите букву в пропуск'
      : currentCard.type === 'paronym'
        ? 'Перетащите паронимы к значениям'
        : 'Перетащите ´ на гласную';

  return (
    <div className="w-full h-full px-4 pt-3 pb-3 flex flex-col justify-between overflow-hidden overscroll-none select-none touch-none">
      <div className="pt-1 shrink-0">
        <div className="flex items-center justify-between gap-2 text-sm font-medium mb-1.5 text-[#4F6F75] dark:text-[#8FB3B8]">
          <span>
            {doneCount} / {activeTotal}
          </span>
          {isFavoritesOnly && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400">
              <Star className="w-3.5 h-3.5 fill-current" />
              Избранное
            </span>
          )}
        </div>
        <div className="w-full bg-[#E2EEF0] dark:bg-[#162629] rounded-full h-2 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#0E7490] to-[#14B8A6]"
            style={{
              width: `${progressPercent}%`,
              transition: 'width 650ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center my-2 min-h-0">
        <div className="relative w-full max-w-[340px] max-h-full flex flex-col">
          {showDeckUnderlay && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-3xl bg-white/75 dark:bg-[#162629]/75 border border-[#D8ECEE] dark:border-[#243D42] z-0"
              style={{
                transform:
                  cardPhase === 'leaving'
                    ? 'translateY(0px) scale(1)'
                    : 'translateY(10px) scale(0.95)',
                opacity: cardPhase === 'leaving' ? 0.95 : 0.65,
                transition: 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out',
              }}
            />
          )}

          <div className="relative z-10 isolate max-h-full flex flex-col" style={deckMotionStyle}>
            <div
              className={`relative w-full ${currentCard.type === 'paronym' ? 'min-h-[300px] px-3.5 py-3' : 'min-h-[340px] p-4'} max-h-full rounded-3xl bg-white dark:bg-[#162629] ${cardBorderClass} flex flex-col justify-between transition-colors`}
            >
              <div className="shrink-0 flex items-center justify-between gap-2">
                <div className="w-7 shrink-0" aria-hidden="true" />
                <div className="text-center text-xs font-medium uppercase tracking-wider text-[#4F6F75] dark:text-[#8FB3B8] truncate">
                  {taskLabel} · {currentCard.category}
                </div>
                <button
                  type="button"
                  onClick={handleToggleCurrentFavorite}
                  aria-label={
                    isCurrentFavorite ? 'Убрать из избранного' : 'Добавить в избранное'
                  }
                  className="w-7 h-7 -mr-1 rounded-lg flex items-center justify-center shrink-0 touch-manipulation cursor-pointer transition-colors hover:bg-[#F4F7F8] dark:hover:bg-[#1B2E32]"
                >
                  <Star
                    className={`w-4 h-4 transition-colors ${
                      isCurrentFavorite
                        ? 'text-amber-500 fill-amber-500 dark:text-amber-400 dark:fill-amber-400'
                        : 'text-[#89B0B7] dark:text-[#4B6F76]'
                    }`}
                  />
                </button>
              </div>

              {currentCard.type === 'stress' ? (
                <StressCard
                  key={`${currentCard.id}-${roundKey}`}
                  card={currentCard}
                  status={status}
                  revealed={revealedBySkip}
                  onAnswer={handleAnswer}
                />
              ) : currentCard.type === 'gap' ? (
                <GapCard
                  key={`${currentCard.id}-${roundKey}`}
                  card={currentCard}
                  placed={placedGaps}
                  onChangePlaced={setPlacedGaps}
                  status={status}
                  revealed={revealedBySkip}
                />
              ) : paronymRound ? (
                <ParonymCard
                  key={`${currentCard.id}-${roundKey}`}
                  cardId={`${currentCard.id}-${roundKey}`}
                  slots={paronymRound.slots}
                  tiles={paronymRound.tiles}
                  placed={placedParonyms}
                  onChangePlaced={setPlacedParonyms}
                  status={status}
                  revealed={revealedBySkip}
                />
              ) : null}

              <div className="shrink-0 flex items-center justify-between gap-2 min-h-[20px]">
                <span className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                  {status === 'idle' ? footerHint : ''}
                </span>
                <div className="flex gap-1.5 shrink-0">
                  {Array.from({ length: masteryTarget }, (_, i) => {
                    const filled = i < (masteryMap[currentCard.id] ?? 0);
                    return (
                      <div
                        key={i}
                        className={`w-3.5 h-3.5 rounded-full border-2 border-[#0E7490] dark:border-[#14B8A6] transition-colors duration-300 ${
                          filled ? 'bg-[#0E7490] dark:bg-[#14B8A6]' : 'bg-transparent'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="shrink-0 pt-2 pb-1 flex justify-center">
        {status === 'wrong' ? (
          <button
            onClick={goNext}
            disabled={cardPhase !== 'idle'}
            className="w-full max-w-[340px] py-2.5 rounded-xl bg-[#0E7490] text-white text-sm font-medium transition-colors hover:bg-[#0891B2] disabled:opacity-60"
          >
            Дальше
          </button>
        ) : needsSubmitButton ? (
          <div className="grid grid-cols-2 gap-3 w-full max-w-[340px]">
            <button
              onClick={handleSkip}
              disabled={status !== 'idle' || cardPhase !== 'idle'}
              className="py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium transition-colors disabled:opacity-50"
            >
              Пропустить
            </button>
            <button
              onClick={handleSubmit}
              disabled={!canSubmit || status !== 'idle' || cardPhase !== 'idle'}
              className="py-2.5 rounded-xl bg-[#0E7490] text-white text-sm font-medium transition-colors hover:bg-[#0891B2] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Ответить
            </button>
          </div>
        ) : (
          <button
            onClick={handleSkip}
            disabled={status !== 'idle' || cardPhase !== 'idle'}
            className="w-full max-w-[340px] py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium transition-colors disabled:opacity-50"
          >
            Пропустить
          </button>
        )}
      </div>
    </div>
  );
}
