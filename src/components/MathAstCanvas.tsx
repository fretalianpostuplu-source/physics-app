import { Fragment, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { Cursor, Slot } from '../utils/formulaAst';

interface MathAstCanvasProps {
  ast: Slot;
  cursor: Cursor;
  onCursorChange: (next: Cursor) => void;
  minHeightClass?: string;
  textSizeClass?: string;
  placeholder?: string;
}

function hasVisualVector(nodes: Slot): boolean {
  for (const n of nodes) {
    switch (n.type) {
      case 'vec':
        return true;
      case 'frac':
        if (hasVisualVector(n.num)) return true;
        break;
      case 'sup':
      case 'abs':
      case 'paren':
      case 'group':
        if (hasVisualVector(n.body)) return true;
        break;
      case 'func':
        if (hasVisualVector(n.arg)) return true;
        break;
      case 'diff':
      case 'integral':
      case 'sum':
      case 'limit':
        if (hasVisualVector(n.target)) return true;
        break;
      default:
        break;
    }
  }
  return false;
}

function hasVisualRoot(nodes: Slot): boolean {
  for (const n of nodes) {
    if (n.type === 'sqrt') return true;
    if ((n.type === 'paren' || n.type === 'abs' || n.type === 'vec' || n.type === 'group') && hasVisualRoot(n.body)) return true;
    if (n.type === 'frac' && (hasVisualRoot(n.num) || hasVisualRoot(n.den))) return true;
  }
  return false;
}

export function MathAstCanvas({
  ast,
  cursor,
  onCursorChange,
  minHeightClass = 'min-h-40',
  textSizeClass = 'text-2xl',
  placeholder,
}: MathAstCanvasProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const caretRef = useRef<HTMLSpanElement | null>(null);

  useLayoutEffect(() => {
    const container = scrollRef.current;
    const caretEl = caretRef.current;
    if (!container || !caretEl) return;
    const cRect = container.getBoundingClientRect();
    const kRect = caretEl.getBoundingClientRect();
    const pad = 36;
    if (kRect.right > cRect.right - pad) {
      container.scrollLeft += kRect.right - (cRect.right - pad);
    } else if (kRect.left < cRect.left + pad) {
      container.scrollLeft -= cRect.left + pad - kRect.left;
    }
  }, [cursor, ast]);

  const activePath = (path: string[]) => path.join('/') === cursor.path.join('/');

  const caret = (path: string[], index: number) =>
    activePath(path) && cursor.index === index ? (
      <span
        ref={caretRef}
        className="mx-[1px] inline-block h-[1.1em] w-[2px] shrink-0 animate-pulse rounded bg-[#0E6B74] align-middle dark:bg-[#2DD4BF]"
      />
    ) : null;

  const renderSlot = (slot: Slot, path: string[], compact = false, suppressHighlight = false): ReactNode => {
    const child = (nodes: Slot, p: string[], small = compact, noHighlight = false) =>
      renderSlot(nodes, p, small, noHighlight);

    const empty =
      slot.length === 0 ? (
        <span
          onClick={(e) => {
            e.stopPropagation();
            onCursorChange({ path, index: 0 });
          }}
          className={`inline-block h-[1em] min-w-[0.75em] align-middle ${
            activePath(path) || suppressHighlight
              ? 'border-0 bg-transparent'
              : 'border border-[#8FB3B8]/60 dark:border-[#3A5960]'
          } rounded`}
        />
      ) : null;

    const isActive = activePath(path);
    const slotHighlightClass = suppressHighlight
      ? ''
      : isActive && path.length > 0
      ? 'rounded px-0.5 bg-[#0E7490]/15 ring-1 ring-[#0E7490]/50 dark:bg-[#14B8A6]/20 dark:ring-[#2DD4BF]/50'
      : isActive
      ? 'rounded bg-[#0E7490]/5 dark:bg-[#14B8A6]/10'
      : '';

    return (
      <span
        className={`inline-flex items-center min-h-[1em] leading-none ${slotHighlightClass}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onCursorChange({ path, index: slot.length });
        }}
      >
        {empty}
        {slot.map((n, i) => {
          const basePath = [...path, `${i}:body`];
          const target = (e: React.MouseEvent) => {
            e.stopPropagation();
            onCursorChange({ path, index: i });
          };
          let view: ReactNode;
          switch (n.type) {
            case 'char': {
              const isRel = ['=', '<', '>', '≤', '≥', '≈', '≠'].includes(n.value);
              const isAdd = ['+', '−', '-', '±'].includes(n.value);
              const isMul = ['·', '×'].includes(n.value);
              const isWord = n.value.length > 1;
              view = (
                <span
                  onClick={target}
                  className={`cursor-text ${isRel ? 'px-[3px]' : isAdd ? 'px-[3.2px]' : isMul ? 'px-[2px]' : isWord ? 'px-1' : 'px-0'}`}
                >
                  {n.value}
                </span>
              );
              break;
            }
            case 'frac': {
              const denHasVec = hasVisualVector(n.den);
              view = (
                <span
                  onClick={target}
                  className="inline-grid grid-rows-[1fr_auto_1fr] justify-items-center align-middle mx-0.5 px-0.5 text-[0.88em]"
                >
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      onCursorChange({ path: [...path, `${i}:num`], index: n.num.length });
                    }}
                    className="self-end inline-flex items-center justify-center pt-[0.35em] pb-0.5 min-w-7 px-1 text-center"
                  >
                    {child(n.num, [...path, `${i}:num`])}
                  </span>
                  <span aria-hidden="true" className="w-full justify-self-stretch h-[1.5px] bg-current my-[1px]" />
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      onCursorChange({ path: [...path, `${i}:den`], index: n.den.length });
                    }}
                    className={`self-start inline-flex items-center justify-center ${denHasVec ? 'pt-[0.62em]' : 'pt-1'} min-w-7 px-1 text-center`}
                  >
                    {child(n.den, [...path, `${i}:den`])}
                  </span>
                </span>
              );
              break;
            }
            case 'sqrt': {
              const bodyPath = [...path, `${i}:body`];
              const indexPath = [...path, `${i}:index`];
              view = (
                <span onClick={target} className="inline-flex items-center ml-0.5 mr-0.5 align-middle">
                  {n.index !== undefined && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onCursorChange({ path: indexPath, index: n.index!.length });
                      }}
                      className="z-10 self-start pt-[0.06em] text-[0.6em] leading-none mr-[-0.18em]"
                    >
                      {child(n.index, indexPath, true)}
                    </span>
                  )}
                  <span className="inline-flex items-stretch">
                    <span className="relative w-[0.55em] min-w-[7px] shrink-0 self-stretch mt-[0.75px]">
                      <svg
                        viewBox="0 0 14 40"
                        preserveAspectRatio="none"
                        className="absolute inset-0 z-10 h-full w-full overflow-visible pointer-events-none"
                        aria-hidden="true"
                      >
                        <path
                          d="M 1 24 L 4 24 L 7 38 L 13 0 L 16 0"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                        />
                      </svg>
                    </span>
                    <span
                      className={`inline-flex items-center border-t-[1.5px] border-current ${
                        hasVisualVector(n.body) ? 'pt-[0.55em]' : hasVisualRoot(n.body) ? 'pt-[0.28em]' : 'pt-[3px]'
                      } pl-[2px] pr-[3px] leading-none`}
                    >
                      {child(n.body, bodyPath)}
                    </span>
                  </span>
                </span>
              );
              break;
            }
            case 'sup': {
              const prevNode = i > 0 ? slot[i - 1] : undefined;
              if (prevNode?.type === 'func' || prevNode?.type === 'sub') {
                view = null;
                break;
              }
              const nextNode = i + 1 < slot.length ? slot[i + 1] : undefined;
              if (nextNode?.type === 'sub') {
                const subNode = nextNode;
                const supPath = basePath;
                const subPath = [...path, `${i + 1}:body`];
                view = (
                  <span className="inline-flex flex-col justify-between items-start ml-[0.06em] leading-none self-center">
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onCursorChange({ path: supPath, index: n.body.length });
                      }}
                      className="self-start text-[0.68em] leading-none inline-flex items-center"
                    >
                      {child(n.body, supPath, true)}
                    </span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onCursorChange({ path: subPath, index: subNode.body.length });
                      }}
                      className="self-start text-[0.68em] leading-none inline-flex items-center"
                    >
                      {child(subNode.body, subPath, true)}
                    </span>
                  </span>
                );
                break;
              }
              view = (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    onCursorChange({ path: basePath, index: n.body.length });
                  }}
                  className="relative -top-[0.42em] ml-[0.04em] text-[0.68em] leading-none inline-flex items-center"
                >
                  {child(n.body, basePath, true)}
                </span>
              );
              break;
            }
            case 'sub': {
              const prevNode = i > 0 ? slot[i - 1] : undefined;
              if (prevNode?.type === 'sup') {
                view = null;
                break;
              }
              const nextNode = i + 1 < slot.length ? slot[i + 1] : undefined;
              if (nextNode?.type === 'sup') {
                const supNode = nextNode;
                const subPath = basePath;
                const supPath = [...path, `${i + 1}:body`];
                view = (
                  <span className="inline-flex flex-col justify-between items-start ml-[0.06em] leading-none self-center">
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onCursorChange({ path: supPath, index: supNode.body.length });
                      }}
                      className="self-start text-[0.68em] leading-none inline-flex items-center"
                    >
                      {child(supNode.body, supPath, true)}
                    </span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onCursorChange({ path: subPath, index: n.body.length });
                      }}
                      className="self-start text-[0.68em] leading-none inline-flex items-center"
                    >
                      {child(n.body, subPath, true)}
                    </span>
                  </span>
                );
                break;
              }
              view = (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    onCursorChange({ path: basePath, index: n.body.length });
                  }}
                  className="relative top-[0.32em] ml-[0.04em] text-[0.68em] leading-none inline-flex items-center"
                >
                  {child(n.body, basePath, true)}
                </span>
              );
              break;
            }
            case 'vec':
              view = (
                <span onClick={target} className="relative inline-flex items-center leading-none px-0.5">
                  <span
                    aria-hidden="true"
                    className="absolute left-1/2 -translate-x-1/2 bottom-full mb-[0.08em] w-[88%] min-w-[0.85em] inline-flex items-center pointer-events-none select-none"
                  >
                    <span className="h-[1.3px] flex-1 bg-current rounded-full" />
                    <svg viewBox="0 0 6 6" className="w-[0.34em] h-[0.34em] -ml-[2px] shrink-0 overflow-visible">
                      <path d="M 1 0.5 L 5 3 L 1 5.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className="inline-flex items-center">{child(n.body, basePath)}</span>
                </span>
              );
              break;
            case 'group': {
              const isGroupActive = activePath(basePath);
              view = (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    onCursorChange({ path: basePath, index: n.body.length });
                  }}
                  className={`inline-flex items-center mx-0.5 px-1.5 py-0.5 rounded-lg border border-dashed transition-colors ${
                    isGroupActive
                      ? 'border-[#0E7490] bg-[#0E7490]/15 dark:border-[#2DD4BF] dark:bg-[#14B8A6]/20'
                      : 'border-[#0E7490]/65 bg-[#0E7490]/5 dark:border-[#2DD4BF]/55 dark:bg-[#14B8A6]/10'
                  }`}
                >
                  {child(n.body, basePath, compact, true)}
                </span>
              );
              break;
            }
            case 'abs':
              view = (
                <span onClick={target} className="inline-flex items-stretch mx-0.5">
                  <span aria-hidden="true" className="w-[1.5px] shrink-0 self-stretch bg-current" />
                  <span className="inline-flex items-center px-1">{child(n.body, basePath)}</span>
                  <span aria-hidden="true" className="w-[1.5px] shrink-0 self-stretch bg-current" />
                </span>
              );
              break;
            case 'paren': {
              const isSquare = n.bracket === 'square';
              view = (
                <span onClick={target} className="inline-flex items-stretch mx-0.5">
                  {isSquare ? (
                    <span aria-hidden="true" className="w-1.5 shrink-0 self-stretch border-y-[1.5px] border-l-[1.5px] border-current" />
                  ) : (
                    <span className="relative w-[0.32em] min-w-[4px] shrink-0 self-stretch">
                      <svg viewBox="0 0 10 40" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible pointer-events-none" aria-hidden="true">
                        <path d="M 8.5 1 Q 1.5 20 8.5 39" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                      </svg>
                    </span>
                  )}
                  <span className="inline-flex items-center px-0.5">{child(n.body, basePath)}</span>
                  {isSquare ? (
                    <span aria-hidden="true" className="w-1.5 shrink-0 self-stretch border-y-[1.5px] border-r-[1.5px] border-current" />
                  ) : (
                    <span className="relative w-[0.32em] min-w-[4px] shrink-0 self-stretch">
                      <svg viewBox="0 0 10 40" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible pointer-events-none" aria-hidden="true">
                        <path d="M 1.5 1 Q 8.5 20 1.5 39" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                      </svg>
                    </span>
                  )}
                </span>
              );
              break;
            }
            case 'diff': {
              const targetPath = [...path, `${i}:target`];
              const varPath = [...path, `${i}:variable`];
              view = (
                <span onClick={target} className="inline-flex items-center align-middle mx-1">
                  <span className="inline-flex flex-col items-center align-middle text-center">
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onCursorChange({ path: targetPath, index: n.target.length });
                      }}
                      className="min-w-5 border-b-2 border-current px-1 text-center"
                    >
                      d
                    </span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onCursorChange({ path: varPath, index: n.variable?.length ?? 0 });
                      }}
                      className="min-w-5 px-1 text-center inline-flex items-center"
                    >
                      <span className="font-sans not-italic">d</span>
                      {n.variable !== undefined ? child(n.variable, varPath, true) : <span className="font-sans not-italic">x</span>}
                    </span>
                  </span>
                  <span className="ml-1 inline-flex items-center">{child(n.target, targetPath)}</span>
                </span>
              );
              break;
            }
            case 'integral': {
              const targetPath = [...path, `${i}:target`];
              const varPath = [...path, `${i}:variable`];
              view = (
                <span onClick={target} className="inline-flex items-stretch mx-0.5">
                  <span className="relative inline-block w-[0.65em] min-w-[10px] min-h-[1.65em] shrink-0 self-stretch mr-0.5">
                    <svg viewBox="0 0 20 60" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible pointer-events-none" aria-hidden="true">
                      <path d="M 16 7 C 14 2 11 3 10.5 12 L 9.5 48 C 9 57 6 58 4 53" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                    </svg>
                  </span>
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      onCursorChange({ path: targetPath, index: n.target.length });
                    }}
                    className="self-center inline-flex items-center px-1"
                  >
                    {child(n.target, targetPath)}
                  </span>
                  <span className="self-end inline-flex items-center ml-1 pb-[0.08em] text-[1em] leading-none not-italic">
                    <span className="mr-0.5">d</span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onCursorChange({ path: varPath, index: n.variable?.length ?? 0 });
                      }}
                      className="inline-flex items-center"
                    >
                      {n.variable !== undefined ? child(n.variable, varPath, true) : <span>x</span>}
                    </span>
                  </span>
                </span>
              );
              break;
            }
            case 'sum': {
              const topPath = [...path, `${i}:top`];
              const fromVarPath = [...path, `${i}:fromVar`];
              const fromValPath = [...path, `${i}:fromVal`];
              const targetPath = [...path, `${i}:target`];
              view = (
                <span onClick={target} className="inline-flex items-center align-middle mx-1">
                  <span className="inline-flex flex-col items-center text-center">
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onCursorChange({ path: topPath, index: n.top.length });
                      }}
                      className="text-[0.65em] leading-none mb-0.5"
                    >
                      {child(n.top, topPath, true)}
                    </span>
                    <span className="font-serif text-2xl leading-none">Σ</span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onCursorChange({ path: fromVarPath, index: n.fromVar.length });
                      }}
                      className="text-[0.65em] leading-none mt-0.5 inline-flex items-center gap-0.5"
                    >
                      <span className="inline-flex items-center">{child(n.fromVar, fromVarPath, true)}</span>
                      <span>{n.symbol ?? '='}</span>
                      <span
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onCursorChange({ path: fromValPath, index: n.fromVal.length });
                        }}
                        className="inline-flex items-center"
                      >
                        {child(n.fromVal, fromValPath, true)}
                      </span>
                    </span>
                  </span>
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      onCursorChange({ path: targetPath, index: n.target.length });
                    }}
                    className="inline-flex items-center ml-1.5"
                  >
                    {child(n.target, targetPath)}
                  </span>
                </span>
              );
              break;
            }
            case 'limit': {
              const varPath = [...path, `${i}:variable`];
              const toPath = [...path, `${i}:to`];
              const targetPath = [...path, `${i}:target`];
              view = (
                <span onClick={target} className="inline-flex items-center align-middle mx-1">
                  <span className="inline-flex flex-col items-center text-center font-sans">
                    <span className="text-sm font-medium leading-tight">lim</span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onCursorChange({ path: varPath, index: n.variable.length });
                      }}
                      className="text-[0.65em] leading-none mt-0.5 inline-flex items-center gap-0.5 font-serif italic"
                    >
                      <span className="inline-flex items-center">{child(n.variable, varPath, true)}</span>
                      <span className="not-italic font-sans">→</span>
                      <span
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onCursorChange({ path: toPath, index: n.to.length });
                        }}
                        className="inline-flex items-center"
                      >
                        {child(n.to, toPath, true)}
                      </span>
                    </span>
                  </span>
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      onCursorChange({ path: targetPath, index: n.target.length });
                    }}
                    className="inline-flex items-center ml-1.5"
                  >
                    {child(n.target, targetPath)}
                  </span>
                </span>
              );
              break;
            }
            case 'func': {
              const funcBasePath = [...path, `${i}:base`];
              const funcArgPath = [...path, `${i}:arg`];
              const prevNode = i > 0 ? slot[i - 1] : undefined;
              const prevIsOp =
                prevNode?.type === 'char' &&
                ['=', '<', '>', '≤', '≥', '≈', '≠', '+', '−', '-', '·', '×', '±', ',', ' '].includes(prevNode.value);
              const funcLeadingClass = !prevNode || prevIsOp
                ? ''
                : prevNode.type === 'sub' || prevNode.type === 'sup'
                  ? 'ml-[0.34em]'
                  : 'ml-[0.24em]';
              const nextNode = i + 1 < slot.length ? slot[i + 1] : undefined;
              const hasSup = nextNode?.type === 'sup';
              const supPath = hasSup ? [...path, `${i + 1}:body`] : [];

              view = (
                <span onClick={target} className={`inline-flex items-center not-italic whitespace-nowrap ${funcLeadingClass}`}>
                  <span className="inline-flex self-center font-sans font-medium whitespace-nowrap">
                    <span>{n.name}</span>
                    {n.base !== undefined && (
                      <sub
                        onClick={(e) => {
                          e.stopPropagation();
                          onCursorChange({ path: funcBasePath, index: n.base!.length });
                        }}
                        className="text-[0.68em] leading-none not-italic font-sans font-normal ml-[0.04em]"
                        style={{ verticalAlign: '-0.22em' }}
                      >
                        {child(n.base, funcBasePath, true)}
                      </sub>
                    )}
                    {hasSup && nextNode && nextNode.type === 'sup' && (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          onCursorChange({ path: supPath, index: nextNode.body.length });
                        }}
                        className="relative -top-[0.42em] ml-[0.04em] text-[0.68em] leading-none inline-flex items-center not-italic font-sans font-normal"
                      >
                        {child(nextNode.body, supPath, true)}
                      </span>
                    )}
                  </span>
                  <span className={`inline-flex items-stretch ${n.base !== undefined || hasSup ? 'ml-[0.08em]' : 'ml-[1px]'} mr-[1px]`}>
                    <span className="relative w-[0.32em] min-w-[4px] shrink-0 self-stretch">
                      <svg viewBox="0 0 10 40" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible pointer-events-none" aria-hidden="true">
                        <path d="M 8.5 1 Q 1.5 20 8.5 39" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                      </svg>
                    </span>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onCursorChange({ path: funcArgPath, index: n.arg.length });
                      }}
                      className="inline-flex items-center px-0.5"
                    >
                      {child(n.arg, funcArgPath)}
                    </span>
                    <span className="relative w-[0.32em] min-w-[4px] shrink-0 self-stretch">
                      <svg viewBox="0 0 10 40" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible pointer-events-none" aria-hidden="true">
                        <path d="M 1.5 1 Q 8.5 20 1.5 39" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                      </svg>
                    </span>
                  </span>
                </span>
              );
              break;
            }
          }
          return (
            <Fragment key={i}>
              {caret(path, i)}
              {view}
            </Fragment>
          );
        })}
        {caret(path, slot.length)}
      </span>
    );
  };

  return (
    <div
      ref={scrollRef}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCursorChange({ path: [], index: ast.length });
      }}
      className={`relative flex ${minHeightClass} items-center overflow-x-auto overflow-y-auto overscroll-x-contain rounded-2xl border border-[#D8ECEE] bg-white py-6 ${textSizeClass} text-black shadow-sm dark:border-[#243D42] dark:bg-[#162629] dark:text-white`}
    >
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) onCursorChange({ path: [], index: ast.length });
        }}
        className="shrink-0 w-max min-w-full flex items-center justify-center px-5"
      >
        {ast.length === 0 && placeholder ? (
          <span className="inline-flex items-center gap-2">
            {caret([], 0)}
            <span className="text-sm font-sans text-[#8FA9AD]">{placeholder}</span>
          </span>
        ) : (
          renderSlot(ast, [])
        )}
      </div>
    </div>
  );
}
