export type SessionFormulaStats = {
  total: number;
  correct: number;
};

export type ActiveTrainingSession = {
  formulaIds: string[];
  queue: string[];
  currentId: string | null;
  masteryMap: Record<string, number>;
  pendingStats: Record<string, SessionFormulaStats>;
  hasProgress: boolean;
  paused?: boolean;
};

import { db } from '../db/database';

const STORAGE_KEY = 'physics_trainer_active_session';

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

export async function commitSessionStatsOnly(session: ActiveTrainingSession): Promise<void> {
  try {
    await db.transaction('rw', db.formulas, async () => {
      for (const [formulaId, stats] of Object.entries(session.pendingStats)) {
        const formula = await db.formulas.get(formulaId);
        if (formula) {
          const currentMastery = formula.masteryCount || 0;
          const newMastery = Math.max(0, currentMastery + stats.correct);
          await (db.formulas as any).update(formulaId, {
            masteryCount: newMastery,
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
    await db.transaction('rw', db.formulas, async () => {
      for (const [formulaId, stats] of Object.entries(session.pendingStats)) {
        const formula = await db.formulas.get(formulaId);
        if (formula) {
          const currentMastery = formula.masteryCount || 0;
          const newMastery = Math.max(0, currentMastery + stats.correct);
          await (db.formulas as any).update(formulaId, {
            masteryCount: newMastery,
          });
        }
      }
    });
    // Clear session from localStorage after successful save
    saveActiveSession(null);
  } catch (e) {
    console.error('Failed to finish training session and save to IndexedDB:', e);
    throw e;
  }
}
