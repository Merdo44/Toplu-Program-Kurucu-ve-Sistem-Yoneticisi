import React from 'react';
import { Info } from 'lucide-react';

interface InfoHintProps {
  text: string;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

export const InfoHint: React.FC<InfoHintProps> = ({
  text,
  align = 'center',
  className = '',
}) => {
  if (!text) return null;
  const posClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span
      className={`relative inline-flex items-center group/info align-middle shrink-0 ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      <span
        tabIndex={0}
        role="button"
        aria-label={text}
        className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] focus:text-[var(--text-primary)] focus:outline-none cursor-help transition-colors"
      >
        <Info className="w-3.5 h-3.5" />
      </span>
      <span
        role="tooltip"
        className={`pointer-events-none absolute bottom-full mb-2 ${posClass} z-[90] w-64 max-w-[260px] rounded-xl px-3 py-2 text-[11.5px] font-normal leading-relaxed shadow-xl bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-strong)] opacity-0 translate-y-1 transition-all duration-150 group-hover/info:opacity-100 group-hover/info:translate-y-0 group-focus-within/info:opacity-100 group-focus-within/info:translate-y-0 whitespace-normal text-left`}
      >
        {text}
      </span>
    </span>
  );
};
