import { useMemo, useState } from 'react';
import { Star, Trash2 } from 'lucide-react';
import { TASK4_CARDS } from '../data/russian/task4';
import { TASK5_CARDS } from '../data/russian/task5';
import { TASK9_CARDS } from '../data/russian/task9';
import { TASK10_CARDS } from '../data/russian/task10';
import { TASK15_CARDS } from '../data/russian/task15';
import {
  ALL_RUSSIAN_CARDS,
  ALL_STRESS_CATEGORIES,
  ALL_TASK5_CATEGORIES,
  ALL_TASK9_CATEGORIES,
  ALL_TASK10_CATEGORIES,
  ALL_TASK15_CATEGORIES,
  type RussianCard,
  type RussianCategory,
  loadRussianFavorites,
  toggleRussianFavorite,
  loadRussianStats,
  resetRussianStats,
  type RussianStats,
} from '../utils/russianStorage';

interface StatsSectionDef {
  id: string;
  title: string;
  categories: RussianCategory[];
  cards: RussianCard[];
}

const STATS_SECTIONS: StatsSectionDef[] = [
  {
    id: 'task4',
    title: 'Задание № 4 · Ударения',
    categories: ALL_STRESS_CATEGORIES,
    cards: TASK4_CARDS,
  },
  {
    id: 'task5',
    title: 'Задание № 5 · Паронимы',
    categories: ALL_TASK5_CATEGORIES,
    cards: TASK5_CARDS,
  },
  {
    id: 'task9',
    title: 'Задание № 9 · Корни',
    categories: ALL_TASK9_CATEGORIES,
    cards: TASK9_CARDS,
  },
  {
    id: 'task10',
    title: 'Задание № 10 · Приставки',
    categories: ALL_TASK10_CATEGORIES,
    cards: TASK10_CARDS,
  },
  {
    id: 'task15',
    title: 'Задание № 15 · Н и НН',
    categories: ALL_TASK15_CATEGORIES,
    cards: TASK15_CARDS,
  },
];

