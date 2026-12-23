import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, Reorder, motion } from 'framer-motion';
import {
  ArrowUpCircle,
  Download,
  Globe,
  GripVertical,
  Square,
  Store,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppIcon } from './AppIcon';
import { ConfirmActionModal, ConfirmOperation } from './ConfirmActionModal';

const STORE_ID_RE = /^(9[A-Z0-9]{11}|XP[A-Z0-9]{12})$/i;

function getFriendlyQueueLabel(source: 'winget' | 'msstore', app: { storeOnly: boolean; wingetId: string; publisher: string }, version?: string) {
  if (version) return `v${version}`;
  if (source === 'msstore' || app.storeOnly || STORE_ID_RE.test(app.wingetId || '')) {
    return 'Microsoft Store';
  }
  return app.publisher || 'WinGet Paketi';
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
    runBatch,
    cancelBatch,
  } = useApp();

  const logContainerRef = useRef<HTMLDivElement>(null);
  const [confirmOp, setConfirmOp] = useState<ConfirmOperation | null>(null);

  useEffect(() => {
    const el = logContainerRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 64) {
      el.scrollTop = el.scrollHeight;
    }
  }, [batchLogs]);

  useEffect(() => {
    if (queue.length === 0 || batchRunning || !isQueueOpen) {
      setConfirmOp(null);
    }
  }, [queue.length, batchRunning, isQueueOpen]);

  const handleConfirmAction = () => {
    if (!confirmOp) return;
    const op = confirmOp;
    setConfirmOp(null);
    runBatch(op);
  };

  return (
    <>
    <AnimatePresence>
      {isQueueOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setQueueOpen(false)}
            className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px]"
          />
          <motion.aside
            initial={{ x: 420 }}
            animate={{ x: 0 }}
            exit={{ x: 420 }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="fixed top-12 right-0 bottom-0 w-[400px] max-w-[92vw] z-50 glass-panel border-l border-[var(--border-strong)] flex flex-col shadow-2xl"
          >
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
                    className="text-[11px] px-2 py-1 rounded-lg text-rose-400 hover:bg-rose-500/10 transition"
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
                  <p>Kuyrukta uygulama yok.<br />Katalogdan seçim yapın veya preset kullanın.</p>
                </div>
              ) : (
                <Reorder.Group axis="y" values={queue} onReorder={reorderQueue} className="space-y-2">
                  {queue.map((item) => (
                    <Reorder.Item
                      key={item.app.id}
                      value={item}
                      className="glass-card rounded-xl p-2.5 flex items-center gap-2.5 cursor-grab active:cursor-grabbing"
                    >
                      <GripVertical className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                      <AppIcon
                        name={item.app.name}
                        catalogApp={item.app}
                        exePath={item.app.exePath}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold truncate">{item.app.name}</div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate">
                          {getFriendlyQueueLabel(item.source, item.app, item.version)}
                        </div>
                      </div>
                      {item.app.hasDual && item.app.storeId && (
                        <button
                          onClick={() =>
                            setQueueItemSource(
                              item.app.id,
                              item.source === 'winget' ? 'msstore' : 'winget'
                            )
                          }
                          title="Kaynak değiştir"
                          className={`p-1.5 rounded-lg border text-[10px] transition ${
                            item.source === 'msstore'
                              ? 'bg-indigo-500/20 border-indigo-500/30 text-indigo-300'
                              : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
                          }`}
                        >
                          {item.source === 'msstore' ? (
                            <Store className="w-3.5 h-3.5" />
                          ) : (
                            <Globe className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        onClick={() => removeFromQueue(item.app.id)}
                        disabled={batchRunning}
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 transition disabled:opacity-40"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </Reorder.Item>
                  ))}
                </Reorder.Group>
              )}

              {(batchRunning || batchLogs.length > 0) && (
                <div className="mt-4 rounded-xl bg-black/50 border border-[var(--border-subtle)] p-3">
                  <div className="flex items-center justify-between text-[11px] mb-2">
                    <span className="flex items-center gap-1.5 font-medium text-blue-300">
                      <Terminal className="w-3.5 h-3.5" /> Canlı İşlem Günlüğü
                    </span>
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">
                      {batchProgress?.percent ?? 0}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden mb-2.5">
                    <motion.div
                      animate={{ width: `${batchProgress?.percent ?? 0}%` }}
                      transition={{ duration: 0.25 }}
                      className="h-full bg-gradient-to-r from-blue-500 via-indigo-500 to-cyan-400"
                    />
                  </div>
                  <div
                    ref={logContainerRef}
                    className="max-h-40 overflow-y-auto font-mono text-[10px] space-y-0.5 text-slate-300"
                  >
                    {batchLogs.map((l, i) => (
                      <div key={i} className="leading-relaxed break-words">
                        {l}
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
                  <button
                    onClick={() => setConfirmOp('install')}
                    disabled={queue.length === 0}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-glow disabled:opacity-40 transition"
                  >
                    <Download className="w-4 h-4" /> Seçilenleri Kur ({queue.length})
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setConfirmOp('upgrade')}
                      disabled={queue.length === 0}
                      className="py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-40 transition"
                    >
                      <ArrowUpCircle className="w-3.5 h-3.5" /> Güncelle
                    </button>
                    <button
                      onClick={() => setConfirmOp('uninstall')}
                      disabled={queue.length === 0}
                      className="py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-40 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Bilgisayardan Kaldır
                    </button>
                  </div>
                </>
              )}
            </div>
          </motion.aside>
        </>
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
