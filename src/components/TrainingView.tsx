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

export const TrainingView: React.FC<TrainingViewProps> = ({
  formulas,
  allFormulas,
  onGoToCatalog,
}) => {
  if (formulas.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-[calc(100vh-70px)] text-center p-4">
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

  const [isDark, setIsDark] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setIsDark(mq.matches);
    const h = () => setIsDark(mq.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, []);

  const tileBg = 'bg-[#F2F9FA] border border-[#C5E2E6] text-[#102A2E] dark:bg-[#1B2E32] dark:border-[#2C484E] dark:text-[#E6F4F5]';

  const formulaById = useMemo(
    () => new Map(formulas.map((f) => [f.id, f])),
    [formulas]
  );

  const [masteryMap, setMasteryMap] = useState<Map<string, number>>(() => {
    const m = new Map<string, number>();
    formulas.forEach((f) => {
      m.set(f.id, Math.min(2, f.masteryCount || 0));
    });
    return m;
  });

  const [queue, setQueue] = useState<string[]>(formulas.map((f) => f.id));
  const [currentId, setCurrentId] = useState<string | null>(
    queue.length > 0 ? queue[0] : null
  );

  const currentFormula = useMemo(
    () => (currentId ? formulaById.get(currentId) : null),
    [currentId, formulaById]
  );

  const doneCount = useMemo(
    () => Array.from(masteryMap.values()).filter((v) => v >= 2).length,
    [masteryMap]
  );

  const allLearned = doneCount >= formulas.length;

  const [puzzle, setPuzzle] = useState<FormulaPuzzle | null>(null);
  const [placed, setPlaced] = useState<Record<string, TokenTile>>({});
  const [tileGridPos, setTileGridPos] = useState<Map<string, number>>(new Map());
  const [tileInSlot, setTileInSlot] = useState<Map<string, string>>(new Map());
  const [slotTileId, setSlotTileId] = useState<Map<string, string>>(new Map());
  const [wrongSlotIds, setWrongSlotIds] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<'idle' | 'checking' | 'wrong' | 'correct'>('idle');
  const [flipped, setFlipped] = useState(false);

  const dragRef = useRef<{ startX: number; startY: number; tileId: string; gridIndex: number; pointerType: string } | null>(null);
  const [draggingTileId, setDraggingTileId] = useState<string | null>(null);
  const [dragX, setDragX] = useState(0);
  const [dragY, setDragY] = useState(0);
  const [hoveredSlotId, setHoveredSlotId] = useState<string | null>(null);


  useEffect(() => {
    if (currentId) {
      const f = formulaById.get(currentId);
      if (!f) return;
      const p = buildFormulaPuzzle(f, allFormulas, 12);
      setPuzzle(p);
      setPlaced({});
      const gridMap = new Map<string, number>();
      p.tiles.forEach((t, i) => gridMap.set(t.id, i));
      setTileGridPos(gridMap);
      setTileInSlot(new Map());
      setSlotTileId(new Map());
      setWrongSlotIds(new Set());
      setStatus('idle');
      setFlipped(false);
    }
  }, [currentId, formulaById, allFormulas]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      e.preventDefault();
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      setDragX(dx);
      setDragY(dy);

      const offsetY = dragRef.current.pointerType === 'touch' ? 36 : 0;
      const centerX = e.clientX;
      const centerY = e.clientY - offsetY;
      let foundSlotId: string | null = null;
      const slots = document.querySelectorAll<HTMLElement>('[data-slot-id]');
      for (const slot of slots) {
        const rect = slot.getBoundingClientRect();
        if (
          centerX >= rect.left - 6 &&
          centerX <= rect.right + 6 &&
          centerY >= rect.top - 6 &&
          centerY <= rect.bottom + 6
        ) {
          foundSlotId = slot.dataset.slotId ?? null;
          break;
        }
      }
      setHoveredSlotId(foundSlotId);
    };
    const onUp = (e: PointerEvent) => {
      if (!dragRef.current) return;
      e.preventDefault();
      const { tileId } = dragRef.current;
      const offsetY = dragRef.current.pointerType === 'touch' ? 36 : 0;
      const centerX = e.clientX;
      const centerY = e.clientY - offsetY;
      let targetSlotId: string | null = null;
      const slots = document.querySelectorAll<HTMLElement>('[data-slot-id]');
      for (const slot of slots) {
        const rect = slot.getBoundingClientRect();
        if (
          centerX >= rect.left - 6 &&
          centerX <= rect.right + 6 &&
          centerY >= rect.top - 6 &&
          centerY <= rect.bottom + 6
        ) {
          targetSlotId = slot.dataset.slotId ?? null;
          break;
        }
      }

      setDraggingTileId(null);
      setDragX(0);
      setDragY(0);
      setHoveredSlotId(null);
      dragRef.current = null;

      if (!targetSlotId) return;
      const currentSlotId = tileInSlot.get(tileId) ?? null;
      if (targetSlotId === currentSlotId) return;

      const tile = placed[targetSlotId];
      if (tile) {
        const oldTileId = slotTileId.get(targetSlotId);
        setSlotTileId((prev) => {
          const p = new Map(prev);
          if (oldTileId) p.delete(oldTileId);
          p.set(targetSlotId, tileId);
          return p;
        });
        setTileInSlot((prev) => {
          const p = new Map(prev);
          p.delete(oldTileId ?? '');
          p.set(tileId, targetSlotId);
          return p;
        });
        setPlaced((prev) => {
          const p = { ...prev };
          if (currentSlotId) delete p[currentSlotId];
          p[targetSlotId] = prev[tileId];
          return p;
        });
      } else {
        setSlotTileId((prev) => {
          const p = new Map(prev);
          if (currentSlotId) p.delete(currentSlotId);
          p.set(targetSlotId, tileId);
          return p;
        });
        setTileInSlot((prev) => {
          const p = new Map(prev);
          p.set(tileId, targetSlotId);
          return p;
        });
        setPlaced((prev) => {
          const p = { ...prev };
          if (currentSlotId) delete p[currentSlotId];
          p[targetSlotId] = prev[tileId];
          return p;
        });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [tileInSlot, slotTileId, placed]);

  const goNext = useCallback(() => {
    setFlipped(false);
    setStatus('idle');
    setWrongSlotIds(new Set());
    setPlaced({});
    setTileInSlot(new Map());
    setSlotTileId(new Map());
    if (!currentId) return;
    const m = masteryMap.get(currentId) || 0;
    if (m >= 2) {
      const idx = queue.indexOf(currentId);
      if (idx >= 0) setQueue(queue.filter((id) => id !== currentId));
      setCurrentId(queue.length > 1 ? (queue.find((_, i) => i !== idx) || null) : null);
      return;
    }
    const next = queue.filter((id) => id !== currentId);
    setQueue([...next, currentId]);
    setCurrentId(next.length > 0 ? next[0] : null);
  }, [currentId, queue, masteryMap]);

  const handleAnswer = useCallback(() => {
    if (!puzzle || !currentId || !currentFormula) return;
    const wrong = getWrongSlotIds(puzzle.skeleton, placed, currentFormula);
    setWrongSlotIds(wrong);
    const isCorrect = wrong.size === 0;
    if (isCorrect) {
      setStatus('correct');
      const cur = masteryMap.get(currentId) || 0;
      const next = Math.min(2, cur + 1);
      setMasteryMap((prev) => {
        const p2 = new Map(prev);
        p2.set(currentId, next);
        return p2;
      });
      void (db.formulas as any).update(currentId, {
        totalAttempts: (currentFormula.totalAttempts || 0) + 1,
        correctAttempts: (currentFormula.correctAttempts || 0) + 1,
        masteryCount: next,
      });
      setTimeout(() => {
        const idx = queue.indexOf(currentId);
        if (idx >= 0) setQueue(queue.filter((id) => id !== currentId));
        setCurrentId(queue.length > 1 ? (queue.find((_, i) => i !== idx) || null) : null);
      }, 700);
    } else {
      setStatus('wrong');
      setFlipped(true);
      const cur = masteryMap.get(currentId) || 0;
      const next = Math.max(0, cur - 1);
      setMasteryMap((prev) => {
        const p2 = new Map(prev);
        p2.set(currentId, next);
        return p2;
      });
      void (db.formulas as any).update(currentId, {
        totalAttempts: (currentFormula.totalAttempts || 0) + 1,
        masteryCount: next,
      });
    }
  }, [puzzle, placed, currentId, currentFormula, masteryMap, queue, db]);

  const handleSkip = useCallback(() => {
    if (!currentId || !currentFormula) return;
    setStatus('wrong');
    setFlipped(true);
    const cur = masteryMap.get(currentId) || 0;
    const next = Math.max(0, cur - 1);
    setMasteryMap((prev) => {
      const p2 = new Map(prev);
      p2.set(currentId, next);
      return p2;
    });
    void (db.formulas as any).update(currentId, {
      totalAttempts: (currentFormula.totalAttempts || 0) + 1,
      masteryCount: next,
    });
  }, [currentId, masteryMap, currentFormula, db]);

  const allSlotsFilled = useMemo(() => {
    if (!puzzle) return false;
    return puzzle.slotIds.every((sid) => !!placed[sid]);
  }, [puzzle, placed]);

  const renderTileNodes = (nodes: AstMathNode[]): React.ReactNode => {
    return nodes.map((n, i) => {
      if (n.type === 'char') {
        if (n.value === 'ν') {
          return (
            <span
              key={i}
              className="italic font-serif"
              style={{ fontFamily: "'Cambria Math', 'STIX Two Math', 'Times New Roman', Georgia, serif" }}
            >
              ν
            </span>
          );
        }
        return <span key={i}>{n.value}</span>;
      }
      if (n.type === 'sub')
        return (
          <sub key={i} className="text-[0.68em] leading-none align-baseline relative top-[0.28em]">
            {renderTileNodes(n.body)}
          </sub>
        );
      if (n.type === 'sup')
        return (
          <sup key={i} className="text-[0.68em] leading-none align-baseline relative -top-[0.42em]">
            {renderTileNodes(n.body)}
          </sup>
        );
      return <span key={i}>?</span>;
    });
  };


  const slotTileFont = (tile: TokenTile): string => {
    const keyLen = tile.key.replace(/\s/g, '').length;
    const hasFunc = tile.nodes.some((n) => n.type === 'func');
    let font = 'text-[18px] leading-none font-serif';
    if (keyLen === 3) font = 'text-[14px] leading-none font-serif';
    if (keyLen >= 4 || hasFunc) font = 'text-[12px] leading-none tracking-tight font-serif';
    return font;
  };

  const renderSkeleton = (node: SkeletonNode, index: number) => {
    switch (node.type) {
      case 'char':
        return (
          <span key={index} className="mx-0.5 text-lg font-mono">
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
        const tile = placed[node.slotId];
        const isWrong = wrongSlotIds.has(node.slotId) && status !== 'idle';
        const isCorrect = status === 'correct';
        const isSlotHovered = hoveredSlotId === node.slotId;
        let cls =
          'w-[46px] h-[46px] min-w-[46px] rounded-lg border-2 inline-flex items-center justify-center align-middle transition-colors';
        if (isCorrect) cls += ' border-emerald-500 bg-emerald-500/15';
        else if (isWrong) cls += ' border-rose-500 bg-rose-500/15';
        else if (isSlotHovered) cls += ' border-[#14B8A6] bg-[#14B8A6]/10';
        else cls += isDark ? ' border-[#2C484E] bg-transparent' : ' border-[#CBE3E6] bg-transparent';
        return (
          <div
            key={index}
            className={cls}
            data-slot-id={node.slotId}
            onDoubleClick={() => {
              if (status !== 'idle') return;
              const tId = slotTileId.get(node.slotId);
              if (!tId) return;
              const t = placed[node.slotId];
              if (!t) return;
              setSlotTileId((prev) => {
                const p = new Map(prev);
                p.delete(node.slotId);
                return p;
              });
              setTileInSlot((prev) => {
                const p = new Map(prev);
                p.delete(tId);
                return p;
              });
              setPlaced((prev) => {
                const p = { ...prev };
                delete p[node.slotId];
                return p;
              });
            }}
          >
            {tile ? (
              <span className={`text-[#102A2E] dark:text-[#E6F4F5] font-serif ${slotTileFont(tile)}`}>
                {renderTileNodes(tile.nodes)}
              </span>
            ) : null}
          </div>
        );
      }
      default:
        return null;
    }
  };


  const onPointerDown = useCallback(
    (e: React.PointerEvent, tileId: string, gridIndex: number) => {
      if (status !== 'idle') return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        tileId,
        gridIndex,
        pointerType: e.pointerType,
      };
      setDraggingTileId(tileId);
      setDragX(0);
      setDragY(0);
    },
    [status]
  );


  const tileList = useMemo(() => {
    return puzzle?.tiles ?? [];
  }, [puzzle?.tiles]);

  const renderBottom = () => {
    if (allLearned) {
      return (
        <div className="flex flex-col items-center gap-3 p-6">
          <p className="text-lg font-bold text-center">Все выбранные формулы изучены!</p>
          <div className="grid grid-cols-2 gap-3 w-full max-w-xs">
            <button
              onClick={() => {
                setMasteryMap(new Map(formulas.map((f) => [f.id, 0])));
                setQueue(formulas.map((f) => f.id));
                setCurrentId(formulas[0]?.id ?? null);
                void db.formulas.toArray().then((fs) =>
                  fs.forEach((f) => void (db.formulas as any).update(f.id, { masteryCount: 0 }))
                );
              }}
              className="px-4 py-2 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] text-sm transition-colors"
            >
              Начать заново
            </button>
            <button
              onClick={onGoToCatalog}
              className="px-4 py-2 rounded-xl bg-[#0E7490] text-white text-sm transition-colors hover:bg-[#0891B2]"
            >
              К формулам
            </button>
          </div>
        </div>
      );
    }

    if (status === 'wrong') {
      return (
        <button
          onClick={goNext}
          className="px-4 py-2 rounded-xl bg-[#0E7490] text-white text-sm transition-colors hover:bg-[#0891B2]"
        >
          Дальше
        </button>
      );
    }

    return (
      <div className="grid grid-cols-2 gap-3 w-full max-w-xs">
        <button
          onClick={handleSkip}
          className="px-4 py-2 rounded-xl border border-[#D8ECEE] dark:border-[#243D42] text-[#4F6F75] dark:text-[#8FB3B8] text-sm transition-colors"
        >
          Пропустить
        </button>
        <button
          onClick={handleAnswer}
          disabled={!allSlotsFilled}
          className="px-4 py-2 rounded-xl bg-[#0E7490] text-white text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Ответить
        </button>
      </div>
    );
  };


  if (!currentFormula || !puzzle) return null;

  return (
    <div className="min-h-[calc(100vh-70px)] p-4 bg-transparent">
      <div className="mb-2">
        <div className="text-left text-sm font-medium mb-1.5 text-[#4F6F75] dark:text-[#8FB3B8]">
          Готово: {doneCount} / {formulas.length}
        </div>
        <div className="w-full bg-[#E2EEF0] dark:bg-[#162629] rounded-full h-2 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#0E7490] to-[#14B8A6]"
            style={{ width: `${(doneCount / formulas.length) * 100}%` }}
          ></div>
        </div>
      </div>

      {draggingTileId && puzzle && (
        <div
          className="fixed pointer-events-none z-50"
          style={{
            left: dragRef.current!.startX + dragX,
            top:
              dragRef.current!.startY +
              dragY -
              (dragRef.current!.pointerType === 'touch' ? 36 : 0),
            transform: 'translate(-50%, -50%)',
            opacity: 0.6,
          }}
        >
          {(() => {
            const dragTile = puzzle.tiles.find((t) => t.id === draggingTileId);
            if (!dragTile) return null;
            return (
              <div
                className={`w-[46px] h-[46px] rounded-lg border flex items-center justify-center ${tileBg}`}
              >
                <span className={slotTileFont(dragTile)}>
                  {renderTileNodes(dragTile.nodes)}
                </span>
              </div>
            );
          })()}
        </div>
      )}

      <div className="flex justify-center">
        <div
          className="relative w-[320px] min-h-[340px] cursor-pointer grid"
          style={{ perspective: '1200px' }}
          onClick={() => {
            if (status === 'wrong' || status === 'correct') setFlipped(!flipped);
          }}
        >
          <div
            className="grid relative transition-transform duration-500"
            style={{
              transformStyle: 'preserve-3d',
              transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
            }}
          >
            {/* лицевая сторона */}
            <div
              className={`[grid-area:1/1] rounded-3xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] p-4 flex flex-col ${flipped ? 'pointer-events-none' : ''}`}
              style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
            >
              <h3 className="text-center font-bold text-lg mb-3">{currentFormula.title}</h3>
              <div className="grid grid-cols-6 gap-2 mb-3">
                {tileList.map((t) => {
                  const idx = tileGridPos.get(t.id) ?? 0;
                  const inSlot = tileInSlot.get(t.id);
                  const isDragging = draggingTileId === t.id;
                  const keyLen = t.key.replace(/\s/g, '').length;
                  const hasFunc = t.nodes.some((n) => n.type === 'func');
                  let tileFont = 'text-[18px] leading-none';
                  if (keyLen === 3) tileFont = 'text-[14px] leading-none';
                  if (keyLen >= 4 || hasFunc) tileFont = 'text-[12px] leading-none tracking-tight';
                  return (
                    <div
                      key={t.id}
                      className={`w-full aspect-square rounded-lg p-1 flex items-center justify-center overflow-hidden whitespace-nowrap font-serif select-none touch-none ${tileBg} ${inSlot || isDragging ? 'opacity-0' : ''}`}
                      onPointerDown={
                        inSlot
                          ? undefined
                          : (e) => onPointerDown(e, t.id, idx)
                      }
                    >
                      {!inSlot && (
                        <span className={`${tileFont} font-serif`}>
                          {renderTileNodes(t.nodes)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="flex-1 items-center justify-center min-h-[80px] flex flex-wrap gap-1 text-center">
                <div className="inline-flex items-center gap-2 font-serif">
                  <MathRenderer nodes={currentFormula.lhs} />
                  <span className="text-xl font-medium">=</span>
                </div>
                {puzzle.skeleton.map(renderSkeleton)}
              </div>
              <div className="ml-auto mb-2 flex gap-1">
                {[0, 1].map((i) => {
                  const filled = i < (masteryMap.get(currentId!) || 0);
                  return (
                    <div
                      key={i}
                      className={`w-3.5 h-3.5 rounded-full border-2 border-[#0E7490] dark:border-[#14B8A6] ${filled ? 'bg-[#0E7490] dark:bg-[#14B8A6]' : 'bg-transparent'}`}
                    ></div>
                  );
                })}
              </div>
            </div>
            {/* обратная сторона */}
            <div
              className={`[grid-area:1/1] rounded-3xl bg-white dark:bg-[#162629] border border-[#D8ECEE] dark:border-[#243D42] p-4 flex flex-col ${!flipped ? 'pointer-events-none' : ''}`}
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)',
              }}
            >
              <h3 className="text-center font-bold text-lg mb-3 text-[#102A2E] dark:text-[#E6F4F5]">Правильный ответ</h3>
              <div className="flex-1 items-center justify-center min-h-[80px]">
                <MathRenderer
                  nodes={[
                    ...currentFormula.lhs,
                    { type: 'operator', id: 'eq', value: '=' },
                    ...(currentFormula.rhsParts[0] || []),
                  ]}
                  className="text-xl text-[#102A2E] dark:text-[#E6F4F5]"
                />
              </div>
              <div className="mt-3 max-h-44 overflow-y-auto pr-1 space-y-1">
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
              <div className="mt-3 text-center">
                <p className="text-xs text-[#4F6F75] dark:text-[#8FB3B8]">
                  Нажмите на карточку, чтобы вернуться
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 flex justify-center">{renderBottom()}</div>
    </div>
  );
};

