import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { QueueItem } from '../types/smp';
import { AppIcon } from './AppIcon';

export const BatchSummaryModal: React.FC = () => {
  const {
    lastBatchSummary,
    clearBatchSummary,
    queue,
    catalog,
    removeManyFromQueue,
    runBatch,
    settings,
  } = useApp();

  useEffect(() => {
    if (!lastBatchSummary) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearBatchSummary();
    };
    window.addEventListener('keydown', onKeyDown);
    const findCatalogApp = (id?: string, name?: string) =>
    catalog.find(
      (a) =>
        (id && a.id === id) ||
        (name && a.name.toLowerCase().trim() === name.toLowerCase().trim())
    );

  return () => window.removeEventListener('keydown', onKeyDown);
  }, [lastBatchSummary, clearBatchSummary]);

  if (!lastBatchSummary) return null;

  const { operation, cancelled, succeeded, warnings, failed } = lastBatchSummary;

  const opLabel =
    operation === 'install'
      ? 'Kurulum'
      : operation === 'upgrade'
      ? 'Güncelleme'
      : 'Kaldırma';

  const HeaderIcon =
    failed.length > 0
      ? XCircle
      : warnings.length > 0 || cancelled
      ? AlertTriangle
      : CheckCircle2;

  const headerIconWrap =
    failed.length > 0
      ? 'bg-rose-500/15 border-rose-500/35 text-rose-400'
      : warnings.length > 0 || cancelled
      ? 'bg-amber-500/15 border-amber-500/35 text-amber-400'
      : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400';

  const handleRetryFailed = () => {
    const retryItems: QueueItem[] = [];
    const seen = new Set<string>();

    for (const f of failed) {
      const fromQueue = queue.find(
        (q) =>
          (f.id && q.app.id === f.id) ||
          q.app.name.toLowerCase().trim() === f.name.toLowerCase().trim()
      );
      if (fromQueue && !seen.has(fromQueue.app.id)) {
        retryItems.push(fromQueue);
        seen.add(fromQueue.app.id);
        continue;
      }
      const fromCatalog = catalog.find(
        (a) =>
          (f.id && a.id === f.id) ||
          a.name.toLowerCase().trim() === f.name.toLowerCase().trim()
      );
      if (fromCatalog && !seen.has(fromCatalog.id)) {
        retryItems.push({
          app: fromCatalog,
          source: fromCatalog.storeOnly
            ? 'msstore'
            : settings.defaultSource === 'msstore' && fromCatalog.storeId
            ? 'msstore'
            : 'winget',
        });
        seen.add(fromCatalog.id);
      }
    }

    clearBatchSummary();
    if (retryItems.length > 0) {
      runBatch(operation, retryItems);
    }
  };

  const handleClearSucceeded = () => {
    const idsToRemove: string[] = [];
    for (const s of succeeded) {
      if (s.id) {
        idsToRemove.push(s.id);
      } else {
        const match = queue.find(
          (q) => q.app.name.toLowerCase().trim() === s.name.toLowerCase().trim()
        );
        if (match) idsToRemove.push(match.app.id);
      }
    }
    if (idsToRemove.length > 0) {
      removeManyFromQueue(idsToRemove);
    }
    clearBatchSummary();
  };

  const findCatalogApp = (id?: string, name?: string) =>
    catalog.find(
      (a) =>
        (id && a.id === id) ||
        (name && a.name.toLowerCase().trim() === name.toLowerCase().trim())
    );

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed top-12 inset-x-0 bottom-0 z-[75] flex items-center justify-center p-4"
    >
      <div
        onClick={clearBatchSummary}
        className="absolute inset-0 bg-black/55 backdrop-blur-[3px]"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
        className="relative z-10 w-full max-w-lg glass-panel rounded-2xl border border-[var(--border-strong)] smp-dialog shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 p-4 border-b border-[var(--border-subtle)] shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${headerIconWrap}`}
            >
              <HeaderIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display font-semibold text-sm text-[var(--text-primary)]">
                  Toplu {opLabel} Özeti
                </h3>
                {cancelled && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/35 text-amber-300">
                    İptal Edildi
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                {succeeded.length} başarılı · {warnings.length} uyarı · {failed.length} başarısız
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={clearBatchSummary}
            aria-label="Kapat"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* Succeeded */}
          {succeeded.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Başarılı ({succeeded.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {succeeded.map((item, idx) => {
                  const matched = findCatalogApp(item.id, item.name);
                  return (
                    <span
                      key={`${item.id || item.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-medium"
                    >
                      <AppIcon name={item.name} catalogApp={matched} size="sm" />
                      <span>{item.name}</span>
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Warnings */}
          {warnings.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-400">
                <AlertTriangle className="w-3.5 h-3.5" />
                Uyarı / Zaten Güncel ({warnings.length})
              </div>
              <div className="space-y-1.5">
                {warnings.map((item, idx) => {
                  const matched = findCatalogApp(item.id, item.name);
                  return (
                    <div
                      key={`${item.id || item.name}-${idx}`}
                      className="px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/30 text-amber-200 text-[11px]"
                    >
                      <div className="font-semibold flex items-center gap-2">
                        <AppIcon name={item.name} catalogApp={matched} size="sm" />
                        <span className="truncate flex-1">{item.name}</span>
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      </div>
                      {item.reason && (
                        <div className="text-[10px] text-amber-300/85 mt-1 leading-relaxed">
                          {item.reason}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Failed */}
          {failed.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-400">
                <XCircle className="w-3.5 h-3.5" />
                Başarısız ({failed.length})
              </div>
              <div className="space-y-1.5">
                {failed.map((item, idx) => {
                  const matched = findCatalogApp(item.id, item.name);
                  return (
                    <div
                      key={`${item.id || item.name}-${idx}`}
                      className="px-3 py-2 rounded-xl bg-rose-500/12 border border-rose-500/30 text-rose-200 text-[11px]"
                    >
                      <div className="font-semibold flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 min-w-0 truncate">
                          <AppIcon name={item.name} catalogApp={matched} size="sm" />
                          <span className="truncate">{item.name}</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {item.exitCode !== undefined && item.exitCode !== '' && (
                            <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/35 text-rose-300">
                              Kod: {item.exitCode}
                            </span>
                          )}
                          <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        </span>
                      </div>
                      {item.reason && (
                        <div className="text-[10px] text-rose-300/90 mt-1 leading-relaxed">
                          {item.reason}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {succeeded.length === 0 && warnings.length === 0 && failed.length === 0 && (
            <div className="py-6 text-center text-xs text-[var(--text-muted)]">
              Tamamlanan veya raporlanan işlem bulunamadı.
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end flex-wrap gap-2 px-4 py-3 border-t border-[var(--border-subtle)] bg-black/10 shrink-0">
          {failed.length > 0 && (
            <button
              type="button"
              onClick={handleRetryFailed}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-500 hover:bg-rose-600 text-white flex items-center gap-1.5 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Başarısızları Tekrar Dene
            </button>
          )}
          {succeeded.length > 0 && (
            <button
              type="button"
              onClick={handleClearSucceeded}
              className="px-3.5 py-2 rounded-xl text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 flex items-center gap-1.5 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Başarılıları Kuyruktan Temizle
            </button>
          )}
          <button
            type="button"
            onClick={clearBatchSummary}
            className="px-4 py-2 rounded-xl text-xs font-medium bg-white/5 hover:bg-white/10 border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
          >
            Kapat
          </button>
        </div>
      </motion.div>
    </div>
  );
};
