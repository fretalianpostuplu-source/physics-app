import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  loadLanguageState,
  resetLanguageStats,
  type LanguageDataState,
} from '../utils/languageStorage';

export function LanguageStatsView() {
  const [data, setData] = useState<LanguageDataState>(() => loadLanguageState());
  const [showResetModal, setShowResetModal] = useState(false);

  const summary = useMemo(() => {
    const totalWords = data.words.length;
    let seenWords = 0;
    let totalViews = 0;

    for (const w of data.words) {
      const st = data.stats[w.id];
      if (st && st.seen > 0) {
        seenWords += 1;
        totalViews += st.seen;
      }
    }

    return { totalWords, seenWords, totalViews };
  }, [data]);

  const sections = useMemo(() => {
    return data.languages.map((lang) => {
      const topics = data.topics
        .filter((t) => t.languageId === lang.id)
        .map((topic) => {
          const words = data.words.filter((w) => w.topicId === topic.id);
          let seen = 0;
          let views = 0;
          for (const w of words) {
            const st = data.stats[w.id];
            if (st && st.seen > 0) {
              seen += 1;
              views += st.seen;
            }
          }
          const percent = words.length > 0 ? Math.round((seen / words.length) * 100) : 0;
          return { topic, total: words.length, seen, views, percent };
        });

      return { lang, topics };
    });
  }, [data]);

  const handleConfirmReset = () => {
    setData(resetLanguageStats());
    setShowResetModal(false);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42]">
          <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">Пройдено слов</div>
          <div className="mt-1 text-2xl font-bold text-[#102A2E] dark:text-[#E6F4F5]">
            {summary.seenWords}
            <span className="text-sm font-medium text-[#4F6F75] dark:text-[#8FB3B8]">
              {' '}
              / {summary.totalWords}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42]">
          <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">Повторений</div>
          <div className="mt-1 text-2xl font-bold text-[#0E7490] dark:text-[#14B8A6]">
            {summary.totalViews}
          </div>
        </div>
      </div>

      {sections.length === 0 ? (
        <div className="bg-white dark:bg-[#162629] p-5 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] text-center text-sm text-[#4F6F75] dark:text-[#8FB3B8]">
          Пока нет добавленных языков и тематик.
        </div>
      ) : (
        sections.map(({ lang, topics }) => (
          <div
            key={lang.id}
            className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] space-y-3"
          >
            <h3 className="text-base font-bold text-[#102A2E] dark:text-[#E6F4F5]">
              {lang.name}
            </h3>

            {topics.length === 0 ? (
              <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                Тематики пока не добавлены
              </div>
            ) : (
              <div className="space-y-2.5">
                {topics.map((row) => (
                  <div
                    key={row.topic.id}
                    className="p-3 rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE]/80 dark:border-[#243D42]/80 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-[#102A2E] dark:text-[#E6F4F5] truncate">
                        {row.topic.name}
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

                    {row.views > 0 && (
                      <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                        Всего повторений: {row.views}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))
      )}

      {summary.totalViews > 0 && (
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
              Сбросятся только счётчики повторений по языкам. Сами слова и тематики останутся на месте.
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
                className="w-full py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium"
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
