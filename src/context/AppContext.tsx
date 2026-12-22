import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import catalogRaw from '../data/catalog.json';
import {
  BatchProgressEvent,
  CatalogApp,
  InstalledStatusResult,
  PageId,
  QueueItem,
  SystemTelemetry,
  ToastMessage,
  UserSettings,
} from '../types/smp';

const DEFAULT_SETTINGS: UserSettings = {
  theme: 'dark',
  defaultSource: 'winget',
  defaultArch: 'x64',
  createDesktopShortcut: true,
};

interface AppContextValue {
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  settings: UserSettings;
  updateSettings: (next: Partial<UserSettings>) => Promise<void>;
  catalog: CatalogApp[];
  telemetry: SystemTelemetry | null;
  refreshTelemetry: () => Promise<void>;
  installedStatus: InstalledStatusResult | null;
  isCheckingStatus: boolean;
  refreshInstalledStatus: (notify?: boolean) => Promise<void>;
  isAppInstalled: (app: CatalogApp) => boolean;
  isAppUpgradable: (app: CatalogApp) => boolean;
  queue: QueueItem[];
  isQueueOpen: boolean;
  setQueueOpen: (open: boolean) => void;
  isInQueue: (appId: string) => boolean;
  toggleQueueItem: (app: CatalogApp) => void;
  addManyToQueue: (apps: CatalogApp[]) => void;
  removeManyFromQueue: (appIds: string[]) => void;
  removeFromQueue: (appId: string) => void;
  clearQueue: () => void;
  reorderQueue: (items: QueueItem[]) => void;
  setQueueItemSource: (appId: string, source: 'winget' | 'msstore') => void;
  setQueueItemVersion: (appId: string, version?: string) => void;
  batchRunning: boolean;
  batchProgress: BatchProgressEvent | null;
  batchLogs: string[];
  clearBatchLogs: () => void;
  runBatch: (operation: 'install' | 'upgrade' | 'uninstall', customItems?: QueueItem[]) => Promise<void>;
  cancelBatch: () => Promise<void>;
  selectedDetailApp: CatalogApp | null;
  setSelectedDetailApp: (app: CatalogApp | null) => void;
  toasts: ToastMessage[];
  pushToast: (title: string, kind?: ToastMessage['kind'], description?: string) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const catalog = useMemo(() => catalogRaw as CatalogApp[], []);
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);
  const [installedStatus, setInstalledStatus] = useState<InstalledStatusResult | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [isQueueOpen, setQueueOpen] = useState(false);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState<BatchProgressEvent | null>(null);
  const [batchLogs, setBatchLogs] = useState<string[]>([]);
  const [selectedDetailApp, setSelectedDetailApp] = useState<CatalogApp | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastCounter = useRef(0);

  const pushToast = useCallback(
    (title: string, kind: ToastMessage['kind'] = 'info', description?: string) => {
      const id = `toast-${Date.now()}-${++toastCounter.current}`;
      setToasts((prev) => [...prev.slice(-4), { id, title, kind, description }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Load settings
  useEffect(() => {
    if (!window.smp) return;
    window.smp.settings.load().then((loaded) => {
      if (loaded) setSettings(loaded);
    });
  }, []);

  // Apply theme class to document root
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  const updateSettings = useCallback(async (next: Partial<UserSettings>) => {
    setSettings((prev) => ({ ...prev, ...next }));
    if (window.smp) {
      const saved = await window.smp.settings.save(next);
      setSettings(saved);
    }
  }, []);

  const refreshTelemetry = useCallback(async () => {
    if (!window.smp) return;
    try {
      const data = await window.smp.system.telemetry();
      setTelemetry(data);
    } catch {}
  }, []);

  const refreshInstalledStatus = useCallback(async (notify = false) => {
    if (!window.smp) return;
    setIsCheckingStatus(true);
    try {
      const res = await window.smp.winget.status();
      setInstalledStatus(res);
      if (notify) {
        const upCount = res?.upgradableIds?.length ?? 0;
        const instCount = res?.installedIds?.length ?? 0;
        pushToast(
          'Liste yenilendi',
          'success',
          `${instCount} yüklü · ${upCount > 0 ? `${upCount} güncelleme mevcut` : 'Tüm uygulamalar güncel'}`
        );
      }
    } catch {
      pushToast('Durum kontrolü başarısız', 'error', 'WinGet listesi okunamadı.');
    } finally {
      setIsCheckingStatus(false);
    }
  }, [pushToast]);

  // Initial telemetry + polling + status scan
  useEffect(() => {
    refreshTelemetry();
    refreshInstalledStatus();
    const timer = setInterval(refreshTelemetry, 3500);
    return () => clearInterval(timer);
  }, [refreshTelemetry, refreshInstalledStatus]);

  // Subscribe to WinGet batch progress
  useEffect(() => {
    if (!window.smp) return;
    return window.smp.winget.onProgress((ev) => {
      setBatchProgress(ev);
      if (ev.line) {
        setBatchLogs((prev) => [...prev.slice(-240), ev.line!]);
      }
      if (ev.status === 'done' || ev.status === 'cancelled') {
        setBatchRunning(false);
        refreshInstalledStatus();
        if (ev.status === 'done') {
          const okCount = ev.succeeded?.length ?? 0;
          const failCount = ev.failed?.length ?? 0;
          pushToast(
            'Toplu işlem tamamlandı',
            failCount > 0 ? 'warning' : 'success',
            `${okCount} başarılı, ${failCount} başarısız`
          );
        } else {
          pushToast('İşlem iptal edildi', 'warning');
        }
      }
    });
  }, [pushToast, refreshInstalledStatus]);

  const installedIdSet = useMemo(
    () => new Set((installedStatus?.installedIds || []).map((s) => s.toLowerCase())),
    [installedStatus]
  );
  const installedNameLower = useMemo(
    () => (installedStatus?.installedNames || []).map((s) => s.toLowerCase()),
    [installedStatus]
  );
  const upgradableIdSet = useMemo(
    () => new Set((installedStatus?.upgradableIds || []).map((s) => s.toLowerCase())),
    [installedStatus]
  );

  const isAppInstalled = useCallback(
    (app: CatalogApp) => {
      if (!installedStatus) return false;
      const ids = [app.wingetId, app.normalId, app.storeId].filter(Boolean).map((x) => x.toLowerCase());
      if (ids.some((id) => installedIdSet.has(id))) return true;
      const checkNames = [app.registryName, app.name].filter(Boolean).map((x) => x.toLowerCase());
      return checkNames.some((n) => n.length >= 3 && installedNameLower.some((inName) => inName === n || inName.startsWith(n + ' ')));
    },
    [installedIdSet, installedNameLower, installedStatus]
  );

  const isAppUpgradable = useCallback(
    (app: CatalogApp) => {
      if (!installedStatus) return false;
      const ids = [app.wingetId, app.normalId, app.storeId].filter(Boolean).map((x) => x.toLowerCase());
      return ids.some((id) => upgradableIdSet.has(id));
    },
    [installedStatus, upgradableIdSet]
  );

  const getDefaultSourceForApp = useCallback(
    (app: CatalogApp): 'winget' | 'msstore' => {
      if (app.storeOnly) return 'msstore';
      if (settings.defaultSource === 'msstore' && app.storeId) return 'msstore';
      return 'winget';
    },
    [settings.defaultSource]
  );

  const isInQueue = useCallback(
    (appId: string) => queue.some((q) => q.app.id === appId),
    [queue]
  );

  const toggleQueueItem = useCallback(
    (app: CatalogApp) => {
      setQueue((prev) => {
        if (prev.some((q) => q.app.id === app.id)) {
          return prev.filter((q) => q.app.id !== app.id);
        }
        return [...prev, { app, source: getDefaultSourceForApp(app) }];
      });
    },
    [getDefaultSourceForApp]
  );

  const addManyToQueue = useCallback(
    (apps: CatalogApp[]) => {
      setQueue((prev) => {
        const existing = new Set(prev.map((q) => q.app.id));
        const additions: QueueItem[] = [];
        for (const app of apps) {
          if (!existing.has(app.id)) {
            additions.push({ app, source: getDefaultSourceForApp(app) });
            existing.add(app.id);
          }
        }
        return [...prev, ...additions];
      });
    },
    [getDefaultSourceForApp]
  );

  const removeManyFromQueue = useCallback((appIds: string[]) => {
    const idSet = new Set(appIds);
    setQueue((prev) => prev.filter((q) => !idSet.has(q.app.id)));
  }, []);

  const removeFromQueue = useCallback((appId: string) => {
    setQueue((prev) => prev.filter((q) => q.app.id !== appId));
  }, []);

  const clearQueue = useCallback(() => setQueue([]), []);

  const reorderQueue = useCallback((items: QueueItem[]) => setQueue(items), []);

  const setQueueItemSource = useCallback((appId: string, source: 'winget' | 'msstore') => {
    setQueue((prev) => prev.map((q) => (q.app.id === appId ? { ...q, source } : q)));
  }, []);

  const setQueueItemVersion = useCallback((appId: string, version?: string) => {
    setQueue((prev) => prev.map((q) => (q.app.id === appId ? { ...q, version } : q)));
  }, []);

  const clearBatchLogs = useCallback(() => setBatchLogs([]), []);

  const runBatch = useCallback(
    async (operation: 'install' | 'upgrade' | 'uninstall', customItems?: QueueItem[]) => {
      if (!window.smp) {
        pushToast('Electron ortamı gerekli', 'warning', 'Bu işlem masaüstü uygulamasında çalışır.');
        return;
      }
      const target = customItems ?? queue;
      if (target.length === 0) {
        pushToast('Kuyruk boş', 'info', 'Önce en az bir uygulama seçin.');
        return;
      }
      setQueueOpen(true);
      setBatchRunning(true);
      setBatchLogs([]);
      const payload = target.map((q) => ({
        id: q.app.id,
        name: q.app.name,
        wingetId: q.app.wingetId,
        storeId: q.app.storeId,
        normalId: q.app.normalId,
        source: q.source,
        version: q.version,
        arch: settings.defaultArch,
      }));
      try {
        await window.smp.winget.batch(operation, payload);
      } catch (err) {
        setBatchRunning(false);
        pushToast('İşlem hatası', 'error', (err as Error).message);
      }
    },
    [pushToast, queue, settings.defaultArch]
  );

  const cancelBatch = useCallback(async () => {
    if (window.smp) {
      await window.smp.winget.cancel();
    }
  }, []);

  return (
    <AppContext.Provider
      value={{
        activePage,
        setActivePage,
        settings,
        updateSettings,
        catalog,
        telemetry,
        refreshTelemetry,
        installedStatus,
        isCheckingStatus,
        refreshInstalledStatus,
        isAppInstalled,
        isAppUpgradable,
        queue,
        isQueueOpen,
        setQueueOpen,
        isInQueue,
        toggleQueueItem,
        addManyToQueue,
        removeManyFromQueue,
        removeFromQueue,
        clearQueue,
        reorderQueue,
        setQueueItemSource,
        setQueueItemVersion,
        batchRunning,
        batchProgress,
        batchLogs,
        clearBatchLogs,
        runBatch,
        cancelBatch,
        selectedDetailApp,
        setSelectedDetailApp,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
