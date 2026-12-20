import { useState, useEffect, useCallback, useRef, type ChangeEvent } from 'react';
import { flushSync } from 'react-dom';
import { BookOpen, Play, BarChart2, Settings as SettingsIcon, FolderPlus, Plus, Minus, Check, Download, Upload } from 'lucide-react';
import { db, initializeDatabase } from './db/database';
import { useLiveQuery } from 'dexie-react-hooks';
import { CatalogView } from './components/CatalogView';
import { TrainingView } from './components/TrainingView';
import { StatsView } from './components/StatsView';
import { FormulaEditor } from './components/FormulaEditor';
import { Formula } from './types/models';
import { loadActiveSession, saveActiveSession, commitSessionStatsOnly, syncSessionWithFormulas, type TrainingMode } from './utils/trainingSession';
import { RussianCatalogView } from './components/RussianCatalogView';
import { RussianTrainingView } from './components/RussianTrainingView';
import { RussianStatsView } from './components/RussianStatsView';
import { LanguagesCatalogView } from './components/LanguagesCatalogView';
import { LanguageTrainingView } from './components/LanguageTrainingView';
import { LanguageStatsView } from './components/LanguageStatsView';
import { LanguageBackupSettings } from './components/LanguageBackupSettings';
import { LanguageExitModal } from './components/LanguageExitModal';
import { LanguageResumeModal } from './components/LanguageResumeModal';
import {
  commitLanguageSessionStatsOnly,
  getEnabledWordsForLanguage,
  loadActiveLanguageId,
  loadLanguageSession,
  loadLanguageState,
  saveLanguageSession,
} from './utils/languageStorage';
import {
  loadRussianSession,
  saveRussianSession,
  commitRussianSessionStatsOnly,
  syncRussianSessionWithCards,
  getEnabledRussianCards,
  ALL_RUSSIAN_CARDS,
} from './utils/russianStorage';
import { exportDatabaseBackup, parseBackupFile, importDatabaseBackup, type BackupData } from './utils/backup';

function readClampedInt(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  } catch {
    return fallback;
  }
}

