import { useState, useEffect } from 'react';
import { BookOpen, Play, BarChart2, Settings as SettingsIcon, ChevronRight, Folder, Plus } from 'lucide-react';
import { db, initializeDatabase } from './db/database';
import { useLiveQuery } from 'dexie-react-hooks';

export function App() {
  const [activeTab, setActiveTab] = useState<'formulas' | 'train' | 'stats' | 'settings'>('formulas');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    initializeDatabase().then(() => {
      db.settings.get('main').then(s => {
        if (s) {
          setTheme(s.theme);
          if (s.theme === 'dark') {
            document.documentElement.classList.add('dark');
          } else {
            document.documentElement.classList.remove('dark');
          }
        }
      });
    });
  }, []);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const formulasCount = useLiveQuery(() => db.formulas.count(), []) ?? 0;
  const foldersCount = useLiveQuery(() => db.folders.count(), []) ?? 0;
  const learnedCount = useLiveQuery(() => db.formulas.where('masteryCount').aboveOrEqual(2).count(), []) ?? 0;
  const totalAttempts = useLiveQuery(() => db.formulas.toArray().then(arr => arr.reduce((acc, f) => acc + (f.totalAttempts || 0), 0)), []) ?? 0;
  const correctAttempts = useLiveQuery(() => db.formulas.toArray().then(arr => arr.reduce((acc, f) => acc + (f.correctAttempts || 0), 0)), []) ?? 0;

  const toggleTheme = async () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(nextTheme);
    if (nextTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    await db.settings.update('main', { theme: nextTheme });
  };

  return (
    <div className="min-h-screen bg-[#EDF6F7] dark:bg-[#0E1A1C] text-[#102A2E] dark:text-[#E6F4F5] flex flex-col max-w-md mx-auto relative shadow-2xl">
      <header className="bg-[#0E7490] dark:bg-[#0B1517] text-white px-4 py-3 rounded-b-2xl shadow-md flex items-center justify-between z-10">
        <div className="flex items-center space-x-2 min-w-0">
          <button onClick={() => setActiveTab('settings')} className="p-2 rounded-xl hover:bg-white/10 transition-colors shrink-0">
            <SettingsIcon className="w-6 h-6" />
          </button>
          <span className="font-semibold text-sm sm:text-base whitespace-nowrap truncate">Физика. Тренажёр</span>
        </div>
        <div className="text-xs bg-white/15 px-2.5 py-1 rounded-full font-medium whitespace-nowrap shrink-0 ml-2">
          База: {formulasCount} ф.
        </div>
      </header>

      <main className="flex-1 p-4 pb-24 overflow-y-auto">
        {activeTab === 'formulas' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Каталог формул</h2>
              <button className="bg-[#0E7490] hover:bg-[#0891B2] text-white px-3 py-1.5 rounded-xl text-sm font-medium flex items-center space-x-1 transition-colors">
                <Plus className="w-4 h-4" />
                <span>Добавить</span>
              </button>
            </div>
            <div className="bg-white dark:bg-[#162629] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] space-y-2">
              <p className="text-sm text-[#4F6F75] dark:text-[#8FB3B8]">Разделов в базе: {foldersCount}</p>
              <div className="flex items-center justify-between p-3 rounded-xl bg-[#EDF6F7] dark:bg-[#0E1A1C]">
                <div className="flex items-center space-x-3">
                  <Folder className="w-5 h-5 text-[#0E7490] dark:text-[#14B8A6]" />
                  <span className="font-medium">Механика</span>
                </div>
                <ChevronRight className="w-5 h-5 text-[#4F6F75]" />
              </div>
            </div>
          </div>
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

      <nav className="absolute bottom-0 left-0 right-0 bg-white dark:bg-[#0B1517] border-t border-[#D8ECEE] dark:border-[#243D42] px-6 py-2 flex items-center justify-between shadow-lg">
        <button onClick={() => setActiveTab('formulas')} className={`flex flex-col items-center ${activeTab === 'formulas' ? 'text-[#0E7490] dark:text-[#14B8A6]' : 'text-[#4F6F75]'}`}>
          <BookOpen className="w-6 h-6" />
          <span className="text-xs">Формулы</span>
        </button>
        <button onClick={() => setActiveTab('train')} className="bg-[#0E7490] hover:bg-[#0891B2] text-white p-3.5 rounded-full shadow-lg transform -translate-y-4 transition-colors">
          <Play className="w-7 h-7 ml-0.5" />
        </button>
        <button onClick={() => setActiveTab('stats')} className={`flex flex-col items-center ${activeTab === 'stats' ? 'text-[#0E7490] dark:text-[#14B8A6]' : 'text-[#4F6F75]'}`}>
          <BarChart2 className="w-6 h-6" />
          <span className="text-xs">Статистика</span>
        </button>
      </nav>
    </div>
  );
}

export default App;


