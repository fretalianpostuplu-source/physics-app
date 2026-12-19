import { TASK4_CARDS, type StressCard, type StressCategory } from '../data/russian/task4';
import { TASK5_CARDS, type ParonymCardData, type Task5Category } from '../data/russian/task5';
import { TASK9_CARDS, type GapCardData, type Task9Category } from '../data/russian/task9';
import { TASK15_CARDS, type Task15CardData, type Task15Category } from '../data/russian/task15';

export type AnyGapCard = GapCardData | Task15CardData;
export type RussianCategory = StressCategory | Task5Category | Task9Category | Task15Category;
export type RussianCard = StressCard | ParonymCardData | GapCardData | Task15CardData;

export interface RussianWordStat {
  correct: number;
  wrong: number;
  lastSeen: number;
}

export type RussianStats = Record<string, RussianWordStat>;

export interface RussianSessionStats {
  total: number;
  correct: number;
}

export interface ActiveRussianSession {
  cardIds: string[];
  queue: string[];
  currentId: string | null;
  masteryMap: Record<string, number>;
  pendingStats: Record<string, RussianSessionStats>;
  hasProgress: boolean;
  paused: boolean;
  skippedIds: string[];
}

const STATS_KEY = 'russian-app-stats-v1';
const ENABLED_CATEGORIES_KEY = 'russian-app-enabled-categories-v1';
const SESSION_KEY = 'russian-app-active-session-v1';

export const ALL_STRESS_CATEGORIES: StressCategory[] = [
  'Существительные',
  'Прилагательные',
  'Глаголы',
  'Причастия',
  'Деепричастия',
  'Наречия',
];

export const ALL_TASK5_CATEGORIES: Task5Category[] = [
  'А–Д',
  'Е–О',
  'П–Я',
];

export const ALL_TASK9_CATEGORIES: Task9Category[] = [
  'Чередующиеся корни',
  'Словарные слова',
];

export const ALL_TASK15_CATEGORIES: Task15Category[] = [
  'Причастия и отглагольные',
  'Краткие формы',
  'Отымённые прилагательные',
  'Наречия и существительные',
];

export const ALL_RUSSIAN_CATEGORIES: RussianCategory[] = [
  ...ALL_STRESS_CATEGORIES,
  ...ALL_TASK5_CATEGORIES,
  ...ALL_TASK9_CATEGORIES,
  ...ALL_TASK15_CATEGORIES,
];

export const ALL_RUSSIAN_CARDS: RussianCard[] = [
  ...TASK4_CARDS,
  ...TASK5_CARDS,
  ...TASK9_CARDS,
  ...TASK15_CARDS,
];

export function shuffleRussianIds(ids: string[]): string[] {
  const copy = [...ids];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function loadRussianStats(): RussianStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as RussianStats;
  } catch (e) {
    console.error('Ошибка загрузки статистики русского языка:', e);
    return {};
  }
}

export function recordRussianAnswer(id: string, isCorrect: boolean): void {
  try {
    const stats = loadRussianStats();
    const current = stats[id] || { correct: 0, wrong: 0, lastSeen: 0 };

    stats[id] = {
      correct: current.correct + (isCorrect ? 1 : 0),
      wrong: current.wrong + (isCorrect ? 0 : 1),
      lastSeen: Date.now(),
    };

    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch (e) {
    console.error('Ошибка сохранения ответа:', e);
  }
}

export function resetRussianStats(): void {
  try {
    localStorage.removeItem(STATS_KEY);
  } catch (e) {
    console.error('Ошибка сброса статистики:', e);
  }
}

export function loadEnabledCategories(): RussianCategory[] {
  try {
    const raw = localStorage.getItem(ENABLED_CATEGORIES_KEY);
    if (raw === null) return [...ALL_RUSSIAN_CATEGORIES];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((c): c is RussianCategory =>
        ALL_RUSSIAN_CATEGORIES.includes(c as RussianCategory)
      );
    }
    return [...ALL_RUSSIAN_CATEGORIES];
  } catch (e) {
    console.error('Ошибка загрузки категорий:', e);
    return [...ALL_RUSSIAN_CATEGORIES];
  }
}

export function saveEnabledCategories(categories: RussianCategory[]): void {
  try {
    localStorage.setItem(ENABLED_CATEGORIES_KEY, JSON.stringify(categories));
  } catch (e) {
    console.error('Ошибка сохранения категорий:', e);
  }
}

export function getEnabledRussianCards(): RussianCard[] {
  const enabled = new Set<RussianCategory>(loadEnabledCategories());
  return ALL_RUSSIAN_CARDS.filter((c) => enabled.has(c.category));
}

export function loadRussianSession(): ActiveRussianSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveRussianSession;
    if (!parsed || !Array.isArray(parsed.queue) || !Array.isArray(parsed.cardIds)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveRussianSession(session: ActiveRussianSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch (e) {
    console.error('Ошибка сохранения сессии русского языка:', e);
  }
}

export function syncRussianSessionWithCards(
  session: ActiveRussianSession,
  currentCardIds: string[]
): ActiveRussianSession {
  const allowed = new Set(currentCardIds);
  const prevKnown = new Set(session.cardIds);
  const skippedIds = (session.skippedIds ?? []).filter((id) => allowed.has(id));
  const skippedSet = new Set(skippedIds);

  const masteryMap: Record<string, number> = {};
  for (const id of currentCardIds) {
    masteryMap[id] = session.masteryMap?.[id] ?? 0;
  }

  const queue = session.queue.filter((id) => allowed.has(id) && !skippedSet.has(id));
  const inQueue = new Set(queue);

  const newlyAdded = currentCardIds.filter(
    (id) => !prevKnown.has(id) && !inQueue.has(id) && !skippedSet.has(id)
  );
  if (newlyAdded.length > 0) {
    queue.push(...shuffleRussianIds(newlyAdded));
  }

  const currentId =
    session.currentId && queue.includes(session.currentId)
      ? session.currentId
      : queue[0] ?? null;

  return {
    ...session,
    cardIds: currentCardIds,
    queue,
    currentId,
    masteryMap,
    skippedIds,
  };
}

export function commitRussianSessionStatsOnly(session: ActiveRussianSession): void {
  const entries = Object.entries(session.pendingStats || {});
  if (entries.length === 0) return;

  try {
    const stats = loadRussianStats();
    const now = Date.now();
    for (const [id, delta] of entries) {
      if (delta.total <= 0) continue;
      const current = stats[id] || { correct: 0, wrong: 0, lastSeen: 0 };
      const wrongDelta = Math.max(0, delta.total - delta.correct);
      stats[id] = {
        correct: current.correct + delta.correct,
        wrong: current.wrong + wrongDelta,
        lastSeen: now,
      };
    }
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch (e) {
    console.error('Ошибка записи статистики сессии:', e);
  }
}

export function finishRussianSession(session: ActiveRussianSession): void {
  commitRussianSessionStatsOnly(session);
  saveRussianSession(null);
}
