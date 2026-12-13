import { useState, useEffect, useCallback } from 'react';
import { BookOpen, Play, BarChart2, Settings as SettingsIcon, FolderPlus, Plus, Check } from 'lucide-react';
import { db, initializeDatabase } from './db/database';
import { useLiveQuery } from 'dexie-react-hooks';
import { CatalogView } from './components/CatalogView';
import { FormulaEditor } from './components/FormulaEditor';
import { Formula } from './types/models';

export function App() {
  const [activeTab, setActiveTab] = useState<'formulas' | 'train' | 'stats' | 'settings'>('formulas');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('physics-app-theme');
      if (saved === 'dark' || saved === 'light') return saved;
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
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

  const applyTheme = useCallback((currentTheme: 'light' | 'dark') => {
    const isDark = currentTheme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light dark';
    document.getElementById('meta-color-scheme')?.setAttribute('content', isDark ? 'dark' : 'light dark');
    document.documentElement.style.backgroundColor = isDark ? '#0B1517' : '#F4F7F8';
    document.documentElement.style.color = isDark ? '#F8FAFC' : '#0F172A';
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', isDark ? '#0B1517' : '#F4F7F8');
    }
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

  const formulasCount = useLiveQuery(() => db.formulas.count(), []) ?? 0;
  const learnedCount = useLiveQuery(() => db.formulas.where('masteryCount').aboveOrEqual(2).count(), []) ?? 0;
  const totalAttempts = useLiveQuery(() => db.formulas.toArray().then(arr => arr.reduce((acc, f) => acc + (f.totalAttempts || 0), 0)), []) ?? 0;
  const correctAttempts = useLiveQuery(() => db.formulas.toArray().then(arr => arr.reduce((acc, f) => acc + (f.correctAttempts || 0), 0)), []) ?? 0;

  const toggleTheme = async () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(nextTheme);
    try {
      localStorage.setItem('physics-app-theme', nextTheme);
    } catch {}
    applyTheme(nextTheme);
    await db.settings.update('main', { theme: nextTheme });
  };

  const handleEditModeChange = (value: boolean) => {
    setIsCatalogEditMode(value);
    setSelectedFolderId(null);
  };

  const handleTabChange = (tab: 'formulas' | 'train' | 'stats' | 'settings') => {
    if (tab !== 'formulas') {
      handleEditModeChange(false);
      setNewFolderSignal(0);
    }
    setActiveTab(tab);
  };

  const showCatalogEditBar = activeTab === 'formulas' && isCatalogEditMode;

  return (
    <div className="h-dvh overflow-hidden bg-[#F4F7F8] dark:bg-[#0E1A1C] text-[#102A2E] dark:text-[#E6F4F5] flex flex-col max-w-md mx-auto relative shadow-2xl">
      <header className="bg-[#0E7490] dark:bg-[#0B1517] text-white px-4 py-3 rounded-b-2xl shadow-md flex items-center justify-between z-10">
        <div className="flex items-center space-x-2 min-w-0">
          <button onClick={() => handleTabChange('settings')} className="p-2 rounded-xl hover:bg-white/10 transition-colors shrink-0">
            <SettingsIcon className="w-6 h-6" />
          </button>
          <span className="font-semibold text-sm sm:text-base whitespace-nowrap truncate">Физика. Тренажёр</span>
        </div>
        <div className="text-xs bg-white/15 px-2.5 py-1 rounded-full font-medium whitespace-nowrap shrink-0 ml-2">
          База: {formulasCount} ф.
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto p-4 pb-6">
        {activeTab === 'formulas' && (
          <CatalogView
            isEditMode={isCatalogEditMode}
            onSetEditMode={handleEditModeChange}
            selectedFolderId={selectedFolderId}
            onSelectFolder={setSelectedFolderId}
            openNewFolderSignal={newFolderSignal}
            onEditFormula={formula => setFormulaEditor({ formula, folderId: formula.folderId })}
          />
        )}

        {activeTab === 'train' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold">Тренажёр формул</h2>
            <div className="bg-white dark:bg-[#162629] p-6 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] text-center space-y-4">
              <p className="text-sm text-[#4F6F75] dark:text-[#8FB3B8]">Выучено: {learnedCount} из {formulasCount}</p>
            </div>
          </div>
        )}

        {activeTab === 'stats' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold">Статистика</h2>
            <div className="bg-white dark:bg-[#162629] p-6 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42]">
              <p className="text-sm text-[#4F6F75] dark:text-[#8FB3B8]">Всего ответов: {totalAttempts} (Правильных: {correctAttempts})</p>
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold">Настройки</h2>
            <div className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] flex items-center justify-between">
              <span>Тёмная тема</span>
              <button onClick={toggleTheme} className="px-3 py-1 rounded-xl bg-[#0E7490] hover:bg-[#0891B2] text-white text-sm transition-colors">
                {theme === 'dark' ? 'Вкл' : 'Выкл'}
              </button>
            </div>
          </div>
        )}
      </main>

      {formulaEditor && <FormulaEditor formula={formulaEditor.formula} defaultFolderId={formulaEditor.folderId} onCancel={() => setFormulaEditor(null)} onSaved={() => setFormulaEditor(null)} />}

      <nav className="shrink-0 z-50 bg-white dark:bg-[#0B1517] border-t border-[#D8ECEE] dark:border-[#243D42] px-4 py-2 shadow-lg min-h-[64px] flex items-center">
        <div className="w-full max-w-md mx-auto">
        <div
          className={`w-full flex items-center justify-between px-2 transition-all duration-300 ease-in-out ${
            showCatalogEditBar
              ? 'opacity-0 translate-y-2 pointer-events-none absolute inset-x-4'
              : 'opacity-100 translate-y-0'
          }`}
        >
          <button
            onClick={() => handleTabChange('formulas')}
            className={`flex flex-col items-center ${activeTab === 'formulas' ? 'text-[#0E7490] dark:text-[#14B8A6]' : 'text-[#4F6F75]'}`}
          >
            <BookOpen className="w-6 h-6" />
            <span className="text-xs">Формулы</span>
          </button>
          <button
            onClick={() => handleTabChange('train')}
            className="bg-[#0E7490] hover:bg-[#0891B2] text-white p-3.5 rounded-full shadow-lg transform -translate-y-4 transition-colors"
          >
            <Play className="w-7 h-7 ml-0.5" />
          </button>
          <button
            onClick={() => handleTabChange('stats')}
            className={`flex flex-col items-center ${activeTab === 'stats' ? 'text-[#0E7490] dark:text-[#14B8A6]' : 'text-[#4F6F75]'}`}
          >
            <BarChart2 className="w-6 h-6" />
            <span className="text-xs">Статистика</span>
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


