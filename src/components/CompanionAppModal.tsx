import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Layers, Plus, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const CompanionAppModal: React.FC = () => {
  const { pendingCompanionPrompt, resolveCompanionPrompt, dismissCompanionPrompt } = useApp();

  return (
    <AnimatePresence>
      {pendingCompanionPrompt && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={dismissCompanionPrompt}
          className="fixed inset-0 z-[110] bg-black/55 backdrop-blur-sm flex items-center justify-center p-6"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-md rounded-2xl p-5 smp-dialog shadow-2xl border border-[var(--border-strong)] space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4 text-[var(--tone-blue-fg)]" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-display font-bold leading-tight">
                    {pendingCompanionPrompt.title}
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                    {pendingCompanionPrompt.clickedApp.name} + {pendingCompanionPrompt.companionApp.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={dismissCompanionPrompt}
                aria-label="Kapat"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {pendingCompanionPrompt.reason}
            </p>

            <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold truncate">{pendingCompanionPrompt.clickedApp.name}</span>
              <Plus className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
              <span className="font-semibold text-[var(--tone-blue-fg)] truncate">
                {pendingCompanionPrompt.companionApp.name}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => resolveCompanionPrompt(false)}
                className="glass-card px-3.5 py-2 rounded-xl text-xs font-semibold transition"
              >
                Yalnızca {pendingCompanionPrompt.clickedApp.name}
              </button>
              <button
                type="button"
                data-sel-btn=""
                onClick={() => resolveCompanionPrompt(true)}
                className="px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                İkisini Birlikte Ekle
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
