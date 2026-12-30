import React, { useLayoutEffect, useRef, useState } from 'react';
import { MathNode, MathFuncNode } from '../types/models';

interface MathRendererProps {
  nodes: MathNode[];
  className?: string;
}

export const MathRenderer: React.FC<MathRendererProps> = ({ nodes, className = '' }) => {
  if (!nodes || nodes.length === 0) return <span className="text-gray-400">□</span>;

  return (
    <span className={`inline-flex items-center flex-nowrap whitespace-nowrap gap-x-0 font-serif italic text-base sm:text-lg ${className}`}>
      {renderNodesList(nodes)}
    </span>
  );
};


interface AutoFitBoxProps {
  children: React.ReactNode;
  className?: string;
  innerClassName?: string;
  minScale?: number;
  depsKey?: string | number;
}

export const AutoFitBox: React.FC<AutoFitBoxProps> = ({
  children,
  className = '',
  innerClassName = '',
  minScale = 0.32,
  depsKey,
}) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const measure = () => {
      const cs = getComputedStyle(outer);
      const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const avail = outer.clientWidth - padX - 4;
      const needed = inner.scrollWidth;
      if (avail <= 0 || needed <= 0) {
        setScale(1);
        return;
      }
      const next = needed > avail ? Math.max(minScale, avail / needed) : 1;
      setScale((prev) => (Math.abs(prev - next) > 0.01 ? next : prev));
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(outer);
    ro?.observe(inner);
    return () => ro?.disconnect();
  }, [depsKey, minScale]);

  return (
    <div
      ref={outerRef}
      className={'w-full flex items-center justify-center overflow-hidden ' + className}
    >
      <div
        ref={innerRef}
        className={'inline-flex flex-nowrap items-center justify-center w-max shrink-0 py-1 ' + innerClassName}
        style={scale < 1 ? { transform: 'scale(' + scale + ')', transformOrigin: 'center center' } : undefined}
      >
        {children}
      </div>
    </div>
  );
};

interface UnitRendererProps {
  unit?: string;
  className?: string;
}

