import {diskLevel,useDiskReports} from '../context/DiskReports';
import {HealthSummary} from '../components/HealthSummary';
import { BatteryHubInfo } from '../components/SettingGuides';
import { LayoutSkeleton } from '../components/SkeletonLoader';
import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowUpCircle,
  BatteryCharging,
  Bluetooth,
  CheckCircle2,
  CircuitBoard,
  Cpu,
  Fan,
  Gamepad2,
  HardDrive,
  Headphones,
  Keyboard,
  Loader2,
  MemoryStick,
  Monitor,
  Mouse,
  Network,
  Package,
  Power,
  ShieldCheck,
  Sparkles,
  Trash2,
  Usb,
  Volume2,
  Wifi,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatBytes, formatUptime } from '../data/presets';
import { SensorSnapshot, WirelessBatteryDevice, WirelessBatteryState } from '../types/smp';

const MiniMeterBar: React.FC<{ percent: number; className: string }> = ({ percent, className }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className="h-1.5 w-full rounded-full bg-slate-500/20 dark:bg-white/10 overflow-hidden">
      <motion.div
        className={`h-full rounded-full ${className}`}
        animate={{ width: `${clamped}%` }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
      />
    </div>
  );
};

export const DashboardPage: React.FC = () => {
  const { telemetry, refreshTelemetry, catalog, setActivePage, installedStatus, catalogInstalledCount, catalogUpgradableCount, pushToast, refreshInstalledStatus } = useApp();
  const {disks:diskReports,problem,refresh,setSelected,defender,setDefender}=useDiskReports();
  const diskHealth=problem ?? diskReports[0];
  const [sensors, setSensors] = useState<SensorSnapshot | null>(null);
  const [batteryState, setBatteryState] = useState<WirelessBatteryState | null>(null);
  const [readTimedOut, setReadTimedOut] = useState(!window.smp);
  useEffect(() => {
    if (telemetry || readTimedOut) return;
    const timer = setTimeout(() => setReadTimedOut(true), 12000);
    return () => clearTimeout(timer);
  }, [telemetry, readTimedOut]);
  const [busyBattery, setBusyBattery] = useState(false);

  useEffect(() => {
    window.smp?.defender?.status?.().then(setDefender).catch(() => setDefender(null));
    void refresh().catch(()=>{});
    const fetchSensors = () => {
      window.smp?.monitor?.sensors?.().then(setSensors).catch(() => setSensors(null));
    };
    const fetchBattery = () => {
      window.smp?.battery?.state(false).then(setBatteryState).catch(() => {});
    };
    fetchSensors();
    fetchBattery();
    const timer = setInterval(fetchSensors, 3000);
    const batTimer = setInterval(fetchBattery, 10000);
    return () => {
      clearInterval(timer);
      clearInterval(batTimer);
    };
  }, []);

  const renderBatteryIcon = (kind: WirelessBatteryDevice['kind'], cls = 'w-4 h-4') => {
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

  const handleToggleTaskbarBattery = async () => {
    if (!window.smp?.battery) return;
    setBusyBattery(true);
    try {
      const running = Boolean(batteryState?.taskbarRunning || batteryState?.legacyRunning);
      const next = running
        ? await window.smp.battery.stopTaskbar()
        : await window.smp.battery.startTaskbar();
      setBatteryState(next);
      if (!running && next.installed && !batteryState?.installed) void refreshInstalledStatus();
      if (next.error) {
        pushToast('Pil monitörü başlatılamadı', 'error', next.error);
      } else if (running) {
        pushToast('Görev çubuğu pil göstergesi kapatıldı', 'info');
      } else {
        pushToast('Görev çubuğu pil göstergesi aktif!', 'success', 'Kulaklık/fare pil yüzdeleri artık saat yanında görünür.');
      }
    } catch (error) {
      pushToast('Pil göstergesi değiştirilemedi', 'error', String(error));
    } finally {
      setBusyBattery(false);
    }
  };

  const disks = Array.isArray(telemetry?.disks) ? telemetry.disks : [];
  const cpuPct = sensors?.cpuUsagePercent ?? telemetry?.cpuUsagePercent;
  const ramPct = sensors?.ramUsedPercent ?? telemetry?.ramUsedPercent;
  const ramTotalBytes = sensors?.ramTotalBytes ?? telemetry?.ramTotalBytes ?? 0;
  const ramUsedBytes = sensors?.ramUsedBytes ?? telemetry?.ramUsedBytes ?? 0;
  const ramFreeBytes =
    sensors?.ramFreeBytes ?? telemetry?.ramFreeBytes ?? Math.max(0, ramTotalBytes - ramUsedBytes);
  const ramFreePct = ramTotalBytes > 0 ? (ramFreeBytes / ramTotalBytes) * 100 : 0;
  const primaryStick = telemetry?.hardware?.ramSticks?.[0];
  const ramSpecLabel = primaryStick
    ? [primaryStick.memoryType, primaryStick.speedMhz ? `${primaryStick.speedMhz} MHz` : '']
        .filter(Boolean)
        .join(' · ')
    : '';
  const gpuUtil = sensors?.gpu?.utilPercent ?? 0;
  const gpuPowerPct =
    sensors?.gpu && sensors.gpu.powerLimitWatts > 0
      ? (sensors.gpu.powerWatts / sensors.gpu.powerLimitWatts) * 100
      : 0;
  const cpuPowerPct =
    sensors && sensors.cpuMaxTdpWatts > 0
      ? (sensors.cpuPowerWatts / sensors.cpuMaxTdpWatts) * 100
      : 0;

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Sistem Özeti</h1>
          <p data-keep-minimal="" className="text-xs text-[var(--text-secondary)] mt-1">
            {telemetry
              ? `${telemetry.hostname} · ${telemetry.osName} (Build ${telemetry.osBuild}) · Çalışma süresi: ${formatUptime(telemetry.uptimeSeconds)}`
              : readTimedOut ? 'Sistem bilgilerine erişilemiyor.' : 'Donanım ve sistem verileri okunuyor...'}
            {!telemetry && readTimedOut && window.smp && (
              <button className="ml-2 underline" onClick={() => { setReadTimedOut(false); void refreshTelemetry(); }}>
                Yeniden dene
              </button>
            )}
          </p>
        </div>
        {sensors && <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full">
          <Activity className="w-3.5 h-3.5 animate-pulse" />
          <span>Canlı İzleme</span>
        </div>}
      </div>

      {problem && <button type="button" data-disk-notice="" onClick={()=>{
        setSelected(problem.diskNumber);
        setActivePage('diskHealth');
      }} className={`flex flex-wrap w-full items-center gap-2 rounded-xl border px-4 py-3 text-left text-sm transition-colors ${
        diskLevel(problem)==='bad' ? 'border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-800 dark:text-rose-300'
        : 'border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 dark:text-amber-300'}`}>
        <strong>{diskLevel(problem)==='bad'?'Kritik disk uyarısı':'Disk uyarısı'}</strong>
        <span>{problem.driveLetters} · {problem.model}</span>
        {diskReports.filter(d=>diskLevel(d)).length>1 && <span>ve diğer diskler</span>}
        <span className="ml-auto font-semibold text-xs">Uyarıları incele →</span>
      </button>}
      <HealthSummary defender={defender} disks={diskReports}/>
      {/* Live System Monitor Cards (CPU / GPU / RAM) */}
      <LayoutSkeleton loading={!telemetry && !sensors && !readTimedOut} label="Donanım okunuyor" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <button
          onClick={() => setActivePage('monitor')}
          className="glass-card rounded-2xl p-4 space-y-3 text-left hover:border-blue-500/40 transition"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center shrink-0">
                <Cpu className="w-4 h-4 text-blue-500" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold">İşlemci (CPU)</div>
                <div className="text-[10px] text-[var(--text-muted)] truncate">
                  {sensors?.cpuModel || telemetry?.cpuModel || '...'}
                </div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xl font-display font-bold text-blue-600 dark:text-blue-400 tabular-nums leading-none">
                {cpuPct == null ? '—' : '%' + Math.round(cpuPct)}
              </div>
              {sensors?.cpuTempC !== null && sensors?.cpuTempC !== undefined && (
                <div className="text-[10px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                  {sensors.cpuTempC} °C
                </div>
              )}
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[var(--text-secondary)]">Kullanım</span>
              <span className="font-mono font-semibold tabular-nums">
                {sensors ? `${(sensors.cpuClockMhz / 1000).toFixed(2)} GHz` : telemetry ? `${telemetry.cpuCores} çekirdek` : '—'}
              </span>
            </div>
            <MiniMeterBar percent={cpuPct ?? 0} className="bg-gradient-to-r from-blue-500 to-cyan-400" />
          </div>
          {sensors && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[var(--text-secondary)]">Güç ({sensors.cpuPowerEstimated ? 'Tahmini' : 'Sensör'})</span>
                <span className="font-mono font-semibold tabular-nums">
                  {sensors.cpuPowerWatts.toFixed(1)} W / {sensors.cpuMaxTdpWatts} W
                </span>
              </div>
              <MiniMeterBar percent={cpuPowerPct} className="bg-gradient-to-r from-amber-500 to-orange-400" />
            </div>
          )}
        </button>

        <button
          onClick={() => setActivePage('monitor')}
          className="glass-card rounded-2xl p-4 space-y-3 text-left hover:border-[var(--border-strong)] transition"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center shrink-0">
                <Zap className="w-4 h-4 text-[var(--tone-blue-fg)]" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold">Ekran Kartı (GPU)</div>
                <div className="text-[10px] text-[var(--text-muted)] truncate">
                  {sensors?.gpu?.name || telemetry?.gpuName || '—'}
                </div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xl font-display font-bold text-[var(--tone-blue-fg)] tabular-nums leading-none">
                {sensors?.gpu ? `${sensors.gpu.tempC} °C` : '—'}
              </div>
              {sensors?.gpu && (
                <div className="text-[10px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                  Yük %{gpuUtil}
                </div>
              )}
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[var(--text-secondary)]">GPU Yükü / VRAM</span>
              <span className="font-mono font-semibold tabular-nums">
                {sensors?.gpu
                  ? `${(sensors.gpu.vramUsedMb / 1024).toFixed(1)} / ${(sensors.gpu.vramTotalMb / 1024).toFixed(0)} GB`
                  : '—'}
              </span>
            </div>
            <MiniMeterBar percent={gpuUtil} className="bg-[var(--tone-blue-solid)]" />
          </div>
          {sensors?.gpu && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[var(--text-secondary)]">Güç / Limit</span>
                <span className="font-mono font-semibold tabular-nums">
                  {sensors.gpu.powerWatts.toFixed(1)} W / {sensors.gpu.powerLimitWatts.toFixed(0)} W
                </span>
              </div>
              <MiniMeterBar percent={gpuPowerPct} className="bg-gradient-to-r from-amber-500 to-rose-400" />
            </div>
          )}
        </button>

        <button
          onClick={() => setActivePage('monitor')}
          className="glass-card rounded-2xl p-4 space-y-3 text-left hover:border-[var(--border-strong)] transition"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center shrink-0">
                <MemoryStick className="w-4 h-4 text-[var(--tone-blue-fg)]" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold">Bellek (RAM)</div>
                <div className="text-[10px] text-[var(--text-muted)] truncate">
                  {ramTotalBytes > 0
                    ? `${formatBytes(ramUsedBytes)} / ${formatBytes(ramTotalBytes)}`
                    : '...'}
                </div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xl font-display font-bold text-[var(--tone-blue-fg)] tabular-nums leading-none">
                {ramPct == null ? '—' : '%' + Math.round(ramPct)}
              </div>
              {ramSpecLabel && (
                <div className="text-[10px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                  {ramSpecLabel}
                </div>
              )}
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[var(--text-secondary)]">Aktif Kullanım</span>
              <span className="font-mono font-semibold tabular-nums">
                {sensors ? `${Math.round(sensors.ramStandbyBytes / 1048576)} MB Önbellek` : '—'}
              </span>
            </div>
            <MiniMeterBar percent={ramPct ?? 0} className="bg-[var(--tone-blue-solid)]" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[var(--text-secondary)]">Kullanılabilir Bellek</span>
              <span className="font-mono font-semibold tabular-nums">
                {ramTotalBytes > 0 ? `${formatBytes(ramFreeBytes)} boş` : '—'}
              </span>
            </div>
            <MiniMeterBar percent={ramFreePct} className="bg-gradient-to-r from-emerald-500 to-teal-400" />
          </div>
        </button>
      </LayoutSkeleton>

      {/* Wireless Device Battery Strip (BatteryHub) */}
      <div className="glass-card rounded-2xl px-4 py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-500/25 flex items-center justify-center shrink-0">
              <BatteryCharging className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold flex items-center gap-2">
                <span>Kablosuz Cihaz Pilleri</span><BatteryHubInfo/>
                {(batteryState?.taskbarRunning || batteryState?.legacyRunning) && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300">
                    Görev Çubuğunda Aktif
                  </span>
                )}
              </div>
              <div className="text-[10px] text-[var(--text-muted)]">
                Logitech, Razer, SteelSeries, Corsair, HyperX, DualSense, Xbox &amp; Bluetooth cihazlar (BatteryHub motoru).
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyBattery || !window.smp?.battery}
              onClick={handleToggleTaskbarBattery}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 border transition disabled:opacity-50 ${
                batteryState?.taskbarRunning || batteryState?.legacyRunning
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                  : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/25'
              }`}
            >
              {busyBattery ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <BatteryCharging className="w-3.5 h-3.5" />
              )}
              {batteryState?.taskbarRunning || batteryState?.legacyRunning
                ? 'Görev Çubuğu Aktif (Kapat)'
                : batteryState?.installed
                  ? 'Görev Çubuğunda Göster'
                  : 'Motoru Kur & Göster (~2.4 MB)'}
            </button>
            <button
              type="button"
              onClick={() => setActivePage('monitor')}
              className="glass-card px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-[var(--text-secondary)] hover:border-cyan-500/35 transition"
            >
              Detay →
            </button>
          </div>
        </div>

        {batteryState && batteryState.devices.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {batteryState.devices.map((dev) => {
              const pct = dev.percent;
              const isLow = pct !== null && pct <= 20;
              const isMid = pct !== null && pct > 20 && pct <= 40;
              const pctCls = isLow
                ? 'text-rose-500 dark:text-rose-400'
                : isMid
                  ? 'text-amber-500 dark:text-amber-300'
                  : 'text-slate-900 dark:text-white';
              const barCls = isLow
                ? 'bg-rose-500'
                : isMid
                  ? 'bg-amber-400'
                  : 'bg-emerald-400';
              return (
                <div
                  key={dev.key}
                  title={`${dev.name}${dev.via ? ` · ${dev.via}` : ''}${dev.detail ? ` · ${dev.detail}` : ''}`}
                  className={`rounded-xl border px-3 py-2 flex items-center gap-2.5 min-w-[165px] transition ${
                    dev.asleep ? 'opacity-65' : ''
                  } ${
                    isLow
                      ? 'bg-rose-500/10 border-rose-500/35'
                      : 'bg-white/[0.03] border-[var(--border-subtle)]'
                  }`}
                >
                  <div className="text-[var(--text-secondary)] shrink-0">
                    {renderBatteryIcon(dev.kind, 'w-4 h-4')}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium truncate max-w-[130px]">{dev.name}</span>
                      <span className={`text-xs font-bold tabular-nums shrink-0 flex items-center gap-0.5 ${pctCls}`}>
                        {pct !== null ? `${pct}%` : dev.level || '—'}
                        {dev.charging && pct !== 100 && <Zap className="w-3 h-3 text-sky-400 fill-sky-400" />}
                        {dev.charging && pct === 100 && <CheckCircle2 className="w-3 h-3 text-emerald-400" />}
                      </span>
                    </div>
                    {pct !== null && <MiniMeterBar percent={pct} className={barCls} />}
                  </div>
                </div>
              );
            })}
          </div>
        ) : batteryState?.installed ? (
          <div className="text-[11px] text-[var(--text-muted)]">
            Şu an pil bilgisi okunan aktif kablosuz cihaz algılanmadı.
          </div>
        ) : null}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          onClick={() => setActivePage('catalog')}
          className="glass-card rounded-2xl p-4 text-left hover:border-blue-500/40"
        >
          <Package className="w-5 h-5 text-blue-400 mb-2.5" />
          <div className="text-2xl font-display font-bold">{installedStatus ? catalogInstalledCount : '—'} / {catalog.length}</div>
          <div className="text-xs text-[var(--text-muted)] mt-0.5">Katalogdan Yüklü</div>
        </button>

        <button
          onClick={() => setActivePage('catalog')}
          className="glass-card rounded-2xl p-4 text-left hover:border-amber-500/40"
        >
          <ArrowUpCircle className="w-5 h-5 text-amber-400 mb-2.5" />
          <div className="text-2xl font-display font-bold">{installedStatus ? catalogUpgradableCount : '—'}</div>
          <div className="text-xs text-[var(--text-muted)] mt-0.5">Bekleyen Güncelleme</div>
        </button>

        <button
          onClick={() => setActivePage('security')}
          className="glass-card rounded-2xl p-4 text-left hover:border-emerald-500/40"
        >
          <ShieldCheck
            className={`w-5 h-5 mb-2.5 ${
              defender?.realTimeProtectionEnabled ? 'text-emerald-400' : 'text-amber-400'
            }`}
          />
          <div className="text-base font-display font-bold">
            {defender === null
              ? 'Kontrol...'
              : defender.realTimeProtectionEnabled
              ? 'Koruma Aktif'
              : 'İnceleme Gerekli'}
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-1">Windows Defender</div>
        </button>

        <button
          onClick={() => setActivePage('drivers')}
          className="glass-card rounded-2xl p-4 text-left hover:border-cyan-500/40"
        >
          <Monitor className="w-5 h-5 text-cyan-400 mb-2.5" />
          <div className="text-sm font-semibold truncate">{telemetry?.gpuName ?? '...'}</div>
          <div className="text-xs text-[var(--text-muted)] mt-1.5 truncate">
            {telemetry?.cpuModel ?? 'Ekran Kartı & İşlemci'}
          </div>
        </button>
      </div>

      {/* Quick Actions */}
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2.5">
          Hızlı İşlemler
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          {[
            { id: 'catalog' as const, title: 'Toplu Kurulum', desc: `${catalog.length} program & preset`, icon: Package, color: 'text-blue-400' },
            { id: 'cleaner' as const, title: 'Disk Temizle', desc: 'Temp & tarayıcı cache', icon: Sparkles, color: 'text-cyan-400' },
            {
              id: 'diskHealth' as const,
              title: 'Disk Sağlığı',
              desc: diskHealth
                ? `${diskLevel(diskHealth) ? 'Uyarı var' : diskHealth.healthLabel}${diskHealth.healthPercent !== null ? ` · %${diskHealth.healthPercent}` : ''}${
                    diskHealth.temperatureC !== null ? ` · ${diskHealth.temperatureC} °C` : ''
                  }`
                : 'S.M.A.R.T. izleme',
              icon: HardDrive,
              color:
                diskHealth && diskLevel(diskHealth) === 'bad'
                  ? 'text-rose-400'
                  : diskHealth && diskLevel(diskHealth) === 'caution'
                  ? 'text-amber-400'
                  : 'text-sky-400',
            },
            { id: 'uninstaller' as const, title: 'Derin Kaldırıcı', desc: 'Kalıntısız silme', icon: Trash2, color: 'text-rose-400' },
            { id: 'startup' as const, title: 'Başlangıç Yönet', desc: 'Açılış hızlandırma', icon: Power, color: 'text-emerald-400' },
          ].map((a) => (
            <motion.button
              key={a.id}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                if (a.id==='diskHealth' && problem) setSelected(problem.diskNumber);
                setActivePage(a.id);
              }}
              className="glass-card rounded-2xl p-3.5 flex items-center gap-3 text-left"
            >
              <div className={`w-10 h-10 shrink-0 rounded-xl bg-white/5 border border-[var(--border-subtle)] flex items-center justify-center ${a.color}`}>
                <a.icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold break-words">{a.title}</div>
                <div className="text-[11px] text-[var(--text-muted)] break-words">{a.desc}</div>
              </div>
            </motion.button>
          ))}
        </div>
      </div>

      {/* Initial Loading Skeleton for Disks, Hardware & Peripherals */}
      {!telemetry && !readTimedOut && (
        <div className="space-y-4">
          <div className="glass-card rounded-2xl p-4 space-y-3 smp-shimmer">
            <div className="flex items-center justify-between gap-2">
              <div className="h-4 w-56 rounded-lg bg-slate-400/20" />
              <span className="text-[11px] text-[var(--text-muted)]">
                Depolama Birimleri, Donanım ve Bağlı Cihazlar yükleniyor...
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="h-3 w-3/4 rounded bg-slate-400/20" />
                <div className="h-2.5 w-full rounded-full bg-slate-400/15" />
              </div>
              <div className="space-y-2">
                <div className="h-3 w-2/3 rounded bg-slate-400/20" />
                <div className="h-2.5 w-full rounded-full bg-slate-400/15" />
              </div>
            </div>
          </div>
          <div className="glass-card rounded-2xl p-4 space-y-3 smp-shimmer">
            <div className="h-4 w-44 rounded-lg bg-slate-400/20" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[0,1,2,3].map(i=><div key={i} className="h-24 rounded-xl bg-slate-400/15" />)}
            </div>
            <div className="h-16 rounded-xl bg-slate-400/15" />
          </div>
          <div className="glass-card rounded-2xl p-4 space-y-3 smp-shimmer">
            <div className="h-4 w-44 rounded-lg bg-slate-400/20" />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {[0,1,2,3,4,5].map(i=><div key={i} className="h-20 rounded-xl bg-slate-400/15" />)}
            </div>
          </div>
        </div>
      )}

      {/* All Disks & USB Drives */}
      {disks.length > 0 && (
        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <HardDrive className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold">Depolama Birimleri & USB Bellekler</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {disks.map((d) => (
              <div key={d.drive} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold flex items-center gap-1.5 min-w-0">
                    {d.isRemovable && <Usb className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                    <span className="truncate">
                      {d.drive} <span className="font-normal text-[var(--text-muted)]">({d.label})</span>
                    </span>
                    {d.isRemovable && (
                      <span className="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                        USB Bellek
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[var(--text-secondary)] tabular-nums">
                      {formatBytes(d.usedBytes)} / {formatBytes(d.totalBytes)} (%{d.usedPercent})
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border tabular-nums ${
                        d.usedPercent > 88
                          ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          : 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25'
                      }`}
                    >
                      {formatBytes(d.freeBytes)} boş
                    </span>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${d.usedPercent}%` }}
                    transition={{ duration: 0.7 }}
                    className={`h-full rounded-full ${
                      d.usedPercent > 88
                        ? 'bg-gradient-to-r from-rose-500 to-orange-500'
                        : d.isRemovable
                        ? 'bg-gradient-to-r from-cyan-500 to-teal-400'
                        : 'bg-gradient-to-r from-blue-500 to-cyan-400'
                    }`}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Hardware & System Components */}
      {telemetry && (
        <div className="glass-card rounded-2xl p-4 space-y-3.5">
          <div className="flex items-center gap-2">
            <CircuitBoard className="w-4 h-4 text-[var(--tone-blue-fg)]" />
            <h3 className="text-sm font-semibold">Donanım & Sistem Bileşenleri</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-start gap-2.5">
              <CircuitBoard className="w-4 h-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[11px] text-[var(--text-muted)]">Anakart</div>
                <div
                  className="text-xs font-semibold truncate"
                  title={telemetry.hardware?.motherboard || '—'}
                >
                  {(telemetry.hardware?.motherboard || 'Bilinmiyor')
                    .replace(/\s*\(?\s*(Default string|To be filled by O\.E\.M\.|Not Applicable|Undefined)\s*\)?\s*/gi, ' ')
                    .replace(/\s{2,}/g, ' ')
                    .trim() || 'Bilinmiyor'}
                </div>
                {(telemetry.hardware?.biosVersion || telemetry.hardware?.biosDate) && (
                  <div className="text-[10px] text-[var(--text-muted)] mt-0.5 truncate">
                    BIOS:{' '}
                    {[telemetry.hardware.biosVersion, telemetry.hardware.biosDate]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
              </div>
            </div>

            {/* CPU */}
            <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-start gap-2.5">
              <Cpu className="w-4 h-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[11px] text-[var(--text-muted)]">İşlemci</div>
                <div className="text-xs font-semibold truncate" title={telemetry.cpuModel}>
                  {telemetry.cpuModel}
                </div>
                <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                  {telemetry.cpuCores} mantıksal çekirdek
                </div>
              </div>
            </div>

            {/* GPU */}
            <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-start gap-2.5">
              <Monitor className="w-4 h-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[11px] text-[var(--text-muted)]">Ekran Kartı</div>
                <div className="text-xs font-semibold truncate" title={telemetry.gpuName}>
                  {telemetry.gpuName}
                </div>
                {telemetry.hardware?.displaySummary && (
                  <div
                    className="text-[10px] text-[var(--text-muted)] mt-0.5 truncate"
                    title={telemetry.hardware.displaySummary}
                  >
                    {telemetry.hardware.displaySummary}
                  </div>
                )}
              </div>
            </div>

            {/* Network / Connection */}
            {(() => {
              const net = telemetry.peripherals?.networkInfo || telemetry.peripherals?.network;
              const adapterName = net?.adapter || telemetry.hardware?.networkAdapter || '';
              const isWifi =
                Boolean(net?.wifiSsid) ||
                (net?.connectionType || '').toLowerCase().includes('wi-fi') ||
                (net?.connectionType || '').toLowerCase().includes('wifi') ||
                (net?.connectionType || '').toLowerCase().includes('wireless') ||
                (net?.connectionType || '').toLowerCase().includes('kablosuz');
              const connLabel = isWifi
                ? net?.wifiSsid
                  ? `Wi-Fi · ${net.wifiSsid}`
                  : 'Wi-Fi'
                : net?.connectionType || adapterName
                ? 'Kablolu (Ethernet)'
                : '';

              if (!adapterName && !connLabel) return null;

              return (
                <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-start gap-2.5">
                  {isWifi ? (
                    <Wifi className="w-4 h-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                  ) : (
                    <Network className="w-4 h-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[11px] text-[var(--text-muted)]">Ağ / Bağlantı</div>
                    <div className="text-xs font-semibold truncate" title={connLabel}>
                      {connLabel || adapterName}
                    </div>
                    {adapterName && connLabel && (
                      <div
                        className="text-[10px] text-[var(--text-muted)] mt-0.5 truncate"
                        title={adapterName}
                      >
                        {adapterName}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Liquid Cooler / RGB Controller */}
            {Array.isArray(telemetry.hardware?.coolingDevices) &&
              telemetry.hardware.coolingDevices.length > 0 && (
                <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-start gap-2.5 md:col-span-2">
                  <Fan className="w-4 h-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Sıvı Soğutma / RGB Denetleyici
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {telemetry.hardware.coolingDevices.map((dev, i) => (
                        <span
                          key={`${dev}-${i}`}
                          className="px-2 py-0.5 rounded-md bg-white/5 border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-secondary)]"
                        >
                          {dev}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
          </div>

          {/* RAM & Sticks */}
          <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <MemoryStick className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                <span className="text-xs font-semibold">Bellek / RAM</span>
              </div>
              <span className="text-xs font-mono text-[var(--text-secondary)] tabular-nums">
                {telemetry.hardware?.ramSummary || formatBytes(telemetry.ramTotalBytes)}
              </span>
            </div>
            {Array.isArray(telemetry.hardware?.ramSticks) && telemetry.hardware.ramSticks.length > 0 && (() => {
              const sticks = telemetry.hardware.ramSticks;
              const formatRamSlot = (slot?: string, idx = 0) =>
                (slot || `DIMM ${idx + 1}`)
                  .replace(/^Controller\d+-/i, '')
                  .replace(/^DIMM([A-Z]\d+)$/i, 'DIMM $1');
              const gridCols =
                sticks.length >= 4
                  ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
                  : sticks.length > 1
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : 'grid-cols-1';
              return (
                <div className={`grid ${gridCols} gap-2`}>
                  {sticks.map((stick, i) => (
                    <div
                      key={`${stick.slot}-${i}`}
                      className="px-3 py-2 rounded-lg bg-white/5 border border-[var(--border-subtle)] space-y-0.5 min-w-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-[11px] font-semibold text-[var(--text-primary)] truncate"
                          title={stick.slot || `DIMM ${i + 1}`}
                        >
                          {formatRamSlot(stick.slot, i)}
                        </span>
                        <span className="text-[11px] font-mono font-semibold text-[var(--text-primary)] tabular-nums shrink-0">
                          {formatBytes(stick.capacityBytes)}
                        </span>
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] truncate">
                        {[
                          stick.manufacturer || 'Bilinmeyen',
                          stick.memoryType,
                          stick.speedMhz > 0 ? `${stick.speedMhz} MHz` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          {/* Physical Storage Models */}
          {Array.isArray(telemetry.hardware?.storageModels) && telemetry.hardware.storageModels.length > 0 && (() => {
            const sortedDisks = [...telemetry.hardware.storageModels].sort((a, b) => {
              const rank = (d: typeof a) => {
                const bus = (d.busType || '').toLowerCase();
                const media = (d.mediaType || '').toLowerCase();
                const model = (d.model || '').toLowerCase();
                if (bus.includes('usb') || model.includes('usb') || model.includes('flash')) return 4;
                if (bus.includes('nvme') || media.includes('ssd') || model.includes('ssd') || model.includes('nvme')) return 1;
                if (media.includes('hdd')) return 2;
                return 3;
              };
              const diff = rank(a) - rank(b);
              return diff !== 0 ? diff : (b.sizeBytes || 0) - (a.sizeBytes || 0);
            });
            return (
              <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                  <span className="text-xs font-semibold">Fiziksel Diskler</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {sortedDisks.map((disk, i) => (
                    <div
                      key={`${disk.model}-${i}`}
                      className="px-2.5 py-2 rounded-lg bg-white/5 border border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate" title={disk.model}>{disk.model}</div>
                        {(disk.busType || disk.mediaType) && (
                          <div className="text-[10px] text-[var(--text-muted)]">
                            {[disk.mediaType, disk.busType].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </div>
                      <span className="font-mono text-[var(--text-secondary)] shrink-0 tabular-nums">
                        {formatBytes(disk.sizeBytes)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Connected Peripherals */}
      {telemetry && (
        <div className="glass-card rounded-2xl p-4 space-y-3.5">
          <div className="flex items-center gap-2">
            <Usb className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-semibold">Bağlı Cihazlar & Çevre Birimleri</h3>
          </div>

          {(() => {
            const p = telemetry.peripherals;
            const monitorDetails = Array.isArray(p?.monitorDetails) ? p!.monitorDetails : [];
            const monitors =
              monitorDetails.length > 0
                ? []
                : Array.isArray(p?.monitors) && p.monitors.length > 0
                ? p.monitors
                : telemetry.hardware?.displaySummary
                ? [telemetry.hardware.displaySummary]
                : [];
            const keyboards = Array.isArray(p?.keyboards) ? p.keyboards : [];
            const mice = Array.isArray(p?.mice) ? p.mice : [];
            const gamepads = Array.isArray(p?.gamepads) ? p.gamepads : [];
            const audioDevices = Array.isArray(p?.audioDevices) ? p.audioDevices : [];
            const net = p?.networkInfo || p?.network;
            const netAdapter = net?.adapter || telemetry.hardware?.networkAdapter || '';
            const gatewayIp = net?.gateway || net?.gatewayIp || '';
            const wifiSsid = net?.wifiSsid || '';
            const ipAddress = net?.ipAddress || '';
            const subnetMask = net?.subnetMask || '';
            const dnsServers = Array.isArray(net?.dnsServers) ? net!.dnsServers.filter(Boolean) : [];
            const dhcpServer = net?.dhcpServer || '';
            const isWifi =
              Boolean(wifiSsid) ||
              (net?.connectionType || '').toLowerCase().includes('wi-fi') ||
              (net?.connectionType || '').toLowerCase().includes('wifi') ||
              (net?.connectionType || '').toLowerCase().includes('wireless') ||
              (net?.connectionType || '').toLowerCase().includes('kablosuz');
            const connectionPill = isWifi
              ? wifiSsid
                ? `Wi-Fi: ${wifiSsid}`
                : 'Wi-Fi'
              : netAdapter || net?.connectionType
              ? 'Kablolu'
              : '';

            return (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {/* Monitörler */}
                <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-start gap-2.5">
                  <Monitor className="w-4 h-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] text-[var(--text-muted)]">Monitörler</div>
                    {monitorDetails.length > 0 ? (
                      <div className="space-y-1 mt-0.5">
                        {monitorDetails.map((m, i) => {
                          const spec = [
                            m.name,
                            m.width > 0 && m.height > 0 ? `${m.width}×${m.height}` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ');
                          const fullLabel = m.refreshRate > 0 ? `${spec} @ ${m.refreshRate} Hz` : spec;
                          return (
                            <div
                              key={`${m.name}-${i}`}
                              className="flex items-center gap-1.5 min-w-0"
                            >
                              <span
                                className="text-xs font-semibold truncate"
                                title={fullLabel}
                              >
                                {fullLabel}
                              </span>
                              {m.isPrimary && (
                                <span className="shrink-0 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-white/5 text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                                  Ana
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : monitors.length > 0 ? (
                      <div className="space-y-0.5 mt-0.5">
                        {monitors.map((m, i) => (
                          <div key={`${m}-${i}`} className="text-xs font-semibold truncate" title={m}>
                            {m}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">Algılanmadı</div>
                    )}
                  </div>
                </div>

                {/* Klavye */}
                <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-start gap-2.5">
                  <Keyboard className="w-4 h-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] text-[var(--text-muted)]">Klavye</div>
                    {keyboards.length > 0 ? (
                      <div className="space-y-0.5 mt-0.5">
                        {keyboards.map((k, i) => (
                          <div key={`${k}-${i}`} className="text-xs font-semibold truncate" title={k}>
                            {k}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">Algılanmadı</div>
                    )}
                  </div>
                </div>

                {/* Fare */}
                <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-start gap-2.5">
                  <Mouse className="w-4 h-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] text-[var(--text-muted)]">Fare</div>
                    {mice.length > 0 ? (
                      <div className="space-y-0.5 mt-0.5">
                        {mice.map((m, i) => (
                          <div key={`${m}-${i}`} className="text-xs font-semibold truncate" title={m}>
                            {m}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">Algılanmadı</div>
                    )}
                  </div>
                </div>

                {/* Gamepad / Kontrolcü */}
                <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-start gap-2.5">
                  <Gamepad2
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      gamepads.length > 0 ? 'text-[var(--text-secondary)]' : 'text-[var(--text-muted)]'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] text-[var(--text-muted)]">Gamepad / Kontrolcü</div>
                    {gamepads.length > 0 ? (
                      <div className="space-y-0.5 mt-0.5">
                        {gamepads.map((g, i) => (
                          <div key={`${g}-${i}`} className="text-xs font-semibold truncate" title={g}>
                            {g}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">Bağlı değil</div>
                    )}
                  </div>
                </div>

                {/* Ses & Mikrofon */}
                <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-start gap-2.5">
                  <Headphones className="w-4 h-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] text-[var(--text-muted)]">Ses & Mikrofon</div>
                    {audioDevices.length > 0 ? (
                      <div className="space-y-0.5 mt-0.5">
                        {audioDevices.map((a, i) => (
                          <div key={`${a}-${i}`} className="text-xs font-semibold truncate" title={a}>
                            {a}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">Algılanmadı</div>
                    )}
                  </div>
                </div>

                {/* Ağ & Modem */}
                <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-start gap-2.5 md:col-span-2">
                  {isWifi ? (
                    <Wifi className="w-4 h-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                  ) : (
                    <Network className="w-4 h-4 text-[var(--text-secondary)] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="text-[11px] text-[var(--text-muted)]">Ağ & Modem</div>
                      {connectionPill && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-white/5 text-[var(--text-secondary)] border-[var(--border-subtle)]">
                          {connectionPill}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-semibold truncate" title={netAdapter || 'Algılanmadı'}>
                      {netAdapter || 'Bağlı ağ adaptörü algılanmadı'}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                      {ipAddress && (
                        <span className="px-2 py-0.5 rounded-md bg-white/5 border border-[var(--border-subtle)] font-mono">
                          IPv4: {ipAddress}
                        </span>
                      )}
                      {subnetMask && (
                        <span className="px-2 py-0.5 rounded-md bg-white/5 border border-[var(--border-subtle)] font-mono">
                          Alt Ağ: {subnetMask}
                        </span>
                      )}
                      {gatewayIp && (
                        <span className="px-2 py-0.5 rounded-md bg-white/5 border border-[var(--border-subtle)] font-mono">
                          Ağ Geçidi: {gatewayIp}
                        </span>
                      )}
                      {dnsServers.length > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-white/5 border border-[var(--border-subtle)] font-mono">
                          DNS: {dnsServers.join(', ')}
                        </span>
                      )}
                      {dhcpServer && (
                        <span className="px-2 py-0.5 rounded-md bg-white/5 border border-[var(--border-subtle)] font-mono">
                          DHCP: {dhcpServer}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};
