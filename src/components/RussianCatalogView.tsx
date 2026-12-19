import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Folder, Check, Minus, Star } from 'lucide-react';
import { TASK4_CARDS } from '../data/russian/task4';
import { TASK5_CARDS } from '../data/russian/task5';
import { TASK9_CARDS } from '../data/russian/task9';
import { TASK10_CARDS } from '../data/russian/task10';
import { TASK15_CARDS } from '../data/russian/task15';
import {
  ALL_RUSSIAN_CATEGORIES,
  ALL_STRESS_CATEGORIES,
  ALL_TASK5_CATEGORIES,
  ALL_TASK9_CATEGORIES,
  ALL_TASK10_CATEGORIES,
  ALL_TASK15_CATEGORIES,
  type RussianCard,
  type RussianCategory,
  loadEnabledCategories,
  saveEnabledCategories,
  loadEnabledFavoriteCategories,
  saveEnabledFavoriteCategories,
  loadRussianFavorites,
  toggleRussianFavorite,
  loadRussianFavoritesOnly,
  saveRussianFavoritesOnly,
  loadRussianStats,
} from '../utils/russianStorage';

interface TaskFolderDef {
  id: string;
  title: string;
  subtitle: string;
  categories: RussianCategory[];
  cards: RussianCard[];
}

const TASK_FOLDERS: TaskFolderDef[] = [
  {
    id: 'task4',
    title: 'Задание № 4',
    subtitle: 'Ударения',
    categories: ALL_STRESS_CATEGORIES,
    cards: TASK4_CARDS,
  },
  {
    id: 'task5',
    title: 'Задание № 5',
    subtitle: 'Паронимы',
    categories: ALL_TASK5_CATEGORIES,
    cards: TASK5_CARDS,
  },
  {
    id: 'task9',
    title: 'Задание № 9',
    subtitle: 'Правописание корней',
    categories: ALL_TASK9_CATEGORIES,
    cards: TASK9_CARDS,
  },
  {
    id: 'task10',
    title: 'Задание № 10',
    subtitle: 'Правописание приставок',
    categories: ALL_TASK10_CATEGORIES,
    cards: TASK10_CARDS,
  },
  {
    id: 'task15',
    title: 'Задание № 15',
    subtitle: 'Н и НН в суффиксах',
    categories: ALL_TASK15_CATEGORIES,
    cards: TASK15_CARDS,
  },
];

function CatalogCheckbox({
  checked,
  indeterminate = false,
  disabled = false,
  label,
  onToggle,
}: {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  label: string;
  onToggle: () => void;
}) {
  const skipNextClickRef = useRef(false);
  const isActive = checked || indeterminate;

  return (
    <button
      type="button"
      role="checkbox"
      disabled={disabled}
      aria-checked={checked ? true : indeterminate ? 'mixed' : false}
      aria-label={label}
      onPointerDown={(e) => {
        if (disabled) return;
        if (e.pointerType === 'mouse' && e.button === 0) {
          e.preventDefault();
          skipNextClickRef.current = true;
          onToggle();
        } else {
          skipNextClickRef.current = false;
        }
      }}
      onClick={(e) => {
        if (disabled) return;
        if (e.detail !== 0 && skipNextClickRef.current) {
          skipNextClickRef.current = false;
          return;
        }
        skipNextClickRef.current = false;
        onToggle();
      }}
      className={`p-2 -m-2 flex items-center justify-center shrink-0 select-none touch-manipulation focus:outline-none ${
        disabled ? 'cursor-default opacity-45' : 'cursor-pointer'
      }`}
    >
      <span
        className={`w-5 h-5 rounded-md border flex items-center justify-center pointer-events-none ${
          isActive && !disabled
            ? 'bg-[#0E7490] dark:bg-[#14B8A6] border-[#0E7490] dark:border-[#14B8A6] text-white dark:text-[#0B1517]'
            : 'border-[#89B0B7] dark:border-[#3A5D64] bg-transparent'
        }`}
      >
        {checked && !disabled && <Check className="w-3.5 h-3.5 stroke-[3] pointer-events-none" />}
        {indeterminate && !disabled && (
          <Minus className="w-3.5 h-3.5 stroke-[3] pointer-events-none" />
        )}
      </span>
    </button>
  );
}

