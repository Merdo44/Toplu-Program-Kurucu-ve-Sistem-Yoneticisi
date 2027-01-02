import { useSavedList, HistoryRecord } from './catalogTools';
import { createCatalogMatcher } from './catalogMatcher';
import { compatible, pickUpdate } from '../updateAssets';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import catalogRaw from '../data/catalog.json';
import { COMPANION_APP_PAIRS } from '../data/presets';
import {
  BatchItemState,
  BatchLogEntry,
  BatchOutcomeItem,
  BatchProgressEvent,
  BatchSummary,
  CatalogApp,
  InstalledProgram,
  InstalledStatusResult,
  PAGE_IDS,
  PageId,
  QueueItem,
  ReleaseAssetInfo,
  ReleasesReport,
  SystemTelemetry,
  ToastMessage,
  UpdateDownloadProgress,
  UserSettings,
} from '../types/smp';

export interface CompanionPromptState {
  clickedApp: CatalogApp;
  companionApp: CatalogApp;
  title: string;
  reason: string;
}

export interface ItemProgressEntry {
  state: BatchItemState;
  percent: number;
  reason?: string;
  exitCode?: number | string;
}

const DEFAULT_SETTINGS: UserSettings = {
  theme: 'dark',
  uiStyle: 'minimal',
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
  installationLabel: ReturnType<typeof createCatalogMatcher>;
  isAppInstalled: (app: CatalogApp) => boolean;
  isAppUpgradable: (app: CatalogApp) => boolean;
  catalogInstalledCount: number;
  catalogUpgradableCount: number;
  pendingDeepCleanApp: InstalledProgram | null;
  clearPendingDeepCleanApp: () => void;
  pendingCompanionPrompt: CompanionPromptState | null;
  resolveCompanionPrompt: (includeCompanion: boolean) => void;
  dismissCompanionPrompt: () => void;
  excluded: string[];
  toggleExclusion: (id:string)=>void;
  favorites: string[];
  toggleFavorite: (id:string)=>void;
  history: HistoryRecord[];
  clearHistory: ()=>void;
  queue: QueueItem[];
  isQueueOpen: boolean;
  setQueueOpen: (open: boolean) => void;
  isInQueue: (appId: string) => boolean;
  toggleQueueItem: (app: CatalogApp) => void;
  addManyToQueue: (apps: CatalogApp[], preferences?: Map<string, Partial<Omit<QueueItem, 'app'>>>) => void;
  removeManyFromQueue: (appIds: string[]) => void;
  removeFromQueue: (appId: string) => void;
  clearQueue: () => void;
  reorderQueue: (items: QueueItem[]) => void;
  setQueueItemSource: (appId: string, source: 'winget' | 'msstore') => void;
  setQueueItemVersion: (appId: string, version?: string) => void;
  batchRunning: boolean;
  batchProgress: BatchProgressEvent | null;
  batchLogs: BatchLogEntry[];
  logLang: 'tr' | 'en';
  setLogLang: (lang: 'tr' | 'en') => void;
  itemProgressMap: Record<string, ItemProgressEntry>;
  lastBatchSummary: BatchSummary | null;
  clearBatchSummary: () => void;
  runBatch: (
    operation: 'install' | 'upgrade' | 'uninstall',
    customItems?: QueueItem[],
    deepCleanAfterUninstall?: boolean
  ) => Promise<void>;
  cancelBatch: () => Promise<void>;
  selectedDetailApp: CatalogApp | null;
  setSelectedDetailApp: (app: CatalogApp | null) => void;
  toasts: ToastMessage[];
  pushToast: (title: string, kind?: ToastMessage['kind'], description?: string) => void;
  dismissToast: (id: string) => void;
  releasesReport: ReleasesReport | null;
  loadingReleases: boolean;
  refreshReleases: (notify?: boolean) => Promise<void>;
  updateDownloadProgress: UpdateDownloadProgress | null;
  downloadingUpdate: boolean;
  startInAppUpdate: (asset?: ReleaseAssetInfo) => Promise<void>;
  pauseUpdateDownload: () => Promise<void>;
  resumeUpdateDownload: () => Promise<void>;
  cancelUpdateDownload: () => Promise<void>;
  showUpdateBanner: boolean;
  dismissUpdateBanner: () => void;
  pageActivity: Partial<Record<PageId, PageActivity>>;
  setPageActivity: (page: PageId, activity: PageActivity | null) => void;
}

