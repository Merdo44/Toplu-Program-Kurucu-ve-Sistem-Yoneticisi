import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, Reorder, motion } from 'framer-motion';
import {
  ArrowUpCircle,
  Download,
  Square,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useApp, ItemProgressEntry } from '../context/AppContext';
import { ConfirmActionModal, ConfirmOperation } from './ConfirmActionModal';
import { QueueRow } from './QueueRow';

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

export const QueueDrawer: React.FC = () => {
  const {
    queue,
    isQueueOpen,
    setQueueOpen,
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
    if (queue.length === 0 || batchRunning || !isQueueOpen) {
      setConfirmOp(null);
    }
  }, [queue.length, batchRunning, isQueueOpen]);

  if (!isQueueOpen) return null;

  const targetItemsForOp = (op: ConfirmOperation | null) => {
    if (!op) return [];
    if (op === 'upgrade') {
      const up = queue.filter((q) => isAppUpgradable(q.app));
      return up.length > 0 ? up : queue;
    }
    if (op === 'uninstall') {
      return queue.filter((q) => isAppInstalled(q.app));
    }
    const notInst = queue.filter((q) => !isAppInstalled(q.app));
    return notInst.length > 0 ? notInst : queue;
  };

  const handleConfirmAction = (deepClean?: boolean) => {
    if (!confirmOp) return;
    const op = confirmOp;
    const targets = targetItemsForOp(op);
    setConfirmOp(null);
    runBatch(op, targets, deepClean);
  };

  return (
    <div className="contents">
      <div
        onClick={() => setQueueOpen(false)}
        className="fixed top-12 inset-x-0 bottom-0 z-50 bg-black/40 backdrop-blur-[2px]"
      />
      <aside className="fixed top-12 right-0 bottom-0 w-[400px] max-w-[92vw] z-[60] glass-panel border-l border-[var(--border-strong)] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[var(--border-subtle)]">
          <div>
            <h3 className="font-display font-semibold text-sm">Kurulum Kuyruğu</h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              {queue.length} uygulama · Sürükleyip sıralayın
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {queue.length > 0 && !batchRunning && (
              <button
                onClick={clearQueue}
                className="text-[11px] px-2 py-1 rounded-lg text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 transition"
              >
                Temizle
              </button>
            )}
            <button
              onClick={() => setQueueOpen(false)}
              className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-white/10 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {queue.length === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center text-center text-[var(--text-muted)] text-xs gap-2">
              <Download className="w-8 h-8 opacity-30" />
              <p>
                Kuyrukta uygulama yok.
                <br />
                Katalogdan seçim yapın veya preset kullanın.
              </p>
            </div>
          ) : (
            <Reorder.Group axis="y" values={queue} onReorder={reorderQueue} className="space-y-2">
              <AnimatePresence initial={false} mode="popLayout">
                {queue.map((item) => (
                  <QueueRow
                    key={item.app.id}
                    item={item}
                    progress={itemProgressMap[item.app.id]}
                    visuals={getProgressVisuals(itemProgressMap[item.app.id])}
                    friendlyLabel={getFriendlyQueueLabel(item.source, item.app, item.version)}
                    batchRunning={batchRunning}
                    onToggleSource={() =>
                      setQueueItemSource(
                        item.app.id,
                        item.source === 'winget' ? 'msstore' : 'winget'
                      )
                    }
                    onRemove={() => removeFromQueue(item.app.id)}
                  />
                ))}
              </AnimatePresence>
            </Reorder.Group>
          )}

          {(batchRunning || batchLogs.length > 0) && (
            <div className="mt-4 rounded-xl bg-black/50 border border-[var(--border-subtle)] p-3">
              <div className="flex items-center justify-between gap-2 text-[11px] mb-2">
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
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden mb-2.5">
                <motion.div
                  animate={{ width: `${batchProgress?.percent ?? 0}%` }}
                  transition={{ duration: 0.25 }}
                  className="h-full bg-gradient-to-r from-emerald-500 via-emerald-400 to-cyan-400"
                />
              </div>
              <div
                ref={logContainerRef}
                className="max-h-40 overflow-y-auto font-mono text-[10px] space-y-0.5 text-slate-300"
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

        <div className="p-3.5 border-t border-[var(--border-subtle)] space-y-2">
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
              {(upgradableCount > 0 || installedCount > 0) && (
                <div className={upgradableCount > 0 && installedCount > 0 ? 'grid grid-cols-2 gap-2' : 'flex flex-col gap-2'}>
                  {upgradableCount > 0 && (
                    <button
                      onClick={() => setConfirmOp('upgrade')}
                      className="py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-medium flex items-center justify-center gap-1.5 transition"
                    >
                      <ArrowUpCircle className="w-3.5 h-3.5" /> Güncelle ({upgradableCount})
                    </button>
                  )}
                  {installedCount > 0 && (
                    <button
                      onClick={() => setConfirmOp('uninstall')}
                      className="py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-medium flex items-center justify-center gap-1.5 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Bilgisayardan Kaldır ({installedCount})
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </aside>

      <ConfirmActionModal
        operation={confirmOp}
        apps={targetItemsForOp(confirmOp).map((q) => q.app)}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmOp(null)}
      />
    </div>
  );
};
