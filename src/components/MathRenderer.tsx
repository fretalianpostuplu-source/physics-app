import React from 'react';
import { MathNode } from '../types/models';

interface MathRendererProps {
  nodes: MathNode[];
  className?: string;
}

export const MathRenderer: React.FC<MathRendererProps> = ({ nodes, className = '' }) => {
  if (!nodes || nodes.length === 0) return <span className="text-gray-400">□</span>;

  return (
    <span className={`inline-flex items-center flex-wrap gap-x-1 font-serif italic text-base sm:text-lg ${className}`}>
      {renderNodesList(nodes)}
    </span>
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
      return power ? <sup key={index} className="text-[0.7em] leading-none">{power[1] ?? power[2]}</sup> : <span key={index}>{part}</span>;
    });
  };
  const pieces: Array<{ type:'text'|'fraction'; value:string; denominator?:string }> = [];
  let cursor=0;
  while(cursor<source.length){
    const start=source.indexOf('frac(',cursor);
    if(start<0){pieces.push({type:'text',value:source.slice(cursor)});break;}
    if(start>cursor)pieces.push({type:'text',value:source.slice(cursor,start)});
    let depth=1,end=start+5,comma=-1;
    for(;end<source.length&&depth>0;end++){
      const char=source[end];
      if(char==='(')depth++;
      else if(char===')')depth--;
      else if(char===','&&depth===1&&comma<0)comma=end;
    }
    if(depth!==0||comma<0){pieces.push({type:'text',value:source.slice(start)});cursor=source.length;break;}
    pieces.push({type:'fraction',value:source.slice(start+5,comma),denominator:source.slice(comma+1,end-1)});
    cursor=end;
  }
  if(!pieces.length)pieces.push({type:'text',value:source});
  if(pieces.length===1&&pieces[0].type==='text'&& !source.includes('/')) return <span className={`inline-flex items-center font-mono text-xs leading-none whitespace-pre text-slate-900 dark:text-slate-100 ${className}`}>{renderText(source)}</span>;
  return <span className={`inline-flex flex-wrap items-center gap-x-1 font-mono text-xs leading-none whitespace-pre text-slate-900 dark:text-slate-100 ${className}`}>
    {pieces.map((piece,index)=>{
      if(piece.type==='fraction')return <span key={index} className="inline-flex flex-col items-center justify-center text-[10px] leading-[1.15]"><span className="pb-[1px]">{renderText(piece.value)}</span><span className="w-full h-[1.5px] bg-current my-0.5" /><span className="pt-[1px]">{renderText(piece.denominator??'')}</span></span>;
      const slash=piece.value.indexOf('/');
      if(slash>=0)return <span key={index} className="inline-flex flex-col items-center justify-center text-[10px] leading-[1.15]"><span className="pb-[1px]">{renderText(piece.value.slice(0,slash).trim())}</span><span className="w-full h-[1.5px] bg-current my-0.5" /><span className="pt-[1px]">{renderText(piece.value.slice(slash+1).trim())}</span></span>;
      return <span key={index}>{renderText(piece.value)}</span>;
    })}
  </span>;
};

function renderNodesList(nodes: MathNode[]): React.ReactNode[] {
  const result: React.ReactNode[] = [];
  let i = 0;
  while (i < nodes.length) {
    const node = nodes[i];
    if (node.type === 'func' && i + 1 < nodes.length) {
      const next = nodes[i + 1];
      if (next.type === 'parens' && next.sup && next.content.length === 0) {
        result.push(renderFuncWithSup(node, next.sup, i));
        i += 2;
        continue;
      }
    }
    result.push(renderNode(node));
    i++;
  }
  return result;
}

function renderFuncWithSup(node: MathFuncNode, supNodes: MathNode[], keyIndex: number): React.ReactNode {
  return (
    <span key={node.id || keyIndex} className="inline-flex items-center align-middle mx-0.5 not-italic whitespace-nowrap py-[0.3em]">
      <span className="font-sans font-medium whitespace-nowrap">
        {node.name}
      </span>
      {node.base && (
        <sub
          className="text-[0.68em] leading-none not-italic font-sans font-normal ml-[0.04em]"
          style={{ verticalAlign: '-0.22em' }}
        >
          {node.base.map(n => renderNode(n))}
        </sub>
      )}
      <span className="inline-block self-start -mt-[0.3em] text-[0.72em] leading-none not-italic font-sans font-normal ml-[0.04em]">
        {supNodes.map(n => renderNode(n))}
      </span>
      <span className="font-sans not-italic ml-0.5">(</span>
      <span className="inline-flex items-center">{node.arg.map(n => renderNode(n))}</span>
      <span className="font-sans not-italic">)</span>
    </span>
  );
}

