import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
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

export const DriversPage: React.FC = () => {
  const { pushToast } = useApp();
  const [drivers, setDrivers] = useState<DriverEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');

  const [updateReport, setUpdateReport] = useState<DriverUpdateReport | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [installingUpdates, setInstallingUpdates] = useState(false);
  const [selectedUpdateIds, setSelectedUpdateIds] = useState<Set<string>>(new Set());
  const [updateLogs, setUpdateLogs] = useState<string[]>([]);
  const logContainerRef = useRef<HTMLDivElement>(null);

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
    return safeDrivers.filter((d) => {
      if (classFilter !== 'ALL' && d.deviceClass !== classFilter) return false;
      if (q) {
        const hay = `${d.deviceName} ${d.manufacturer} ${d.driverProvider} ${d.infName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [classFilter, safeDrivers, query]);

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
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        const next = new Set(selectedUpdateIds);
                        if (checked) next.delete(upd.id);
                        else next.add(upd.id);
                        setSelectedUpdateIds(next);
                      }}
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
        <div className="flex-1 min-w-[240px] flex items-center gap-2.5 px-3.5 rounded-xl glass-card focus-within:ring-2 focus-within:ring-blue-500/50">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            spellCheck={false}
            placeholder="Cihaz, üretici veya INF ara..."
            className="w-full bg-transparent py-2.5 text-sm outline-none caret-blue-400"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              title="Aramayı temizle"
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 transition shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl glass-card bg-slate-900/70 text-xs outline-none"
        >
          {classes.map((c) => (
            <option key={c} value={c}>
              {c === 'ALL' ? 'Tüm Sınıflar' : c}
            </option>
          ))}
        </select>
      </div>

      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="max-h-[calc(100vh-250px)] overflow-auto">
          {loading ? (
            <div className="p-10 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
              <Loader2 className="w-4 h-4 animate-spin" /> Sürücüler taranıyor...
            </div>
          ) : loadError ? (
            <div className="p-10 text-center text-sm text-rose-400">{loadError}</div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-[var(--text-muted)]">
              Eşleşen sürücü bulunamadı.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-900/80 backdrop-blur-md text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Cihaz Adı</th>
                  <th className="py-2.5 px-3 font-semibold">Sınıf</th>
                  <th className="py-2.5 px-3 font-semibold">Üretici</th>
                  <th className="py-2.5 px-3 font-semibold">Sürüm</th>
                  <th className="py-2.5 px-3 font-semibold">Tarih</th>
                  <th className="py-2.5 px-3 font-semibold">İmza</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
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
