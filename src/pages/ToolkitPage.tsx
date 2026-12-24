import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  HardDrive,
  Loader2,
  Lock,
  Menu as MenuIcon,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  Usb,
  Wrench,
} from 'lucide-react';
import {
  ContextMenuState,
  FileLockerEntry,
  IsoCopyProgress,
  UsbDriveInfo,
  VentoyReleaseInfo,
} from '../types/smp';
import { formatBytes } from '../data/presets';
import { useApp } from '../context/AppContext';

export const ToolkitPage: React.FC = () => {
  const { pushToast, catalog, isAppInstalled, addManyToQueue, updateSettings, setActivePage } = useApp();
  const [tab, setTab] = useState<'usb' | 'lock' | 'context' | 'backup'>('usb');

  // USB & Ventoy state
  const [usbDrives, setUsbDrives] = useState<UsbDriveInfo[]>([]);
  const [selectedDisks, setSelectedDisks] = useState<Set<number>>(new Set());
  const [ventoyInfo, setVentoyInfo] = useState<VentoyReleaseInfo | null>(null);
  const [loadingUsb, setLoadingUsb] = useState(false);
  const [ventoyProgress, setVentoyProgress] = useState<{ percent: number; status: string } | null>(null);
  const [installingVentoy, setInstallingVentoy] = useState(false);
  const [launchingVentoy, setLaunchingVentoy] = useState(false);
  const [isoProgress, setIsoProgress] = useState<IsoCopyProgress | null>(null);

  // Rufus + Ventoy native install options
  const [ventoyMode, setVentoyMode] = useState<'install' | 'update'>('install');
  const [partitionStyle, setPartitionStyle] = useState<'GPT' | 'MBR'>('GPT');
  const [fileSystem, setFileSystem] = useState<'EXFAT' | 'NTFS' | 'FAT32'>('EXFAT');
  const [secureBoot, setSecureBoot] = useState(true);
  const [nonDestructive, setNonDestructive] = useState(false);
  const [bypassWin11Check, setBypassWin11Check] = useState(true);
  const [bypassWin11Nro, setBypassWin11Nro] = useState(true);

  // OS Download selector (no MCT jargon!)
  const [selectedOs, setSelectedOs] = useState<'win11-tool' | 'win10-tool' | 'win11-page' | 'win10-page' | 'ubuntu' | 'mint'>('win11-tool');
  const [downloadingOs, setDownloadingOs] = useState(false);

  // LockHunter state
  const [lockedFile, setLockedFile] = useState<string>('');
  const [lockers, setLockers] = useState<FileLockerEntry[]>([]);
  const [scanningLock, setScanningLock] = useState(false);

  // Context Menu state
  const [ctxState, setCtxState] = useState<ContextMenuState | null>(null);
  const [ctxQuery, setCtxQuery] = useState('');
  const [loadingCtx, setLoadingCtx] = useState(false);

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

  useEffect(() => {
    if (tab === 'usb') loadUsb();
    if (tab === 'context') loadContextMenu();
  }, [tab, loadUsb, loadContextMenu]);

  useEffect(() => {
    const u1 = window.smp?.usb?.onVentoyProgress((ev) => setVentoyProgress(ev));
    const u2 = window.smp?.usb?.onIsoProgress((ev) => setIsoProgress(ev));
    return () => {
      u1?.();
      u2?.();
    };
  }, []);

  const handleInstallVentoy = async () => {
    if (!window.smp?.usb) return;
    const diskNumbers = Array.from(selectedDisks);
    if (diskNumbers.length === 0) {
      pushToast('USB bellek seçin', 'warning', 'Önce en az bir USB bellek işaretleyin.');
      return;
    }
    if (ventoyMode === 'install' && !nonDestructive) {
      const names = usbDrives
        .filter((d) => diskNumbers.includes(d.diskNumber))
        .map((d) => `• ${d.model} (${formatBytes(d.sizeBytes)})`)
        .join('\n');
      const ok = window.confirm(
        `DİKKAT: Seçili ${diskNumbers.length} USB bellekteki TÜM VERİLER SİLİNECEK ve Ventoy kurulacak:\n\n${names}\n\nDevam etmek istiyor musunuz?`
      );
      if (!ok) return;
    }
    setInstallingVentoy(true);
    setVentoyProgress({ percent: 0, status: 'Hazırlanıyor...' });
    try {
      const res = await window.smp.usb.installVentoy({
        diskNumbers,
        mode: ventoyMode,
        partitionStyle,
        fileSystem,
        secureBoot,
        nonDestructive,
        bypassWin11Check,
        bypassWin11Nro,
      });
      if (res.success) {
        pushToast(
          'Ventoy kurulumu tamamlandı!',
          'success',
          `${res.succeeded.length} USB bellek hazır (${partitionStyle} · ${fileSystem}).`
        );
        await loadUsb();
      } else {
        const errMsg = res.failed.map((f) => `USB #${f.diskNumber}: ${f.error}`).join(' · ');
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

  const handleDownloadSelectedOs = async () => {
    if (!window.smp?.usb) return;
    if (selectedOs === 'win11-tool' || selectedOs === 'win10-tool') {
      const osVer = selectedOs === 'win11-tool' ? 'win11' : 'win10';
      setDownloadingOs(true);
      setVentoyProgress({ percent: 0, status: 'Resmi Microsoft aracı indiriliyor...' });
      try {
        const res = await window.smp.usb.downloadWindowsTool(osVer);
        if (res.success) {
          pushToast(
            'Resmi Microsoft aracı başlatıldı',
            'success',
            res.filePath || 'İndirilenler klasörüne kaydedildi.'
          );
        } else {
          pushToast('İndirme başarısız', 'error', res.error);
        }
      } finally {
        setDownloadingOs(false);
      }
      return;
    }
    const pageMap = {
      'win11-page': 'win11',
      'win10-page': 'win10',
      ubuntu: 'ubuntu',
      mint: 'mint',
    } as const;
    await window.smp.usb.openOsPage(pageMap[selectedOs]);
    pushToast('Resmi indirme sayfası açıldı', 'info');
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

  const handleUnlockProcess = async (locker: FileLockerEntry) => {
    if (!window.smp?.monitor) return;
    const ok = window.confirm(`"${locker.processName}" (PID: ${locker.pid}) sürecini sonlandırıp kilidi açmak istiyor musunuz?`);
    if (!ok) return;
    const res = await window.smp.monitor.killProcess(locker.pid);
    if (res.success) {
      setLockers((prev) => prev.filter((l) => l.pid !== locker.pid));
      pushToast('Kilit açıldı', 'success', `${locker.processName} sonlandırıldı.`);
    } else {
      pushToast('Kilit açılamadı', 'error', res.error);
    }
  };

  const handleToggleClassicMenu = async () => {
    if (!window.smp?.toolkit || !ctxState) return;
    const next = !ctxState.win11ClassicEnabled;
    const res = await window.smp.toolkit.setClassicMenu(next);
    if (res.success) {
      setCtxState({ ...ctxState, win11ClassicEnabled: next });
      pushToast(
        'Sağ tık menüsü güncellendi',
        'success',
        next ? 'Klasik Windows 10 tarzı aktif (Explorer yeniden başlatınca görünür).' : 'Modern Windows 11 menüsü aktif.'
      );
    } else {
      pushToast('Değiştirilemedi', 'warning', res.error);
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
                <span>1. USB Bellekleri Seç ({selectedDisks.size} / {usbDrives.length})</span>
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
                    <label
                      key={d.diskNumber}
                      className={`rounded-xl border p-3 flex items-center gap-3 cursor-pointer transition ${
                        checked
                          ? 'bg-emerald-500/10 border-emerald-500/40'
                          : 'bg-white/[0.03] border-[var(--border-subtle)] hover:border-emerald-500/30'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = new Set(selectedDisks);
                          if (checked) next.delete(d.diskNumber);
                          else next.add(d.diskNumber);
                          setSelectedDisks(next);
                        }}
                        className="accent-emerald-500 w-4 h-4 shrink-0"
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
                    </label>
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
                  <span>2. Doğrudan Ventoy Kurulumu & Rufus Seçenekleri</span>
                  {ventoyInfo && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300">
                      {ventoyInfo.tagName}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Ayrı program açmadan doğrudan uygulama içinden tek veya çoklu USB&apos;ye Ventoy kurun ve Windows 11 bypass ayarlarını otomatik yazın.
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

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--text-secondary)]">İşlem Türü</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    ['install', 'Yeni Kur'],
                    ['update', 'Güncelle'],
                  ] as const).map(([m, label]) => (
                    <button
                      key={m}
                      onClick={() => setVentoyMode(m)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                        ventoyMode === m
                          ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-700 dark:text-cyan-300'
                          : 'glass-card text-[var(--text-secondary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--text-secondary)]">Bölümleme Stili</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    ['GPT', 'GPT (UEFI)'],
                    ['MBR', 'MBR (BIOS)'],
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
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--text-secondary)]">Dosya Sistemi</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['EXFAT', 'NTFS', 'FAT32'] as const).map((fs) => (
                    <button
                      key={fs}
                      disabled={ventoyMode === 'update'}
                      onClick={() => setFileSystem(fs)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold border transition disabled:opacity-40 ${
                        fileSystem === fs
                          ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
                          : 'glass-card text-[var(--text-secondary)]'
                      }`}
                    >
                      {fs}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={secureBoot}
                  onChange={(e) => setSecureBoot(e.target.checked)}
                  className="accent-cyan-500"
                />
                <span>Secure Boot desteği (UEFI önerilen)</span>
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={nonDestructive}
                  onChange={(e) => setNonDestructive(e.target.checked)}
                  className="accent-cyan-500"
                />
                <span>Verileri korumaya çalış (Tahribatsız kurulum)</span>
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={bypassWin11Check}
                  onChange={(e) => setBypassWin11Check(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Win 11 TPM 2.0 / Secure Boot / 4 GB RAM kontrolünü atla</span>
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={bypassWin11Nro}
                  onChange={(e) => setBypassWin11Nro(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Win 11 Microsoft hesabı zorunluluğunu atla (Yerel hesap)</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleInstallVentoy}
                disabled={installingVentoy || selectedDisks.size === 0}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold flex items-center gap-2 shadow-glow disabled:opacity-45"
              >
                {installingVentoy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Usb className="w-4 h-4" />}
                {ventoyMode === 'update'
                  ? `Seçili USB'leri Güncelle (${selectedDisks.size})`
                  : `Seçili USB'lere Ventoy Kur (${selectedDisks.size})`}
              </button>
            </div>

            {ventoyProgress && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono">
                  <span>{ventoyProgress.status}</span>
                  <span>%{ventoyProgress.percent}</span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-400 via-blue-500 to-emerald-400 transition-all"
                    style={{ width: `${ventoyProgress.percent}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Step 3: OS Selector & Multi-USB ISO Copy */}
          <div className="glass-card rounded-2xl p-4 space-y-3">
            <div>
              <div className="text-sm font-semibold">3. İşletim Sistemi Seç & İndir / USB&apos;lere Kopyala</div>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                Kurmak istediğiniz Windows veya Linux sürümünü işaretleyip tek tıkla indirin. Hazır `.ISO` dosyanız varsa seçili tüm USB belleklere aynı anda kopyalayın.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {([
                {
                  id: 'win11-tool',
                  title: 'Windows 11 Resmi ISO Oluşturucu',
                  desc: 'Microsoft aracını uygulama içinden otomatik indirip başlatır',
                },
                {
                  id: 'win10-tool',
                  title: 'Windows 10 Resmi ISO Oluşturucu',
                  desc: 'Microsoft aracını uygulama içinden otomatik indirip başlatır',
                },
                {
                  id: 'win11-page',
                  title: 'Windows 11 Doğrudan ISO Sayfası',
                  desc: 'Microsoft resmi web sitesinden ham .ISO dosyası indir',
                },
                {
                  id: 'win10-page',
                  title: 'Windows 10 Doğrudan ISO Sayfası',
                  desc: 'Microsoft resmi web sitesinden ham .ISO dosyası indir',
                },
                {
                  id: 'ubuntu',
                  title: 'Ubuntu Desktop LTS',
                  desc: 'Resmi Ubuntu Linux ISO indirme sayfası',
                },
                {
                  id: 'mint',
                  title: 'Linux Mint',
                  desc: 'Resmi Linux Mint ISO indirme sayfası',
                },
              ] as const).map((opt) => {
                const active = selectedOs === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => setSelectedOs(opt.id)}
                    className={`rounded-xl border p-3 text-left transition flex items-start gap-2.5 ${
                      active
                        ? 'bg-blue-500/15 border-blue-500/45'
                        : 'bg-white/[0.02] border-[var(--border-subtle)] hover:border-blue-500/30'
                    }`}
                  >
                    <input
                      type="radio"
                      checked={active}
                      onChange={() => setSelectedOs(opt.id)}
                      className="mt-0.5 accent-blue-500"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold">{opt.title}</div>
                      <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{opt.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
              <button
                onClick={handleDownloadSelectedOs}
                disabled={downloadingOs}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                {downloadingOs ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : selectedOs.endsWith('-tool') ? (
                  <Download className="w-3.5 h-3.5" />
                ) : (
                  <ExternalLink className="w-3.5 h-3.5" />
                )}
                Seçili Sürümü İndir
              </button>
              <button
                onClick={handleCopyIso}
                disabled={selectedDisks.size === 0}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                Bilgisayardan .ISO Seç & Seçili USB&apos;lere Kopyala
              </button>
            </div>

            {isoProgress && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="truncate">{isoProgress.fileName}</span>
                  <span>
                    %{isoProgress.percent} ({formatBytes(isoProgress.copiedBytes)} / {formatBytes(isoProgress.totalBytes)})
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-400 to-cyan-500 transition-all"
                    style={{ width: `${isoProgress.percent}%` }}
                  />
                </div>
              </div>
            )}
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
              aria-checked={Boolean(ctxState?.win11ClassicEnabled)}
              onClick={handleToggleClassicMenu}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="glass-card rounded-2xl p-5 space-y-3">
            <div className="text-sm font-bold flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-400" />
              Detaylı Sistem Raporu (HTML / PDF)
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              CPU, GPU, RAM, S.M.A.R.T. disk sağlığı, gizlilik skoru, sürücü sayısı ve ağ bilgilerini tek tıkla şık bir HTML raporu olarak kaydeder. Açılan sayfada <strong>Ctrl+P</strong> ile PDF olarak kaydedebilirsiniz.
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
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Kurulu uygulama listenizi (`winget export`), uygulama ayarlarınızı ve gizlilik tercihlerinizi tek klasörde yedekler. İsterseniz sürücüleri de pakete dahil eder.
            </p>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={includeDrivers}
                onChange={(e) => setIncludeDrivers(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Sürücüleri de yedeğe dahil et (Export-WindowsDriver)</span>
            </label>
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
      )}
    </div>
  );
};
