import type { FormulaPuzzle, TokenTile } from './formulaSlots';
import { db } from '../db/database';

export type SessionFormulaStats = {
  total: number;
  correct: number;
};

export type TrainingMode = 'assemble' | 'identify';

export interface TrainingDraft {
  formulaId: string;
  rhsJson: string;
  puzzle: FormulaPuzzle;
  placed: Record<string, TokenTile>;
}

export type ActiveTrainingSession = {
  formulaIds: string[];
  queue: string[];
  currentId: string | null;
  masteryMap: Record<string, number>;
  pendingStats: Record<string, SessionFormulaStats>;
  hasProgress: boolean;
  paused?: boolean;
  mode?: TrainingMode;
  draft?: TrainingDraft;
  skippedIds?: string[];
};

const STORAGE_KEY = 'physics_trainer_active_session';

export function shuffleIds(ids: string[]): string[] {
  const result = [...ids];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function saveActiveSession(session: ActiveTrainingSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    }
  } catch (e) {
    console.error('Failed to save active session to localStorage:', e);
  }
}

export function loadActiveSession(): ActiveTrainingSession | null {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    if (!data) return null;
    return JSON.parse(data) as ActiveTrainingSession;
  } catch (e) {
    console.error('Failed to load active session from localStorage:', e);
    return null;
  }
}

export function syncSessionWithFormulas(
  session: ActiveTrainingSession,
  selectedIds: string[]
): ActiveTrainingSession {
  const selectedSet = new Set(selectedIds);
  const prevFormulaSet = new Set(session.formulaIds || []);

  const masteryMap: Record<string, number> = {};
  for (const [id, val] of Object.entries(session.masteryMap || {})) {
    if (selectedSet.has(id)) {
      masteryMap[id] = val;
    }
  }

  const pendingStats: Record<string, SessionFormulaStats> = {};
  for (const [id, stats] of Object.entries(session.pendingStats || {})) {
    if (selectedSet.has(id)) {
      pendingStats[id] = stats;
    }
  }

  const skippedIds = (session.skippedIds || []).filter((id) => selectedSet.has(id));
  const skippedSet = new Set(skippedIds);

  const existingQueue = (session.queue || []).filter(
    (id) => selectedSet.has(id) && !skippedSet.has(id)
  );
  const queueSet = new Set(existingQueue);

  const newlyAdded: string[] = [];
  for (const id of selectedIds) {
    if (prevFormulaSet.has(id) || skippedSet.has(id) || queueSet.has(id)) continue;
    newlyAdded.push(id);
  }

  if (newlyAdded.length > 0) {
    existingQueue.push(...shuffleIds(newlyAdded));
  }

  for (const id of selectedIds) {
    if (masteryMap[id] === undefined) {
      masteryMap[id] = 0;
    }
  }

  const currentId =
    session.currentId && existingQueue.includes(session.currentId)
      ? session.currentId
      : existingQueue[0] ?? null;

  const draft =
    session.draft && currentId && session.draft.formulaId === currentId
      ? session.draft
      : undefined;

  return {
    ...session,
    formulaIds: [...selectedIds],
    queue: existingQueue,
    currentId,
    masteryMap,
    pendingStats,
    mode: session.mode,
    skippedIds,
    draft,
  };
}

export async function commitSessionStatsOnly(session: ActiveTrainingSession): Promise<void> {
  try {
    await db.transaction('rw', db.formulas, async () => {
      for (const [formulaId, stats] of Object.entries(session.pendingStats)) {
        if (stats.total === 0 && stats.correct === 0) continue;
        const formula = await db.formulas.get(formulaId);
        if (formula) {
          const currentMastery = formula.masteryCount || 0;
          const newMastery = Math.max(0, currentMastery + stats.correct);
          await (db.formulas as any).update(formulaId, {
            masteryCount: newMastery,
            totalAttempts: (formula.totalAttempts || 0) + stats.total,
            correctAttempts: (formula.correctAttempts || 0) + stats.correct,
          });
        }
      }
    });
  } catch (e) {
    console.error('Failed to commit session stats to IndexedDB:', e);
    throw e;
  }
}

export async function finishTrainingSession(session: ActiveTrainingSession): Promise<void> {
  try {
    await commitSessionStatsOnly(session);
    saveActiveSession(null);
  } catch (e) {
    console.error('Failed to finish training session and save to IndexedDB:', e);
    throw e;
  }
}