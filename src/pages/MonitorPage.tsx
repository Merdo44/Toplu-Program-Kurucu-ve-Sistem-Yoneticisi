import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  Cpu,
  FolderOpen,
  HardDrive,
  Loader2,
  MemoryStick,
  Pause,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Thermometer,
  Trash2,
  Zap,
} from 'lucide-react';
import { ProcessEntry, RamCleanResult, SensorSnapshot } from '../types/smp';
import { formatBytes } from '../data/presets';
import { useApp } from '../context/AppContext';

const Sparkline: React.FC<{ data: number[]; color: string; max?: number }> = ({
  data,
  color,
  max = 100,
}) => {
  const width = 220;
  const height = 44;
  if (data.length < 2) {
    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-11 opacity-40">
        <line
          x1={0}
          y1={height - 4}
          x2={width}
          y2={height - 4}
          stroke={color}
          strokeWidth={1.5}
          strokeDasharray="3 3"
        />
      </svg>
    );
  }
  const safeMax = Math.max(max, ...data, 1);
  const step = width / Math.max(1, data.length - 1);
  const points = data.map((v, i) => {
    const x = i * step;
    const y = height - 4 - Math.min(1, Math.max(0, v / safeMax)) * (height - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `0,${height} ${points.join(' ')} ${width},${height}`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-11 overflow-visible">
      <polygon points={area} fill={color} fillOpacity={0.14} />
      <polyline
        points={points.join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
};

function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d > 0 ? `${d}g ${h}s ${m}d` : `${h}s ${m}d`;
}

export const MonitorPage: React.FC = () => {
  const { pushToast } = useApp();
  const [tab, setTab] = useState<'sensors' | 'processes'>('sensors');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [sensors, setSensors] = useState<SensorSnapshot | null>(null);
  const [cpuHist, setCpuHist] = useState<number[]>([]);
  const [gpuTempHist, setGpuTempHist] = useState<number[]>([]);
  const [ramHist, setRamHist] = useState<number[]>([]);

  const [processes, setProcesses] = useState<ProcessEntry[]>([]);
  const [loadingProcs, setLoadingProcs] = useState(false);
  const [procQuery, setProcQuery] = useState('');
  const [sortBy, setSortBy] = useState<'memory' | 'cpu' | 'name'>('memory');
  const [killingPid, setKillingPid] = useState<number | null>(null);
  const [cleaningRam, setCleaningRam] = useState(false);
  const [lastRamClean, setLastRamClean] = useState<RamCleanResult | null>(null);

  const loadSensors = useCallback(async () => {
    if (!window.smp?.monitor) return;
    try {
      const snap = await window.smp.monitor.sensors();
      setSensors(snap);
      setCpuHist((prev) => [...prev.slice(-29), snap.cpuUsagePercent]);
      setRamHist((prev) => [...prev.slice(-29), snap.ramUsedPercent]);
      if (snap.gpu) {
        setGpuTempHist((prev) => [...prev.slice(-29), snap.gpu!.tempC]);
      }
    } catch {}
  }, []);

  const loadProcesses = useCallback(async () => {
    if (!window.smp?.monitor) return;
    setLoadingProcs(true);
    try {
      const list = await window.smp.monitor.processes();
      setProcesses(Array.isArray(list) ? list : []);
    } catch {
      pushToast('Süreç listesi alınamadı', 'error');
    } finally {
      setLoadingProcs(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadSensors();
    if (!autoRefresh) return;
    const t = setInterval(loadSensors, 2000);
    return () => clearInterval(t);
  }, [autoRefresh, loadSensors]);

  useEffect(() => {
    if (tab === 'processes') {
      loadProcesses();
    }
  }, [tab, loadProcesses]);

  const handleCleanRam = async () => {
    if (!window.smp?.monitor) return;
    setCleaningRam(true);
    try {
      const res = await window.smp.monitor.cleanRam();
      setLastRamClean(res);
      if (res.success) {
        pushToast(
          'Standby RAM temizlendi',
          'success',
          `${formatBytes(res.freedBytes)} boşaltıldı (${res.trimmedProcesses} süreç).`
        );
        loadSensors();
        if (tab === 'processes') loadProcesses();
      } else {
        pushToast('RAM temizlenemedi', 'warning', res.error);
      }
    } finally {
      setCleaningRam(false);
    }
  };

  const handleKill = async (proc: ProcessEntry) => {
    if (!window.smp?.monitor) return;
    const ok = window.confirm(
      `"${proc.name}" (PID: ${proc.pid}) sürecini zorla sonlandırmak istiyor musunuz?\nKaydedilmemiş veriler kaybolabilir.`
    );
    if (!ok) return;
    setKillingPid(proc.pid);
    try {
      const res = await window.smp.monitor.killProcess(proc.pid);
      if (res.success) {
        setProcesses((prev) => prev.filter((p) => p.pid !== proc.pid));
        pushToast('Süreç sonlandırıldı', 'success', `${proc.name} (PID ${proc.pid})`);
      } else {
        pushToast('Süreç sonlandırılamadı', 'error', res.error);
      }
    } finally {
      setKillingPid(null);
    }
  };

  const filteredProcs = useMemo(() => {
    const q = procQuery.trim().toLowerCase();
    const base = q
      ? processes.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            String(p.pid).includes(q) ||
            (p.description || '').toLowerCase().includes(q)
        )
      : processes;
    return [...base].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'cpu') return b.cpuSeconds - a.cpuSeconds;
      return b.memoryBytes - a.memoryBytes;
    });
  }, [processes, procQuery, sortBy]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight flex items-center gap-2.5">
            <Activity className="w-6 h-6 text-cyan-500" />
            Sistem İzleyici & RAM Temizleyici
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            HWiNFO / Core Temp tarzı canlı sensörler, süreç yönetimi ve tek tıkla Standby RAM boşaltma.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setAutoRefresh((v) => !v)}
            className="glass-card px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-cyan-500/40 transition"
          >
            {autoRefresh ? (
              <>
                <Pause className="w-3.5 h-3.5 text-emerald-500" /> Canlı (2 sn)
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 text-amber-500" /> Duraklatıldı
              </>
            )}
          </button>
          <button
            onClick={handleCleanRam}
            disabled={cleaningRam}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold flex items-center gap-2 shadow-glow disabled:opacity-50 transition"
          >
            {cleaningRam ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            Standby RAM Temizle
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2">
        {(
          [
            { id: 'sensors', label: 'Sensörler & Sıcaklık', icon: Thermometer },
            { id: 'processes', label: 'Süreçler & Bellek', icon: MemoryStick },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 border transition ${
                active
                  ? 'bg-blue-500/20 border-blue-500/40 text-blue-700 dark:text-blue-300'
                  : 'glass-card text-[var(--text-secondary)] hover:border-blue-500/30'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {lastRamClean && lastRamClean.success && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card rounded-2xl p-3.5 border-emerald-500/30 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <span className="font-semibold text-emerald-700 dark:text-emerald-300">
            ✓ {formatBytes(lastRamClean.freedBytes)} bellek boşaltıldı ({lastRamClean.trimmedProcesses} süreç optimize edildi)
          </span>
          <span className="font-mono text-[var(--text-secondary)]">
            {formatBytes(lastRamClean.beforeUsedBytes)} → {formatBytes(lastRamClean.afterUsedBytes)}
          </span>
        </motion.div>
      )}

      {tab === 'sensors' ? (
        <div className="space-y-4">
          {!sensors ? (
            <div className="glass-card rounded-2xl p-10 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
              Sensörler okunuyor...
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* CPU Card */}
                <div className="glass-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center">
                        <Cpu className="w-4 h-4 text-blue-500" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold">İşlemci (CPU)</div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate max-w-[180px]">
                          {sensors.cpuModel}
                        </div>
                      </div>
                    </div>
                    <span className="text-lg font-display font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                      %{sensors.cpuUsagePercent}
                    </span>
                  </div>
                  <Sparkline data={cpuHist} color="#3b82f6" max={100} />
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                    <span>{sensors.cpuCores} çekirdek · {sensors.cpuClockMhz} MHz</span>
                    <span className="font-mono">
                      {sensors.cpuTempC !== null ? `${sensors.cpuTempC} °C` : `Çalışma: ${formatUptime(sensors.uptimeSeconds)}`}
                    </span>
                  </div>
                </div>

                {/* GPU Card */}
                <div className="glass-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center">
                        <Zap className="w-4 h-4 text-emerald-500" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold">Ekran Kartı (GPU)</div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate max-w-[180px]">
                          {sensors.gpu ? sensors.gpu.name : 'NVIDIA GPU algılanmadı'}
                        </div>
                      </div>
                    </div>
                    <span className="text-lg font-display font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {sensors.gpu ? `${sensors.gpu.tempC} °C` : '—'}
                    </span>
                  </div>
                  <Sparkline data={gpuTempHist} color="#10b981" max={95} />
                  {sensors.gpu ? (
                    <div className="grid grid-cols-2 gap-1 text-[10px] text-[var(--text-secondary)] font-mono">
                      <span>Yük: %{sensors.gpu.utilPercent} · Fan: %{sensors.gpu.fanPercent}</span>
                      <span className="text-right">{sensors.gpu.powerWatts} W</span>
                      <span>Saat: {sensors.gpu.clockCoreMhz} MHz</span>
                      <span className="text-right">
                        VRAM: {(sensors.gpu.vramUsedMb / 1024).toFixed(1)}/{(sensors.gpu.vramTotalMb / 1024).toFixed(0)} GB
                      </span>
                    </div>
                  ) : (
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Canlı GPU telemetrisi için NVIDIA sürücüsü gerekir.
                    </div>
                  )}
                </div>

                {/* RAM Card */}
                <div className="glass-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-violet-500/15 border border-violet-500/25 flex items-center justify-center">
                        <MemoryStick className="w-4 h-4 text-violet-500" />
                      </div>
                      <div>
                        <div className="text-xs font-bold">Bellek (RAM)</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {formatBytes(sensors.ramUsedBytes)} / {formatBytes(sensors.ramTotalBytes)}
                        </div>
                      </div>
                    </div>
                    <span className="text-lg font-display font-bold text-violet-600 dark:text-violet-400 tabular-nums">
                      %{sensors.ramUsedPercent}
                    </span>
                  </div>
                  <Sparkline data={ramHist} color="#8b5cf6" max={100} />
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                    <span>Boş: {formatBytes(sensors.ramFreeBytes)}</span>
                    <span>Önbellek: {formatBytes(sensors.ramStandbyBytes)}</span>
                  </div>
                </div>
              </div>

              {/* Disk temperatures */}
              {sensors.disks.length > 0 && (
                <div className="glass-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <HardDrive className="w-4 h-4 text-cyan-500" />
                    Depolama Sıcaklıkları & Sağlık (S.M.A.R.T.)
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {sensors.disks.map((d, idx) => (
                      <div
                        key={`${d.model}-${idx}`}
                        className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{d.model}</div>
                          <div className="text-[10px] text-[var(--text-muted)]">
                            {d.driveLetters || '—'} · Sağlık:{' '}
                            {d.healthPercent !== null ? `%${d.healthPercent}` : d.healthStatus}
                          </div>
                        </div>
                        <span
                          className={`text-sm font-bold font-mono shrink-0 px-2 py-1 rounded-lg border ${
                            d.tempC !== null && d.tempC >= 60
                              ? 'bg-rose-500/15 border-rose-500/30 text-rose-500'
                              : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-600 dark:text-cyan-300'
                          }`}
                        >
                          {d.tempC !== null ? `${d.tempC} °C` : '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="glass-card rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={procQuery}
                onChange={(e) => setProcQuery(e.target.value)}
                spellCheck={false}
                placeholder="Süreç veya PID ara..."
                className="w-full glass-card pl-9 pr-3 py-1.5 rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>

            <div className="flex items-center gap-1.5">
              {(
                [
                  ['memory', 'RAM'],
                  ['cpu', 'CPU Süresi'],
                  ['name', 'Ad'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setSortBy(k)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                    sortBy === k
                      ? 'bg-blue-500/20 border-blue-500/40 text-blue-700 dark:text-blue-300'
                      : 'glass-card text-[var(--text-secondary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                onClick={loadProcesses}
                disabled={loadingProcs}
                className="glass-card px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 hover:border-blue-500/40"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingProcs ? 'animate-spin' : ''}`} />
                Yenile
              </button>
            </div>
          </div>

          <div className="max-h-[460px] overflow-y-auto rounded-xl border border-[var(--border-subtle)]">
            <table className="w-full text-xs text-left">
              <thead className="sticky top-0 bg-[var(--bg-panel)] border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2 px-3">Uygulama / Süreç</th>
                  <th className="py-2 px-2">PID</th>
                  <th className="py-2 px-2 text-right">RAM</th>
                  <th className="py-2 px-2 text-right">CPU (sn)</th>
                  <th className="py-2 px-3 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {filteredProcs.map((p) => (
                  <tr
                    key={p.pid}
                    className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-white/[0.03]"
                  >
                    <td className="py-2 px-3 min-w-0 max-w-[260px]">
                      <div className="font-semibold truncate">{p.name}</div>
                      {p.description && (
                        <div className="text-[10px] text-[var(--text-muted)] truncate">
                          {p.description}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2 font-mono text-[var(--text-muted)]">{p.pid}</td>
                    <td className="py-2 px-2 font-mono font-semibold text-right text-violet-600 dark:text-violet-300">
                      {formatBytes(p.memoryBytes)}
                    </td>
                    <td className="py-2 px-2 font-mono text-right text-[var(--text-secondary)]">
                      {p.cpuSeconds.toFixed(1)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {p.exePath && (
                          <button
                            onClick={() => window.smp?.cleaner.revealFile(p.exePath)}
                            title="Dosya Konumunu Aç"
                            className="glass-card p-1.5 rounded-lg hover:border-blue-500/40"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => handleKill(p)}
                          disabled={killingPid === p.pid}
                          title="Süreci Sonlandır"
                          className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-600 dark:text-rose-300 disabled:opacity-50"
                        >
                          {killingPid === p.pid ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