export interface PageActivity {
  status: 'running' | 'done' | 'error';
  percent?: number;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const catalog = useMemo(() => catalogRaw as CatalogApp[], []);
  const [activePage, setActivePage] = useState<PageId>(() => {
    try {
      const saved = sessionStorage.getItem('smp.activePage');
      return PAGE_IDS.find(id => id === saved) ?? 'dashboard';
    } catch { return 'dashboard'; }
  });
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);
  const [installedStatus, setInstalledStatus] = useState<InstalledStatusResult | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [excluded,setExcluded]=useSavedList<string>('smp.excludedUpdates',v=>typeof v==='string');
  const toggleExclusion=useCallback((id:string)=>setExcluded(prev=>prev.includes(id)?prev.filter(k=>k!==id):[...prev,id]),[setExcluded]);
  const exclusionsRef=useRef(excluded);
  exclusionsRef.current=excluded;
  const [favorites,setFavorites]=useSavedList<string>('smp.favorites',v=>typeof v==='string');
  const toggleFavorite=useCallback((id:string)=>setFavorites(prev=>prev.includes(id)?prev.filter(k=>k!==id):[...prev,id]),[setFavorites]);
  const [history,setHistory]=useSavedList<HistoryRecord>('smp.catalog.history',v=>
    !!v && ['install','upgrade','uninstall'].includes(v.operation) && [v.succeeded,v.failed,v.warnings].every(Array.isArray));
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [isQueueOpen, setQueueOpen] = useState(false);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState<BatchProgressEvent | null>(null);
  const [batchLogs, setBatchLogs] = useState<BatchLogEntry[]>([]);
  const [logLang, setLogLang] = useState<'tr' | 'en'>('tr');
  const [itemProgressMap, setItemProgressMap] = useState<Record<string, ItemProgressEntry>>({});
  const [lastBatchSummary, setLastBatchSummary] = useState<BatchSummary | null>(null);
  const [selectedDetailApp, setSelectedDetailApp] = useState<CatalogApp | null>(null);
  const [deepCleanQueue, setDeepCleanQueue] = useState<InstalledProgram[]>([]);
  const pendingDeepCleanApp = deepCleanQueue[0] ?? null;
  const clearPendingDeepCleanApp = useCallback(() => {
    setDeepCleanQueue((prev) => prev.slice(1));
  }, []);
  const [pendingCompanionPrompt, setPendingCompanionPrompt] = useState<CompanionPromptState | null>(null);
  const dismissCompanionPrompt = useCallback(() => setPendingCompanionPrompt(null), []);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [releasesReport, setReleasesReport] = useState<ReleasesReport | null>(null);
  const [loadingReleases, setLoadingReleases] = useState(false);
  const [updateDownloadProgress, setUpdateDownloadProgress] = useState<UpdateDownloadProgress | null>(null);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [showUpdateBanner, setShowUpdateBanner] = useState(false);
  const [pageActivity, setPageActivityState] = useState<Partial<Record<PageId, PageActivity>>>({});
  const toastCounter = useRef(0);
  const activePageRef = useRef<PageId>(activePage);

  useEffect(() => {
    activePageRef.current = activePage;
    try { sessionStorage.setItem('smp.activePage',activePage); } catch { /* Storage unavailable. */ }
  }, [activePage]);

  const setPageActivity = useCallback((page: PageId, activity: PageActivity | null) => {
    setPageActivityState((prev) => {
      if (!activity) {
        if (!(page in prev)) return prev;
        const next = { ...prev };
        delete next[page];
        return next;
      }
      if (
        (activity.status === 'done' || activity.status === 'error') &&
        activePageRef.current === page
      ) {
        if (!(page in prev)) return prev;
        const next = { ...prev };
        delete next[page];
        return next;
      }
      return { ...prev, [page]: activity };
    });
  }, []);

  const navigateToPage = useCallback((page: PageId) => {
    setActivePage(page);
    setPageActivityState((prev) => {
      const cur = prev[page];
      if (!cur || cur.status === 'running') return prev;
      const next = { ...prev };
      delete next[page];
      return next;
    });
  }, []);

  // Auto-sync catalog activity from batchRunning / lastBatchSummary
  useEffect(() => {
    if (batchRunning) {
      setPageActivity('catalog', { status: 'running', percent: batchProgress?.percent });
    } else if (lastBatchSummary) {
      setPageActivity('catalog', {
        status: lastBatchSummary.failed.length > 0 ? 'error' : 'done',
        percent: 100,
      });
    }
  }, [batchRunning, batchProgress?.percent, lastBatchSummary, setPageActivity]);

  // Global background listeners for USB & Ventoy (ISO download / USB write / Ventoy install)
  useEffect(() => {
    const uIso = window.smp?.usb?.onIsoProgress?.((ev) => {
      if (!ev) return;
      if (ev.status === 'copying') {
        setPageActivity('usb', { status: 'running', percent: ev.percent });
      } else if (ev.status === 'done') {
        setPageActivity('usb', { status: 'done', percent: 100 });
      } else if (ev.status === 'error') {
        setPageActivity('usb', { status: 'error' });
      } else if (ev.status === 'cancelled' || ev.status === 'paused') {
        setPageActivity('usb', null);
      }
    });
    const uVentoy = window.smp?.usb?.onVentoyProgress?.((ev) => {
      if (!ev) return;
      if (ev.status?.startsWith('Hata:')) {
        setPageActivity('usb', { status: 'error' });
      } else if (ev.percent >= 100) {
        setPageActivity('usb', { status: 'done', percent: 100 });
      } else {
        setPageActivity('usb', { status: 'running', percent: ev.percent });
      }
    });
    const uSpeed = window.smp?.network?.onSpeedProgress?.((ev) => {
      if (!ev) return;
      if (ev.phase === 'done') {
        setPageActivity('network', { status: 'done', percent: 100 });
      } else {
        setPageActivity('network', { status: 'running', percent: ev.progressPercent });
      }
    });
    return () => {
      uIso?.();
      uVentoy?.();
      uSpeed?.();
    };
  }, [setPageActivity]);

  // Sync in-app update download progress to Settings sidebar badge
  useEffect(() => {
    if (!updateDownloadProgress) return;
    if (updateDownloadProgress.status === 'downloading' || updateDownloadProgress.status === 'launching') {
      setPageActivity('settings', { status: 'running', percent: updateDownloadProgress.percent });
    } else if (updateDownloadProgress.status === 'done') {
      setPageActivity('settings', { status: 'done', percent: 100 });
    } else if (updateDownloadProgress.status === 'error') {
      setPageActivity('settings', { status: 'error' });
    } else if (updateDownloadProgress.status === 'paused' || updateDownloadProgress.status === 'cancelled') {
      setPageActivity('settings', null);
    }
  }, [updateDownloadProgress, setPageActivity]);
  const lastReleaseCheckRef = useRef(0);
  const notifiedVersionRef = useRef<string | null>(null);
  const updateBusy = useRef(false);
  const activeUpdateAssetRef = useRef<ReleaseAssetInfo | null>(null);
  const queueRef = useRef<QueueItem[]>([]);
  const activeBatchItemsRef = useRef<QueueItem[]>([]);
  const itemProgressMapRef = useRef<Record<string, ItemProgressEntry>>({});
  const deepCleanRef = useRef(false);
  const lastBatchAppsRef = useRef<CatalogApp[]>([]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    itemProgressMapRef.current = itemProgressMap;
  }, [itemProgressMap]);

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

  const dismissUpdateBanner = useCallback(() => setShowUpdateBanner(false), []);

  const refreshReleases = useCallback(
    async (notify = false) => {
      if (!window.smp?.app?.releases) return;
      setLoadingReleases(true);
      try {
        lastReleaseCheckRef.current = Date.now();
        const rep = await window.smp.app.releases();
        setReleasesReport(rep);
        const available = pickUpdate(rep.releases.find(r => r.isLatest)?.assets, rep);
        if (rep.hasUpdate && available) {
          setShowUpdateBanner(true);
          if (!notify && rep.latestVersion && rep.latestVersion !== notifiedVersionRef.current) {
            notifiedVersionRef.current = rep.latestVersion;
            pushToast(
              `Yeni sürüm mevcut: v${rep.latestVersion}`,
              'info',
              'Sol alttaki güncelleme butonundan tek tıkla güncelleyebilirsiniz.'
            );
          }
        }
        if (rep.error && notify) {
          pushToast('Sürüm kontrolü uyarısı', 'warning', rep.error);
        } else if (notify) {
          if (rep.hasUpdate && !available) {
            pushToast('Yeni sürüm mevcut', 'info', 'Bu sistem için uyumlu paket henüz yayımlanmadı.');
          } else if (rep.hasUpdate) {
            pushToast(
              'Yeni sürüm mevcut!',
              'success',
              `v${rep.latestVersion} indirilebilir (mevcut: v${rep.currentVersion}).`
            );
          } else {
            pushToast('En güncel sürümü kullanıyorsunuz', 'success', `v${rep.currentVersion}`);
          }
        }
      } catch {
        if (notify) pushToast('Güncelleme kontrolü başarısız', 'error');
      } finally {
        setLoadingReleases(false);
      }
    },
    [pushToast]
  );

  const startInAppUpdate = useCallback(
    async (explicitAsset?: ReleaseAssetInfo) => {
      if (updateBusy.current || !window.smp?.app?.downloadRelease) return;
      const rep = releasesReport;
      const latestRel = rep?.releases.find((r) => r.isLatest);
      const targetAsset = explicitAsset ?? pickUpdate(latestRel?.assets, rep);
      if (!targetAsset || !compatible(targetAsset, rep)) {
        setActivePage('settings');
        pushToast('Uygun kurulum dosyası bulunamadı', 'warning', 'Lütfen sürüm merkezinden manuel seçin.');
        return;
      }
      updateBusy.current = true;
      activeUpdateAssetRef.current = targetAsset;
      setDownloadingUpdate(true);
      if (!explicitAsset) {
        setShowUpdateBanner(true);
      }
      setUpdateDownloadProgress((prev) =>
        prev && prev.status === 'paused' && prev.downloadUrl === targetAsset.downloadUrl
          ? { ...prev, status: 'downloading', speedBytesPerSec: 0 }
          : {
              fileName: targetAsset.name,
              downloadUrl: targetAsset.downloadUrl,
              percent: 0,
              downloadedBytes: 0,
              totalBytes: targetAsset.size,
              speedBytesPerSec: 0,
              elapsedSec: 0,
              status: 'downloading',
            }
      );
      try {
        const res = await window.smp.app.downloadRelease(targetAsset.downloadUrl, targetAsset.name);
        if (res.paused) {
          pushToast('Güncelleme duraklatıldı', 'warning', 'İstediğiniz zaman devam edebilirsiniz.');
        } else if (res.cancelled) {
          setUpdateDownloadProgress(null);
          pushToast('Güncelleme iptal edildi', 'info');
        } else if (res.success) {
          setUpdateDownloadProgress(prev => prev && prev.status==='downloading'
            ? {...prev, status:res.launched ? 'launching' : 'done',percent:100} : prev);
          if (res.launched) {
            pushToast('Otomatik güncelleme başlatıldı', 'success', `${targetAsset.name} üzerine kuruluyor...`);

          } else {
            pushToast('İndirme tamamlandı', 'success', `${targetAsset.name} klasörde gösterildi.`);
          }
        } else {
          throw new Error(res.error || 'Güncelleme tamamlanamadı.');
        }
      } catch (error) {
        const message = (error instanceof Error ? error.message : String(error)).replace(/^Error:\s*/, '');
        setUpdateDownloadProgress(prev => prev ? { ...prev, downloadUrl: targetAsset.downloadUrl, status: 'error', error: message } : null);
        if (targetAsset.downloadUrl === pickUpdate(latestRel?.assets, rep)?.downloadUrl && activePageRef.current !== 'settings') {
          setShowUpdateBanner(true);
        } else if (activePageRef.current !== 'settings') {
          pushToast('Güncelleme başarısız', 'error', message);
        }
      } finally {
        updateBusy.current = false;
        setDownloadingUpdate(false);
      }
    },
    [releasesReport, pushToast]
  );

  const pauseUpdateDownload = useCallback(async () => {
    await window.smp?.app?.pauseUpdateDownload?.();
  }, []);

  const resumeUpdateDownload = useCallback(async () => {
    await startInAppUpdate(activeUpdateAssetRef.current || undefined);
  }, [startInAppUpdate]);

  const cancelUpdateDownload = useCallback(async () => {
    const res = await window.smp?.app?.cancelUpdateDownload?.();
    if (!res?.cancelled) {
      setUpdateDownloadProgress(null);
      setDownloadingUpdate(false);
      setPageActivity('settings', null);
    }
  }, [setPageActivity]);

  useEffect(() => {
    const timer = setTimeout(() => refreshReleases(false), 2000);
    const interval = setInterval(() => refreshReleases(false), 300_000);
    const onFocus = () => {
      if (Date.now() - lastReleaseCheckRef.current >= 60_000) {
        refreshReleases(false);
      }
    };
    window.addEventListener('focus', onFocus);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [refreshReleases]);

  useEffect(() => {
    if (!window.smp?.app?.onDownloadProgress) return;
    return window.smp.app.onDownloadProgress((ev) => {
      if (ev.status === 'cancelled') {
        setUpdateDownloadProgress(null);
        setDownloadingUpdate(false);
        return;
      }
      setUpdateDownloadProgress(prev =>
        ev.status === 'error' && prev && prev.downloadUrl === ev.downloadUrl && !ev.totalBytes
          ? { ...prev, status:'error', error:ev.error }
          : ev
      );
      if (!updateBusy.current && (ev.status === 'done' || ev.status === 'error' || ev.status === 'paused')) {
        setDownloadingUpdate(false);
      }
    });
  }, []);

  // Load settings
  useEffect(() => {
    if (!window.smp) return;
    window.smp.settings.load().then((loaded) => {
      if (loaded) setSettings((prev) => ({ ...prev, ...loaded }));
    });
  }, []);

  // Keep live log language synced with app language
  useEffect(() => {
    if (settings.language === 'en' || settings.language === 'tr') {
      setLogLang(settings.language);
    }
  }, [settings.language]);

  // Apply theme & UI style classes to document root
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('ui-minimal');
  }, []);

  const updateSettings = useCallback(async (next: Partial<UserSettings>) => {
    setSettings((prev) => ({ ...prev, ...next }));
    if (window.smp) {
      const saved = await window.smp.settings.save(next);
      setSettings(saved);
    }
  }, []);

  const telemetryBusy = useRef(false);
  const refreshTelemetry = useCallback(async () => {
    if (!window.smp) return;
    if (telemetryBusy.current) return;
    telemetryBusy.current = true;
    try {
      const data = await window.smp.system.telemetry();
      setTelemetry(data);
    } catch {} finally { telemetryBusy.current = false; }
  }, []);

  const refreshInstalledStatus = useCallback(async (notify = false) => {
    if (!window.smp) return;
    setIsCheckingStatus(true);
    try {
      const res = await window.smp.winget.status();
      setInstalledStatus(res);
      if (notify) {
        const upSet = new Set((res?.upgradableIds || []).map((s) => s.toLowerCase()));
        const upCount = catalog.filter((app) => {
          if(exclusionsRef.current.includes(app.id)) return false;
          const ids = [app.wingetId, app.normalId, app.storeId].filter(Boolean).map((x) => x.toLowerCase());
          return ids.some((id) => upSet.has(id));
        }).length;
        const instCount = catalog.filter(createCatalogMatcher(res)).length;
        pushToast(
          'Liste yenilendi',
          'success',
          `${instCount} yüklü · ${upCount > 0 ? `${upCount} güncelleme mevcut` : 'Bekleyen güncelleme yok'}`
        );
      }
    } catch {
      pushToast('Durum kontrolü başarısız', 'error', 'WinGet listesi okunamadı.');
    } finally {
      setIsCheckingStatus(false);
    }
  }, [catalog, pushToast]);

  // Initial telemetry + polling + status scan
  useEffect(() => {
    refreshTelemetry();
    refreshInstalledStatus();
    const poll = () => { if (!document.hidden) void refreshTelemetry(); };
    const timer = setInterval(poll, 3500);
    document.addEventListener('visibilitychange', poll);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [refreshTelemetry, refreshInstalledStatus]);

  // Subscribe to WinGet batch progress
  useEffect(() => {
    if (!window.smp) return;

    const findTargetKey = (ev: BatchProgressEvent): string | null => {
      const candidates = [...activeBatchItemsRef.current, ...queueRef.current];
      if (ev.itemId) {
        const lowerId = ev.itemId.toLowerCase();
        const byId = candidates.find(
          (q) =>
            q.app.id.toLowerCase() === lowerId ||
            (q.app.wingetId && q.app.wingetId.toLowerCase() === lowerId) ||
            (q.app.normalId && q.app.normalId.toLowerCase() === lowerId) ||
            (q.app.storeId && q.app.storeId.toLowerCase() === lowerId)
        );
        if (byId) return byId.app.id;
      }
      if (ev.itemName) {
        const lowerName = ev.itemName.toLowerCase().trim();
        const byName = candidates.find((q) => q.app.name.toLowerCase().trim() === lowerName);
        if (byName) return byName.app.id;
      }
      if (ev.itemId && activeBatchItemsRef.current.length === 0) return ev.itemId;
      return null;
    };

    const parseLogPercent = (line: string): number | null => {
      const match = line.match(/\b(100|[1-9]?\d)\s*%/);
      if (!match) return null;
      const val = Number(match[1]);
      return Number.isFinite(val) ? Math.min(100, Math.max(0, val)) : null;
    };

    const lookupIdByName = (name: string): string | undefined => {
      const lower = name.toLowerCase().trim();
      const candidates = [...activeBatchItemsRef.current, ...queueRef.current];
      return candidates.find((q) => q.app.name.toLowerCase().trim() === lower)?.app.id;
    };

    return window.smp.winget.onProgress((ev) => {
      setBatchProgress(ev);
      if (ev.line) {
        const entry: BatchLogEntry = { en: ev.line, tr: ev.lineTr || ev.line };
        setBatchLogs((prev) => [...prev.slice(-240), entry]);
      }

      const key = findTargetKey(ev);
      if (key) {
        setItemProgressMap((prev) => {
          const current: ItemProgressEntry = prev[key] || { state: 'pending', percent: 0 };
          let next: ItemProgressEntry = current;

          if (ev.status === 'item-start') {
            next = {
              state: ev.itemState || 'downloading',
              percent: ev.itemPercent ?? Math.max(current.percent, 8),
            };
          } else if (ev.status === 'item-progress') {
            next = {
              ...current,
              state: ev.itemState || (current.state === 'pending' ? 'downloading' : current.state),
              percent:
                typeof ev.itemPercent === 'number'
                  ? Math.min(100, Math.max(0, Math.round(ev.itemPercent)))
                  : current.percent,
            };
          } else if (ev.status === 'item-log') {
            const lineText = (ev.line || '').toLowerCase();
            const parsedPct =
              typeof ev.itemPercent === 'number' ? Math.round(ev.itemPercent) : parseLogPercent(ev.line || '');
            const isInstalling =
              /starting package install|installing|successfully verified|kuruluyor|yükleniyor|kurulum başlıyor|kaldırılıyor|uninstalling/.test(
                lineText
              );
            const isDownloading = /downloading|indiriliyor/.test(lineText);
            let nextState: BatchItemState = ev.itemState || current.state;
            if (nextState === 'pending') {
              nextState = isInstalling ? 'installing' : 'downloading';
            } else if (isInstalling && nextState === 'downloading') {
              nextState = 'installing';
            }

            let nextPct = current.percent;
            if (parsedPct !== null) {
              nextPct = Math.max(current.percent, Math.min(isInstalling ? 96 : 85, parsedPct));
            } else if (isInstalling) {
              nextPct = Math.max(current.percent, 72);
            } else if (isDownloading && current.percent < 15) {
              nextPct = 15;
            }
            next = { ...current, state: nextState, percent: nextPct };
          } else if (ev.status === 'item-done') {
            next = { state: 'done', percent: 100 };
          } else if (ev.status === 'item-warning') {
            next = {
              state: 'warning',
              percent: 100,
              reason: ev.reason || ev.lineTr || ev.line,
              exitCode: ev.exitCode,
            };
          } else if (ev.status === 'item-error') {
            next = {
              state: 'error',
              percent: typeof ev.itemPercent === 'number' ? Math.round(ev.itemPercent) : current.percent,
              reason: ev.reason || ev.lineTr || ev.line,
              exitCode: ev.exitCode,
            };
          }

          if (
            next.state === current.state &&
            next.percent === current.percent &&
            next.reason === current.reason &&
            next.exitCode === current.exitCode
          ) {
            return prev;
          }
          const updated = { ...prev, [key]: next };
          itemProgressMapRef.current = updated;
          return updated;
        });
      }

      if (ev.status === 'done' || ev.status === 'cancelled') {
        setBatchRunning(false);
        refreshInstalledStatus();

        const currentMap = itemProgressMapRef.current;
        const succeededItems: BatchOutcomeItem[] = (ev.succeeded || []).map((name) => {
          const id = lookupIdByName(name);
          return { id, name, percent: 100 };
        });

        const warningMap = new Map<string, BatchOutcomeItem>();
        for (const w of ev.warnings || []) {
          const id = w.id || lookupIdByName(w.name);
          warningMap.set((id || w.name).toLowerCase(), {
            id,
            name: w.name,
            reason: w.reason,
            exitCode: w.exitCode,
            percent: 100,
          });
        }
        for (const item of activeBatchItemsRef.current) {
          const prog = currentMap[item.app.id];
          if (prog?.state === 'warning') {
            const k = item.app.id.toLowerCase();
            if (!warningMap.has(k) && !warningMap.has(item.app.name.toLowerCase())) {
              warningMap.set(k, {
                id: item.app.id,
                name: item.app.name,
                reason: prog.reason,
                exitCode: prog.exitCode,
                percent: prog.percent,
              });
            }
          }
        }
        const warningItems = Array.from(warningMap.values());

        const failedItems: BatchOutcomeItem[] = (ev.failed || []).map((f) => {
          const id = f.id || lookupIdByName(f.name);
          const prog = id ? currentMap[id] : undefined;
          return {
            id,
            name: f.name,
            reason: f.reason || prog?.reason,
            exitCode: f.exitCode ?? prog?.exitCode,
            percent: prog?.percent,
          };
        });

        // Remove warning entries from succeeded list if backend included them in both
        const warnNames = new Set(warningItems.map((w) => w.name.toLowerCase()));
        const cleanSucceeded = succeededItems.filter((s) => !warnNames.has(s.name.toLowerCase()));

        const summary:BatchSummary={
          operation: ev.operation,
          cancelled: ev.status === 'cancelled',
          succeeded: cleanSucceeded,
          warnings: warningItems,
          failed: failedItems,
          finishedAt: new Date().toISOString(),
        };
        setLastBatchSummary(summary);
        const sources=Object.fromEntries(activeBatchItemsRef.current.map(q=>[q.app.id,q.source]));
        // Keep only results and package identities, never raw logs or local paths.
        const brief=({id,name}:BatchOutcomeItem)=>({id,name});
        setHistory(prev=>[{...summary,sources,succeeded:cleanSucceeded.map(brief),
          failed:failedItems.map(brief),warnings:warningItems.map(brief)},...prev].slice(0,50));

        if (ev.status === 'done') {
          const okCount = cleanSucceeded.length;
          const warnCount = warningItems.length;
          const failCount = failedItems.length;
          const parts = [`${okCount} başarılı`];
          if (warnCount > 0) parts.push(`${warnCount} uyarı`);
          if (failCount > 0) parts.push(`${failCount} başarısız`);
          pushToast(
            'Toplu işlem tamamlandı',
            failCount > 0 ? 'warning' : warnCount > 0 ? 'info' : 'success',
            parts.join(', ')
          );

          if (deepCleanRef.current && cleanSucceeded.length > 0 && window.smp?.uninstaller) {
            deepCleanRef.current = false;
            const appsSnapshot = lastBatchAppsRef.current;
            const succeededNames = new Set(cleanSucceeded.map((s) => s.name.toLowerCase().trim()));
            const targetApps = appsSnapshot.filter((a) =>
              succeededNames.has(a.name.toLowerCase().trim())
            );
            const programs = targetApps.map((app) => ({
              id: app.id,
              displayName: app.name,
              publisher: app.publisher || '',
              version: '',
              installLocation: app.exePath || '',
              uninstallString: '',
              quietUninstallString: '',
              estimatedSizeKb: 0,
              registryKey: `catalog-deep-${app.id}`,
              exePath: app.exePath || undefined,
            }));
            setDeepCleanQueue((prev) => [...prev, ...programs]);
          } else {
            deepCleanRef.current = false;
          }
        } else {
          deepCleanRef.current = false;
          pushToast('İşlem iptal edildi', 'warning');
        }
      }
    });
  }, [pushToast, refreshInstalledStatus]);

  const installationLabel = useMemo(()=>createCatalogMatcher(installedStatus),[installedStatus]);
  const upgradableIdSet = useMemo(
    () => new Set((installedStatus?.upgradableIds || []).map((s) => s.toLowerCase())),
    [installedStatus]
  );

  const isAppInstalled = useCallback((app:CatalogApp)=>Boolean(installationLabel(app)),[installationLabel]);

  const isAppUpgradable = useCallback(
    (app: CatalogApp) => {
      if (!installedStatus || excluded.includes(app.id)) return false;
      const ids = [app.wingetId, app.normalId, app.storeId].filter(Boolean).map((x) => x.toLowerCase());
      return ids.some((id) => upgradableIdSet.has(id));
    },
    [installedStatus, upgradableIdSet, excluded]
  );

  const catalogInstalledCount = useMemo(
    () => catalog.filter(isAppInstalled).length,
    [catalog, isAppInstalled]
  );

  const catalogUpgradableCount = useMemo(
    () => catalog.filter(isAppUpgradable).length,
    [catalog, isAppUpgradable]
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
      if (queue.some((q) => q.app.id === app.id)) {
        setQueue((prev) => prev.filter((q) => q.app.id !== app.id));
        return;
      }
      const pair = COMPANION_APP_PAIRS.find((p) => p.ids.includes(app.id));
      if (pair) {
        const companionId = pair.ids[0] === app.id ? pair.ids[1] : pair.ids[0];
        const companionApp = catalog.find((a) => a.id === companionId);
        if (
          companionApp &&
          !queue.some((q) => q.app.id === companionApp.id) &&
          !isAppInstalled(companionApp)
        ) {
          setPendingCompanionPrompt({
            clickedApp: app,
            companionApp,
            title: pair.title,
            reason: pair.reason,
          });
          return;
        }
      }
      setQueue((prev) => {
        if (prev.some((q) => q.app.id === app.id)) return prev;
        return [...prev, { app, source: getDefaultSourceForApp(app) }];
      });
    },
    [catalog, getDefaultSourceForApp, isAppInstalled, queue]
  );

  const resolveCompanionPrompt = useCallback(
    (includeCompanion: boolean) => {
      const prompt = pendingCompanionPrompt;
      setPendingCompanionPrompt(null);
      if (!prompt) return;
      const toAdd = includeCompanion
        ? [prompt.clickedApp, prompt.companionApp]
        : [prompt.clickedApp];
      setQueue((prev) => {
        const existing = new Set(prev.map((q) => q.app.id));
        const additions: QueueItem[] = [];
        for (const a of toAdd) {
          if (!existing.has(a.id)) {
            additions.push({ app: a, source: getDefaultSourceForApp(a) });
            existing.add(a.id);
          }
        }
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
      if (includeCompanion) {
        pushToast(
          'Birlikte kuyruğa eklendi',
          'success',
          `${prompt.clickedApp.name} + ${prompt.companionApp.name}`
        );
      }
    },
    [getDefaultSourceForApp, pendingCompanionPrompt, pushToast]
  );

  const addManyToQueue = useCallback(
    (apps: CatalogApp[], preferences?: Map<string, Partial<Omit<QueueItem, 'app'>>>) => {
      setQueue((prev) => {
        const existing = new Set(prev.map((q) => q.app.id));
        const additions: QueueItem[] = [];
        for (const app of apps) {
          if (!existing.has(app.id)) {
            const preference = preferences?.get(app.id);
            additions.push({
              app,
              source: preference?.source ?? getDefaultSourceForApp(app),
              version: preference?.version,
            });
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

  const clearQueue = useCallback(() => {
    setQueue([]);
    if (!batchRunning) {
      setItemProgressMap({});
      itemProgressMapRef.current = {};
    }
  }, [batchRunning]);

  const reorderQueue = useCallback((items: QueueItem[]) => setQueue(items), []);

  const setQueueItemSource = useCallback((appId: string, source: 'winget' | 'msstore') => {
    setQueue((prev) => prev.map((q) => (q.app.id === appId ? { ...q, source } : q)));
  }, []);

  const setQueueItemVersion = useCallback((appId: string, version?: string) => {
    setQueue((prev) => prev.map((q) => (q.app.id === appId ? { ...q, version } : q)));
  }, []);

  const clearBatchSummary = useCallback(() => setLastBatchSummary(null), []);

  const runBatch = useCallback(
    async (
      operation: 'install' | 'upgrade' | 'uninstall',
      customItems?: QueueItem[],
      deepCleanAfterUninstall = false
    ) => {
      if (!window.smp) {
        pushToast('Electron ortamı gerekli', 'warning', 'Bu işlem masaüstü uygulamasında çalışır.');
        return;
      }
      if(batchRunning) return;
      const requested = customItems ?? queue;
      if(operation==='install' && (!installedStatus || isCheckingStatus)){
        pushToast('Yüklü programlar kontrol ediliyor','info','Kontrol tamamlanınca tekrar deneyin. Gerekirse Yenile düğmesini kullanın.');
        return;
      }
      const seen=new Set<string>();
      const unique=requested.filter(({app})=>{
        if(seen.has(app.id)) return false;
        seen.add(app.id);
        return true;
      });
      const target=unique.filter(q=>operation==='install' ? !isAppInstalled(q.app)
        : operation==='uninstall' ? installationLabel(q.app)==='Yüklü' : !exclusionsRef.current.includes(q.app.id));
      if(operation==='install' && target.length && target.length<unique.length) pushToast('Yüklü programlar atlandı','info',String(unique.length-target.length)+' uygulama zaten yüklü.');
      if(requested.length && !target.length){
        pushToast(operation==='install'?'Seçilen programlar zaten yüklü':operation==='upgrade'?'Bu programlar güncellemelerden hariç tutuldu':'Kaldırılacak paket doğrulanamadı','info');
        return;
      }
      if (target.length === 0) {
        pushToast('Kuyruk boş', 'info', 'Önce en az bir uygulama seçin.');
        return;
      }
      if (activePage !== 'catalog') {
        setQueueOpen(true);
      }
      deepCleanRef.current = Boolean(operation === 'uninstall' && deepCleanAfterUninstall);
      lastBatchAppsRef.current = target.map((t) => t.app);
      activeBatchItemsRef.current = target;
      const initialProgress: Record<string, ItemProgressEntry> = {};
      for (const q of target) {
        initialProgress[q.app.id] = { state: 'pending', percent: 0 };
      }
      setItemProgressMap(initialProgress);
      itemProgressMapRef.current = initialProgress;
      setLastBatchSummary(null);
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
        createDesktopShortcut: settings.createDesktopShortcut,
        downloadUrl: q.app.downloadUrl,
        registryName: q.app.registryName,
      }));
      try {
        await window.smp.winget.batch(operation, payload);
      } catch (err) {
        setBatchRunning(false);
        pushToast('İşlem hatası', 'error', (err as Error).message);
      }
    },
    [activePage, batchRunning, installedStatus, isCheckingStatus, isAppInstalled, installationLabel, pushToast, queue, settings.defaultArch, settings.createDesktopShortcut]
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
        setActivePage: navigateToPage,
        pageActivity,
        setPageActivity,
        settings,
        updateSettings,
        catalog,
        telemetry,
        refreshTelemetry,
        excluded,toggleExclusion,favorites,toggleFavorite,history,clearHistory:()=>setHistory([]),
        installedStatus,
        isCheckingStatus,
        refreshInstalledStatus,
        installationLabel,
        isAppInstalled,
        isAppUpgradable,
        catalogInstalledCount,
        catalogUpgradableCount,
        pendingDeepCleanApp,
        clearPendingDeepCleanApp,
        pendingCompanionPrompt,
        resolveCompanionPrompt,
        dismissCompanionPrompt,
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
        logLang,
        setLogLang,
        itemProgressMap,
        lastBatchSummary,
        clearBatchSummary,
        runBatch,
        cancelBatch,
        selectedDetailApp,
        setSelectedDetailApp,
        toasts,
        pushToast,
        dismissToast,
        releasesReport,
        loadingReleases,
        refreshReleases,
        updateDownloadProgress,
        downloadingUpdate,
        startInAppUpdate,
        pauseUpdateDownload,
        resumeUpdateDownload,
        cancelUpdateDownload,
        showUpdateBanner,
        dismissUpdateBanner,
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
