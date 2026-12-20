import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, ChevronLeft, ChevronRight, Shuffle } from 'lucide-react';
import {
  type ActiveLanguageSession,
  type LanguageDirection,
  findLinkedLanguageVariants,
  finishLanguageSession,
  getEnabledWordsForLanguage,
  loadActiveLanguageId,
  loadLanguageDirection,
  loadLanguageNavMode,
  loadLanguageSession,
  loadLanguageState,
  saveLanguageDirection,
  saveLanguageSession,
} from '../utils/languageStorage';
import { LanguageSwipeCard } from './LanguageSwipeCard';

interface LanguageTrainingViewProps {
  onGoToCatalog: () => void;
  onDataChange?: () => void;
}

function shuffleStrings(items: string[]): string[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildOrSyncSession(
  languageId: string,
  wordIds: string[]
): ActiveLanguageSession {
  const saved = loadLanguageSession();
  const allowed = new Set(wordIds);

  if (saved && saved.languageId === languageId) {
    const prevKnown = new Set(saved.wordIds);
    const filteredOrder = saved.order.filter((id) => allowed.has(id));
    const inOrder = new Set(filteredOrder);
    const newlyAdded = wordIds.filter((id) => !prevKnown.has(id) && !inOrder.has(id));
    const order =
      newlyAdded.length > 0
        ? [...filteredOrder, ...shuffleStrings(newlyAdded)]
        : filteredOrder;

    const completedIds = saved.completedIds.filter((id) => allowed.has(id));
    const pendingSeenIds = (saved.pendingSeenIds ?? []).filter((id) => allowed.has(id));

    if (order.length > 0 && saved.currentIndex < order.length) {
      return {
        languageId,
        wordIds,
        order,
        currentIndex: Math.max(0, saved.currentIndex),
        completedIds,
        pendingSeenIds,
        hasProgress: completedIds.length > 0 || saved.currentIndex > 0,
        paused: false,
      };
    }
  }

  return {
    languageId,
    wordIds,
    order: shuffleStrings(wordIds),
    currentIndex: 0,
    completedIds: [],
    pendingSeenIds: [],
    hasProgress: false,
    paused: false,
  };
}

export function LanguageTrainingView({
  onGoToCatalog,
  onDataChange,
}: LanguageTrainingViewProps) {
  const snapshot = useMemo(() => {
    const state = loadLanguageState();
    const savedLangId = loadActiveLanguageId();
    const activeLang =
      state.languages.find((l) => l.id === savedLangId) ??
      (state.languages.length === 1 ? state.languages[0] : null);
    const activeLangId = activeLang?.id ?? null;
    const enabledWords = getEnabledWordsForLanguage(activeLangId);
    const topicNameById = new Map(state.topics.map((t) => [t.id, t.name]));
    const wordById = new Map(enabledWords.map((w) => [w.id, w]));

    return {
      state,
      hasAnyLanguage: state.languages.length > 0,
      activeLang,
      activeLangId,
      enabledWords,
      topicNameById,
      wordById,
    };
  }, []);

  const navMode = useMemo(() => loadLanguageNavMode(), []);
  const swipeEnabled = navMode !== 'buttons';
  const showButtons = navMode !== 'swipes';

  const [direction, setDirection] = useState<LanguageDirection>(() => loadLanguageDirection());
  const [session, setSession] = useState<ActiveLanguageSession | null>(() => {
    if (!snapshot.activeLangId || snapshot.enabledWords.length === 0) return null;
    return buildOrSyncSession(
      snapshot.activeLangId,
      snapshot.enabledWords.map((w) => w.id)
    );
  });

  useEffect(() => {
    if (!session) return;
    if (session.currentIndex < session.order.length) {
      saveLanguageSession(session);
    }
  }, [session]);

  const toggleDirection = () => {
    setDirection((prev) => {
      const next: LanguageDirection =
        prev === 'word-to-translation' ? 'translation-to-word' : 'word-to-translation';
      saveLanguageDirection(next);
      return next;
    });
  };

  const handleRestart = () => {
    if (!snapshot.activeLangId || snapshot.enabledWords.length === 0) return;
    const ids = snapshot.enabledWords.map((w) => w.id);
    const fresh: ActiveLanguageSession = {
      languageId: snapshot.activeLangId,
      wordIds: ids,
      order: shuffleStrings(ids),
      currentIndex: 0,
      completedIds: [],
      pendingSeenIds: [],
      hasProgress: false,
      paused: false,
    };
    setSession(fresh);
    saveLanguageSession(fresh);
  };

  const total = session?.order.length ?? 0;
  const isFinished = !session || session.currentIndex >= total;
  const currentWordId = !isFinished && session ? session.order[session.currentIndex] : null;
  const currentWord = currentWordId ? snapshot.wordById.get(currentWordId) ?? null : null;

  const linkedVariants = useMemo(
    () =>
      currentWord && snapshot.activeLangId
        ? findLinkedLanguageVariants(snapshot.state, currentWord, snapshot.activeLangId)
        : [],
    [snapshot.state, snapshot.activeLangId, currentWord]
  );

  if (!snapshot.hasAnyLanguage) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center p-4 space-y-4">
        <p className="text-sm text-[#4F6F75] dark:text-[#8FB3B8]">
          Сначала добавьте язык, тематику и слова во вкладке «Языки»
        </p>
        <button
          type="button"
          onClick={onGoToCatalog}
          className="px-4 py-2.5 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-sm font-semibold"
        >
          Перейти к языкам
        </button>
      </div>
    );
  }

  if (!snapshot.activeLangId) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center p-4 space-y-4">
        <p className="text-sm text-[#4F6F75] dark:text-[#8FB3B8]">
          Выберите плитку нужного языка во вкладке «Языки»
        </p>
        <button
          type="button"
          onClick={onGoToCatalog}
          className="px-4 py-2.5 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-sm font-semibold"
        >
          Выбрать язык
        </button>
      </div>
    );
  }

  if (!session || snapshot.enabledWords.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center p-4 space-y-4">
        <p className="text-sm text-[#4F6F75] dark:text-[#8FB3B8]">
          Отметьте галочками тематики или слова в языке «{snapshot.activeLang?.name}»
        </p>
        <button
          type="button"
          onClick={onGoToCatalog}
          className="px-4 py-2.5 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-sm font-semibold"
        >
          К тематикам
        </button>
      </div>
    );
  }

  const handleNext = () => {
    if (isFinished || !currentWord) return;

    const alreadyCompleted = session.completedIds.includes(currentWord.id);
    const completedIds = alreadyCompleted
      ? session.completedIds
      : [...session.completedIds, currentWord.id];
    const pendingSeenIds = alreadyCompleted
      ? session.pendingSeenIds ?? []
      : [...(session.pendingSeenIds ?? []), currentWord.id];
    const nextIndex = Math.min(session.order.length, session.currentIndex + 1);

    const nextSession: ActiveLanguageSession = {
      ...session,
      currentIndex: nextIndex,
      completedIds,
      pendingSeenIds,
      hasProgress: true,
    };

    if (nextIndex >= session.order.length) {
      finishLanguageSession(nextSession);
      onDataChange?.();
    }

    setSession(nextSession);
  };

  const handlePrev = () => {
    if (session.currentIndex <= 0) return;
    setSession((prev) =>
      prev && prev.currentIndex > 0
        ? { ...prev, currentIndex: prev.currentIndex - 1 }
        : prev
    );
  };

  if (isFinished || !currentWord) {
    return (
      <div className="w-full px-4 pt-12 flex flex-col items-center gap-4 text-center">
        <div className="space-y-1">
          <p className="text-lg font-bold text-[#102A2E] dark:text-[#E6F4F5]">
            Колода пройдена!
          </p>
          <p className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
            {snapshot.activeLang?.name} · просмотрено слов: {total}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 w-full max-w-xs">
          <button
            type="button"
            onClick={handleRestart}
            className="px-4 py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] text-[#102A2E] dark:text-[#E6F4F5] text-sm font-medium inline-flex items-center justify-center gap-1.5"
          >
            <Shuffle className="w-4 h-4" />
            <span>Заново</span>
          </button>
          <button
            type="button"
            onClick={onGoToCatalog}
            className="px-4 py-2.5 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-sm font-semibold"
          >
            К тематикам
          </button>
        </div>
      </div>
    );
  }

  const progressPercent = total > 0 ? Math.min(100, (session.currentIndex / total) * 100) : 0;
  const canGoPrev = session.currentIndex > 0;
  const isLastCard = session.currentIndex === total - 1;

  return (
    <div className="w-full h-full px-4 pt-2 pb-3 flex flex-col justify-between overflow-hidden overscroll-none select-none touch-none">
      {/* Прогресс и переключатель обратного режима */}
      <div className="pt-1 shrink-0 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-medium text-[#4F6F75] dark:text-[#8FB3B8] truncate">
            {session.currentIndex + 1} / {total}
            {snapshot.activeLang && (
              <span className="ml-2 text-xs opacity-80">· {snapshot.activeLang.name}</span>
            )}
          </div>

          <button
            type="button"
            onClick={toggleDirection}
            className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] text-[#0E7490] dark:text-[#14B8A6] text-xs font-semibold inline-flex items-center gap-1 shrink-0 touch-manipulation"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>
              {direction === 'word-to-translation' ? 'Слово → Пер.' : 'Пер. → Слово'}
            </span>
          </button>
        </div>

        <div className="w-full bg-[#E2EEF0] dark:bg-[#162629] rounded-full h-2 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#0E7490] to-[#14B8A6]"
            style={{
              width: `${progressPercent}%`,
              transition: 'width 400ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </div>
      </div>

      {/* Карточка */}
      <div className="flex-1 flex items-center justify-center my-2 min-h-0">
        <LanguageSwipeCard
          word={currentWord}
          topicName={snapshot.topicNameById.get(currentWord.topicId)}
          languageName={snapshot.activeLang?.name}
          linkedVariants={linkedVariants}
          direction={direction}
          swipeEnabled={swipeEnabled}
          canGoPrev={canGoPrev}
          canGoNext={true}
          onPrev={handlePrev}
          onNext={handleNext}
          showUnderlay={!isLastCard}
        />
      </div>

      {/* Кнопки управления или подсказка свайпа */}
      <div className="shrink-0 pt-2 pb-1 flex justify-center">
        {showButtons ? (
          <div className="grid grid-cols-2 gap-3 w-full max-w-[340px]">
            <button
              type="button"
              onClick={handlePrev}
              disabled={!canGoPrev}
              className="py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium inline-flex items-center justify-center gap-1 disabled:opacity-40 touch-manipulation"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Назад</span>
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="py-2.5 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-sm font-semibold inline-flex items-center justify-center gap-1 touch-manipulation"
            >
              <span>{isLastCard ? 'Завершить' : 'Дальше'}</span>
              {!isLastCard && <ChevronRight className="w-4 h-4" />}
            </button>
          </div>
        ) : (
          <div className="py-2 text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
            Свайп влево — дальше · свайп вправо — назад
          </div>
        )}
      </div>
    </div>
  );
}
