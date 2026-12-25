import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  Lock,
  Menu as MenuIcon,
  Palette,
  Pause,
  Play,
  RefreshCw,
  Save,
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
  DefenderStatus,
  FileLockerEntry,
  IsoCopyProgress,
  OsIsoOption,
  UsbDriveInfo,
  VentoyConfigOptions,
  VentoyReleaseInfo,
} from '../types/smp';
import { CustomCheckbox } from '../components/CustomCheckbox';
import { formatBytes } from '../data/presets';
import { useApp } from '../context/AppContext';

export const ToolkitPage: React.FC = () => {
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
  const { pushToast, catalog, isAppInstalled, addManyToQueue, settings, updateSettings, setActivePage } = useApp();
  const [tab, setTab] = useState<'usb' | 'lock' | 'context' | 'backup' | 'firstSetup'>('usb');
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
  const [launchingVentoy, setLaunchingVentoy] = useState(false);
  const [isoProgress, setIsoProgress] = useState<IsoCopyProgress | null>(null);

  // Rufus + Ventoy native install options (Multi-boot smart profiles + auto NTFS)
  type TargetOsPreset = 'multi' | 'legacy';
  type UnifiedOsChoice = 'win11' | 'win10' | 'win7' | 'winxp' | 'ubuntu' | 'mint';
  const [targetOsPreset, setTargetOsPreset] = useState<TargetOsPreset>('multi');
  const [ventoyMode, setVentoyMode] = useState<'install' | 'update'>('update');
  const [volumeLabel, setVolumeLabel] = useState<string>('Ventoy');
  const [partitionStyle, setPartitionStyle] = useState<'GPT' | 'MBR'>('GPT');
  const fileSystem = 'NTFS' as const;
  const [secureBoot, setSecureBoot] = useState(true);
  const [nonDestructive, setNonDestructive] = useState(false);
  const [bypassWin11Check, setBypassWin11Check] = useState(true);
  const [bypassWin11Nro, setBypassWin11Nro] = useState(true);
  const [ventoyInstallLang, setVentoyInstallLang] = useState<'tr_TR' | 'en_US'>('tr_TR');

  // Live Windows Defender check (Step 2)
  const [defenderStatus, setDefenderStatus] = useState<DefenderStatus | null>(null);
  const [busyDefender, setBusyDefender] = useState(false);
  const [lastInstallSuccess, setLastInstallSuccess] = useState(false);
  const [ventoyErrorDetail, setVentoyErrorDetail] = useState<string | null>(null);

  // Fluent 2 confirmation modal (replaces ugly native window.confirm)
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    description: string;
    bullets?: string[];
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
      bypassNro: true,
      note: "Tek USB'de sıfırlamadan Windows 11, 10, 7, XP ve Linux ISO'larını birlikte kullanır. Modern UEFI bilgisayarlarla %100 uyumludur, koruyucu MBR ile çoğu eski BIOS PC'de de çalışır.",
    },
    legacy: {
      label: 'Eski PC / Legacy BIOS (MBR)',
      partitionStyle: 'MBR',
      secureBoot: false,
      bypassCheck: true,
      bypassNro: true,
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
  const [isoArch, setIsoArch] = useState<'x64' | 'ARM64'>('x64');
  const [autoCopyToUsb, setAutoCopyToUsb] = useState<boolean>(true);
  const [loadingReleases, setLoadingReleases] = useState<boolean>(false);
  const [downloadingOs, setDownloadingOs] = useState(false);
  const [sentinelError, setSentinelError] = useState<string | null>(null);
  const [otherIsoOptions, setOtherIsoOptions] = useState<OsIsoOption[]>([]);
  const [selectedOtherIsoId, setSelectedOtherIsoId] = useState<string>('');
  const [loadingOtherIsos, setLoadingOtherIsos] = useState(false);
  const [downloadingMsTool, setDownloadingMsTool] = useState(false);
  const [isoArchFilter, setIsoArchFilter] = useState<'x64' | 'x86' | 'ARM64' | 'all'>('x64');
  const [directToUsb, setDirectToUsb] = useState(true);

  // Visual Ventoy Theme & ventoy.json Editor (Step 4)
  const [ventoyCfg, setVentoyCfg] = useState<VentoyConfigOptions>({
    menuLanguage: 'tr_TR',
    bypassWin11Check: true,
    bypassWin11Nro: true,
    secondaryBootMenu: false,
    menuTimeoutSec: 0,
    defaultSearchRoot: '',
    defaultImage: '',
    displayMode: 'GUI',
    gfxMode: '1920x1080',
    menuTitle: 'System Manager Pro Boot',
    subtitleText: 'Multi-Boot Kurulum Menüsü',
    bgColor: '#0f172a',
    titleColor: '#e2e8f0',
    accentColor: '#38bdf8',
    itemColor: '#cbd5e1',
    selectedItemColor: '#ffffff',
    backgroundImagePath: '',
    menuAliases: [],
  });
  const [usbIsoFiles, setUsbIsoFiles] = useState<string[]>([]);
  const [savingVentoyCfg, setSavingVentoyCfg] = useState(false);

  const loadUsbIsos = useCallback(async (letter?: string) => {
    if (!letter || !window.smp?.usb?.listUsbIsos) return;
    try {
      const files = await window.smp.usb.listUsbIsos(letter);
      setUsbIsoFiles(Array.isArray(files) ? files : []);
    } catch {
      setUsbIsoFiles([]);
    }
  }, []);

  const loadVentoyCfg = useCallback(
    async (letter?: string) => {
      if (!window.smp?.usb) return;
      try {
        const cfg =
          letter && window.smp.usb.readVentoyConfig
            ? await window.smp.usb.readVentoyConfig(letter)
            : window.smp.usb.loadVentoyPreset
              ? await window.smp.usb.loadVentoyPreset()
              : null;
        if (cfg) {
          setVentoyCfg({
            ...cfg,
            menuAliases: Array.isArray(cfg.menuAliases) ? cfg.menuAliases : [],
          });
        }
        if (letter) await loadUsbIsos(letter);
      } catch {}
    },
    [loadUsbIsos]
  );

  useEffect(() => {
    void loadVentoyCfg();
  }, [loadVentoyCfg]);

  const handleSaveVentoyCfg = async () => {
    if (!window.smp?.usb?.saveVentoyConfig) return;
    const letters = usbDrives
      .filter((d) => selectedDisks.has(d.diskNumber))
      .flatMap((d) => d.driveLetters);
    if (letters.length === 0) {
      pushToast('USB bellek seçin', 'warning', 'Önce sürücü harfi olan bir Ventoy USB bellek seçin.');
      return;
    }
    setSavingVentoyCfg(true);
    try {
      const res = await window.smp.usb.saveVentoyConfig(letters, ventoyCfg);
      if (res.success) {
        pushToast(
          'Ventoy ayarları kaydedildi!',
          'success',
          `${res.savedDrives.join(', ')} üzerindeki ventoy.json ve tema güncellendi.`
        );
      } else {
        pushToast('Ayarlar kaydedilemedi', 'error', res.error);
      }
    } finally {
      setSavingVentoyCfg(false);
    }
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

  const loadDefenderStatus = useCallback(async () => {
    if (!window.smp?.defender?.status) return;
    try {
      const st = await window.smp.defender.status();
      if (st) setDefenderStatus(st);
    } catch {}
  }, []);

  const handleToggleDefender = async (enable: boolean) => {
    if (!window.smp?.defender) return;
    setBusyDefender(true);
    try {
      const res = await window.smp.defender.setSetting('realTime', enable);
      if (res.success) {
        pushToast(
          enable ? 'Windows Defender açıldı' : 'Windows Defender geçici kapatıldı',
          'success',
          enable
            ? 'Gerçek Zamanlı Koruma tekrar aktif.'
            : 'Kurulum bitince tekrar açmayı unutmayın.'
        );
        await loadDefenderStatus();
      } else if (res.blockedByTamperProtection) {
        await window.smp.defender.openSecurity('virus');
        pushToast(
          'Kurcalamaya Karşı Koruma açık',
          'warning',
          'Windows Güvenliği penceresi açıldı. Gerçek Zamanlı Koruma anahtarını oradan elle kapatın/açın; bu ekran durumu otomatik günceller.'
        );
      } else {
        pushToast('İşlem tamamlanamadı', 'warning', res.error || 'Windows Güvenliği penceresinden deneyin.');
      }
    } finally {
      setBusyDefender(false);
    }
  };

  const loadOtherOsIsos = useCallback(async (os: 'win11' | 'win10' | 'win7' | 'winxp' | 'ubuntu' | 'mint') => {
    if (!window.smp?.usb?.listOtherOsIsos) return;
    setLoadingOtherIsos(true);
    setOtherIsoOptions([]);
    setSelectedOtherIsoId('');
    try {
      const list = await window.smp.usb.listOtherOsIsos(os);
      const safe = Array.isArray(list) ? list : [];
      setOtherIsoOptions(safe);
      if (safe.length > 0) setSelectedOtherIsoId(safe[0].id);
    } finally {
      setLoadingOtherIsos(false);
    }
  }, []);

  const handleDownloadOtherIso = async () => {
    if (!window.smp?.usb?.downloadDirectIsoUrl) return;
    const picked = otherIsoOptions.find((o) => o.id === selectedOtherIsoId) || otherIsoOptions[0];
    if (!picked) {
      pushToast('Sürüm seçin', 'warning', 'Önce indirilecek bir ISO sürümü seçin.');
      return;
    }
    const selectedLetters = usbDrives
      .filter((d) => selectedDisks.has(d.diskNumber))
      .flatMap((d) => d.driveLetters);
    const useDirect = directToUsb && selectedLetters.length > 0;
    const copyLetters = useDirect || autoCopyToUsb ? selectedLetters : [];
    setDownloadingOs(true);
    setIsoProgress({
      fileName: picked.label,
      percent: 0,
      copiedBytes: 0,
      totalBytes: 0,
      status: 'copying',
      phase: 'download',
      targetLabel: useDirect ? selectedLetters[0] : 'İndirilenler',
    });
    try {
      const res = await window.smp.usb.downloadDirectIsoUrl({
        url: picked.downloadUrl,
        copyToUsbLetters: copyLetters,
        directToUsb: useDirect,
        maxSpeedMBps: settings.isoSpeedLimitMBps || 0,
      });
      if (res.success) {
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
      loadDefenderStatus();
      loadOtherOsIsos(osChoice);
    }
    if (tab === 'context') loadContextMenu();
  }, [tab, loadUsb, loadDefenderStatus, loadContextMenu, loadOtherOsIsos, osChoice]);

  const isDefenderLockError = Boolean(
    ventoyErrorDetail && /ErrCode:5|Defender|kilit|engelledi/i.test(ventoyErrorDetail)
  );
  const showDefenderRecoveryCard =
    isDefenderLockError ||
    Boolean(lastInstallSuccess && defenderStatus && !defenderStatus.realTimeProtectionEnabled);

  useEffect(() => {
    if (tab !== 'usb' || !showDefenderRecoveryCard) return;
    loadDefenderStatus();
    const onFocus = () => loadDefenderStatus();
    window.addEventListener('focus', onFocus);
    const id = window.setInterval(loadDefenderStatus, 4000);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(id);
    };
  }, [tab, showDefenderRecoveryCard, loadDefenderStatus]);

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

  const executeInstallVentoy = async (diskNumbers: number[], modeOverride?: 'install' | 'update') => {
    if (!window.smp?.usb) return;
    const effectiveMode = modeOverride ?? ventoyMode;
    setInstallingVentoy(true);
    setLastInstallSuccess(false);
    setVentoyErrorDetail(null);
    setVentoyProgress({ percent: 0, status: 'Hazırlanıyor...' });
    try {
      const res = await window.smp.usb.installVentoy({
        diskNumbers,
        mode: effectiveMode,
        partitionStyle,
        fileSystem,
        secureBoot,
        nonDestructive,
        bypassWin11Check,
        bypassWin11Nro,
        menuLanguage: ventoyInstallLang,
        volumeLabel: volumeLabel.trim() || 'Ventoy',
      });
      if (res.success) {
        setLastInstallSuccess(true);
        setVentoyErrorDetail(null);
        pushToast(
          'Ventoy kurulumu tamamlandı!',
          'success',
          `${res.succeeded.length} USB bellek hazır (${partitionStyle} · ${fileSystem}).`
        );
        await loadUsb();
        await loadDefenderStatus();
      } else {
        const errMsg = res.failed.map((f) => `USB #${f.diskNumber}: ${f.error}`).join(' · ');
        setVentoyErrorDetail(errMsg || 'Kurulum tamamlanamadı.');
        pushToast(
          res.succeeded.length > 0 ? 'Kısmi başarı' : 'Ventoy kurulamadı',
          res.succeeded.length > 0 ? 'warning' : 'error',
          errMsg
        );
        await loadUsb();
      }
    } finally {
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
      const bullets = missingVentoyDrives.map(
        (d) => `Disk #${d.diskNumber} · ${d.model} (${formatBytes(d.sizeBytes)})`
      );
      setConfirmModal({
        title: "Seçili USB'de Henüz Ventoy Yok",
        description: nonDestructive
          ? 'Güncelle yalnızca Ventoy zaten kurulu USB\'lerde çalışır. İlk kurulum için "Yeni Kur" gerekir (Tahribatsız kurulum açık olduğu için dosyalar korunmaya çalışılır).'
          : 'Güncelle yalnızca Ventoy zaten kurulu USB\'lerde çalışır. İlk kurulum için "Yeni Kur" ile devam edilirse seçili USB bellekteki tüm veriler kalıcı olarak silinir. Dosyaları korumayı denemek için iptal edip "Tahribatsız kurulum" seçeneğini açabilirsiniz.',
        bullets,
        confirmLabel: 'Yeni Kur ile Devam Et',
        tone: 'warning',
        onConfirm: () => {
          setConfirmModal(null);
          setVentoyMode('install');
          void executeInstallVentoy(diskNumbers, 'install');
        },
      });
      return;
    }
    if (ventoyMode === 'install' && !nonDestructive) {
      const bullets = usbDrives
        .filter((d) => diskNumbers.includes(d.diskNumber))
        .map((d) => `Disk #${d.diskNumber} · ${d.model} (${formatBytes(d.sizeBytes)})`);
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
    const copyLetters = autoCopyToUsb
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
    setVentoyProgress({ percent: 0, status: 'Hazırlanıyor...' });
    try {
      const res = await window.smp.usb.launchVentoy();
      if (res.success) {
        pushToast('Ventoy başlatıldı', 'success', `Ventoy v${res.version} penceresi açıldı.`);
      } else {
        pushToast('Ventoy başlatılamadı', 'warning', res.error);
      }
    } finally {
      setLaunchingVentoy(false);
    }
  };

  const handleCopyIso = async () => {
    if (!window.smp?.usb) return;
    const targetLetters = usbDrives
      .filter((d) => selectedDisks.has(d.diskNumber))
      .flatMap((d) => d.driveLetters);
    if (targetLetters.length === 0) {
      pushToast('USB bellek seçin', 'warning', 'En az bir sürücü harfi olan USB bellek seçin.');
      return;
    }
    const isoPath = await window.smp.usb.pickIso();
    if (!isoPath) return;
    const res = await window.smp.usb.copyIsoMulti(isoPath, targetLetters);
    if (res.success) {
      pushToast('ISO tüm seçili USB belleklere kopyalandı', 'success', res.copied.join(', '));
    } else {
      pushToast(
        res.copied.length > 0 ? 'Kısmi kopyalama' : 'Kopyalama başarısız',
        res.copied.length > 0 ? 'warning' : 'error',
        res.failed.map((f) => `${f.drive}: ${f.error}`).join(' · ')
      );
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

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight flex items-center gap-2.5">
          <Wrench className="w-6 h-6 text-amber-500" />
          Araç Kutusu
        </h1>
        <p className="text-xs text-[var(--text-secondary)] mt-1">
          USB & Ventoy / Windows 10-11 ISO, kilitli dosya çözücü, sağ tık menüsü yöneticisi, HTML rapor ve format sonrası tam yedek.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'usb', label: 'USB & Ventoy / Win ISO', icon: Usb },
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
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 border transition ${
                tab === t.id
                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-700 dark:text-amber-300'
                  : 'glass-card text-[var(--text-secondary)] hover:border-amber-500/30'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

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
                  className="glass-card px-3 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1.5"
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
                      className={`rounded-xl border p-3 flex items-center gap-3 cursor-pointer transition ${
                        checked
                          ? 'bg-emerald-500/10 border-emerald-500/40'
                          : 'bg-white/[0.03] border-[var(--border-subtle)] hover:border-emerald-500/30'
                      }`}
                    >
                      <CustomCheckbox
                        checked={checked}
                        tone="emerald"
                        onChange={() => {
                          const next = new Set(selectedDisks);
                          if (checked) next.delete(d.diskNumber);
                          else next.add(d.diskNumber);
                          setSelectedDisks(next);
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold truncate flex items-center gap-2">
                          <span>Disk #{d.diskNumber} · {d.model}</span>
                          {d.hasVentoy && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300 shrink-0">
                              Ventoy Kurulu
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--text-muted)] mt-0.5">
                          {formatBytes(d.sizeBytes)} · {d.partitionStyle} · Harf: {d.driveLetters.join(', ') || '—'} · Boş: {formatBytes(d.freeBytes)}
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
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold border shrink-0 transition disabled:opacity-50 ${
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
          </div>

          {/* Step 2: Native Ventoy Installer + Rufus Options */}
          <div className="glass-card rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold flex items-center gap-2">
                  <Usb className="w-4 h-4 text-cyan-400" />
                  <span>2. Adım: Ventoy Kurulumu &amp; Rufus Seçenekleri</span>
                  {ventoyInfo && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300">
                      {ventoyInfo.tagName}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Bu adım seçili USB belleğe çoklu önyükleme (Ventoy) sistemini kurar. Bir kez kurduktan sonra içine istediğiniz kadar Windows 11, 10, 7, XP veya Linux .ISO dosyası kopyalayıp bilgisayarı USB&apos;den başlatabilirsiniz.
                </p>
              </div>
              <button
                onClick={handleLaunchVentoy}
                disabled={launchingVentoy}
                className="text-[11px] text-cyan-500 hover:underline font-medium shrink-0"
              >
                {launchingVentoy ? 'Açılıyor...' : 'Gelişmiş Ventoy penceresini aç ↗'}
              </button>
            </div>

            {/* OS-Aware Smart Presets + Custom USB Volume Label */}
            <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3 space-y-3">
              <div className="flex flex-col md:flex-row md:items-start justify-start gap-6">
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    Çoklu Sistem Kurulum Profili (Tek USB&apos;de Tüm İşletim Sistemleri)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['multi', 'legacy'] as const).map((k) => (
                      <button
                        key={k}
                        onClick={() => applyOsPreset(k)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                          targetOsPreset === k
                            ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-700 dark:text-emerald-300'
                            : 'glass-card text-[var(--text-secondary)] hover:border-emerald-500/30'
                        }`}
                      >
                        {OS_PRESETS[k].label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-[var(--text-muted)]">
                    ★ {OS_PRESETS[targetOsPreset].note}
                  </p>
                </div>

                <div className="space-y-2 w-full md:w-56 shrink-0">
                  <label htmlFor="usb-volume-label" className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                    USB Bellek Adı (Etiket)
                  </label>
                  <input
                    id="usb-volume-label"
                    type="text"
                    value={volumeLabel}
                    maxLength={32}
                    disabled={ventoyMode === 'update'}
                    onChange={(e) => setVolumeLabel(e.target.value)}
                    placeholder="Örn: Windows_USB"
                    className="w-full glass-card px-3 py-1.5 rounded-lg text-xs outline-none focus:border-cyan-500/50 disabled:opacity-45"
                  />
                  <span className="text-[10px] text-[var(--text-muted)] block">
                    En fazla 32 karakter (NTFS)
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--text-secondary)]">İşlem Türü</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    ['update', 'Güncelle (Önerilen)'],
                    ['install', 'Yeni Kur'],
                  ] as const).map(([m, label]) => (
                    <button
                      key={m}
                      onClick={() => setVentoyMode(m)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold border transition ${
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
                <div className="space-y-1 text-[10px] leading-snug text-[var(--text-muted)]">
                  <p className={ventoyMode === 'update' ? 'text-emerald-700 dark:text-emerald-300/90' : ''}>
                    <strong>Güncelle (Önerilen · Veri Silmez):</strong> USB&apos;de Ventoy zaten kuruluysa kullanılır. ISO&apos;lar ve kişisel belgeler silinmeden yalnızca önyükleme dosyaları güncellenir.
                  </p>
                  <p className={ventoyMode === 'install' ? 'text-cyan-700 dark:text-cyan-300/90' : ''}>
                    <strong>Yeni Kur (İlk Kurulum · Diski Sıfırlar):</strong> Ventoy olmayan USB&apos;ye ilk kez kurar; <em>Tahribatsız kurulum</em> kapalıysa tüm veriler silinir. Bir kez kurulduktan sonra sıfırlamadan istediğiniz kadar Windows/Linux ISO&apos;su ekleyebilirsiniz.
                  </p>
                  {ventoyMode === 'update' &&
                    selectedDisks.size > 0 &&
                    usbDrives.some((d) => selectedDisks.has(d.diskNumber) && !d.hasVentoy) && (
                      <p className="text-amber-600 dark:text-amber-400 font-medium">
                        Seçili USB&apos;de Ventoy algılanmadı; ilk kurulum için sağdaki &quot;Yeni Kur&quot; gerekir.
                      </p>
                    )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--text-secondary)]">Bölümleme Stili</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    ['GPT', OS_PRESETS[targetOsPreset].partitionStyle === 'GPT' ? 'GPT (UEFI + Legacy) ★' : 'GPT (UEFI + Legacy)'],
                    ['MBR', OS_PRESETS[targetOsPreset].partitionStyle === 'MBR' ? 'MBR (Eski BIOS + UEFI) ★' : 'MBR (Eski BIOS + UEFI)'],
                  ] as const).map(([ps, label]) => (
                    <button
                      key={ps}
                      disabled={ventoyMode === 'update'}
                      onClick={() => setPartitionStyle(ps)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold border transition disabled:opacity-40 ${
                        partitionStyle === ps
                          ? 'bg-blue-500/20 border-blue-500/40 text-blue-700 dark:text-blue-300'
                          : 'glass-card text-[var(--text-secondary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-[var(--text-muted)] leading-snug">
                  Her iki stil de aynı USB&apos;de Windows 11, 10, 7, XP ve Linux ISO&apos;larını birlikte çalıştırır; yeni ISO eklerken sıfırlamanız gerekmez.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--text-secondary)]">Dosya Sistemi</div>
                <div className="py-1.5 px-3 rounded-lg text-[11px] font-semibold border bg-indigo-500/20 border-indigo-500/40 text-indigo-700 dark:text-indigo-300 text-center">
                  NTFS · Otomatik (Önerilen)
                </div>
                <p className="text-[10px] text-[var(--text-muted)] leading-snug">
                  Otomatik NTFS kullanılır. 4 GB&apos;den büyük tüm Windows/Linux ISO&apos;larını ve kişisel belgelerinizi aynı USB&apos;de sorunsuz saklar.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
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
                aria-checked={nonDestructive}
                tabIndex={0}
                onClick={() => setNonDestructive(!nonDestructive)}
                className="flex items-center gap-3 text-xs cursor-pointer rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] hover:border-cyan-500/35 transition p-3"
              >
                <CustomCheckbox checked={nonDestructive} tone="cyan" onChange={setNonDestructive} />
                <span className="min-w-0">
                  <span className="font-semibold block">Verileri korumaya çalış (Tahribatsız kurulum)</span>
                  <span className="text-[10px] text-[var(--text-muted)]">Mümkünse USB içindeki mevcut dosyaları silmeden Ventoy bölümünü ekler.</span>
                </span>
              </div>
              <div
                role="checkbox"
                aria-checked={bypassWin11Check}
                tabIndex={0}
                onClick={() => setBypassWin11Check(!bypassWin11Check)}
                className="flex items-center gap-3 text-xs cursor-pointer rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] hover:border-emerald-500/35 transition p-3"
              >
                <CustomCheckbox checked={bypassWin11Check} tone="emerald" onChange={setBypassWin11Check} />
                <span className="min-w-0">
                  <span className="font-semibold block">Win 11 TPM 2.0 / Secure Boot / 4 GB RAM kontrolünü atla</span>
                  <span className="text-[10px] text-[var(--text-muted)]">Desteklenmeyen eski bilgisayarlara da Windows 11 kurulumuna izin verir.</span>
                </span>
              </div>
              <div
                role="checkbox"
                aria-checked={bypassWin11Nro}
                tabIndex={0}
                onClick={() => setBypassWin11Nro(!bypassWin11Nro)}
                className="flex items-center gap-3 text-xs cursor-pointer rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] hover:border-emerald-500/35 transition p-3"
              >
                <CustomCheckbox checked={bypassWin11Nro} tone="emerald" onChange={setBypassWin11Nro} />
                <span className="min-w-0">
                  <span className="font-semibold block">Win 11 Microsoft hesabı zorunluluğunu atla (Yerel hesap)</span>
                  <span className="text-[10px] text-[var(--text-muted)]">Kurulumda internet veya Microsoft hesabı girmeden yerel hesap açabilirsiniz.</span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={handleInstallVentoy}
                disabled={installingVentoy || selectedDisks.size === 0}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold flex items-center gap-2 shadow-glow disabled:opacity-45"
              >
                {installingVentoy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Usb className="w-4 h-4" />}
                {ventoyMode === 'update' ? "Seçili USB'leri Güncelle" : "Seçili USB'lere Ventoy Kur"}
              </button>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Ventoy Menü Dili:</span>
                <select
                  value={ventoyInstallLang}
                  onChange={(e) => {
                    const nextLang = e.target.value === 'en_US' ? 'en_US' : 'tr_TR';
                    setVentoyInstallLang(nextLang);
                    setVentoyCfg((c) => ({ ...c, menuLanguage: nextLang }));
                  }}
                  className="glass-card px-2.5 py-1.5 rounded-lg text-[11px] outline-none bg-transparent"
                >
                  <option value="tr_TR" className="bg-slate-900 text-white">Türkçe (tr_TR)</option>
                  <option value="en_US" className="bg-slate-900 text-white">English (en_US)</option>
                </select>
              </div>
            </div>

            {ventoyProgress && (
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
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-200 leading-relaxed">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="font-semibold block mb-0.5">Kurulum Hatası Detayı</span>
                  <span className="break-words">{ventoyErrorDetail}</span>
                </div>
              </div>
            )}

            {isDefenderLockError && (
              <div
                className={`rounded-xl border p-3.5 flex flex-wrap items-start justify-between gap-3 text-xs transition-colors ${
                  defenderStatus?.realTimeProtectionEnabled
                    ? 'border-amber-500/45 bg-amber-500/10'
                    : 'border-emerald-500/40 bg-emerald-500/10'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {defenderStatus?.realTimeProtectionEnabled ? (
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <div className="font-semibold flex flex-wrap items-center gap-2">
                      <span>Windows Defender Kilit Uyarısı (Canlı Durum)</span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                          defenderStatus === null
                            ? 'bg-slate-500/15 border-slate-500/30 text-[var(--text-muted)]'
                            : defenderStatus.realTimeProtectionEnabled
                              ? 'bg-amber-500/20 border-amber-500/40 text-amber-700 dark:text-amber-300'
                              : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {defenderStatus === null
                          ? 'Kontrol ediliyor...'
                          : defenderStatus.realTimeProtectionEnabled
                            ? 'Açık (Kilit atabilir)'
                            : 'Kapalı · Tekrar deneyebilirsiniz'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                      {defenderStatus?.realTimeProtectionEnabled ? (
                        <>
                          Kapatılacak ayar:{' '}
                          <strong className="text-[var(--text-primary)]">
                            Windows Güvenliği → Virüs ve tehdit koruması → Ayarları yönet → Gerçek zamanlı koruma
                          </strong>
                          . Kapattığınızda bu kart ~4 saniye içinde otomatik güncellenir; sonra tekrar Ventoy Kur&apos;a basın.
                        </>
                      ) : (
                        'Gerçek zamanlı koruma kapalı. Şimdi tekrar "Seçili USB\'lere Ventoy Kur" butonuna basabilirsiniz.'
                      )}
                    </p>
                  </div>
                </div>
                {defenderStatus?.realTimeProtectionEnabled && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyDefender}
                      onClick={() => handleToggleDefender(false)}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-semibold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {busyDefender ? <Loader2 className="w-3 h-3 animate-spin" /> : <ShieldOff className="w-3 h-3" />}
                      Geçici Kapat
                    </button>
                    <button
                      type="button"
                      onClick={() => window.smp?.defender.openSecurity('virus')}
                      className="glass-card px-3 py-1.5 rounded-lg text-[11px] font-semibold hover:border-amber-500/40 flex items-center gap-1"
                    >
                      Windows Güvenliği&apos;ni Aç <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {lastInstallSuccess && defenderStatus && !defenderStatus.realTimeProtectionEnabled && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-medium">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Kurulum tamamlandı! Güvenliğiniz için Windows Defender&apos;ı tekrar açın.</span>
                </div>
                <button
                  type="button"
                  disabled={busyDefender}
                  onClick={() => handleToggleDefender(true)}
                  className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold disabled:opacity-50"
                >
                  Defender&apos;ı Şimdi Aç
                </button>
              </div>
            )}
          </div>

          {/* Step 3: Unified OS Selector & Direct ISO Download / Multi-USB Copy */}
          <div className="glass-card rounded-2xl p-4 space-y-4">
            <div>
              <div className="text-sm font-semibold">3. Adım: İşletim Sistemi Seç &amp; .ISO İndir / USB&apos;ye Kopyala</div>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                Kurmak istediğiniz işletim sistemini seçin. İndirdiğiniz .ISO dosyasını doğrudan seçili Ventoy USB belleklerine kopyalayabilirsiniz.
              </p>
            </div>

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
                    {loadingOtherIsos && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                    {osChoice === 'win11' || osChoice === 'win10'
                      ? 'Doğrudan Archive.org üzerinden Sentinel engeli olmadan Türkçe/İngilizce .ISO indirip seçili Ventoy USB belleğine aktarabilirsiniz. İsterseniz alttan Resmi Microsoft Aracı veya Microsoft sayfasını da kullanabilirsiniz.'
                      : OS_DOWNLOAD_META[osChoice].description}
                  </p>
                </div>

                <div className="flex flex-wrap items-end justify-start gap-6">
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">Mimari</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'x64', label: 'x64 (64-bit) ★', count: archCounts.x64 },
                          { id: 'x86', label: 'x86 (32-bit)', count: archCounts.x86 },
                          { id: 'ARM64', label: 'ARM64', count: archCounts.arm64 },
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
                      <option value={0} className="bg-slate-900 text-white">Sınırsız</option>
                      <option value={2} className="bg-slate-900 text-white">2 MB/sn</option>
                      <option value={5} className="bg-slate-900 text-white">5 MB/sn</option>
                      <option value={10} className="bg-slate-900 text-white">10 MB/sn</option>
                      <option value={25} className="bg-slate-900 text-white">25 MB/sn</option>
                      <option value={50} className="bg-slate-900 text-white">50 MB/sn</option>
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
                      <option value="" className="bg-slate-900 text-white">
                        {loadingOtherIsos ? 'Sürümler yükleniyor...' : 'Sürüm listesi alınamadı'}
                      </option>
                    ) : (
                      displayedOtherIsos.map((opt) => (
                        <option key={opt.id} value={opt.id} className="bg-slate-900 text-white">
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

                <div className="space-y-1.5">
                  <div
                    role="checkbox"
                    aria-checked={directToUsb}
                    tabIndex={0}
                    onClick={() => setDirectToUsb(!directToUsb)}
                    className="flex items-center gap-2.5 text-xs cursor-pointer select-none"
                  >
                    <CustomCheckbox checked={directToUsb} tone="cyan" onChange={setDirectToUsb} />
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span>Doğrudan seçili USB belleğe indir</span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-300">
                        Önerilen
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        (İndirilenler&apos;de yer kaplamaz, tekrar kopyalama yapmaz)
                      </span>
                    </span>
                  </div>
                  {!directToUsb && (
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
                    onClick={handleDownloadOtherIso}
                    disabled={downloadingOs || loadingOtherIsos || otherIsoOptions.length === 0}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-glow disabled:opacity-50"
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
                        className="px-3.5 py-2 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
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
                onClick={handleCopyIso}
                disabled={selectedDisks.size === 0}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Hazır .ISO Seç &amp; USB&apos;ye Kopyala
              </button>
            </div>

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
                        {!isUsbWrite && (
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
                        )}
                        <button
                          type="button"
                          onClick={async () => {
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
                          onClick={() => void handleDownloadOtherIso()}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-sans font-semibold flex items-center gap-1 transition"
                        >
                          <Play className="w-2.5 h-2.5 fill-current" />
                          Devam Et
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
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
          </div>

          {/* Step 4: Visual Ventoy Theme & Config (ventoy.json) Editor */}
          <div className="glass-card rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-sm font-semibold flex items-center gap-2">
                  <Palette className="w-4 h-4 text-violet-400" />
                  <span>4. Adım (Opsiyonel): Ventoy Tema &amp; Menü Ayarları</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-500/30 text-violet-700 dark:text-violet-300">
                    ventoy.json
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  USB belleği sıfırlamadan Ventoy açılış menüsünün dilini, arka plan görselini, başlığını, çözünürlüğünü ve Windows 11 bypass ayarlarını görsel olarak düzenleyin.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={selectedDisks.size === 0}
                  onClick={() => {
                    const firstLetter = usbDrives
                      .filter((d) => selectedDisks.has(d.diskNumber))
                      .flatMap((d) => d.driveLetters)[0];
                    if (firstLetter) void loadVentoyCfg(firstLetter);
                  }}
                  className="glass-card px-3 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 hover:border-violet-500/40 disabled:opacity-45"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Mevcut Ayarları Oku
                </button>
                <button
                  type="button"
                  disabled={selectedDisks.size === 0}
                  onClick={async () => {
                    const firstLetter = usbDrives
                      .filter((d) => selectedDisks.has(d.diskNumber))
                      .flatMap((d) => d.driveLetters)[0];
                    if (!firstLetter || !window.smp?.usb?.openVentoyJson) return;
                    const ok = await window.smp.usb.openVentoyJson(firstLetter);
                    if (!ok) pushToast('ventoy.json henüz yok', 'info', 'Önce "Seçili USB\'lere Ayarları Kaydet" butonuna basın.');
                  }}
                  className="glass-card px-3 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 hover:border-violet-500/40 disabled:opacity-45"
                >
                  <FileText className="w-3.5 h-3.5" />
                  ventoy.json&apos;ı Aç
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)] block">Menü Dili</label>
                <select
                  value={ventoyCfg.menuLanguage}
                  onChange={(e) =>
                    setVentoyCfg((c) => ({ ...c, menuLanguage: e.target.value === 'en_US' ? 'en_US' : 'tr_TR' }))
                  }
                  className="w-full glass-card px-3 py-1.5 rounded-lg text-xs outline-none bg-transparent"
                >
                  <option value="tr_TR" className="bg-slate-900 text-white">Türkçe (tr_TR)</option>
                  <option value="en_US" className="bg-slate-900 text-white">English (en_US)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)] block">Çözünürlük</label>
                <select
                  value={ventoyCfg.gfxMode}
                  onChange={(e) =>
                    setVentoyCfg((c) => ({ ...c, gfxMode: e.target.value as VentoyConfigOptions['gfxMode'] }))
                  }
                  className="w-full glass-card px-3 py-1.5 rounded-lg text-xs outline-none bg-transparent"
                >
                  <option value="1920x1080" className="bg-slate-900 text-white">1920×1080 (Full HD)</option>
                  <option value="1280x720" className="bg-slate-900 text-white">1280×720 (HD)</option>
                  <option value="1024x768" className="bg-slate-900 text-white">1024×768 (Klasik)</option>
                  <option value="max" className="bg-slate-900 text-white">Maksimum (Otomatik)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)] block">Görüntü Modu</label>
                <select
                  value={ventoyCfg.displayMode}
                  onChange={(e) =>
                    setVentoyCfg((c) => ({ ...c, displayMode: e.target.value === 'CLI' ? 'CLI' : 'GUI' }))
                  }
                  className="w-full glass-card px-3 py-1.5 rounded-lg text-xs outline-none bg-transparent"
                >
                  <option value="GUI" className="bg-slate-900 text-white">GUI (Grafik Tema)</option>
                  <option value="CLI" className="bg-slate-900 text-white">CLI (Sade Metin)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)] block">Zaman Aşımı (sn)</label>
                <input
                  type="number"
                  min={0}
                  max={300}
                  value={ventoyCfg.menuTimeoutSec}
                  onChange={(e) => setVentoyCfg((c) => ({ ...c, menuTimeoutSec: Math.max(0, Number(e.target.value) || 0) }))}
                  className="w-full glass-card px-3 py-1.5 rounded-lg text-xs outline-none"
                  placeholder="0 = Kapalı"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)] block">Özel Menü Başlığı</label>
                <input
                  type="text"
                  value={ventoyCfg.menuTitle}
                  onChange={(e) => setVentoyCfg((c) => ({ ...c, menuTitle: e.target.value }))}
                  placeholder="Örn: Merdo Boot Menüsü"
                  className="w-full glass-card px-3 py-1.5 rounded-lg text-xs outline-none"
                />
                <span className="text-[10px] text-[var(--text-muted)] block">Açılış ekranının üst kısmında görünen ana başlık.</span>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--text-secondary)] block">Karşılama / Alt Başlık Yazısı</label>
                <input
                  type="text"
                  value={ventoyCfg.subtitleText}
                  onChange={(e) => setVentoyCfg((c) => ({ ...c, subtitleText: e.target.value }))}
                  placeholder="Örn: Multi-Boot Kurulum Menüsü"
                  className="w-full glass-card px-3 py-1.5 rounded-lg text-xs outline-none"
                />
                <span className="text-[10px] text-[var(--text-muted)] block">Başlığın altında ortalanmış karşılama metni.</span>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[var(--text-secondary)] block">Arka Plan Görseli (.png / .jpg)</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={ventoyCfg.backgroundImagePath}
                  placeholder="Varsayılan düz renk arka plan kullanılır"
                  className="flex-1 glass-card px-3 py-1.5 rounded-lg text-xs outline-none text-[var(--text-muted)] truncate"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const img = await window.smp?.usb?.pickImage?.();
                    if (img) setVentoyCfg((c) => ({ ...c, backgroundImagePath: img }));
                  }}
                  className="glass-card px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 hover:border-violet-500/40 shrink-0"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-violet-400" />
                  Seç
                </button>
                {ventoyCfg.backgroundImagePath && (
                  <button
                    type="button"
                    onClick={() => setVentoyCfg((c) => ({ ...c, backgroundImagePath: '' }))}
                    className="p-1.5 rounded-lg hover:bg-white/10 text-[var(--text-muted)]"
                    title="Temizle"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <span className="text-[10px] text-[var(--text-muted)] block">Seçildiğinde otomatik olarak USB içindeki <code>/ventoy/theme/</code> klasörüne kopyalanır.</span>
            </div>

            {/* Color Pickers */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {([
                ['bgColor', 'Arka Plan Rengi'],
                ['titleColor', 'Başlık Rengi'],
                ['accentColor', 'Vurgu / Alt Yazı'],
                ['itemColor', 'Menü Yazı Rengi'],
                ['selectedItemColor', 'Seçili Satır'],
              ] as const).map(([key, label]) => (
                <div key={key} className="glass-card rounded-xl p-2 space-y-1">
                  <span className="text-[10px] font-semibold text-[var(--text-secondary)] block truncate">{label}</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={ventoyCfg[key]}
                      onChange={(e) => setVentoyCfg((c) => ({ ...c, [key]: e.target.value }))}
                      className="w-6 h-6 rounded cursor-pointer bg-transparent border-0 p-0 shrink-0"
                    />
                    <input
                      type="text"
                      value={ventoyCfg[key]}
                      onChange={(e) => setVentoyCfg((c) => ({ ...c, [key]: e.target.value }))}
                      className="w-full text-[10px] font-mono bg-transparent outline-none uppercase"
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Live Ventoy Menu Preview */}
            <div
              className="rounded-xl border border-white/15 p-4 space-y-2.5 transition-colors"
              style={{ backgroundColor: ventoyCfg.bgColor || '#0f172a' }}
            >
              <div className="flex items-center justify-between text-[9px] font-mono uppercase tracking-wider opacity-60" style={{ color: ventoyCfg.itemColor }}>
                <span>Canlı Ventoy Önizleme ({ventoyCfg.displayMode} · {ventoyCfg.gfxMode})</span>
                <span>{ventoyCfg.menuLanguage === 'tr_TR' ? 'Türkçe (tr_TR)' : 'English (en_US)'}</span>
              </div>
              <div className="text-center space-y-0.5 py-1">
                <div className="text-sm font-bold" style={{ color: ventoyCfg.titleColor }}>
                  {ventoyCfg.menuTitle || 'System Manager Pro Boot'}
                </div>
                {ventoyCfg.subtitleText && (
                  <div className="text-[11px] font-medium" style={{ color: ventoyCfg.accentColor }}>
                    {ventoyCfg.subtitleText}
                  </div>
                )}
              </div>
              <div className="max-w-md mx-auto space-y-1 py-1 font-mono text-[11px]">
                {(usbIsoFiles.length > 0 ? usbIsoFiles.slice(0, 3) : ['/Windows11_26H2_TR.iso', '/Ubuntu_24.04.iso']).map((img, idx) => {
                  const found = ventoyCfg.menuAliases.find((a) => a.image === img);
                  const display = found?.alias?.trim() || img.split('/').pop() || img;
                  return (
                    <div
                      key={img}
                      className={`px-3 py-1 rounded ${idx === 0 ? 'bg-white/10 font-bold' : ''}`}
                      style={{ color: idx === 0 ? ventoyCfg.selectedItemColor : ventoyCfg.itemColor }}
                    >
                      {idx === 0 ? `▸ ${display}` : `  ${display}`}
                    </div>
                  );
                })}
              </div>
              <div className="text-center text-[9px] font-mono pt-1" style={{ color: ventoyCfg.accentColor }}>
                {ventoyCfg.menuLanguage === 'tr_TR'
                  ? 'F1: Yardım  ·  F2: Gözat  ·  F4: Yerel Önyükleme  ·  F6: Ekstra Menü'
                  : 'F1: Help  ·  F2: Browse  ·  F4: Localboot  ·  F6: ExMenu'}
              </div>
            </div>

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
                  disabled={selectedDisks.size === 0}
                  onClick={() => {
                    const firstLetter = usbDrives
                      .filter((d) => selectedDisks.has(d.diskNumber))
                      .flatMap((d) => d.driveLetters)[0];
                    if (firstLetter) void loadUsbIsos(firstLetter);
                  }}
                  className="glass-card px-2.5 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 disabled:opacity-45"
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
                            setVentoyCfg((c) => {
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
                onClick={() => setVentoyCfg((c) => ({ ...c, bypassWin11Check: !c.bypassWin11Check }))}
                className="flex items-center gap-3 text-xs cursor-pointer rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] hover:border-violet-500/35 p-3"
              >
                <CustomCheckbox
                  checked={ventoyCfg.bypassWin11Check}
                  tone="violet"
                  onChange={(v) => setVentoyCfg((c) => ({ ...c, bypassWin11Check: v }))}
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
                onClick={() => setVentoyCfg((c) => ({ ...c, bypassWin11Nro: !c.bypassWin11Nro }))}
                className="flex items-center gap-3 text-xs cursor-pointer rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] hover:border-violet-500/35 p-3"
              >
                <CustomCheckbox
                  checked={ventoyCfg.bypassWin11Nro}
                  tone="violet"
                  onChange={(v) => setVentoyCfg((c) => ({ ...c, bypassWin11Nro: v }))}
                />
                <span className="min-w-0">
                  <span className="font-semibold block">Yerel Hesap (MS Hesabı Atla)</span>
                  <span className="text-[10px] text-[var(--text-muted)]">İnternetsiz kurulum sağlar.</span>
                </span>
              </div>

              <div
                role="checkbox"
                aria-checked={ventoyCfg.secondaryBootMenu}
                tabIndex={0}
                onClick={() => setVentoyCfg((c) => ({ ...c, secondaryBootMenu: !c.secondaryBootMenu }))}
                className="flex items-center gap-3 text-xs cursor-pointer rounded-xl bg-white/[0.02] border border-[var(--border-subtle)] hover:border-violet-500/35 p-3"
              >
                <CustomCheckbox
                  checked={ventoyCfg.secondaryBootMenu}
                  tone="violet"
                  onChange={(v) => setVentoyCfg((c) => ({ ...c, secondaryBootMenu: v }))}
                />
                <span className="min-w-0">
                  <span className="font-semibold block">İkincil Boot Menüsü</span>
                  <span className="text-[10px] text-[var(--text-muted)]">Normal / Wimboot seçimini gösterir.</span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={savingVentoyCfg || selectedDisks.size === 0}
                onClick={handleSaveVentoyCfg}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-glow disabled:opacity-45"
              >
                {savingVentoyCfg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Seçili USB&apos;lere Ayarları Kaydet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LOCKHUNTER */}
      {tab === 'lock' && (
        <div className="glass-card rounded-2xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold">Kilitli Dosya Çözücü (LockHunter Tarzı)</div>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                &ldquo;Bu dosya başka bir program tarafından kullanılıyor&rdquo; hatası veren dosyayı hangi sürecin kilitlediğini bulun.
              </p>
            </div>
            <button
              onClick={handlePickLockedFile}
              disabled={scanningLock}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              {scanningLock ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Dosya Seç & Kilidi Tara
            </button>
          </div>

          {lockedFile && (
            <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3 flex items-center justify-between gap-3">
              <span className="text-xs font-mono truncate">{lockedFile}</span>
              <button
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
                className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs font-semibold flex items-center gap-1 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" /> Çöpe Taşı
              </button>
            </div>
          )}

          {lockers.length > 0 && (
            <div className="space-y-2">
              {lockers.map((l) => (
                <div
                  key={l.pid}
                  className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold">{l.processName} <span className="font-mono text-[var(--text-muted)]">(PID {l.pid})</span></div>
                    <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">{l.exePath || l.appName}</div>
                  </div>
                  <button
                    onClick={() => handleUnlockProcess(l)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1 shrink-0"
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

      {confirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          onClick={() => setConfirmModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/15 bg-slate-900/95 shadow-2xl p-5 space-y-4 text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  confirmModal.tone === 'danger'
                    ? 'bg-rose-500/15 border-rose-500/35 text-rose-400'
                    : 'bg-amber-500/15 border-amber-500/35 text-amber-400'
                }`}
              >
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold leading-snug">{confirmModal.title}</h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">{confirmModal.description}</p>
              </div>
            </div>

            {confirmModal.bullets && confirmModal.bullets.length > 0 && (
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1">
                {confirmModal.bullets.map((b, i) => (
                  <div key={i} className="text-xs font-mono text-slate-200 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                    <span className="truncate">{b}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 transition"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className={`px-4 py-2 rounded-xl text-xs font-semibold text-white transition shadow-lg ${
                  confirmModal.tone === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                }`}
              >
                {confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
