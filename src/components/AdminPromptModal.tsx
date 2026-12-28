import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ShieldAlert, ShieldCheck, CheckCircle2, ArrowRight, Loader2 } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const AdminPromptModal: React.FC = () => {
  const { telemetry, settings, updateSettings, pushToast } = useApp();
  const [busy, setBusy] = useState<'always' | 'once' | null>(null);

  const isVisible = Boolean(
    telemetry &&
      !telemetry.isAdmin &&
      !settings.adminPromptDismissed &&
      !settings.alwaysRunAsAdmin
  );

  const handleRelaunchAlways = async () => {
    setBusy('always');
    try {
      await updateSettings({ alwaysRunAsAdmin: true, adminPromptDismissed: false });
      const ok = await window.smp?.system.relaunchAdmin();
      if (!ok) {
        pushToast('Yönetici yükseltmesi iptal edildi', 'warning');
      }
    } finally {
      setBusy(null);
    }
  };

  const handleRelaunchOnce = async () => {
    setBusy('once');
    try {
      const ok = await window.smp?.system.relaunchAdmin();
      if (!ok) {
        pushToast('Yönetici yükseltmesi iptal edildi', 'warning');
      }
    } finally {
      setBusy(null);
    }
  };

  const handleContinueStandard = () => {
    updateSettings({ adminPromptDismissed: true });
  };

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="w-full max-w-md glass-card rounded-2xl border border-amber-500/30 p-6 smp-dialog shadow-2xl space-y-5"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-6 h-6 text-amber-400" />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-display font-bold tracking-tight">
                  Yönetici Modu Öneriliyor
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                  System Manager Pro şu anda standart kullanıcı yetkileriyle çalışıyor. Tüm
                  özelliklerin sorunsuz çalışması için yönetici olarak başlatmanız önerilir.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3.5 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Yönetici Yetkisi Gerektiren Özellikler
              </div>
              <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Windows Defender ayarlarını değiştirme ve gerçek zamanlı koruma anahtarları</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Sistem düzeyi disk temizliği (Windows Update önbelleği, sistem dosyaları)</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Sürücü güncellemeleri ve derin kaldırma işlemleri</span>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                onClick={handleRelaunchAlways}
                disabled={busy !== null}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-glow disabled:opacity-60 transition cursor-pointer"
              >
                {busy === 'always' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                Yönetici Aç &amp; Her Zaman Hatırla
              </button>

              <button
                onClick={handleRelaunchOnce}
                disabled={busy !== null}
                className="w-full py-2.5 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-60 transition cursor-pointer"
              >
                {busy === 'once' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldAlert className="w-4 h-4" />
                )}
                Sadece Şimdi Yönetici Aç
              </button>

              <button
                onClick={handleContinueStandard}
                disabled={busy !== null}
                className="w-full py-2 px-4 rounded-xl border border-[var(--border-subtle)] hover:bg-white/5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-60 transition cursor-pointer"
              >
                Standart Devam Et
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