export function App() {
  const [subject, setSubject] = useState<'physics' | 'russian' | 'languages'>(() => {
    try {
      const urlSubject = new URLSearchParams(window.location.search).get('subject');
      if (urlSubject === 'physics' || urlSubject === 'russian' || urlSubject === 'languages') {
        localStorage.setItem('app-subject', urlSubject);
        return urlSubject;
      }
      const saved = localStorage.getItem('app-subject');
      if (saved === 'physics' || saved === 'russian' || saved === 'languages') return saved;
    } catch {}
    return 'physics';
  });
  const [langDataTick, setLangDataTick] = useState(0);
  const [langRestoreTick, setLangRestoreTick] = useState(0);
  const [langExitTarget, setLangExitTarget] = useState<'formulas' | 'train' | 'stats' | 'settings' | null>(null);
  const [langResumeInfo, setLangResumeInfo] = useState<{
    languageName: string;
    currentIndex: number;
    totalCount: number;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<'formulas' | 'train' | 'stats' | 'settings'>(() => {
    try {
      const urlSubject = new URLSearchParams(window.location.search).get('subject');
      const resolvedSubject =
        urlSubject === 'physics' || urlSubject === 'russian' || urlSubject === 'languages'
          ? urlSubject
          : localStorage.getItem('app-subject');
      if (resolvedSubject === 'languages') {
        const ls = loadLanguageSession();
        return Boolean(ls && !ls.paused && ls.hasProgress && ls.currentIndex < ls.order.length)
          ? 'train'
          : 'formulas';
      }
      if (resolvedSubject === 'russian') {
        const rs = loadRussianSession();
        return Boolean(rs && !rs.paused && rs.hasProgress) ? 'train' : 'formulas';
      }
    } catch {}
    const s = loadActiveSession();
    const hasDraft = Boolean(s?.draft && Object.keys(s.draft.placed).length > 0);
    return Boolean(s && !s.paused && (s.hasProgress || hasDraft)) ? 'train' : 'formulas';
  });
  const [pendingLeaveTab, setPendingLeaveTab] = useState<'formulas' | 'stats' | null>(null);
  const [showResumeModal, setShowResumeModal] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('physics-app-theme');
      if (saved === 'dark' || saved === 'light') return saved;
      return 'light';
    } catch {
      return 'light';
    }
  });
  const [masteryTarget, setMasteryTarget] = useState<number>(() =>
    readClampedInt('physics-app-mastery-target', 2, 1, 5)
  );
  const [repeatInterval, setRepeatInterval] = useState<number>(() =>
    readClampedInt('physics-app-repeat-interval', 3, 1, 10)
  );
  const [trainingMode, setTrainingMode] = useState<TrainingMode>(() => {
    try {
      const saved = localStorage.getItem('physics-app-training-mode');
      if (saved === 'assemble' || saved === 'identify') return saved;
    } catch {}
    return 'assemble';
  });
  const [pendingModeSwitch, setPendingModeSwitch] = useState<TrainingMode | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBackup, setPendingBackup] = useState<BackupData | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isBackupBusy, setIsBackupBusy] = useState(false);

  const handleExportBackup = async () => {
    setIsBackupBusy(true);
    setBackupFeedback(null);
    try {
      const result = await exportDatabaseBackup();
      if (result === 'downloaded') {
        setBackupFeedback({ type: 'success', text: 'Файл резервной копии сохранён.' });
      } else if (result === 'shared') {
        setBackupFeedback({ type: 'success', text: 'Резервная копия отправлена.' });
      }
    } catch {
      setBackupFeedback({ type: 'error', text: 'Не удалось экспортировать базу.' });
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleImportFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupFeedback(null);
    try {
      const data = await parseBackupFile(file);
      setPendingBackup(data);
    } catch (err) {
      setBackupFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не удалось прочитать файл.',
      });
    }
  };

  const handleConfirmImport = async (mode: 'replace' | 'merge') => {
    if (!pendingBackup) return;
    setIsBackupBusy(true);
    try {
      await importDatabaseBackup(pendingBackup, mode);
      setBackupFeedback({
        type: 'success',
        text:
          mode === 'replace'
            ? `База заменена (${pendingBackup.formulas.length} ф.).`
            : `Импортировано ${pendingBackup.formulas.length} ф.`,
      });
      setPendingBackup(null);
    } catch {
      setBackupFeedback({ type: 'error', text: 'Ошибка при загрузке базы из файла.' });
    } finally {
      setIsBackupBusy(false);
    }
  };

  const [isCatalogEditMode, setIsCatalogEditMode] = useState(false);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [newFolderSignal, setNewFolderSignal] = useState(0);
  const [formulaEditor, setFormulaEditor] = useState<{ formula?: Formula; folderId: string | null; editingId?: string } | null>(() => {
    try {
      const draft = localStorage.getItem('physics-formula-draft-v1');
      if (draft) {
        const parsed = JSON.parse(draft);
        if (parsed) return parsed;
      }
    } catch {}
    return null;
  });

  const syncThemeDom = useCallback((currentTheme: 'light' | 'dark') => {
    const isDark = currentTheme === 'dark';
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
    document.getElementById('meta-color-scheme')?.setAttribute('content', isDark ? 'dark' : 'light');
    root.style.backgroundColor = isDark ? '#0B1517' : '#F4F7F8';
    root.style.color = isDark ? '#F8FAFC' : '#0F172A';
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', isDark ? '#0B1517' : '#0E6B74');
    }
  }, []);

  const applyTheme = useCallback((currentTheme: 'light' | 'dark') => {
    const isDark = currentTheme === 'dark';
    const root = document.documentElement;
    if (root.classList.contains('dark') === isDark) {
      syncThemeDom(currentTheme);
      return;
    }

    root.classList.add('theme-init');
    syncThemeDom(currentTheme);

    const rootEl = document.getElementById('root');
    if (rootEl) {
      rootEl.style.opacity = '0.999';
      void rootEl.offsetHeight;
    }

    requestAnimationFrame(() => {
      if (rootEl) {
        rootEl.style.opacity = '';
      }
      requestAnimationFrame(() => {
        root.classList.remove('theme-init');
      });
    });
  }, [syncThemeDom]);

  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        document.documentElement.classList.remove('theme-init');
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, []);

  useEffect(() => {
    initializeDatabase().then(() => {
      db.settings.get('main').then(s => {
        if (s) {
          setTheme(s.theme);
          applyTheme(s.theme);
        } else {
          applyTheme(theme);
        }
      });
    });
  }, [applyTheme, theme]);

  useEffect(() => {
    applyTheme(theme);
  }, [theme, applyTheme]);

  useEffect(() => {
    const handleVisibilityOrFocus = () => {
      if (!document.hidden && document.visibilityState === 'visible') {
        try {
          const saved = localStorage.getItem('physics-app-theme');
          if (saved === 'dark' || saved === 'light') {
            setTheme(saved);
            applyTheme(saved);
          } else {
            applyTheme(theme);
          }
        } catch {
          applyTheme(theme);
        }
      }
    };

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        handleVisibilityOrFocus();
      }
    };

    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [applyTheme, theme]);

  const rawFormulasCount = useLiveQuery(() => db.formulas.count(), []);
  const rawFormulas = useLiveQuery(() => db.formulas.toArray(), []);
  const folders = useLiveQuery(() => db.folders.orderBy('order').toArray(), []) ?? [];

  const isDbLoading = rawFormulas === undefined;
  const formulasCount = rawFormulasCount ?? 0;
  const formulas = rawFormulas ?? [];
  const selectedFormulas = formulas.filter(f => f.enabled);

  const toggleTheme = async () => {
    const nextTheme: 'light' | 'dark' = theme === 'light' ? 'dark' : 'light';
    try {
      localStorage.setItem('physics-app-theme', nextTheme);
    } catch {}

    const doc = document as unknown as {
      startViewTransition?: (callback: () => void) => { finished: Promise<void> };
    };

    if (typeof doc.startViewTransition === 'function') {
      const root = document.documentElement;
      const themeColorMeta = document.querySelector('meta[name="theme-color"]');
      if (themeColorMeta) {
        themeColorMeta.setAttribute('content', nextTheme === 'dark' ? '#0B1517' : '#0E6B74');
      }
      root.classList.add('theme-init');
      const transition = doc.startViewTransition(() => {
        syncThemeDom(nextTheme);
        flushSync(() => {
          setTheme(nextTheme);
        });
        void root.offsetHeight;
      });
      transition.finished.finally(() => {
        root.classList.remove('theme-init');
      });
    } else {
      setTheme(nextTheme);
      applyTheme(nextTheme);
    }

    await db.settings.update('main', { theme: nextTheme });
  };

  const applyTrainingMode = (nextMode: TrainingMode) => {
    try {
      localStorage.setItem('physics-app-training-mode', nextMode);
    } catch {}
    setTrainingMode(nextMode);
  };

  const handleToggleIdentifyMode = () => {
    const nextMode: TrainingMode = trainingMode === 'identify' ? 'assemble' : 'identify';
    const s = loadActiveSession();
    const hasDraft = Boolean(s?.draft && Object.keys(s.draft.placed).length > 0);
    if (s?.hasProgress || hasDraft) {
      setPendingModeSwitch(nextMode);
    } else {
      saveActiveSession(null);
      applyTrainingMode(nextMode);
    }
  };

  const updateMasteryTarget = (delta: number) => {
    setMasteryTarget(prev => {
      const next = Math.min(5, Math.max(1, prev + delta));
      try {
        localStorage.setItem('physics-app-mastery-target', String(next));
      } catch {}
      return next;
    });
  };

  const updateRepeatInterval = (delta: number) => {
    setRepeatInterval(prev => {
      const next = Math.min(10, Math.max(1, prev + delta));
      try {
        localStorage.setItem('physics-app-repeat-interval', String(next));
      } catch {}
      return next;
    });
  };

  const handleEditModeChange = (value: boolean) => {
    setIsCatalogEditMode(value);
    setSelectedFolderId(null);
  };

  const handleSubjectChange = (nextSubject: 'physics' | 'russian' | 'languages') => {
    setSubject(nextSubject);
    handleEditModeChange(false);
    setNewFolderSignal(0);
    try {
      localStorage.setItem('app-subject', nextSubject);
    } catch {}
  };

  const handleTabChange = (tab: 'formulas' | 'train' | 'stats' | 'settings') => {
    if (tab === activeTab) return;

    if (subject === 'languages') {
      if (activeTab === 'train') {
        const ls = loadLanguageSession();
        if (ls && ls.hasProgress && ls.currentIndex < ls.order.length) {
          setLangExitTarget(tab);
          return;
        }
      }
      if (tab === 'train') {
        const ls = loadLanguageSession();
        const langState = loadLanguageState();
        const savedLangId = loadActiveLanguageId();
        const activeLang =
          langState.languages.find((l) => l.id === savedLangId) ??
          (langState.languages.length === 1 ? langState.languages[0] : null);
        if (
          ls &&
          activeLang &&
          ls.languageId === activeLang.id &&
          ls.hasProgress &&
          ls.currentIndex < ls.order.length
        ) {
          const enabledIds = new Set(
            getEnabledWordsForLanguage(activeLang.id).map((w) => w.id)
          );
          const remaining = ls.order
            .slice(ls.currentIndex)
            .filter((id) => enabledIds.has(id));
          if (remaining.length > 0) {
            setLangResumeInfo({
              languageName: activeLang.name,
              currentIndex: ls.currentIndex,
              totalCount: ls.order.length,
            });
            return;
          }
        }
      }
      setActiveTab(tab);
      return;
    }

    if (subject === 'russian') {
      if (tab === 'train') {
        const rs = loadRussianSession();
        if (rs) {
          const synced = syncRussianSessionWithCards(
            rs,
            getEnabledRussianCards().map((c) => c.id)
          );
          if (synced.queue.length === 0) {
            saveRussianSession(null);
            setActiveTab(tab);
            return;
          }
          if (synced.paused && synced.hasProgress) {
            setShowResumeModal(true);
            return;
          }
          saveRussianSession({ ...synced, paused: false });
        }
        setActiveTab(tab);
        return;
      }

      if (tab === 'settings') {
        setActiveTab(tab);
        return;
      }

      if (activeTab === 'train' || activeTab === 'settings') {
        const rs = loadRussianSession();
        if (rs?.hasProgress && !rs.paused) {
          setPendingLeaveTab(tab);
          return;
        } else if (rs && !rs.paused && !rs.hasProgress) {
          saveRussianSession(null);
        }
      }

      setActiveTab(tab);
      return;
    }
    if (tab === 'train') {
      const s = loadActiveSession();
      if (s) {
        if (s.mode && s.mode !== trainingMode) {
          saveActiveSession(null);
          handleEditModeChange(false);
          setNewFolderSignal(0);
          setActiveTab(tab);
          return;
        }
        const synced = syncSessionWithFormulas(
          s,
          formulas.filter((f) => f.enabled).map((f) => f.id)
        );
        if (synced.queue.length === 0) {
          saveActiveSession(null);
          handleEditModeChange(false);
          setNewFolderSignal(0);
          setActiveTab(tab);
          return;
        }
        const hasDraft = Boolean(synced.draft && Object.keys(synced.draft.placed).length > 0);
        if (synced.paused && (synced.hasProgress || hasDraft)) {
          setShowResumeModal(true);
          return;
        }
        saveActiveSession({ ...synced, paused: false });
      }
      handleEditModeChange(false);
      setNewFolderSignal(0);
      setActiveTab(tab);
      return;
    }

    if (tab === 'settings') {
      handleEditModeChange(false);
      setNewFolderSignal(0);
      setActiveTab(tab);
      return;
    }

    if (activeTab === 'train' || activeTab === 'settings') {
      const session = loadActiveSession();
      const hasDraft = Boolean(session?.draft && Object.keys(session.draft.placed).length > 0);
      if ((session?.hasProgress || hasDraft) && !session?.paused) {
        setPendingLeaveTab(tab);
        return;
      } else if (session && !session.paused && !session.hasProgress && !hasDraft) {
        saveActiveSession(null);
      }
    }

    if (tab !== 'formulas') {
      handleEditModeChange(false);
      setNewFolderSignal(0);
    }
    setActiveTab(tab);
  };

  

  const showCatalogEditBar = subject === 'physics' && activeTab === 'formulas' && isCatalogEditMode;

  return (
    <div className="h-full overflow-hidden bg-[#F4F7F8] dark:bg-[#0E1A1C] text-[#102A2E] dark:text-[#E6F4F5] flex flex-col max-w-md mx-auto relative shadow-2xl">
      <header className="shrink-0 bg-[#0E6B74] dark:bg-[#0B1517] text-white pt-[env(safe-area-inset-top,0px)] px-4 rounded-b-2xl shadow-md z-10">
        <div className="min-h-14 flex items-center justify-between">
          <div className="flex items-center space-x-2 min-w-0">
            <button onClick={() => handleTabChange('settings')} className="p-2 rounded-xl hover:bg-white/10 transition-colors shrink-0">
              <SettingsIcon className="w-6 h-6" />
            </button>
            <span className="font-semibold text-sm sm:text-base whitespace-nowrap truncate">
              {subject === 'languages'
      ? 'Языки. Тренажёр'
      : subject === 'russian'
        ? 'Русский. Тренажёр'
        : 'Физика. Тренажёр'}
            </span>
          </div>
          <div className="text-xs bg-white/15 px-2.5 py-1 rounded-full font-medium whitespace-nowrap shrink-0 ml-2 min-h-[22px] flex items-center justify-center">
            {subject === 'languages'
      ? `База: ${loadLanguageState().words.length} сл.`
      : subject === 'russian'
        ? `База: ${ALL_RUSSIAN_CARDS.length} сл.`
        : !isDbLoading && `База: ${formulasCount} ф.`}
          </div>
        </div>
      </header>

      <main
        className={
          activeTab === 'train'
            ? 'min-h-0 flex-1 overflow-hidden p-0 pb-6'
            : 'min-h-0 flex-1 overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch] p-4 pb-10'
        }
      >
        <div key={`${subject}-${activeTab}`} className="w-full h-full animate-screen-enter">
        {langResumeInfo && (
      <LanguageResumeModal
        languageName={langResumeInfo.languageName}
        currentIndex={langResumeInfo.currentIndex}
        totalCount={langResumeInfo.totalCount}
        onContinue={() => {
          const ls = loadLanguageSession();
          if (ls) {
            saveLanguageSession({ ...ls, paused: false });
          }
          setLangResumeInfo(null);
          setActiveTab('train');
        }}
        onRestart={() => {
          saveLanguageSession(null);
          setLangResumeInfo(null);
          setActiveTab('train');
        }}
        onCancel={() => setLangResumeInfo(null)}
      />
    )}
    {activeTab === 'formulas' && (
      subject === 'languages' ? (
        <LanguagesCatalogView
          key={langRestoreTick}
          onDataChange={() => setLangDataTick((t) => t + 1)}
        />
      ) : subject === 'russian' ? (
        <RussianCatalogView />
      ) : (
            <CatalogView
              isEditMode={isCatalogEditMode}
              onSetEditMode={handleEditModeChange}
              selectedFolderId={selectedFolderId}
              onSelectFolder={setSelectedFolderId}
              openNewFolderSignal={newFolderSignal}
              onEditFormula={formula => setFormulaEditor({ formula, folderId: formula.folderId })}
            />
          )
        )}

        {activeTab === 'train' && (
      subject === 'languages' ? (
        <>
          <LanguageTrainingView
            onGoToCatalog={() => handleTabChange('formulas')}
            onDataChange={() => setLangDataTick((t) => t + 1)}
          />
          {langExitTarget && (
            <LanguageExitModal
              onSaveAndExit={() => {
                const ls = loadLanguageSession();
                if (ls) {
                  const committed = commitLanguageSessionStatsOnly(ls);
                  saveLanguageSession({ ...committed, paused: true });
                  setLangDataTick((t) => t + 1);
                }
                const target = langExitTarget;
                setLangExitTarget(null);
                setActiveTab(target);
              }}
              onDiscardAndExit={() => {
                saveLanguageSession(null);
                const target = langExitTarget;
                setLangExitTarget(null);
                setActiveTab(target);
              }}
              onCancel={() => setLangExitTarget(null)}
            />
          )}
        </>
      ) : subject === 'russian' ? (
        <RussianTrainingView
              masteryTarget={masteryTarget}
              repeatInterval={repeatInterval}
              onGoToCatalog={() => handleTabChange('formulas')}
            />
          ) : isDbLoading ? (
            <div className="w-full h-full" />
          ) : (
            <TrainingView
              formulas={selectedFormulas}
              allFormulas={formulas}
              onGoToCatalog={() => handleTabChange('formulas')}
              masteryTarget={masteryTarget}
              repeatInterval={repeatInterval}
              mode={trainingMode}
            />
          )
        )}

        {activeTab === 'stats' && (
      subject === 'languages' ? (
        <LanguageStatsView key={langDataTick} />
      ) : subject === 'russian' ? (
        <RussianStatsView />
      ) : (
            <StatsView formulas={formulas} folders={folders} masteryTarget={masteryTarget} />
          )
        )}

        {activeTab === 'settings' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold">Настройки</h2>

            <div className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] flex items-center justify-between gap-3">
              <label htmlFor="subject-select" className="font-medium">
                Предмет
              </label>
              <select
                id="subject-select"
                value={subject}
                onChange={(e) =>
        handleSubjectChange(e.target.value as 'physics' | 'russian' | 'languages')
      }
      className="bg-[#F4F7F8] dark:bg-[#0E1A1C] text-[#102A2E] dark:text-[#E6F4F5] border border-[#D8ECEE] dark:border-[#243D42] rounded-xl px-3 py-1.5 text-base sm:text-sm font-medium focus:outline-none focus:border-[#0E7490] dark:focus:border-[#14B8A6]"
    >
      <option value="physics">Физика</option>
      <option value="russian">Русский язык</option>
      <option value="languages">Языки</option>
    </select>
            </div>

            <div className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] flex items-center justify-between">
              <span className="font-medium">Тёмная тема</span>
              <button
                type="button"
                role="switch"
                aria-checked={theme === 'dark'}
                onClick={toggleTheme}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  theme === 'dark'
                    ? 'bg-[#0E7490] dark:bg-[#14B8A6]'
                    : 'bg-[#CBD5E1] dark:bg-[#243D42]'
                }`}
              >
                <span
                  className={`theme-switch-knob pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                    theme === 'dark' ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {subject !== 'languages' && (
<div className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] space-y-4">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-[#4F6F75] dark:text-[#8FB3B8]">
                Тренажёр
              </h3>

              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium text-sm">Повторений для зачёта</div>
                  <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                    Сколько верных вводов нужно для освоения формулы
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateMasteryTarget(-1)}
                    disabled={masteryTarget <= 1}
                    aria-label="Уменьшить число повторений"
                    className="w-8 h-8 rounded-lg border border-[#D8ECEE] dark:border-[#243D42] flex items-center justify-center text-[#102A2E] dark:text-[#E6F4F5] disabled:opacity-40"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-6 text-center font-semibold text-sm">{masteryTarget}</span>
                  <button
                    type="button"
                    onClick={() => updateMasteryTarget(1)}
                    disabled={masteryTarget >= 5}
                    aria-label="Увеличить число повторений"
                    className="w-8 h-8 rounded-lg border border-[#D8ECEE] dark:border-[#243D42] flex items-center justify-center text-[#102A2E] dark:text-[#E6F4F5] disabled:opacity-40"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {subject === 'physics' && (
              <div className="border-t border-[#D8ECEE] dark:border-[#243D42] pt-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium text-sm">Режим «Узнать формулу»</div>
                  <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                    Показана формула — нужно выбрать её название
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={trainingMode === 'identify'}
                  onClick={handleToggleIdentifyMode}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    trainingMode === 'identify'
                      ? 'bg-[#0E7490] dark:bg-[#14B8A6]'
                      : 'bg-[#CBD5E1] dark:bg-[#243D42]'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                      trainingMode === 'identify' ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              )}

              <div className="border-t border-[#D8ECEE] dark:border-[#243D42] pt-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium text-sm">Интервал повторения</div>
                  <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                    Через сколько других формул возвращать старую (1 — через одну, 2 — через две)
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateRepeatInterval(-1)}
                    disabled={repeatInterval <= 1}
                    aria-label="Уменьшить интервал повторения"
                    className="w-8 h-8 rounded-lg border border-[#D8ECEE] dark:border-[#243D42] flex items-center justify-center text-[#102A2E] dark:text-[#E6F4F5] disabled:opacity-40"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-6 text-center font-semibold text-sm">{repeatInterval}</span>
                  <button
                    type="button"
                    onClick={() => updateRepeatInterval(1)}
                    disabled={repeatInterval >= 10}
                    aria-label="Увеличить интервал повторения"
                    className="w-8 h-8 rounded-lg border border-[#D8ECEE] dark:border-[#243D42] flex items-center justify-center text-[#102A2E] dark:text-[#E6F4F5] disabled:opacity-40"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
)}

            {subject === 'languages' && (
      <LanguageBackupSettings
      onDataRestored={() => {
        setLangDataTick((t) => t + 1);
        setLangRestoreTick((t) => t + 1);
      }}
    />
    )}

    {subject === 'physics' && (
      <div className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] space-y-3">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wide text-[#4F6F75] dark:text-[#8FB3B8]">
            Резервная копия
          </h3>
                <p className="text-xs text-[#4F6F75] dark:text-[#8FB3B8] mt-1">
                  Сохраните разделы, формулы и статистику в JSON-файл или перенесите базу с другого устройства
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isBackupBusy}
                  onClick={handleExportBackup}
                  className="py-2.5 px-3 rounded-xl bg-[#0E7490] hover:bg-[#0891B2] text-white text-sm font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Экспорт</span>
                </button>
                <button
                  type="button"
                  disabled={isBackupBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="py-2.5 px-3 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#102A2E] dark:text-[#E6F4F5] hover:bg-[#EDF6F7] dark:hover:bg-[#1B2E32] text-sm font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>Импорт</span>
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json,text/plain"
                onChange={handleImportFileChange}
                className="hidden"
              />

              {backupFeedback && (
                <p
                  className={`text-xs font-medium ${
                    backupFeedback.type === 'error'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-[#0E7490] dark:text-[#14B8A6]'
                  }`}
                >
                  {backupFeedback.text}
                </p>
              )}
            </div>
            )}
          </div>
        )}
        </div>
      </main>

      {pendingBackup !== null && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-modal-backdrop flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] rounded-2xl p-6 max-w-sm w-full shadow-2xl space-y-4 animate-modal-panel">
            <h3 className="text-lg font-bold text-[#102A2E] dark:text-[#E6F4F5] text-center">Импорт базы</h3>
            <p className="text-sm text-[#4F6F75] dark:text-[#8FB3B8] text-center">
              В файле найдено {pendingBackup.folders.length} разд. и {pendingBackup.formulas.length} ф. Как загрузить данные?
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                disabled={isBackupBusy}
                onClick={() => void handleConfirmImport('merge')}
                className="w-full bg-[#0E7490] hover:bg-[#0891B2] text-white py-2.5 px-4 rounded-xl font-medium text-sm transition-colors shadow-md disabled:opacity-50"
              >
                Добавить к текущим
              </button>
              <button
                type="button"
                disabled={isBackupBusy}
                onClick={() => void handleConfirmImport('replace')}
                className="w-full bg-transparent hover:bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/30 py-2.5 px-4 rounded-xl font-medium text-sm transition-colors disabled:opacity-50"
              >
                Заменить всю базу
              </button>
              <button
                type="button"
                disabled={isBackupBusy}
                onClick={() => setPendingBackup(null)}
                className="w-full py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium transition-colors hover:bg-[#EDF6F7] dark:hover:bg-[#1B2E32]"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingModeSwitch !== null && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-modal-backdrop flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] rounded-2xl p-6 max-w-sm w-full shadow-2xl space-y-4 animate-modal-panel">
            <h3 className="text-lg font-bold text-[#102A2E] dark:text-[#E6F4F5] text-center">Перезапустить тренировку?</h3>
            <p className="text-sm text-[#4F6F75] dark:text-[#8FB3B8] text-center">
              Смена режима сбросит текущую тренировку и начнёт её заново. Продолжить?
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  saveActiveSession(null);
                  applyTrainingMode(pendingModeSwitch);
                  setPendingModeSwitch(null);
                }}
                className="w-full bg-[#0E7490] hover:bg-[#0891B2] text-white py-2.5 px-4 rounded-xl font-medium text-sm transition-colors shadow-md"
              >
                Перезапустить
              </button>
              <button
                type="button"
                onClick={() => setPendingModeSwitch(null)}
                className="w-full py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium transition-colors hover:bg-[#EDF6F7] dark:hover:bg-[#1B2E32]"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}

      {formulaEditor && <FormulaEditor formula={formulaEditor.formula} defaultFolderId={formulaEditor.folderId} onCancel={() => setFormulaEditor(null)} onSaved={() => setFormulaEditor(null)} />}

      {pendingLeaveTab !== null && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-modal-backdrop flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] rounded-2xl p-6 max-w-sm w-full shadow-2xl space-y-4 animate-modal-panel">
            <h3 className="text-lg font-bold text-[#102A2E] dark:text-[#E6F4F5] text-center">Выйти из тренировки?</h3>
            <p className="text-sm text-[#4F6F75] dark:text-[#8FB3B8] text-center">
              Текущая тренировка будет завершена и сброшена. Сохранить набранный прогресс в статистику перед выходом?
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={async () => {
                  if (subject === 'russian') {
                    const rs = loadRussianSession();
                    if (rs) {
                      commitRussianSessionStatsOnly(rs);
                      saveRussianSession({ ...rs, pendingStats: {}, paused: true });
                    }
                  } else {
                    const s = loadActiveSession();
                    if (s) {
                      await commitSessionStatsOnly(s);
                      saveActiveSession({ ...s, pendingStats: {}, paused: true });
                    }
                  }
                  const target = pendingLeaveTab;
                  setPendingLeaveTab(null);
                  if (target !== 'formulas') {
                    handleEditModeChange(false);
                    setNewFolderSignal(0);
                  }
                  setActiveTab(target);
                }}
                className="w-full bg-[#0E7490] hover:bg-[#0891B2] text-white py-2.5 px-4 rounded-xl font-medium text-sm transition-colors shadow-md"
              >
                Сохранить и выйти
              </button>
              <button
                type="button"
                onClick={() => {
                  if (subject === 'russian') {
                    saveRussianSession(null);
                  } else {
                    saveActiveSession(null);
                  }
                  const target = pendingLeaveTab;
                  setPendingLeaveTab(null);
                  if (target !== 'formulas') {
                    handleEditModeChange(false);
                    setNewFolderSignal(0);
                  }
                  setActiveTab(target);
                }}
                className="w-full bg-transparent hover:bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/30 py-2.5 px-4 rounded-xl font-medium text-sm transition-colors"
              >
                Выйти без сохранения
              </button>
              <button
                type="button"
                onClick={() => setPendingLeaveTab(null)}
                className="w-full py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium transition-colors hover:bg-[#EDF6F7] dark:hover:bg-[#1B2E32]"
              >
                Продолжить тренировку
              </button>
            </div>
          </div>
        </div>
      )}

      {showResumeModal && (() => {
        const isRu = subject === 'russian';
        const ruSession = isRu ? loadRussianSession() : null;
        const ruSynced = ruSession
          ? syncRussianSessionWithCards(ruSession, getEnabledRussianCards().map(c => c.id))
          : null;
        const s = !isRu ? loadActiveSession() : null;
        const synced = s ? syncSessionWithFormulas(s, selectedFormulas.map(f => f.id)) : null;
        const skippedSet = new Set((isRu ? ruSynced?.skippedIds : synced?.skippedIds) ?? []);
        const activeIds = (isRu ? (ruSynced?.cardIds ?? []) : (synced?.formulaIds ?? [])).filter(id => !skippedSet.has(id));
        const masteryMap = isRu ? ruSynced?.masteryMap : synced?.masteryMap;
        const total = activeIds.length;
        const done = masteryMap ? activeIds.filter(id => (masteryMap[id] || 0) >= masteryTarget).length : 0;
        return (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-modal-backdrop flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] rounded-2xl p-6 max-w-sm w-full shadow-2xl space-y-4 animate-modal-panel">
              <h3 className="text-lg font-bold text-[#102A2E] dark:text-[#E6F4F5] text-center">Продолжить тренировку?</h3>
              <p className="text-sm text-[#4F6F75] dark:text-[#8FB3B8] text-center">
                У вас есть сохранённый прогресс ({done} / {total}). Продолжить с места остановки или начать заново?
              </p>
              <div className="flex flex-col gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isRu) {
                      if (ruSynced) saveRussianSession({ ...ruSynced, paused: false });
                    } else if (synced) {
                      saveActiveSession({ ...synced, paused: false });
                    }
                    setShowResumeModal(false);
                    handleEditModeChange(false);
                    setNewFolderSignal(0);
                    setActiveTab('train');
                  }}
                  className="w-full bg-[#0E7490] hover:bg-[#0891B2] text-white py-2.5 px-4 rounded-xl font-medium text-sm transition-colors shadow-md"
                >
                  Продолжить
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isRu) {
                      saveRussianSession(null);
                    } else {
                      saveActiveSession(null);
                    }
                    setShowResumeModal(false);
                    handleEditModeChange(false);
                    setNewFolderSignal(0);
                    setActiveTab('train');
                  }}
                  className="w-full bg-transparent hover:bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/30 py-2.5 px-4 rounded-xl font-medium text-sm transition-colors"
                >
                  Начать заново
                </button>
                <button
                  type="button"
                  onClick={() => setShowResumeModal(false)}
                  className="w-full py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium transition-colors hover:bg-[#EDF6F7] dark:hover:bg-[#1B2E32]"
                >
                  Отмена
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <nav
        className="relative overflow-visible shrink-0 z-40 rounded-t-2xl bg-white dark:bg-[#0B1517] border-t border-[#D8ECEE] dark:border-[#243D42] px-4 pt-2 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.35)] flex items-center"
        style={{ paddingBottom: 'max(8px, calc(env(safe-area-inset-bottom, 0px) - 14px))' }}
      >
        <div className="w-full max-w-md mx-auto">
        <div
          className={`w-full grid grid-cols-3 items-end transition-all duration-300 ease-in-out ${
            showCatalogEditBar
              ? 'opacity-0 translate-y-2 pointer-events-none absolute inset-x-4'
              : 'opacity-100 translate-y-0'
          }`}
        >
          <button
            onClick={() => handleTabChange('formulas')}
            className={`flex flex-col items-center justify-end gap-1 pb-0.5 ${
              activeTab === 'formulas' ? 'text-[#0E7490] dark:text-[#14B8A6]' : 'text-[#4F6F75] dark:text-[#8FB3B8]'
            }`}
          >
            <BookOpen className="w-6 h-6" />
            <span className="text-xs font-medium leading-none">{subject === 'languages' ? 'Языки' : subject === 'russian' ? 'Словарь' : 'Формулы'}</span>
          </button>
          <button
            onClick={() => handleTabChange('train')}
            className="flex flex-col items-center justify-end gap-1 pb-0.5 group"
          >
            <span className="w-[56px] h-[56px] -mt-7 rounded-full bg-[#0E7490] dark:bg-[#14B8A6] group-hover:bg-[#0891B2] dark:group-hover:bg-[#2DD4BF] text-white border-[4px] border-white dark:border-[#0B1517] shadow-lg flex items-center justify-center transition-transform duration-150 group-active:scale-95">
              <Play className="w-6 h-6 ml-0.5 fill-white text-white" />
            </span>
            <span
              className={`text-xs font-semibold leading-none ${
                activeTab === 'train' ? 'text-[#0E7490] dark:text-[#14B8A6]' : 'text-[#102A2E] dark:text-[#E6F4F5]'
              }`}
            >
              Изучать
            </span>
          </button>
          <button
            onClick={() => handleTabChange('stats')}
            className={`flex flex-col items-center justify-end gap-1 pb-0.5 ${
              activeTab === 'stats' ? 'text-[#0E7490] dark:text-[#14B8A6]' : 'text-[#4F6F75] dark:text-[#8FB3B8]'
            }`}
          >
            <BarChart2 className="w-6 h-6" />
            <span className="text-xs font-medium leading-none">Статистика</span>
          </button>
        </div>

        <div
          className={`w-full flex items-center justify-between gap-1 transition-all duration-300 ease-in-out ${
            showCatalogEditBar
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-2 pointer-events-none absolute inset-x-4'
          }`}
        >
          <button
            onClick={() => setNewFolderSignal(s => s + 1)}
            className="flex-1 min-w-0 bg-[#F4F7F8] dark:bg-[#162629] border border-[#0E7490] dark:border-[#14B8A6] text-[#0E7490] dark:text-[#14B8A6] hover:bg-[#0E7490]/10 px-2 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4 shrink-0" />
            <span>Папка</span>
          </button>
          <button
            onClick={() => setFormulaEditor({ folderId: selectedFolderId })}
            className="flex-1 min-w-0 bg-[#0E7490] hover:bg-[#0891B2] text-white px-2 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Формула</span>
          </button>
          <button
            onClick={() => handleEditModeChange(false)}
            className="shrink-0 px-2.5 py-2 rounded-xl bg-[#102A2E] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] text-xs font-medium flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>Готово</span>
          </button>
        </div>
        </div>
      </nav>
    </div>
  );
}

export default App;