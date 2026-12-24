import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import { QueueDrawer } from './components/QueueDrawer';
import { AppDetailModal } from './components/AppDetailModal';
import { AdminPromptModal } from './components/AdminPromptModal';
import { BatchSummaryModal } from './components/BatchSummaryModal';
import { DeepUninstallWizardModal } from './components/DeepUninstallWizardModal';
import { ToastStack } from './components/ToastStack';
import { CommandPalette } from './components/CommandPalette';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardPage } from './pages/DashboardPage';
import { CatalogPage } from './pages/CatalogPage';
import { DeepUninstallerPage } from './pages/DeepUninstallerPage';
import { CleanerPage } from './pages/CleanerPage';
import { DiskHealthPage } from './pages/DiskHealthPage';
import { MonitorPage } from './pages/MonitorPage';
import { OptimizerPage } from './pages/OptimizerPage';
import { NetworkPage } from './pages/NetworkPage';
import { SecurityPage } from './pages/SecurityPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { DriversPage } from './pages/DriversPage';
import { StartupPage } from './pages/StartupPage';
import { ToolkitPage } from './pages/ToolkitPage';
import { SettingsPage } from './pages/SettingsPage';

const Shell: React.FC = () => {
  const { activePage, pendingDeepCleanApp, clearPendingDeepCleanApp, refreshInstalledStatus } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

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

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
    setShowScrollTop(false);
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
      case 'toolkit':
        return <ToolkitPage />;
      case 'settings':
        return <SettingsPage />;
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col app-mesh-bg overflow-hidden">
      <TitleBar onOpenPalette={() => setPaletteOpen(true)} />
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
        <main
          ref={mainRef}
          onScroll={(e) => setShowScrollTop(e.currentTarget.scrollTop > 260)}
          className="flex-1 overflow-y-auto px-6 py-5"
        >
          {/* Keep CatalogPage permanently mounted for 0ms instant switching */}
          <div className={activePage === 'catalog' ? 'block' : 'hidden'}>
            <ErrorBoundary resetKey="catalog">
              <CatalogPage />
            </ErrorBoundary>
          </div>

          {activePage !== 'catalog' && (
            <motion.div
              key={activePage}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.14, ease: 'easeOut' }}
            >
              <ErrorBoundary resetKey={activePage}>
                {renderPage()}
              </ErrorBoundary>
            </motion.div>
          )}
        </main>
      </div>
      <QueueDrawer />
      <AppDetailModal />
      <AdminPromptModal />
      <BatchSummaryModal />
      <DeepUninstallWizardModal
        program={pendingDeepCleanApp}
        initialStep={2}
        onClose={clearPendingDeepCleanApp}
        onCompleted={() => refreshInstalledStatus()}
      />
      <ToastStack />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <AnimatePresence>
        {showScrollTop && (
          <motion.button
            type="button"
            aria-label="En üste çık"
            title="En üste çık"
            initial={{ opacity: 0, y: 18, scale: 0.85 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.85 }}
            whileHover={{ y: -3, scale: 1.06 }}
            whileTap={{ scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            onClick={() => mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
            className="fixed bottom-6 right-6 z-40 w-11 h-11 rounded-full bg-gradient-to-br from-blue-500 via-indigo-500 to-cyan-400 text-white shadow-lg shadow-blue-500/35 border border-white/25 flex items-center justify-center cursor-pointer"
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
      <Shell />
    </AppProvider>
  );
}
