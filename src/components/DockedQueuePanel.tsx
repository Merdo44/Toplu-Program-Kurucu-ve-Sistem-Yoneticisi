import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, Reorder, motion } from 'framer-motion';
import {
  ArrowUpCircle,
  ChevronRight,
  Download,
  Globe,
  GripVertical,
  Square,
  Store,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useApp, ItemProgressEntry } from '../context/AppContext';
import { AppIcon } from './AppIcon';
import { ConfirmActionModal, ConfirmOperation } from './ConfirmActionModal';

const STORE_ID_RE = /^(9[A-Z0-9]{11}|XP[A-Z0-9]{12})$/i;

function getFriendlyQueueLabel(
  source: 'winget' | 'msstore',
  app: { storeOnly: boolean; wingetId: string; publisher: string },
  version?: string
) {
  if (version) return `v${version}`;
  if (source === 'msstore' || app.storeOnly || STORE_ID_RE.test(app.wingetId || '')) {
    return 'Microsoft Store';
  }
  return app.publisher || 'WinGet Paketi';
}

function getProgressVisuals(entry?: ItemProgressEntry) {
  if (!entry || entry.state === 'pending') return null;
  const pct = Math.min(100, Math.max(0, Math.round(entry.percent)));

  if (entry.state === 'warning') {
    return {
      pct: Math.max(pct, 100),
      fillClass: 'bg-amber-500/20',
      stripClass: 'bg-amber-400',
      badgeClass: 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/35',
      badgeText: 'Uyarı',
    };
  }
  if (entry.state === 'error') {
    return {
      pct,
      fillClass: 'bg-rose-500/25',
      stripClass: 'bg-rose-500',
      badgeClass: 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/35',
      badgeText: 'Hata',
    };
  }
  if (entry.state === 'done') {
    return {
      pct: 100,
      fillClass: 'bg-emerald-500/20',
      stripClass: 'bg-emerald-400',
      badgeClass: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border-emerald-500/35',
      badgeText: '100% ✓',
    };
  }
  return {
    pct,
    fillClass: 'bg-emerald-500/20',
    stripClass: 'bg-emerald-400',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
    badgeText: `${pct}%`,
  };
}

interface DockedQueuePanelProps {
  open: boolean;
  onCollapse: () => void;
}