export const UnitRenderer: React.FC<UnitRendererProps> = ({ unit, className = '' }) => {
  if (!unit || !unit.trim() || ['-', '—', '–'].includes(unit.trim())) return null;
  const source = unit.trim().replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, value => `^(${value.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]/g, char => (({ '⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁻':'-' } as Record<string,string>)[char] ?? char))})`);
  const renderText = (value: string) => {
    const parts = value.split(/(\^\([^)]*\)|\^-?\d+)/g).filter(Boolean);
    return parts.map((part, index) => {
      const power = part.match(/^\^\((.*)\)$|^\^(-?\d+)$/);
      return power
        ? <sup key={index} className="text-[0.7em] leading-none">{(power[1] ?? power[2]).replace(/-/g, '−')}</sup>
        : <span key={index}>{part}</span>;
    });
  };
  const pieces: Array<{ type: 'text' | 'fraction'; value: string; denominator?: string }> = [];
  let cursor = 0;
  while (cursor < source.length) {
    const start = source.indexOf('frac(', cursor);
    if (start < 0) { pieces.push({ type: 'text', value: source.slice(cursor) }); break; }
    if (start > cursor) pieces.push({ type: 'text', value: source.slice(cursor, start) });
    let depth = 1, end = start + 5, comma = -1;
    for (; end < source.length && depth > 0; end++) {
      const char = source[end];
      if (char === '(') depth++;
      else if (char === ')') depth--;
      else if (char === ',' && depth === 1 && comma < 0) comma = end;
    }
    if (depth !== 0 || comma < 0) { pieces.push({ type: 'text', value: source.slice(start) }); cursor = source.length; break; }
    pieces.push({ type: 'fraction', value: source.slice(start + 5, comma), denominator: source.slice(comma + 1, end - 1) });
    cursor = end;
  }
  if (!pieces.length) pieces.push({ type: 'text', value: source });
  if (pieces.length === 1 && pieces[0].type === 'text' && !source.includes('/')) {
    return <span className={`inline-flex items-center font-mono text-xs leading-none whitespace-pre text-slate-900 dark:text-slate-100 ${className}`}>{renderText(source)}</span>;
  }
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-1 font-mono text-xs leading-none whitespace-pre text-slate-900 dark:text-slate-100 ${className}`}>
      {pieces.map((piece, index) => {
        if (piece.type === 'fraction') {
          return (
            <span key={index} className="inline-flex flex-col items-center justify-center text-[10px] leading-[1.15]">
              <span className="pb-[1px]">{renderText(piece.value)}</span>
              <span className="w-full h-[1.5px] bg-current my-0.5" />
              <span className="pt-[1px]">{renderText(piece.denominator ?? '')}</span>
            </span>
          );
        }
        const segments = piece.value.split(/(\s*=\s*)/g).filter(Boolean);
        return segments.map((seg, sIdx) => {
          if (seg.trim() === '=') {
            return <span key={`${index}-eq-${sIdx}`} className="px-0.5">=</span>;
          }
          const slash = seg.indexOf('/');
          if (slash >= 0) {
            return (
              <span key={`${index}-sl-${sIdx}`} className="inline-flex flex-col items-center justify-center text-[10px] leading-[1.15]">
                <span className="pb-[1px]">{renderText(seg.slice(0, slash).trim())}</span>
                <span className="w-full h-[1.5px] bg-current my-0.5" />
                <span className="pt-[1px]">{renderText(seg.slice(slash + 1).trim())}</span>
              </span>
            );
          }
          const textVal = pieces.length > 1 ? seg.trim() : seg;
          return textVal ? <span key={`${index}-tx-${sIdx}`}>{renderText(textVal)}</span> : null;
        });
      })}
    </span>
  );
};

function hasMathVector(nodes: MathNode[]): boolean {
  for (const node of nodes) {
    switch (node.type) {
      case 'vec':
        return true;
      case 'symbol':
        if (node.vector) return true;
        if (node.sup && hasMathVector(node.sup)) return true;
        break;
      case 'parens':
      case 'group':
        if (hasMathVector(node.content)) return true;
        if (node.sup && hasMathVector(node.sup)) return true;
        break;
      case 'func':
        if (hasMathVector(node.arg)) return true;
        if (node.sup && hasMathVector(node.sup)) return true;
        break;
      case 'fraction':
        if (hasMathVector(node.num)) return true;
        break;
      case 'diff':
      case 'integral':
      case 'sum':
      case 'limit':
        if (hasMathVector(node.target)) return true;
        break;
      default:
        break;
    }
  }
  return false;
}

function hasMathRoot(nodes: MathNode[]): boolean {
  for (const node of nodes) {
    if (node.type === 'root') return true;
    if ((node.type === 'parens' || node.type === 'vec' || node.type === 'group') && hasMathRoot(node.content)) return true;
    if (node.type === 'fraction' && (hasMathRoot(node.num) || hasMathRoot(node.den))) return true;
  }
  return false;
}

function getFuncLeadingClass(prev: MathNode | undefined): string {
  if (!prev || prev.type === 'operator') return '';
  const hasScript =
    ('sub' in prev && Boolean(prev.sub?.length)) ||
    ('sup' in prev && Boolean(prev.sup?.length));
  return hasScript ? 'ml-[0.34em]' : 'ml-[0.24em]';
}

function renderNodesList(nodes: MathNode[]): React.ReactNode[] {
  const result: React.ReactNode[] = [];
  let i = 0;
  while (i < nodes.length) {
    const node = nodes[i];
    const prev = i > 0 ? nodes[i - 1] : undefined;
    if (i + 1 < nodes.length) {
      const next = nodes[i + 1];
      if (next.type === 'parens' && next.kind === 'round' && next.content.length === 0 && (next.sup || next.sub)) {
        if (node.type === 'func' && next.sup) {
          result.push(renderFuncWithSup(node, next.sup, i, getFuncLeadingClass(prev)));
          i += 2;
          continue;
        }
        if (node.type === 'parens') {
          result.push(renderNode({ ...node, sub: next.sub ?? node.sub, sup: next.sup ?? node.sup }));
          i += 2;
          continue;
        }
        if ((node.type === 'root' || node.type === 'fraction' || node.type === 'vec' || node.type === 'group') && next.sup) {
          result.push(renderNode({ ...node, sup: next.sup }));
          i += 2;
          continue;
        }
      }
    }
    if (node.type === 'func') {
      result.push(renderFuncWithSup(node, node.sup, i, getFuncLeadingClass(prev)));
      i++;
      continue;
    }
    const isUnary =
      i === 0 ||
      (prev?.type === 'operator' && ['=', '<', '>', '≤', '≥', '≈', '≠', '+', '-', '±'].includes(prev.value));
    if (node.type === 'symbol' && node.base === 'exp' && prev && prev.type !== 'operator') {
      result.push(
        <span key={node.id || i} className={`inline-flex items-center ${getFuncLeadingClass(prev)}`}>
          {renderNode(node, isUnary)}
        </span>
      );
      i++;
      continue;
    }
    result.push(renderNode(node, isUnary));
    i++;
  }
  return result;
}

function renderFuncWithSup(
  node: MathFuncNode,
  supNodes: MathNode[] | undefined,
  keyIndex: number,
  leadingClass = '',
): React.ReactNode {
  return (
    <span key={node.id || keyIndex} className={`inline-flex items-center not-italic whitespace-nowrap ${leadingClass}`}>
      <span className="inline-flex items-center font-sans font-medium whitespace-nowrap">
        <span>{node.name}</span>
        {node.base !== undefined && (
          <sub
            className="text-[0.68em] leading-none not-italic font-sans font-normal ml-[0.04em]"
            style={{ verticalAlign: '-0.22em' }}
          >
            {renderNodesList(node.base)}
          </sub>
        )}
      </span>
      {supNodes && (
        <span className="relative -top-[0.42em] ml-[0.04em] text-[0.68em] leading-none not-italic font-sans font-normal inline-flex items-center">
          {renderNodesList(supNodes)}
        </span>
      )}
      <span className={`inline-flex items-stretch ${node.base !== undefined || supNodes ? 'ml-[0.08em]' : 'ml-[1px]'} mr-[1px]`}>
        <svg viewBox="0 0 10 40" preserveAspectRatio="none" className="w-[0.35em] min-w-[6px] shrink-0 self-stretch" aria-hidden="true"><path d="M 8.5 1 Q 1.5 20 8.5 39" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
        <span className="inline-flex items-center px-0.5">{renderNodesList(node.arg)}</span>
        <svg viewBox="0 0 10 40" preserveAspectRatio="none" className="w-[0.35em] min-w-[6px] shrink-0 self-stretch" aria-hidden="true"><path d="M 1.5 1 Q 8.5 20 1.5 39" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
      </span>
    </span>
  );
}

const renderSymbolBase = (base: string): React.ReactNode => {
  if (base === 'ν') {
    return (
      <span className="italic inline-block pr-[0.06em]" style={{ fontFamily: "'Cambria Math', 'STIX Two Math', 'Times New Roman', Georgia, serif" }}>
        ν
      </span>
    );
  }
  return <span className="block not-italic font-medium leading-none">{base}</span>;
};

function renderSupSub(sub?: MathNode[], sup?: MathNode[]): React.ReactNode {
  if (sub && sup) {
    return (
      <span className="inline-flex flex-col justify-between items-start ml-[0.06em] leading-none not-italic font-sans font-normal self-center">
        <span className="text-[0.65em] leading-none mb-[0.15em] inline-flex items-center">
          {renderNodesList(sup)}
        </span>
        <span className="text-[0.65em] leading-none mt-[0.1em] inline-flex items-center">
          {renderNodesList(sub)}
        </span>
      </span>
    );
  }
  return (
    <>
      {sub && (
        <span className="relative top-[0.32em] ml-[0.04em] text-[0.68em] leading-none not-italic font-sans font-normal inline-flex items-center">
          {renderNodesList(sub)}
        </span>
      )}
      {sup && (
        <span className="relative -top-[0.42em] ml-[0.04em] text-[0.68em] leading-none not-italic font-sans font-normal inline-flex items-center">
          {renderNodesList(sup)}
        </span>
      )}
    </>
  );
}

function renderNode(node: MathNode, isUnary = false): React.ReactNode {
  switch (node.type) {
    case 'symbol': {
      const baseEl = node.vector ? (
        <span className="relative inline-block leading-none">
          <span
            aria-hidden="true"
            className="absolute left-1/2 -translate-x-1/2 bottom-full mb-[0.06em] w-[90%] min-w-[0.85em] inline-flex items-center pointer-events-none select-none"
          >
            <span className="h-[1.3px] flex-1 bg-current rounded-full" />
            <svg viewBox="0 0 6 6" className="w-[0.34em] h-[0.34em] -ml-[2px] shrink-0 overflow-visible">
              <path d="M 1 0.5 L 5 3 L 1 5.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          {renderSymbolBase(node.base)}
        </span>
      ) : (
        renderSymbolBase(node.base)
      );

      const prefixEl = node.prefix ? (
        <span className="not-italic font-medium leading-none">{node.prefix}</span>
      ) : null;

      return (
        <span key={node.id} className="inline-flex items-center align-middle">
          {node.abs ? (
            <span className="inline-flex items-center align-middle mx-0.5">
              <span className="inline-flex items-stretch">
                <span aria-hidden="true" className="w-[1.5px] shrink-0 self-stretch bg-current" />
                <span className="inline-flex items-center px-1">
                  {prefixEl}
                  {baseEl}
                  {node.sub && (
                    <span className="relative top-[0.32em] ml-[0.04em] text-[0.68em] leading-none not-italic font-sans font-normal inline-flex items-center">
                      {renderNodesList(node.sub)}
                    </span>
                  )}
                </span>
                <span aria-hidden="true" className="w-[1.5px] shrink-0 self-stretch bg-current" />
              </span>
              {node.sup && (
                <span className="relative -top-[0.42em] ml-[0.04em] text-[0.68em] leading-none not-italic font-sans font-normal inline-flex items-center">
                  {renderNodesList(node.sup)}
                </span>
              )}
            </span>
          ) : (
            <span className="inline-flex items-center">
              {prefixEl}
              {baseEl}
              {renderSupSub(node.sub, node.sup)}
            </span>
          )}
        </span>
      );
    }

    case 'group': {
      return (
        <span key={node.id} className="inline-flex items-center align-middle">
          <span className="inline-flex items-center">{renderNodesList(node.content)}</span>
          {renderSupSub(node.sub, node.sup)}
        </span>
      );
    }

    case 'vec': {
      return (
        <span key={node.id} className="inline-flex items-center align-middle">
          <span className="relative inline-flex items-center leading-none px-0.5">
            <span
              aria-hidden="true"
              className="absolute left-1/2 -translate-x-1/2 bottom-full mb-[0.06em] w-[92%] min-w-[0.85em] inline-flex items-center pointer-events-none select-none"
            >
              <span className="h-[1.3px] flex-1 bg-current rounded-full" />
              <svg viewBox="0 0 6 6" className="w-[0.34em] h-[0.34em] -ml-[2px] shrink-0 overflow-visible">
                <path d="M 1 0.5 L 5 3 L 1 5.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="inline-flex items-center">{renderNodesList(node.content)}</span>
          </span>
          {renderSupSub(node.sub, node.sup)}
        </span>
      );
    }

    case 'operator': {
      const displayValue = node.value === '-' ? '−' : node.value;
      if (isUnary && ['-', '−', '+', '±'].includes(node.value)) {
        return (
          <span key={node.id} className="not-italic pl-0 pr-[2px] font-sans whitespace-nowrap">
            {displayValue}
          </span>
        );
      }
      const isMul = node.value === '·' || node.value === '×';
      const isRel = ['=', '<', '>', '≤', '≥', '≈', '≠'].includes(node.value);
      const isAdd = ['+', '-', '−', '±'].includes(node.value);
      const paddingClass = isMul ? 'px-[3px]' : isRel ? 'px-[4.5px]' : isAdd ? 'px-[4.8px]' : 'px-0.5';
      return (
        <span key={node.id} className={`not-italic ${paddingClass} font-sans whitespace-nowrap`}>
          {displayValue}
        </span>
      );
    }

    case 'fraction': {
      const denHasVec = hasMathVector(node.den);
      const fracEl = (
        <span className="inline-grid grid-rows-[1fr_auto_1fr] justify-items-center align-middle mx-0.5 px-0.5 my-0.5 whitespace-nowrap text-[0.88em]">
          <span className="self-end inline-flex items-center justify-center pt-[0.35em] pb-0.5 px-1.5 text-center">
            {renderNodesList(node.num)}
          </span>
          <span aria-hidden="true" className="w-full justify-self-stretch h-[1.5px] bg-current my-[1px]" />
          <span className={`self-start inline-flex items-center justify-center ${denHasVec ? 'pt-[0.58em]' : 'pt-1'} px-1.5 text-center`}>
            {renderNodesList(node.den)}
          </span>
        </span>
      );
      if (!node.sup) return <React.Fragment key={node.id}>{fracEl}</React.Fragment>;
      return (
        <span key={node.id} className="inline-flex items-center align-middle">
          {fracEl}
          {renderSupSub(undefined, node.sup)}
        </span>
      );
    }

    case 'root': {
      return (
        <span key={node.id} className="inline-flex items-center ml-0.5 mr-0.5 align-middle whitespace-nowrap">
          {node.index && (
            <span className="z-10 self-start pt-[0.06em] text-[0.6em] leading-none not-italic font-sans mr-[-0.18em]">
              {node.index.length ? renderNodesList(node.index) : <span className="inline-block h-3 w-3 rounded-sm border border-dashed border-current" />}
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
            <span className={`inline-flex items-center border-t-[1.5px] border-current ${hasMathVector(node.content) ? 'pt-[0.52em]' : hasMathRoot(node.content) ? 'pt-[0.28em]' : 'pt-[2px]'} pl-[2px] pr-[3px] leading-none`}>
              {renderNodesList(node.content)}
            </span>
          </span>
          {node.sup && renderSupSub(undefined, node.sup)}
        </span>
      );
    }

    case 'parens': {
      const isSquare = node.kind === 'square';
      const isAbs = node.kind === 'abs';
      return (
        <span key={node.id} className="inline-flex items-center align-middle mx-0.5">
          <span className="inline-flex items-stretch">
            {isAbs ? (
              <span aria-hidden="true" className="w-[1.5px] shrink-0 self-stretch bg-current" />
            ) : isSquare ? (
              <span aria-hidden="true" className="w-1.5 shrink-0 self-stretch border-y-[1.5px] border-l-[1.5px] border-current" />
            ) : (
              <svg viewBox="0 0 10 40" preserveAspectRatio="none" className="w-[0.35em] min-w-[6px] shrink-0 self-stretch" aria-hidden="true"><path d="M 8.5 1 Q 1.5 20 8.5 39" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
            )}
            <span className={`inline-flex items-center ${isAbs ? 'px-1' : 'px-0.5'}`}>
              {renderNodesList(node.content)}
            </span>
            {isAbs ? (
              <span aria-hidden="true" className="w-[1.5px] shrink-0 self-stretch bg-current" />
            ) : isSquare ? (
              <span aria-hidden="true" className="w-1.5 shrink-0 self-stretch border-y-[1.5px] border-r-[1.5px] border-current" />
            ) : (
              <svg viewBox="0 0 10 40" preserveAspectRatio="none" className="w-[0.35em] min-w-[6px] shrink-0 self-stretch" aria-hidden="true"><path d="M 1.5 1 Q 8.5 20 1.5 39" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
            )}
          </span>
          {renderSupSub(node.sub, node.sup)}
        </span>
      );
    }

    case 'diff': {
      return (
        <span key={node.id} className="inline-flex items-center align-middle mx-1 whitespace-nowrap">
          <span className="inline-flex flex-col items-center text-center">
            <span className="border-b-[1.5px] border-current px-1 pb-0.5 font-sans not-italic">
              d
            </span>
            <span className="px-1 pt-0.5 inline-flex items-center">
              <span className="font-sans not-italic">d</span>
              {node.variable ? renderNodesList(node.variable) : <span className="font-sans not-italic">x</span>}
            </span>
          </span>
          {node.target.length > 0 && (
            <span className="ml-1 inline-flex items-center">
              {renderNodesList(node.target)}
            </span>
          )}
        </span>
      );
    }

    case 'integral': {
      return (
        <span key={node.id} className="inline-flex items-stretch mx-0.5">
          <span className="relative inline-block w-[0.65em] min-w-[10px] min-h-[1.65em] shrink-0 self-stretch mr-0.5">
            <svg viewBox="0 0 20 60" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible pointer-events-none" aria-hidden="true">
              <path d="M 16 7 C 14 2 11 3 10.5 12 L 9.5 48 C 9 57 6 58 4 53" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </svg>
          </span>
          <span className="self-center inline-flex items-center">
            {renderNodesList(node.target)}
          </span>
          <span className="self-end inline-flex items-center ml-1 pb-[0.08em] text-[1em] leading-none not-italic">
            <span className="font-serif italic mr-0.5">d</span>
            <span>{node.variable ? renderNodesList(node.variable) : 'x'}</span>
          </span>
        </span>
      );
    }

    case 'sum': {
      return (
        <span key={node.id} className="inline-flex items-center align-middle mx-1 whitespace-nowrap">
          <span className="inline-flex flex-col items-center text-center">
            <span className="text-[0.65em] leading-none mb-0.5">
              {renderNodesList(node.top)}
            </span>
            <span className="font-serif text-2xl leading-none">Σ</span>
            <span className="text-[0.65em] leading-none mt-0.5 inline-flex items-center gap-0.5">
              <span>{renderNodesList(node.fromVar)}</span>
              <span>{node.symbol ?? '='}</span>
              <span>{renderNodesList(node.fromVal)}</span>
            </span>
          </span>
          <span className="inline-flex items-center ml-1.5">
            {renderNodesList(node.target)}
          </span>
        </span>
      );
    }

    case 'limit': {
      return (
        <span key={node.id} className="inline-flex items-center align-middle mx-1 whitespace-nowrap">
          <span className="inline-flex flex-col items-center text-center font-sans">
            <span className="text-sm font-medium leading-tight">lim</span>
            <span className="text-[0.65em] leading-none mt-0.5 inline-flex items-center gap-0.5 font-serif italic">
              <span>{renderNodesList(node.variable)}</span>
              <span className="not-italic font-sans">→</span>
              <span>{renderNodesList(node.to)}</span>
            </span>
          </span>
          <span className="inline-flex items-center ml-1.5">
            {renderNodesList(node.target)}
          </span>
        </span>
      );
    }

    case 'func': {
      return renderFuncWithSup(node, node.sup, 0);
    }

    default:
      return null;
  }
}
