import { useEffect, useState, type ChangeEvent } from 'react';
import { Download, History, Upload } from 'lucide-react';
import {
  type LanguageBackupSnapshot,
  type LanguageNavMode,
  exportLanguageBackupJsonAsync,
  getAutoBackupSnapshots,
  importLanguageBackupJsonAsync,
  loadLanguageNavMode,
  restoreFromLatestAutoBackup,
  saveLanguageNavMode,
} from '../utils/languageStorage';

interface LanguageBackupSettingsProps {
  onDataRestored?: () => void;
}

const NAV_OPTIONS: Array<{ value: LanguageNavMode; label: string }> = [
  { value: 'both', label: 'Всё сразу' },
  { value: 'swipes', label: 'Свайпы' },
  { value: 'buttons', label: 'Кнопки' },
];

export function LanguageBackupSettings({ onDataRestored }: LanguageBackupSettingsProps) {
  const [navMode, setNavMode] = useState<LanguageNavMode>(() => loadLanguageNavMode());
  const [snapshots, setSnapshots] = useState<LanguageBackupSnapshot[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshSnapshots = () => {
    void getAutoBackupSnapshots().then(setSnapshots);
  };

  useEffect(() => {
    refreshSnapshots();
  }, []);

  const handleNavModeChange = (mode: LanguageNavMode) => {
    setNavMode(mode);
    saveLanguageNavMode(mode);
  };

  const handleExport = async () => {
    setError(null);
    const json = await exportLanguageBackupJsonAsync();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const date = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `languages-backup-${date}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage('Файл резервной копии сохранён.');
  };

  const handleImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setMessage(null);
    try {
      const text = await file.text();
      const restored = await importLanguageBackupJsonAsync(text);
      refreshSnapshots();
      onDataRestored?.();
      setMessage(
        `Загружено: языков — ${restored.languages.length}, слов — ${restored.words.length}.`
      );
    } catch {
      setError('Не удалось прочитать файл резервной копии.');
    }
  };

  const handleRestoreAuto = async () => {
    setError(null);
    setMessage(null);
    const restored = await restoreFromLatestAutoBackup();
    if (!restored) {
      setError('Автоматических копий пока нет.');
      return;
    }
    onDataRestored?.();
    setMessage(
      `Восстановлено из автокопии: языков — ${restored.languages.length}, слов — ${restored.words.length}.`
    );
  };

  const latest = snapshots[0];
  const latestLabel = latest
    ? `${new Date(latest.savedAt).toLocaleString('ru-RU')} · слов: ${latest.wordCount}`
    : 'появится после первого добавления слов';

  return (
    <>
      {/* Управление карточками (Свайпы / Кнопки / Всё сразу) */}
      <div className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] space-y-3">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wide text-[#4F6F75] dark:text-[#8FB3B8]">
            Управление карточками
          </h3>
          <p className="mt-1 text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
            Выберите, как перелистывать слова в режиме «Изучать».
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F4F7F8] dark:bg-[#0E1A1C] border border-[#D8ECEE] dark:border-[#243D42]">
          {NAV_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => handleNavModeChange(opt.value)}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors touch-manipulation ${
                navMode === opt.value
                  ? 'bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] shadow-sm'
                  : 'text-[#4F6F75] dark:text-[#8FB3B8] hover:text-[#102A2E] dark:hover:text-[#E6F4F5]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Резервная копия */}
      <div className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] space-y-3">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wide text-[#4F6F75] dark:text-[#8FB3B8]">
            Резервная копия (Языки)
          </h3>
          <p className="mt-1 text-xs text-[#4F6F75] dark:text-[#8FB3B8] leading-relaxed">
            Автокопия обновляется после каждого изменения. Последняя: {latestLabel}.
          </p>
        </div>

        {message && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
            {message}
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => void handleRestoreAuto()}
            disabled={!latest}
            className="w-full py-2.5 px-3 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] text-[#102A2E] dark:text-[#E6F4F5] text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-45 hover:bg-[#F4F7F8] dark:hover:bg-[#1B2E32] transition-colors"
          >
            <History className="w-4 h-4 text-[#0E7490] dark:text-[#14B8A6]" />
            <span>Восстановить автокопию</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleExport()}
              className="py-2.5 px-3 rounded-xl bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              <span>Скачать файл</span>
            </button>

            <label className="py-2.5 px-3 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] text-[#102A2E] dark:text-[#E6F4F5] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#F4F7F8] dark:hover:bg-[#1B2E32] transition-colors">
              <Upload className="w-4 h-4" />
              <span>Загрузить</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleImport(e)}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-[#4F6F75] dark:text-[#8FB3B8]">
          Совет для iPhone: добавьте сайт на экран «Домой» через меню «Поделиться» в Safari — тогда iOS не будет очищать сохранённые слова при долгом перерыве.
        </p>
      </div>
    </>
  );
}
