import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowUpCircle,
  Cpu,
  HardDrive,
  Monitor,
  Package,
  Power,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatBytes, formatUptime } from '../data/presets';
import { DefenderStatus } from '../types/smp';

const CircularGauge: React.FC<{
  value: number;
  label: string;
  sublabel: string;
  color: string;
}> = ({ value, label, sublabel, color }) => {
  const r = 42;
  const circ = 2 * Math.PI * r;
  const clamped = Math.min(100, Math.max(0, value));
  const offset = circ - (clamped / 100) * circ;

  return (
    <div className="glass-card rounded-2xl p-4 flex flex-col items-center justify-center">
      <div className="relative w-28 h-28">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke="rgba(148,163,184,0.16)"
            strokeWidth="8"
          />
          <motion.circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circ}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-display font-bold tabular-nums">{Math.round(clamped)}%</span>
        </div>
      </div>
      <div className="text-sm font-semibold mt-2">{label}</div>
      <div className="text-[11px] text-[var(--text-muted)] text-center mt-0.5 truncate max-w-full">
        {sublabel}
      </div>
    </div>
  );
};

export const DashboardPage: React.FC = () => {
  const { telemetry, catalog, installedStatus, setActivePage, isAppInstalled } = useApp();
  const [defender, setDefender] = useState<DefenderStatus | null>(null);

  useEffect(() => {
    window.smp?.defender.status().then(setDefender).catch(() => {});
  }, []);

  const disks = Array.isArray(telemetry?.disks) ? telemetry.disks : [];
  const primaryDisk = disks[0];
  const installedCount = catalog.filter(isAppInstalled).length;
  const upgradableCount = Array.isArray(installedStatus?.upgradableIds)
    ? installedStatus.upgradableIds.length
    : 0;

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Sistem Özeti</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {telemetry
              ? `${telemetry.hostname} · ${telemetry.osName} (Build ${telemetry.osBuild}) · Çalışma süresi: ${formatUptime(telemetry.uptimeSeconds)}`
              : 'Donanım ve sistem verileri okunuyor...'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full">
          <Activity className="w-3.5 h-3.5 animate-pulse" />
          <span>Canlı İzleme</span>
        </div>
      </div>

      {/* Live Gauges */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <CircularGauge
          value={telemetry?.cpuUsagePercent ?? 0}
          label="CPU Kullanımı"
          sublabel={telemetry ? `${telemetry.cpuCores} mantıksal çekirdek` : '...'}
          color="#3b82f6"
        />
        <CircularGauge
          value={telemetry?.ramUsedPercent ?? 0}
          label="RAM Belleği"
          sublabel={
            telemetry
              ? `${formatBytes(telemetry.ramUsedBytes)} / ${formatBytes(telemetry.ramTotalBytes)}`
              : '...'
          }
          color="#8b5cf6"
        />
        <CircularGauge
          value={primaryDisk?.usedPercent ?? 0}
          label={primaryDisk ? `Disk (${primaryDisk.drive})` : 'Ana Disk'}
          sublabel={
            primaryDisk
              ? `${formatBytes(primaryDisk.freeBytes)} boş alan`
              : '...'
          }
          color="#06b6d4"
        />
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          onClick={() => setActivePage('catalog')}
          className="glass-card rounded-2xl p-4 text-left hover:border-blue-500/40"
        >
          <Package className="w-5 h-5 text-blue-400 mb-2.5" />
          <div className="text-2xl font-display font-bold">{installedCount} / {catalog.length}</div>
          <div className="text-xs text-[var(--text-muted)] mt-0.5">Katalogdan Yüklü</div>
        </button>

        <button
          onClick={() => setActivePage('catalog')}
          className="glass-card rounded-2xl p-4 text-left hover:border-amber-500/40"
        >
          <ArrowUpCircle className="w-5 h-5 text-amber-400 mb-2.5" />
          <div className="text-2xl font-display font-bold">{upgradableCount}</div>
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
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { id: 'catalog' as const, title: 'Toplu Kurulum', desc: '132 program & preset', icon: Package, color: 'text-blue-400' },
            { id: 'cleaner' as const, title: 'Disk Temizle', desc: 'Temp & tarayıcı cache', icon: Sparkles, color: 'text-cyan-400' },
            { id: 'uninstaller' as const, title: 'Derin Kaldırıcı', desc: 'Kalıntısız silme', icon: Trash2, color: 'text-rose-400' },
            { id: 'startup' as const, title: 'Başlangıç Yönet', desc: 'Açılış hızlandırma', icon: Power, color: 'text-emerald-400' },
          ].map((a) => (
            <motion.button
              key={a.id}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => setActivePage(a.id)}
              className="glass-card rounded-2xl p-3.5 flex items-center gap-3 text-left"
            >
              <div className={`w-10 h-10 rounded-xl bg-white/5 border border-[var(--border-subtle)] flex items-center justify-center ${a.color}`}>
                <a.icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{a.title}</div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">{a.desc}</div>
              </div>
            </motion.button>
          ))}
        </div>
      </div>

      {/* All Disks */}
      {disks.length > 0 && (
        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <HardDrive className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold">Depolama Birimleri</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {disks.map((d) => (
              <div key={d.drive} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">
                    {d.drive} <span className="font-normal text-[var(--text-muted)]">({d.label})</span>
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    {formatBytes(d.usedBytes)} / {formatBytes(d.totalBytes)} ({d.usedPercent}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${d.usedPercent}%` }}
                    transition={{ duration: 0.7 }}
                    className={`h-full rounded-full ${
                      d.usedPercent > 88
                        ? 'bg-gradient-to-r from-rose-500 to-orange-500'
                        : 'bg-gradient-to-r from-blue-500 to-cyan-400'
                    }`}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Hidden unused icon guard */}
      <span className="hidden">
        <Cpu className="w-0 h-0" />
        <Shield className="w-0 h-0" />
      </span>
    </div>
  );
};
