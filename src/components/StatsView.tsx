import { useState } from 'react';
import { Formula, Folder } from '../types/models';
import { Folder as FolderIcon, ChevronDown, CheckCircle2, RotateCcw } from 'lucide-react';
import { db } from '../db/database';

interface StatsViewProps {
  formulas: Formula[];
  folders: Folder[];
  masteryTarget: number;
}

export function StatsView({ formulas, folders, masteryTarget }: StatsViewProps) {
  const [expandedFolderIds, setExpandedFolderIds] = useState<Record<string, boolean>>({});
  const [showResetModal, setShowResetModal] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const totalFormulas = formulas.length;
  const learnedFormulas = formulas.filter(f => (f.masteryCount || 0) >= masteryTarget);
  const learnedCount = learnedFormulas.length;
  const totalAnswers = formulas.reduce((acc, f) => acc + (f.totalAttempts || 0), 0);
  const totalCorrect = formulas.reduce((acc, f) => acc + (f.correctAttempts || 0), 0);
  const percentLearned = totalFormulas > 0 ? Math.round((learnedCount / totalFormulas) * 100) : 0;

  const size = 128;
  const strokeWidth = 12;
  const center = size / 2;
  const radius = center - strokeWidth / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percentLearned / 100) * circumference;

  const toggleFolder = (id: string) => setExpandedFolderIds(p => ({ ...p, [id]: !p[id] }));

  const handleResetConfirm = async () => {
    try {
      setIsResetting(true);
      await db.formulas.toCollection().modify((f) => { f.masteryCount = 0; f.totalAttempts = 0; f.correctAttempts = 0; });
      setShowResetModal(false);
    } finally {
      setIsResetting(false);
    }
  };

  const childrenByParentId = new Map<string, Folder[]>();
  const folderIds = new Set(folders.map(f => f.id));

  const sortedFolders = [...folders].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const f of sortedFolders) {
    const parentId = f.parentId ?? '';
    const list = childrenByParentId.get(parentId) || [];
    list.push(f);
    childrenByParentId.set(parentId, list);
  }

  const rootFolders = sortedFolders.filter(f => !f.parentId || !folderIds.has(f.parentId));

  const formulasByFolderId = new Map<string, Formula[]>();
  const unassignedFormulas: Formula[] = [];
  for (const f of formulas) {
    if (f.folderId && folderIds.has(f.folderId)) {
      const list = formulasByFolderId.get(f.folderId) || [];
      list.push(f);
      formulasByFolderId.set(f.folderId, list);
    } else {
      unassignedFormulas.push(f);
    }
  }

  const getFolderStats = (folderId: string, visited: Set<string> = new Set()): { total: number; learned: number; percent: number } => {
    if (visited.has(folderId)) {
      return { total: 0, learned: 0, percent: 0 };
    }
    visited.add(folderId);

    const direct = formulasByFolderId.get(folderId) || [];
    let total = direct.length;
    let learned = direct.filter(f => (f.masteryCount || 0) >= masteryTarget).length;

    const children = childrenByParentId.get(folderId) || [];
    for (const child of children) {
      const childStats = getFolderStats(child.id, visited);
      total += childStats.total;
      learned += childStats.learned;
    }

    const percent = total > 0 ? Math.round((learned / total) * 100) : 0;
    return { total, learned, percent };
  };

  const renderFolderNode = (folder: Folder, depth: number) => {
    const stats = getFolderStats(folder.id);
    const isExpanded = !!expandedFolderIds[folder.id];
    const childFolders = childrenByParentId.get(folder.id) || [];
    const directFormulas = formulasByFolderId.get(folder.id) || [];
    const hasContent = childFolders.length > 0 || directFormulas.length > 0;

    const isNested = depth > 0;

    return (
      <div 
        key={folder.id} 
        className={`bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] p-4 rounded-2xl shadow-sm space-y-3 ${
          isNested ? 'bg-[#F4FAFA]/70 dark:bg-[#0E1A1C]/35 my-2' : ''
        }`}
      >
        <div onClick={() => toggleFolder(folder.id)} className="flex items-center justify-between cursor-pointer select-none">
          <div className="flex items-center space-x-2.5 min-w-0">
            <FolderIcon className="w-5 h-5 text-[#0E7490] dark:text-[#14B8A6] shrink-0" />
            <span className="font-semibold text-sm sm:text-base text-[#102A2E] dark:text-[#E6F4F5] truncate">{folder.name}</span>
          </div>
          <span className="text-xs font-medium text-[#4F6F75] dark:text-[#8FB3B8] shrink-0 ml-2">{stats.learned}/{stats.total}</span>
        </div>
        <div className="flex items-center gap-3">
          <div onClick={() => toggleFolder(folder.id)} className="h-5 flex-1 rounded-full overflow-hidden relative bg-[#D8ECEE]/80 dark:bg-[#0E1A1C] cursor-pointer">
            <div className="absolute top-0 left-0 bottom-0 bg-[#0E7490]/30 dark:bg-[#14B8A6]/35 transition-all duration-500" style={{ width: `${stats.percent}%` }} />
            <div className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold text-[#102A2E] dark:text-[#E6F4F5]">{stats.percent}%</div>
          </div>
          <button onClick={() => toggleFolder(folder.id)} aria-label="Раскрыть" className="p-1 rounded-lg text-[#4F6F75] hover:text-[#0E7490] dark:hover:text-[#14B8A6] shrink-0">
            <ChevronDown className={`w-5 h-5 transition-transform duration-300 ease-out ${isExpanded ? 'rotate-180' : ''}`} />
          </button>
        </div>
        <div
          className={`grid ${!isExpanded ? 'pointer-events-none' : ''}`}
          style={{
            gridTemplateRows: isExpanded ? '1fr' : '0fr',
            opacity: isExpanded ? 1 : 0,
            transition: 'grid-template-rows 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out',
          }}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="border-t border-[#D8ECEE] dark:border-[#243D42] mt-3 pt-2.5 space-y-2">
              {!hasContent ? (
                <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8] text-center py-2">Раздел пуст</div>
              ) : (
                <>
                  {childFolders.map(child => renderFolderNode(child, depth + 1))}
                  {directFormulas.map(f => {
                    const m = f.masteryCount || 0;
                    const isL = m >= masteryTarget;
                    const att = f.totalAttempts || 0;
                    const cor = f.correctAttempts || 0;
                    return (
                      <div key={f.id} className="flex items-center justify-between gap-2 text-xs bg-[#EDF6F7]/60 dark:bg-[#0E1A1C]/40 border border-[#D8ECEE]/70 dark:border-[#243D42]/60 px-3 py-2 rounded-xl">
                        <span className="font-medium text-[#102A2E] dark:text-[#E6F4F5] truncate min-w-0 pr-2">{f.title}</span>
                        <div className="flex items-center space-x-2 shrink-0">
                          {att > 0 ? <span className="text-[#4F6F75] dark:text-[#8FB3B8]">{cor}/{att}</span> : <span className="text-[#4F6F75] dark:text-[#8FB3B8]">—</span>}
                          {isL ? (
                            <span className="inline-flex items-center gap-1 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded-md font-semibold"><CheckCircle2 className="w-3.5 h-3.5" />Выучено</span>
                          ) : (
                            <span className="bg-[#0E7490]/15 dark:bg-[#14B8A6]/15 text-[#0E7490] dark:text-[#14B8A6] px-2 py-0.5 rounded-md font-semibold">{m}/{masteryTarget}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const hasAttemptsOrLearned = totalAnswers > 0 || learnedCount > 0;

  return (
    <div className="w-full h-full overflow-y-auto px-4 pt-3 pb-6 space-y-3">
      <h2 className="text-xl font-bold text-[#102A2E] dark:text-[#E6F4F5] text-center">Статистика</h2>

      <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] p-5 rounded-2xl space-y-5 shadow-sm">
        <div className="flex flex-col items-center justify-center pt-2">
          <div className="relative w-32 h-32 flex items-center justify-center">
            <svg width={size} height={size} className="transform -rotate-90">
              <circle cx={center} cy={center} r={radius} stroke="currentColor" strokeWidth={strokeWidth} fill="transparent" className="text-[#D8ECEE] dark:text-[#243D42]" />
              <circle cx={center} cy={center} r={radius} stroke="currentColor" strokeWidth={strokeWidth} fill="transparent" strokeDasharray={circumference} strokeDashoffset={strokeDashoffset} strokeLinecap="round" className="text-[#0E7490] dark:text-[#14B8A6] transition-all duration-700 ease-out" />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-2xl font-bold text-[#102A2E] dark:text-[#E6F4F5]">{percentLearned}%</span>
              <span className="text-[11px] text-[#4F6F75] dark:text-[#8FB3B8]">освоено</span>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-xs uppercase tracking-wider text-[#4F6F75] dark:text-[#8FB3B8] font-semibold px-1">Разделы каталога</h3>
          {rootFolders.map(folder => renderFolderNode(folder, 0))}
        </div>


        <div className="space-y-2.5 pt-1 border-t border-[#D8ECEE] dark:border-[#243D42]">
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#4F6F75] dark:text-[#8FB3B8]">Выучено формул</span>
            <span className="font-semibold text-[#102A2E] dark:text-[#E6F4F5]">{learnedCount}/{totalFormulas}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#4F6F75] dark:text-[#8FB3B8]">Всего ответов</span>
            <span className="font-semibold text-[#102A2E] dark:text-[#E6F4F5]">{totalAnswers}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#4F6F75] dark:text-[#8FB3B8]">Всего верных</span>
            <span className="font-semibold text-[#102A2E] dark:text-[#E6F4F5]">{totalCorrect}</span>
          </div>
        </div>
      </div>
      {unassignedFormulas.length > 0 && (
        <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] p-4 rounded-2xl shadow-sm space-y-3">
          {(() => {
            const unTotal = unassignedFormulas.length;
            const unLearned = unassignedFormulas.filter(f => (f.masteryCount || 0) >= masteryTarget).length;
            const unPercent = unTotal > 0 ? Math.round((unLearned / unTotal) * 100) : 0;
            const isExpanded = !!expandedFolderIds['unassigned'];
            return (
              <>
                <div onClick={() => toggleFolder('unassigned')} className="flex items-center justify-between cursor-pointer select-none">
                  <div className="flex items-center space-x-2.5 min-w-0">
                    <FolderIcon className="w-5 h-5 text-[#0E7490] dark:text-[#14B8A6] shrink-0" />
                    <span className="font-semibold text-sm sm:text-base text-[#102A2E] dark:text-[#E6F4F5] truncate">Без раздела</span>
                  </div>
                  <span className="text-xs font-medium text-[#4F6F75] dark:text-[#8FB3B8] shrink-0 ml-2">{unLearned}/{unTotal}</span>
                </div>
                <div className="flex items-center gap-3">
                  <div onClick={() => toggleFolder('unassigned')} className="h-5 flex-1 rounded-full overflow-hidden relative bg-[#D8ECEE]/80 dark:bg-[#0E1A1C] cursor-pointer">
                    <div className="absolute top-0 left-0 bottom-0 bg-[#0E7490]/30 dark:bg-[#14B8A6]/35 transition-all duration-500" style={{ width: `${unPercent}%` }} />
                    <div className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold text-[#102A2E] dark:text-[#E6F4F5]">{unPercent}%</div>
                  </div>
                  <button onClick={() => toggleFolder('unassigned')} aria-label="Раскрыть" className="p-1 rounded-lg text-[#4F6F75] hover:text-[#0E7490] dark:hover:text-[#14B8A6] shrink-0">
                    <ChevronDown className={`w-5 h-5 transition-transform duration-300 ease-out ${isExpanded ? 'rotate-180' : ''}`} />
                  </button>
                </div>
                <div
                  className={`grid ${!isExpanded ? 'pointer-events-none' : ''}`}
                  style={{
                    gridTemplateRows: isExpanded ? '1fr' : '0fr',
                    opacity: isExpanded ? 1 : 0,
                    transition: 'grid-template-rows 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out',
                  }}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div className="border-t border-[#D8ECEE] dark:border-[#243D42] mt-3 pt-2.5 space-y-1.5">
                    {unassignedFormulas.map(f => {
                      const m = f.masteryCount || 0;
                      const isL = m >= masteryTarget;
                      const att = f.totalAttempts || 0;
                      const cor = f.correctAttempts || 0;
                      return (
                        <div key={f.id} className="flex items-center justify-between gap-2 text-xs bg-[#EDF6F7]/60 dark:bg-[#0E1A1C]/40 border border-[#D8ECEE]/70 dark:border-[#243D42]/60 px-3 py-2 rounded-xl">
                          <span className="font-medium text-[#102A2E] dark:text-[#E6F4F5] truncate min-w-0 pr-2">{f.title}</span>
                          <div className="flex items-center space-x-2 shrink-0">
                            {att > 0 ? <span className="text-[#4F6F75] dark:text-[#8FB3B8]">{cor}/{att}</span> : <span className="text-[#4F6F75] dark:text-[#8FB3B8]">—</span>}
                            {isL ? (
                              <span className="inline-flex items-center gap-1 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded-md font-semibold"><CheckCircle2 className="w-3.5 h-3.5" />Выучено</span>
                            ) : (
                              <span className="bg-[#0E7490]/15 dark:bg-[#14B8A6]/15 text-[#0E7490] dark:text-[#14B8A6] px-2 py-0.5 rounded-md font-semibold">{m}/{masteryTarget}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    </div>
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {hasAttemptsOrLearned && (
        <div className="pt-2">
          <button type="button" onClick={() => setShowResetModal(true)} className="w-full py-3 px-4 rounded-xl border border-red-500/30 bg-transparent hover:bg-red-500/10 text-red-600 dark:text-red-400 font-medium text-sm transition-colors flex items-center justify-center gap-2 shadow-sm">
            <RotateCcw className="w-4 h-4" />
            <span>Сбросить статистику</span>
          </button>
        </div>
      )}

      {showResetModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm animate-modal-backdrop flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] rounded-2xl p-6 max-w-sm w-full shadow-2xl space-y-4 animate-modal-panel">
            <h3 className="text-lg font-bold text-[#102A2E] dark:text-[#E6F4F5] text-center">Сбросить статистику?</h3>
            <p className="text-sm text-[#4F6F75] dark:text-[#8FB3B8] text-center">Все счётчики ответов и прогресс изучения формул будут обнулены. Сами формулы останутся на месте.</p>
            <div className="flex flex-col gap-2.5 pt-2">
              <button type="button" disabled={isResetting} onClick={handleResetConfirm} className="w-full bg-red-600 hover:bg-red-700 text-white py-2.5 px-4 rounded-xl font-medium text-sm transition-colors shadow-md disabled:opacity-50">
                {isResetting ? 'Сброс...' : 'Сбросить'}
              </button>
              <button type="button" disabled={isResetting} onClick={() => setShowResetModal(false)} className="w-full py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#2C484E] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium transition-colors hover:bg-[#EDF6F7] dark:hover:bg-[#1B2E32]">
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default StatsView;

