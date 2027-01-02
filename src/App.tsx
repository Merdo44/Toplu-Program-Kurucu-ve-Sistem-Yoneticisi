import {DiskProvider} from './context/DiskReports';
import { pickUpdate } from './updateAssets';
import { UpdateFailure } from './components/UpdateFailure';
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp, Download, Loader2, Pause, Play, Square, X } from 'lucide-react';
import { formatBytes } from './data/presets';
import { AppProvider, useApp } from './context/AppContext';
import { installDomTranslator } from './i18n/domTranslator';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import { QueueDrawer } from './components/QueueDrawer';
import { AppDetailModal } from './components/AppDetailModal';
import { CompanionAppModal } from './components/CompanionAppModal';
import { DockedQueuePanel } from './components/DockedQueuePanel';
import { AdminPromptModal } from './components/AdminPromptModal';
import { AdminRequiredBanner } from './components/AdminRequiredBanner';
import { BatchSummaryModal } from './components/BatchSummaryModal';
import { DeepUninstallWizardModal } from './components/DeepUninstallWizardModal';
import { ToastStack } from './components/ToastStack';
import { CommandPalette } from './components/CommandPalette';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardPage } from './pages/DashboardPage';
const CatalogPage = React.lazy(() => import('./pages/CatalogPage').then(m => ({default:m.CatalogPage})));
const DeepUninstallerPage = React.lazy(() => import('./pages/DeepUninstallerPage').then(m => ({default:m.DeepUninstallerPage})));
const CleanerPage = React.lazy(() => import('./pages/CleanerPage').then(m => ({default:m.CleanerPage})));
const DiskHealthPage = React.lazy(() => import('./pages/DiskHealthPage').then(m => ({default:m.DiskHealthPage})));
const MonitorPage = React.lazy(() => import('./pages/MonitorPage').then(m => ({default:m.MonitorPage})));
const OptimizerPage = React.lazy(() => import('./pages/OptimizerPage').then(m => ({default:m.OptimizerPage})));
const NetworkPage = React.lazy(() => import('./pages/NetworkPage').then(m => ({default:m.NetworkPage})));
const SecurityPage = React.lazy(() => import('./pages/SecurityPage').then(m => ({default:m.SecurityPage})));
const PrivacyPage = React.lazy(() => import('./pages/PrivacyPage').then(m => ({default:m.PrivacyPage})));
const DriversPage = React.lazy(() => import('./pages/DriversPage').then(m => ({default:m.DriversPage})));
const StartupPage = React.lazy(() => import('./pages/StartupPage').then(m => ({default:m.StartupPage})));
const ToolkitPage = React.lazy(() => import('./pages/ToolkitPage').then(m => ({default:m.ToolkitPage})));
const SettingsPage = React.lazy(() => import('./pages/SettingsPage').then(m => ({default:m.SettingsPage})));