export const DockedQueuePanel: React.FC<DockedQueuePanelProps> = ({ open, onCollapse }) => {
  const {
    queue,
    reorderQueue,
    removeFromQueue,
    clearQueue,
    setQueueItemSource,
    batchRunning,
    batchProgress,
    batchLogs,
    logLang,
    setLogLang,
    itemProgressMap,
    runBatch,
    cancelBatch,
    isAppInstalled,
    isAppUpgradable,
  } = useApp();

  const notInstalledCount = queue.filter((q) => !isAppInstalled(q.app)).length;
  const installedCount = queue.filter((q) => isAppInstalled(q.app)).length;
  const upgradableCount = queue.filter((q) => isAppUpgradable(q.app)).length;

  const logContainerRef = useRef<HTMLDivElement>(null);
  const [confirmOp, setConfirmOp] = useState<ConfirmOperation | null>(null);

  useEffect(() => {
    const el = logContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [batchLogs]);

  useEffect(() => {
    if (queue.length === 0 || batchRunning) {
      setConfirmOp(null);
    }
  }, [queue.length, batchRunning]);

  const handleConfirmAction = (deepClean?: boolean) => {
    if (!confirmOp) return;
    const op = confirmOp;
    setConfirmOp(null);
    runBatch(op, undefined, deepClean);
  };

  return (
    <>
      <AnimatePresence initial={false}>
        {open && (
          <motion.aside
            key="docked-queue-panel"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 320, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="shrink-0 overflow-hidden sticky top-4 self-start max-h-[calc(100vh-108px)]"
          >
            <div className="w-[320px] glass-card rounded-2xl flex flex-col max-h-[calc(100vh-108px)] border border-[var(--border-strong)] shadow-xl">
              {/* Header */}
              <div className="flex items-center justify-between gap-2 px-3.5 py-3 border-b border-[var(--border-subtle)] shrink-0">
                <div className="min-w-0">
                  <h3 className="font-display font-semibold text-sm truncate">İşlem Kuyruğu</h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {queue.length} uygulama · Sürükleyip sıralayın
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {queue.length > 0 && !batchRunning && (
                    <button
                      onClick={clearQueue}
                      className="text-[11px] px-2 py-1 rounded-lg text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 transition"
                      title="Yalnızca seçimi temizle"
                    >
                      Temizle
                    </button>
                  )}
                  <button
                    onClick={onCollapse}
                    title="Paneli daralt"
                    className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-white/10 transition text-[var(--text-secondary)]"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Queue Items + Live Log */}
              <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 min-h-[120px]">
                {queue.length === 0 ? (
                  <div className="py-10 flex flex-col items-center justify-center text-center text-[var(--text-muted)] text-xs gap-2">
                    <Download className="w-7 h-7 opacity-30" />
                    <p>
                      Kuyrukta uygulama yok.
                      <br />
                      Soldan uygulama seçin.
                    </p>
                  </div>
                ) : (
                  <Reorder.Group axis="y" values={queue} onReorder={reorderQueue} className="space-y-1.5">
                    {queue.map((item) => {
                      const progress = itemProgressMap[item.app.id];
                      const visuals = getProgressVisuals(progress);
                      return (
                        <Reorder.Item
                          key={item.app.id}
                          value={item}
                          title={progress?.reason || undefined}
                          className="relative overflow-hidden glass-card rounded-xl p-2 flex items-center gap-2 cursor-grab active:cursor-grabbing border border-[var(--border-subtle)]"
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
                          <GripVertical className="relative z-10 w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                          <div className="relative z-10 shrink-0">
                            <AppIcon
                              name={item.app.name}
                              catalogApp={item.app}
                              exePath={item.app.exePath}
                              size="sm"
                            />
                          </div>
                          <div className="relative z-10 min-w-0 flex-1">
                            <div className="text-xs font-semibold truncate">{item.app.name}</div>
                            <div className="text-[10px] text-[var(--text-muted)] truncate">
                              {progress?.reason && (progress.state === 'error' || progress.state === 'warning')
                                ? progress.reason
                                : getFriendlyQueueLabel(item.source, item.app, item.version)}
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
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                setQueueItemSource(
                                  item.app.id,
                                  item.source === 'winget' ? 'msstore' : 'winget'
                                );
                              }}
                              title={
                                item.source === 'msstore'
                                  ? 'Microsoft Store (değiştir)'
                                  : 'WinGet (değiştir)'
                              }
                              className={`relative z-10 p-1 rounded-lg border text-[10px] transition shrink-0 ${
                                item.source === 'msstore'
                                  ? 'bg-indigo-500/15 dark:bg-indigo-500/20 border-indigo-500/30 text-indigo-700 dark:text-indigo-300'
                                  : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-700 dark:text-cyan-300'
                              }`}
                            >
                              {item.source === 'msstore' ? (
                                <Store className="w-3 h-3" />
                              ) : (
                                <Globe className="w-3 h-3" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              removeFromQueue(item.app.id);
                            }}
                            disabled={batchRunning}
                            title="Kuyruktan çıkar"
                            className="relative z-10 p-1 rounded-lg text-[var(--text-muted)] hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-500/10 transition disabled:opacity-40 shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </Reorder.Item>
                      );
                    })}
                  </Reorder.Group>
                )}

                {(batchRunning || batchLogs.length > 0) && (
                  <div className="rounded-xl bg-black/50 border border-[var(--border-subtle)] p-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
                      <span className="flex items-center gap-1.5 font-medium text-blue-300">
                        <Terminal className="w-3.5 h-3.5" /> Canlı Günlük
                      </span>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center rounded-md bg-white/5 border border-[var(--border-subtle)] p-0.5 text-[9px] font-semibold">
                          <button
                            type="button"
                            onClick={() => setLogLang('tr')}
                            className={`px-1.5 py-0.5 rounded transition ${
                              logLang === 'tr'
                                ? 'bg-blue-500/30 text-blue-200'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            TR
                          </button>
                          <button
                            type="button"
                            onClick={() => setLogLang('en')}
                            className={`px-1.5 py-0.5 rounded transition ${
                              logLang === 'en'
                                ? 'bg-blue-500/30 text-blue-200'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            EN
                          </button>
                        </div>
                        <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                          {batchProgress?.percent ?? 0}%
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden mb-2">
                      <motion.div
                        animate={{ width: `${batchProgress?.percent ?? 0}%` }}
                        transition={{ duration: 0.25 }}
                        className="h-full bg-gradient-to-r from-emerald-500 via-emerald-400 to-cyan-400"
                      />
                    </div>
                    <div
                      ref={logContainerRef}
                      className="max-h-36 overflow-y-auto font-mono text-[10px] space-y-0.5 text-slate-300"
                    >
                      {batchLogs.map((l, i) => (
                        <div key={i} className="leading-relaxed break-words">
                          {logLang === 'tr' ? l.tr : l.en}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="p-3 border-t border-[var(--border-subtle)] space-y-2 shrink-0">
                {batchRunning ? (
                  <button
                    onClick={cancelBatch}
                    className="w-full py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold flex items-center justify-center gap-2 transition"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" /> İşlemi Durdur
                  </button>
                ) : (
                  <>
                    {(notInstalledCount > 0 || queue.length === 0) && (
                      <button
                        onClick={() => setConfirmOp('install')}
                        disabled={queue.length === 0}
                        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-glow disabled:opacity-40 transition"
                      >
                        <Download className="w-4 h-4" /> Seçilenleri Kur ({notInstalledCount})
                      </button>
                    )}

                    {queue.length > 0 && notInstalledCount === 0 && upgradableCount === 0 && (
                      <button
                        onClick={() => setConfirmOp('install')}
                        className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-[var(--border-subtle)] text-[var(--text-secondary)] text-xs font-medium flex items-center justify-center gap-1.5 transition"
                      >
                        <Download className="w-3.5 h-3.5" /> Yeniden Kur ({queue.length})
                      </button>
                    )}

                    {upgradableCount > 0 && (
                      <button
                        onClick={() => setConfirmOp('upgrade')}
                        className="w-full py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-medium flex items-center justify-center gap-1.5 transition"
                      >
                        <ArrowUpCircle className="w-3.5 h-3.5" /> Güncelle ({upgradableCount})
                      </button>
                    )}

                    {installedCount > 0 && (
                      <button
                        onClick={() => setConfirmOp('uninstall')}
                        className="w-full py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-medium flex items-center justify-center gap-1.5 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Bilgisayardan Kaldır ({installedCount})
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      <ConfirmActionModal
        operation={confirmOp}
        apps={queue.map((q) => q.app)}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmOp(null)}
      />
    </>
  );
};
