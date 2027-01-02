import { BatteryGuide, BatteryHubInfo } from '../components/SettingGuides';
import { DEFAULT_BATTERY_SETTINGS } from '../../electron/batteryDefaults';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CustomCheckbox } from '../components/CustomCheckbox';
import { InfoHint } from '../components/InfoHint';
import { motion } from 'framer-motion';
import {
  Activity,
  BatteryCharging,
  Bluetooth,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Fan,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Headphones,
  Keyboard,
  Loader2,
  MemoryStick,
  Mouse,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Thermometer,
  Trash2,
  Volume2,
  Zap,
} from 'lucide-react';
import {
  ProcessEntry,
  RamCleanResult,
  SensorSnapshot,
  WirelessBatteryDevice,
  WirelessBatterySettings,
  WirelessBatteryState,
} from '../types/smp';
import { formatBytes } from '../data/presets';
import { useApp } from '../context/AppContext';
import { LoadingRows, SkeletonLoader } from '../components/SkeletonLoader';

const Sparkline: React.FC<{ data: number[]; color: string }> = ({ data, color }) => {
  const width = 220;
  const height = 44;
  if (data.length < 2) {
    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-11 opacity-40">
        <line
          x1={0}
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke={color}
          strokeWidth={1.5}
          strokeDasharray="3 3"
        />
      </svg>
    );
  }
  const minVal = Math.min(...data);
  const maxVal = Math.max(...data);
  const pad = Math.max(2, (maxVal - minVal) * 0.2);
  const low = Math.max(0, minVal - pad);
  const high = maxVal + pad;
  const span = Math.max(1, high - low);
  const step = width / Math.max(1, data.length - 1);
  const points = data.map((v, i) => {
    const x = i * step;
    const y = height - 4 - Math.min(1, Math.max(0, (v - low) / span)) * (height - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `0,${height} ${points.join(' ')} ${width},${height}`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-11 overflow-visible">
      <polygon points={area} fill={color} fillOpacity={0.16} />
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

const MeterBar: React.FC<{ percent: number; className: string }> = ({ percent, className }) => {
  const safe = Math.min(100, Math.max(0, Math.round(percent)));
  return (
    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
      <div
        className={`h-full rounded-full transition-all duration-300 ${className}`}
        style={{ width: `${safe}%` }}
      />
    </div>
  );
};

interface SessionStats {
  cpuMaxPct: number;
  cpuMaxMhz: number;
  cpuMaxW: number;
  gpuMinTemp: number;
  gpuMaxTemp: number;
  gpuMaxPct: number;
  gpuMaxW: number;
  ramMaxPct: number;
}

function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d > 0 ? `${d}g ${h}s ${m}d` : `${h}s ${m}d`;
}

export const MonitorPage: React.FC = () => {
  const { pushToast, settings, refreshInstalledStatus } = useApp();
  const isMinimal = (settings.uiStyle || 'minimal') === 'minimal';
  const [tab, setTab] = useState<'sensors' | 'processes' | 'wireless'>('sensors');
  const [batteryState, setBatteryState] = useState<WirelessBatteryState | null>(null);
  const [batterySettings, setBatterySettings] = useState<WirelessBatterySettings | null>(null);
  const [batterySettingsTab, setBatterySettingsTab] = useState<'look' | 'alerts' | 'overlay'>('look');
  const [savingBatterySettings, setSavingBatterySettings] = useState(false);
  const [resetPending, setResetPending] = useState(false);
  const [batteryOffsetDraft, setBatteryOffsetDraft] = useState('0');
  const [loadingBattery, setLoadingBattery] = useState(false);
  const [busyBatteryAction, setBusyBatteryAction] = useState<'install' | 'toggle' | 'auto' | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [sensors, setSensors] = useState<SensorSnapshot | null>(null);
  const [cpuHist, setCpuHist] = useState<number[]>([]);
  const [gpuUtilHist, setGpuUtilHist] = useState<number[]>([]);
  const [ramHist, setRamHist] = useState<number[]>([]);
  const [stats, setStats] = useState<SessionStats | null>(null);

  const [processes, setProcesses] = useState<ProcessEntry[]>([]);
  const [loadingProcs, setLoadingProcs] = useState(false);
  const [procQuery, setProcQuery] = useState('');
  const [sortBy, setSortBy] = useState<'memory' | 'cpu' | 'name'>('memory');
  const [killingPid, setKillingPid] = useState<number | null>(null);
  const [cleaningRam, setCleaningRam] = useState(false);
  const [lastRamClean, setLastRamClean] = useState<RamCleanResult | null>(null);

  const sensorsBusy = React.useRef(false);
  const loadSensors = useCallback(async () => {
    if (!window.smp?.monitor || sensorsBusy.current) return;
    sensorsBusy.current = true;
    try {
      const snap = await window.smp.monitor.sensors();
      setSensors(snap);
      setCpuHist((prev) => [...prev.slice(-29), snap.cpuUsagePercent]);
      setRamHist((prev) => [...prev.slice(-29), snap.ramUsedPercent]);
      if (snap.gpu) {
        setGpuUtilHist((prev) => [...prev.slice(-29), snap.gpu!.utilPercent]);
      }
      setStats((prev) => {
        const gpuTemp = snap.gpu?.tempC ?? 0;
        const gpuPct = snap.gpu?.utilPercent ?? 0;
        const gpuW = snap.gpu?.powerWatts ?? 0;
        if (!prev) {
          return {
            cpuMaxPct: snap.cpuUsagePercent,
            cpuMaxMhz: snap.cpuClockMhz,
            cpuMaxW: snap.cpuPowerWatts,
            gpuMinTemp: gpuTemp,
            gpuMaxTemp: gpuTemp,
            gpuMaxPct: gpuPct,
            gpuMaxW: gpuW,
            ramMaxPct: snap.ramUsedPercent,
          };
        }
        return {
          cpuMaxPct: Math.max(prev.cpuMaxPct, snap.cpuUsagePercent),
          cpuMaxMhz: Math.max(prev.cpuMaxMhz, snap.cpuClockMhz),
          cpuMaxW: Math.max(prev.cpuMaxW, snap.cpuPowerWatts),
          gpuMinTemp: gpuTemp > 0 ? (prev.gpuMinTemp > 0 ? Math.min(prev.gpuMinTemp, gpuTemp) : gpuTemp) : prev.gpuMinTemp,
          gpuMaxTemp: Math.max(prev.gpuMaxTemp, gpuTemp),
          gpuMaxPct: Math.max(prev.gpuMaxPct, gpuPct),
          gpuMaxW: Math.max(prev.gpuMaxW, gpuW),
          ramMaxPct: Math.max(prev.ramMaxPct, snap.ramUsedPercent),
        };
      });
    } catch {} finally { sensorsBusy.current = false; }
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
    const t = setInterval(loadSensors, 1500);
    return () => clearInterval(t);
  }, [autoRefresh, loadSensors]);

  const loadBattery = useCallback(async (forceCliRefresh = false) => {
    if (!window.smp?.battery?.state) return;
    setLoadingBattery(true);
    try {
      const st = await window.smp.battery.state(forceCliRefresh);
      setBatteryState(st);
    } catch {
      if (forceCliRefresh) pushToast('Kablosuz pil verisi alınamadı', 'error');
    } finally {
      setLoadingBattery(false);
    }
  }, [pushToast]);

  const loadBatterySettings = useCallback(async () => {
    if (!window.smp?.battery?.getSettings) return;
    try {
      const s = await window.smp.battery.getSettings();
      setBatterySettings(s);
      setBatteryOffsetDraft(String(s.taskbarOffset));
    } catch {}
  }, []);

  const handleUpdateBatterySetting = useCallback(
    async (patch: Partial<WirelessBatterySettings>, reset = false) => {
      if (!window.smp?.battery?.saveSettings) return;
      setBatterySettings((prev) => (prev ? { ...prev, ...patch } : prev));
      if (patch.taskbarOffset !== undefined) {
        setBatteryOffsetDraft(String(patch.taskbarOffset));
      }
      setSavingBatterySettings(true);
      try {
        const res = await window.smp.battery.saveSettings(patch);
        setBatterySettings(res.settings);
        setBatteryOffsetDraft(String(res.settings.taskbarOffset));
        if (reset && res.success) {
          const matches = Object.entries(DEFAULT_BATTERY_SETTINGS).every(([k,v]) => res.settings[k as keyof WirelessBatterySettings] === v);
          pushToast(matches ? 'BatteryHub ayarları varsayılana döndü' : 'Bazı ayarlar doğrulanamadı', matches ? 'success' : 'warning');
        }
        if (!res.success) {
          pushToast('BatteryHub ayarı kaydedilemedi', 'error', res.error);
        }
      } catch {
        pushToast('BatteryHub ayarı kaydedilemedi', 'error');
        void loadBatterySettings();
      } finally {
        setSavingBatterySettings(false);
      }
    },
    [pushToast, loadBatterySettings]
  );

  useEffect(() => {
    if (tab === 'processes') {
      loadProcesses();
    }
    if (tab === 'wireless') {
      void loadBattery(false);
      void loadBatterySettings();
      const t = setInterval(() => void loadBattery(false), 5000);
      return () => clearInterval(t);
    }
  }, [tab, loadProcesses, loadBattery, loadBatterySettings]);

  const handleInstallBattery = async () => {
    if (!window.smp?.battery?.install) return;
    setBusyBatteryAction('install');
    try {
      const res = await window.smp.battery.install();
      if (res.success) {
        void refreshInstalledStatus();
        pushToast('BatteryHub kuruldu/güncellendi!', 'success', `v${res.version} hazır.`);
        await loadBattery(true);
        await loadBatterySettings();
      } else {
        pushToast('BatteryHub kurulamadı', 'error', res.error);
      }
    } finally {
      setBusyBatteryAction(null);
    }
  };

  const handleToggleBatteryTaskbar = async () => {
    if (!window.smp?.battery) return;
    setBusyBatteryAction('toggle');
    try {
      const running = Boolean(batteryState?.taskbarRunning || batteryState?.legacyRunning);
      const next = running
        ? await window.smp.battery.stopTaskbar()
        : await window.smp.battery.startTaskbar();
      setBatteryState(next);
      if (!running && next.installed && !batteryState?.installed) void refreshInstalledStatus();
      if (next.error) {
        pushToast('Pil göstergesi başlatılamadı', 'error', next.error);
      } else {
        pushToast(
          running ? 'Görev çubuğu göstergesi kapatıldı' : 'Görev çubuğu göstergesi aktif!',
          running ? 'info' : 'success'
        );
      }
    } finally {
      setBusyBatteryAction(null);
    }
  };

  const handleToggleBatteryAutoStart = async (enabled: boolean) => {
    if (!window.smp?.battery?.setAutoStart) return;
    setBusyBatteryAction('auto');
    try {
      const res = await window.smp.battery.setAutoStart(enabled);
      if (res.success) {
        setBatteryState((prev) =>
          prev ? { ...prev, autoStartWithWindows: res.autoStartWithWindows } : prev
        );
        pushToast(
          enabled ? 'Windows ile otomatik başlatma açıldı' : 'Otomatik başlatma kapatıldı',
          'success'
        );
      } else {
        pushToast('Başlangıç ayarı güncellenemedi', 'error', res.error);
      }
    } finally {
      setBusyBatteryAction(null);
    }
  };

  const renderDeviceIcon = (kind: WirelessBatteryDevice['kind'], cls = 'w-5 h-5') => {
    switch (kind) {
      case 'headset':
      case 'earbuds':
        return <Headphones className={cls} />;
      case 'mouse':
        return <Mouse className={cls} />;
      case 'keyboard':
        return <Keyboard className={cls} />;
      case 'controller':
        return <Gamepad2 className={cls} />;
      case 'speaker':
        return <Volume2 className={cls} />;
      default:
        return <Bluetooth className={cls} />;
    }
  };

  const handleCleanRam = async () => {
    if (!window.smp?.monitor) return;
    setCleaningRam(true);
    try {
      const res = await window.smp.monitor.cleanRam();
      setLastRamClean(res);
      if (res.success) {
        pushToast(
          'RAM önbelleği temizlendi',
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

  const cpuPowerPct = sensors && sensors.cpuMaxTdpWatts > 0
    ? (sensors.cpuPowerWatts / sensors.cpuMaxTdpWatts) * 100
    : 0;
  const gpuPowerPct = sensors?.gpu && sensors.gpu.powerLimitWatts > 0
    ? (sensors.gpu.powerWatts / sensors.gpu.powerLimitWatts) * 100
    : 0;
  const vramPct = sensors?.gpu && sensors.gpu.vramTotalMb > 0
    ? (sensors.gpu.vramUsedMb / sensors.gpu.vramTotalMb) * 100
    : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight flex items-center gap-2.5">
            <Activity className="w-6 h-6 text-cyan-500" />
            Sistem İzleyici & RAM Temizleyici
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            HWiNFO / Core Temp tarzı canlı sensörler: anlık yük, sıcaklık, watt/limit, turbo frekans, VRAM, fan ve S.M.A.R.T. sağlığı.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setAutoRefresh((v) => !v)}
            className="glass-card px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-cyan-500/40 transition"
          >
            {autoRefresh ? (
              <>
                <Pause className="w-3.5 h-3.5 text-emerald-500" /> Canlı (1.5 sn)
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
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Bellek temizleniyor...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Standart RAM Temizleyici</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2">
        {(
          [
            { id: 'sensors', label: isMinimal ? 'Sensörler' : 'Sensörler & Sıcaklık', icon: Thermometer },
            { id: 'processes', label: isMinimal ? 'Süreçler' : 'Süreçler & Bellek', icon: MemoryStick },
            { id: 'wireless', label: 'Kablosuz Piller', icon: BatteryCharging },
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
            <SkeletonLoader variant="sensors" label="Sensörler okunuyor..." />
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* CPU Card */}
                <div className="glass-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center shrink-0">
                        <Cpu className="w-4 h-4 text-blue-500" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold">İşlemci (CPU)</div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate">
                          {sensors.cpuModel}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xl font-display font-bold text-blue-600 dark:text-blue-400 tabular-nums leading-none">
                        %{sensors.cpuUsagePercent}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                        Maks %{stats?.cpuMaxPct ?? sensors.cpuUsagePercent}
                      </div>
                    </div>
                  </div>

                  <Sparkline data={cpuHist} color="var(--tone-blue-solid)" />

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">Kullanım</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {(sensors.cpuClockMhz / 1000).toFixed(2)} GHz ({sensors.cpuClockMhz} MHz)
                      </span>
                    </div>
                    <MeterBar percent={sensors.cpuUsagePercent} className="bg-gradient-to-r from-blue-500 to-cyan-400" />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">
                        Güç ({sensors.cpuPowerEstimated ? 'Tahmini' : 'Sensör'})
                      </span>
                      <span className="font-mono font-semibold tabular-nums">
                        {sensors.cpuPowerWatts.toFixed(1)} W / {sensors.cpuMaxTdpWatts} W
                      </span>
                    </div>
                    <MeterBar percent={cpuPowerPct} className="bg-gradient-to-r from-amber-500 to-orange-400" />
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[var(--border-subtle)] text-[10px] text-[var(--text-secondary)]">
                    <span>
                      Sıcaklık:{' '}
                      <strong className="font-mono text-[var(--text-primary)]">
                        {sensors.cpuTempC !== null ? `${sensors.cpuTempC} °C` : '—'}
                      </strong>
                    </span>
                    <span className="text-right">
                      {sensors.cpuPhysicalCores}C / {sensors.cpuLogicalCores}T
                    </span>
                    <span>
                      Maks Saat:{' '}
                      <strong className="font-mono text-[var(--text-primary)]">
                        {stats ? `${stats.cpuMaxMhz} MHz` : `${sensors.cpuClockMhz} MHz`}
                      </strong>
                    </span>
                    <span className="text-right">
                      Süre: {formatUptime(sensors.uptimeSeconds)}
                    </span>
                  </div>
                </div>

                {/* GPU Card */}
                <div className="glass-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center shrink-0">
                        <Zap className="w-4 h-4 text-[var(--tone-blue-fg)]" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold flex items-center gap-1.5">
                          Ekran Kartı (GPU)
                          {sensors.gpu?.pState && (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                              {sensors.gpu.pState}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate">
                          {sensors.gpu ? sensors.gpu.name : 'NVIDIA GPU algılanmadı'}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xl font-display font-bold text-[var(--tone-blue-fg)] tabular-nums leading-none">
                        {sensors.gpu ? `${sensors.gpu.tempC} °C` : '—'}
                      </div>
                      {sensors.gpu && stats && (
                        <div className="text-[10px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                          {stats.gpuMinTemp}–{stats.gpuMaxTemp} °C
                        </div>
                      )}
                    </div>
                  </div>

                  <Sparkline data={gpuUtilHist} color="var(--tone-blue-solid)" />

                  {sensors.gpu ? (
                    <>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[var(--text-secondary)]">GPU Yükü</span>
                          <span className="font-mono font-semibold tabular-nums">
                            %{sensors.gpu.utilPercent} (Maks %{stats?.gpuMaxPct ?? sensors.gpu.utilPercent})
                          </span>
                        </div>
                        <MeterBar percent={sensors.gpu.utilPercent} className="bg-[var(--tone-blue-solid)]" />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[var(--text-secondary)]">Güç / Limit</span>
                          <span className="font-mono font-semibold tabular-nums">
                            {sensors.gpu.powerWatts.toFixed(1)} W / {sensors.gpu.powerLimitWatts.toFixed(0)} W
                          </span>
                        </div>
                        <MeterBar percent={gpuPowerPct} className="bg-gradient-to-r from-amber-500 to-rose-400" />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[var(--text-secondary)]">VRAM</span>
                          <span className="font-mono font-semibold tabular-nums">
                            {(sensors.gpu.vramUsedMb / 1024).toFixed(1)} / {(sensors.gpu.vramTotalMb / 1024).toFixed(0)} GB (%{Math.round(vramPct)})
                          </span>
                        </div>
                        <MeterBar percent={vramPct} className="bg-gradient-to-r from-cyan-500 to-indigo-500" />
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[var(--border-subtle)] text-[10px] text-[var(--text-secondary)]">
                        <span className="flex items-center gap-1">
                          <Fan className="w-3 h-3 text-cyan-400" />
                          Fan: <strong className="font-mono text-[var(--text-primary)]">%{sensors.gpu.fanPercent}</strong>
                        </span>
                        <span className="text-right font-mono">
                          Maks W: {stats ? `${stats.gpuMaxW.toFixed(1)} W` : `${sensors.gpu.powerWatts.toFixed(1)} W`}
                        </span>
                        <span className="font-mono">Çekirdek: {sensors.gpu.clockCoreMhz} MHz</span>
                        <span className="text-right font-mono">Bellek: {sensors.gpu.clockMemMhz} MHz</span>
                      </div>
                    </>
                  ) : (
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Canlı GPU telemetrisi için NVIDIA sürücüsü gerekir.
                    </div>
                  )}
                </div>

                {/* RAM Card */}
                <div className="glass-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center shrink-0">
                        <MemoryStick className="w-4 h-4 text-[var(--tone-blue-fg)]" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold">Bellek (RAM)</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {formatBytes(sensors.ramUsedBytes)} / {formatBytes(sensors.ramTotalBytes)}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xl font-display font-bold text-[var(--tone-blue-fg)] tabular-nums leading-none">
                        %{sensors.ramUsedPercent}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                        Maks %{stats?.ramMaxPct ?? sensors.ramUsedPercent}
                      </div>
                    </div>
                  </div>

                  <Sparkline data={ramHist} color="var(--tone-blue-solid)" />

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">Kullanılan Bellek</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatBytes(sensors.ramUsedBytes)}
                      </span>
                    </div>
                    <MeterBar percent={sensors.ramUsedPercent} className="bg-[var(--tone-blue-solid)]" />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">Bekleyen Önbellek (RAM)</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatBytes(sensors.ramStandbyBytes)}
                      </span>
                    </div>
                    <MeterBar
                      percent={sensors.ramTotalBytes > 0 ? (sensors.ramStandbyBytes / sensors.ramTotalBytes) * 100 : 0}
                      className="bg-[var(--tone-amber-solid)]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[var(--border-subtle)] text-[10px] text-[var(--text-secondary)]">
                    <span>
                      Boş: <strong className="font-mono text-[var(--text-primary)]">{formatBytes(sensors.ramFreeBytes)}</strong>
                    </span>
                    <span className="text-right">
                      Toplam: <strong className="font-mono text-[var(--text-primary)]">{formatBytes(sensors.ramTotalBytes)}</strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Disk temperatures & health */}
              {sensors.disks.length > 0 && (
                <div className="glass-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <HardDrive className="w-4 h-4 text-cyan-500" />
                    Depolama Sıcaklıkları & Sağlık (S.M.A.R.T.)
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {sensors.disks.map((d, idx) => {
                      const healthPct = d.healthPercent ?? (d.healthStatus === 'good' ? 100 : 50);
                      const statusLabel =
                        d.healthStatus === 'good'
                          ? 'İyi'
                          : d.healthStatus === 'caution'
                            ? 'Dikkat'
                            : d.healthStatus === 'bad'
                              ? 'Kritik'
                              : 'Bilinmiyor';
                      return (
                        <div
                          key={`${d.model}-${idx}`}
                          className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{d.model}</div>
                              <div className="text-[10px] text-[var(--text-muted)]">
                                {d.driveLetters || '—'} · Sağlık: {d.healthPercent !== null ? `%${d.healthPercent}` : statusLabel}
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
                          <MeterBar
                            percent={healthPct}
                            className={
                              d.healthStatus === 'good'
                                ? 'bg-gradient-to-r from-emerald-500 to-cyan-400'
                                : d.healthStatus === 'caution'
                                  ? 'bg-gradient-to-r from-amber-500 to-yellow-400'
                                  : 'bg-gradient-to-r from-rose-500 to-red-400'
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      ) : tab === 'processes' ? (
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

          <p className="text-[11px] text-[var(--text-muted)]">
            “İmzalı” dosyanın dijital imzasının doğrulandığını gösterir. Geçerli bir imza tek başına güvenlik garantisi vermez.
          </p>

          <div className="max-h-[460px] overflow-y-auto rounded-xl border border-[var(--border-subtle)]">
            <table className="w-full text-xs text-left">
              <thead className="sticky top-0 bg-[var(--bg-panel)] border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2 px-3">Uygulama / Süreç</th>
                  <th className="py-2 px-2">Durum / İmza</th>
                  <th className="py-2 px-2">PID</th>
                  <th className="py-2 px-2 text-right">RAM</th>
                  <th className="py-2 px-2 text-right">CPU (sn)</th>
                  <th className="py-2 px-3 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {loadingProcs && processes.length === 0 && <LoadingRows label="Süreçler okunuyor…" columns={["62%","72%","48%","56%","48%","46%"]}/>}
                {!loadingProcs && filteredProcs.length === 0 && <tr><td colSpan={6} className="p-5 text-center text-[var(--text-muted)]">{procQuery ? "Eşleşen süreç yok." : "Süreç listesi boş."}</td></tr>}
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
                    <td className="py-2 px-2 whitespace-nowrap">
                      {p.trustLevel === 'system' ? (
                        <span
                          title={p.publisher || 'Microsoft Windows'}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-600 dark:text-blue-300"
                        >
                          <ShieldCheck className="w-3 h-3" /> Sistem Bileşeni
                        </span>
                      ) : p.trustLevel === 'signed' ? (
                        <span
                          title={p.publisher || 'Geçerli dijital imza'}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300"
                        >
                          <ShieldCheck className="w-3 h-3" /> İmzalı
                        </span>
                      ) : p.trustLevel === 'suspicious' ? (
                        <span
                          title="Geçici klasör veya İndirilenler içinde çalışıyor. Geçerli imza bulunamadı."
                          className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-300"
                        >
                          <ShieldAlert className="w-3 h-3" /> Şüpheli Konum
                        </span>
                      ) : (
                        <span
                          title="Dijital imza doğrulanamadı"
                          className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-300"
                        >
                          Bilinmeyen
                        </span>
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
      ) : null}

      {tab === 'wireless' && (
        <div className="space-y-4">
          <div className="glass-card rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="text-sm font-semibold flex items-center gap-2 flex-wrap">
                  <BatteryCharging className="w-4 h-4 text-cyan-400" />
                  <span>Kablosuz Cihaz Pil Monitörü (BatteryHub)</span> <BatteryHubInfo/>
                  {batteryState?.installedVersion && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300">
                      v{batteryState.installedVersion}
                      {!batteryState.hasUpdate ? ' · Güncel' : ''}
                    </span>
                  )}
                  {(batteryState?.taskbarRunning || batteryState?.legacyRunning) && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
                      Görev Çubuğunda Aktif
                    </span>
                  )}
                </div>
                {!isMinimal && (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Üretici yazılımına (G HUB, Synapse, GG vb.) gerek kalmadan kablosuz kulaklık, fare, klavye ve kontrolcü pil yüzdelerini görev çubuğunda gösterir (~2 MB RAM).
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={loadingBattery}
                onClick={() => void loadBattery(true)}
                className="glass-card px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-cyan-500/40 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingBattery ? 'animate-spin' : ''}`} />
                Yenile
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyBatteryAction !== null}
                onClick={handleToggleBatteryTaskbar}
                className={`px-4 py-2 rounded-xl text-white text-xs font-semibold flex items-center gap-1.5 shadow-glow disabled:opacity-50 transition ${
                  batteryState?.taskbarRunning || batteryState?.legacyRunning
                    ? 'bg-gradient-to-r from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500'
                    : 'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500'
                }`}
              >
                {busyBatteryAction === 'toggle' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <BatteryCharging className="w-3.5 h-3.5" />
                )}
                {batteryState?.taskbarRunning || batteryState?.legacyRunning
                  ? 'Görev Çubuğundan Kaldır'
                  : 'Görev Çubuğunda Göster'}
              </button>

              {!batteryState?.installed ? (
                <button
                  type="button"
                  disabled={busyBatteryAction !== null}
                  onClick={handleInstallBattery}
                  className="glass-card px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-cyan-500/40 disabled:opacity-50"
                >
                  {busyBatteryAction === 'install' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Motoru Kur (~2.4 MB)
                </button>
              ) : batteryState.hasUpdate ? (
                <button
                  type="button"
                  disabled={busyBatteryAction !== null}
                  onClick={handleInstallBattery}
                  className="px-3.5 py-2 rounded-xl text-white text-xs font-semibold flex items-center gap-1.5 bg-gradient-to-r from-emerald-500 to-cyan-600 hover:from-emerald-400 hover:to-cyan-500 shadow-glow disabled:opacity-50 transition"
                >
                  {busyBatteryAction === 'install' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Sürümü Güncelle (v{batteryState.latestVersion})
                </button>
              ) : null}

              {batteryState?.installed && (
                <button
                  type="button"
                  onClick={() => window.smp?.battery?.reportDevice()}
                  className="glass-card px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-blue-500/40"
                >
                  Desteklenmeyen Cihaz Bildir
                </button>
              )}

              <label className="ml-auto flex items-center gap-2 text-xs cursor-pointer select-none">
                <CustomCheckbox
                  checked={Boolean(batteryState?.autoStartWithWindows)}
                  disabled={busyBatteryAction !== null}
                  onChange={(next) => void handleToggleBatteryAutoStart(next)}
                  tone="cyan"
                />
                <span>Windows başlangıcında başlat</span>
              </label>
            </div>

            {batteryState?.legacyRunning && !batteryState.taskbarRunning && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300">
                Sisteminizde eski bağımsız <strong>WirelessBattery.exe</strong> çalışıyor. Canlı değerler okunuyor; &ldquo;Görev Çubuğundan Kaldır&rdquo; veya yeni sürüm için &ldquo;Motoru Kur&rdquo; diyebilirsiniz.
              </div>
            )}
          </div>

          {loadingBattery && !batteryState ? <SkeletonLoader variant="wireless" label="Kablosuz cihazlar okunuyor…"/> : batteryState && batteryState.devices.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {batteryState.devices.map((dev) => {
                const pct = dev.percent;
                const isLow = pct !== null && pct <= 20;
                const isMid = pct !== null && pct > 20 && pct <= 40;
                const pctColor = isLow
                  ? 'text-rose-500 dark:text-rose-400'
                  : isMid
                    ? 'text-amber-500 dark:text-amber-300'
                    : 'text-emerald-600 dark:text-emerald-400';
                const barCls = isLow
                  ? 'bg-gradient-to-r from-rose-500 to-red-400'
                  : isMid
                    ? 'bg-gradient-to-r from-amber-500 to-yellow-400'
                    : 'bg-gradient-to-r from-emerald-500 to-cyan-400';
                return (
                  <div
                    key={dev.key}
                    className={`glass-card rounded-2xl p-4 space-y-3 ${dev.asleep ? 'opacity-70' : ''} ${
                      isLow ? 'border-rose-500/40' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-white/5 border border-[var(--border-subtle)] flex items-center justify-center shrink-0 text-[var(--text-secondary)]">
                          {renderDeviceIcon(dev.kind, 'w-5 h-5')}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate" title={dev.name}>{dev.name}</div>
                          <div className="text-[10px] text-[var(--text-muted)] truncate">
                            {dev.via || 'Kablosuz'}
                          </div>
                        </div>
                      </div>
                      <div className={`text-xl font-display font-bold tabular-nums shrink-0 flex items-center gap-1 ${pctColor}`}>
                        <span>{pct !== null ? `${pct}%` : dev.level || '—'}</span>
                        {dev.charging && pct !== 100 && <Zap className="w-4 h-4 text-sky-400 fill-sky-400" />}
                        {dev.charging && pct === 100 && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                      </div>
                    </div>

                    {pct !== null && <MeterBar percent={pct} className={barCls} />}

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      {dev.charging && (
                        <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-600 dark:text-sky-300 font-semibold">
                          {pct === 100 ? 'Tam Şarj' : 'Şarj Oluyor'}
                        </span>
                      )}
                      {dev.asleep && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-500/15 border border-slate-500/30 text-[var(--text-muted)] font-semibold">
                          Uyku Modu
                        </span>
                      )}
                      {!dev.connected && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-300 font-semibold">
                          Bağlı Değil
                        </span>
                      )}
                      {dev.millivolts && (
                        <span className="font-mono text-[var(--text-muted)]">{dev.millivolts} mV</span>
                      )}
                      {dev.detail && (
                        <span className="text-[var(--text-muted)] truncate" title={dev.detail}>
                          {dev.detail}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="glass-card rounded-2xl p-6 text-center space-y-1.5">
              <div className="text-xs font-semibold">Algılanan kablosuz pil verisi yok</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {batteryState?.installed
                  ? 'Kablosuz cihazınızı uyandırıp "Yenile" butonuna tıklayın veya desteklenmeyen cihaz bildirimi gönderin.'
                  : 'Önce "Motoru Kur (~2.4 MB)" veya "Görev Çubuğunda Göster" butonuna tıklayın.'}
              </div>
            </div>
          )}

          {/* BatteryHub In-App Settings */}
          {batterySettings && !(loadingBattery && !batteryState) && (
            <div className="glass-card rounded-2xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Sliders className="w-4 h-4 text-[var(--tone-blue-fg)] shrink-0" />
                  <h3 className="text-sm font-semibold">BatteryHub Ayarları</h3>
                  <InfoHint text="Bu bölümdeki değişiklikler otomatik kaydedilir. Varsayılana dönmek üç sekmedeki ayarları birlikte sıfırlar." />
                </div>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {savingBatterySettings ? 'Kaydediliyor...' : 'Otomatik kaydedilir'}
                  <button type="button" className="glass-card inline-flex items-center gap-2 ml-3 rounded-lg px-3 py-2 text-xs font-semibold" disabled={savingBatterySettings} onClick={()=>setResetPending(true)}>
                    <RefreshCw size={14}/> Varsayılana dön
                  </button>
                </span>
              </div>

              {resetPending && <div role="group" aria-label="BatteryHub sıfırlama" className="flex items-center gap-3 flex-wrap rounded-xl border border-[var(--border-strong)] p-3 text-xs">
                <span className="mr-auto">Üç sekmedeki 21 BatteryHub ayarı varsayılana dönecek. Kayıtlı pil geçmişi silinmez.</span>
                <button className="glass-card px-3 py-2 rounded-lg" onClick={()=>setResetPending(false)}>Vazgeç</button>
                <button className="px-3 py-2 rounded-lg bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]" disabled={savingBatterySettings} onClick={()=>{setResetPending(false);void handleUpdateBatterySetting(DEFAULT_BATTERY_SETTINGS,true)}}>Ayarları sıfırla</button>
              </div>}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['look', 'Görünüm & Görev Çubuğu'],
                    ['alerts', 'Uyarılar & Güç'],
                    ['overlay', 'Oyun Overlay'],
                  ] as const
                ).map(([id, label]) => {
                  const active = batterySettingsTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      data-sel-active={active ? '1' : '0'}
                      onClick={() => setBatterySettingsTab(id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                        active
                          ? 'bg-[var(--pill-active-bg)] border-[var(--pill-active-border)] text-[var(--pill-active-fg)]'
                          : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {batterySettingsTab === 'look' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[var(--text-secondary)]">Gösterim Modu <BatteryGuide setting="taskbarWidget" title="Gösterim Modu"/></div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          [true, 'Görev Çubuğu Şeridi'],
                          [false, 'Sadece Bildirim Alanı (Tray)'],
                        ] as const
                      ).map(([val, label]) => {
                        const active = batterySettings.taskbarWidget === val;
                        return (
                          <button
                            key={String(val)}
                            type="button"
                            data-sel-active={active ? '1' : '0'}
                            disabled={savingBatterySettings}
                            onClick={() => void handleUpdateBatterySetting({ taskbarWidget: val })}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition disabled:opacity-50 ${
                              active
                                ? 'bg-[var(--pill-active-bg)] border-[var(--pill-active-border)] text-[var(--pill-active-fg)]'
                                : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {batterySettings.taskbarWidget && (
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-[var(--text-secondary)]">Pil Stili <BatteryGuide setting="widgetStyle" title="Pil Stili"/></div>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            [0, 'Simge + Yüzde'],
                            [1, 'Sıkışık Yüzde'],
                            [2, 'Halka'],
                            [3, 'Sıkışık Çubuk'],
                          ] as const
                        ).map(([val, label]) => {
                          const active = batterySettings.widgetStyle === val;
                          return (
                            <button
                              key={val}
                              type="button"
                              data-sel-active={active ? '1' : '0'}
                              disabled={savingBatterySettings}
                              onClick={() => void handleUpdateBatterySetting({ widgetStyle: val })}
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition disabled:opacity-50 ${
                                active
                                  ? 'bg-[var(--pill-active-bg)] border-[var(--pill-active-border)] text-[var(--pill-active-fg)]'
                                  : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {(
                      [
                        ['showPercentSign', 'Yüzde işaretini göster (%)'],
                        ['showLevelBar', 'Yüzde altında seviye çubuğu'],
                        ['brandColors', 'Marka renklerini kullan'],
                        ['otherTaskbars', 'Tüm monitör görev çubuklarında göster'],
                        ['smallTaskbarIcons', 'Küçük görev çubuğu simgeleri'],
                        ['moveToTrayWhenEmpty', 'Cihaz yokken bildirim alanına taşı'],
                      ] as const
                    ).map(([key, label]) => {
                      const on = Boolean(batterySettings[key]);
                      return (
                        <div
                          key={key}
                          className="rounded-xl bg-white/5 border border-[var(--border-subtle)] px-3 py-2.5 flex items-center justify-between gap-3"
                        >
                          <span className="text-xs font-medium">{label} <BatteryGuide setting={key} title={label}/></span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={on}
                            disabled={savingBatterySettings}
                            onClick={() => void handleUpdateBatterySetting({ [key]: !on })}
                            className="relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors disabled:opacity-50"
                          >
                            <span
                              className={`inline-block h-4 w-4 rounded-full transition-transform mt-[1px] ${
                                on ? 'translate-x-[17px]' : 'translate-x-[1px]'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[var(--text-secondary)]">
                      Bildirim alanına uzaklık (px) <BatteryGuide setting="taskbarOffset" title="Bildirim alanına uzaklık (px)"/>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[-12, 0, 12, 24, 48].map((px) => {
                        const active = batterySettings.taskbarOffset === px;
                        return (
                          <button
                            key={px}
                            type="button"
                            data-sel-active={active ? '1' : '0'}
                            disabled={savingBatterySettings}
                            onClick={() => void handleUpdateBatterySetting({ taskbarOffset: px })}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-medium border transition disabled:opacity-50 ${
                              active
                                ? 'bg-[var(--pill-active-bg)] border-[var(--pill-active-border)] text-[var(--pill-active-fg)]'
                                : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {px} px
                          </button>
                        );
                      })}
                      <div className="flex items-center gap-1.5 ml-1">
                        <input
                          type="number"
                          min={-200}
                          max={400}
                          value={batteryOffsetDraft}
                          onChange={(e) => setBatteryOffsetDraft(e.target.value)}
                          className="w-20 h-7 px-2 rounded-lg bg-[var(--bg-inset)] border border-[var(--border-strong)] text-xs font-mono outline-none"
                        />
                        <button
                          type="button"
                          disabled={savingBatterySettings}
                          onClick={() => {
                            const n = Math.max(-200, Math.min(400, Math.trunc(Number(batteryOffsetDraft) || 0)));
                            void handleUpdateBatterySetting({ taskbarOffset: n });
                          }}
                          className="glass-card px-2.5 h-7 rounded-lg text-[11px] font-semibold disabled:opacity-50"
                        >
                          Uygula
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {batterySettingsTab === 'alerts' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[var(--text-secondary)]">Düşük Pil Uyarı Eşiği <BatteryGuide setting="defaultAlertThreshold" title="Düşük Pil Uyarı Eşiği"/></div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          [-1, 'Kapalı'],
                          [10, '%10'],
                          [15, '%15'],
                          [20, '%20'],
                          [25, '%25'],
                          [30, '%30'],
                        ] as const
                      ).map(([val, label]) => {
                        const active = batterySettings.defaultAlertThreshold === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            data-sel-active={active ? '1' : '0'}
                            disabled={savingBatterySettings}
                            onClick={() => void handleUpdateBatterySetting({ defaultAlertThreshold: val })}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition disabled:opacity-50 ${
                              active
                                ? 'bg-[var(--pill-active-bg)] border-[var(--pill-active-border)] text-[var(--pill-active-fg)]'
                                : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[var(--text-secondary)]">
                      Şarj Koruma Sınırı Bildirimi <BatteryGuide setting="chargeLimitAlert" title="Şarj Koruma Sınırı Bildirimi"/>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          [0, 'Kapalı'],
                          [80, '%80'],
                          [85, '%85'],
                          [90, '%90'],
                          [95, '%95'],
                        ] as const
                      ).map(([val, label]) => {
                        const active = batterySettings.chargeLimitAlert === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            data-sel-active={active ? '1' : '0'}
                            disabled={savingBatterySettings}
                            onClick={() => void handleUpdateBatterySetting({ chargeLimitAlert: val })}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition disabled:opacity-50 ${
                              active
                                ? 'bg-[var(--pill-active-bg)] border-[var(--pill-active-border)] text-[var(--pill-active-fg)]'
                                : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[var(--text-secondary)]">Pil Okuma Sıklığı <BatteryGuide setting="pollIntervalSeconds" title="Pil Okuma Sıklığı"/></div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          [15, '15 sn'],
                          [30, '30 sn'],
                          [60, '60 sn'],
                          [120, '120 sn'],
                          [300, '300 sn'],
                        ] as const
                      ).map(([val, label]) => {
                        const active = batterySettings.pollIntervalSeconds === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            data-sel-active={active ? '1' : '0'}
                            disabled={savingBatterySettings}
                            onClick={() => void handleUpdateBatterySetting({ pollIntervalSeconds: val })}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition disabled:opacity-50 ${
                              active
                                ? 'bg-[var(--pill-active-bg)] border-[var(--pill-active-border)] text-[var(--pill-active-fg)]'
                                : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[var(--text-secondary)]">
                      Boştaki Bluetooth Kumandayı Kes <BatteryGuide setting="idleControllerDisconnectMinutes" title="Boştaki Bluetooth Kumandayı Kes"/>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          [0, 'Kapalı'],
                          [5, '5 dk'],
                          [10, '10 dk'],
                          [15, '15 dk'],
                          [30, '30 dk'],
                        ] as const
                      ).map(([val, label]) => {
                        const active = batterySettings.idleControllerDisconnectMinutes === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            data-sel-active={active ? '1' : '0'}
                            disabled={savingBatterySettings}
                            onClick={() =>
                              void handleUpdateBatterySetting({ idleControllerDisconnectMinutes: val })
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition disabled:opacity-50 ${
                              active
                                ? 'bg-[var(--pill-active-bg)] border-[var(--pill-active-border)] text-[var(--pill-active-fg)]'
                                : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {(
                      [
                        ['chargedAlert', 'Tam şarj olduğunda bildir'],
                        ['idleAwarePolling', 'Bilgisayar boştayken okumayı duraklat'],
                        ['dimSleepingDevices', 'Uyku modundaki cihazları soluklaştır'],
                        ['keepMouseLastKnown', 'Farelerde son bilinen pili koru'],
                        ['recordBatteryHistory', 'Pil geçmişini kaydet'],
                      ] as const
                    ).map(([key, label]) => {
                      const on = Boolean(batterySettings[key]);
                      return (
                        <div
                          key={key}
                          className="rounded-xl bg-white/5 border border-[var(--border-subtle)] px-3 py-2.5 flex items-center justify-between gap-3"
                        >
                          <span className="text-xs font-medium">{label} <BatteryGuide setting={key} title={label}/></span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={on}
                            disabled={savingBatterySettings}
                            onClick={() => void handleUpdateBatterySetting({ [key]: !on })}
                            className="relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors disabled:opacity-50"
                          >
                            <span
                              className={`inline-block h-4 w-4 rounded-full transition-transform mt-[1px] ${
                                on ? 'translate-x-[17px]' : 'translate-x-[1px]'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {batterySettingsTab === 'overlay' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {(
                    [
                      ['gameOverlay', 'Oyun içi pil göstergesi (Overlay)'],
                      ['overlayNames', "Overlay'de cihaz adlarını göster"],
                      ['overlayLowOnly', 'Yalnızca düşük pilli cihazları göster'],
                    ] as const
                  ).map(([key, label]) => {
                    const on = Boolean(batterySettings[key]);
                    return (
                      <div
                        key={key}
                        className="rounded-xl bg-white/5 border border-[var(--border-subtle)] px-3 py-2.5 flex items-center justify-between gap-3"
                      >
                        <span className="text-xs font-medium">{label} <BatteryGuide setting={key} title={label}/></span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          disabled={savingBatterySettings}
                          onClick={() => void handleUpdateBatterySetting({ [key]: !on })}
                          className="relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors disabled:opacity-50"
                        >
                          <span
                            className={`inline-block h-4 w-4 rounded-full transition-transform mt-[1px] ${
                              on ? 'translate-x-[17px]' : 'translate-x-[1px]'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--text-muted)] px-1">
            <span>
              Kaynak motor: <strong className="text-[var(--text-secondary)]">BatteryHub</strong> (GPL-3.0, ayrı taşınabilir yürütülebilir olarak indirilir)
              {batteryState?.source && batteryState.source !== 'none' ? ` · Veri: ${batteryState.source}` : ''}
            </span>
            <button
              type="button"
              onClick={() =>
                window.smp?.system.openExternal('https://github.com/krisgfx9/Wireless-Device-Battery-Monitor')
              }
              className="inline-flex items-center gap-1 hover:text-cyan-400 transition"
            >
              GitHub <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
