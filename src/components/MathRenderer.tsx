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
      {nodes.map(node => renderNode(node))}
    </span>
  );
};

interface UnitRendererProps {
  unit?: string;
  className?: string;
}

export const UnitRenderer: React.FC<UnitRendererProps> = ({ unit, className = '' }) => {
  if (!unit || !unit.trim() || ['-', '—', '–'].includes(unit.trim())) return null;

  const slashIdx = unit.indexOf('/');
  if (slashIdx === -1) {
    return (
      <span className={`inline-flex items-center font-mono text-xs leading-none whitespace-nowrap text-slate-900 dark:text-slate-100 ${className}`}>
        {unit}
      </span>
    );
  }

  const num = unit.slice(0, slashIdx).trim();
  const den = unit.slice(slashIdx + 1).trim();

  return (
    <span className={`inline-flex flex-col items-center justify-center font-mono text-[10px] leading-[1.15] whitespace-nowrap text-slate-900 dark:text-slate-100 ${className}`}>
      <span className="border-b border-current px-1 pb-[1px]">{num}</span>
      <span className="px-1 pt-[1px]">{den}</span>
    </span>
  );
};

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
          <sub
            className="text-[0.68em] leading-none not-italic font-sans font-normal ml-[0.04em]"
            style={{ verticalAlign: '-0.22em' }}
          >
            {node.sub.map(n => renderNode(n))}
          </sub>
        ) : null;

      const renderSup = () =>
        node.sup ? (
          <sup
            className="text-[0.68em] leading-none not-italic font-sans font-normal ml-[0.04em]"
            style={{ verticalAlign: '0.42em' }}
          >
            {node.sup.map(n => renderNode(n))}
          </sup>
        ) : null;

      return (
        <span key={node.id} className="inline-block whitespace-nowrap leading-[1.2]">
          {node.abs ? (
            <>
              <span className="inline-flex items-baseline whitespace-nowrap">
                <span className="font-sans not-italic font-normal mr-[0.04em]">
                  |
                </span>
                <span className="inline-block whitespace-nowrap">
                  {baseEl}
                  {renderSub()}
                </span>
                <span className="font-sans not-italic font-normal ml-[0.04em]">
                  |
                </span>
              </span>
              {renderSup()}
            </>
          ) : (
            <>
              {baseEl}
              {node.sub && node.sup ? (
                <span className="inline-flex flex-col justify-center align-middle text-[0.64em] leading-[1.05] not-italic font-sans font-normal ml-[0.04em]">
                  <span>{node.sup.map(n => renderNode(n))}</span>
                  <span>{node.sub.map(n => renderNode(n))}</span>
                </span>
              ) : (
                <>
                  {renderSub()}
                  {renderSup()}
                </>
              )}
            </>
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
          className="inline-flex flex-col align-middle text-center mx-1 my-0.5 whitespace-nowrap"
        >
          <span className="border-b-[1.5px] border-current pb-1 px-1.5 flex items-center justify-center">
            {node.num.map(n => renderNode(n))}
          </span>
          <span className="pt-1 px-1.5 flex items-center justify-center">
            {node.den.map(n => renderNode(n))}
          </span>
        </span>
      );
    }

    case 'root': {
      return (
        <span key={node.id} className="inline-flex items-stretch align-middle mx-1 whitespace-nowrap">
          {node.index && (
            <span className="text-[0.65em] leading-none not-italic font-sans self-start -mr-1.5 mt-0.5">
              {node.index.map(n => renderNode(n))}
            </span>
          )}
          <svg
            viewBox="0 0 16 100"
            preserveAspectRatio="none"
            className="w-3.5 sm:w-4 shrink-0 text-current self-stretch"
            aria-hidden="true"
          >
            <polyline
              points="1.5,58 4.5,58 8.5,97 15.2,1.5 16,1.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="border-t-[1.8px] border-current pt-1 pb-0.5 px-1.5 inline-flex items-center">
            {node.content.map(n => renderNode(n))}
          </span>
        </span>
      );
    }

    case 'parens': {
      const leftChar = node.kind === 'abs' ? '|' : node.kind === 'square' ? '[' : '(';
      const rightChar = node.kind === 'abs' ? '|' : node.kind === 'square' ? ']' : ')';
      return (
        <span key={node.id} className="inline-flex items-center align-middle mx-0.5 whitespace-nowrap">
          <span className="font-sans not-italic">{leftChar}</span>
          <span className="inline-flex items-center">{node.content.map(n => renderNode(n))}</span>
          <span className="font-sans not-italic">{rightChar}</span>
          {node.sup && (
            <sup className="text-[0.68em] leading-none not-italic font-sans font-normal ml-[0.04em] self-start mt-0.5">
              {node.sup.map(n => renderNode(n))}
            </sup>
          )}
        </span>
      );
    }

    case 'func': {
      return (
        <span key={node.id} className="inline-flex items-center align-middle mx-0.5 not-italic whitespace-nowrap">
          <span className="font-sans font-medium mr-1 whitespace-nowrap">
            {node.name}
          </span>
          <span className="inline-flex items-center">{node.arg.map(n => renderNode(n))}</span>
        </span>
      );
    }

    default:
      return null;
  }
}
