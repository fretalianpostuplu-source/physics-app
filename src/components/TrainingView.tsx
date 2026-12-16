import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Formula } from '../types/models';
import type { MathNode as AstMathNode } from '../utils/formulaAst';
import {
  buildFormulaPuzzle,
  FormulaPuzzle,
  SkeletonNode,
  getWrongSlotIds,
  TokenTile,
} from '../utils/formulaSlots';
import {
  ActiveTrainingSession,
  SessionFormulaStats,
  TrainingMode,
  saveActiveSession,
  loadActiveSession,
  finishTrainingSession,
  syncSessionWithFormulas,
} from '../utils/trainingSession';
import { buildIdentifyOptions, IdentifyOption } from '../utils/identifyOptions';
import { MathRenderer, UnitRenderer } from './MathRenderer';

interface TrainingViewProps {
  formulas: Formula[];
  allFormulas: Formula[];
  onGoToCatalog: () => void;
  masteryTarget?: number;
  repeatInterval?: number;
  mode?: TrainingMode;
}

interface DragState {
  tile: TokenTile;
  fromSlotId: string | null;
  offsetY: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
}

type MasteryRecord = Record<string, number>;
type PlacedRecord = Record<string, TokenTile>;
type SlotIdSet = Set<string>;
type CheckStatus = 'idle' | 'wrong' | 'correct';
type CardPhase = 'idle' | 'leaving' | 'entering';


function buildMasteryRecord(formulas: Formula[]): MasteryRecord {
  const rec: MasteryRecord = {};
  for (const f of formulas) {
    rec[f.id] = 0;
  }
  return rec;
}

function findSlotAt(x: number, y: number): string | null {
  const slots = document.querySelectorAll<HTMLElement>('[data-slot-id]');
  for (const slot of slots) {
    const rect = slot.getBoundingClientRect();
    if (
      x >= rect.left - 8 &&
      x <= rect.right + 8 &&
      y >= rect.top - 8 &&
      y <= rect.bottom + 8
    ) {
      return slot.dataset.slotId ?? null;
    }
  }
  return null;
}

function visualLength(nodes: AstMathNode[]): number {
  let len = 0;
  for (const n of nodes) {
    switch (n.type) {
      case 'char':
        len += n.value.trim().length;
        break;
      case 'sub':
      case 'sup':
        len += visualLength(n.body) * 0.55;
        break;
      case 'vec':
        len += visualLength(n.body);
        break;
      case 'abs':
      case 'paren':
        len += visualLength(n.body) + 0.8;
        break;
      case 'func':
        len +=
          n.name.length +
          0.4 +
          visualLength(n.arg) +
          (n.base ? visualLength(n.base) * 0.5 : 0);
        break;
      default:
        len += 2;
        break;
    }
  }
  return len;
}

const VectorArrow = () => (
  <span
    aria-hidden="true"
    className="absolute left-1/2 -translate-x-1/2 bottom-full mb-[0.04em] w-[0.9em] min-w-[0.82em] inline-flex items-center pointer-events-none select-none"
  >
    <span className="h-[1.2px] flex-1 bg-current rounded-full" />
    <svg viewBox="0 0 6 6" className="w-[0.34em] h-[0.34em] -ml-[2px] shrink-0 overflow-visible">
      <path
        d="M 1 0.5 L 5 3 L 1 5.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </span>
);

