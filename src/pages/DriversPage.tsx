import { ThemedSelect } from '../components/ThemedSelect';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  CheckSquare,
  Cpu,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import { DriverEntry, DriverUpdateReport } from '../types/smp';
import { formatBytes } from '../data/presets';
import { useApp } from '../context/AppContext';
import { CustomCheckbox } from '../components/CustomCheckbox';
import { LoadingRows, useListRows } from '../components/SkeletonLoader';

type SortKey =
  | 'deviceName'
  | 'deviceClass'
  | 'manufacturer'
  | 'driverVersion'
  | 'driverDate'
  | 'isSigned';

type SignedFilter = 'ALL' | 'SIGNED' | 'UNSIGNED';

export const DriversPage: React.FC = () => {
  const { pushToast, setPageActivity } = useApp();
  const [drivers, setDrivers] = useState<DriverEntry[]>([]);
  const loadingRows = useListRows(275, 49);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [signedFilter, setSignedFilter] = useState<SignedFilter>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('deviceName');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3 h-3 opacity-45 shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-blue-400 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-blue-400 shrink-0" />
    );
  };

  const [updateReport, setUpdateReport] = useState<DriverUpdateReport | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [installingUpdates, setInstallingUpdates] = useState(false);
  const [selectedUpdateIds, setSelectedUpdateIds] = useState<Set<string>>(new Set());
  const [updateLogs, setUpdateLogs] = useState<string[]>([]);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [lastBackupInfo, setLastBackupInfo] = useState<{ count: number; totalBytes: number; destDir: string } | null>(null);

  const handleBackupDrivers = async () => {
    if (!window.smp?.system?.selectFolder || !window.smp?.drivers?.backup) return;
    try {
      const folder = await window.smp.system.selectFolder();
      if (!folder) return;
      setBackingUp(true);
      setPageActivity('drivers', { status: 'running' });
      setUpdateLogs([]);
      const res = await window.smp.drivers.backup(folder);
      setPageActivity('drivers', { status: res.success ? 'done' : 'error' });
      if (res.success) {
        setLastBackupInfo({ count: res.count, totalBytes: res.totalBytes, destDir: res.destDir });
        pushToast('Sürücü yedeği tamamlandı', 'success', `${res.count} sürücü (${formatBytes(res.totalBytes)}) kaydedildi.`);
      } else {
        pushToast('Yedekleme başarısız', 'error', res.error);
      }
    } catch (error) {
      setPageActivity('drivers', { status: 'error' });
      pushToast('Yedekleme başarısız', 'error', error instanceof Error ? error.message : String(error));
    } finally {
      setBackingUp(false);
    }
  };

  const handleRestoreDrivers = async () => {
    if (!window.smp?.system?.selectFolder || !window.smp?.drivers?.restore) return;
    try {
      const folder = await window.smp.system.selectFolder();
      if (!folder) return;
      setRestoring(true);
      setPageActivity('drivers', { status: 'running' });
      setUpdateLogs([]);
      const res = await window.smp.drivers.restore(folder);
      setPageActivity('drivers', { status: res.success ? 'done' : 'error' });
      if (res.success) {
        pushToast('Sürücüler geri yüklendi', 'success', res.message);
        await loadDrivers();
      } else {
        pushToast('Geri yükleme başarısız', 'error', res.error);
      }
    } catch (error) {
      setPageActivity('drivers', { status: 'error' });
      pushToast('Geri yükleme başarısız', 'error', error instanceof Error ? error.message : String(error));
    } finally {
      setRestoring(false);
    }
  };

  const loadDrivers = async (notify = false) => {
    if (!window.smp) return;
    setLoading(true);
    setLoadError(null);
    try {
      const list = await window.smp.drivers.list();
      const safe = Array.isArray(list) ? list : [];
      setDrivers(safe);
      if (notify) pushToast('Sürücü listesi yenilendi', 'success', `${safe.length} imzalı sürücü listelendi.`);
    } catch (err) {
      setDrivers([]);
      setLoadError((err as Error)?.message || 'Sürücü listesi okunamadı.');
      pushToast('Sürücü taraması başarısız', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDrivers();
  }, []);

  useEffect(() => {
    if (!window.smp?.drivers?.onLog) return;
    const unsub = window.smp.drivers.onLog((line) => {
      setUpdateLogs((prev) => [...prev.slice(-200), line]);
    });
    return () => {
      unsub?.();
    };
  }, []);

  useEffect(() => {
    const el = logContainerRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 64) {
      el.scrollTop = el.scrollHeight;
    }
  }, [updateLogs]);

  const handleCheckUpdates = async () => {
    if (!window.smp?.drivers?.checkUpdates) return;
    setCheckingUpdates(true);
    setUpdateLogs([]);
    try {
      const report = await window.smp.drivers.checkUpdates();
      setUpdateReport(report);
      const pending = Array.isArray(report?.pendingUpdates) ? report.pendingUpdates : [];
      setSelectedUpdateIds(new Set(pending.map((u) => u.id)));
      if (report?.error) {
        pushToast('Sürücü güncelleme uyarısı', 'warning', report.error);
      } else if (pending.length > 0) {
        pushToast(
          'Güncellemeler bulundu',
          'info',
          `${pending.length} sürücü güncellemesi mevcut.`
        );
      } else {
        pushToast('Sürücüler güncel', 'success', 'Bekleyen Windows Update sürücüsü yok.');
      }
    } catch (err) {
      pushToast(
        'Güncelleme taraması başarısız',
        'error',
        (err as Error)?.message || 'Windows Update sorgulanamadı.'
      );
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleInstallSelected = async () => {
    if (!window.smp?.drivers?.installUpdates || selectedUpdateIds.size === 0) return;
    setInstallingUpdates(true);
    try {
      const res = await window.smp.drivers.installUpdates(Array.from(selectedUpdateIds));
      if (res?.success) {
        pushToast(
          'Sürücü güncellemeleri tamamlandı',
          'success',
          `${res.installedCount ?? 0} sürücü güncellendi.`
        );
        await loadDrivers();
        await handleCheckUpdates();
      } else {
        pushToast('Güncelleme tamamlanamadı', 'warning', res?.message);
      }
    } catch (err) {
      pushToast(
        'Güncelleme hatası',
        'error',
        (err as Error)?.message || 'Sürücüler kurulurken hata oluştu.'
      );
    } finally {
      setInstallingUpdates(false);
    }
  };

  const handleOpenOptionalUpdates = async () => {
    try {
      await window.smp?.drivers?.openOptionalUpdates();
    } catch {
      pushToast('Ayarlar açılamadı', 'error');
    }
  };

  const pendingUpdates = useMemo(
    () => (Array.isArray(updateReport?.pendingUpdates) ? updateReport!.pendingUpdates : []),
    [updateReport]
  );

  const problemDevices = useMemo(
    () => (Array.isArray(updateReport?.problemDevices) ? updateReport!.problemDevices : []),
    [updateReport]
  );

  const biosInfo = updateReport?.bios;

  const allUpdatesSelected =
    pendingUpdates.length > 0 && pendingUpdates.every((u) => selectedUpdateIds.has(u.id));
  const toggleAllUpdates = () => {
    if (allUpdatesSelected) {
      setSelectedUpdateIds(new Set());
    } else {
      setSelectedUpdateIds(new Set(pendingUpdates.map((u) => u.id)));
    }
  };

  const safeDrivers = Array.isArray(drivers) ? drivers : [];

  const classes = useMemo(() => {
    const s = new Set(safeDrivers.map((d) => d.deviceClass || 'OTHER'));
    return ['ALL', ...Array.from(s).sort()];
  }, [safeDrivers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = safeDrivers.filter((d) => {
      if (classFilter !== 'ALL' && d.deviceClass !== classFilter) return false;
      if (signedFilter === 'SIGNED' && !d.isSigned) return false;
      if (signedFilter === 'UNSIGNED' && d.isSigned) return false;
      if (q) {
        const hay = `${d.deviceName} ${d.manufacturer} ${d.driverProvider} ${d.infName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === 'isSigned') {
        return (Number(a.isSigned) - Number(b.isSigned)) * mult;
      }
      if (sortKey === 'driverDate') {
        const ta = a.driverDate ? Date.parse(a.driverDate) : 0;
        const tb = b.driverDate ? Date.parse(b.driverDate) : 0;
        if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) {
          return (ta - tb) * mult;
        }
        return (a.driverDate || '').localeCompare(b.driverDate || '', 'tr', { numeric: true }) * mult;
      }
      const va =
        sortKey === 'manufacturer'
          ? a.driverProvider || a.manufacturer || ''
          : a[sortKey] || '';
      const vb =
        sortKey === 'manufacturer'
          ? b.driverProvider || b.manufacturer || ''
          : b[sortKey] || '';
      return va.localeCompare(vb, 'tr', { numeric: true, sensitivity: 'base' }) * mult;
    });
  }, [classFilter, safeDrivers, query, signedFilter, sortKey, sortDir]);

  const exportCsv = async () => {
    const header = 'Cihaz,Sinif,Uretici,SurucuSurumu,Tarih,INF,Imzali';
    const rows = filtered.map(
      (d) =>
        `"${d.deviceName.replace(/"/g, '""')}","${d.deviceClass}","${d.manufacturer}","${d.driverVersion}","${d.driverDate}","${d.infName}","${d.isSigned ? 'Evet' : 'Hayir'}"`
    );
    const res = await window.smp?.drivers.export([header, ...rows].join('\n'), 'csv');
    if (res?.saved) pushToast('CSV kaydedildi', 'success', res.path);
  };

  const exportJson = async () => {
    const res = await window.smp?.drivers.export(JSON.stringify(filtered, null, 2), 'json');
    if (res?.saved) pushToast('JSON kaydedildi', 'success', res.path);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Sürücü Envanteri</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {filtered.length} / {drivers.length} imzalı Windows sürücüsü listeleniyor
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleOpenOptionalUpdates}
            className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 hover:border-blue-500/40"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Windows İsteğe Bağlı Güncellemeler
          </button>
          <button
            onClick={exportCsv}
            className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            onClick={exportJson}
            className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> JSON
          </button>
          <button
            onClick={() => loadDrivers(true)}
            disabled={loading}
            className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Yenile
          </button>
          <button
            onClick={handleCheckUpdates}
            disabled={checkingUpdates || installingUpdates}
            className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-glow disabled:opacity-50 transition"
          >
            {checkingUpdates ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            Güncelleme Tara
          </button>
        </div>
      </div>

      {/* Driver Backup & Restore Center */}
      <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold flex items-center gap-2">
            <Download className="w-4 h-4 text-emerald-500" />
            <span>Sürücü Yedekleme & Geri Yükleme Merkezi</span>
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {lastBackupInfo
              ? `Son yedek: ${lastBackupInfo.count} sürücü (${formatBytes(lastBackupInfo.totalBytes)}) · ${lastBackupInfo.destDir}`
              : 'Format öncesi tüm sürücüleri tek klasöre yedekleyin (Export-WindowsDriver) veya yedekten yükleyin (pnputil).'}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            data-sel-btn=""
            onClick={handleBackupDrivers}
            disabled={backingUp || restoring}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition"
          >
            {backingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Tüm Sürücüleri Yedekle
          </button>
          <button
            onClick={handleRestoreDrivers}
            disabled={backingUp || restoring}
            className="glass-card px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-blue-500/40 disabled:opacity-50 transition"
          >
            {restoring ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Yedekten Geri Yükle
          </button>
        </div>
      </div>

      {/* Advisory Cards: BIOS Age & PnP Problem Devices */}
      {(biosInfo || problemDevices.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {biosInfo && (
            <div
              className={`glass-card rounded-2xl p-4 flex items-start gap-3 ${
                biosInfo.isOutdated ? 'border-amber-500/40 bg-amber-500/10' : 'border-emerald-500/30'
              }`}
            >
              <Cpu
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  biosInfo.isOutdated ? 'text-amber-400' : 'text-emerald-400'
                }`}
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold">
                  BIOS Bilgisi{' '}
                  {biosInfo.isOutdated && (
                    <span className="text-amber-300">· Güncelleme Önerilir</span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  {[biosInfo.vendor, biosInfo.version].filter(Boolean).join(' ') || 'Bilinmiyor'}
                  {biosInfo.releaseDate ? ` · Tarih: ${biosInfo.releaseDate}` : ''}
                  {typeof biosInfo.ageYears === 'number'
                    ? ` (${biosInfo.ageYears.toFixed(1)} yıllık)`
                    : ''}
                </p>
              </div>
            </div>
          )}

          {problemDevices.length > 0 && (
            <div className="glass-card rounded-2xl p-4 border-rose-500/40 bg-rose-500/10 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-rose-300">
                  Sorunlu PnP Aygıtları ({problemDevices.length})
                </div>
                <ul className="mt-1 space-y-0.5 text-[11px] text-[var(--text-secondary)] max-h-24 overflow-y-auto">
                  {problemDevices.map((dev, idx) => (
                    <li key={`${dev.instanceId || dev.deviceName}-${idx}`} className="truncate">
                      • {dev.deviceName}
                      {dev.status ? ` (${dev.status})` : ''}
                      {typeof dev.errorCode === 'number' ? ` · Kod ${dev.errorCode}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pending Windows Update Drivers */}
      {(pendingUpdates.length > 0 || updateLogs.length > 0) && (
        <div className="glass-card rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-display font-bold">
                Bekleyen Sürücü Güncellemeleri ({pendingUpdates.length})
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Windows Update üzerinden algılanan sürücüler
              </p>
            </div>
            {pendingUpdates.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  onClick={toggleAllUpdates}
                  className="glass-card px-2.5 py-1.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5"
                >
                  {allUpdatesSelected ? (
                    <>
                      <Square className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      Tümünü Kaldır
                    </>
                  ) : (
                    <>
                      <CheckSquare className="w-3.5 h-3.5 text-blue-400" />
                      Tümünü Seç
                    </>
                  )}
                </button>
                <button
                  onClick={handleInstallSelected}
                  disabled={installingUpdates || selectedUpdateIds.size === 0}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 transition"
                >
                  {installingUpdates ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Seçili Sürücüleri Güncelle ({selectedUpdateIds.size})
                </button>
              </div>
            )}
          </div>

          {pendingUpdates.length > 0 && (
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {pendingUpdates.map((upd) => {
                const checked = selectedUpdateIds.has(upd.id);
                return (
                  <label
                    key={upd.id}
                    className={`flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer text-xs transition ${
                      checked
                        ? 'bg-blue-500/10 border-blue-500/35'
                        : 'bg-white/5 border-[var(--border-subtle)] hover:bg-white/10'
                    }`}
                  >
                    <CustomCheckbox
                      checked={checked}
                      onChange={() => {
                        const next = new Set(selectedUpdateIds);
                        if (checked) next.delete(upd.id);
                        else next.add(upd.id);
                        setSelectedUpdateIds(next);
                      }}
                      tone="cyan"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold truncate">{upd.title}</div>
                      <div className="text-[10px] text-[var(--text-muted)] truncate">
                        {[upd.provider, upd.driverClass, upd.version ? `v${upd.version}` : '', upd.driverDate]
                          .filter(Boolean)
                          .join(' · ') || upd.description || 'Windows Update Sürücüsü'}
                      </div>
                    </div>
                    {typeof upd.sizeBytes === 'number' && upd.sizeBytes > 0 && (
                      <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                        {formatBytes(upd.sizeBytes)}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          )}

          {updateLogs.length > 0 && (
            <div className="rounded-xl bg-black/50 border border-[var(--border-subtle)] p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-blue-300 mb-1.5">
                <Terminal className="w-3.5 h-3.5" /> Canlı Güncelleme Günlüğü
              </div>
              <div
                ref={logContainerRef}
                className="max-h-36 overflow-y-auto font-mono text-[10px] space-y-0.5 text-slate-300"
              >
                {updateLogs.map((line, i) => (
                  <div key={i} className="leading-relaxed break-words">
                    {line}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Search + Class Filter */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[240px] h-9 flex items-center gap-2 px-3 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus-within:border-[var(--sel-border)] transition">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] opacity-70 shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            spellCheck={false}
            placeholder="Cihaz, üretici veya INF ara..."
            className="w-full bg-transparent py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              title="Aramayı temizle"
              className="p-0.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 transition shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <ThemedSelect
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="h-9 px-3 rounded-xl glass-card text-xs outline-none"
        >
          {classes.map((c) => (
            <option key={c} value={c}>
              {c === 'ALL' ? 'Tüm Sınıflar' : c}
            </option>
          ))}
        </ThemedSelect>

        {/* Signed Filter Segmented Buttons */}
        <div className="flex items-center p-1 rounded-xl glass-card gap-0.5">
          {([
            ['ALL', 'Tümü'],
            ['SIGNED', 'İmzalı'],
            ['UNSIGNED', 'İmzasız'],
          ] as const).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setSignedFilter(val)}
              data-sel-active={signedFilter === val ? '1' : '0'}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer border ${
                signedFilter === val
                  ? 'bg-[var(--sel-bg)] text-[var(--sel-fg)] border-[var(--sel-border)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/5 border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="max-h-[calc(100vh-250px)] overflow-auto">
          {!loading && loadError ? (
            <div className="p-10 text-center text-sm text-rose-400">{loadError}</div>
          ) : !loading && filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-[var(--text-muted)]">
              Eşleşen sürücü bulunamadı.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[var(--bg-card)] text-[var(--text-secondary)] border-b border-[var(--border-subtle)] dark:border-[#272A30] select-none">
                <tr>
                  <th
                    onClick={() => handleSort('deviceName')}
                    className="py-2.5 px-4 font-semibold cursor-pointer hover:text-[var(--text-primary)] transition"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      Cihaz Adı {renderSortIcon('deviceName')}
                    </span>
                  </th>
                  <th
                    onClick={() => handleSort('deviceClass')}
                    className="py-2.5 px-3 font-semibold cursor-pointer hover:text-[var(--text-primary)] transition"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      Sınıf {renderSortIcon('deviceClass')}
                    </span>
                  </th>
                  <th
                    onClick={() => handleSort('manufacturer')}
                    className="py-2.5 px-3 font-semibold cursor-pointer hover:text-[var(--text-primary)] transition"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      Üretici {renderSortIcon('manufacturer')}
                    </span>
                  </th>
                  <th
                    onClick={() => handleSort('driverVersion')}
                    className="py-2.5 px-3 font-semibold cursor-pointer hover:text-[var(--text-primary)] transition"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      Sürüm {renderSortIcon('driverVersion')}
                    </span>
                  </th>
                  <th
                    onClick={() => handleSort('driverDate')}
                    className="py-2.5 px-3 font-semibold cursor-pointer hover:text-[var(--text-primary)] transition"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      Tarih {renderSortIcon('driverDate')}
                    </span>
                  </th>
                  <th
                    onClick={() => handleSort('isSigned')}
                    className="py-2.5 px-3 font-semibold cursor-pointer hover:text-[var(--text-primary)] transition"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      İmza {renderSortIcon('isSigned')}
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {loading && !filtered.length && <LoadingRows count={loadingRows} label="Sürücüler taranıyor…" columns={["70%","60%","55%","65%","58%","42%"]}/>}
                {filtered.map((d, i) => (
                  <tr key={`${d.infName}-${i}`} className="hover:bg-white/5 transition">
                    <td className="py-2.5 px-4 font-medium max-w-[280px] truncate">{d.deviceName}</td>
                    <td className="py-2.5 px-3 text-[var(--text-muted)]">{d.deviceClass}</td>
                    <td className="py-2.5 px-3 text-[var(--text-secondary)] max-w-[160px] truncate">
                      {d.driverProvider || d.manufacturer || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">{d.driverVersion}</td>
                    <td className="py-2.5 px-3 text-[var(--text-muted)] tabular-nums">
                      {d.driverDate || '—'}
                    </td>
                    <td className="py-2.5 px-3">
                      {d.isSigned ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Evet
                        </span>
                      ) : (
                        <span className="text-amber-400">İmzasız</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
