import React from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import { Globe, GripVertical, Store, X } from 'lucide-react';
import { QueueItem } from '../types/smp';
import { ItemProgressEntry } from '../context/AppContext';
import { AppIcon } from './AppIcon';

export interface QueueRowVisuals {
  pct: number;
  fillClass: string;
  stripClass: string;
  badgeClass: string;
  badgeText: string;
}

interface QueueRowProps {
  item: QueueItem;
  progress?: ItemProgressEntry;
  visuals: QueueRowVisuals | null;
  friendlyLabel: string;
  batchRunning: boolean;
  compact?: boolean;
  onToggleSource: () => void;
  onRemove: () => void;
}

export const QueueRow: React.FC<QueueRowProps> = ({
  item,
  progress,
  visuals,
  friendlyLabel,
  batchRunning,
  compact = false,
  onToggleSource,
  onRemove,
}) => {
  const dragControls = useDragControls();

  return (
    <Reorder.Item
      value={item}
      layout
      initial={{ opacity: 0, x: 24, scale: 0.94 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 28, scale: 0.92, transition: { duration: 0.16, ease: 'easeIn' } }}
      transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
      dragListener={false}
      dragControls={dragControls}
      title={progress?.reason || undefined}
      className={`relative overflow-hidden glass-card rounded-xl flex items-center border border-[var(--border-subtle)] ${
        compact ? 'p-2 gap-2' : 'p-2.5 gap-2.5'
      }`}
    >
      {visuals && (
        <>
          <div
            className={`absolute inset-y-0 left-0 transition-all duration-300 pointer-events-none ${visuals.fillClass}`}
            style={{ width: `${visuals.pct}%` }}
          />
          <div
            className={`absolute bottom-0 left-0 h-[2px] transition-all duration-300 pointer-events-none ${visuals.stripClass}`}
            style={{ width: `${visuals.pct}%` }}
          />
        </>
      )}

      <div
        onPointerDown={(e) => {
          if (!batchRunning) dragControls.start(e);
        }}
        title="Sürükleyip sıralayın"
        className={`relative z-10 p-0.5 -ml-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0 touch-none ${
          batchRunning ? 'cursor-default opacity-40' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <GripVertical className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      </div>

      <div className="relative z-10 shrink-0">
        <AppIcon
          name={item.app.name}
          catalogApp={item.app}
          exePath={item.app.exePath}
          size="sm"
        />
      </div>

      <div className="relative z-10 min-w-0 flex-1">
        <div title={item.app.name} className="text-xs font-semibold truncate">{item.app.name}</div>
        <div className="text-[10px] text-[var(--text-muted)] truncate">
          {progress?.reason && (progress.state === 'error' || progress.state === 'warning')
            ? progress.reason
            : friendlyLabel}
        </div>
      </div>

      {visuals && (
        <span
          className={`relative z-10 px-1.5 py-0.5 rounded-md border text-[10px] font-semibold font-mono tabular-nums shrink-0 ${visuals.badgeClass}`}
        >
          {visuals.badgeText}
        </span>
      )}

      {item.app.hasDual && item.app.storeId && (
        <button
          type="button"
          onClick={onToggleSource}
          title={
            item.source === 'msstore'
              ? 'Microsoft Store (değiştir)'
              : 'WinGet (değiştir)'
          }
          className={`relative z-20 rounded-lg border text-[10px] transition shrink-0 cursor-pointer ${
            compact ? 'p-1' : 'p-1.5'
          } ${
            item.source === 'msstore'
              ? 'bg-indigo-500/15 dark:bg-indigo-500/20 border-indigo-500/30 text-indigo-700 dark:text-indigo-300'
              : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-700 dark:text-cyan-300'
          }`}
        >
          {item.source === 'msstore' ? (
            <Store className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
          ) : (
            <Globe className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
          )}
        </button>
      )}

      <button
        type="button"
        onClick={onRemove}
        disabled={batchRunning}
        title="Kuyruktan çıkar"
        className={`relative z-20 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 transition disabled:opacity-40 shrink-0 cursor-pointer ${
          compact ? 'p-1.5' : 'p-1.5'
        }`}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </Reorder.Item>
  );
};
