import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ArrowUpCircle, Download, Trash2, X } from 'lucide-react';
import { CatalogApp } from '../types/smp';
import { AppIcon } from './AppIcon';

export type ConfirmOperation = 'install' | 'upgrade' | 'uninstall';

interface ConfirmActionModalProps {
  operation: ConfirmOperation | null;
  apps: CatalogApp[];
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  operation,
  apps,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!operation) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [operation, onCancel]);

  const count = apps.length;

  const config =
    operation === 'install'
      ? {
          title: `Seçili ${count} uygulama kurulsun mu?`,
          description: 'Seçilen uygulamalar sırayla sessiz kurulum ile bilgisayarınıza kurulacaktır.',
          confirmLabel: 'Evet, Kur',
          Icon: Download,
          iconWrap: 'bg-blue-500/15 border-blue-500/30 text-blue-400',
          confirmBtn:
            'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-glow',
        }
      : operation === 'upgrade'
      ? {
          title: `Seçili ${count} uygulama güncellensin mi?`,
          description: 'Seçilen uygulamalar mevcut en güncel sürümlerine yükseltilecektir.',
          confirmLabel: 'Evet, Güncelle',
          Icon: ArrowUpCircle,
          iconWrap: 'bg-amber-500/15 border-amber-500/30 text-amber-400',
          confirmBtn: 'bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold',
        }
      : {
          title: `Seçili ${count} uygulama bilgisayardan kaldırılsın mı?`,
          description: 'Bu işlem seçili uygulamaları sisteminizden kaldıracaktır.',
          confirmLabel: 'Evet, Kaldır',
          Icon: Trash2,
          iconWrap: 'bg-rose-500/15 border-rose-500/30 text-rose-400',
          confirmBtn: 'bg-rose-500 hover:bg-rose-600 text-white',
        };

  return (
    <AnimatePresence>
      {operation && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onCancel}
            className="absolute inset-0 bg-black/55 backdrop-blur-[3px]"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="relative z-10 w-full max-w-md glass-panel rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 p-4 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${config.iconWrap}`}
                >
                  <config.Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display font-semibold text-sm leading-snug text-[var(--text-primary)]">
                    {config.title}
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                    {config.description}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCancel}
                aria-label="Kapat"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 space-y-3">
              {operation === 'uninstall' && (
                <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-3 py-2.5 flex items-start gap-2 text-[11px] text-rose-200 leading-snug">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>
                    Dikkat: Bu işlem geri alınamayabilir. Kaldırma öncesinde açık uygulamalarınızı
                    kaydetmeniz önerilir.
                  </span>
                </div>
              )}

              <div className="max-h-56 overflow-y-auto rounded-xl bg-black/20 border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
                {apps.map((app) => (
                  <div key={app.id} className="flex items-center gap-2.5 px-3 py-2">
                    <AppIcon name={app.name} catalogApp={app} exePath={app.exePath} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate text-[var(--text-primary)]">
                        {app.name}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] truncate">
                        {app.storeOnly || /^(9[A-Z0-9]{11}|XP[A-Z0-9]{12})$/i.test(app.wingetId || '')
                          ? 'Microsoft Store'
                          : app.publisher || 'WinGet Paketi'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-[var(--border-subtle)] bg-black/10">
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 rounded-xl text-xs font-medium bg-white/5 hover:bg-white/10 border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={onConfirm}
                className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${config.confirmBtn}`}
              >
                <config.Icon className="w-3.5 h-3.5" />
                {config.confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