export function RussianStatsView() {
  const [stats, setStats] = useState<RussianStats>(() => loadRussianStats());
  const [favorites, setFavorites] = useState<string[]>(() => loadRussianFavorites());
  const [showAllProblems, setShowAllProblems] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  const summary = useMemo(() => {
    let seenWords = 0;
    let totalCorrect = 0;
    let totalWrong = 0;

    for (const card of ALL_RUSSIAN_CARDS) {
      const st = stats[card.id];
      if (st && (st.correct > 0 || st.wrong > 0)) {
        seenWords += 1;
        totalCorrect += st.correct;
        totalWrong += st.wrong;
      }
    }

    const totalAttempts = totalCorrect + totalWrong;
    const accuracy = totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : null;

    return { seenWords, totalCorrect, totalWrong, totalAttempts, accuracy };
  }, [stats]);

  const sections = useMemo(() => {
    return STATS_SECTIONS.map((sec) => {
      const rows = sec.categories.map((category) => {
        const cards = sec.cards.filter((c) => c.category === category);
        let seen = 0;
        let correct = 0;
        let wrong = 0;

        for (const card of cards) {
          const st = stats[card.id];
          if (st && (st.correct > 0 || st.wrong > 0)) {
            seen += 1;
            correct += st.correct;
            wrong += st.wrong;
          }
        }

        const attempts = correct + wrong;
        const accuracy = attempts > 0 ? Math.round((correct / attempts) * 100) : null;
        const percent = cards.length > 0 ? Math.round((seen / cards.length) * 100) : 0;

        return { category, total: cards.length, seen, correct, wrong, accuracy, percent };
      });
      return { ...sec, rows };
    });
  }, [stats]);

  const allProblemWords = useMemo(() => {
    return ALL_RUSSIAN_CARDS.map((card) => ({ card, stat: stats[card.id] }))
      .filter((item) => item.stat && item.stat.wrong > 0)
      .sort((a, b) => (b.stat!.wrong - a.stat!.wrong) || (a.stat!.correct - b.stat!.correct));
  }, [stats]);

  const visibleProblemWords = showAllProblems
    ? allProblemWords
    : allProblemWords.slice(0, 15);

  const handleToggleFavorite = (cardId: string) => {
    setFavorites(toggleRussianFavorite(cardId));
  };

  const handleConfirmReset = () => {
    resetRussianStats();
    setStats({});
    setShowResetModal(false);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42]">
          <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">Пройдено карточек</div>
          <div className="mt-1 text-2xl font-bold text-[#102A2E] dark:text-[#E6F4F5]">
            {summary.seenWords}
            <span className="text-sm font-medium text-[#4F6F75] dark:text-[#8FB3B8]">
              {' '}
              / {ALL_RUSSIAN_CARDS.length}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42]">
          <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">Точность</div>
          <div className="mt-1 text-2xl font-bold text-[#0E7490] dark:text-[#14B8A6]">
            {summary.accuracy !== null ? `${summary.accuracy}%` : '—'}
          </div>
        </div>
      </div>

      {sections.map((sec) => (
        <div
          key={sec.id}
          className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] space-y-3"
        >
          <h3 className="text-base font-bold text-[#102A2E] dark:text-[#E6F4F5]">
            {sec.title}
          </h3>

          <div className="space-y-2.5">
            {sec.rows.map((row) => (
              <div
                key={row.category}
                className="p-3 rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE]/80 dark:border-[#243D42]/80 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-[#102A2E] dark:text-[#E6F4F5] truncate">
                    {row.category}
                  </span>
                  <span className="text-xs text-[#4F6F75] dark:text-[#8FB3B8] whitespace-nowrap shrink-0">
                    Изучено: {row.seen} / {row.total}
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-[#E2EEF0] dark:bg-[#162629] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#0E7490] dark:bg-[#14B8A6] transition-all duration-300"
                    style={{ width: `${row.percent}%` }}
                  />
                </div>

                {row.accuracy !== null && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#0E7490] dark:text-[#14B8A6] font-medium">
                      Точность: {row.accuracy}%
                    </span>
                    <span className="text-[#4F6F75] dark:text-[#8FB3B8] whitespace-nowrap shrink-0">
                      ✓ {row.correct} · ✗ {row.wrong}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}

      {allProblemWords.length > 0 && (
        <div className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-[#102A2E] dark:text-[#E6F4F5]">
              Проблемные слова
            </h3>
            <span className="text-xs px-2 py-0.5 rounded-full bg-[#F4F7F8] dark:bg-[#0E1A1C] text-[#4F6F75] dark:text-[#8FB3B8] font-medium">
              {allProblemWords.length}
            </span>
          </div>
          <div className="divide-y divide-[#D8ECEE]/60 dark:divide-[#243D42]/60">
            {visibleProblemWords.map(({ card, stat }) => {
              const isFav = favoriteSet.has(card.id);
              const label =
                card.type === 'stress'
                  ? card.raw
                  : card.type === 'gap'
                    ? card.displayWord
                    : card.displayLabel;
              const hint = card.type === 'paronym' ? undefined : card.hint;

              return (
                <div
                  key={card.id}
                  className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-sm"
                >
                  <div className="min-w-0 text-[#102A2E] dark:text-[#E6F4F5] leading-snug">
                    <span className="font-medium">{label}</span>
                    {hint && (
                      <span className="ml-1.5 text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                        ({hint})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        ✓ {stat!.correct}
                      </span>
                      <span className="text-red-500 dark:text-red-400">✗ {stat!.wrong}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleFavorite(card.id)}
                      aria-label={isFav ? 'Убрать из избранного' : 'Добавить в избранное'}
                      className="p-1.5 -m-1.5 rounded-lg flex items-center justify-center touch-manipulation cursor-pointer transition-colors hover:bg-[#F4F7F8] dark:hover:bg-[#1B2E32]"
                    >
                      <Star
                        className={`w-4 h-4 transition-colors ${
                          isFav
                            ? 'text-amber-500 fill-amber-500 dark:text-amber-400 dark:fill-amber-400'
                            : 'text-[#89B0B7] dark:text-[#4B6F76]'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {allProblemWords.length > 15 && (
            <button
              type="button"
              onClick={() => setShowAllProblems((v) => !v)}
              className="w-full py-2 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] text-xs font-semibold text-[#0E7490] dark:text-[#14B8A6] hover:bg-[#F4F7F8] dark:hover:bg-[#1B2E32] transition-colors"
            >
              {showAllProblems ? 'Свернуть' : `Показать все (${allProblemWords.length})`}
            </button>
          )}
        </div>
      )}

      {summary.totalAttempts > 0 && (
        <button
          type="button"
          onClick={() => setShowResetModal(true)}
          className="w-full py-2.5 px-4 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
        >
          <Trash2 className="w-4 h-4" />
          <span>Сбросить статистику</span>
        </button>
      )}

      {showResetModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-modal-backdrop flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] rounded-2xl p-6 max-w-sm w-full shadow-2xl space-y-4 animate-modal-panel">
            <h3 className="text-lg font-bold text-[#102A2E] dark:text-[#E6F4F5] text-center">
              Сбросить статистику?
            </h3>
            <p className="text-sm text-[#4F6F75] dark:text-[#8FB3B8] text-center">
              Вся накопленная статистика по русскому языку будет удалена. Статистика по физике не затронется.
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleConfirmReset}
                className="w-full bg-red-600 hover:bg-red-700 text-white py-2.5 px-4 rounded-xl font-medium text-sm transition-colors"
              >
                Сбросить
              </button>
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="w-full py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium transition-colors hover:bg-[#EDF6F7] dark:hover:bg-[#1B2E32]"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
