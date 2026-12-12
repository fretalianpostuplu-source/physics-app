import { useState, useEffect, useRef } from 'react';
import { Folder as FolderModel, Formula } from '../types/models';
import { db } from '../db/database';
import { useLiveQuery } from 'dexie-react-hooks';
import { MathRenderer, UnitRenderer } from './MathRenderer';
import {
  Folder as FolderIcon,
  Trash2,
  Pencil,
  ChevronDown,
  CheckSquare,
  Square,
  BookOpen,
} from 'lucide-react';

interface CatalogViewProps {
  isEditMode: boolean;
  onSetEditMode: (value: boolean) => void;
  selectedFolderId: string | null;
  onSelectFolder: (folderId: string | null) => void;
  openNewFolderSignal: number;
}

export function CatalogView({ isEditMode, onSetEditMode, selectedFolderId, onSelectFolder, openNewFolderSignal }: CatalogViewProps) {
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [expandedFormulas, setExpandedFormulas] = useState<Record<string, boolean>>({});

  const [showNewFolderModal, setShowNewFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const [editingFolder, setEditingFolder] = useState<FolderModel | null>(null);
  const [editFolderName, setEditFolderName] = useState('');

  const [editingFormula, setEditingFormula] = useState<Formula | null>(null);
  const [editFormulaTitle, setEditFormulaTitle] = useState('');

  const folders = useLiveQuery(() => db.folders.orderBy('order').toArray(), []) ?? [];
  const formulas = useLiveQuery(() => db.formulas.toArray(), []) ?? [];

  const lastSignalRef = useRef(openNewFolderSignal);

  useEffect(() => {
    if (openNewFolderSignal !== lastSignalRef.current) {
      lastSignalRef.current = openNewFolderSignal;
      setShowNewFolderModal(true);
    }
  }, [openNewFolderSignal]);

  const rootFolders = folders.filter(f => f.parentId === null);
  const rootFormulas = formulas.filter(f => f.folderId === null);

  const getRecursiveFolderIds = (folderId: string): string[] => {
    const result = [folderId];
    const subFolders = folders.filter(f => f.parentId === folderId);
    for (const sub of subFolders) {
      result.push(...getRecursiveFolderIds(sub.id));
    }
    return result;
  };

  const getRecursiveFormulas = (folderId: string): Formula[] => {
    const directFormulas = formulas.filter(f => f.folderId === folderId);
    const subFolders = folders.filter(f => f.parentId === folderId);
    let all = [...directFormulas];
    for (const sub of subFolders) {
      all = [...all, ...getRecursiveFormulas(sub.id)];
    }
    return all;
  };

  const getFolderCheckboxState = (folderId: string): 'enabled' | 'none' => {
    const enabledCount = getRecursiveFormulas(folderId).filter(f => f.enabled).length;
    return enabledCount > 0 ? 'enabled' : 'none';
  };

  const toggleFolderExpanded = (folder: FolderModel) => {
    setExpandedFolders(prev => {
      const nextOpen = !prev[folder.id];
      return { ...prev, [folder.id]: nextOpen };
    });
  };

  const toggleFolderEnabled = async (folderId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const currentState = getFolderCheckboxState(folderId);
    const targetState = currentState === 'none';
    const recFormulas = getRecursiveFormulas(folderId);
    if (recFormulas.length === 0) return;

    await db.transaction('rw', db.formulas, async () => {
      for (const form of recFormulas) {
        await db.formulas.where('id').equals(form.id).modify(f => {
          f.enabled = targetState;
        });
      }
    });
  };

  const toggleFormulaEnabled = async (
    formulaId: string,
    currentEnabled: boolean,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    const nextEnabled = !currentEnabled;
    await db.formulas.where('id').equals(formulaId).modify(f => {
      f.enabled = nextEnabled;
    });
  };

  const toggleFormulaExpanded = (formulaId: string) => {
    setExpandedFormulas(prev => {
      const nextOpen = !prev[formulaId];
      return { ...prev, [formulaId]: nextOpen };
    });
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const newId = 'folder_' + Date.now();
    const maxOrder = folders.length > 0 ? Math.max(...folders.map(f => f.order || 0)) : 0;

    await db.folders.add({
      id: newId,
      parentId: selectedFolderId,
      name: newFolderName.trim(),
      icon: 'folder',
      order: maxOrder + 1
    });

    if (selectedFolderId) {
      setExpandedFolders(prev => ({ ...prev, [selectedFolderId]: true }));
    }

    setNewFolderName('');
    setShowNewFolderModal(false);
  };

  const handleDeleteFolder = async (folderId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Удалить папку и все её подпапки и формулы?')) return;

    const recFolders = getRecursiveFolderIds(folderId);

    await db.transaction('rw', db.folders, db.formulas, async () => {
      for (const fId of recFolders) {
        await db.formulas.where('folderId').equals(fId).delete();
        await db.folders.delete(fId);
      }
    });
  };

  const handleUpdateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFolder || !editFolderName.trim()) return;
    await db.folders.update(editingFolder.id, { name: editFolderName.trim() });
    setEditingFolder(null);
    setEditFolderName('');
  };

  const handleUpdateFormula = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFormula || !editFormulaTitle.trim()) return;
    const nextTitle = editFormulaTitle.trim();
    await db.formulas.where('id').equals(editingFormula.id).modify(f => {
      f.title = nextTitle;
    });
    setEditingFormula(null);
    setEditFormulaTitle('');
  };

  const handleDeleteFormula = async (formulaId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Удалить эту формулу?')) return;
    await db.formulas.delete(formulaId);
  };

  const renderFormula = (formula: Formula) => {
    const isExpanded = !!expandedFormulas[formula.id];
    return (
      <div key={formula.id} className={`bg-white dark:bg-[#1B2B2E] p-4 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] space-y-3 shadow-sm ${formula.enabled ? '' : 'opacity-50'}`}>
        <div className="flex items-start justify-between">
          <div className="flex items-center space-x-3 min-w-0">
            <button onClick={e => toggleFormulaEnabled(formula.id, formula.enabled, e)} className="text-[#0E7490] dark:text-[#14B8A6] mt-0.5 shrink-0">
              {formula.enabled ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5 text-[#4F6F75]" />}
            </button>
            <h4 className={`min-w-0 break-words leading-snug font-semibold text-sm sm:text-base ${formula.enabled ? '' : 'line-through'}`}>{formula.title}</h4>
          </div>
          {isEditMode && <div className="flex shrink-0">
            <button onClick={() => { setEditingFormula(formula); setEditFormulaTitle(formula.title); }} className="p-1.5 rounded-lg text-[#0E7490]" aria-label="Переименовать формулу"><Pencil className="w-4 h-4" /></button>
            <button onClick={e => handleDeleteFormula(formula.id, e)} className="p-1.5 rounded-lg text-red-500" aria-label="Удалить формулу"><Trash2 className="w-4 h-4" /></button>
          </div>}
        </div>
        <div className="bg-[#EDF6F7] dark:bg-[#19282B] p-3 rounded-xl overflow-x-auto text-center flex items-center justify-center space-x-2">
          <MathRenderer nodes={formula.lhs} /><span className="font-sans px-1">=</span>
          {formula.rhsParts.map((part, idx) => <div key={idx} className="flex items-center space-x-2">{idx > 0 && <span className="px-1">=</span>}<MathRenderer nodes={part} /></div>)}
        </div>
        {formula.variables.length > 0 && <div>
          <button onClick={() => toggleFormulaExpanded(formula.id)} className="flex items-center justify-between w-full text-xs text-[#4F6F75] hover:text-[#0E7490] pt-1">
            <span>Величины</span><ChevronDown className={`w-4 h-4 transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`} />
          </button>
          <div className="grid" style={{ gridTemplateRows: isExpanded ? '1fr' : '0fr', opacity: isExpanded ? 1 : 0, transition: 'grid-template-rows 280ms cubic-bezier(0.4, 0, 0.2, 1), opacity 220ms ease' }}>
            <div className={`min-h-0 overflow-hidden ${!isExpanded ? 'pointer-events-none' : ''}`}>
              <div className="mt-2 space-y-1.5 pt-2 border-t border-[#D8ECEE] dark:border-[#243D42]">
                {formula.variables.map((variable, index) => <div key={index} className="flex items-start justify-between gap-2 text-xs bg-[#EDF6F7]/50 dark:bg-[#1B2B2E]/70 px-2.5 py-1.5 rounded-lg">
                  <div className="flex min-w-0 items-baseline space-x-2 leading-snug"><MathRenderer nodes={[variable.node]} className="text-sm leading-snug text-slate-900 dark:text-slate-100" /><span className="min-w-0 text-slate-900 dark:text-slate-100 leading-snug">— {variable.description}</span></div>
                  <UnitRenderer unit={variable.unit} className="self-center shrink-0 bg-white dark:bg-[#1B2B2E] px-1.5 py-0.5 rounded text-slate-900 dark:text-slate-100 border border-[#D8ECEE] dark:border-[#243D42]" />
                </div>)}
              </div>
            </div>
          </div>
        </div>}
      </div>
    );
  };

  const renderFolder = (folder: FolderModel, depth = 0): React.ReactNode => {
    const isExpanded = !!expandedFolders[folder.id];
    const childFolders = folders.filter(item => item.parentId === folder.id);
    const childFormulas = formulas.filter(item => item.folderId === folder.id);
    const checkboxState = getFolderCheckboxState(folder.id);
    const isSelected = selectedFolderId === folder.id;
    const containerStyle = isEditMode
      ? isSelected
        ? 'border-[#0E7490] dark:border-[#14B8A6] bg-[#0E7490]/25 dark:bg-[#14B8A6]/25 shadow-md shadow-[#0E7490]/20 dark:shadow-[#14B8A6]/20'
        : 'border-slate-300/70 dark:border-slate-600/70 bg-slate-200/50 dark:bg-slate-700/40 text-slate-500 dark:text-slate-400'
      : depth === 0
        ? 'border-[#D8ECEE] dark:border-[#243D42] bg-white dark:bg-[#162629] shadow-sm'
        : 'border-indigo-300/40 dark:border-indigo-300/20 bg-indigo-500/10 dark:bg-indigo-400/10';
    return (
      <div key={folder.id} className={`overflow-hidden rounded-2xl ${isEditMode && isSelected ? 'border-2' : 'border'} ${containerStyle}`} style={{ marginLeft: `${Math.min(depth, 4) * 12}px` }}>
        <div className={`flex items-center gap-2 p-3 ${!isEditMode && checkboxState === 'none' ? 'opacity-50' : ''}`}>
          {!isEditMode && <button onClick={e => toggleFolderEnabled(folder.id, e)} className="shrink-0 text-indigo-700 dark:text-indigo-300" aria-label="Переключить формулы раздела">
            {checkboxState === 'enabled' ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5" />}
          </button>}
          <button
            onClick={() => isEditMode ? onSelectFolder(isSelected ? null : folder.id) : toggleFolderExpanded(folder)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <FolderIcon className={`w-5 h-5 shrink-0 ${isEditMode ? (isSelected ? 'text-[#0E7490] dark:text-[#14B8A6]' : 'text-slate-500 dark:text-slate-400') : 'text-indigo-700 dark:text-indigo-300'}`} />
            <span className={`min-w-0 whitespace-nowrap font-medium ${checkboxState === 'none' ? 'line-through' : ''} ${isEditMode ? (isSelected ? 'text-slate-950 dark:text-white opacity-100' : 'text-slate-500 dark:text-slate-400') : ''}`}>{folder.name}</span>
          </button>
          <button onClick={e => { e.stopPropagation(); toggleFolderExpanded(folder); }} className={`shrink-0 p-1 ${isEditMode ? (isSelected ? 'text-slate-950 dark:text-white opacity-100' : 'text-slate-500 dark:text-slate-400') : ''}`} aria-label={isExpanded ? 'Свернуть раздел' : 'Раскрыть раздел'}>
            <ChevronDown className={`h-5 w-5 transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`} />
          </button>
          {isEditMode && <div className="flex shrink-0">
            <button onClick={() => { setEditingFolder(folder); setEditFolderName(folder.name); }} className="p-1.5 text-indigo-700 dark:text-indigo-300" aria-label="Переименовать раздел"><Pencil className="w-4 h-4" /></button>
            <button onClick={e => handleDeleteFolder(folder.id, e)} className="p-1.5 text-red-500" aria-label="Удалить раздел"><Trash2 className="w-4 h-4" /></button>
          </div>}
        </div>
        <div className="grid" style={{ gridTemplateRows: isExpanded ? '1fr' : '0fr', opacity: isExpanded ? 1 : 0, transition: 'grid-template-rows 280ms cubic-bezier(0.4, 0, 0.2, 1), opacity 220ms ease' }}>
          <div className={`min-h-0 overflow-hidden ${!isExpanded ? 'pointer-events-none' : ''}`}>
            <div className="space-y-2 p-2">
              {childFolders.map(child => renderFolder(child, depth + 1))}
              {childFormulas.length > 0 && <div className="space-y-2">
                <h3 className="px-1 text-xs font-semibold uppercase tracking-wider text-[#4F6F75]">Формулы</h3>
                {childFormulas.map(renderFormula)}
              </div>}
            </div>
          </div>
        </div>
      </div>
    );
  };

    return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="min-w-0 whitespace-nowrap text-lg font-bold sm:text-xl">Каталог формул</h2>
        {!isEditMode && <button
          onClick={() => onSetEditMode(true)}
          className="shrink-0 rounded-xl p-2 text-[#0E7490] transition-colors hover:bg-[#0E7490]/10 dark:text-[#14B8A6]"
          aria-label="Редактировать каталог"
        >
          <Pencil className="h-5 w-5" />
        </button>}
      </div>



      <div className="space-y-2">
        <h3 className="text-xs uppercase tracking-wider text-[#4F6F75] font-semibold px-1">Разделы</h3>
        <div className="space-y-2">{rootFolders.map(folder => renderFolder(folder))}</div>
      </div>

      <div className="space-y-2">
        {rootFormulas.length > 0 && <>
          <h3 className="text-xs uppercase tracking-wider text-[#4F6F75] font-semibold px-1">Формулы</h3>
          <div className="space-y-3">{rootFormulas.map(renderFormula)}</div>
        </>}
        {rootFormulas.length === 0 && rootFolders.length === 0 && (
          <div className="bg-white dark:bg-[#162629] p-8 rounded-2xl border border-[#D8ECEE] dark:border-[#243D42] text-center space-y-2">
            <BookOpen className="w-10 h-10 mx-auto text-[#4F6F75] opacity-50" />
            <p className="text-sm text-[#4F6F75]">В каталоге пока нет разделов и формул.</p>
          </div>
        )}
      </div>

      {showNewFolderModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-[#162629] p-6 rounded-2xl w-full max-w-sm space-y-4 border border-[#D8ECEE] dark:border-[#243D42] shadow-2xl">
            <h3 className="text-lg font-bold">Новый раздел</h3>
            <form onSubmit={handleCreateFolder} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs text-[#4F6F75] dark:text-[#8FB3B8] block">
                  {selectedFolderId
                    ? `Внутри: ${folders.find(folder => folder.id === selectedFolderId)?.name ?? 'раздел'}`
                    : 'В корне'}
                </label>
              </div>
              <input
                type="text"
                placeholder="Название раздела..."
                value={newFolderName}
                onChange={e => setNewFolderName(e.target.value)}
                autoFocus
                className="w-full px-3 py-2 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] bg-[#EDF6F7] dark:bg-[#0E1A1C] text-sm focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              />
              <div className="flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowNewFolderModal(false);
                    setNewFolderName('');
                  }}
                  className="px-4 py-2 rounded-xl text-sm text-[#4F6F75] dark:text-[#8FB3B8]"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-sm bg-[#0E7490] text-white font-medium"
                >
                  Создать
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingFolder && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-[#162629] p-6 rounded-2xl w-full max-w-sm space-y-4 border border-[#D8ECEE] dark:border-[#243D42] shadow-2xl">
            <h3 className="text-lg font-bold">Переименовать раздел</h3>
            <form onSubmit={handleUpdateFolder} className="space-y-4">
              <input
                type="text"
                value={editFolderName}
                onChange={e => setEditFolderName(e.target.value)}
                autoFocus
                className="w-full px-3 py-2 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] bg-[#EDF6F7] dark:bg-[#0E1A1C] text-sm focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              />
              <div className="flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingFolder(null);
                    setEditFolderName('');
                  }}
                  className="px-4 py-2 rounded-xl text-sm text-[#4F6F75] dark:text-[#8FB3B8]"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-sm bg-[#0E7490] text-white font-medium"
                >
                  Сохранить
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingFormula && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-[#162629] p-6 rounded-2xl w-full max-w-sm space-y-4 border border-[#D8ECEE] dark:border-[#243D42] shadow-2xl">
            <h3 className="text-lg font-bold">Переименовать формулу</h3>
            <form onSubmit={handleUpdateFormula} className="space-y-4">
              <input
                type="text"
                value={editFormulaTitle}
                onChange={e => setEditFormulaTitle(e.target.value)}
                autoFocus
                className="w-full px-3 py-2 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] bg-[#EDF6F7] dark:bg-[#0E1A1C] text-sm focus:outline-none focus:ring-2 focus:ring-[#0E7490]"
              />
              <div className="flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingFormula(null);
                    setEditFormulaTitle('');
                  }}
                  className="px-4 py-2 rounded-xl text-sm text-[#4F6F75] dark:text-[#8FB3B8]"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-sm bg-[#0E7490] text-white font-medium"
                >
                  Сохранить
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