export function RussianCatalogView() {
  const [enabledCategories, setEnabledCategories] = useState<RussianCategory[]>(() =>
    loadEnabledCategories()
  );
  const [enabledFavCategories, setEnabledFavCategories] = useState<RussianCategory[]>(() =>
    loadEnabledFavoriteCategories()
  );
  const [favorites, setFavorites] = useState<string[]>(() => loadRussianFavorites());
  const [favoritesOnly, setFavoritesOnly] = useState<boolean>(() =>
    loadRussianFavoritesOnly()
  );
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({});
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const stats = useMemo(() => loadRussianStats(), []);

  useEffect(() => {
    saveEnabledCategories(enabledCategories);
  }, [enabledCategories]);

  useEffect(() => {
    saveEnabledFavoriteCategories(enabledFavCategories);
  }, [enabledFavCategories]);

  useEffect(() => {
    saveRussianFavoritesOnly(favoritesOnly);
  }, [favoritesOnly]);

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  const activeEnabledCategories = favoritesOnly ? enabledFavCategories : enabledCategories;
  const setActiveEnabledCategories = favoritesOnly
    ? setEnabledFavCategories
    : setEnabledCategories;

  const cardsByCategory = useMemo(() => {
    const map = new Map<RussianCategory, RussianCard[]>();
    for (const folder of TASK_FOLDERS) {
      for (const cat of folder.categories) {
        map.set(cat, []);
      }
      for (const card of folder.cards) {
        if (!favoritesOnly || favoriteSet.has(card.id)) {
          map.get(card.category)?.push(card);
        }
      }
    }
    return map;
  }, [favoritesOnly, favoriteSet]);

  const selectedFavoritesCount = useMemo(() => {
    if (!favoritesOnly) return 0;
    const enabledSet = new Set(enabledFavCategories);
    let count = 0;
    for (const [cat, list] of cardsByCategory.entries()) {
      if (enabledSet.has(cat)) {
        count += list.length;
      }
    }
    return count;
  }, [favoritesOnly, enabledFavCategories, cardsByCategory]);

  const toggleFolderAll = (categories: RussianCategory[]) => {
    setActiveEnabledCategories((prev) => {
      const relevant = favoritesOnly
        ? categories.filter((c) => (cardsByCategory.get(c)?.length ?? 0) > 0)
        : categories;
      if (relevant.length === 0) return prev;
      const allSelected = relevant.every((c) => prev.includes(c));
      const catSet = new Set(categories);
      return allSelected
        ? prev.filter((c) => !catSet.has(c))
        : [...prev, ...categories.filter((c) => !prev.includes(c))];
    });
  };

  const toggleCategoryEnabled = (category: RussianCategory) => {
    setActiveEnabledCategories((prev) =>
      prev.includes(category) ? prev.filter((c) => c !== category) : [...prev, category]
    );
  };

  const handleSelectAllFavoriteSections = () => {
    setEnabledFavCategories([...ALL_RUSSIAN_CATEGORIES]);
  };

  const handleToggleFavorite = (cardId: string) => {
    setFavorites(toggleRussianFavorite(cardId));
  };

  const toggleFolderOpen = (folderId: string) => {
    setOpenFolders((prev) => ({ ...prev, [folderId]: !prev[folderId] }));
  };

  const toggleCategoryExpanded = (category: RussianCategory) => {
    setExpandedCategories((prev) => ({ ...prev, [category]: !prev[category] }));
  };

  return (
    <div className="space-y-3 select-none">
      {/* Переключатель «Все слова / ★ Избранное» */}
      <div className="p-1 rounded-2xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] grid grid-cols-2 gap-1 shadow-sm">
        <button
          type="button"
          onClick={() => setFavoritesOnly(false)}
          className={`py-2 px-3 rounded-xl text-sm font-semibold transition-colors touch-manipulation ${
            !favoritesOnly
              ? 'bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] shadow-sm'
              : 'text-[#4F6F75] dark:text-[#8FB3B8] hover:text-[#102A2E] dark:hover:text-[#E6F4F5]'
          }`}
        >
          Все слова
        </button>
        <button
          type="button"
          onClick={() => setFavoritesOnly(true)}
          className={`py-2 px-3 rounded-xl text-sm font-semibold transition-colors touch-manipulation inline-flex items-center justify-center gap-1.5 ${
            favoritesOnly
              ? 'bg-[#0E7490] dark:bg-[#14B8A6] text-white dark:text-[#0B1517] shadow-sm'
              : 'text-[#4F6F75] dark:text-[#8FB3B8] hover:text-[#102A2E] dark:hover:text-[#E6F4F5]'
          }`}
        >
          <Star
            className={`w-4 h-4 shrink-0 ${
              favoritesOnly
                ? 'fill-current'
                : favorites.length > 0
                  ? 'text-amber-500 fill-amber-500 dark:text-amber-400 dark:fill-amber-400'
                  : ''
            }`}
          />
          <span>Избранное</span>
          {favorites.length > 0 && (
            <span
              className={`text-xs px-1.5 py-0.5 rounded-full leading-none ${
                favoritesOnly
                  ? 'bg-white/20 dark:bg-[#0B1517]/20'
                  : 'bg-[#F4F7F8] dark:bg-[#0E1A1C] text-[#4F6F75] dark:text-[#8FB3B8]'
              }`}
            >
              {favorites.length}
            </span>
          )}
        </button>
      </div>

      {/* Статус-строка внутри режима «Избранное» */}
      {favoritesOnly && favorites.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] p-5 text-center space-y-2 shadow-sm">
          <Star className="w-7 h-7 mx-auto text-[#89B0B7] dark:text-[#4B6F76]" />
          <div className="font-semibold text-sm text-[#102A2E] dark:text-[#E6F4F5]">
            В избранном пока пусто
          </div>
          <p className="text-xs leading-relaxed text-[#4F6F75] dark:text-[#8FB3B8]">
            Отмечайте сложные слова звёздочкой ★ прямо в тренировке, в словаре или в списке проблемных слов в статистике — они разложатся по своим разделам.
          </p>
        </div>
      ) : favoritesOnly ? (
        <div className="px-1 flex items-center justify-between gap-2 text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
          <span>
            Выбрано для тренировки: <strong className="text-[#102A2E] dark:text-[#E6F4F5]">{selectedFavoritesCount}</strong> из {favorites.length}
          </span>
          {selectedFavoritesCount < favorites.length && (
            <button
              type="button"
              onClick={handleSelectAllFavoriteSections}
              className="font-semibold text-[#0E7490] dark:text-[#14B8A6] hover:underline touch-manipulation"
            >
              Все разделы
            </button>
          )}
        </div>
      ) : null}

      {/* Список папок заданий */}
      {(!favoritesOnly || favorites.length > 0) &&
        TASK_FOLDERS.map((folder) => {
          const isFolderOpen = Boolean(openFolders[folder.id]);
          const folderVisibleCards = favoritesOnly
            ? folder.cards.filter((c) => favoriteSet.has(c.id))
            : folder.cards;
          const isFolderEmpty = favoritesOnly && folderVisibleCards.length === 0;

          const relevantCategories = favoritesOnly
            ? folder.categories.filter((c) => (cardsByCategory.get(c)?.length ?? 0) > 0)
            : folder.categories;
          const enabledInFolder = relevantCategories.filter((c) =>
            activeEnabledCategories.includes(c)
          );
          const allEnabled =
            relevantCategories.length > 0 &&
            enabledInFolder.length === relevantCategories.length;
          const someEnabled = enabledInFolder.length > 0 && !allEnabled;

          const enabledSet = new Set(enabledInFolder);
          const enabledWordCount = folderVisibleCards.filter((c) =>
            enabledSet.has(c.category)
          ).length;

          return (
            <div
              key={folder.id}
              className={`rounded-2xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] overflow-hidden shadow-sm transition-opacity ${
                isFolderEmpty ? 'opacity-50' : 'opacity-100'
              }`}
            >
              <div className="px-4 py-3.5 flex items-center gap-3 hover:bg-[#F4F7F8]/60 dark:hover:bg-[#1B2E32]/60 transition-colors">
                <CatalogCheckbox
                  checked={allEnabled}
                  indeterminate={someEnabled}
                  disabled={isFolderEmpty}
                  label={`Выбрать или снять все категории ${folder.title}`}
                  onToggle={() => toggleFolderAll(folder.categories)}
                />

                <button
                  type="button"
                  disabled={isFolderEmpty}
                  onClick={() => toggleFolderOpen(folder.id)}
                  className={`flex-1 flex items-center justify-between gap-3 min-w-0 text-left touch-manipulation ${
                    isFolderEmpty ? 'cursor-default' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#0E7490]/10 dark:bg-[#14B8A6]/15 text-[#0E7490] dark:text-[#14B8A6] flex items-center justify-center shrink-0">
                      <Folder className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-base text-[#102A2E] dark:text-[#E6F4F5] truncate">
                        {folder.title}
                      </div>
                      <div className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                        {isFolderEmpty
                          ? `${folder.subtitle} · нет избранных`
                          : `${folder.subtitle} · выбрано ${enabledWordCount} из ${folderVisibleCards.length}`}
                      </div>
                    </div>
                  </div>
                  {!isFolderEmpty && (
                    <ChevronDown
                      className={`w-5 h-5 text-[#4F6F75] dark:text-[#8FB3B8] shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isFolderOpen ? 'rotate-180' : 'rotate-0'
                      }`}
                    />
                  )}
                </button>
              </div>

              {!isFolderEmpty && (
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isFolderOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div className="border-t border-[#D8ECEE] dark:border-[#243D42] p-2.5 space-y-2 bg-[#F4F7F8]/50 dark:bg-[#0E1A1C]/40">
                      {folder.categories.map((category) => {
                        const cards = cardsByCategory.get(category) ?? [];
                        const isCatEmpty = favoritesOnly && cards.length === 0;
                        const isEnabled = activeEnabledCategories.includes(category);
                        const isOpen = !isCatEmpty && Boolean(expandedCategories[category]);

                        return (
                          <div
                            key={category}
                            className={`rounded-xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] overflow-hidden transition-opacity ${
                              isCatEmpty ? 'opacity-50' : 'opacity-100'
                            }`}
                          >
                            <div className="flex items-center gap-3 px-3 py-2.5">
                              <CatalogCheckbox
                                checked={isEnabled}
                                disabled={isCatEmpty}
                                label={`Включить категорию ${category}`}
                                onToggle={() => toggleCategoryEnabled(category)}
                              />

                              <button
                                type="button"
                                disabled={isCatEmpty}
                                onClick={() => toggleCategoryExpanded(category)}
                                className={`flex-1 flex items-center justify-between gap-2 min-w-0 text-left touch-manipulation ${
                                  isCatEmpty ? 'cursor-default' : ''
                                }`}
                              >
                                <span className="font-semibold text-sm text-[#102A2E] dark:text-[#E6F4F5] truncate">
                                  {category}
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-xs px-2 py-0.5 rounded-full bg-[#F4F7F8] dark:bg-[#0E1A1C] text-[#4F6F75] dark:text-[#8FB3B8] font-medium">
                                    {cards.length}
                                  </span>
                                  {!isCatEmpty && (
                                    <ChevronDown
                                      className={`w-4 h-4 text-[#4F6F75] dark:text-[#8FB3B8] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                        isOpen ? 'rotate-180' : 'rotate-0'
                                      }`}
                                    />
                                  )}
                                </div>
                              </button>
                            </div>

                            {!isCatEmpty && (
                              <div
                                className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                  isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                                }`}
                              >
                                <div className="min-h-0 overflow-hidden">
                                  {isOpen && (
                                    <div className="border-t border-[#D8ECEE] dark:border-[#243D42] divide-y divide-[#D8ECEE]/60 dark:divide-[#243D42]/60">
                                      {cards.map((card) => {
                                        const st = stats[card.id];
                                        const isFav = favoriteSet.has(card.id);
                                        const label =
                                          card.type === 'stress'
                                            ? card.raw
                                            : card.type === 'gap'
                                              ? card.displayWord
                                              : card.displayLabel;
                                        const hint =
                                          card.type === 'paronym' ? undefined : card.hint;
                                        const allowWrap =
                                          card.type === 'paronym' ||
                                          (card.type === 'gap' && card.task === 15);

                                        return (
                                          <div
                                            key={card.id}
                                            className="px-3.5 py-2 flex items-center justify-between gap-2 text-sm"
                                          >
                                            <div
                                              className={`min-w-0 text-[#102A2E] dark:text-[#E6F4F5] ${
                                                allowWrap ? 'leading-snug' : 'truncate'
                                              }`}
                                            >
                                              <span>{label}</span>
                                              {hint && (
                                                <span className="ml-1.5 text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                                                  ({hint})
                                                </span>
                                              )}
                                            </div>
                                            <div className="flex items-center gap-2.5 shrink-0">
                                              {st && (st.correct > 0 || st.wrong > 0) && (
                                                <div className="flex items-center gap-1.5 text-xs font-medium">
                                                  <span className="text-emerald-600 dark:text-emerald-400">
                                                    ✓ {st.correct}
                                                  </span>
                                                  {st.wrong > 0 && (
                                                    <span className="text-red-500 dark:text-red-400">
                                                      ✗ {st.wrong}
                                                    </span>
                                                  )}
                                                </div>
                                              )}
                                              <button
                                                type="button"
                                                onClick={() => handleToggleFavorite(card.id)}
                                                aria-label={
                                                  isFav
                                                    ? 'Убрать из избранного'
                                                    : 'Добавить в избранное'
                                                }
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
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
}