const Shell: React.FC = () => {
  const {
    activePage,
    settings,
    queue,
    batchRunning,
    pendingDeepCleanApp,
    clearPendingDeepCleanApp,
    refreshInstalledStatus,
    releasesReport,
    showUpdateBanner,
    dismissUpdateBanner,
    startInAppUpdate,
    pauseUpdateDownload,
    resumeUpdateDownload,
    cancelUpdateDownload,
    downloadingUpdate,
    updateDownloadProgress,
  } = useApp();

  const fmtDuration = (sec?: number) => {
    if (sec === undefined || !Number.isFinite(sec) || sec < 0) return '--:--';
    const s = Math.floor(sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(rem)}` : `${pad(m)}:${pad(rem)}`;
  };
  const fmtSpeed = (bps?: number) => {
    if (!bps || bps <= 0) return '';
    return bps >= 1024 * 1024
      ? `${(bps / (1024 * 1024)).toFixed(1)} MB/sn`
      : `${Math.round(bps / 1024)} KB/sn`;
  };
  const [catalogVisited, setCatalogVisited] = useState(false);
  useEffect(() => {
    if (activePage === 'catalog') setCatalogVisited(true);
  }, [activePage]);
  const loading = <div role="status" className="py-4 text-sm text-[var(--text-secondary)]">{settings.language==='en' ? 'Loading…' : 'Yükleniyor…'}</div>;
  const [collapsed, setCollapsed] = useState(false);
  const [catalogDockCollapsed, setCatalogDockCollapsed] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const isMinimal = (settings.uiStyle || 'minimal') === 'minimal';

  useEffect(() => {
    if (queue.length > 0 || batchRunning) {
      setCatalogDockCollapsed(false);
    }
  }, [queue.length, batchRunning]);

  const showCatalogDock =
    activePage === 'catalog' && (queue.length > 0 || batchRunning) && !catalogDockCollapsed;

  useEffect(() => {
    return installDomTranslator(settings.language || 'tr');
  }, [settings.language]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Restore only on a renderer reload. Normal navigation still starts at the top.
  const firstPage = useRef(activePage);
  React.useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const key = 'smp.mainScroll';
    let target = 0;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (firstPage.current === activePage && saved?.page === activePage && Number.isFinite(saved.top))
        target = Math.max(0,saved.top);
    } catch { /* Start at the top. */ }
    const save = () => {
      if (target) return;
      try { sessionStorage.setItem(key,JSON.stringify({page:activePage,top:main.scrollTop})); } catch {}
    };
    const observer = new ResizeObserver(() => {
      if (target) main.scrollTop = target;
    });
    const finish = () => {
      target = 0;
      observer.disconnect();
      save();
    };
    main.scrollTop = target;
    setShowScrollTop(main.scrollTop > 260);
    if (target && main.firstElementChild) observer.observe(main.firstElementChild);
    else finish();
    const timer = window.setTimeout(finish,8000);
    main.addEventListener('scroll',save);
    const inputs = ['wheel','pointerdown','touchstart','keydown'] as const;
    inputs.forEach(name => main.addEventListener(name,finish,{once:true}));
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      main.removeEventListener('scroll',save);
      inputs.forEach(name => main.removeEventListener(name,finish));
    };
  }, [activePage]);

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'catalog':
        return null;
      case 'uninstaller':
        return <DeepUninstallerPage />;
      case 'cleaner':
        return <CleanerPage />;
      case 'diskHealth':
        return <DiskHealthPage />;
      case 'monitor':
        return <MonitorPage />;
      case 'optimizer':
        return <OptimizerPage />;
      case 'repair':
        return <NetworkPage repair />;
      case 'network':
        return <NetworkPage />;
      case 'security':
        return <SecurityPage />;
      case 'privacy':
        return <PrivacyPage />;
      case 'drivers':
        return <DriversPage />;
      case 'startup':
        return <StartupPage />;
      case 'usb':
        return <ToolkitPage mode="usb" />;
      case 'toolkit':
        return <ToolkitPage mode="toolkit" />;
      case 'settings':
        return <SettingsPage />;
    }
  };

  return (
    <div className="h-full w-full flex flex-col app-mesh-bg overflow-hidden">
      <TitleBar onOpenPalette={() => setPaletteOpen(true)} />
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
        <main
          ref={mainRef}
          onScroll={(e) => setShowScrollTop(e.currentTarget.scrollTop > 260)}
          className={`flex-1 overflow-y-auto ${
            isMinimal
              ? `${showCatalogDock ? 'px-5' : 'px-7'} pt-6 pb-16`
              : 'px-6 pt-5 pb-20'
          }`}
        >
          <div
            className={
              isMinimal
                ? showCatalogDock
                  ? 'max-w-[1360px] mx-auto w-full'
                  : 'max-w-[1160px] mx-auto w-full'
                : ''
            }
          >
            {/* Keep filters after the first visit, release the card grid when hidden. */}
            {(catalogVisited || activePage === 'catalog') && (
              <ErrorBoundary resetKey="catalog">
                <React.Suspense fallback={activePage === 'catalog' ? loading : null}>
                  <CatalogPage
                    showDockedPanel={showCatalogDock}
                    onToggleDock={()=>setCatalogDockCollapsed(value=>!value)}
                    onExpandDock={() => setCatalogDockCollapsed(false)}
                  />
                </React.Suspense>
              </ErrorBoundary>
            )}

            {activePage !== 'catalog' && (
              <motion.div
                key={activePage}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
              >
                <AdminRequiredBanner />
                <ErrorBoundary resetKey={activePage}>
                  <React.Suspense fallback={loading}>{renderPage()}</React.Suspense>
                </ErrorBoundary>
              </motion.div>
            )}
          </div>
        </main>
        <DockedQueuePanel
          open={showCatalogDock}
          onCollapse={() => setCatalogDockCollapsed(true)}
        />
      </div>
      <QueueDrawer />
      <AppDetailModal />
      <CompanionAppModal />
      <AdminPromptModal />
      <BatchSummaryModal />
      <DeepUninstallWizardModal
        key={pendingDeepCleanApp?.id}
        program={pendingDeepCleanApp}
        initialStep={2}
        onClose={clearPendingDeepCleanApp}
        onCompleted={() => refreshInstalledStatus()}
      />
      <ToastStack />
      <AnimatePresence>
        {showUpdateBanner && releasesReport?.hasUpdate && !(activePage==='settings' && updateDownloadProgress?.status==='error') && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            className="fixed bottom-[96px] left-2.5 z-50 w-[328px] max-w-[calc(100vw-20px)] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  Yeni sürüm hazır · v{releasesReport.latestVersion}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Mevcut sürüm · v{releasesReport.currentVersion}
                </div>
              </div>
              <button
                onClick={dismissUpdateBanner}
                className="p-1 rounded-lg hover:bg-white/10 text-[var(--text-muted)] shrink-0"
                aria-label="Kapat"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {updateDownloadProgress &&
              (updateDownloadProgress.status === 'downloading' ||
                updateDownloadProgress.status === 'paused' ||
                updateDownloadProgress.status === 'launching') && (
                <div className="space-y-1.5">
                  <div className="flex justify-between gap-2 text-[10px] font-mono">
                    <span className="truncate">{updateDownloadProgress.fileName}</span>
                    <span
                      className={`font-bold shrink-0 ${
                        updateDownloadProgress.status === 'paused'
                          ? 'text-amber-500'
                          : 'text-emerald-500'
                      }`}
                    >
                      {updateDownloadProgress.status === 'launching'
                        ? 'Başlatılıyor...'
                        : updateDownloadProgress.status === 'paused'
                          ? `Duraklatıldı · %${updateDownloadProgress.percent}`
                          : `%${updateDownloadProgress.percent}`}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--border-strong)] overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        updateDownloadProgress.status === 'paused'
                          ? 'bg-amber-400'
                          : 'bg-emerald-500'
                      }`}
                      style={{
                        width: `${updateDownloadProgress.status === 'launching' ? 100 : updateDownloadProgress.percent}%`,
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] font-mono text-[var(--text-muted)]">
                    <span>
                      {formatBytes(updateDownloadProgress.downloadedBytes)}
                      {updateDownloadProgress.totalBytes > 0
                        ? ` / ${formatBytes(updateDownloadProgress.totalBytes)}`
                        : ''}
                    </span>
                    {updateDownloadProgress.status === 'downloading' &&
                      fmtSpeed(updateDownloadProgress.speedBytesPerSec) && (
                        <span className="text-cyan-400 font-semibold">
                          {fmtSpeed(updateDownloadProgress.speedBytesPerSec)}
                        </span>
                      )}
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)]">
                    <span>Geçen: {fmtDuration(updateDownloadProgress.elapsedSec)}</span>
                    {updateDownloadProgress.status === 'downloading' &&
                      updateDownloadProgress.etaSec !== undefined && (
                        <span>Kalan: ~{fmtDuration(updateDownloadProgress.etaSec)}</span>
                      )}
                  </div>
                </div>
              )}
            {updateDownloadProgress?.status === 'error' &&
             updateDownloadProgress.downloadUrl === pickUpdate(releasesReport.releases.find(r=>r.isLatest)?.assets,releasesReport)?.downloadUrl
              ? <UpdateFailure /> : updateDownloadProgress &&
            (updateDownloadProgress.status === 'downloading' ||
              updateDownloadProgress.status === 'paused') ? (
              <div className="flex items-center gap-2">
                {updateDownloadProgress.status === 'paused' ? (
                  <button
                    onClick={() => resumeUpdateDownload()}
                    className="flex-1 px-3 py-1.5 rounded-xl update-action min-h-9 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Devam Et
                  </button>
                ) : (
                  <button
                    onClick={() => pauseUpdateDownload()}
                    className="flex-1 px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-600 dark:text-amber-300 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-amber-500/30 transition"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    Duraklat
                  </button>
                )}
                <button
                  onClick={() => cancelUpdateDownload()}
                  className="px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-600 dark:text-rose-300 text-xs font-semibold flex items-center justify-center gap-1 hover:bg-rose-500/25 transition"
                >
                  <Square className="w-3 h-3" />
                  İptal
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => startInAppUpdate()}
                  disabled={downloadingUpdate}
                  className="flex-1 px-3 py-1.5 rounded-xl update-action min-h-9 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {downloadingUpdate ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Şimdi Güncelle
                </button>
                <button
                  onClick={dismissUpdateBanner}
                  className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium"
                >
                  Sonra
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <AnimatePresence>
        {showScrollTop && (
          <motion.button
            type="button"
            aria-label="En üste çık"
            title="En üste çık"
            style={showCatalogDock ? { right: 344 } : undefined}
            initial={{ opacity: 0, y: 18, scale: 0.85 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.85 }}
            whileHover={{ y: -3, scale: 1.06 }}
            whileTap={{ scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            onClick={() => mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
            className={
              isMinimal
                ? 'fixed bottom-6 right-6 z-40 w-10 h-10 rounded-full bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-card-hover)] shadow-md flex items-center justify-center cursor-pointer transition-colors'
                : 'fixed bottom-6 right-6 z-40 w-11 h-11 rounded-full bg-gradient-to-br from-blue-500 via-indigo-500 to-cyan-400 text-white shadow-lg shadow-blue-500/35 border border-white/25 flex items-center justify-center cursor-pointer'
            }
          >
            <ArrowUp className="w-5 h-5" />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <DiskProvider><Shell /></DiskProvider>
    </AppProvider>
  );
}
