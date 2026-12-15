import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { db } from '../db/database';
import { Formula } from '../types/models';
import type { MathNode as AstMathNode } from '../utils/formulaAst';
import {
  buildFormulaPuzzle,
  FormulaPuzzle,
  SkeletonNode,
  getWrongSlotIds,
  TokenTile,
} from '../utils/formulaSlots';
import { MathRenderer, UnitRenderer } from './MathRenderer';

interface TrainingViewProps {
  formulas: Formula[];
  allFormulas: Formula[];
  onGoToCatalog: () => void;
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
type FormulaStatsPatch = Partial<
  Pick<Formula, 'totalAttempts' | 'correctAttempts' | 'masteryCount'>
>;

function updateFormulaStats(id: string, patch: FormulaStatsPatch): void {
  const table = db.formulas as unknown as {
    update: (key: string, changes: FormulaStatsPatch) => Promise<number>;
  };
  void table.update(id, patch);
}

function buildMasteryRecord(formulas: Formula[]): MasteryRecord {
  const rec: MasteryRecord = {};
  for (const f of formulas) {
    rec[f.id] = Math.min(2, f.masteryCount || 0);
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

export const TrainingView: React.FC<TrainingViewProps> = ({
  formulas,
  allFormulas,
  onGoToCatalog,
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

  const [masteryMap, setMasteryMap] = useState<MasteryRecord>(() =>
    buildMasteryRecord(formulas)
  );

  const queueRef = useRef<string[]>(
    formulas.filter((f) => (f.masteryCount || 0) < 2).map((f) => f.id)
  );

  const [currentId, setCurrentId] = useState<string | null>(() => {
    return queueRef.current[0] ?? null;
  });
  const [roundKey, setRoundKey] = useState(0);

  // Пересобираем очередь только если изменился набор выбранных формул
  useEffect(() => {
    setMasteryMap(buildMasteryRecord(formulas));
    const pending = formulas
      .filter((f) => (f.masteryCount || 0) < 2)
      .map((f) => f.id);
    queueRef.current = pending;
    setCurrentId(pending[0] ?? null);
    setRoundKey((k) => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formulaIdsKey]);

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

  const doneCount = useMemo(
    () => Object.values(masteryMap).filter((v) => v >= 2).length,
    [masteryMap]
  );

  const allLearned = formulas.length > 0 && doneCount >= formulas.length;

  const [puzzle, setPuzzle] = useState<FormulaPuzzle | null>(null);
  const [placed, setPlaced] = useState<PlacedRecord>({});
  const [wrongSlotIds, setWrongSlotIds] = useState<SlotIdSet>(() => new Set());
  const [status, setStatus] = useState<CheckStatus>('idle');
  const [flipped, setFlipped] = useState(false);

  const dragRef = useRef<DragState | null>(null);
  const [dragging, setDragging] = useState<DragState | null>(null);
  const [hoveredSlotId, setHoveredSlotId] = useState<string | null>(null);
  const lastTapRef = useRef<{ slotId: string; time: number } | null>(null);
  const nextTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (nextTimerRef.current !== null) {
        window.clearTimeout(nextTimerRef.current);
      }
    };
  }, []);

  // Генерируем пазл только при смене текущей формулы или переходе к новому раунду
  useEffect(() => {
    if (!currentId) {
      setPuzzle(null);
      return;
    }
    const f = formulaByIdRef.current.get(currentId);
    if (!f) return;
    const p = buildFormulaPuzzle(f, allFormulasRef.current, 12);
    setPuzzle(p);
    setPlaced({});
    setWrongSlotIds(new Set());
    setStatus('idle');
    setFlipped(false);
    dragRef.current = null;
    setDragging(null);
    setHoveredSlotId(null);
  }, [currentId, roundKey]);

  // Глобальный Drag-and-Drop (Pointer Events для мыши и сенсора)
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

      // Двойной тап по занятому слоту (телефон и ПК)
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

  const advanceQueue = useCallback((finishedId: string, mastered: boolean) => {
    const rest = queueRef.current.filter((id) => id !== finishedId);
    const nextQueue = mastered ? rest : [...rest, finishedId];
    queueRef.current = nextQueue;
    setCurrentId(nextQueue[0] ?? null);
    setRoundKey((k) => k + 1);
  }, []);

  const goNext = useCallback(() => {
    if (!currentId) return;
    const m = masteryMap[currentId] ?? 0;
    advanceQueue(currentId, m >= 2);
  }, [currentId, masteryMap, advanceQueue]);

  const handleAnswer = useCallback(() => {
    if (!puzzle || !currentId || !currentFormula) return;
    const wrong = getWrongSlotIds(puzzle.skeleton, placed, currentFormula);
    setWrongSlotIds(wrong);
    const isCorrect = wrong.size === 0;

    if (isCorrect) {
      setStatus('correct');
      const cur = masteryMap[currentId] ?? 0;
      const nextMastery = Math.min(2, cur + 1);
      setMasteryMap((prev) => ({ ...prev, [currentId]: nextMastery }));
      updateFormulaStats(currentId, {
        totalAttempts: (currentFormula.totalAttempts || 0) + 1,
        correctAttempts: (currentFormula.correctAttempts || 0) + 1,
        masteryCount: nextMastery,
      });

      const finishedId = currentId;
      nextTimerRef.current = window.setTimeout(() => {
        advanceQueue(finishedId, nextMastery >= 2);
      }, 700);
    } else {
      setStatus('wrong');
      setFlipped(true);
      const cur = masteryMap[currentId] ?? 0;
      const nextMastery = Math.max(0, cur - 1);
      setMasteryMap((prev) => ({ ...prev, [currentId]: nextMastery }));
      updateFormulaStats(currentId, {
        totalAttempts: (currentFormula.totalAttempts || 0) + 1,
        masteryCount: nextMastery,
      });
    }
  }, [puzzle, placed, currentId, currentFormula, masteryMap, advanceQueue]);

  const handleSkip = useCallback(() => {
    if (!currentId || !currentFormula) return;
    setStatus('wrong');
    setFlipped(true);
    const cur = masteryMap[currentId] ?? 0;
    const nextMastery = Math.max(0, cur - 1);
    setMasteryMap((prev) => ({ ...prev, [currentId]: nextMastery }));
    updateFormulaStats(currentId, {
      totalAttempts: (currentFormula.totalAttempts || 0) + 1,
      masteryCount: nextMastery,
    });
  }, [currentId, masteryMap, currentFormula]);

  const startDrag = useCallback(
    (e: React.PointerEvent, tile: TokenTile, fromSlotId: string | null) => {
      if (status !== 'idle') return;
      e.preventDefault();
      e.stopPropagation();
      const offsetY = e.pointerType === 'touch' ? 36 : 0;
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
    [status]
  );

  const allSlotsFilled = useMemo(() => {
    if (!puzzle) return false;
    return puzzle.slotIds.length > 0 && puzzle.slotIds.every((sid) => !!placed[sid]);
  }, [puzzle, placed]);

  const tileList = useMemo(() => puzzle?.tiles ?? [], [puzzle?.tiles]);

  const renderTileNodes = (nodes: AstMathNode[]): React.ReactNode => {
    return nodes.map((n, i) => {
      if (n.type === 'char') {
        if (n.value === 'ν') {
          return (
            <span
              key={i}
              className="italic font-serif"
              style={{
                fontFamily: "'Cambria Math', 'STIX Two Math', 'Times New Roman', Georgia, serif",
              }}
            >
              ν
            </span>
          );
        }
        return <span key={i}>{n.value}</span>;
      }
      if (n.type === 'sub') {
        return (
          <sub
            key={i}
            className="text-[0.68em] leading-none align-baseline relative top-[0.28em]"
          >
            {renderTileNodes(n.body)}
          </sub>
        );
      }
      if (n.type === 'sup') {
        return (
          <sup
            key={i}
            className="text-[0.68em] leading-none align-baseline relative -top-[0.42em]"
          >
            {renderTileNodes(n.body)}
          </sup>
        );
      }
      return <span key={i}>?</span>;
    });
  };

  const slotTileFont = (tile: TokenTile): string => {
    const keyLen = tile.key.replace(/\s/g, '').length;
    const hasFunc = tile.nodes.some((n) => n.type === 'func');
    if (hasFunc || keyLen >= 4) return 'text-[10px] leading-none tracking-tight font-serif';
    if (keyLen === 3) return 'text-[13px] leading-none font-serif';
    return 'text-[16px] leading-none font-serif';
  };

  const renderSkeleton = (node: SkeletonNode, index: number) => {
    switch (node.type) {
      case 'char':
        return (
          <span key={index} className="mx-0.5 text-xl font-serif">
            {node.value}
          </span>
        );
      case 'frac':
        return (
          <span key={index} className="relative inline-flex items-center mx-1">
            <span className="border-b border-current px-0.5" />
          </span>
        );
      case 'sqrt':
        return (
          <span key={index} className="relative inline-flex items-center mx-1">
            <span className="border-t border-l border-current pl-1" />
          </span>
        );
      case 'sup':
        return <span key={index} className="mx-0.5 text-xs">ˣ</span>;
      case 'paren':
        return <span key={index} className="mx-0.5">(</span>;
      case 'func':
        return <span key={index} className="mx-0.5 italic">f</span>;
      case 'deriv':
        return <span key={index} className="mx-0.5">d/dx</span>;
      case 'integral':
        return <span key={index} className="mx-0.5">∫</span>;
      case 'sum':
        return <span key={index} className="mx-0.5">Σ</span>;
      case 'slot': {
        const placedTile = placed[node.slotId];
        const isBeingDraggedFromHere =
          dragging !== null && dragging.fromSlotId === node.slotId;
        const visibleTile = isBeingDraggedFromHere ? undefined : placedTile;
        const isHovered = dragging !== null && hoveredSlotId === node.slotId;
        const isWrong = wrongSlotIds.has(node.slotId) && status !== 'idle';
        const isCorrect = status === 'correct';

        let cls =
          'w-[38px] h-[38px] min-w-[38px] rounded-lg border-[1.5px] inline-flex items-center justify-center align-middle transition-colors touch-none select-none';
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
            key={index}
            className={cls}
            data-slot-id={node.slotId}
            onPointerDown={(e) => {
              if (!placedTile) return;
              startDrag(e, placedTile, node.slotId);
            }}
          >
            {visibleTile ? (
              <span
                className={`text-[#102A2E] dark:text-[#E6F4F5] font-serif whitespace-nowrap ${slotTileFont(visibleTile)}`}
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
      <div className="w-full px-4 pt-6 flex flex-col items-center gap-4 text-center">
        <p className="text-lg font-bold text-[#102A2E] dark:text-[#E6F4F5]">
          Все выбранные формулы изучены!
        </p>
        <div className="grid grid-cols-2 gap-3 w-full max-w-xs">
          <button
            onClick={() => {
              const allIds = formulas.map((f) => f.id);
              const resetRec: MasteryRecord = {};
              for (const id of allIds) resetRec[id] = 0;
              queueRef.current = allIds;
              setMasteryMap(resetRec);
              setCurrentId(allIds[0] ?? null);
              setRoundKey((k) => k + 1);
              formulas.forEach((f) => {
                updateFormulaStats(f.id, { masteryCount: 0 });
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

  return (
    <div className="w-full px-4 pt-2 pb-2 flex flex-col overflow-hidden overscroll-none select-none touch-none">
      <div className="mb-3">
        <div className="text-left text-sm font-medium mb-1.5 text-[#4F6F75] dark:text-[#8FB3B8]">
          Готово: {doneCount} / {formulas.length}
        </div>
        <div className="w-full bg-[#E2EEF0] dark:bg-[#162629] rounded-full h-2 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#0E7490] to-[#14B8A6] transition-all duration-300"
            style={{ width: `${(doneCount / formulas.length) * 100}%` }}
          />
        </div>
      </div>

      {dragging && (
        <div
          className="fixed pointer-events-none z-50"
          style={{
            left: dragging.x,
            top: dragging.y - dragging.offsetY,
            transform: 'translate(-50%, -50%) scale(1.06)',
          }}
        >
          <div
            className={`w-[44px] h-[44px] rounded-lg flex items-center justify-center shadow-md opacity-90 ${tileBg}`}
          >
            <span className={slotTileFont(dragging.tile)}>
              {renderTileNodes(dragging.tile.nodes)}
            </span>
          </div>
        </div>
      )}

      <div className="flex justify-center">
        <div
          className="relative w-full max-w-[340px] grid"
          style={{ perspective: '1200px' }}
          onClick={() => {
            if (status === 'wrong' || status === 'correct') setFlipped((f) => !f);
          }}
        >
          <div
            className="grid relative transition-transform duration-500"
            style={{
              transformStyle: 'preserve-3d',
              transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
            }}
          >
            {/* Лицевая сторона */}
            <div
              className={`[grid-area:1/1] rounded-3xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] p-4 flex flex-col gap-4 ${
                flipped ? 'pointer-events-none' : ''
              }`}
              style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
            >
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
                  const keyLen = t.key.replace(/\s/g, '').length;
                  const hasFunc = t.nodes.some((n) => n.type === 'func');
                  let tileFont = 'text-[18px] leading-none';
                  if (keyLen === 3) tileFont = 'text-[14px] leading-none';
                  if (keyLen >= 4 || hasFunc) tileFont = 'text-[11px] leading-none tracking-tight';

                  return (
                    <div
                      key={t.id}
                      className={`w-full aspect-square rounded-lg p-1 flex items-center justify-center overflow-hidden whitespace-nowrap font-serif select-none touch-none cursor-grab active:cursor-grabbing ${tileBg}`}
                      onPointerDown={(e) => startDrag(e, t, null)}
                    >
                      <span className={`${tileFont} font-serif`}>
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
                {puzzle.skeleton.map(renderSkeleton)}
              </div>

              <div className="ml-auto flex gap-1.5">
                {[0, 1].map((i) => {
                  const filled = i < (masteryMap[currentFormula.id] ?? 0);
                  return (
                    <div
                      key={i}
                      className={`w-3.5 h-3.5 rounded-full border-2 border-[#0E7490] dark:border-[#14B8A6] ${
                        filled ? 'bg-[#0E7490] dark:bg-[#14B8A6]' : 'bg-transparent'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Обратная сторона */}
            <div
              className={`[grid-area:1/1] rounded-3xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] p-4 flex flex-col cursor-pointer ${
                !flipped ? 'pointer-events-none' : ''
              }`}
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)',
              }}
            >
              <h3 className="text-center font-bold text-lg mb-3 text-[#102A2E] dark:text-[#E6F4F5]">
                Правильный ответ
              </h3>
              <div className="flex items-center justify-center py-3">
                <MathRenderer
                  nodes={fullAnswerNodes}
                  className="text-xl text-[#102A2E] dark:text-[#E6F4F5]"
                />
              </div>
              <div className="mt-2 max-h-44 overflow-y-auto touch-pan-y pr-1 space-y-1">
                {currentFormula.variables.map((variable) => (
                  <div
                    key={variable.tileKey}
                    className="flex items-start justify-between gap-2 text-xs bg-[#EDF6F7]/50 dark:bg-[#1B2B2E]/70 px-2.5 py-1.5 rounded-lg"
                  >
                    <div className="flex min-w-0 items-baseline space-x-2 leading-snug">
                      <MathRenderer
                        nodes={[variable.node]}
                        className="text-sm leading-snug text-slate-900 dark:text-slate-100"
                      />
                      <span className="min-w-0 text-slate-900 dark:text-slate-100 leading-snug">
                        — {variable.description}
                      </span>
                    </div>
                    {variable.unit && (
                      <UnitRenderer
                        unit={variable.unit}
                        className="self-center shrink-0 bg-white dark:bg-[#1B2B2E] px-1.5 py-0.5 rounded text-slate-900 dark:text-slate-100 border border-[#D8ECEE] dark:border-[#243D42]"
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-auto pt-3 text-center">
                <p className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                  Нажмите на карточку, чтобы сравнить со своим ответом
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 flex justify-center">
        {status === 'wrong' ? (
          <button
            onClick={goNext}
            className="w-full max-w-[340px] py-2.5 rounded-xl bg-[#0E7490] text-white text-sm font-medium transition-colors hover:bg-[#0891B2]"
          >
            Дальше
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-3 w-full max-w-[340px]">
            <button
              onClick={handleSkip}
              className="py-2.5 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] text-sm font-medium transition-colors"
            >
              Пропустить
            </button>
            <button
              onClick={handleAnswer}
              disabled={!allSlotsFilled || status === 'correct'}
              className="py-2.5 rounded-xl bg-[#0E7490] text-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Ответить
            </button>
          </div>
        )}
      </div>
    </div>
  );
};