function renderNode(node: MathNode): React.ReactNode {
  switch (node.type) {
    case 'symbol': {
      const baseEl = node.vector ? (
        <span
          className={`inline-block text-center leading-none align-baseline ${!node.sub ? 'pb-[0.26em]' : ''}`}
        >
          <span className="flex justify-center mb-[0.08em]" aria-hidden="true">
            <svg
              viewBox="0 0 14 6"
              className="w-[0.78em] h-[0.34em] text-current overflow-visible"
            >
              <path
                d="M1 3.5H12.5M9.5 1L12.8 3.5L9.5 5.8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.35"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="block not-italic font-medium leading-none">{node.base}</span>
        </span>
      ) : (
        <span className="not-italic font-medium leading-none">{node.base}</span>
      );

      const renderSub = () =>
        node.sub ? (
          <span className="inline-block self-end -mb-[0.3em] text-[0.72em] leading-none not-italic font-sans font-normal ml-[0.04em]">
            {node.sub.map(n => renderNode(n))}
          </span>
        ) : null;

      const renderSup = () =>
        node.sup ? (
          <span className="inline-block self-start -mt-[0.3em] text-[0.72em] leading-none not-italic font-sans font-normal ml-[0.04em]">
            {node.sup.map(n => renderNode(n))}
          </span>
        ) : null;

      return (
        <span key={node.id} className="inline-flex items-center align-middle">
          {node.abs ? (
            <span className="inline-flex items-stretch mx-0.5">
              <span aria-hidden="true" className="w-[1.5px] shrink-0 self-stretch bg-current" />
              <span className="inline-flex items-center px-1">
                <span className="inline-block">
                  {baseEl}
                  {renderSub()}
                </span>
              </span>
              <span aria-hidden="true" className="w-[1.5px] shrink-0 self-stretch bg-current" />
              {renderSup()}
            </span>
          ) : (
            <span className={`inline-flex items-center ${node.sup || node.sub ? 'py-[0.3em]' : ''}`}>
              {baseEl}
              {node.sub && node.sup ? (
                <span className="inline-flex flex-col justify-center align-middle text-[0.72em] leading-[1.05] not-italic font-sans font-normal ml-[0.04em]">
                  <span className="self-start -mt-[0.3em]">{node.sup.map(n => renderNode(n))}</span>
                  <span className="self-end -mb-[0.3em]">{node.sub.map(n => renderNode(n))}</span>
                </span>
              ) : (
                <>
                  {renderSub()}
                  {renderSup()}
                </>
              )}
            </span>
          )}
        </span>
      );
    }

    case 'operator': {
      return (
        <span
          key={node.id}
          className="not-italic px-0.5 font-sans whitespace-nowrap"
        >
          {node.value}
        </span>
      );
    }

    case 'fraction': {
      return (
        <span
          key={node.id}
          className="inline-flex flex-col items-center align-middle text-center mx-0.5 px-0.5 my-0.5 whitespace-nowrap"
        >
          <span className="pb-0.5 px-1.5 flex items-center justify-center">
            {node.num.map(n => renderNode(n))}
          </span>
          <span className="w-full h-[1.5px] bg-current my-0.5" />
          <span className="pt-0.5 px-1.5 flex items-center justify-center">
            {node.den.map(n => renderNode(n))}
          </span>
        </span>
      );
    }

    case 'root': {
      return (
        <span key={node.id} className="inline-flex items-center ml-0.5 mr-0.5 align-middle whitespace-nowrap">
          {node.index && (
            <span className="z-10 self-start -translate-y-1 text-[0.65em] leading-none not-italic font-sans mr-[-4px]">
              {node.index.length ? node.index.map(n => renderNode(n)) : <span className="inline-block h-3 w-3 rounded-sm border border-dashed border-current" />}
            </span>
          )}
          <span className="inline-flex items-stretch">
            <svg
              viewBox="0 0 14 40"
              preserveAspectRatio="none"
              className="relative z-10 w-3 shrink-0 self-stretch mt-[0.75px] overflow-visible pointer-events-none"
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
            <span className="inline-flex items-center border-t-[1.5px] border-current mt-0 pt-0.5 pl-0.5 pr-1">
              {node.content.map(n => renderNode(n))}
            </span>
          </span>
        </span>
      );
    }

    case 'parens': {
      const isSquare = node.kind === 'square';
      const isAbs = node.kind === 'abs';
      return (
        <span key={node.id} className={`inline-flex items-center align-middle mx-0.5 ${node.sup ? 'pt-[0.45em]' : ''}`}>
          <span className="inline-flex items-stretch">
            {isAbs ? (
              <span aria-hidden="true" className="w-[1.5px] shrink-0 self-stretch bg-current" />
            ) : isSquare ? (
              <span aria-hidden="true" className="w-1.5 shrink-0 self-stretch border-y-[1.5px] border-l-[1.5px] border-current" />
            ) : (
              <svg viewBox="0 0 10 40" preserveAspectRatio="none" className="w-2 shrink-0 self-stretch" aria-hidden="true"><path d="M 8.5 1 Q 1.5 20 8.5 39" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
            )}
            <span className={`inline-flex items-center ${isAbs ? 'px-1' : 'px-0.5'}`}>
              {node.content.map(n => renderNode(n))}
            </span>
            {isAbs ? (
              <span aria-hidden="true" className="w-[1.5px] shrink-0 self-stretch bg-current" />
            ) : isSquare ? (
              <span aria-hidden="true" className="w-1.5 shrink-0 self-stretch border-y-[1.5px] border-r-[1.5px] border-current" />
            ) : (
              <svg viewBox="0 0 10 40" preserveAspectRatio="none" className="w-2 shrink-0 self-stretch" aria-hidden="true"><path d="M 1.5 1 Q 8.5 20 1.5 39" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
            )}
          </span>
          {node.sup && (
            <span className="inline-block self-start -mt-[0.45em] text-[0.72em] leading-none not-italic font-sans font-normal ml-[0.04em]">
              {node.sup.map(n => renderNode(n))}
            </span>
          )}
        </span>
      );
    }

    case 'diff': {
      return (
        <span key={node.id} className="inline-flex items-center align-middle mx-1 whitespace-nowrap">
          <span className="inline-flex flex-col items-center text-center">
            <span className="border-b-[1.5px] border-current px-1 pb-0.5">
              {node.target.length ? node.target.map(n => renderNode(n)) : <span>d</span>}
            </span>
            <span className="px-1 pt-0.5 inline-flex items-center">
              <span className="font-sans not-italic">d</span>
              {node.variable ? node.variable.map(n => renderNode(n)) : <span className="font-sans not-italic">x</span>}
            </span>
          </span>
        </span>
      );
    }

    case 'integral': {
      return (
        <span key={node.id} className="inline-flex items-center align-middle mx-1 whitespace-nowrap">
          <span className="font-serif text-2xl mx-0.5">∫</span>
          <span className="inline-flex items-center px-1">
            {node.target.map(n => renderNode(n))}
          </span>
          <span className="inline-flex items-center ml-1 font-sans not-italic text-sm">
            <span className="font-serif italic mr-0.5">d</span>
            <span>{node.variable ? node.variable.map(n => renderNode(n)) : 'x'}</span>
          </span>
        </span>
      );
    }

    case 'sum': {
      return (
        <span key={node.id} className="inline-flex items-center align-middle mx-1 whitespace-nowrap">
          <span className="inline-flex flex-col items-center text-center">
            <span className="text-[0.65em] leading-none mb-0.5">
              {node.top.map(n => renderNode(n))}
            </span>
            <span className="font-serif text-2xl leading-none">Σ</span>
            <span className="text-[0.65em] leading-none mt-0.5 inline-flex items-center gap-0.5">
              <span>{node.fromVar.map(n => renderNode(n))}</span>
              <span>{node.symbol ?? '='}</span>
              <span>{node.fromVal.map(n => renderNode(n))}</span>
            </span>
          </span>
          <span className="inline-flex items-center ml-1.5">
            {node.target.map(n => renderNode(n))}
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
              <span>{node.variable.map(n => renderNode(n))}</span>
              <span className="not-italic font-sans">→</span>
              <span>{node.to.map(n => renderNode(n))}</span>
            </span>
          </span>
          <span className="inline-flex items-center ml-1.5">
            {node.target.map(n => renderNode(n))}
          </span>
        </span>
      );
    }
    case 'func': {
      return (
        <span key={node.id} className="inline-flex items-center align-middle mx-0.5 not-italic whitespace-nowrap">
          <span className="font-sans font-medium whitespace-nowrap">
            {node.name}
          </span>
          {node.base && (
            <sub
              className="text-[0.68em] leading-none not-italic font-sans font-normal ml-[0.04em]"
              style={{ verticalAlign: '-0.22em' }}
            >
              {node.base.map(n => renderNode(n))}
            </sub>
          )}
          <span className="font-sans not-italic ml-0.5">(</span>
          <span className="inline-flex items-center">{node.arg.map(n => renderNode(n))}</span>
          <span className="font-sans not-italic">)</span>
        </span>
      );
    }

    default:
      return null;
  }
}
