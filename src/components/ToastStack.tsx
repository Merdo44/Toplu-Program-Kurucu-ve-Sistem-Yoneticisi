import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const ToastStack: React.FC = () => {
  const { toasts, dismissToast, settings } = useApp();
  const isMinimal = (settings.uiStyle || 'minimal') === 'minimal';

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 pointer-events-none">
      <AnimatePresence>
        {toasts.map((t) => {
          const Icon =
            t.kind === 'success'
              ? CheckCircle2
              : t.kind === 'warning'
              ? AlertTriangle
              : t.kind === 'error'
              ? XCircle
              : Info;
          const color =
            t.kind === 'success'
              ? 'text-emerald-400 border-emerald-500/30'
              : t.kind === 'warning'
              ? 'text-amber-400 border-amber-500/30'
              : t.kind === 'error'
              ? 'text-rose-400 border-rose-500/30'
              : 'text-blue-400 border-blue-500/30';

          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, x: 40, scale: 0.94 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40, scale: 0.94 }}
              className={
                isMinimal
                  ? `pointer-events-auto rounded-xl px-3.5 py-2.5 min-w-[260px] max-w-[340px] bg-[var(--bg-card)] border border-[var(--border-strong)] shadow-xl flex items-start gap-2.5 ${
                      t.kind === 'success'
                        ? 'text-emerald-500'
                        : t.kind === 'warning'
                          ? 'text-amber-400'
                          : t.kind === 'error'
                            ? 'text-rose-400'
                            : 'text-slate-400'
                    }`
                  : `pointer-events-auto glass-panel rounded-xl px-3.5 py-2.5 min-w-[260px] max-w-[340px] border shadow-xl flex items-start gap-2.5 ${color}`
              }
            >
              <Icon className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-[var(--text-primary)]">{t.title}</div>
                {t.description && (
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                    {t.description}
                  </div>
                )}
              </div>
              <button
                onClick={() => dismissToast(t.id)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
