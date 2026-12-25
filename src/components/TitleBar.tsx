import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Layers,
  Loader2,
  Minus,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Square,
  Copy,
  Search,
  Sun,
  X,
  ListChecks,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { translate } from '../i18n/translations';

export const TitleBar: React.FC<{ onOpenPalette?: () => void }> = ({ onOpenPalette }) => {
  const {
    settings,
    updateSettings,
    telemetry,
    queue,
    isQueueOpen,
    setQueueOpen,
    setActivePage,
    pushToast,
    releasesReport,
    downloadingUpdate,
    updateDownloadProgress,
  } = useApp();
  const lang = settings.language || 'tr';
  const [isMax, setIsMax] = useState(false);

  useEffect(() => {
    if (!window.smp) return;
    window.smp.window.isMaximized().then(setIsMax);
    return window.smp.window.onMaximizeChanged(setIsMax);
  }, []);

  const handleElevate = async () => {
    if (telemetry?.isAdmin) return;
    const ok = await window.smp?.system.relaunchAdmin();
    if (!ok) pushToast('Yükseltme iptal edildi', 'warning');
  };

  return (
    <header className="titlebar-drag h-12 shrink-0 flex items-center justify-between px-4 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] backdrop-blur-xl select-none z-[80]">
      <div className="flex items-center gap-2.5">
        <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-500 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-glow">
          <Layers className="w-4 h-4 text-white" />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="font-display font-semibold text-sm tracking-tight">
            System Manager Pro
          </span>
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/20">
            v{releasesReport?.currentVersion || '5.9.2'}
          </span>
          {releasesReport?.hasUpdate && (
            <button
              onClick={() => setActivePage('settings')}
              title="Ayarlar > Sürüm & Güncelleme Merkezi'ni aç"
              className="titlebar-no-drag inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 transition"
            >
              {downloadingUpdate && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
              {downloadingUpdate
                ? `v${releasesReport.latestVersion} (%${updateDownloadProgress?.percent ?? 0})`
                : `v${releasesReport.latestVersion} Mevcut ↗`}
            </button>
          )}
        </div>
      </div>

      <div className="titlebar-no-drag flex items-center gap-2">
        {onOpenPalette && (
          <button
            onClick={onOpenPalette}
            title="Hızlı Arama (Ctrl+K)"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-white/5 hover:bg-white/10 text-[var(--text-secondary)] border border-[var(--border-subtle)] transition"
          >
            <Search className="w-3 h-3" />
            <span>{translate(lang, 'topbar.search')}</span>
            <kbd className="text-[9px] font-mono px-1 rounded bg-white/10">Ctrl+K</kbd>
          </button>
        )}
        <button
          onClick={handleElevate}
          title={telemetry?.isAdmin ? 'Yönetici olarak çalışıyor' : 'Yönetici olarak yeniden başlat'}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
            telemetry?.isAdmin
              ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25 cursor-default'
              : 'bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/25 hover:bg-amber-500/20 cursor-pointer'
          }`}
        >
          {telemetry?.isAdmin ? (
            <>
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Yönetici</span>
            </>
          ) : (
            <>
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Standart · Yükselt</span>
            </>
          )}
        </button>

        <button
          onClick={() => setQueueOpen(!isQueueOpen)}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/25 hover:bg-blue-500/25 transition"
        >
          <ListChecks className="w-3.5 h-3.5" />
          <span>Kuyruk</span>
          {queue.length > 0 && (
            <motion.span
              key={queue.length}
              initial={{ scale: 0.6 }}
              animate={{ scale: 1 }}
              className="min-w-[18px] h-[18px] px-1 rounded-full bg-blue-500 text-white text-[10px] font-bold flex items-center justify-center"
            >
              {queue.length}
            </motion.span>
          )}
        </button>

        <button
          onClick={() => updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
          title="Tema Değiştir"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/10 transition"
        >
          {settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="w-px h-5 bg-[var(--border-subtle)] mx-1" />

        <button
          onClick={() => window.smp?.window.minimize()}
          className="w-9 h-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/10 transition"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          onClick={() => window.smp?.window.maximize()}
          className="w-9 h-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/10 transition"
        >
          {isMax ? <Copy className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
        </button>
        <button
          onClick={() => window.smp?.window.close()}
          className="w-9 h-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-white hover:bg-rose-500 transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