export const TrainingView: React.FC<TrainingViewProps> = ({
  formulas,
  allFormulas,
  onGoToCatalog,
  masteryTarget = 2,
  repeatInterval = 3,
  mode = 'assemble',
}) => {
  const tileBg =
    'bg-[#F2F9FA] border border-[#C5E2E6] text-[#102A2E] dark:bg-[#1B2E32] dark:border-[#2C484E] dark:text-[#E6F4F5]';

  const formulaById = useMemo(
    () => new Map(formulas.map((f) => [f.id, f])),
    [formulas]
  );

  const formulaIdsKey = useMemo(
    () => formulas.map((f) => f.id).join(','),
    [formulas]
  );

  const formulaByIdRef = useRef(formulaById);
  formulaByIdRef.current = formulaById;

  const allFormulasRef = useRef(allFormulas);
  allFormulasRef.current = allFormulas;

  const saved = loadActiveSession();
  const formulaIds = formulas.map((f) => f.id);
  let loadedSession: ActiveTrainingSession | null = null;
  if (saved && saved.mode === mode) {
    loadedSession = syncSessionWithFormulas(saved, formulaIds);
  }

  const [skippedIds, setSkippedIds] = useState<string[]>(() => {
    if (loadedSession && loadedSession.skippedIds) {
      return loadedSession.skippedIds;
    }
    return saved?.skippedIds ?? [];
  });

  const skippedIdsRef = useRef<string[]>(skippedIds);
  skippedIdsRef.current = skippedIds;

  const wasSkippedRef = useRef(false);

  const queueRef = useRef<string[]>(
    (() => {
      if (formulas.length === 0) return [];
      const formulaIds = formulas.map((f) => f.id);
      const saved = loadActiveSession();
      let loadedSession: ActiveTrainingSession | null = null;
      if (saved && saved.mode === mode) {
        loadedSession = syncSessionWithFormulas(saved, formulaIds);
      }
      if (loadedSession) {
        return loadedSession.queue;
      }
      return formulaIds;
    })()
  );

  const pendingStatsRef = useRef<Record<string, SessionFormulaStats>>(
    (() => {
      const saved = loadActiveSession();
      const formulaIds = formulas.map((f) => f.id);
      let loadedSession: ActiveTrainingSession | null = null;
      if (saved && saved.mode === mode) {
        loadedSession = syncSessionWithFormulas(saved, formulaIds);
      }
      if (loadedSession) return loadedSession.pendingStats || {};
      return {};
    })()
  );

  const hasProgressRef = useRef<boolean>(
    (() => {
      const saved = loadActiveSession();
      const formulaIds = formulas.map((f) => f.id);
      let loadedSession: ActiveTrainingSession | null = null;
      if (saved && saved.mode === mode) {
        loadedSession = syncSessionWithFormulas(saved, formulaIds);
      }
      if (loadedSession) return loadedSession.hasProgress || false;
      return false;
    })()
  );

  const [masteryMap, setMasteryMap] = useState<MasteryRecord>(() => {
    const formulaIds = formulas.map((f) => f.id);
    const saved = loadActiveSession();
    let loadedSession: ActiveTrainingSession | null = null;
    if (saved && saved.mode === mode) {
      loadedSession = syncSessionWithFormulas(saved, formulaIds);
    }
    if (loadedSession) return loadedSession.masteryMap;
    return buildMasteryRecord(formulas);
  });
  const [deckSize, setDeckSize] = useState<number>(() => {
    const formulaIds = formulas.map((f) => f.id);
    const saved = loadActiveSession();
    let loadedSession: ActiveTrainingSession | null = null;
    if (saved && saved.mode === mode) {
      loadedSession = syncSessionWithFormulas(saved, formulaIds);
    }
    if (loadedSession) return loadedSession.queue.length;
    return formulaIds.length;
  });

  const [currentId, setCurrentId] = useState<string | null>(() => {
    if (formulas.length === 0) return null;
    const formulaIds = formulas.map((f) => f.id);
    const saved = loadActiveSession();
    let loadedSession: ActiveTrainingSession | null = null;
    if (saved && saved.mode === mode) {
      loadedSession = syncSessionWithFormulas(saved, formulaIds);
    }
    if (loadedSession) {
      return loadedSession.currentId ?? loadedSession.queue[0] ?? null;
    }
    return formulaIds[0] ?? null;
  });

  const [roundKey, setRoundKey] = useState(0);
  const prebuiltRoundRef = useRef<number | null>(null);
  const roundKeyRef = useRef<number>(roundKey);
  roundKeyRef.current = roundKey;
  const [cardPhase, setCardPhase] = useState<CardPhase>('idle');

  // Загрузка или инициализация сессии при изменении выбранных формул
  const sessionReadyRef = useRef(true);
  const prevFormulaIdsKeyRef = useRef<string>(formulas.map((f) => f.id).sort().join(','));
  const prevMasteryTargetRef = useRef<number>(masteryTarget);

  useEffect(() => {
    if (formulas.length === 0) return;

    const formulaIds = formulas.map((f) => f.id);
    const formulaIdsSortedStr = [...formulaIds].sort().join(',');
    if (prevFormulaIdsKeyRef.current === formulaIdsSortedStr && sessionReadyRef.current) {
      return;
    }
    prevFormulaIdsKeyRef.current = formulaIdsSortedStr;

    const saved = loadActiveSession();

    let loadedSession: ActiveTrainingSession | null = null;
    if (saved && saved.mode === mode) {
      loadedSession = syncSessionWithFormulas(saved, formulaIds);
    }

    if (loadedSession) {
      setMasteryMap(loadedSession.masteryMap);
      queueRef.current = loadedSession.queue;
      pendingStatsRef.current = loadedSession.pendingStats || {};
      hasProgressRef.current = loadedSession.hasProgress || false;
      const loadedSkipped = loadedSession.skippedIds || [];
      setSkippedIds(loadedSkipped);
      skippedIdsRef.current = loadedSkipped;
      const targetId = loadedSession.currentId ?? loadedSession.queue[0] ?? null;
      setCurrentId(targetId);
      setDeckSize(loadedSession.queue.length);

      const targetFormula = targetId ? formulaByIdRef.current.get(targetId) ?? null : null;
      if (saved && saved.draft && targetFormula && saved.draft.formulaId === targetId && saved.draft.rhsJson === JSON.stringify(targetFormula.rhsParts)) {
        setPuzzle(saved.draft.puzzle);
        setPlaced(saved.draft.placed as unknown as PlacedRecord);
        prebuiltRoundRef.current = roundKeyRef.current + 1;
      }

      saveActiveSession(loadedSession);
    } else {
      const initialMastery = buildMasteryRecord(formulas);
      const initialQueue = formulas.map((f) => f.id);
      setMasteryMap(initialMastery);
      queueRef.current = initialQueue;
      pendingStatsRef.current = {};
      hasProgressRef.current = false;
      setSkippedIds([]);
      skippedIdsRef.current = [];
      setCurrentId(initialQueue[0] ?? null);
      setDeckSize(initialQueue.length);

      saveActiveSession({
        formulaIds,
        queue: initialQueue,
        currentId: initialQueue[0] ?? null,
        masteryMap: initialMastery,
        pendingStats: {},
        hasProgress: false,
        paused: false,
        mode,
        skippedIds: [],
      });
    }

    setCardPhase('idle');
    setRoundKey((k) => k + 1);
    sessionReadyRef.current = true;
  }, [formulaIdsKey, mode]);

  // Обработка изменения masteryTarget во время сессии без сброса прогресса
  useEffect(() => {
    if (formulas.length === 0) return;
    if (!sessionReadyRef.current) return;
    if (prevMasteryTargetRef.current === masteryTarget) return;
    prevMasteryTargetRef.current = masteryTarget;

    setMasteryMap((prevMap) => {
      const updatedMap = { ...prevMap };
      for (const f of formulas) {
        if (updatedMap[f.id] === undefined) {
          updatedMap[f.id] = 0;
        }
      }
      return updatedMap;
    });

    const currentMap = masteryMap;
    const activeQueue = queueRef.current.filter((id) => (currentMap[id] ?? 0) < masteryTarget);
    
    // Если masteryTarget увеличили, добавь в конец очереди те f.id из formulas, которых сейчас нет в очереди и у которых (masteryMap[f.id] ?? 0) < masteryTarget
    for (const f of formulas) {
      if ((currentMap[f.id] ?? 0) < masteryTarget && !activeQueue.includes(f.id)) {
        activeQueue.push(f.id);
      }
    }

    queueRef.current = activeQueue;
    setDeckSize(activeQueue.length);
    if (!currentId || !activeQueue.includes(currentId)) {
      setCurrentId(activeQueue[0] ?? null);
      setRoundKey((k) => k + 1);
    }

    saveActiveSession({
      formulaIds: formulas.map((f) => f.id),
      queue: activeQueue,
      currentId: activeQueue[0] ?? null,
      masteryMap: currentMap,
      pendingStats: pendingStatsRef.current,
      hasProgress: hasProgressRef.current,
      paused: false,
      mode,
      draft: loadActiveSession()?.draft,
    });
  }, [masteryTarget, formulas, masteryMap, currentId]);

  const currentFormula = useMemo(
    () => (currentId ? formulaById.get(currentId) ?? null : null),
    [currentId, formulaById]
  );

  const fullAnswerNodes = useMemo(() => {
    if (!currentFormula) return [];
    const nodes = [...currentFormula.lhs];
    const parts = currentFormula.rhsParts.filter((p) => p.length > 0);
    parts.forEach((part, idx) => {
      nodes.push({ type: 'operator', id: `eq-${idx}`, value: '=' });
      nodes.push(...part);
    });
    return nodes;
  }, [currentFormula]);

  const activeTotal = Math.max(0, formulas.length - skippedIds.length);
  const doneCount = formulas.filter((f) => !skippedIds.includes(f.id) && (masteryMap[f.id] ?? 0) >= masteryTarget).length;

  // Плавный прогресс-бар по сумме всех заработанных кружков
  const progressPercent = useMemo(() => {
    if (formulas.length === 0) return 0;
    if (activeTotal === 0) return 100;
    const totalSteps = formulas.length * masteryTarget;
    let completedSteps = 0;
    for (const f of formulas) {
      completedSteps += Math.min(masteryTarget, masteryMap[f.id] ?? 0);
    }
    return Math.min(100, (completedSteps / totalSteps) * 100);
  }, [formulas, masteryMap, masteryTarget, activeTotal]);

  const allLearned = formulas.length > 0 && currentId === null && (activeTotal === 0 || doneCount >= activeTotal);

  const [puzzle, setPuzzle] = useState<FormulaPuzzle | null>(() => {
    if (formulas.length === 0) return null;
    const saved = loadActiveSession();
    const formulaIds = formulas.map((f) => f.id);
    let loadedSession: ActiveTrainingSession | null = null;
    if (saved && saved.mode === mode) {
      loadedSession = syncSessionWithFormulas(saved, formulaIds);
    }
    const initId = loadedSession ? (loadedSession.currentId ?? loadedSession.queue[0] ?? null) : (formulaIds[0] ?? null);
    const initFormula = initId ? formulaById.get(initId) ?? null : null;
    if (saved && saved.draft && initFormula && saved.draft.formulaId === initId && saved.draft.rhsJson === JSON.stringify(initFormula.rhsParts)) {
      prebuiltRoundRef.current = 0;
      return saved.draft.puzzle;
    }
    if (initFormula) {
      return buildFormulaPuzzle(initFormula, allFormulas, 12);
    }
    return null;
  });
  const [placed, setPlaced] = useState<PlacedRecord>(() => {
    if (formulas.length === 0) return {};
    const saved = loadActiveSession();
    const formulaIds = formulas.map((f) => f.id);
    let loadedSession: ActiveTrainingSession | null = null;
    if (saved && saved.mode === mode) {
      loadedSession = syncSessionWithFormulas(saved, formulaIds);
    }
    const initId = loadedSession ? (loadedSession.currentId ?? loadedSession.queue[0] ?? null) : (formulaIds[0] ?? null);
    const initFormula = initId ? formulaById.get(initId) ?? null : null;
    if (saved && saved.draft && initFormula && saved.draft.formulaId === initId && saved.draft.rhsJson === JSON.stringify(initFormula.rhsParts)) {
      return saved.draft.placed as unknown as PlacedRecord;
    }
    return {};
  });
  const [wrongSlotIds, setWrongSlotIds] = useState<SlotIdSet>(() => new Set());
  const [status, setStatus] = useState<CheckStatus>('idle');
  const [flipped, setFlipped] = useState(false);
  const [identifyOptions, setIdentifyOptions] = useState<IdentifyOption[]>([]);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);

  const dragRef = useRef<DragState | null>(null);
  const [dragging, setDragging] = useState<DragState | null>(null);
  const [hoveredSlotId, setHoveredSlotId] = useState<string | null>(null);
  const lastTapRef = useRef<{ slotId: string; time: number } | null>(null);
  const nextTimerRef = useRef<number | null>(null);
  const leaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (nextTimerRef.current !== null) window.clearTimeout(nextTimerRef.current);
      if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const savedDraft = loadActiveSession()?.draft;
    const f = currentId ? formulaByIdRef.current.get(currentId) : null;
    if (mode === 'assemble' && savedDraft && f && savedDraft.formulaId === f.id && savedDraft.rhsJson === JSON.stringify(f.rhsParts)) {
      setPuzzle(savedDraft.puzzle);
      setPlaced(savedDraft.placed as unknown as PlacedRecord);
      return;
    }

    if (prebuiltRoundRef.current === roundKey) {
      prebuiltRoundRef.current = null;
      return;
    }
    if (!currentId) {
      setPuzzle(null);
      setIdentifyOptions([]);
      setSelectedOptionId(null);
      return;
    }
    if (!f) return;
    const p = buildFormulaPuzzle(f, allFormulasRef.current, 12);
    setPuzzle(p);
    setIdentifyOptions(buildIdentifyOptions(f, allFormulasRef.current, 4));
    setSelectedOptionId(null);
    setPlaced({});
    setWrongSlotIds(new Set());
    setStatus('idle');
    setFlipped(false);
    dragRef.current = null;
    setDragging(null);
    setHoveredSlotId(null);
  }, [currentId, roundKey]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      e.preventDefault();
      const updated: DragState = { ...d, x: e.clientX, y: e.clientY };
      dragRef.current = updated;
      setDragging(updated);

      const hit = findSlotAt(e.clientX, e.clientY - updated.offsetY);
      setHoveredSlotId((prev) => (prev === hit ? prev : hit));
    };

    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      e.preventDefault();

      const movedDist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
      const targetSlotId = findSlotAt(e.clientX, e.clientY - d.offsetY);

      dragRef.current = null;
      setDragging(null);
      setHoveredSlotId(null);

      // Двойной тап по занятому слоту
      if (d.fromSlotId && movedDist < 10 && targetSlotId === d.fromSlotId) {
        const now = Date.now();
        if (
          lastTapRef.current &&
          lastTapRef.current.slotId === d.fromSlotId &&
          now - lastTapRef.current.time < 350
        ) {
          lastTapRef.current = null;
          const slotToClear = d.fromSlotId;
          setPlaced((prev) => {
            const next = { ...prev };
            delete next[slotToClear];
            if (mode === 'assemble' && status === 'idle') {
              persistDraft(next);
            }
            return next;
          });
          return;
        }
        lastTapRef.current = { slotId: d.fromSlotId, time: now };
        return;
      }

      lastTapRef.current = null;

      setPlaced((prev) => {
        if (d.fromSlotId === targetSlotId) return prev;
        const next = { ...prev };
        if (d.fromSlotId) delete next[d.fromSlotId];
        if (targetSlotId) {
          const occupant = next[targetSlotId];
          if (d.fromSlotId && occupant) {
            next[d.fromSlotId] = occupant;
          }
          next[targetSlotId] = d.tile;
        }
        if (mode === 'assemble' && status === 'idle') {
          persistDraft(next);
        }
        return next;
      });
    };

    const onCancel = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setDragging(null);
      setHoveredSlotId(null);
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, []);

  const persistDraft = useCallback(
    (nextPlaced: PlacedRecord) => {
      const formulaIds = formulas.map((f) => f.id);
      saveActiveSession({
        formulaIds,
        queue: queueRef.current,
        currentId,
        masteryMap,
        pendingStats: pendingStatsRef.current,
        hasProgress: hasProgressRef.current,
        paused: false,
        mode,
        skippedIds,
        draft:
          currentFormula && puzzle
            ? {
                formulaId: currentFormula.id,
                rhsJson: JSON.stringify(currentFormula.rhsParts),
                puzzle,
                placed: nextPlaced as unknown as Record<string, string>,
              }
            : undefined,
      });
    },
    [formulas, currentId, masteryMap, mode, skippedIds, currentFormula, puzzle]
  );
  const advanceQueueWithAnimation = useCallback(
    (finishedId: string, mastered: boolean, currentMasteryMap: MasteryRecord) => {
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current);
      }
      setCardPhase('leaving');

      leaveTimerRef.current = window.setTimeout(() => {
        setStatus('idle');
        setPlaced({});
        setWrongSlotIds(new Set());
        setFlipped(false);

        let nextQueue: string[];
        let currentSkippedIds = skippedIdsRef.current;

        if (wasSkippedRef.current) {
          if (!currentSkippedIds.includes(finishedId)) {
            currentSkippedIds = [...currentSkippedIds, finishedId];
          }
          setSkippedIds(currentSkippedIds);
          skippedIdsRef.current = currentSkippedIds;
          wasSkippedRef.current = false;
          const rest = queueRef.current.filter((id) => id !== finishedId);
          nextQueue = rest;
        } else {
          wasSkippedRef.current = false;
          const rest = queueRef.current.filter((id) => id !== finishedId);
          if (mastered) {
            nextQueue = rest;
          } else {
            // Вставляем недоученную формулу по правильной формуле интервала
            const insertPos = Math.min(rest.length, Math.max(1, repeatInterval));
            nextQueue = [...rest.slice(0, insertPos), finishedId, ...rest.slice(insertPos)];
          }
        }
        queueRef.current = nextQueue;
        setDeckSize(nextQueue.length);
        const nextId = nextQueue[0] ?? null;
        const nextRound = roundKeyRef.current + 1;
        prebuiltRoundRef.current = nextRound;
        if (nextId) {
          const nextF = formulaByIdRef.current.get(nextId);
          if (nextF) {
            const p = buildFormulaPuzzle(nextF, allFormulasRef.current, 12);
            setPuzzle(p);
            setIdentifyOptions(buildIdentifyOptions(nextF, allFormulasRef.current, 4));
            setSelectedOptionId(null);
          } else {
            setPuzzle(null);
            setIdentifyOptions([]);
            setSelectedOptionId(null);
          }
        } else {
          setPuzzle(null);
          setIdentifyOptions([]);
          setSelectedOptionId(null);
        }
        setPlaced({});
        setWrongSlotIds(new Set());
        setStatus('idle');
        setFlipped(false);
        dragRef.current = null;
        setDragging(null);
        setHoveredSlotId(null);
        setCurrentId(nextId);
        setCardPhase('entering');
        setRoundKey(nextRound);

        saveActiveSession({
          formulaIds: formulas.map((f) => f.id),
          queue: nextQueue,
          currentId: nextId,
          masteryMap: currentMasteryMap,
          pendingStats: pendingStatsRef.current,
          hasProgress: hasProgressRef.current,
          paused: false,
          mode,
          skippedIds: currentSkippedIds,
          draft: undefined,
        });

        if (nextQueue.length === 0) {
          const finalSession: ActiveTrainingSession = {
            formulaIds: formulas.map((f) => f.id),
            queue: nextQueue,
            currentId: nextId,
            masteryMap: currentMasteryMap,
            pendingStats: pendingStatsRef.current,
            hasProgress: hasProgressRef.current,
            paused: false,
            mode,
            skippedIds: currentSkippedIds,
          };
          void finishTrainingSession(finalSession);
        }

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setCardPhase('idle');
          });
        });
      }, 300);
    },
    [formulas, repeatInterval, mode]
  );

  const goNext = useCallback(() => {
    if (!currentId || cardPhase !== 'idle') return;
    if (wasSkippedRef.current) {
      advanceQueueWithAnimation(currentId, true, masteryMap);
    } else {
      const m = masteryMap[currentId] ?? 0;
      advanceQueueWithAnimation(currentId, m >= masteryTarget, masteryMap);
    }
  }, [currentId, cardPhase, masteryMap, masteryTarget, advanceQueueWithAnimation]);

  const handleAnswer = useCallback(() => {
    if (!puzzle || !currentId || !currentFormula || cardPhase !== 'idle') return;
    const wrong = getWrongSlotIds(puzzle.skeleton, placed, currentFormula);
    setWrongSlotIds(wrong);
    const isCorrect = wrong.size === 0;

    hasProgressRef.current = true;
    const existingStats = pendingStatsRef.current[currentId] || { total: 0, correct: 0 };
    pendingStatsRef.current[currentId] = {
      total: existingStats.total + 1,
      correct: existingStats.correct + (isCorrect ? 1 : 0),
    };

    if (isCorrect) {
      setStatus('correct');
      const cur = masteryMap[currentId] ?? 0;
      const nextMastery = Math.min(masteryTarget, cur + 1);
      const updatedMasteryMap = { ...masteryMap, [currentId]: nextMastery };
      setMasteryMap(updatedMasteryMap);

      saveActiveSession({
        formulaIds: formulas.map((f) => f.id),
        queue: queueRef.current,
        currentId,
        masteryMap: updatedMasteryMap,
        pendingStats: pendingStatsRef.current,
        hasProgress: hasProgressRef.current,
        paused: false,
        mode,
        draft: undefined,
      });

      const finishedId = currentId;
      nextTimerRef.current = window.setTimeout(() => {
        advanceQueueWithAnimation(finishedId, nextMastery >= masteryTarget, updatedMasteryMap);
      }, 450);
    } else {
      setStatus('wrong');
      setFlipped(false);
      const cur = masteryMap[currentId] ?? 0;
      const nextMastery = Math.max(0, cur - 1);
      const updatedMasteryMap = { ...masteryMap, [currentId]: nextMastery };
      setMasteryMap(updatedMasteryMap);

      saveActiveSession({
        formulaIds: formulas.map((f) => f.id),
        queue: queueRef.current,
        currentId,
        masteryMap: updatedMasteryMap,
        pendingStats: pendingStatsRef.current,
        hasProgress: hasProgressRef.current,
        paused: false,
        mode,
      });
    }
  }, [
    puzzle,
    placed,
    currentId,
    currentFormula,
    cardPhase,
    masteryMap,
    masteryTarget,
    formulas,
    advanceQueueWithAnimation,
  ]);

  const handleSkip = useCallback(() => {
    if (!currentId || !currentFormula || cardPhase !== 'idle') return;
    wasSkippedRef.current = true;
    const nextSkipped = skippedIdsRef.current.includes(currentId)
      ? skippedIdsRef.current
      : [...skippedIdsRef.current, currentId];
    const remainingQueue = queueRef.current.filter((id) => id !== currentId);

    if (mode === 'assemble') {
      setFlipped(true);
    } else {
      setFlipped(false);
    }
    setStatus('wrong');

    hasProgressRef.current = true;
    const existingStats = pendingStatsRef.current[currentId] || { total: 0, correct: 0 };
    pendingStatsRef.current[currentId] = {
      total: existingStats.total + 1,
      correct: existingStats.correct,
    };

    const cur = masteryMap[currentId] ?? 0;
    const nextMastery = Math.max(0, cur - 1);
    const updatedMasteryMap = { ...masteryMap, [currentId]: nextMastery };
    setMasteryMap(updatedMasteryMap);

    saveActiveSession({
      formulaIds: formulas.map((f) => f.id),
      queue: remainingQueue,
      currentId: remainingQueue[0] ?? null,
      masteryMap: updatedMasteryMap,
      pendingStats: pendingStatsRef.current,
      hasProgress: true,
      paused: false,
      mode,
      skippedIds: nextSkipped,
      draft: undefined,
    });
  }, [currentId, currentFormula, cardPhase, masteryMap, formulas, mode]);
  const handleIdentifySelect = useCallback(
    (option: IdentifyOption) => {
      if (status !== 'idle' || cardPhase !== 'idle' || !currentId || !currentFormula) return;
      setSelectedOptionId(option.id);

      hasProgressRef.current = true;
      const existingStats = pendingStatsRef.current[currentId] || { total: 0, correct: 0 };
      pendingStatsRef.current[currentId] = {
        total: existingStats.total + 1,
        correct: existingStats.correct + (option.isCorrect ? 1 : 0),
      };

      if (option.isCorrect) {
        setStatus('correct');
        const cur = masteryMap[currentId] ?? 0;
        const nextMastery = Math.min(masteryTarget, cur + 1);
        const updatedMasteryMap = { ...masteryMap, [currentId]: nextMastery };
        setMasteryMap(updatedMasteryMap);

        saveActiveSession({
          formulaIds: formulas.map((f) => f.id),
          queue: queueRef.current,
          currentId,
          masteryMap: updatedMasteryMap,
          pendingStats: pendingStatsRef.current,
          hasProgress: hasProgressRef.current,
          paused: false,
          mode,
          draft: undefined,
        });

        const finishedId = currentId;
        nextTimerRef.current = window.setTimeout(() => {
          advanceQueueWithAnimation(finishedId, nextMastery >= masteryTarget, updatedMasteryMap);
        }, 450);
      } else {
        setStatus('wrong');
        setFlipped(false);
        const cur = masteryMap[currentId] ?? 0;
        const nextMastery = Math.max(0, cur - 1);
        const updatedMasteryMap = { ...masteryMap, [currentId]: nextMastery };
        setMasteryMap(updatedMasteryMap);

        saveActiveSession({
          formulaIds: formulas.map((f) => f.id),
          queue: queueRef.current,
          currentId,
          masteryMap: updatedMasteryMap,
          pendingStats: pendingStatsRef.current,
          hasProgress: hasProgressRef.current,
          paused: false,
          mode,
        });
      }
    },
    [status, cardPhase, currentId, currentFormula, masteryMap, masteryTarget, formulas, mode, advanceQueueWithAnimation]
  );

  const startDrag = useCallback(
    (e: React.PointerEvent, tile: TokenTile, fromSlotId: string | null) => {
      if (status !== 'idle' || cardPhase !== 'idle') return;
      e.preventDefault();
      e.stopPropagation();
      const offsetY = 0;
      const initial: DragState = {
        tile,
        fromSlotId,
        offsetY,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
      };
      dragRef.current = initial;
      setDragging(initial);
      setHoveredSlotId(findSlotAt(e.clientX, e.clientY - offsetY));
    },
    [status, cardPhase]
  );

  const allSlotsFilled = useMemo(() => {
    if (!puzzle) return false;
    return puzzle.slotIds.length > 0 && puzzle.slotIds.every((sid) => !!placed[sid]);
  }, [puzzle, placed]);

  const tileList = useMemo(() => puzzle?.tiles ?? [], [puzzle?.tiles]);

  const renderTileNodes = (nodes: AstMathNode[]): React.ReactNode => {
    const elements: React.ReactNode[] = [];
    let i = 0;
    while (i < nodes.length) {
      const n = nodes[i];
      const next = nodes[i + 1];

      if (
        n &&
        next &&
        ((n.type === 'sub' && next.type === 'sup') ||
          (n.type === 'sup' && next.type === 'sub'))
      ) {
        const subNode = n.type === 'sub' ? n : next;
        const supNode = n.type === 'sup' ? n : next;
        elements.push(
          <span
            key={i}
            className="inline-flex flex-col justify-between items-start ml-[0.05em] leading-none align-middle"
          >
            <span className="text-[0.62em] leading-none mb-[0.12em]">
              {renderTileNodes(supNode.body)}
            </span>
            <span className="text-[0.62em] leading-none">
              {renderTileNodes(subNode.body)}
            </span>
          </span>
        );
        i += 2;
        continue;
      }

      if (n.type === 'char') {
        if (n.value === 'ν') {
          elements.push(
            <span
              key={i}
              className="italic font-serif"
              style={{
                fontFamily:
                  "'Cambria Math', 'STIX Two Math', 'Times New Roman', Georgia, serif",
              }}
            >
              ν
            </span>
          );
        } else {
          elements.push(<span key={i}>{n.value}</span>);
        }
      } else if (n.type === 'sub') {
        elements.push(
          <sub
            key={i}
            className="text-[0.68em] leading-none align-baseline relative top-[0.28em]"
          >
            {renderTileNodes(n.body)}
          </sub>
        );
      } else if (n.type === 'sup') {
        elements.push(
          <sup
            key={i}
            className="text-[0.68em] leading-none align-baseline relative -top-[0.42em]"
          >
            {renderTileNodes(n.body)}
          </sup>
        );
      } else if (n.type === 'vec') {
        elements.push(
          <span key={i} className="relative inline-block leading-none">
            <VectorArrow />
            <span>{renderTileNodes(n.body)}</span>
          </span>
        );
      } else if (n.type === 'abs') {
        elements.push(
          <span key={i} className="inline-flex items-baseline">
            <span>|</span>
            {renderTileNodes(n.body)}
            <span>|</span>
          </span>
        );
      } else if (n.type === 'paren') {
        const open = n.bracket === 'square' ? '[' : '(';
        const close = n.bracket === 'square' ? ']' : ')';
        elements.push(
          <span key={i} className="inline-flex items-baseline">
            <span>{open}</span>
            {renderTileNodes(n.body)}
            <span>{close}</span>
          </span>
        );
      } else if (n.type === 'func') {
        elements.push(
          <span key={i} className="inline-flex items-baseline">
            <span>{n.name}</span>
            {n.base && n.base.length > 0 && (
              <sub className="text-[0.68em] leading-none align-baseline relative top-[0.28em]">
                {renderTileNodes(n.base)}
              </sub>
            )}
            <span className="ml-[0.15em]">{renderTileNodes(n.arg)}</span>
          </span>
        );
      }
      i++;
    }
    return elements;
  };

  const getTileFontClass = (tile: TokenTile, inSlot: boolean): string => {
    const vLen = visualLength(tile.nodes);
    const hasFunc = tile.nodes.some((n) => n.type === 'func');
    if (inSlot) {
      if (hasFunc || vLen >= 4) return 'text-[11px] leading-none tracking-tight font-serif whitespace-nowrap';
      if (vLen >= 2.6) return 'text-[13px] leading-none font-serif whitespace-nowrap';
      return 'text-[16px] leading-none font-serif whitespace-nowrap';
    }
    if (hasFunc || vLen >= 4) return 'text-[11px] leading-none tracking-tight font-serif whitespace-nowrap';
    if (vLen >= 2.6) return 'text-[14px] leading-none font-serif whitespace-nowrap';
    return 'text-[18px] leading-none font-serif whitespace-nowrap';
  };

  const renderSkeletonList = (nodes: SkeletonNode[]): React.ReactNode => {
    return nodes.map((node, index) => renderSkeletonNode(node, index));
  };

  const renderSkeletonNode = (node: SkeletonNode, index: number): React.ReactNode => {
    switch (node.type) {
      case 'char':
        return (
          <span
            key={index}
            className="mx-0.5 text-[22px] leading-none font-serif text-[#102A2E] dark:text-[#E6F4F5]"
          >
            {node.value}
          </span>
        );
      case 'sub':
        return (
          <sub
            key={index}
            className="text-[0.68em] leading-none align-baseline relative top-[0.28em]"
          >
            {renderSkeletonList(node.body)}
          </sub>
        );
      case 'sup':
        return (
          <sup
            key={index}
            className="text-[0.68em] leading-none align-baseline relative -top-[0.42em]"
          >
            {renderSkeletonList(node.body)}
          </sup>
        );
      case 'vec':
        return (
          <span key={index} className="relative inline-block leading-none">
            <VectorArrow />
            <span>{renderSkeletonList(node.body)}</span>
          </span>
        );
      case 'frac':
        return (
          <span
            key={index}
            className="inline-flex flex-col items-center justify-center align-middle mx-1"
          >
            <span className="inline-flex items-center justify-center gap-1 pb-1">
              {renderSkeletonList(node.num)}
            </span>
            <span className="w-full h-[1.5px] min-w-[44px] bg-[#102A2E] dark:bg-[#E6F4F5]" />
            <span className="inline-flex items-center justify-center gap-1 pt-1">
              {renderSkeletonList(node.den)}
            </span>
          </span>
        );
      case 'sqrt':
        return (
          <span key={index} className="inline-flex items-stretch align-middle mx-1">
            {node.index && node.index.length > 0 && (
              <span className="text-xs self-start mr-0.5 -mt-1 font-serif">
                {renderSkeletonList(node.index)}
              </span>
            )}
            <svg
              className="w-4 shrink-0 text-[#102A2E] dark:text-[#E6F4F5]"
              viewBox="0 0 14 40"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M 1 24 L 4.5 22 L 7.5 38 L 13 1"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="inline-flex items-center gap-1 border-t-[1.5px] border-[#102A2E] dark:border-[#E6F4F5] pt-1 pl-0.5 pr-1">
              {renderSkeletonList(node.body)}
            </span>
          </span>
        );
      case 'paren': {
        const open = node.bracket === 'square' ? '[' : '(';
        const close = node.bracket === 'square' ? ']' : ')';
        return (
          <span key={index} className="inline-flex items-center gap-1 mx-0.5">
            <span className="text-[24px] leading-none font-serif text-[#102A2E] dark:text-[#E6F4F5]">
              {open}
            </span>
            {renderSkeletonList(node.body)}
            <span className="text-[24px] leading-none font-serif text-[#102A2E] dark:text-[#E6F4F5]">
              {close}
            </span>
          </span>
        );
      }
      case 'abs':
        return (
          <span key={index} className="inline-flex items-center gap-1 mx-0.5">
            <span className="text-[24px] leading-none font-serif text-[#102A2E] dark:text-[#E6F4F5]">
              |
            </span>
            {renderSkeletonList(node.body)}
            <span className="text-[24px] leading-none font-serif text-[#102A2E] dark:text-[#E6F4F5]">
              |
            </span>
          </span>
        );
      case 'func':
        return (
          <span key={index} className="inline-flex items-center gap-0.5 mx-0.5 font-serif">
            <span className="text-[20px] leading-none text-[#102A2E] dark:text-[#E6F4F5]">
              {node.name}
            </span>
            {node.base && node.base.length > 0 && (
              <sub className="text-xs relative top-1">{renderSkeletonList(node.base)}</sub>
            )}
            <span className="text-[20px] leading-none">(</span>
            <span className="inline-flex items-center gap-1">{renderSkeletonList(node.arg)}</span>
            <span className="text-[20px] leading-none">)</span>
          </span>
        );
      case 'diff':
        return (
          <span key={index} className="inline-flex items-center gap-1 mx-1 font-serif">
            <span className="inline-flex flex-col items-center leading-none text-sm">
              <span className="pb-0.5">d</span>
              <span className="w-full h-[1.5px] bg-current" />
              <span className="pt-0.5 inline-flex items-center">
                d{node.variable ? renderSkeletonList(node.variable) : 'x'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1">
              {renderSkeletonList(node.target)}
            </span>
          </span>
        );
      case 'integral':
        return (
          <span key={index} className="inline-flex items-center gap-1 mx-1 font-serif">
            <span className="text-3xl leading-none">∫</span>
            <span className="inline-flex items-center gap-1">
              {renderSkeletonList(node.target)}
            </span>
            <span className="text-base inline-flex items-center">
              d{node.variable ? renderSkeletonList(node.variable) : 'x'}
            </span>
          </span>
        );
      case 'sum':
        return (
          <span key={index} className="inline-flex items-center gap-1.5 mx-1 font-serif">
            <span className="inline-flex flex-col items-center leading-none">
              <span className="text-[10px]">{renderSkeletonList(node.top)}</span>
              <span className="text-2xl leading-none">Σ</span>
              <span className="text-[10px] inline-flex items-center">
                {renderSkeletonList(node.fromVar)}
                {node.symbol ?? '='}
                {renderSkeletonList(node.fromVal)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1">
              {renderSkeletonList(node.target)}
            </span>
          </span>
        );
      case 'limit':
        return (
          <span key={index} className="inline-flex items-center gap-1.5 mx-1 font-serif">
            <span className="inline-flex flex-col items-center leading-none">
              <span className="text-base leading-none">lim</span>
              <span className="text-[10px] inline-flex items-center">
                {renderSkeletonList(node.variable)}→{renderSkeletonList(node.to)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1">
              {renderSkeletonList(node.target)}
            </span>
          </span>
        );
      case 'slot': {
        const placedTile = placed[node.slotId];
        const isBeingDraggedFromHere =
          dragging !== null && dragging.fromSlotId === node.slotId;
        const visibleTile = isBeingDraggedFromHere ? undefined : placedTile;
        const isHovered = dragging !== null && hoveredSlotId === node.slotId;
        const isWrong = wrongSlotIds.has(node.slotId) && status === 'wrong';
        const isCorrect = status === 'correct' && cardPhase !== 'entering';

        let cls = 'w-[38px] h-[38px] min-w-[38px] shrink-0 rounded-lg border-[1.5px] inline-flex items-center justify-center align-middle transition-colors touch-none select-none';

        if (isCorrect) {
          cls += ' border-emerald-500 bg-emerald-500/15';
        } else if (isWrong) {
          cls += ' border-rose-500 bg-rose-500/15';
        } else if (isHovered) {
          cls += ' border-[#0E7490] dark:border-[#14B8A6] bg-[#0E7490]/10 dark:bg-[#14B8A6]/15';
        } else if (visibleTile) {
          cls += ' border-[#89B0B7] dark:border-[#3A5D64] bg-[#F2F9FA] dark:bg-[#1B2E32] cursor-grab';
        } else {
          cls += ' border-[#6C8C92] dark:border-[#3A5960] bg-transparent';
        }

        return (
          <div
            key={node.slotId}
            className={cls}
            data-slot-id={node.slotId}
            onPointerDown={(e) => {
              if (!placedTile) return;
              startDrag(e, placedTile, node.slotId);
            }}
          >
            {visibleTile ? (
              <span
                className={`text-[#102A2E] dark:text-[#E6F4F5] whitespace-nowrap ${
                  visibleTile.nodes.some((n) => n.type === 'func')
                    ? 'text-[11px] leading-none whitespace-nowrap'
                    : getTileFontClass(visibleTile, true)
                }`}
              >
                {renderTileNodes(visibleTile.nodes)}
              </span>
            ) : null}
          </div>
        );
      }
      default:
        return null;
    }
  };

  if (formulas.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center p-4">
        <p className="mb-4 text-center text-[#4F6F75] dark:text-[#8FB3B8]">
          Выберите формулы галочками во вкладке «Формулы»
        </p>
        <button
          onClick={onGoToCatalog}
          className="px-4 py-2 rounded-xl bg-[#0E7490] text-white text-sm transition-colors hover:bg-[#0891B2]"
        >
          К формулам
        </button>
      </div>
    );
  }

  if (allLearned || !currentFormula || !puzzle) {
    return (
      <div className="w-full px-4 pt-10 flex flex-col items-center gap-4 text-center">
        <p className="text-lg font-bold text-[#102A2E] dark:text-[#E6F4F5]">
          Все выбранные формулы изучены!
        </p>
        <div className="grid grid-cols-2 gap-3 w-full max-w-xs">
          <button
            onClick={() => {
              saveActiveSession(null);
              pendingStatsRef.current = {};
              hasProgressRef.current = false;
              setSkippedIds([]);
              skippedIdsRef.current = [];
              wasSkippedRef.current = false;
              const allIds = formulas.map((f) => f.id);
              const resetRec: MasteryRecord = {};
              for (const id of allIds) resetRec[id] = 0;
              queueRef.current = allIds;
              setDeckSize(allIds.length);
              setMasteryMap(resetRec);
              setCurrentId(allIds[0] ?? null);
              setCardPhase('idle');
              setRoundKey((k) => k + 1);

              saveActiveSession({
                formulaIds: allIds,
                queue: allIds,
                currentId: allIds[0] ?? null,
                masteryMap: resetRec,
                pendingStats: {},
                hasProgress: false,
                skippedIds: [],
                draft: undefined,
              });
            }}
            className="px-4 py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] text-sm transition-colors"
          >
            Начать заново
          </button>
          <button
            onClick={onGoToCatalog}
            className="px-4 py-2.5 rounded-xl bg-[#0E7490] text-white text-sm transition-colors hover:bg-[#0891B2]"
          >
            К формулам
          </button>
        </div>
      </div>
    );
  }

  const showDeckUnderlay =
    deckSize > 1 || (masteryMap[currentFormula.id] ?? 0) < masteryTarget;

  const deckMotionStyle: React.CSSProperties =
    cardPhase === 'leaving'
      ? {
          transform: 'translateX(-115%) rotate(-7deg) scale(0.96)',
          opacity: 0,
          transition: 'transform 300ms cubic-bezier(0.4, 0, 0.2, 1), opacity 260ms ease',
        }
      : cardPhase === 'entering'
        ? {
            transform: 'translateY(8px) scale(0.97)',
            opacity: 0.25,
            transition: 'none',
          }
        : {
            transform: 'none',
            transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out',
          };

  return (
    <div
      className={
        mode === 'identify'
          ? 'w-full h-full px-4 pt-3 pb-4 overflow-y-auto overflow-x-hidden overscroll-contain select-none touch-pan-y'
          : 'w-full h-full px-4 pt-3 pb-3 flex flex-col justify-between overflow-hidden overscroll-none select-none touch-none'
      }
    >
      <div className={mode === 'identify' ? 'min-h-full flex flex-col justify-between gap-3' : 'w-full h-full flex flex-col justify-between'}>
      <div className="pt-2">
        <div className="text-left text-sm font-medium mb-1.5 text-[#4F6F75] dark:text-[#8FB3B8]">
          {doneCount} / {activeTotal}
        </div>
        <div className="w-full bg-[#E2EEF0] dark:bg-[#162629] rounded-full h-2 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#0E7490] to-[#14B8A6]"
            style={{
              width: `${progressPercent}%`,
              transition: 'width 650ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </div>
      </div>

      {dragging && (() => {
        const dragBoxCls = `w-[44px] h-[44px] rounded-lg flex items-center justify-center shadow-md opacity-90 ${tileBg}`;
        return createPortal(
          <div
            className="fixed pointer-events-none z-50"
            style={{
              left: dragging.x,
              top: dragging.y - dragging.offsetY,
              transform: 'translate(-50%, -50%) scale(1.06)',
            }}
          >
            <div className={dragBoxCls}>
              <span
                className={
                  dragging.tile.nodes.some((n) => n.type === 'func')
                    ? 'text-[11px] leading-none whitespace-nowrap'
                    : getTileFontClass(dragging.tile, true)
                }
              >
                {renderTileNodes(dragging.tile.nodes)}
              </span>
            </div>
          </div>,
          document.body
        );
      })()}

      <div className="flex-1 flex items-center justify-center my-2">
        <div className="relative w-full max-w-[340px]">
          {/* Подложка следующей карты в колоде */}
          {showDeckUnderlay && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-3xl bg-white/75 dark:bg-[#162629]/75 border border-[#D8ECEE] dark:border-[#243D42] z-0"
              style={{
                transform:
                  cardPhase === 'leaving'
                    ? 'translateY(0px) scale(1)'
                    : 'translateY(10px) scale(0.95)',
                opacity: flipped ? 0 : (cardPhase === 'leaving' ? 0.95 : 0.65),
                transition: 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out',
              }}
            />
          )}

          {/* Обёртка анимации колоды */}
          <div className="relative z-10" style={deckMotionStyle}>
            <div
              key={`${currentFormula.id}-${roundKey}`}
              className={`relative w-full ${mode === 'assemble' && status === 'wrong' ? 'cursor-pointer' : ''}`}
              style={{ perspective: '1200px' }}
              onClick={() => {
                if (mode === 'assemble' && status === 'wrong' && cardPhase === 'idle') setFlipped((f) => !f);
              }}
            >
              <div
                className="relative w-full"
                style={{
                  transformStyle: 'preserve-3d',
                  transition:
                    cardPhase === 'entering'
                      ? 'none'
                      : 'transform 520ms cubic-bezier(0.4, 0, 0.2, 1)',
                  transform: mode === 'assemble' && flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
                }}
              >
                {/* Лицевая сторона */}
                <div
                  className={`relative w-full min-h-[340px] rounded-3xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] p-4 flex flex-col gap-4 ${
                    flipped ? 'pointer-events-none' : ''
                  }`}
                  style={{
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                    transform: 'rotateY(0deg)',
                  }}
                >
                  {mode === 'assemble' ? (
                    <>
                      <h3 className="text-center font-bold text-lg text-[#102A2E] dark:text-[#E6F4F5]">
                        {currentFormula.title}
                      </h3>

                      <div className="grid grid-cols-6 gap-2">
                        {tileList.map((t) => {
                          const isPlaced = Object.values(placed).some((pt) => pt.id === t.id);
                          const isBeingDragged = dragging?.tile.id === t.id;
                          if (isPlaced || isBeingDragged) {
                            return (
                              <div
                                key={t.id}
                                className="w-full aspect-square rounded-lg p-1 bg-transparent"
                              />
                            );
                          }

                          return (
                            <div
                              key={t.id}
                              className={`w-full aspect-square rounded-lg p-1 flex items-center justify-center overflow-hidden whitespace-nowrap font-serif select-none touch-none cursor-grab active:cursor-grabbing ${tileBg}`}
                              onPointerDown={(e) => startDrag(e, t, null)}
                            >
                              <span className={getTileFontClass(t, false)}>
                                {renderTileNodes(t.nodes)}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex-1 flex flex-wrap items-center justify-center gap-1.5 py-4 text-center">
                        <div className="inline-flex items-center gap-1.5 font-serif text-[#102A2E] dark:text-[#E6F4F5]">
                          <MathRenderer
                            nodes={currentFormula.lhs}
                            className="text-[24px] leading-none font-serif"
                          />
                          <span className="text-[24px] leading-none font-serif">=</span>
                        </div>
                        {renderSkeletonList(puzzle.skeleton)}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="rounded-2xl bg-[#EDF6F7] border border-transparent dark:bg-[#0E1A1C]/80 dark:border-[#243D42] px-4 py-5 flex items-center justify-center min-h-[108px]">
                        <MathRenderer className="text-xl text-[#102A2E] dark:text-[#E6F4F5]" nodes={fullAnswerNodes}/>
                      </div>
                      <div className={`flex flex-col gap-2 ${status !== 'idle' ? 'pointer-events-none' : ''}`}>
                        {identifyOptions.map((opt) => {
                          let btnStyle = 'w-full px-3 py-2.5 rounded-xl border text-sm font-medium text-center transition-colors ';
                          if (status === 'correct' && opt.isCorrect) {
                            btnStyle += 'border-emerald-500 bg-emerald-500/15 text-[#102A2E] dark:text-[#E6F4F5]';
                          } else if (status === 'wrong') {
                            if (opt.isCorrect) {
                              btnStyle += 'border-emerald-500 bg-emerald-500/15 text-[#102A2E] dark:text-[#E6F4F5]';
                            } else if (selectedOptionId === opt.id) {
                              btnStyle += 'border-rose-500 bg-rose-500/15 text-[#102A2E] dark:text-[#E6F4F5]';
                            } else {
                              btnStyle += 'border-[#C5E2E6] bg-[#F2F9FA] text-[#102A2E] opacity-60 dark:border-[#2C484E] dark:bg-[#1B2E32] dark:text-[#E6F4F5]';
                            }
                          } else {
                            btnStyle += 'border-[#C5E2E6] bg-[#F2F9FA] text-[#102A2E] hover:border-[#0E7490] dark:border-[#2C484E] dark:bg-[#1B2E32] dark:text-[#E6F4F5] dark:hover:border-[#14B8A6]';
                          }
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleIdentifySelect(opt)}
                              className={btnStyle}
                            >
                              {opt.title}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}

                  <div className="flex items-center justify-between gap-2 min-h-[20px]">
                    {mode === 'assemble' && status === 'wrong' ? (
                      <p className="text-xs font-medium text-[#0E7490] dark:text-[#14B8A6]">
                        Нажмите, чтобы посмотреть правильный ответ
                      </p>
                    ) : (
                      <span />
                    )}
                    <div className="flex gap-1.5 shrink-0">
                      {Array.from({ length: masteryTarget }, (_, i) => {
                        const filled = i < (masteryMap[currentFormula.id] ?? 0);
                        return (
                          <div
                            key={i}
                            className={`w-3.5 h-3.5 rounded-full border-2 border-[#0E7490] dark:border-[#14B8A6] transition-colors duration-300 ${
                              filled ? 'bg-[#0E7490] dark:bg-[#14B8A6]' : 'bg-transparent'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Обратная сторона */}
                {mode === 'assemble' && (
                  <div
                    className={`absolute inset-0 w-full h-full rounded-3xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] p-4 flex flex-col gap-3 ${
                      !flipped ? 'pointer-events-none' : ''
                    }`}
                    style={{
                      backfaceVisibility: 'hidden',
                      WebkitBackfaceVisibility: 'hidden',
                      transform: 'rotateY(180deg)',
                    }}
                  >
                    <h3 className="text-center font-bold text-sm uppercase tracking-wider text-[#4F6F75] dark:text-[#8FB3B8]">
                      Правильный ответ
                    </h3>

                    <h4 className="text-center font-bold text-lg text-[#102A2E] dark:text-[#E6F4F5]">
                      {currentFormula.title}
                    </h4>

                    <div className="rounded-2xl bg-[#EDF6F7] border border-transparent dark:bg-[#0E1A1C]/80 dark:border-[#243D42] px-4 py-3 flex items-center justify-center shrink-0">
                      <MathRenderer nodes={fullAnswerNodes} className="text-xl text-[#102A2E] dark:text-[#E6F4F5]" />
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto touch-pan-y pr-1 space-y-1.5">
                      {currentFormula.variables.map((variable, index) => (
                        <div key={index} className="flex items-center justify-between gap-2 text-xs bg-[#EDF6F7]/60 dark:bg-[#0E1A1C]/30 border border-[#D8ECEE]/70 dark:border-[#243D42]/50 px-3 pt-2.5 pb-2 rounded-xl">
                          <div className="flex min-w-0 items-baseline space-x-2 leading-snug">
                            <MathRenderer nodes={[variable.node]} className="text-sm leading-none shrink-0 text-slate-900 dark:text-slate-100" />
                            <span className="min-w-0 text-slate-900 dark:text-slate-100 leading-snug">— {variable.description}</span>
                          </div>
                          {variable.unit ? (
                            <UnitRenderer unit={variable.unit} className="self-center shrink-0 bg-white dark:bg-[#1B2B2E] px-1.5 py-0.5 rounded text-slate-900 dark:text-slate-100 border border-[#D8ECEE] dark:border-[#243D42]" />
                          ) : null}
                        </div>
                      ))}
                    </div>

                    <p className="text-center text-xs font-medium text-[#0E7490] dark:text-[#14B8A6] shrink-0">
                      Нажмите на карточку, чтобы вернуться к своему ответу
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="pt-2 pb-1 flex justify-center">
        {status === 'wrong' ? (
          <button
            onClick={goNext}
            disabled={cardPhase !== 'idle'}
            className="w-full max-w-[340px] py-2.5 rounded-xl bg-[#0E7490] text-white text-sm font-medium transition-colors hover:bg-[#0891B2] disabled:opacity-60"
          >
            Дальше
          </button>
        ) : mode === 'identify' ? (
          <button
            onClick={handleSkip}
            disabled={cardPhase !== 'idle'}
            className="w-full max-w-[340px] py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium transition-colors disabled:opacity-60"
          >
            Пропустить
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-3 w-full max-w-[340px]">
            <button
              onClick={handleSkip}
              disabled={cardPhase !== 'idle'}
              className="py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium transition-colors disabled:opacity-60"
            >
              Пропустить
            </button>
            <button
              onClick={handleAnswer}
              disabled={!allSlotsFilled || status === 'correct' || cardPhase !== 'idle'}
              className="py-2.5 rounded-xl bg-[#0E7490] text-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Ответить
            </button>
          </div>
        )}
      </div>
      </div>
    </div>
  );
};