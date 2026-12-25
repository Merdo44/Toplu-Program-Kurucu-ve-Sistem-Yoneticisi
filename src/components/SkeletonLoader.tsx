import React from 'react';

interface SkeletonLoaderProps {
  variant?: 'cards' | 'rows' | 'disk';
  label?: string;
}

export const SkeletonLoader: React.FC<SkeletonLoaderProps> = ({
  variant = 'rows',
  label,
}) => {
  if (variant === 'cards') {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="glass-card rounded-2xl p-4 space-y-3 animate-pulse">
              <div className="flex items-center justify-between">
                <div className="h-3 w-24 rounded bg-white/10" />
                <div className="h-5 w-12 rounded-full bg-white/10" />
              </div>
              <div className="h-7 w-20 rounded-lg bg-white/10" />
              <div className="h-10 w-full rounded-xl bg-white/[0.06]" />
            </div>
          ))}
        </div>
        {label && (
          <div className="text-[11px] text-[var(--text-muted)] text-center animate-pulse">
            {label}
          </div>
        )}
      </div>
    );
  }

  if (variant === 'disk') {
    return (
      <div className="space-y-4">
        <div className="glass-card rounded-2xl p-5 space-y-4 animate-pulse">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-2">
              <div className="h-4 w-56 rounded bg-white/10" />
              <div className="h-3 w-36 rounded bg-white/[0.07]" />
            </div>
            <div className="h-16 w-28 rounded-xl bg-white/10" />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-14 rounded-xl bg-white/[0.06]" />
            ))}
          </div>
          <div className="space-y-2 pt-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-8 rounded-lg bg-white/[0.05]" />
            ))}
          </div>
        </div>
        {label && (
          <div className="text-[11px] text-[var(--text-muted)] text-center animate-pulse">
            {label}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="glass-card rounded-2xl p-4 space-y-2.5">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div
          key={i}
          className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3 flex items-center justify-between gap-4 animate-pulse"
        >
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white/10 shrink-0" />
            <div className="space-y-1.5 flex-1 max-w-md">
              <div className="h-3 w-2/3 rounded bg-white/10" />
              <div className="h-2.5 w-1/2 rounded bg-white/[0.06]" />
            </div>
          </div>
          <div className="h-6 w-16 rounded-full bg-white/10 shrink-0" />
        </div>
      ))}
      {label && (
        <div className="text-[11px] text-[var(--text-muted)] text-center pt-1 animate-pulse">
          {label}
        </div>
      )}
    </div>
  );
};
