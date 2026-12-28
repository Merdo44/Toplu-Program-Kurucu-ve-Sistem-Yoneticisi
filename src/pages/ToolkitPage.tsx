import { createPortal } from 'react-dom';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Disc3,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  HardDrive,
  HelpCircle,
  Image as ImageIcon,
  Loader2,
  Lock,
  Menu as MenuIcon,
  Palette,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Square,
  Trash2,
  Unlock,
  Usb,
  Wrench,
  X,
} from 'lucide-react';
import {
  BiosInfo,
  ContextMenuState,
  FileLockerEntry,
  IsoCopyProgress,
  OsIsoOption,
  UsbDriveInfo,
  VentoyConfigOptions,
  VentoyReleaseInfo,
} from '../types/smp';
import { CustomCheckbox } from '../components/CustomCheckbox';
import { InfoHint } from '../components/InfoHint';
import { formatBytes } from '../data/presets';
import { useApp } from '../context/AppContext';

export const ToolkitPage: React.FC<{ mode?: 'toolkit' | 'usb' }> = ({ mode = 'toolkit' }) => {
  const formatDuration = (sec?: number) => {
    if (sec === undefined || !Number.isFinite(sec) || sec < 0) return '';
    const s = Math.floor(sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${h} sa ${String(m).padStart(2, '0')} dk ${String(r).padStart(2, '0')} sn`;
    if (m > 0) return `${m} dk ${String(r).padStart(2, '0')} sn`;
    return `${r} sn`;
  };
  const { pushToast, catalog, isAppInstalled, addManyToQueue, settings, updateSettings, setActivePage, releasesReport } = useApp();
  const isMinimal = true;
  const [toolkitTab, setTab] = useState<'lock' | 'context' | 'backup' | 'firstSetup'>('lock');
  const tab: 'usb' | 'lock' | 'context' | 'backup' | 'firstSetup' = mode === 'usb' ? 'usb' : toolkitTab;
  const [dismissedHints, setDismissedHints] = useState<Set<number>>(() => new Set());
  const dismissHint = (n: number) =>
    setDismissedHints((prev) => {
      const next = new Set(prev);
      next.add(n);
      return next;
    });
  const formatDriveDisplay = (d: UsbDriveInfo) =>
    d.volumeLabel ? `${d.volumeLabel} (${d.model})` : d.model;
  const [biosInfo, setBiosInfo] = useState<BiosInfo | null>(null);
  const [loadingBios, setLoadingBios] = useState(false);
  const [setupPlan, setSetupPlan] = useState(true);
  const [setupTweaks, setSetupTweaks] = useState(true);
  const [setupPrivacy, setSetupPrivacy] = useState(true);
  const [setupRestorePoint, setSetupRestorePoint] = useState(true);
  const [setupOpenCatalog, setSetupOpenCatalog] = useState(false);
  const [runningFirstSetup, setRunningFirstSetup] = useState(false);
  const [firstSetupLog, setFirstSetupLog] = useState<Array<{ label: string; ok: boolean; detail: string }>>([]);

  useEffect(() => {
    if (tab !== 'backup' || biosInfo || !window.smp?.toolkit?.biosInfo) return;
    setLoadingBios(true);
    window.smp.toolkit
      .biosInfo()
      .then(setBiosInfo)
      .catch(() => {})
      .finally(() => setLoadingBios(false));
  }, [tab, biosInfo]);

  const handleRunFirstSetup = async () => {
    if (!window.smp) return;
    setRunningFirstSetup(true);
    const logs: Array<{ label: string; ok: boolean; detail: string }> = [];
    setFirstSetupLog([]);
    try {
      if (setupRestorePoint) {
        try {
          const r = await window.smp.network.runRepair('restorePoint');
          logs.push({ label: 'Sistem Geri Yükleme Noktası', ok: Boolean(r?.success), detail: r?.message || '' });
        } catch (err) {
          logs.push({ label: 'Sistem Geri Yükleme Noktası', ok: false, detail: (err as Error).message });
        }
        setFirstSetupLog([...logs]);
      }
      if (setupPlan) {
        try {
          const optState = await window.smp.optimizer.state();
          const plan = optState?.profile?.recommendedPlan || 'balanced';
          const r = await window.smp.optimizer.setPowerPlan(plan);
          logs.push({ label: `Güç Planı (${plan})`, ok: Boolean(r?.success), detail: r?.message || '' });
        } catch (err) {
          logs.push({ label: 'Güç Planı', ok: false, detail: (err as Error).message });
        }
        setFirstSetupLog([...logs]);
      }
      if (setupTweaks) {
        const tweaks = ['gameMode', 'disableGameDvr', 'disableMouseAccel', 'showFileExtensions', 'disableBingSearch'];
        let okCount = 0;
        for (const id of tweaks) {
          try {
            const r = await window.smp.optimizer.setTweak(id, true);
            if (r?.success) okCount++;
          } catch {}
        }
        logs.push({ label: 'Önerilen Performans Ayarları', ok: okCount > 0, detail: `${okCount}/${tweaks.length} ayar uygulandı.` });
        setFirstSetupLog([...logs]);
      }
      if (setupPrivacy) {
        try {
          const r = await window.smp.privacy.applyProfile('recommended');
          logs.push({ label: 'Gizlilik Profili (Önerilen)', ok: r.applied > 0 || r.failed === 0, detail: `${r.applied} uygulandı${r.failed > 0 ? `, ${r.failed} hata` : ''}` });
        } catch (err) {
          logs.push({ label: 'Gizlilik Profili', ok: false, detail: (err as Error).message });
        }
        setFirstSetupLog([...logs]);
      }
      pushToast('İlk kurulum adımları tamamlandı!', 'success', `${logs.filter((l) => l.ok).length}/${logs.length} işlem başarılı.`);
      if (setupOpenCatalog) {
        setActivePage('catalog');
      }
    } finally {
      setRunningFirstSetup(false);
    }
  };

  // USB & Ventoy state
  const [usbDrives, setUsbDrives] = useState<UsbDriveInfo[]>([]);
  const [selectedDisks, setSelectedDisks] = useState<Set<number>>(new Set());
  const [ventoyInfo, setVentoyInfo] = useState<VentoyReleaseInfo | null>(null);
  const [loadingUsb, setLoadingUsb] = useState(false);
  const [ventoyProgress, setVentoyProgress] = useState<{ percent: number; status: string } | null>(null);
  const [installingVentoy, setInstallingVentoy] = useState(false);
  const [repairingDisk, setRepairingDisk] = useState<number | null>(null);
  const [uninstallingVentoy, setUninstallingVentoy] = useState(false);
  const [launchingVentoy, setLaunchingVentoy] = useState(false);
  const [isoProgress, setIsoProgress] = useState<IsoCopyProgress | null>(null);
  const [copyingIso, setCopyingIso] = useState(false);
  const osLoadSeqRef = useRef(0);
  const activeDownloadOptRef = useRef<{
    url: string;
    label: string;
    copyToUsbLetters: string[];
    directToUsb: boolean;
    customDownloadDir?: string;
    maxSpeedMBps: number;
  } | null>(null);

  // Rufus + Ventoy native install options (Multi-boot smart profiles + auto NTFS)
  type TargetOsPreset = 'multi' | 'legacy';
  type UnifiedOsChoice = 'win11' | 'win10' | 'win7' | 'winxp' | 'ubuntu' | 'mint';
  const [targetOsPreset, setTargetOsPreset] = useState<TargetOsPreset>('multi');
  const [ventoyMode, setVentoyMode] = useState<'install' | 'update'>('install');
  const [volumeLabel, setVolumeLabel] = useState<string>('Ventoy');
  const [volumeLabelDirty, setVolumeLabelDirty] = useState(false);
  const [showUsbGuide, setShowUsbGuide] = useState(false);
  const [partitionStyle, setPartitionStyle] = useState<'GPT' | 'MBR'>('GPT');
  const fileSystem = 'NTFS' as const;
  const [secureBoot, setSecureBoot] = useState(true);
  const [nonDestructive, setNonDestructive] = useState(false);
  const [backupAndRestore, setBackupAndRestore] = useState(true);
  const [showAdvancedVentoy, setShowAdvancedVentoy] = useState(false);
  const [bypassWin11Check, setBypassWin11Check] = useState(true);
  const [bypassWin11Nro, setBypassWin11Nro] = useState(false);
  const [win11LocalAccountName, setWin11LocalAccountName] = useState('');
  const [ventoyInstallLang, setVentoyInstallLang] = useState<'tr_TR' | 'en_US'>('tr_TR');

  const [lastInstallSuccess, setLastInstallSuccess] = useState(false);
  const [ventoyError, setVentoyError] = useState<{
    message: string;
    preflight?: 'controlled-access' | 'unverified';
  } | null>(null);
  const [checkingProtection, setCheckingProtection] = useState(false);
  const [labelWarning, setLabelWarning] = useState('');
  const ventoyErrorDetail = ventoyError?.message;
  const setVentoyErrorDetail = (message: string | null) => setVentoyError(message ? { message } : null);

  useEffect(() => {
    if (tab !== 'usb' || selectedDisks.size === 0 || lastInstallSuccess || dismissedHints.has(1)) return;
    const t = window.setTimeout(() => dismissHint(1), 6000);
    return () => window.clearTimeout(t);
  }, [tab, selectedDisks.size, lastInstallSuccess, dismissedHints]);

  useEffect(() => {
    if (tab !== 'usb' || !lastInstallSuccess || dismissedHints.has(2)) return;
    const t = window.setTimeout(() => dismissHint(2), 6000);
    return () => window.clearTimeout(t);
  }, [tab, lastInstallSuccess, dismissedHints]);

  useEffect(() => {
    if (tab !== 'usb' || isoProgress?.status !== 'done' || dismissedHints.has(3)) return;
    const t = window.setTimeout(() => dismissHint(3), 6000);
    return () => window.clearTimeout(t);
  }, [tab, isoProgress?.status, dismissedHints]);

  // Fluent 2 confirmation modal (replaces ugly native window.confirm)
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    description: string;
    bullets?: React.ReactNode[];
    confirmLabel: string;
    tone?: 'danger' | 'warning';
    onConfirm: () => void;
  } | null>(null);

  const OS_PRESETS: Record<
    TargetOsPreset,
    {
      label: string;
      partitionStyle: 'GPT' | 'MBR';
      secureBoot: boolean;
      bypassCheck: boolean;
      bypassNro: boolean;
      note: string;
    }
  > = {
    multi: {
      label: 'Çoklu Sistem (Tümü · Önerilen)',
      partitionStyle: 'GPT',
      secureBoot: true,
      bypassCheck: true,
      bypassNro: false,
      note: "Tek USB'de sıfırlamadan Windows 11, 10, 7, XP ve Linux ISO'larını birlikte kullanır. Modern UEFI bilgisayarlarla %100 uyumludur, koruyucu MBR ile çoğu eski BIOS PC'de de çalışır.",
    },
    legacy: {
      label: 'Eski PC / Legacy BIOS (MBR)',
      partitionStyle: 'MBR',
      secureBoot: false,
      bypassCheck: true,
      bypassNro: false,
      note: "2012 öncesi UEFI olmayan çok eski BIOS anakartlar dahil en geniş uyumluluğu sağlar; modern UEFI bilgisayarların çoğunu da başlatır (2 TB altı USB'ler için).",
    },
  };

  const applyOsPreset = (preset: TargetOsPreset) => {
    const cfg = OS_PRESETS[preset];
    setTargetOsPreset(preset);
    setPartitionStyle(cfg.partitionStyle);
    setSecureBoot(cfg.secureBoot);
    setBypassWin11Check(cfg.bypassCheck);
    setBypassWin11Nro(cfg.bypassNro);
  };

  // Direct Windows / OS ISO Downloader & Copy (Step 4)
  const [osChoice, setOsChoice] = useState<UnifiedOsChoice>('win11');
  const [isoWinVer, setIsoWinVer] = useState<'11' | '10'>('11');
  const [isoReleases, setIsoReleases] = useState<string[]>([]);
  const [isoRelease, setIsoRelease] = useState<string>('Latest');
  const [isoLang, setIsoLang] = useState<string>('Turkish');
  const preferredArch = (settings.defaultArch || releasesReport?.currentArch || 'x64') as 'x64' | 'x86' | 'arm64';
  const preferredIsoFilter: 'x64' | 'x86' | 'ARM64' =
    preferredArch === 'x86' ? 'x86' : preferredArch === 'arm64' ? 'ARM64' : 'x64';
  const [isoArch, setIsoArch] = useState<'x64' | 'ARM64'>(
    preferredArch === 'arm64' ? 'ARM64' : 'x64'
  );
  const [autoCopyToUsb, setAutoCopyToUsb] = useState<boolean>(true);
  const [loadingReleases, setLoadingReleases] = useState<boolean>(false);
  const [downloadingOs, setDownloadingOs] = useState(false);
  const [sentinelError, setSentinelError] = useState<string | null>(null);
  const [otherIsoOptions, setOtherIsoOptions] = useState<OsIsoOption[]>([]);
  const [selectedOtherIsoId, setSelectedOtherIsoId] = useState<string>('');
  const [loadingOtherIsos, setLoadingOtherIsos] = useState(false);
  const [downloadingMsTool, setDownloadingMsTool] = useState(false);
  const [isoArchFilter, setIsoArchFilter] = useState<'x64' | 'x86' | 'ARM64' | 'all'>(preferredIsoFilter);
  const [directToUsb, setDirectToUsb] = useState(true);
  const [customIsoDir, setCustomIsoDir] = useState<string>('');

  const selectedDriveList = useMemo(
    () => usbDrives.filter((d) => selectedDisks.has(d.diskNumber)),
    [usbDrives, selectedDisks]
  );
  const primaryUsb = selectedDriveList[0] || null;
  const compareSemver = (a: string, b: string): number => {
    const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
    const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const diff = (pa[i] || 0) - (pb[i] || 0);
      if (diff !== 0) return diff;
    }
    return 0;
  };

  const allSelectedHaveVentoy =
    selectedDriveList.length > 0 && selectedDriveList.every((d) => d.hasVentoy);
  const allSelectedVentoyUpToDate =
    allSelectedHaveVentoy &&
    Boolean(ventoyInfo?.version) &&
    selectedDriveList.every(
      (d) => Boolean(d.ventoyVersion) && compareSemver(d.ventoyVersion!, ventoyInfo!.version) >= 0
    );
  const allSelectedCanNonDest =
    selectedDriveList.length > 0 && selectedDriveList.every((d) => Boolean(d.canNonDestructive));
  const selectedUsbLetters = useMemo(
    () => selectedDriveList.flatMap((d) => d.driveLetters),
    [selectedDriveList]
  );
  const busyUsb = installingVentoy || uninstallingVentoy || repairingDisk !== null;
  const canWriteIsoToUsb = !busyUsb && allSelectedHaveVentoy &&
    selectedDriveList.length === selectedDisks.size && selectedDriveList.every(d => d.driveLetters.length === 1);
  const effectiveDirectToUsb = canWriteIsoToUsb && directToUsb;

  const selectedDriveKey = selectedDriveList
    .map((d) => `${d.diskNumber}:${d.hasVentoy ? 1 : 0}:${d.canNonDestructive ? 1 : 0}:${d.fileSystem || ''}`)
    .join(',');

  useEffect(() => {
    setLabelWarning('');
    if (selectedDriveList.length === 0) return;
    if (allSelectedHaveVentoy) {
      setVentoyMode('update');
      setNonDestructive(false);
      setBackupAndRestore(false);
    } else {
      setVentoyMode('install');
      setNonDestructive(false);
      setBackupAndRestore(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDriveKey]);

  useEffect(() => {
    if (!primaryUsb) return;
    setVolumeLabelDirty(false);
    setVolumeLabel(primaryUsb.volumeLabel || 'Ventoy');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryUsb?.diskNumber]);

  useEffect(() => {
    if (!primaryUsb || volumeLabelDirty) return;
    const live = primaryUsb.volumeLabel || 'Ventoy';
    setVolumeLabel((prev) => (prev === live ? prev : live));
  }, [primaryUsb, primaryUsb?.volumeLabel, volumeLabelDirty]);

  useEffect(() => {
    setIsoArchFilter(preferredIsoFilter);
    setIsoArch(preferredArch === 'arm64' ? 'ARM64' : 'x64');
  }, [preferredIsoFilter, preferredArch]);

  // Visual Ventoy Theme & ventoy.json Editor (Step 4)
  const [ventoyCfg, setVentoyCfg] = useState<VentoyConfigOptions>({
    menuLanguage: 'tr_TR',
    bypassWin11Check: true,
    bypassWin11Nro: false,
    win11LocalAccountName: '',
    secondaryBootMenu: false,
    menuTimeoutSec: 0,
    defaultSearchRoot: '',
    defaultImage: '',
    displayMode: 'GUI',
    gfxMode: '1920x1080',
    menuTitle: 'System Manager Pro Boot',
    subtitleText: 'Multi-Boot Kurulum Menüsü',
    bgColor: '#18181b',
    titleColor: '#fafafa',
    accentColor: '#38bdf8',
    itemColor: '#a1a1aa',
    selectedItemColor: '#ffffff',
    backgroundImagePath: '',
    menuAliases: [],
  });
  const [usbIsoFiles, setUsbIsoFiles] = useState<string[]>([]);


  const loadUsbIsos = useCallback(async (letter?: string) => {
    if (!letter || !window.smp?.usb?.listUsbIsos) return;
    try {
      const files = await window.smp.usb.listUsbIsos(letter);
      setUsbIsoFiles(Array.isArray(files) ? files : []);
    } catch {
      setUsbIsoFiles([]);
    }
  }, []);

  const [saveState, setSaveState] = useState<'loading' | 'idle' | 'waiting' | 'saving' | 'saved' | 'error' | 'unreadable'>('loading');
  const [saveError, setSaveError] = useState('');
  const targetKey = allSelectedHaveVentoy && !busyUsb && selectedDriveList.every(d => d.driveLetters.length === 1)
    ? JSON.stringify(selectedDriveList.map(d => [d.driveLetters[0], d.deviceId, d.diskNumber]))
    : '';
  const activeKey = useRef(targetKey);
  const [loadedKey, setLoadedKey] = useState('');
  const canEdit = !!targetKey && targetKey === loadedKey && saveState !== 'loading' && saveState !== 'unreadable';
  const savingVentoyCfg = saveState === 'waiting' || saveState === 'saving';
  const revision = useRef(0);
  const pending = useRef<(() => void) | null>(null);
  const debounceTimer = useRef<number | undefined>(undefined);
  const saveQueue = useRef(Promise.resolve());
  const currentCfg = useRef(ventoyCfg);

  const loadVentoyCfg = useCallback(async () => {
    const version = ++revision.current;
    setSaveState('loading');
    setLoadedKey('');
    if (!targetKey || !window.smp?.usb) return;
    try {
      await saveQueue.current;
      const cfg = await window.smp.usb.readVentoyConfig(JSON.parse(targetKey)[0][0]);
      if (version !== revision.current) return;
      if (!cfg) throw new Error('Ayarlar okunamadı');
      currentCfg.current = { ...cfg, menuAliases: Array.isArray(cfg.menuAliases) ? cfg.menuAliases : [] };
      setVentoyCfg(currentCfg.current);
      setLoadedKey(targetKey);
      setSaveState('idle');
    } catch {
      if (version === revision.current) setSaveState('unreadable');
    }
  }, [targetKey]);

  useEffect(() => {
    activeKey.current = targetKey;
    void loadVentoyCfg();
    return () => {
      activeKey.current = "";
      ++revision.current;
      // Flush only to the captured drives. The main process rechecks their identity.
      pending.current?.();
    };
  }, [loadVentoyCfg, targetKey]);

  const editVentoyCfg = (change: (cfg: VentoyConfigOptions) => VentoyConfigOptions, retry = false) => {
    if (!canEdit || loadedKey !== activeKey.current) return;
    const cfg = change(currentCfg.current);
    currentCfg.current = cfg;
    setVentoyCfg(cfg);
    const version = ++revision.current;
    const targets: [string, string][] = JSON.parse(targetKey);
    const letters = targets.map(([letter]) => letter);
    setSaveState('waiting');
    const flush = () => {
      if (pending.current !== flush) return;
      window.clearTimeout(timer);
      pending.current = null;
      saveQueue.current = saveQueue.current.then(async () => {
        if (version === revision.current) setSaveState('saving');
        try {
          const res = await window.smp!.usb.saveVentoyConfig(letters, cfg, targets.map(t => t[1]));
          if (!res.success || !letters.every(l => res.savedDrives.includes(l))) {
            throw new Error(res.error || 'Tüm USB belleklere yazılamadı.');
          }
          if (version !== revision.current) return;
          setSaveState('saved');
          pushToast('Otomatik kaydedildi', 'success', letters.join(', ') + ' · Ventoy tema ve menü ayarları');
        } catch (error) {
          const message = error instanceof Error ? error.message : 'USB bağlantısını kontrol edin.';
          if (version === revision.current) {
            setSaveState('error');
            setSaveError(message);
          }
          pushToast('Otomatik kayıt başarısız', 'error', message);
        }
      });
    };
    pending.current = flush;
    window.clearTimeout(debounceTimer.current);
    const timer = window.setTimeout(flush, retry ? 0 : 650);
    debounceTimer.current = timer;
  };

  const syncInstallSetting = (change: (cfg: VentoyConfigOptions) => VentoyConfigOptions) => {
    // Step 2 configures installation only. Editing it must not start a USB write.
    if (canEdit) return;
    currentCfg.current = change(currentCfg.current);
    setVentoyCfg(currentCfg.current);
  };

  const OS_DOWNLOAD_META: Record<
    Exclude<UnifiedOsChoice, 'win11' | 'win10'>,
    { label: string; description: string; btnLabel: string; url: string; openViaUsb?: 'ubuntu' | 'mint' }
  > = {
    win7: {
      label: 'Windows 7',
      description:
        'Microsoft Windows 7 ISO dosyalarını doğrudan sunucularından kaldırdığı için Archive.org üzerindeki Türkçe arşivlerden indirip aşağıdaki "Bilgisayardan .ISO Seç & Seçili USB\'lere Kopyala" butonuyla USB belleğinize aktarabilirsiniz.',
      btnLabel: 'Win 7 Arşiv Sayfasını Aç (Archive.org)',
      url: 'https://archive.org/search?query=windows+7+iso+turkish',
    },
    winxp: {
      label: 'Windows XP',
      description:
        'Windows XP eski bilgisayarlar içindir (MBR + FAT32 önerilir). Archive.org üzerindeki Türkçe arşivlerden .ISO indirip aşağıdaki butonla seçili USB belleklere kopyalayabilirsiniz.',
      btnLabel: 'Win XP Arşiv Sayfasını Aç (Archive.org)',
      url: 'https://archive.org/search?query=windows+xp+iso+turkish',
    },
    ubuntu: {
      label: 'Ubuntu',
      description:
        'Resmi Ubuntu Desktop sayfasından en güncel LTS .ISO dosyasını indirin ve aşağıdaki butonla seçili Ventoy USB belleğinize kopyalayın.',
      btnLabel: 'Resmi Ubuntu İndirme Sayfasını Aç',
      url: 'https://ubuntu.com/download/desktop',
      openViaUsb: 'ubuntu',
    },
    mint: {
      label: 'Linux Mint',
      description:
        'Resmi Linux Mint indirme sayfasından Cinnamon / MATE / Xfce .ISO dosyasını indirip aşağıdaki butonla seçili Ventoy USB belleğinize kopyalayın.',
      btnLabel: 'Resmi Linux Mint İndirme Sayfasını Aç',
      url: 'https://linuxmint.com/download.php',
      openViaUsb: 'mint',
    },
  };

  const loadIsoReleases = useCallback(async (ver: '11' | '10') => {
    if (!window.smp?.usb?.listWinReleases) return;
    setLoadingReleases(true);
    try {
      const list = await window.smp.usb.listWinReleases(ver);
      setIsoReleases(Array.isArray(list) ? list : []);
      setIsoRelease('Latest');
    } finally {
      setLoadingReleases(false);
    }
  }, []);

  // LockHunter state
  const [lockedFile, setLockedFile] = useState<string>('');
  const [lockers, setLockers] = useState<FileLockerEntry[]>([]);
  const [scanningLock, setScanningLock] = useState(false);

  // Context Menu state
  const [ctxState, setCtxState] = useState<ContextMenuState | null>(null);
  const [ctxQuery, setCtxQuery] = useState('');
  const [loadingCtx, setLoadingCtx] = useState(false);
  const [busyClassicMenu, setBusyClassicMenu] = useState(false);

  // Report & Backup state
  const [includeDrivers, setIncludeDrivers] = useState(true);
  const [busyReport, setBusyReport] = useState(false);
  const [busyBackup, setBusyBackup] = useState(false);
  const [busyRestore, setBusyRestore] = useState(false);
  const [lastBackupDir, setLastBackupDir] = useState<string | null>(null);

  const loadUsb = useCallback(async () => {
    if (!window.smp?.usb) return;
    setLoadingUsb(true);
    try {
      const [drives, vInfo] = await Promise.all([
        window.smp.usb.list(),
        window.smp.usb.latestVentoy(),
      ]);
      const safeDrives = Array.isArray(drives) ? drives : [];
      setUsbDrives(safeDrives);
      setVentoyInfo(vInfo);
      setSelectedDisks((prev) => {
        const valid = new Set(Array.from(prev).filter((n) => safeDrives.some((d) => d.diskNumber === n)));
        if (valid.size === 0 && safeDrives.length > 0) {
          valid.add(safeDrives[0].diskNumber);
        }
        return valid;
      });
    } finally {
      setLoadingUsb(false);
    }
  }, []);

  // Silently auto-detect USB plug/unplug, label rename, and format changes every 3s while on USB tab
  useEffect(() => {
    if (tab !== 'usb' || installingVentoy || uninstallingVentoy || repairingDisk !== null) return;
    let active = true;
    const poll = async () => {
      if (!window.smp?.usb?.list) return;
      try {
        const drives = await window.smp.usb.list();
        if (!active || !Array.isArray(drives)) return;
        const sig = (list: UsbDriveInfo[]) =>
          list
            .map(
              (d) =>
                `${d.diskNumber}|${d.volumeLabel || ''}|${d.hasVentoy ? 1 : 0}|${d.fileSystem || ''}|${d.partitionStyle}|${d.partitionCount || 0}|${d.driveLetters.join(',')}|${d.freeBytes}`
            )
            .join(';');
        setUsbDrives((prev) => (sig(prev) === sig(drives) ? prev : drives));
        setSelectedDisks((prev) => {
          const valid = new Set(Array.from(prev).filter((n) => drives.some((d) => d.diskNumber === n)));
          if (valid.size === 0 && drives.length > 0) {
            valid.add(drives[0].diskNumber);
          }
          if (valid.size === prev.size && Array.from(valid).every((n) => prev.has(n))) {
            return prev;
          }
          return valid;
        });
      } catch {}
    };
    const id = window.setInterval(() => {
      void poll();
    }, 3000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [tab, installingVentoy, uninstallingVentoy, repairingDisk]);

  // Automatically keep USB ISO list in sync whenever selected USB changes or while viewing the USB tab
  const activeIsoDriveLetter = canWriteIsoToUsb ? selectedUsbLetters[0] : '';
  useEffect(() => {
    if (tab !== 'usb' || !activeIsoDriveLetter || installingVentoy || uninstallingVentoy || repairingDisk !== null) return;
    void loadUsbIsos(activeIsoDriveLetter);
    const id = window.setInterval(() => {
      void loadUsbIsos(activeIsoDriveLetter);
    }, 5000);
    return () => window.clearInterval(id);
  }, [tab, activeIsoDriveLetter, loadUsbIsos, installingVentoy, uninstallingVentoy, repairingDisk]);

  const loadContextMenu = useCallback(async () => {
    if (!window.smp?.toolkit) return;
    setLoadingCtx(true);
    try {
      const res = await window.smp.toolkit.contextMenuState();
      setCtxState(res);
    } finally {
      setLoadingCtx(false);
    }
  }, []);


  const loadOtherOsIsos = useCallback(async (os: 'win11' | 'win10' | 'win7' | 'winxp' | 'ubuntu' | 'mint') => {
    if (!window.smp?.usb?.listOtherOsIsos) return;
    const seq = ++osLoadSeqRef.current;
    setLoadingOtherIsos(true);
    setOtherIsoOptions([]);
    setSelectedOtherIsoId('');
    try {
      const list = await window.smp.usb.listOtherOsIsos(os);
      if (osLoadSeqRef.current !== seq) return;
      const safe = Array.isArray(list) ? list : [];
      setOtherIsoOptions(safe);
      if (safe.length > 0) setSelectedOtherIsoId(safe[0].id);
    } finally {
      if (osLoadSeqRef.current === seq) setLoadingOtherIsos(false);
    }
  }, []);

  const handleDownloadOtherIso = async (resume = false) => {
    if (!window.smp?.usb?.downloadDirectIsoUrl) return;
    let reqOpts = activeDownloadOptRef.current;
    if (!resume || !reqOpts) {
      const picked = otherIsoOptions.find((o) => o.id === selectedOtherIsoId) || otherIsoOptions[0];
      if (!picked) {
        pushToast('Sürüm seçin', 'warning', 'Önce indirilecek bir ISO sürümü seçin.');
        return;
      }
      const useDirect = effectiveDirectToUsb;
      const copyLetters = canWriteIsoToUsb && (useDirect || autoCopyToUsb) ? selectedUsbLetters : [];
      const customDir = !useDirect && customIsoDir.trim() ? customIsoDir.trim() : undefined;
      reqOpts = {
        url: picked.downloadUrl,
        label: picked.label,
        copyToUsbLetters: copyLetters,
        directToUsb: useDirect,
        customDownloadDir: customDir,
        maxSpeedMBps: settings.isoSpeedLimitMBps || 0,
      };
      activeDownloadOptRef.current = reqOpts;
    }
    const targetLabel = reqOpts.directToUsb
      ? reqOpts.copyToUsbLetters[0]
      : reqOpts.customDownloadDir
        ? reqOpts.customDownloadDir.split(/[\\/]/).filter(Boolean).pop() || reqOpts.customDownloadDir
        : 'İndirilenler';
    setDownloadingOs(true);
    setIsoProgress((prev) =>
      resume && prev
        ? { ...prev, status: 'copying' }
        : {
            fileName: reqOpts!.label,
            percent: 0,
            copiedBytes: 0,
            totalBytes: 0,
            status: 'copying',
            phase: 'download',
            targetLabel,
          }
    );
    try {
      const res = await window.smp.usb.downloadDirectIsoUrl({
        url: reqOpts.url,
        copyToUsbLetters: reqOpts.copyToUsbLetters,
        directToUsb: reqOpts.directToUsb,
        customDownloadDir: reqOpts.customDownloadDir,
        maxSpeedMBps: reqOpts.maxSpeedMBps,
      });
      if (res.success) {
        activeDownloadOptRef.current = null;
        pushToast(
          'ISO indirildi!',
          'success',
          res.copiedDrives && res.copiedDrives.length > 0
            ? `USB'lere kopyalandı: ${res.copiedDrives.join(', ')}`
            : res.filePath || 'İndirilenler klasörüne kaydedildi.'
        );
      } else if (res.paused) {
        pushToast('İndirme duraklatıldı', 'info', 'İstediğiniz zaman "Devam Et" ile kaldığınız yerden sürdürebilirsiniz.');
      } else {
        activeDownloadOptRef.current = null;
        pushToast('ISO indirilemedi', 'error', res.error);
      }
    } finally {
      setDownloadingOs(false);
    }
  };

  const handleDownloadMsTool = async () => {
    if (!window.smp?.usb?.downloadWindowsTool) return;
    setDownloadingMsTool(true);
    try {
      const res = await window.smp.usb.downloadWindowsTool(isoWinVer === '10' ? 'win10' : 'win11');
      if (res.success) {
        pushToast(
          `Resmi Windows ${isoWinVer} aracı indirildi`,
          'success',
          'Açılan pencereden "ISO dosyası" seçeneğini seçip doğrudan resmi ISO indirebilirsiniz.'
        );
      } else {
        pushToast('Araç indirilemedi', 'error', res.error);
      }
    } finally {
      setDownloadingMsTool(false);
    }
  };

  useEffect(() => {
    if (tab === 'usb') {
      loadUsb();
    }
    if (tab === 'context') loadContextMenu();
  }, [tab, loadUsb, loadContextMenu]);

  useEffect(() => {
    if (tab === 'usb' && canWriteIsoToUsb) {
      void loadOtherOsIsos(osChoice);
      return () => { ++osLoadSeqRef.current; };
    }
    setLoadingOtherIsos(false);
    setOtherIsoOptions([]);
    setSelectedOtherIsoId('');
  }, [tab, osChoice, loadOtherOsIsos, canWriteIsoToUsb]);


  useEffect(() => {
    const u1 = window.smp?.usb?.onVentoyProgress((ev) => setVentoyProgress(ev));
    const u2 = window.smp?.usb?.onIsoProgress((ev) => setIsoProgress(ev));
    return () => {
      u1?.();
      u2?.();
    };
  }, []);

  const executeRepairUsb = async (diskNumber: number) => {
    if (!window.smp?.usb?.repairDrive) return;
    setRepairingDisk(diskNumber);
    try {
      const res = await window.smp.usb.repairDrive(diskNumber);
      if (res.success) {
        pushToast('USB bellek onarıldı!', 'success', `Bu Bilgisayar'da ${res.driveLetter} olarak görünüyor.`);
        await loadUsb();
      } else {
        pushToast('USB onarılamadı', 'error', res.error);
      }
    } finally {
      setRepairingDisk(null);
    }
  };

  const handleRepairUsb = (diskNumber: number) => {
    if (!window.smp?.usb?.repairDrive) return;
    setConfirmModal({
      title: `USB #${diskNumber} Belleği Onar`,
      description: `Disk #${diskNumber} sıfırlanıp exFAT olarak biçimlendirilecek ve Bu Bilgisayar'da tekrar görünür hale getirilecek.`,
      bullets: [`Disk #${diskNumber} üzerindeki mevcut bölümler temizlenir.`],
      confirmLabel: 'Evet, Onar',
      tone: 'warning',
      onConfirm: () => {
        setConfirmModal(null);
        void executeRepairUsb(diskNumber);
      },
    });
  };

  const requestedUsbName = volumeLabelDirty ? volumeLabel.trim() : '';
  const describeUsb = (d: UsbDriveInfo) => {
    const oldName = d.volumeLabel || 'Adsız';
    return (
      <div className="space-y-2">
        <div className="font-semibold">Disk #{d.diskNumber} · {d.model} · {d.driveLetters.join(', ') || '—'} ({formatBytes(d.sizeBytes)})</div>
        {requestedUsbName && requestedUsbName !== d.volumeLabel ? (
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm">
            <div className="min-w-0 break-all"><span className="block text-xs text-[var(--text-secondary)]">Eski USB adı</span>{oldName}</div>
            <span aria-hidden="true">→</span>
            <div className="min-w-0 break-all"><span className="block text-xs text-[var(--text-secondary)]">Yeni USB adı</span><strong>{requestedUsbName}</strong></div>
          </div>
        ) : <div className="text-xs text-[var(--text-secondary)]">USB adı · {oldName}{d.volumeLabel ? ' (korunacak)' : ''}</div>}
      </div>
    );
  };

  const handleUninstallVentoy = () => {
    if (!window.smp?.usb?.uninstallVentoy) return;
    const diskNumbers = Array.from(selectedDisks);
    if (diskNumbers.length === 0) {
      pushToast('USB bellek seçin', 'warning', 'Önce Ventoy kaldırılacak bir USB bellek seçin.');
      return;
    }
    const newLabel = volumeLabelDirty ? volumeLabel.trim() : '';
    const deviceIds = diskNumbers.map(n => usbDrives.find(d => d.diskNumber === n)?.deviceId || '');
    const bullets = usbDrives
      .filter((d) => diskNumbers.includes(d.diskNumber))
      .map(describeUsb);
    setConfirmModal({
      title: "Ventoy'u Kaldır (Verileriniz Korunur)",
      description:
        "Seçili USB belleklerdeki kişisel dosyalarınız (ventoy klasörü hariç) önce geçici olarak yedeklenir, ardından gizli VTOYEFI bölümü kaldırılıp disk tek parça olarak orijinal dosya sistemiyle temizlenir ve dosyalarınız otomatik geri yüklenir. Bu belleğe açık Gezgin pencereleri Bu Bilgisayar’a yönlendirilebilir. Hata olursa yedeğiniz silinmez.",
      bullets,
      confirmLabel: "Evet, Verileri Koruyarak Kaldır",
      tone: 'warning',
      onConfirm: () => {
        setConfirmModal(null);
        void (async () => {
          setUninstallingVentoy(true);
          setVentoyErrorDetail(null);
          setVentoyProgress({ percent: 0, status: 'Kaldırma hazırlanıyor...' });
          try {
            const res = await window.smp?.usb.uninstallVentoy(diskNumbers, true, newLabel, deviceIds);
            setLabelWarning(res?.warnings?.join(' ') || '');
            if (res?.warnings?.length) pushToast('USB adı doğrulanamadı', 'warning', res.warnings.join(' '));
            if (res?.success) {
              setVolumeLabelDirty(false);
              const restoredNote =
                res.restoredFiles > 0 ? ` · ${res.restoredFiles} dosya geri yüklendi` : '';
              pushToast(
                "Ventoy kaldırıldı!",
                'success',
                `${res.succeeded.length} USB tek bölüme dönüştürüldü${restoredNote}.`
              );
            } else {
              const errMsg =
                res?.failed.map((f) => `USB #${f.diskNumber}: ${f.error}`).join(' · ') ||
                'Bilinmeyen hata';
              setVentoyErrorDetail(errMsg);
              pushToast(
                res && res.succeeded.length > 0 ? 'Kısmi kaldırma' : 'Ventoy kaldırılamadı',
                res && res.succeeded.length > 0 ? 'warning' : 'error',
                errMsg
              );
            }
            await loadUsb();
          } catch (error) {
            setVentoyErrorDetail(error instanceof Error ? error.message : 'Ventoy kaldırılamadı.');
          } finally {
            setUninstallingVentoy(false);
          }
        })();
      },
    });
  };

  const executeInstallVentoy = async (diskNumbers: number[], modeOverride?: 'install' | 'update') => {
    if (!window.smp?.usb) return;
    const effectiveMode = modeOverride ?? ventoyMode;
    setLabelWarning('');
    setInstallingVentoy(true);
    setLastInstallSuccess(false);
    setVentoyErrorDetail(null);
    setVentoyProgress({ percent: 0, status: 'Hazırlanıyor...' });
    try {
      const res = await window.smp.usb.installVentoy({
        diskNumbers,
        deviceIds: diskNumbers.map(n => usbDrives.find(d => d.diskNumber === n)?.deviceId || ''),
        mode: effectiveMode,
        partitionStyle,
        fileSystem,
        secureBoot,
        nonDestructive: effectiveMode === 'install' && !backupAndRestore && nonDestructive,
        backupAndRestore: effectiveMode === 'install' && backupAndRestore,
        bypassWin11Check,
        bypassWin11Nro,
        win11LocalAccountName: win11LocalAccountName.trim() || undefined,
        menuLanguage: ventoyInstallLang,
        volumeLabel: requestedUsbName,
      });
      setLabelWarning(res.warnings?.join(' ') || '');
      if (res.success) {
        setLastInstallSuccess(true);
        setVolumeLabelDirty(false);
        setVentoyErrorDetail(null);
        pushToast(
          'Ventoy kurulumu tamamlandı!',
          'success',
          `${res.succeeded.length} USB bellek hazır (${partitionStyle} · ${fileSystem}).`
        );
        await loadUsb();
      } else {
        const errMsg = res.failed.map((f) => `USB #${f.diskNumber}: ${f.error}`).join(' · ');
        setVentoyError({ message: errMsg || 'Kurulum tamamlanamadı.', preflight: res.preflight });
        pushToast(
          res.succeeded.length > 0 ? 'Kısmi başarı' : res.preflight ? 'Ön kontrolde durduruldu' : 'Ventoy kurulamadı',
          res.succeeded.length > 0 ? 'warning' : 'error',
          res.preflight ? 'Ventoy başlatılmadı. USB değiştirilmedi.' : errMsg
        );
        await loadUsb();
      }
    } catch (err) {
      setVentoyErrorDetail(err instanceof Error ? err.message : 'Ventoy işlemi tamamlanamadı.');
    } finally {
      setVentoyProgress(null);
      setInstallingVentoy(false);
    }
  };

  const handleInstallVentoy = () => {
    if (!window.smp?.usb) return;
    const diskNumbers = Array.from(selectedDisks);
    if (diskNumbers.length === 0) {
      pushToast('USB bellek seçin', 'warning', 'Önce en az bir USB bellek işaretleyin.');
      return;
    }
    const missingVentoyDrives = usbDrives.filter(
      (d) => diskNumbers.includes(d.diskNumber) && !d.hasVentoy
    );
    if (ventoyMode === 'update' && missingVentoyDrives.length > 0) {
      pushToast('Güncelleme başlatılmadı', 'warning', 'Seçili belleklerin tümünde Ventoy kurulu olmalı. İlk kurulum için Yeni Kur seçeneğini kullanın.');
      return;
    }
    if (ventoyMode === 'update') {
      const bullets = usbDrives
        .filter((d) => diskNumbers.includes(d.diskNumber))
        .map(describeUsb);
      setConfirmModal({
        title: 'Ventoy Güncelleme Onayı',
        description: `Seçili USB bellek üzerindeki Ventoy önyükleme dosyaları ${ventoyInfo?.tagName || 'en güncel sürüme'} yükseltilecek. Mevcut ISO’larınız, belgeleriniz ve dosya sistemi korunur.`,
        bullets,
        confirmLabel: 'Evet, Güncelle',
        tone: 'warning',
        onConfirm: () => {
          setConfirmModal(null);
          void executeInstallVentoy(diskNumbers, 'update');
        },
      });
      return;
    }
    if (ventoyMode === 'install' && backupAndRestore) {
      const bullets = usbDrives
        .filter((d) => diskNumbers.includes(d.diskNumber))
        .map(describeUsb);
      setConfirmModal({
        title: 'Yedekle ve Temiz Ventoy Kur',
        description: `Dosyalar önce bilgisayara yedeklenecek. Ardından seçili bellek biçimlendirilecek (${partitionStyle} · ${fileSystem}), Ventoy kurulacak ve dosyalar geri yüklenecek. Yedek doğrulanamazsa biçimlendirme başlamaz. Windows yazmayı engellerse yedek bilgisayarda kalır.`,
        bullets,
        confirmLabel: 'Yedekle ve Ventoy Kur',
        tone: 'warning',
        onConfirm: () => {
          setConfirmModal(null);
          void executeInstallVentoy(diskNumbers, 'install');
        },
      });
      return;
    }
    if (ventoyMode === 'install' && !nonDestructive) {
      const bullets = usbDrives
        .filter((d) => diskNumbers.includes(d.diskNumber))
        .map(describeUsb);
      setConfirmModal({
        title: 'Seçili USB Bellekler Silinecek',
        description: `Seçili ${diskNumbers.length} USB bellekteki tüm veriler kalıcı olarak silinecek ve Ventoy (${partitionStyle} · ${fileSystem}) kurulacak.`,
        bullets,
        confirmLabel: 'Evet, Sil ve Kur',
        tone: 'danger',
        onConfirm: () => {
          setConfirmModal(null);
          void executeInstallVentoy(diskNumbers, 'install');
        },
      });
      return;
    }
    void executeInstallVentoy(diskNumbers);
  };

  const handleDownloadDirectIso = async () => {
    if (!window.smp?.usb?.downloadWinIso) return;
    const copyLetters =
      canWriteIsoToUsb && autoCopyToUsb
        ? usbDrives.filter((d) => selectedDisks.has(d.diskNumber)).flatMap((d) => d.driveLetters)
        : [];
    setDownloadingOs(true);
    setSentinelError(null);
    setIsoProgress({
      fileName: `Windows ${isoWinVer} ISO hazırlanıyor...`,
      percent: 0,
      copiedBytes: 0,
      totalBytes: 0,
      status: 'copying',
    });
    try {
      const res = await window.smp.usb.downloadWinIso({
        winVer: isoWinVer,
        release: isoRelease,
        lang: isoLang,
        arch: isoArch,
        copyToUsbLetters: copyLetters,
      });
      if (res.success) {
        setSentinelError(null);
        pushToast(
          `Windows ${isoWinVer} .ISO indirildi!`,
          'success',
          res.copiedDrives && res.copiedDrives.length > 0
            ? `USB'lere de kopyalandı: ${res.copiedDrives.join(', ')}`
            : res.filePath || 'İndirilenler klasörüne kaydedildi.'
        );
      } else {
        const msg = res.error || 'Microsoft resmi ISO bağlantısı alınamadı.';
        if (/sentinel|sınırlandırdı|rate/i.test(msg)) {
          setSentinelError(msg);
        }
        pushToast('ISO indirilemedi', 'error', msg);
      }
    } finally {
      setDownloadingOs(false);
    }
  };

  const handleLaunchVentoy = async () => {
    if (!window.smp?.usb) return;
    setLaunchingVentoy(true);
    setVentoyErrorDetail(null);
    setVentoyProgress({ percent: 0, status: 'Hazırlanıyor...' });
    try {
      const res = await window.smp.usb.launchVentoy();
      if (res.success) {
        pushToast('Ventoy başlatıldı', 'success', `Ventoy v${res.version} penceresi açıldı.`);
      } else {
        pushToast('Ventoy başlatılamadı', 'warning', res.error);
      }
    } finally {
      setVentoyProgress(null);
      setLaunchingVentoy(false);
    }
  };

  const handleCopyIso = async () => {
    if (!window.smp?.usb) return;
    if (!canWriteIsoToUsb) {
      pushToast(
        "Önce 2. Adım'dan Ventoy kurun",
        'warning',
        'Ventoy kurulu olmayan USB belleğe atılan .ISO dosyası boot etmez.'
      );
      return;
    }
    const targetLetters = usbDrives
      .filter((d) => selectedDisks.has(d.diskNumber))
      .flatMap((d) => d.driveLetters);
    if (targetLetters.length === 0) {
      pushToast('USB bellek seçin', 'warning', 'En az bir sürücü harfi olan USB bellek seçin.');
      return;
    }
    const isoPath = await window.smp.usb.pickIso();
    if (!isoPath) return;
    setCopyingIso(true);
    try {
      const res = await window.smp.usb.copyIsoMulti(isoPath, targetLetters);
      if (res.success) {
        pushToast('ISO tüm seçili USB belleklere kopyalandı', 'success', res.copied.join(', '));
      } else if (
        res.cancelled ||
        res.failed.some((f) => /kullanıcı tarafından durduruldu/i.test(f.error))
      ) {
        pushToast('Kopyalama iptal edildi', 'info');
      } else {
        pushToast(
          res.copied.length > 0 ? 'Kısmi kopyalama' : 'Kopyalama başarısız',
          res.copied.length > 0 ? 'warning' : 'error',
          res.failed.map((f) => `${f.drive}: ${f.error}`).join(' · ')
        );
      }
    } finally {
      setCopyingIso(false);
    }
  };

  const handlePickLockedFile = async () => {
    if (!window.smp?.toolkit) return;
    const fp = await window.smp.toolkit.pickLockedFile();
    if (!fp) return;
    setLockedFile(fp);
    setScanningLock(true);
    try {
      const res = await window.smp.toolkit.findLockers(fp);
      setLockers(Array.isArray(res) ? res : []);
      if (!res.length) {
        pushToast('Dosya kilitli görünmüyor', 'info', 'Hiçbir aktif süreç bu dosyayı kilitlemiyor.');
      }
    } finally {
      setScanningLock(false);
    }
  };

  const executeUnlockProcess = async (locker: FileLockerEntry) => {
    if (!window.smp?.monitor) return;
    const res = await window.smp.monitor.killProcess(locker.pid);
    if (res.success) {
      setLockers((prev) => prev.filter((l) => l.pid !== locker.pid));
      pushToast('Kilit açıldı', 'success', `${locker.processName} sonlandırıldı.`);
    } else {
      pushToast('Kilit açılamadı', 'error', res.error);
    }
  };

  const handleUnlockProcess = (locker: FileLockerEntry) => {
    if (!window.smp?.monitor) return;
    setConfirmModal({
      title: 'Süreci Sonlandır ve Kilidi Aç',
      description: `"${locker.processName}" (PID: ${locker.pid}) süreci sonlandırılacak ve dosya kilidi serbest bırakılacak.`,
      confirmLabel: 'Sonlandır',
      tone: 'danger',
      onConfirm: () => {
        setConfirmModal(null);
        void executeUnlockProcess(locker);
      },
    });
  };

  const handleToggleClassicMenu = async () => {
    if (!window.smp?.toolkit || !ctxState || busyClassicMenu) return;
    setBusyClassicMenu(true);
    try {
      const next = !ctxState.win11ClassicEnabled;
      const res = await window.smp.toolkit.setClassicMenu(next);
      if (res.success) {
        setCtxState({ ...ctxState, win11ClassicEnabled: next });
        pushToast(
          'Sağ tık menüsü uygulandı',
          'success',
          next ? 'Klasik Windows 10 tarzı anında aktif edildi.' : 'Modern Windows 11 menüsü anında aktif edildi.'
        );
      } else {
        pushToast('Değiştirilemedi', 'warning', res.error);
      }
    } finally {
      setBusyClassicMenu(false);
    }
  };

  const handleToggleCtxItem = async (regPath: string, currentEnabled: boolean) => {
    if (!window.smp?.toolkit) return;
    const res = await window.smp.toolkit.toggleContextItem(regPath, !currentEnabled);
    if (res.success) {
      loadContextMenu();
      pushToast('Menü öğesi güncellendi', 'success');
    } else {
      pushToast('Değiştirilemedi', 'warning', res.error);
    }
  };

  const handleExportReport = async () => {
    if (!window.smp?.toolkit) return;
    setBusyReport(true);
    try {
      const res = await window.smp.toolkit.exportHtmlReport();
      if (res.success) {
        pushToast('HTML Sistem Raporu oluşturuldu', 'success', 'PDF için tarayıcıda Ctrl+P kullanın.');
      } else if (!res.cancelled) {
        pushToast('Rapor hatası', 'error', res.error);
      }
    } finally {
      setBusyReport(false);
    }
  };

  const handleFullBackup = async () => {
    if (!window.smp?.toolkit) return;
    setBusyBackup(true);
    try {
      const installedIds = catalog.filter(isAppInstalled).map((a) => a.id);
      const res = await window.smp.toolkit.createFullBackup(includeDrivers, installedIds);
      if (res.success) {
        setLastBackupDir(res.bundleDir);
        pushToast(
          'Tam yedekleme tamamlandı',
          'success',
          `${res.appCount} uygulama${res.hasDriverBackup ? ' + sürücü yedeği' : ''} kaydedildi.`
        );
      } else if (!res.cancelled) {
        pushToast('Yedekleme başarısız', 'error', res.error);
      }
    } finally {
      setBusyBackup(false);
    }
  };

  const handleFullRestore = async () => {
    if (!window.smp?.toolkit) return;
    setBusyRestore(true);
    try {
      const res = await window.smp.toolkit.restoreFullBackup();
      if (res.success) {
        if (res.settings) await updateSettings(res.settings);
        const ids = new Set(res.installedAppIds || []);
        const matchedApps = catalog.filter((a) => ids.has(a.id));
        if (matchedApps.length > 0) {
          addManyToQueue(matchedApps);
          setActivePage('catalog');
        }
        pushToast(
          'Yedek okundu',
          'success',
          `${matchedApps.length} uygulama kuyruğa eklendi${res.hasDriverBackup ? ' · Sürücü yedeği bulundu' : ''}.`
        );
      } else if (!res.cancelled) {
        pushToast('Geri yükleme başarısız', 'error', res.error);
      }
    } finally {
      setBusyRestore(false);
    }
  };

  const filteredCtxItems = useMemo(() => {
    const list = ctxState?.items || [];
    const q = ctxQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((it) => `${it.name} ${it.scope} ${it.command}`.toLowerCase().includes(q));
  }, [ctxState, ctxQuery]);

  const archCounts = useMemo(() => {
    let x64 = 0;
    let x86 = 0;
    let arm64 = 0;
    for (const o of otherIsoOptions) {
      if (o.arch === 'x64' || o.arch === 'x86/x64') x64++;
      if (o.arch === 'x86' || o.arch === 'x86/x64') x86++;
      if (o.arch === 'ARM64') arm64++;
    }
    return { x64, x86, arm64 };
  }, [otherIsoOptions]);

  useEffect(() => {
    if (loadingOtherIsos || otherIsoOptions.length === 0 || isoArchFilter === 'all') return;
    const countForFilter =
      isoArchFilter === 'x64'
        ? archCounts.x64
        : isoArchFilter === 'x86'
          ? archCounts.x86
          : archCounts.arm64;
    if (countForFilter === 0) {
      if (archCounts.x64 > 0) setIsoArchFilter('x64');
      else if (archCounts.x86 > 0) setIsoArchFilter('x86');
      else if (archCounts.arm64 > 0) setIsoArchFilter('ARM64');
      else setIsoArchFilter('all');
    }
  }, [loadingOtherIsos, otherIsoOptions.length, isoArchFilter, archCounts]);

  const filteredOtherIsos = useMemo(() => {
    if (isoArchFilter === 'all') return otherIsoOptions;
    const matches = otherIsoOptions.filter((o) => {
      if (isoArchFilter === 'x64') return o.arch === 'x64' || o.arch === 'x86/x64';
      if (isoArchFilter === 'x86') return o.arch === 'x86' || o.arch === 'x86/x64';
      return o.arch === 'ARM64';
    });
    return matches;
  }, [otherIsoOptions, isoArchFilter]);

  const displayedOtherIsos = filteredOtherIsos.length > 0 ? filteredOtherIsos : otherIsoOptions;
  const archFallbackActive =
    isoArchFilter !== 'all' && otherIsoOptions.length > 0 && filteredOtherIsos.length === 0;

  useEffect(() => {
    if (displayedOtherIsos.length > 0 && !displayedOtherIsos.some((o) => o.id === selectedOtherIsoId)) {
      setSelectedOtherIsoId(displayedOtherIsos[0].id);
    }
  }, [displayedOtherIsos, selectedOtherIsoId]);

  const usbLetters = useMemo(() => usbDrives.flatMap((d) => d.driveLetters), [usbDrives]);

  const selectedPrimaryLabel = useMemo(() => {
    if (selectedDriveList.length === 0) return '';
    if (selectedDriveList.length === 1) {
      const d = selectedDriveList[0];
      const raw = d.volumeLabel || d.model;
      return raw.length > 22 ? `${raw.slice(0, 21)}…` : raw;
    }
    return `${selectedDriveList.length} USB`;
  }, [selectedDriveList]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight flex items-center gap-2.5">
            {mode === 'usb' ? (
              <>
                <Usb className="w-6 h-6 text-cyan-400" />
                USB &amp; Ventoy
              </>
            ) : (
              <>
                <Wrench className="w-6 h-6 text-amber-500" />
                Araç Kutusu
              </>
            )}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {mode === 'usb'
              ? 'Çoklu önyüklenebilir USB (Ventoy) kurulumu, güncelleme, veri korumalı kaldırma ve doğrudan Windows / Linux .ISO indirme merkezi.'
              : 'Kilitli dosya çözücü, sağ tık menüsü yöneticisi, HTML rapor, format sonrası tam yedek ve ilk kurulum yardımcısı.'}
          </p>
        </div>
        {mode === 'usb' && (
          <button
            type="button"
            onClick={() => setShowUsbGuide((v) => !v)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 shrink-0 transition ${
              showUsbGuide
                ? 'bg-cyan-500/20 border-cyan-500/45 text-cyan-700 dark:text-cyan-300'
                : 'glass-card text-[var(--text-secondary)] hover:border-cyan-500/35'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            Nasıl Çalışır?
          </button>
        )}
      </div>

      {mode === 'usb' && showUsbGuide && (
        <div className="glass-card rounded-2xl border border-cyan-500/25 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3 space-y-1">
            <div className="font-bold text-emerald-600 dark:text-emerald-300">1. Adım · USB Seç</div>
            <p className="text-[11px] text-[var(--text-muted)] leading-snug">
              Flash belleğini tak; liste ve isim değişiklikleri yenilemeye basmadan otomatik algılanır.
            </p>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3 space-y-1">
            <div className="font-bold text-cyan-600 dark:text-cyan-300">2. Adım · Ventoy İşlemleri</div>
            <p className="text-[11px] text-[var(--text-muted)] leading-snug">
              Kurulum ve kaldırmada dosyaların otomatik yedeklenip geri yüklenir; bir kez kurunca tekrar sıfırlaman gerekmez.
            </p>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3 space-y-1">
            <div className="font-bold text-blue-600 dark:text-blue-300">3. Adım · ISO İndir / Kopyala</div>
            <p className="text-[11px] text-[var(--text-muted)] leading-snug">
              Windows 11/10/7/XP veya Linux ISO&apos;larını doğrudan USB&apos;ye indir; birden fazla sistemi tek flash&apos;ta tut.
            </p>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3 space-y-1">
            <div className="font-bold text-violet-600 dark:text-violet-300">4. Adım · Özelleştir &amp; Başlat</div>
            <p className="text-[11px] text-[var(--text-muted)] leading-snug">
              Menü temasını, ISO isimlerini ve Win 11 ayarlarını düzenle. Açılışta F8 / F11 / F12 / ESC ile USB&apos;den başlat.
            </p>
          </div>
        </div>
      )}

      {mode !== 'usb' && (
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'lock', label: 'Kilitli Dosya Çözücü', icon: Lock },
              { id: 'context', label: 'Sağ Tık Menüsü', icon: MenuIcon },
              { id: 'backup', label: 'Rapor & Tam Yedek', icon: Archive },
              { id: 'firstSetup', label: 'İlk Kurulum', icon: Sparkles },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                data-sel-active={tab === t.id ? '1' : '0'}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 border transition ${
                  tab === t.id
                    ? 'bg-[var(--sel-bg)] border-[var(--sel-border)] text-[var(--sel-fg)]'
                    : 'glass-card text-[var(--text-secondary)] hover:border-[var(--sel-border)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* TAB 1: USB & VENTOY / WIN ISO */}
      {tab === 'usb' && (
        <div className="space-y-4">
          {/* Step 1: Select USB Drives (Multi-Select) */}
          <div className="glass-card rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-emerald-400" />
                <span>1. Adım: USB Bellekleri Seç ({selectedDisks.size} / {usbDrives.length})</span>
              </div>
              <div className="flex items-center gap-2">
                {usbDrives.length > 1 && (
                  <button
                    onClick={() => {
                      if (selectedDisks.size === usbDrives.length) setSelectedDisks(new Set());
                      else setSelectedDisks(new Set(usbDrives.map((d) => d.diskNumber)));
                    }}
                    className="glass-card px-2.5 py-1 rounded-lg text-[11px] font-semibold hover:border-emerald-500/40"
                  >
                    {selectedDisks.size === usbDrives.length ? 'Seçimi Temizle' : 'Tümünü Seç'}
                  </button>
                )}
                <button
                  onClick={loadUsb}
                  disabled={loadingUsb}
                  className="usb-tool glass-card px-3 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingUsb ? 'animate-spin' : ''}`} />
                  Yenile
                </button>
              </div>
            </div>

            {usbDrives.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)] py-4 text-center rounded-xl border border-dashed border-[var(--border-subtle)]">
                Şu an takılı USB bellek algılanmadı. Bir veya birden fazla USB bellek takıp &ldquo;Yenile&rdquo;ye tıklayın.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {usbDrives.map((d) => {
                  const checked = selectedDisks.has(d.diskNumber);
                  return (
                    <div
                      key={d.diskNumber}
                      role="checkbox"
                      aria-checked={checked}
                      tabIndex={0}
                      onClick={() => {
                        const next = new Set(selectedDisks);
                        if (checked) next.delete(d.diskNumber);
                        else next.add(d.diskNumber);
                        setSelectedDisks(next);
                        const firstLetter = usbDrives
                          .filter((u) => next.has(u.diskNumber))
                          .flatMap((u) => u.driveLetters)[0];
                        if (firstLetter) void loadUsbIsos(firstLetter);
                      }}
                      data-sel-active={checked ? '1' : '0'}
                      className={`rounded-xl border p-3 flex items-center gap-3 cursor-pointer transition ${
                        checked
                          ? 'bg-[var(--sel-bg)] border-[var(--sel-border)]'
                          : 'bg-white/[0.03] border-[var(--border-subtle)] hover:border-[var(--sel-border)]'
                      }`}
                    >
                      <CustomCheckbox
                        checked={checked}
                        tone="cyan"
                        onChange={() => {
                          const next = new Set(selectedDisks);
                          if (checked) next.delete(d.diskNumber);
                          else next.add(d.diskNumber);
                          setSelectedDisks(next);
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold truncate flex items-center gap-2">
                          <span className="truncate">
                            Disk #{d.diskNumber} · {d.volumeLabel ? d.volumeLabel : d.model}
                            {d.volumeLabel && (
                              <span className="font-normal text-[var(--text-muted)]"> ({d.model})</span>
                            )}
                          </span>
                          {d.hasVentoy && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300 shrink-0">
                              {d.ventoyVersion ? `Ventoy v${d.ventoyVersion}` : 'Ventoy Kurulu'}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--text-muted)] mt-0.5">
                          {formatBytes(d.sizeBytes)} · {d.partitionStyle}{d.fileSystem ? ` · ${d.fileSystem}` : ''} · Harf: {d.driveLetters.join(', ') || '—'} · Boş: {formatBytes(d.freeBytes)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={repairingDisk === d.diskNumber}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleRepairUsb(d.diskNumber);
                        }}
                        title="Bu Bilgisayar'da görünmeyen USB belleği onar ve exFAT olarak biçimlendir"
                        className={`usb-tool px-2.5 py-1 rounded-lg text-[10px] font-semibold border shrink-0 transition disabled:opacity-50 ${
                          d.driveLetters.length === 0
                            ? 'bg-amber-500/20 border-amber-500/45 text-amber-700 dark:text-amber-300 hover:bg-amber-500/30'
                            : 'glass-card text-[var(--text-secondary)] hover:border-amber-500/40'
                        }`}
                      >
                        {repairingDisk === d.diskNumber ? 'Onarılıyor...' : 'USB Onar'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            {selectedDisks.size > 0 && !lastInstallSuccess && !dismissedHints.has(1) && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-amber-700 dark:text-amber-300 font-medium">
                  {allSelectedVentoyUpToDate ? (
                    <>
                      Ventoy zaten güncel (v{primaryUsb?.ventoyVersion}) — doğrudan{' '}
                      <strong>3. Adım: İşletim Sistemi .ISO</strong>&apos;ya geçebilirsiniz.
                    </>
                  ) : (
                    <>
                      <strong>{selectedPrimaryLabel}</strong> seçildi — şimdi{' '}
                      <strong>2. Adım: Ventoy Kurulumu</strong>&apos;na geçin.
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => dismissHint(1)}
                  className="p-1 rounded-lg hover:bg-amber-500/15 text-amber-600/80 dark:text-amber-300/80 shrink-0"
                  aria-label="Kapat"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {/* Step 2: Smart Adaptive Ventoy Installer */}
          <div className="glass-card rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold flex items-center gap-2">
                  <Usb className="w-4 h-4 text-cyan-400" />
                  <span>2. Adım: Ventoy Kurulumu</span>
                  {isMinimal && (
                    <InfoHint text="Seçili USB belleğin durumuna göre en doğru kurulum otomatik hazırlanır. Bir kez kurulduktan sonra sıfırlamadan istediğiniz kadar ISO ve belge ekleyebilirsiniz." />
                  )}
                  {ventoyInfo && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300">
                      {ventoyInfo.tagName}
                    </span>
                  )}
                </div>
                {!isMinimal && (
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Seçili USB belleğin durumuna göre en doğru kurulum otomatik hazırlanır. Bir kez kurulduktan sonra sıfırlamadan istediğiniz kadar Windows/Linux ISO&apos;su ve belge ekleyebilirsiniz.
                  </p>
                )}
              </div>
              <button
                onClick={handleLaunchVentoy}
                disabled={launchingVentoy}
                className="text-[11px] text-cyan-500 hover:underline font-medium shrink-0"
              >
                {launchingVentoy ? 'Açılıyor...' : 'Gelişmiş Ventoy penceresini aç ↗'}
              </button>
            </div>

            {/* Smart USB Status Banner */}
            {!primaryUsb ? (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] p-3 text-xs text-[var(--text-secondary)]">
                1. Adım&apos;dan bir USB bellek takıp seçin; sistem belleğin biçimini ve Ventoy durumunu otomatik algılayıp en doğru kurulumu hazırlar.
              </div>
            ) : allSelectedHaveVentoy ? (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-semibold">
                    {allSelectedVentoyUpToDate
                      ? isMinimal
                        ? `Ventoy Zaten En Güncel Sürümde (v${primaryUsb.ventoyVersion}) · ${primaryUsb.fileSystem || 'NTFS'} · ${primaryUsb.partitionStyle}`
                        : `Ventoy Zaten En Güncel Sürümde (v${primaryUsb.ventoyVersion})`
                      : `Ventoy Zaten Kurulu (${primaryUsb.model})`}
                  </div>
                  {!isMinimal && (
                    <p className="text-[11px] opacity-90 mt-0.5">
                      {allSelectedVentoyUpToDate ? (
                        <>
                          Bellek: <strong>{primaryUsb.fileSystem || 'NTFS'} · {primaryUsb.partitionStyle}</strong>. Güncelleme gerekmiyor; doğrudan <strong>3. Adım</strong>&apos;dan yeni Windows/Linux ISO ekleyebilirsiniz.
                        </>
                      ) : (
                        <>
                          Bellek: <strong>{primaryUsb.fileSystem || 'NTFS'} · {primaryUsb.partitionStyle}</strong>. Verilerinizi silmeden tek tıkla Ventoy&apos;u güncelleyebilir veya doğrudan <strong>3. Adım</strong>&apos;dan yeni Windows/Linux ISO ekleyebilirsiniz.
                        </>
                      )}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-cyan-500/35 bg-cyan-500/10 p-3 flex items-start gap-2.5 text-xs text-cyan-800 dark:text-cyan-200 leading-relaxed">
                <Sparkles className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-semibold">
                    Yeni USB Algılandı ({primaryUsb.model} · {primaryUsb.fileSystem || 'Ham'} · {primaryUsb.partitionStyle})
                  </div>
                  <p className="text-[11px] opacity-90 mt-0.5">
                    FAT32 / exFAT / NTFS fark etmez; aşağıdan dosyalarınızı otomatik yedekleyip sıfırdan temiz <strong>NTFS Ventoy</strong> kurabilirsiniz.
                  </p>
                </div>
              </div>
            )}

            {/* Simple Mode Cards (for any non-Ventoy USB) */}
            {primaryUsb && ventoyMode === 'install' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setBackupAndRestore(true);
                    setNonDestructive(false);
                  }}
                  className={`text-left rounded-xl border p-3 transition ${
                    backupAndRestore
                      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-800 dark:text-emerald-200'
                      : 'bg-white/[0.02] border-[var(--border-subtle)] hover:border-emerald-500/30'
                  }`}
                >
                  <div className="text-xs font-semibold flex items-center gap-2">
                    <span>Verileri Yedekle + Temiz Kur</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
                      Önerilen
                    </span>
                  </div>
                  <p className="text-[10px] text-[var(--text-muted)] mt-1 leading-snug">
                    USB&apos;deki dosyaları geçici olarak bilgisayara yedekler, diski {partitionStyle} + NTFS Ventoy olarak kurar ve dosyalarınızı otomatik geri yükler.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBackupAndRestore(false);
                    setNonDestructive(false);
                  }}
                  className={`text-left rounded-xl border p-3 transition ${
                    !backupAndRestore
                      ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-800 dark:text-cyan-200'
                      : 'bg-white/[0.02] border-[var(--border-subtle)] hover:border-cyan-500/30'
                  }`}
                >
                  <div className="text-xs font-semibold flex items-center gap-2">
                    <span>Hızlı Sıfırdan Kur (Verileri Sil)</span>
                  </div>
                  <p className="text-[10px] text-[var(--text-muted)] mt-1 leading-snug">
                    Yedekleme yapmadan doğrudan diski sıfırlayıp Ventoy kurar; içindeki mevcut veriler kalıcı olarak silinir.
                  </p>
                </button>
              </div>
            )}

            {primaryUsb && ventoyMode === 'install' && !installingVentoy && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span>Kurulumdan önce USB sekmelerini kapatın. Gezgin kendiliğinden açılıyorsa çıkarılabilir sürücü için “Hiçbir işlem yapma”yı seçebilirsiniz.</span>
                <button type="button" className="usb-action" onClick={async () => {
                  if (!await window.smp?.usb.openAutoPlay().catch(() => false))
                    pushToast('Ayarlar açılamadı', 'warning', 'Windows Ayarları’nda Otomatik Kullan bölümünü arayın.');
                }}><ExternalLink size={14} />Otomatik Kullan ayarları</button>
              </div>
            )}
            {labelWarning && <p role="status" className="text-xs font-medium text-amber-700 dark:text-amber-300">{labelWarning}</p>}
            {/* Ventoy actions and drive settings */}
            <div className="usb-controls usb-install-row flex flex-wrap items-center gap-3">
              {ventoyMode === 'update' && allSelectedVentoyUpToDate ? null : (
                <button
                  onClick={handleInstallVentoy}
                  disabled={busyUsb || savingVentoyCfg || selectedDisks.size === 0}
                  className={`px-3.5 py-2 rounded-xl text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shadow-glow disabled:opacity-45 transition ${
                    ventoyMode === 'update'
                      ? 'bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500'
                      : backupAndRestore
                        ? 'bg-gradient-to-r from-emerald-500 to-cyan-600 hover:from-emerald-400 hover:to-cyan-500'
                        : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500'
                  }`}
                >
                  {installingVentoy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Usb className="w-3.5 h-3.5" />}
                  {selectedDisks.size === 0
                    ? 'Önce USB Seçin'
                    : ventoyMode === 'update'
                      ? ventoyInfo?.version
                        ? `Ventoy'u Güncelle (→ v${ventoyInfo.version})`
                        : "Ventoy'u Güncelle"
                      : backupAndRestore
                        ? 'Yedekle & Ventoy Kur'
                        : 'Sıfırla & Ventoy Kur'}
                </button>
              )}

              {allSelectedHaveVentoy && (
                <button
                  type="button"
                  onClick={handleUninstallVentoy}
                  disabled={busyUsb || savingVentoyCfg}
                  className="px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border border-rose-500/45 bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-200 flex items-center gap-1.5 disabled:opacity-45 transition"
                >
                  {uninstallingVentoy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  Ventoy&apos;u Kaldır
                </button>
              )}

              <div className="flex items-center gap-1.5 text-xs">
                <label htmlFor="usb-menu-language">Dil</label>
                <select
                  id="usb-menu-language"
                  disabled={busyUsb}
                  value={ventoyInstallLang}
                  onChange={(e) => {
                    const nextLang = e.target.value === 'en_US' ? 'en_US' : 'tr_TR';
                    setVentoyInstallLang(nextLang);
                    syncInstallSetting((c) => ({ ...c, menuLanguage: nextLang }));
                  }}
                  className="glass-card px-2 py-1.5 rounded-lg text-[11px] outline-none bg-transparent"
                >
                  <option value="tr_TR" className="bg-[var(--bg-card)] text-[var(--text-primary)]">Türkçe</option>
                  <option value="en_US" className="bg-[var(--bg-card)] text-[var(--text-primary)]">English</option>
                </select>
              </div>

              {selectedDisks.size > 0 && (
                <div className="flex items-center gap-1.5 text-xs">
                  <label htmlFor="usb-volume-label" className="text-sm font-semibold whitespace-nowrap text-[var(--text-primary)] cursor-text">
                    USB adı
                  </label>
                  <input
                    id="usb-volume-label"
                    disabled={installingVentoy || uninstallingVentoy || repairingDisk !== null}
                    type="text"
                    value={volumeLabel}
                    maxLength={32}
                    onChange={(e) => {
                      setVolumeLabelDirty(true);
                      setVolumeLabel(e.target.value);
                    }}
                    placeholder="Örn: Windows_USB"
                    className="w-44 max-w-[45vw] px-3 py-2 rounded-lg text-sm font-medium bg-[var(--bg-inset)] text-[var(--text-primary)] border border-[var(--border-strong)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
                  />
                </div>
              )}

              <button
                type="button"
                title="GPT/MBR, Win 11, Sıfırdan Kur"
                onClick={() => setShowAdvancedVentoy((v) => !v)}
                className="ml-auto glass-card px-2.5 py-2 rounded-lg text-[11px] font-semibold whitespace-nowrap text-[var(--text-secondary)] hover:border-cyan-500/40 flex items-center gap-1 transition"
              >
                <span>Gelişmiş Seçenekler</span>
                {showAdvancedVentoy ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* Collapsible Advanced Options */}
            {showAdvancedVentoy && (
              <div className="rounded-xl bg-white/[0.025] border border-[var(--border-subtle)] p-3.5 space-y-3.5">
                <div className="usb-advanced-row grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">İşlem Türü (Manuel)</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([
                        ['install', backupAndRestore || ventoyMode === 'update' ? 'Yeni Kur (Yedekli)' : 'Yeni Kur (Verileri Siler)'],
                        ['update', 'Güncelle (Veri Silmez)'],
                      ] as const).map(([m, label]) => (
                        <button
                          key={m}
                          aria-pressed={ventoyMode === m}
                          disabled={busyUsb || (m === 'update' && !allSelectedHaveVentoy)}
                          onClick={() => {
                            setVentoyMode(m);
                            setNonDestructive(false);
                            if (m === 'install' && ventoyMode !== m) setBackupAndRestore(true);
                          }}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition ${
                            ventoyMode === m
                              ? m === 'update'
                                ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-700 dark:text-emerald-300'
                                : 'bg-cyan-500/20 border-cyan-500/40 text-cyan-700 dark:text-cyan-300'
                              : 'glass-card text-[var(--text-secondary)]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">Kurulum Profili (GPT / MBR)</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['multi', 'legacy'] as const).map((k) => (
                        <button
                          key={k}
                          disabled={ventoyMode === 'update'}
                          onClick={() => applyOsPreset(k)}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition disabled:opacity-40 ${
                            targetOsPreset === k
                              ? 'bg-blue-500/20 border-blue-500/40 text-blue-700 dark:text-blue-300'
                              : 'glass-card text-[var(--text-secondary)]'
                          }`}
                        >
                          {k === 'multi' ? 'GPT (UEFI · Önerilen)' : 'MBR (Eski BIOS)'}
                        </button>
                      ))}
                    </div>
                    <p
                      className={`text-[10px] leading-snug ${
                        ventoyMode === 'update'
                          ? 'text-amber-600 dark:text-amber-300'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {ventoyMode === 'update'
                        ? "Güncelleme modunda mevcut bölüm tablosu (GPT/MBR) değişmez; değiştirmek için soldan 'Yeni Kur' seçin."
                        : OS_PRESETS[targetOsPreset].note}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">Dosya Sistemi</div>
                    <div className="usb-selected-fs">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
                      {ventoyMode === 'update' ? 'Mevcut dosya sistemi korunur' : 'NTFS · Otomatik (Önerilen)'}
                    </div>
                    <p className="text-[10px] text-[var(--text-muted)] leading-snug">
                      {ventoyMode === 'update' ? [...new Set(selectedDriveList.map(d => d.fileSystem || 'Bilinmiyor'))].join(', ') : '4 GB’den büyük ISO dosyalarını destekler.'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div
                    role="checkbox"
                    aria-checked={secureBoot}
                    tabIndex={0}
                    onClick={() => setSecureBoot(!secureBoot)}
                    className="flex items-center gap-3 text-xs cursor-pointer rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] hover:border-cyan-500/35 transition p-3"
                  >
                    <CustomCheckbox checked={secureBoot} tone="cyan" onChange={setSecureBoot} />
                    <span className="min-w-0">
                      <span className="font-semibold block">Secure Boot desteği (UEFI önerilen)</span>
                      <span className="text-[10px] text-[var(--text-muted)]">Modern Windows 10/11 bilgisayarlarda BIOS kapatmadan USB&apos;den başlatma sağlar.</span>
                    </span>
                  </div>

                  <div
                    role="checkbox"
                    aria-checked={bypassWin11Check}
                    tabIndex={0}
                    onClick={() => {
                      const next = !bypassWin11Check;
                      setBypassWin11Check(next);
                      syncInstallSetting((c) => ({ ...c, bypassWin11Check: next }));
                    }}
                    className="flex items-center gap-3 text-xs cursor-pointer rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] hover:border-emerald-500/35 transition p-3"
                  >
                    <CustomCheckbox
                      checked={bypassWin11Check}
                      tone="emerald"
                      onChange={(next) => {
                        setBypassWin11Check(next);
                        syncInstallSetting((c) => ({ ...c, bypassWin11Check: next }));
                      }}
                    />
                    <span className="min-w-0">
                      <span className="font-semibold block">Win 11 TPM 2.0 / Secure Boot / 4 GB RAM kontrolünü atla</span>
                      <span className="text-[10px] text-[var(--text-muted)]">Yalnızca Windows 11 kurulumunda geçerlidir; eski PC&apos;lere kurulumu açar.</span>
                    </span>
                  </div>

                  <div
                    role="checkbox"
                    aria-checked={bypassWin11Nro}
                    tabIndex={0}
                    onClick={() => {
                      const next = !bypassWin11Nro;
                      setBypassWin11Nro(next);
                      syncInstallSetting((c) => ({ ...c, bypassWin11Nro: next }));
                    }}
                    className="flex flex-col gap-2 text-xs cursor-pointer rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] hover:border-emerald-500/35 transition p-3 md:col-span-2"
                  >
                    <div className="flex items-center gap-3">
                      <CustomCheckbox
                        checked={bypassWin11Nro}
                        tone="emerald"
                        onChange={(next) => {
                          setBypassWin11Nro(next);
                          syncInstallSetting((c) => ({ ...c, bypassWin11Nro: next }));
                        }}
                      />
                      <span className="min-w-0">
                        <span className="font-semibold block">Win 11 Microsoft hesabı zorunluluğunu atla (Yerel hesap)</span>
                        <span className="text-[10px] text-[var(--text-muted)]">Yalnızca Windows 11 kurulumunda geçerlidir; internet veya Microsoft hesabı girmeden yerel hesap açabilirsiniz.</span>
                      </span>
                    </div>
                    <div className="pl-7 space-y-1 cursor-default" onClick={(e) => e.stopPropagation()}>
                      <label htmlFor="win11-local-account-step2" className="text-[10px] font-semibold text-[var(--text-secondary)] block">
                        Yerel Hesap Adı (Opsiyonel · Önceden Belirle)
                      </label>
                      <input
                        id="win11-local-account-step2"
                        type="text"
                        value={win11LocalAccountName}
                        maxLength={20}
                        onChange={(e) => {
                          const val = e.target.value;
                          setWin11LocalAccountName(val);
                          syncInstallSetting((c) => ({ ...c, win11LocalAccountName: val }));
                        }}
                        placeholder="Örn: Kullanici (boş bırakılırsa kurulumda sorulur)"
                        className="w-full max-w-sm glass-card px-2.5 py-1.5 rounded-lg text-[11px] outline-none focus:border-emerald-500/50"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {(installingVentoy || uninstallingVentoy || launchingVentoy) && ventoyProgress && !ventoyErrorDetail && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono">
                  <span>{ventoyProgress.status}</span>
                  <span>%{ventoyProgress.percent}</span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      ventoyProgress.status.startsWith('Hata:')
                        ? 'bg-rose-500 w-full'
                        : 'bg-gradient-to-r from-cyan-400 via-blue-500 to-emerald-400'
                    }`}
                    style={{ width: `${ventoyProgress.status.startsWith('Hata:') ? 100 : ventoyProgress.percent}%` }}
                  />
                </div>
              </div>
            )}

            {ventoyErrorDetail && (
              <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-200 leading-relaxed">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="font-semibold block mb-0.5">{ventoyError?.preflight ? 'Kurulum başlamadı' : 'Ventoy işlem hatası'}</span>
                  <span className="break-words">
                    {ventoyError?.preflight === 'controlled-access' ? (
                      <><strong>Denetimli klasör erişimi açık.</strong> Bu işlem için yedekli kurulum gerekli. USB değiştirilmedi.<span className="block mt-1 text-[var(--text-secondary)]">{ventoyErrorDetail}</span></>
                    ) : ventoyErrorDetail}
                  </span>
                  {ventoyError?.preflight && (
                    <div className="mt-2 space-y-2 text-[var(--text-primary)]">
                      <div className="flex flex-wrap gap-2 pt-1">
                      <button type="button" disabled={checkingProtection} className="usb-action usb-primary" onClick={async () => {
                        setCheckingProtection(true);
                        try {
                          const status = await window.smp?.usb.protectionStatus().catch(() => 'unverified');
                          if (status === 'not-blocking') {
                            setVentoyError(current => current?.preflight ? null : current);
                            pushToast('Ön kontrolde engel görülmedi. Kurulum başlatılmadı.', 'info');
                          } else if (status === 'controlled-access') {
                            pushToast('Koruma etkin. USB’ye işlem yapılmadı.', 'info');
                          } else {
                            pushToast('Koruma durumu doğrulanamadı.', 'warning');
                          }
                        } finally { setCheckingProtection(false); }
                      }}><RefreshCw size={15} />{checkingProtection ? 'Kontrol ediliyor…' : 'Durumu yeniden kontrol et'}</button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {lastInstallSuccess && !dismissedHints.has(2) && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-amber-700 dark:text-amber-300 font-medium">
                  Ventoy hazır! Şimdi <strong>3. Adım: İşletim Sistemi .ISO</strong>&apos;ya geçin.
                </span>
                <button
                  type="button"
                  onClick={() => dismissHint(2)}
                  className="p-1 rounded-lg hover:bg-amber-500/15 text-amber-600/80 dark:text-amber-300/80 shrink-0"
                  aria-label="Kapat"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {/* Step 3: Unified OS Selector & Direct ISO Download / Multi-USB Copy */}
          <div className="glass-card rounded-2xl p-4 space-y-4">
            <div>
              <div className="text-sm font-semibold flex items-center gap-2">
                <Disc3 className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>3. Adım: İşletim Sistemi Seç &amp; .ISO İndir / USB&apos;ye Kopyala</span>
                {isMinimal && (
                  <InfoHint text="Kurmak istediğiniz işletim sistemini seçin. İndirdiğiniz .ISO dosyasını doğrudan seçili Ventoy USB belleklerine kopyalayabilirsiniz." />
                )}
              </div>
              {!isMinimal && (
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Kurmak istediğiniz işletim sistemini seçin. İndirdiğiniz .ISO dosyasını doğrudan seçili Ventoy USB belleklerine kopyalayabilirsiniz.
                </p>
              )}
            </div>

            {!canWriteIsoToUsb && (
              <div role="status" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 flex items-center gap-2 text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                {busyUsb ? 'USB işlemi tamamlandığında bu bölüm yeniden kontrol edilecek.'
                  : !primaryUsb ? 'Önce 1. adımda Ventoy kurulu bir USB bellek seçin.'
                  : !allSelectedHaveVentoy ? '3. adım için seçili USB belleklerin tamamında Ventoy kurulu olmalı.'
                  : 'Seçili her USB bellekte erişilebilir tek bir veri bölümü gerekli.'}
              </div>
            )}
            <fieldset
              id="usb-iso-options"
              aria-label="ISO indirme ve kopyalama"
              disabled={!canWriteIsoToUsb}
              ref={node => { if (node) node.inert = !canWriteIsoToUsb; }}
              className={`min-w-0 space-y-4 ${canWriteIsoToUsb ? '' : 'opacity-[0.55] pointer-events-none select-none'}`}
            >
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['win11', 'Windows 11'],
                  ['win10', 'Windows 10'],
                  ['win7', 'Windows 7'],
                  ['winxp', 'Windows XP'],
                  ['ubuntu', 'Ubuntu'],
                  ['mint', 'Linux Mint'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => {
                    setOsChoice(id);
                    setSentinelError(null);
                    if (id === 'win11') setIsoWinVer('11');
                    if (id === 'win10') setIsoWinVer('10');
                  }}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
                    osChoice === id
                      ? 'bg-blue-500/20 border-blue-500/45 text-blue-700 dark:text-blue-300'
                      : 'glass-card text-[var(--text-secondary)] hover:border-blue-500/30'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-4 space-y-3">
                <div className="space-y-1">
                  <div className="text-xs font-bold flex items-center gap-2">
                    <span>
                      {osChoice === 'win11'
                        ? 'Windows 11'
                        : osChoice === 'win10'
                          ? 'Windows 10'
                          : OS_DOWNLOAD_META[osChoice].label}
                    </span>
                    {isMinimal && (
                      <InfoHint
                        text={
                          osChoice === 'win11' || osChoice === 'win10'
                            ? 'Doğrudan Archive.org üzerinden Türkçe/İngilizce .ISO indirip seçili Ventoy USB belleğine aktarabilirsiniz.'
                            : OS_DOWNLOAD_META[osChoice].description
                        }
                      />
                    )}
                    {loadingOtherIsos && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />}
                  </div>
                  {!isMinimal && (
                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      {osChoice === 'win11' || osChoice === 'win10'
                        ? 'Doğrudan Archive.org üzerinden Sentinel engeli olmadan Türkçe/İngilizce .ISO indirip seçili Ventoy USB belleğine aktarabilirsiniz. İsterseniz alttan Resmi Microsoft Aracı veya Microsoft sayfasını da kullanabilirsiniz.'
                        : OS_DOWNLOAD_META[osChoice].description}
                    </p>
                  )}
                </div>

                <div className="usb-controls flex flex-wrap items-end justify-start gap-6">
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">Mimari</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'x64', label: preferredIsoFilter === 'x64' ? 'x64 (64-bit) ★' : 'x64 (64-bit)', count: archCounts.x64 },
                          { id: 'x86', label: preferredIsoFilter === 'x86' ? 'x86 (32-bit) ★' : 'x86 (32-bit)', count: archCounts.x86 },
                          { id: 'ARM64', label: preferredIsoFilter === 'ARM64' ? 'ARM64 ★' : 'ARM64', count: archCounts.arm64 },
                          { id: 'all', label: 'Tümü', count: otherIsoOptions.length },
                        ] as const
                      ).map(({ id, label, count }) => {
                        const unavailable = !loadingOtherIsos && otherIsoOptions.length > 0 && id !== 'all' && count === 0;
                        const osTitle =
                          osChoice === 'win11'
                            ? 'Windows 11'
                            : osChoice === 'win10'
                              ? 'Windows 10'
                              : OS_DOWNLOAD_META[osChoice].label;
                        return (
                          <button
                            key={id}
                            type="button"
                            disabled={unavailable}
                            title={unavailable ? `${osTitle} için ${label.replace(' ★', '')} sürümü yok` : undefined}
                            onClick={() => setIsoArchFilter(id)}
                            className={`px-3 py-1 rounded-lg text-[11px] font-semibold border transition ${
                              unavailable
                                ? 'glass-card opacity-35 cursor-not-allowed text-[var(--text-muted)]'
                                : isoArchFilter === id
                                  ? 'bg-indigo-500/20 border-indigo-500/45 text-indigo-700 dark:text-indigo-300'
                                  : 'glass-card text-[var(--text-secondary)] hover:border-indigo-500/30'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="iso-speed-limit" className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                      İndirme Hız Limiti
                    </label>
                    <select
                      id="iso-speed-limit"
                      value={settings.isoSpeedLimitMBps || 0}
                      onChange={(e) => updateSettings({ isoSpeedLimitMBps: Number(e.target.value) || 0 })}
                      className="glass-card px-2.5 py-1 rounded-lg text-[11px] outline-none bg-transparent"
                    >
                      <option value={0} className="bg-[var(--bg-card)] text-[var(--text-primary)]">Sınırsız</option>
                      <option value={2} className="bg-[var(--bg-card)] text-[var(--text-primary)]">2 MB/sn</option>
                      <option value={5} className="bg-[var(--bg-card)] text-[var(--text-primary)]">5 MB/sn</option>
                      <option value={10} className="bg-[var(--bg-card)] text-[var(--text-primary)]">10 MB/sn</option>
                      <option value={25} className="bg-[var(--bg-card)] text-[var(--text-primary)]">25 MB/sn</option>
                      <option value={50} className="bg-[var(--bg-card)] text-[var(--text-primary)]">50 MB/sn</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="other-os-iso-select" className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                    Sürüm / ISO Seçimi
                  </label>
                  <select
                    id="other-os-iso-select"
                    value={selectedOtherIsoId}
                    disabled={loadingOtherIsos || displayedOtherIsos.length === 0}
                    onChange={(e) => setSelectedOtherIsoId(e.target.value)}
                    className="w-full glass-card px-3 py-2 rounded-lg text-xs outline-none bg-transparent disabled:opacity-50"
                  >
                    {displayedOtherIsos.length === 0 ? (
                      <option value="" className="bg-[var(--bg-card)] text-[var(--text-primary)]">
                        {loadingOtherIsos ? 'Sürümler yükleniyor...' : 'Sürüm listesi alınamadı'}
                      </option>
                    ) : (
                      displayedOtherIsos.map((opt) => (
                        <option key={opt.id} value={opt.id} className="bg-[var(--bg-card)] text-[var(--text-primary)]">
                          {opt.label} · {opt.lang} · [{opt.source}]
                        </option>
                      ))
                    )}
                  </select>
                  <p className="text-[10px] text-[var(--text-muted)]">
                    {archFallbackActive
                      ? `Seçili (${isoArchFilter}) mimaride kayıt bulunamadı; tüm mevcut sürümler gösteriliyor. `
                      : ''}
                    En güncel sürüm öncelikli (aynı sürümde Türkçe üstte) · 16 paralel bağlantı + Duraklat/Devam Et.
                  </p>
                </div>

                <div className="space-y-2">
                  <div
                    role="checkbox"
                    aria-checked={effectiveDirectToUsb}
                    aria-disabled={!canWriteIsoToUsb}
                    tabIndex={canWriteIsoToUsb ? 0 : -1}
                    onClick={() => {
                      if (canWriteIsoToUsb) setDirectToUsb(!directToUsb);
                    }}
                    className={`flex items-center gap-2.5 text-xs select-none ${
                      canWriteIsoToUsb ? 'cursor-pointer' : 'opacity-55 cursor-not-allowed'
                    }`}
                  >
                    <CustomCheckbox
                      checked={effectiveDirectToUsb}
                      disabled={!canWriteIsoToUsb}
                      tone="cyan"
                      onChange={(v) => {
                        if (canWriteIsoToUsb) setDirectToUsb(v);
                      }}
                    />
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span>Doğrudan seçili USB belleğe indir</span>
                      {canWriteIsoToUsb ? (
                        <>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-300">
                            Önerilen
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            ({selectedUsbLetters[0]} · İndirilenler&apos;de yer kaplamaz, tekrar kopyalama yapmaz)
                          </span>
                        </>
                      ) : null}
                    </span>
                  </div>

                  {!effectiveDirectToUsb && (
                    <div className="rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold text-[var(--text-secondary)]">İndirme Konumu: </span>
                        <span className="font-mono text-[var(--text-muted)] break-all">
                          {customIsoDir || 'İndirilenler (Varsayılan)'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            const pickedDir = await window.smp?.system?.selectFolder?.();
                            if (pickedDir) setCustomIsoDir(pickedDir);
                          }}
                          className="glass-card px-2.5 py-1 rounded-lg text-[11px] font-semibold hover:border-cyan-500/40"
                        >
                          Klasör Seç
                        </button>
                        {customIsoDir && (
                          <button
                            type="button"
                            onClick={() => setCustomIsoDir('')}
                            className="glass-card px-2.5 py-1 rounded-lg text-[11px] text-[var(--text-muted)] hover:border-white/30"
                          >
                            İndirilenler&apos;e Dön
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {canWriteIsoToUsb && !effectiveDirectToUsb && (
                    <div
                      role="checkbox"
                      aria-checked={autoCopyToUsb}
                      tabIndex={0}
                      onClick={() => setAutoCopyToUsb(!autoCopyToUsb)}
                      className="flex items-center gap-2.5 text-xs cursor-pointer select-none pl-7"
                    >
                      <CustomCheckbox checked={autoCopyToUsb} tone="emerald" onChange={setAutoCopyToUsb} />
                      <span>İndirdikten sonra seçili Ventoy USB belleklerine otomatik kopyala</span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
                  <button
                    data-sel-btn=""
                    onClick={() => void handleDownloadOtherIso(false)}
                    disabled={downloadingOs || copyingIso || loadingOtherIsos || otherIsoOptions.length === 0}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-glow disabled:opacity-50 transition"
                  >
                    {downloadingOs ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    Doğrudan .ISO İndir
                  </button>

                  {osChoice === 'win11' || osChoice === 'win10' ? (
                    <>
                      <button
                        onClick={handleDownloadMsTool}
                        disabled={downloadingMsTool}
                        className="glass-card px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {downloadingMsTool ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                        Resmi Microsoft Aracı ile İndir
                      </button>
                      <button
                        onClick={() => window.smp?.usb.openOsPage(isoWinVer === '10' ? 'win10' : 'win11')}
                        className="glass-card px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-blue-500/40"
                      >
                        Resmi Microsoft Sayfasından İndir <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => window.smp?.system.openExternal('https://uupdump.net/')}
                        title="Microsoft Update paketlerinden eski Windows 11 (23H2 / 24H2) ISO dosyalarını güvenle oluşturur"
                        className="glass-card px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-blue-500/40 text-blue-500 dark:text-blue-300"
                      >
                        Eski Sürümler (UUP dump) <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => {
                        const meta = OS_DOWNLOAD_META[osChoice];
                        if (meta.openViaUsb) window.smp?.usb.openOsPage(meta.openViaUsb);
                        else window.smp?.system.openExternal(meta.url);
                      }}
                      className="glass-card px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-blue-500/40"
                    >
                      Resmi / Arşiv Sayfasını Tarayıcıda Aç <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Bilgisayarınızda hazır .ISO dosyası varsa</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  İnternetten tekrar indirmeden bilgisayarınızdaki mevcut bir .ISO dosyasını seçili USB belleklere kopyalayın.
                </p>
              </div>
              <button
                data-sel-btn=""
                onClick={handleCopyIso}
                disabled={!canWriteIsoToUsb || copyingIso || downloadingOs}
                title={!canWriteIsoToUsb ? "Önce 2. Adım'dan Ventoy kurun" : undefined}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 shrink-0 transition"
              >
                <Download className="w-3.5 h-3.5" />
                Hazır .ISO Seç &amp; USB&apos;ye Kopyala
              </button>
            </div>

            </fieldset>

            {isoProgress && (() => {
              const isUsbWrite = isoProgress.phase === 'usb-write';
              const isDirectDrive =
                !isUsbWrite && Boolean(isoProgress.targetLabel && /^[A-Z]:$/i.test(isoProgress.targetLabel));
              return (
              <div
                className={`rounded-xl border p-3.5 space-y-2.5 ${
                  isoProgress.status === 'cancelled'
                    ? 'border-amber-500/40 bg-amber-500/[0.06]'
                    : isoProgress.status === 'paused'
                      ? 'border-blue-500/40 bg-blue-500/[0.06]'
                      : isoProgress.status === 'error'
                        ? 'border-rose-500/40 bg-rose-500/[0.06]'
                        : isoProgress.status === 'done'
                          ? 'border-emerald-500/40 bg-emerald-500/[0.06]'
                          : isUsbWrite
                            ? 'border-violet-500/45 bg-violet-500/[0.08]'
                            : 'border-cyan-500/30 bg-cyan-500/[0.04]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  {isUsbWrite ? (
                    <>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" />
                        1. Aşama · İndirme Tamamlandı
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-violet-500/20 border border-violet-500/45 text-violet-300">
                        <Usb className="w-3 h-3" />
                        2. Aşama · USB Belleğe Yazılıyor {isoProgress.targetLabel ? `(${isoProgress.targetLabel})` : ''}
                      </span>
                    </>
                  ) : isDirectDrive ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-500/45 text-cyan-300">
                      <Usb className="w-3 h-3" />
                      Doğrudan USB Belleğe İndiriliyor ({isoProgress.targetLabel})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-500/20 border border-blue-500/40 text-blue-300">
                      <Download className="w-3 h-3" />
                      1. Aşama · İnternetten İndiriliyor
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="truncate font-semibold max-w-[50%]">
                    {isoProgress.fileName}
                    {isoProgress.status === 'paused' && (
                      <span className="ml-2 text-blue-400 font-sans font-semibold">· Duraklatıldı</span>
                    )}
                    {isoProgress.status === 'cancelled' && (
                      <span className="ml-2 text-amber-400 font-sans font-semibold">· İptal edildi</span>
                    )}
                    {isoProgress.status === 'done' && (
                      <span className="ml-2 text-emerald-400 font-sans font-semibold">· Tamamlandı</span>
                    )}
                  </span>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="text-[var(--text-secondary)]">
                      %{isoProgress.percent} ({formatBytes(isoProgress.copiedBytes)}
                      {isoProgress.totalBytes > 0 ? ` / ${formatBytes(isoProgress.totalBytes)}` : ''})
                    </span>

                    {isoProgress.status === 'copying' && (isoProgress.speedBytesPerSec ?? 0) > 0 && (
                      <span className={`${isUsbWrite ? 'text-violet-300' : 'text-cyan-400'} font-semibold`}>
                        {formatBytes(isoProgress.speedBytesPerSec || 0)}/sn
                      </span>
                    )}

                    {(isoProgress.elapsedSeconds ?? 0) >= 0 && isoProgress.elapsedSeconds !== undefined && (
                      <span className="text-[var(--text-muted)]">
                        Geçen: {formatDuration(isoProgress.elapsedSeconds)}
                      </span>
                    )}

                    {isoProgress.status === 'copying' &&
                      isoProgress.etaSeconds !== undefined &&
                      isoProgress.etaSeconds > 0 && (
                        <span className="text-emerald-400">
                          Kalan: ~{formatDuration(isoProgress.etaSeconds)}
                        </span>
                      )}

                    {isoProgress.status === 'copying' ? (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            await window.smp?.usb?.pauseIsoDownload();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-sans font-semibold flex items-center gap-1 transition"
                        >
                          <Pause className="w-2.5 h-2.5 fill-current" />
                          Duraklat
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            activeDownloadOptRef.current = null;
                            await window.smp?.usb?.cancelIsoDownload();
                            pushToast(isUsbWrite ? 'Yazma iptal ediliyor...' : 'İndirme iptal ediliyor...', 'info');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white text-[10px] font-sans font-semibold flex items-center gap-1 transition"
                        >
                          <Square className="w-2.5 h-2.5 fill-current" />
                          İptal
                        </button>
                      </>
                    ) : isoProgress.status === 'paused' ? (
                      <>
                        <button
                          type="button"
                          disabled={!canWriteIsoToUsb}
                          onClick={() => {
                            if (isUsbWrite) {
                              void window.smp?.usb?.resumeIsoCopy?.();
                            } else {
                              void handleDownloadOtherIso(true);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-sans font-semibold flex items-center gap-1 transition"
                        >
                          <Play className="w-2.5 h-2.5 fill-current" />
                          Devam Et
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            activeDownloadOptRef.current = null;
                            await window.smp?.usb?.cancelIsoDownload();
                            setIsoProgress(null);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white text-[10px] font-sans font-semibold flex items-center gap-1 transition"
                        >
                          <X className="w-3 h-3" />
                          İptal
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsoProgress(null)}
                        title="Kapat"
                        className="p-1 rounded-lg hover:bg-white/10 text-[var(--text-muted)] hover:text-white transition"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      isoProgress.status === 'cancelled'
                        ? 'bg-amber-500'
                        : isoProgress.status === 'paused'
                          ? 'bg-blue-500'
                          : isoProgress.status === 'error'
                            ? 'bg-rose-500'
                            : isUsbWrite
                              ? 'bg-gradient-to-r from-violet-400 to-fuchsia-500'
                              : 'bg-gradient-to-r from-emerald-400 to-cyan-500'
                    }`}
                    style={{
                      width: `${isoProgress.status === 'error' || isoProgress.status === 'cancelled' ? 100 : isoProgress.percent}%`,
                    }}
                  />
                </div>
              </div>
              );
            })()}
            {canWriteIsoToUsb && isoProgress?.status === 'done' && !dismissedHints.has(3) && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-amber-700 dark:text-amber-300 font-medium">
                  ISO tamamlandı! İsterseniz alttaki <strong>4. Adım</strong>&apos;dan tema, görünen isim ve Windows 11 ayarlarını değiştirebilirsiniz.
                </span>
                <button
                  type="button"
                  onClick={() => dismissHint(3)}
                  className="p-1 rounded-lg hover:bg-amber-500/15 text-amber-600/80 dark:text-amber-300/80 shrink-0"
                  aria-label="Kapat"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {/* Step 4: Visual Ventoy Theme & Config (ventoy.json) Editor */}
          <div className="glass-card rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-sm font-semibold flex items-center gap-2">
                  <Palette className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>4. Adım (Opsiyonel): Ventoy Tema &amp; Menü Ayarları</span>
                  {isMinimal && (
                    <InfoHint text="USB belleği sıfırlamadan Ventoy açılış menüsünün dilini, arka plan görselini, başlığını, çözünürlüğünü ve Windows 11 bypass ayarlarını düzenleyin." />
                  )}
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-500/30 text-violet-700 dark:text-violet-300">
                    ventoy.json
                  </span>
                </div>
                {!isMinimal && (
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    USB belleği sıfırlamadan Ventoy açılış menüsünün dilini, arka plan görselini, başlığını, çözünürlüğünü ve Windows 11 bypass ayarlarını görsel olarak düzenleyin.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!targetKey || savingVentoyCfg || saveState === 'loading'}
                  onClick={() => void loadVentoyCfg()}
                  className="usb-tool glass-card px-3 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 hover:border-violet-500/40 disabled:opacity-45"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Mevcut Ayarları Oku
                </button>
                <button
                  type="button"
                  disabled={!allSelectedHaveVentoy}
                  onClick={async () => {
                    const firstLetter = usbDrives
                      .filter((d) => selectedDisks.has(d.diskNumber))
                      .flatMap((d) => d.driveLetters)[0];
                    if (!firstLetter || !window.smp?.usb?.openVentoyJson) return;
                    const ok = await window.smp.usb.openVentoyJson(firstLetter);
                    if (!ok) pushToast('ventoy.json henüz yok', 'info', 'Tema veya menü ayarını değiştirdiğinizde dosya otomatik oluşturulur.');
                  }}
                  className="usb-tool glass-card px-3 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 hover:border-violet-500/40 disabled:opacity-45"
                >
                  <FileText className="w-3.5 h-3.5" />
                  ventoy.json&apos;ı Aç
                </button>
              </div>
            </div>

            {!allSelectedHaveVentoy && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 flex items-center gap-2 text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>Bu bölüm yalnızca Ventoy kurulu USB belleklerde çalışır — önce 2. Adım&apos;dan Ventoy kurun.</span>
              </div>
            )}

            {allSelectedHaveVentoy && !canEdit && (
              <p role="status" className="text-xs text-[var(--text-secondary)]">
                {!targetKey ? 'USB hazır olduğunda düzenleyici açılır.' : saveState === 'unreadable' ? 'Ayarlar okunamadı. Mevcut Ayarları Oku ile tekrar deneyin.' : 'USB ayarları okunuyor…'}
              </p>
            )}
            <fieldset disabled={!canEdit} className={`min-w-0 space-y-4 ${!canEdit ? 'opacity-[0.55] pointer-events-none select-none' : ''}`}>
              {(() => {
                const DEFAULT_COLORS = {
                  bgColor: '#18181b',
                  titleColor: '#fafafa',
                  accentColor: '#38bdf8',
                  itemColor: '#a1a1aa',
                  selectedItemColor: '#ffffff',
                };
                const THEME_PRESETS: Array<{
                  id: string;
                  label: string;
                  colors: typeof DEFAULT_COLORS;
                }> = [
                  { id: 'batteryhub', label: 'Varsayılan (Koyu Gri)', colors: DEFAULT_COLORS },
                  {
                    id: 'noir',
                    label: 'Koyu Siyah',
                    colors: {
                      bgColor: '#0f1012',
                      titleColor: '#fafafa',
                      accentColor: '#d4d4d8',
                      itemColor: '#a1a1aa',
                      selectedItemColor: '#ffffff',
                    },
                  },
                  {
                    id: 'mint',
                    label: 'Yeşil Vurgu',
                    colors: {
                      bgColor: '#18181b',
                      titleColor: '#fafafa',
                      accentColor: '#34d399',
                      itemColor: '#a1a1aa',
                      selectedItemColor: '#ffffff',
                    },
                  },
                  {
                    id: 'amber',
                    label: 'Sıcak Kehribar',
                    colors: {
                      bgColor: '#18181b',
                      titleColor: '#fafafa',
                      accentColor: '#f5c451',
                      itemColor: '#a1a1aa',
                      selectedItemColor: '#ffffff',
                    },
                  },
                  {
                    id: 'cream',
                    label: 'Açık Tema',
                    colors: {
                      bgColor: '#f4f3ef',
                      titleColor: '#18181b',
                      accentColor: '#0284c7',
                      itemColor: '#52525b',
                      selectedItemColor: '#18181b',
                    },
                  },
                ];
                const BG_SWATCHES = ['#0f1012', '#18181b', '#1f1f23', '#27272d', '#141c19', '#1f181a', '#171c26', '#f4f3ef'];
                const FG_SWATCHES = ['#f27474', '#f59e42', '#f5c451', '#34d399', '#38bdf8', '#a1a1aa', '#d4d4d8', '#fafafa'];
                const COLOR_ROWS: Array<{
                  key: keyof typeof DEFAULT_COLORS;
                  label: string;
                  swatches: string[];
                }> = [
                  { key: 'bgColor', label: 'Arka Plan Rengi', swatches: BG_SWATCHES },
                  { key: 'titleColor', label: 'Başlık Rengi', swatches: FG_SWATCHES },
                  { key: 'accentColor', label: 'Vurgu / Alt Yazı', swatches: FG_SWATCHES },
                  { key: 'itemColor', label: 'Menü Yazı Rengi', swatches: FG_SWATCHES },
                  { key: 'selectedItemColor', label: 'Seçili Satır', swatches: FG_SWATCHES },
                ];
                const bgFileName = ventoyCfg.backgroundImagePath
                  ? ventoyCfg.backgroundImagePath.split(/[\\/]/).pop() || ventoyCfg.backgroundImagePath
                  : '';
                const isLightPreview =
                  ventoyCfg.bgColor.toLowerCase() === '#f3efe6' ||
                  ventoyCfg.bgColor.toLowerCase() === '#ffffff' ||
                  ventoyCfg.bgColor.toLowerCase() === '#f9f6ef';
                const rowBtnBase =
                  'px-3 py-1.5 rounded-lg text-[11px] font-semibold border border-[var(--border-strong)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] transition shrink-0 disabled:opacity-40';

                return (
                  <>
                    {/* Quick Theme Presets */}
                    <div className="flex flex-wrap items-center gap-2">
                      {THEME_PRESETS.map((preset) => {
                        const isMatch =
                          ventoyCfg.bgColor.toLowerCase() === preset.colors.bgColor.toLowerCase() &&
                          ventoyCfg.accentColor.toLowerCase() === preset.colors.accentColor.toLowerCase() &&
                          ventoyCfg.titleColor.toLowerCase() === preset.colors.titleColor.toLowerCase();
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => editVentoyCfg((c) => ({ ...c, ...preset.colors }))}
                            data-sel-active={isMatch ? '1' : '0'}
                            aria-pressed={isMatch}
                            className={`shrink-0 whitespace-nowrap justify-center px-4 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 transition ${preset.id === 'batteryhub' ? 'min-w-[184px]' : ''} ${
                              isMatch
                                ? 'bg-[var(--sel-bg)] border-[var(--sel-border)] text-[var(--sel-fg)]'
                                : 'bg-[var(--bg-inset)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            <span className="flex items-center -space-x-1 shrink-0">
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-white/20"
                                style={{ backgroundColor: preset.colors.bgColor }}
                              />
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-white/20"
                                style={{ backgroundColor: preset.colors.accentColor }}
                              />
                            </span>
                            <span>{preset.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* BatteryHub-style Grouped Appearance & Color Rows */}
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] divide-y divide-[var(--border-subtle)] overflow-hidden">
                      {/* Title row */}
                      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs font-medium text-[var(--text-primary)] shrink-0">Menü Başlığı</span>
                        <div className="flex items-center gap-2 flex-1 max-w-md justify-end">
                          <input
                            type="text"
                            value={ventoyCfg.menuTitle}
                            onChange={(e) => editVentoyCfg((c) => ({ ...c, menuTitle: e.target.value }))}
                            placeholder="System Manager Pro Boot"
                            className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg text-xs outline-none"
                          />
                          <button
                            type="button"
                            disabled={ventoyCfg.menuTitle === 'System Manager Pro Boot'}
                            onClick={() => editVentoyCfg((c) => ({ ...c, menuTitle: 'System Manager Pro Boot' }))}
                            className={rowBtnBase}
                          >
                            Sıfırla
                          </button>
                        </div>
                      </div>

                      {/* Subtitle row */}
                      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs font-medium text-[var(--text-primary)] shrink-0">Alt Başlık</span>
                        <div className="flex items-center gap-2 flex-1 max-w-md justify-end">
                          <input
                            type="text"
                            value={ventoyCfg.subtitleText}
                            onChange={(e) => editVentoyCfg((c) => ({ ...c, subtitleText: e.target.value }))}
                            placeholder="Multi-Boot Kurulum Menüsü"
                            className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg text-xs outline-none"
                          />
                          <button
                            type="button"
                            disabled={ventoyCfg.subtitleText === 'Multi-Boot Kurulum Menüsü'}
                            onClick={() => editVentoyCfg((c) => ({ ...c, subtitleText: 'Multi-Boot Kurulum Menüsü' }))}
                            className={rowBtnBase}
                          >
                            Sıfırla
                          </button>
                        </div>
                      </div>

                      {/* Background image row */}
                      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-medium text-[var(--text-primary)] shrink-0">Arka Plan Görseli</span>
                          {bgFileName && (
                            <span
                              className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)] truncate max-w-[180px]"
                              title={ventoyCfg.backgroundImagePath}
                            >
                              {bgFileName}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              const img = await window.smp?.usb?.pickImage?.();
                              if (img) editVentoyCfg((c) => ({ ...c, backgroundImagePath: img }));
                            }}
                            className={rowBtnBase}
                          >
                            Özel görsel...
                          </button>
                          <button
                            type="button"
                            disabled={!ventoyCfg.backgroundImagePath}
                            onClick={() => editVentoyCfg((c) => ({ ...c, backgroundImagePath: '' }))}
                            className={rowBtnBase}
                          >
                            Varsayılanı kullan
                          </button>
                        </div>
                      </div>

                      {/* 5 BatteryHub-style Color Swatch Rows */}
                      {COLOR_ROWS.map(({ key, label, swatches }) => {
                        const current = (ventoyCfg[key] || DEFAULT_COLORS[key]).toLowerCase();
                        const isAuto = current === DEFAULT_COLORS[key].toLowerCase();
                        return (
                          <div key={key} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                            <span className="text-xs font-medium text-[var(--text-primary)] shrink-0">{label}</span>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                data-auto-btn=""
                                data-auto-active={isAuto ? '1' : '0'}
                                onClick={() => editVentoyCfg((c) => ({ ...c, [key]: DEFAULT_COLORS[key] }))}
                                className="px-3.5 py-1 rounded-lg text-[11px] font-semibold border transition shrink-0"
                              >
                                Otomatik
                              </button>
                              <div className="flex items-center gap-1.5">
                                {swatches.map((hex) => {
                                  const selectedDot = current === hex.toLowerCase();
                                  return (
                                    <button
                                      key={hex}
                                      type="button"
                                      data-color-swatch=""
                                      title={hex.toUpperCase()}
                                      aria-label={`${label}: ${hex}`}
                                      onClick={() => editVentoyCfg((c) => ({ ...c, [key]: hex }))}
                                      style={{ backgroundColor: hex }}
                                      className={`w-6 h-6 rounded-full shrink-0 border transition-transform hover:scale-110 ${
                                        selectedDot
                                          ? 'ring-2 ring-offset-2 ring-offset-[var(--bg-inset)] ring-[var(--sel-solid)] border-white/50'
                                          : 'border-white/20'
                                      }`}
                                    />
                                  );
                                })}
                              </div>
                              <label
                                title="Özel renk seç"
                                className="relative h-7 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] text-xs font-semibold flex items-center justify-center cursor-pointer transition shrink-0"
                              >
                                <span>...</span>
                                <input
                                  type="color"
                                  value={ventoyCfg[key] || DEFAULT_COLORS[key]}
                                  onChange={(e) => editVentoyCfg((c) => ({ ...c, [key]: e.target.value }))}
                                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                                />
                              </label>
                            </div>
                          </div>
                        );
                      })}

                      {/* Compact Display / Language / Resolution / Timeout Row */}
                      <div className="usb-controls px-4 py-2.5 grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="space-y-1">
                          <label className="text-[10.5px] font-medium text-[var(--text-secondary)] block">Menü Dili</label>
                          <select
                            value={ventoyCfg.menuLanguage}
                            onChange={(e) =>
                              editVentoyCfg((c) => ({ ...c, menuLanguage: e.target.value === 'en_US' ? 'en_US' : 'tr_TR' }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                          >
                            <option value="tr_TR">Türkçe (tr_TR)</option>
                            <option value="en_US">English (en_US)</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10.5px] font-medium text-[var(--text-secondary)] block">Çözünürlük</label>
                          <select
                            value={ventoyCfg.gfxMode}
                            onChange={(e) =>
                              editVentoyCfg((c) => ({ ...c, gfxMode: e.target.value as VentoyConfigOptions['gfxMode'] }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                          >
                            <option value="1920x1080">1920×1080 (Full HD)</option>
                            <option value="1280x720">1280×720 (HD)</option>
                            <option value="1024x768">1024×768 (Klasik)</option>
                            <option value="max">Maksimum (Otomatik)</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10.5px] font-medium text-[var(--text-secondary)] block">Görüntü Modu</label>
                          <select
                            value={ventoyCfg.displayMode}
                            onChange={(e) =>
                              editVentoyCfg((c) => ({ ...c, displayMode: e.target.value === 'CLI' ? 'CLI' : 'GUI' }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                          >
                            <option value="GUI">GUI (Grafik Tema)</option>
                            <option value="CLI">CLI (Sade Metin)</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10.5px] font-medium text-[var(--text-secondary)] block">Zaman Aşımı (sn)</label>
                          <input
                            type="number"
                            min={0}
                            max={300}
                            value={ventoyCfg.menuTimeoutSec}
                            onChange={(e) => editVentoyCfg((c) => ({ ...c, menuTimeoutSec: Math.max(0, Number(e.target.value) || 0) }))}
                            className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none border border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-primary)]"
                            placeholder="0 = Kapalı"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Framed Live Ventoy Boot Screen Preview */}
                    <div
                      className="rounded-xl border border-[var(--border-strong)] overflow-hidden transition-colors"
                      style={{ backgroundColor: ventoyCfg.bgColor || '#18181b' }}
                    >
                      <div
                        className="px-4 py-2 flex items-center justify-between text-[10px] font-mono border-b"
                        style={{
                          borderColor: isLightPreview ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)',
                          backgroundColor: isLightPreview ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.03)',
                          color: ventoyCfg.itemColor,
                        }}
                      >
                        <span className="tracking-wider uppercase font-semibold opacity-80">
                          VENTOY · {ventoyCfg.displayMode} · {ventoyCfg.gfxMode}
                        </span>
                        <div className="flex items-center gap-2 opacity-75">
                          {bgFileName && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/20">
                              <ImageIcon className="w-2.5 h-2.5" />
                              <span className="truncate max-w-[120px]">{bgFileName}</span>
                            </span>
                          )}
                          <span>{ventoyCfg.menuLanguage === 'tr_TR' ? 'tr_TR' : 'en_US'}</span>
                        </div>
                      </div>

                      <div className="px-5 py-5 space-y-4">
                        <div className="text-center space-y-1">
                          <div className="text-base font-bold tracking-tight" style={{ color: ventoyCfg.titleColor }}>
                            {ventoyCfg.menuTitle || 'System Manager Pro Boot'}
                          </div>
                          {ventoyCfg.subtitleText && (
                            <div className="text-[11px] font-medium opacity-90" style={{ color: ventoyCfg.accentColor }}>
                              {ventoyCfg.subtitleText}
                            </div>
                          )}
                        </div>

                        <div
                          className="max-w-lg mx-auto rounded-lg border overflow-hidden divide-y font-mono text-[11px]"
                          style={{
                            borderColor: isLightPreview ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.08)',
                            backgroundColor: isLightPreview ? 'rgba(0,0,0,0.025)' : 'rgba(0,0,0,0.22)',
                          }}
                        >
                          {(usbIsoFiles.length > 0 ? usbIsoFiles.slice(0, 3) : ['/Windows11_26H2_TR.iso', '/Ubuntu_24.04.iso']).map((img, idx) => {
                            const found = ventoyCfg.menuAliases.find((a) => a.image === img);
                            const display = found?.alias?.trim() || img.split('/').pop() || img;
                            return (
                              <div
                                key={img}
                                className={`px-3.5 py-2 flex items-center gap-2 ${idx === 0 ? 'font-bold' : 'opacity-85'}`}
                                style={{
                                  color: idx === 0 ? ventoyCfg.selectedItemColor : ventoyCfg.itemColor,
                                  backgroundColor:
                                    idx === 0
                                      ? isLightPreview
                                        ? 'rgba(0,0,0,0.07)'
                                        : 'rgba(255,255,255,0.08)'
                                      : 'transparent',
                                  borderLeft:
                                    idx === 0
                                      ? `3px solid ${ventoyCfg.accentColor}`
                                      : '3px solid transparent',
                                }}
                              >
                                <span className="truncate">{display}</span>
                              </div>
                            );
                          })}
                        </div>

                        <div className="text-center text-[10px] font-mono opacity-80" style={{ color: ventoyCfg.accentColor }}>
                          {ventoyCfg.menuLanguage === 'tr_TR'
                            ? 'F1: Yardım  ·  F2: Gözat  ·  F4: Yerel Önyükleme  ·  F6: Ekstra Menü'
                            : 'F1: Help  ·  F2: Browse  ·  F4: Localboot  ·  F6: ExMenu'}
                        </div>
                      </div>
                    </div>
                  </>
                );
              })()}

            {/* ISO Display Name (menu_alias) Editor */}
            <div className="rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold">ISO Görünen Adları (menu_alias)</div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    Dosya adını bozmadan Ventoy menüsünde görünecek sade ismi belirleyin.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!allSelectedHaveVentoy}
                  onClick={() => {
                    const firstLetter = usbDrives
                      .filter((d) => selectedDisks.has(d.diskNumber))
                      .flatMap((d) => d.driveLetters)[0];
                    if (firstLetter) void loadUsbIsos(firstLetter);
                  }}
                  className="usb-tool glass-card px-2.5 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 disabled:opacity-45"
                >
                  <RefreshCw className="w-3 h-3" /> ISO&apos;ları Yenile
                </button>
              </div>
              {usbIsoFiles.length === 0 ? (
                <div className="text-[10px] text-[var(--text-muted)] italic">
                  Seçili USB bellekte henüz .ISO dosyası bulunamadı veya USB seçili değil.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {usbIsoFiles.map((img) => {
                    const currentAlias = ventoyCfg.menuAliases.find((a) => a.image === img)?.alias || '';
                    return (
                      <div key={img} className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <span className="text-[10px] font-mono text-[var(--text-muted)] sm:w-56 truncate" title={img}>
                          {img}
                        </span>
                        <input
                          type="text"
                          value={currentAlias}
                          onChange={(e) => {
                            const val = e.target.value;
                            editVentoyCfg((c) => {
                              const rest = c.menuAliases.filter((a) => a.image !== img);
                              return {
                                ...c,
                                menuAliases: val.trim() ? [...rest, { image: img, alias: val }] : rest,
                              };
                            });
                          }}
                          placeholder="Örn: Windows 11 26H2 Türkçe"
                          className="flex-1 glass-card px-2.5 py-1 rounded-lg text-xs outline-none"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <div
                role="checkbox"
                aria-checked={ventoyCfg.bypassWin11Check}
                tabIndex={0}
                onClick={() => {
                  const next = !ventoyCfg.bypassWin11Check;
                  setBypassWin11Check(next);
                  editVentoyCfg((c) => ({ ...c, bypassWin11Check: next }));
                }}
                className="flex items-center gap-3 text-xs cursor-pointer rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] hover:border-[var(--sel-border)] p-3"
              >
                <CustomCheckbox
                  checked={ventoyCfg.bypassWin11Check}
                  tone="cyan"
                  onChange={(v) => {
                    setBypassWin11Check(v);
                    editVentoyCfg((c) => ({ ...c, bypassWin11Check: v }));
                  }}
                />
                <span className="min-w-0">
                  <span className="font-semibold block">Win 11 TPM / RAM Bypass</span>
                  <span className="text-[10px] text-[var(--text-muted)]">Donanım kontrolünü kapatır.</span>
                </span>
              </div>

              <div
                role="checkbox"
                aria-checked={ventoyCfg.bypassWin11Nro}
                tabIndex={0}
                onClick={() => {
                  const next = !ventoyCfg.bypassWin11Nro;
                  setBypassWin11Nro(next);
                  editVentoyCfg((c) => ({ ...c, bypassWin11Nro: next }));
                }}
                className="flex flex-col gap-2 text-xs cursor-pointer rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] hover:border-[var(--sel-border)] p-3"
              >
                <div className="flex items-center gap-3">
                  <CustomCheckbox
                    checked={ventoyCfg.bypassWin11Nro}
                    tone="cyan"
                    onChange={(v) => {
                      setBypassWin11Nro(v);
                      editVentoyCfg((c) => ({ ...c, bypassWin11Nro: v }));
                    }}
                  />
                  <span className="min-w-0">
                    <span className="font-semibold block">Yerel Hesap (MS Hesabı Atla)</span>
                    <span className="text-[10px] text-[var(--text-muted)]">İnternetsiz kurulum sağlar.</span>
                  </span>
                </div>
                <div className="pl-7 cursor-default" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="text"
                    value={ventoyCfg.win11LocalAccountName || ''}
                    maxLength={20}
                    onChange={(e) => {
                      const val = e.target.value;
                      setWin11LocalAccountName(val);
                      editVentoyCfg((c) => ({ ...c, win11LocalAccountName: val }));
                    }}
                    placeholder="Yerel hesap adı (opsiyonel)"
                    className="w-full glass-card px-2 py-1 rounded-lg text-[11px] outline-none focus:border-[var(--sel-border)]"
                  />
                </div>
              </div>

              <div
                role="checkbox"
                aria-checked={ventoyCfg.secondaryBootMenu}
                tabIndex={0}
                onClick={() => editVentoyCfg((c) => ({ ...c, secondaryBootMenu: !c.secondaryBootMenu }))}
                className="flex items-center gap-3 text-xs cursor-pointer rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] hover:border-[var(--sel-border)] p-3"
              >
                <CustomCheckbox
                  checked={ventoyCfg.secondaryBootMenu}
                  tone="cyan"
                  onChange={(v) => editVentoyCfg((c) => ({ ...c, secondaryBootMenu: v }))}
                />
                <span className="min-w-0">
                  <span className="font-semibold block">İkincil Boot Menüsü</span>
                  <span className="text-[10px] text-[var(--text-muted)]">Normal / Wimboot seçimini gösterir.</span>
                </span>
              </div>
            </div>

            </fieldset>
            {canEdit && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span role="status" aria-live="polite" className="flex items-center gap-2">
                  {savingVentoyCfg && <Loader2 className="w-4 h-4 animate-spin" />}
                  {savingVentoyCfg ? 'Kaydediliyor…' : saveState === 'saved' ? 'Otomatik kaydedildi · ' + selectedUsbLetters.join(', ') :
                    saveState === 'error' ? 'Kaydedilemedi · ' + saveError :
                    'Değişiklikler seçili USB belleklere otomatik kaydedilir · ' + selectedUsbLetters.join(', ')}
                </span>
                {saveState === 'error' && <button type="button" className="usb-action" onClick={() => editVentoyCfg(c => c, true)}>Tekrar dene</button>}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: LOCKHUNTER */}
      {tab === 'lock' && (
        <div className="glass-card rounded-2xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4 text-[var(--text-secondary)]" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold flex items-center gap-1.5">
                  <span>Kilitli Dosya Çözücü</span>
                  <InfoHint text="«Bu dosya başka bir program tarafından kullanılıyor» hatası veren dosyayı hangi sürecin kilitlediğini bulun ve güvenle kilidini açın." />
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                  {lockedFile ? lockedFile : 'Silinemeyen veya kilitli kalan dosya seçin'}
                </div>
              </div>
            </div>
            <button
              type="button"
              data-sel-btn=""
              onClick={handlePickLockedFile}
              disabled={scanningLock}
              className="px-3.5 py-2 rounded-xl bg-[var(--sel-solid)] hover:bg-[var(--sel-solid-hover)] border border-[var(--sel-border)] text-[var(--sel-solid-fg)] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition shrink-0"
            >
              {scanningLock ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Dosya Seç &amp; Kilidi Tara
            </button>
          </div>

          {!lockedFile && lockers.length === 0 && (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-inset)] px-4 py-6 text-center text-xs text-[var(--text-muted)]">
              <Lock className="w-6 h-6 mx-auto mb-2 opacity-35" />
              Kilitli dosyayı taramak için yukarıdan <strong className="text-[var(--text-secondary)]">Dosya Seç &amp; Kilidi Tara</strong> butonuna tıklayın.
            </div>
          )}

          {lockedFile && (
            <div className="rounded-xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] px-3.5 py-2.5 flex items-center justify-between gap-3">
              <span className="text-xs font-mono text-[var(--text-primary)] truncate">{lockedFile}</span>
              <button
                type="button"
                onClick={async () => {
                  const res = await window.smp?.cleaner.trashFile(lockedFile);
                  if (res?.success) {
                    pushToast('Geri Dönüşüm Kutusuna taşındı', 'success');
                    setLockedFile('');
                    setLockers([]);
                  } else {
                    pushToast('Silinemedi', 'warning', res?.error);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-[var(--btn-danger-bg)] hover:bg-[var(--btn-danger-hover)] border border-[var(--btn-danger-border)] text-[var(--btn-danger-fg)] text-xs font-semibold flex items-center gap-1.5 shrink-0 transition"
              >
                <Trash2 className="w-3.5 h-3.5" /> Çöpe Taşı
              </button>
            </div>
          )}

          {lockers.length > 0 && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] divide-y divide-[var(--border-subtle)] overflow-hidden">
              {lockers.map((l) => (
                <div
                  key={l.pid}
                  className="px-3.5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {l.processName} <span className="font-mono font-normal text-[var(--text-muted)]">(PID {l.pid})</span>
                    </div>
                    <div className="text-[10.5px] font-mono text-[var(--text-muted)] truncate mt-0.5">{l.exePath || l.appName}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUnlockProcess(l)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--btn-danger-bg)] hover:bg-[var(--btn-danger-hover)] border border-[var(--btn-danger-border)] text-[var(--btn-danger-fg)] text-xs font-semibold flex items-center gap-1.5 shrink-0 transition"
                  >
                    <Unlock className="w-3.5 h-3.5" /> Kilidi Aç
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CONTEXT MENU MANAGER */}
      {tab === 'context' && (
        <div className="space-y-4">
          <div className="glass-card rounded-2xl p-4 flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold">Windows 11 Klasik Sağ Tık Menüsü</div>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                &ldquo;Daha fazla seçenek göster&rdquo; adımını kaldırıp klasik tam sağ tık menüsünü açar (geri alınabilir).
              </p>
            </div>
            <button
              type="button"
              role="switch"
              disabled={busyClassicMenu}
              aria-checked={Boolean(ctxState?.win11ClassicEnabled)}
              onClick={handleToggleClassicMenu}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:opacity-50 ${
                ctxState?.win11ClassicEnabled
                  ? 'bg-emerald-500 border-emerald-400'
                  : 'bg-white/10 border-[var(--border-strong)]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  ctxState?.win11ClassicEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="glass-card rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold">Explorer Sağ Tık Öğeleri</div>
              <div className="flex items-center gap-2">
                <input
                  value={ctxQuery}
                  onChange={(e) => setCtxQuery(e.target.value)}
                  placeholder="Öğe ara..."
                  className="glass-card px-3 py-1 rounded-lg text-xs outline-none w-44"
                />
                <button onClick={loadContextMenu} className="glass-card p-1.5 rounded-lg">
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingCtx ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>
            <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
              {filteredCtxItems.map((it) => (
                <div
                  key={it.id}
                  className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] px-3 py-2 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate flex items-center gap-2">
                      {it.name}
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 text-[var(--text-muted)]">
                        {it.scope}
                      </span>
                    </div>
                    {it.command && (
                      <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">{it.command}</div>
                    )}
                  </div>
                  <button
                    onClick={() => handleToggleCtxItem(it.regPath, it.enabled)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold border shrink-0 ${
                      it.enabled
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                        : 'bg-slate-500/15 border-slate-500/30 text-[var(--text-muted)]'
                    }`}
                  >
                    {it.enabled ? 'Aktif' : 'Kapalı'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: REPORT & FULL BACKUP */}
      {tab === 'backup' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="glass-card rounded-2xl p-5 space-y-3">
              <div className="text-sm font-bold flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-400" />
                Detaylı Sistem Raporu (HTML / PDF)
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Anakart & BIOS sürümü, CPU/GPU sıcaklık ve güç, RAM modülleri, S.M.A.R.T. disk sağlığı ve çalışma saati, gizlilik skoru, sürücüler ve ağ bilgilerini şık bir HTML raporu olarak kaydeder. Açılan sayfada <strong>Ctrl+P</strong> ile PDF alabilirsiniz.
              </p>
              <button
                onClick={handleExportReport}
                disabled={busyReport}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-600 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
              >
                {busyReport ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                HTML Rapor Oluştur & Aç
              </button>
            </div>

            <div className="glass-card rounded-2xl p-5 space-y-3">
              <div className="text-sm font-bold flex items-center gap-2">
                <Archive className="w-4 h-4 text-emerald-400" />
                Format Sonrası Tam Yedekleme Paketi
              </div>
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3 text-[11px] text-[var(--text-secondary)] space-y-1">
                <div><strong>1. Format öncesi:</strong> <em>Tam Yedek Al</em> → bir klasör seçin; kurulu uygulama listeniz (<code>winget export</code>), ayarlarınız ve isterseniz sürücüleriniz kaydedilir.</div>
                <div><strong>2. Format sonrası:</strong> <em>Yedekten Geri Yükle</em> → aynı klasörü seçin; uygulamalarınız kuyruğa eklenir.</div>
                <div><strong>3. Güncel sürüm:</strong> Eski sürümler değil, WinGet&apos;teki <strong>en güncel sürümler</strong> indirilir.</div>
              </div>
              <div
                role="checkbox"
                aria-checked={includeDrivers}
                tabIndex={0}
                onClick={() => setIncludeDrivers(!includeDrivers)}
                className="flex items-center gap-2.5 text-xs cursor-pointer select-none"
              >
                <CustomCheckbox checked={includeDrivers} tone="emerald" onChange={setIncludeDrivers} />
                <span>Sürücüleri de yedeğe dahil et (Export-WindowsDriver)</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleFullBackup}
                  disabled={busyBackup}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
                >
                  {busyBackup ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  Tam Yedek Al
                </button>
                <button
                  onClick={handleFullRestore}
                  disabled={busyRestore}
                  className="glass-card px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 hover:border-blue-500/40 disabled:opacity-50"
                >
                  {busyRestore ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                  Yedekten Geri Yükle
                </button>
              </div>
              {lastBackupDir && (
                <div className="text-[10px] font-mono text-emerald-500 truncate">
                  Son yedek: {lastBackupDir}
                </div>
              )}
            </div>
          </div>

          {/* Motherboard BIOS Helper */}
          <div className="glass-card rounded-2xl p-5 space-y-3 border border-amber-500/25">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-amber-400" />
                  Anakart BIOS Güncelleme Yardımcısı
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Anakart modelinizi ve mevcut BIOS sürümünüzü otomatik tespit edip üreticinin resmi indirme sayfasını açar.
                </p>
              </div>
              {biosInfo?.supportUrl && (
                <button
                  type="button"
                  onClick={() => window.smp?.system.openExternal(biosInfo.supportUrl)}
                  className="px-3.5 py-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-600 dark:text-amber-300 text-xs font-semibold flex items-center gap-1.5 hover:bg-amber-500/30 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Resmi BIOS Sayfasını Aç
                </button>
              )}
            </div>
            {loadingBios ? (
              <div className="text-xs text-[var(--text-muted)] flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Anakart ve BIOS okunuyor...
              </div>
            ) : biosInfo ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">Anakart Üreticisi</div>
                  <div className="font-semibold truncate">{biosInfo.manufacturer}</div>
                </div>
                <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">Model</div>
                  <div className="font-semibold truncate">{biosInfo.product}</div>
                </div>
                <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">Mevcut BIOS</div>
                  <div className="font-mono font-semibold truncate">{biosInfo.biosVersion} ({biosInfo.biosDate})</div>
                </div>
              </div>
            ) : null}
            <p className="text-[10px] text-amber-600 dark:text-amber-300/90 leading-relaxed">
              Güvenlik notu: Otomatik BIOS dosyası indirip yazdırmak yanlış anakart revizyonu nedeniyle cihazı kullanılamaz hale getirebilir. Her zaman üreticinin resmi sayfasından tam model ve revizyon numaranızı doğrulayarak indirin.
            </p>
          </div>
        </div>
      )}

      {/* TAB 5: FIRST SETUP WIZARD */}
      {tab === 'firstSetup' && (
        <div className="glass-card rounded-2xl p-5 space-y-4">
          <div>
            <div className="text-sm font-bold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              Yeni Bilgisayar / Format Sonrası İlk Kurulum
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Temiz Windows kurulumu sonrası gerekli performans, güç, gizlilik ve güvenlik hazırlıklarını tek tıkla uygulayın.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {([
              [setupRestorePoint, setSetupRestorePoint, 'Sistem geri yükleme noktası oluştur', 'Herhangi bir değişiklik öncesi güvenli dönüş noktası alır.', 'emerald'],
              [setupPlan, setSetupPlan, 'Donanıma uygun güç planı uygula', 'Masaüstünde Nihai Performans, laptopta Dengeli planı seçer.', 'cyan'],
              [setupTweaks, setSetupTweaks, 'Önerilen performans ayarlarını uygula', 'Oyun Modu, Game DVR kapatma, fare ivmesi kapatma ve dosya uzantıları.', 'cyan'],
              [setupPrivacy, setSetupPrivacy, 'Önerilen gizlilik profilini uygula', 'Telemetri ve gereksiz arka plan takiplerini azaltır.', 'violet'],
              [setupOpenCatalog, setSetupOpenCatalog, 'Bitince Program Kurucu\'yu aç', 'Güncelleme ve temel uygulama kurulumları için kataloğa geçer.', 'emerald'],
            ] as const).map(([val, setter, title, desc, tone]) => (
              <div
                key={title}
                role="checkbox"
                aria-checked={val}
                tabIndex={0}
                onClick={() => setter(!val)}
                className="flex items-center gap-3 text-xs cursor-pointer select-none rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] hover:border-cyan-500/35 p-3 transition"
              >
                <CustomCheckbox checked={val} tone={tone} onChange={setter} />
                <span className="min-w-0">
                  <span className="font-semibold block">{title}</span>
                  <span className="text-[10px] text-[var(--text-muted)]">{desc}</span>
                </span>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={runningFirstSetup || (!setupRestorePoint && !setupPlan && !setupTweaks && !setupPrivacy && !setupOpenCatalog)}
            onClick={handleRunFirstSetup}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold flex items-center gap-2 shadow-glow disabled:opacity-45"
          >
            {runningFirstSetup ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            Tek Tıkla Kurulumu Başlat
          </button>

          {firstSetupLog.length > 0 && (
            <div className="rounded-xl bg-black/20 border border-[var(--border-subtle)] p-3 space-y-1.5">
              {firstSetupLog.map((l, i) => (
                <div key={i} className="text-xs flex items-center justify-between gap-2">
                  <span className={l.ok ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                    {l.ok ? '✓' : '!'} {l.label}
                  </span>
                  <span className="text-[10px] font-mono text-[var(--text-muted)] truncate">{l.detail}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {confirmModal && createPortal(
        <dialog
          ref={node => { if (node && !node.open) node.showModal(); }}
          aria-labelledby="toolkit-confirm-title"
          aria-describedby="toolkit-confirm-description"
          className="smp-dialog smp-confirm"
          onCancel={() => setConfirmModal(null)}
          onClick={e => {
            if (e.target !== e.currentTarget) return;
            const box = e.currentTarget.getBoundingClientRect();
            if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) setConfirmModal(null);
          }}
        >
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-3">
              <span className="smp-confirm-icon" data-danger={confirmModal.tone === 'danger'}>
                <ShieldAlert className="w-5 h-5" aria-hidden />
              </span>
              <h3 id="toolkit-confirm-title" className="text-base font-semibold tracking-tight">{confirmModal.title}</h3>
            </div>
            <p id="toolkit-confirm-description" className="text-[13px] leading-relaxed text-[var(--text-secondary)]">{confirmModal.description}</p>
            {!!confirmModal.bullets?.length && (
              <ul className="smp-confirm-list">
                {confirmModal.bullets.map((b,i) => <li key={i}>{b}</li>)}
              </ul>
            )}
          </div>
          <footer className="flex flex-wrap justify-end gap-2 px-5 py-4 border-t border-[var(--border-subtle)]">
            <button type="button" className="smp-cancel" onClick={() => setConfirmModal(null)}>Vazgeç</button>
            <button type="button" className="smp-accept" data-danger={confirmModal.tone === 'danger'} onClick={confirmModal.onConfirm}>
              {confirmModal.confirmLabel}
            </button>
          </footer>
        </dialog>, document.body
      )}
    </div>
  );
};
