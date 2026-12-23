import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Globe,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Terminal,
  Wifi,
  Wrench,
} from 'lucide-react';
import {
  DnsPreset,
  NetworkAndRepairState,
  PingTargetResult,
  RepairTool,
} from '../types/smp';
import { useApp } from '../context/AppContext';

const DNS_PRESETS: Array<{ id: DnsPreset; label: string; desc: string; servers: string }> = [
  { id: 'auto', label: 'Otomatik (ISP)', desc: 'Modem / ISS varsayılanı', servers: 'DHCP' },
  { id: 'cloudflare', label: 'Cloudflare', desc: 'En hızlı gizlilik odaklı DNS', servers: '1.1.1.1 · 1.0.0.1' },
  { id: 'google', label: 'Google DNS', desc: 'Yüksek kararlılık', servers: '8.8.8.8 · 8.8.4.4' },
  { id: 'adguard', label: 'AdGuard DNS', desc: 'Reklam & takipçi engelleyici', servers: '94.140.14.14' },
  { id: 'quad9', label: 'Quad9', desc: 'Zararlı site koruması', servers: '9.9.9.9' },
];

const REPAIR_TOOLS: Array<{ id: RepairTool; title: string; desc: string; Icon: React.FC<{ className?: string }> }> = [
  { id: 'flushdns', title: 'DNS Temizle', desc: 'ipconfig /flushdns', Icon: Globe },
  { id: 'winsock', title: 'Winsock & IP Sıfırla', desc: 'Ağ yığınını onarır', Icon: RotateCcw },
  { id: 'sfc', title: 'SFC /scannow', desc: 'Bozuk sistem dosyalarını onarır', Icon: ShieldCheck },
  { id: 'dism', title: 'DISM /RestoreHealth', desc: 'Windows bileşen deposunu onarır', Icon: Wrench },
  { id: 'restorePoint', title: 'Geri Yükleme Noktası', desc: 'Mevcut sistem yedeği alır', Icon: History },
];

export const NetworkPage: React.FC = () => {
  const { pushToast } = useApp();
  const [state, setState] = useState<NetworkAndRepairState | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyDns, setBusyDns] = useState<DnsPreset | null>(null);
  const [pings, setPings] = useState<PingTargetResult[]>([]);
  const [pinging, setPinging] = useState(false);
  const [runningTool, setRunningTool] = useState<RepairTool | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!window.smp?.network) return;
    setLoading(true);
    try {
      const res = await window.smp.network.state();
      setState(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    if (!window.smp?.network) return;
    return window.smp.network.onLog((line) => {
      setLogs((prev) => [...prev.slice(-150), line]);
    });
  }, [load]);

  const handleSetDns = async (preset: DnsPreset) => {
    if (!window.smp?.network || !state?.dns.adapterName) return;
    setBusyDns(preset);
    try {
      const res = await window.smp.network.setDns(state.dns.adapterName, preset);
      if (res.success) {
        pushToast('DNS güncellendi', 'success', `${state.dns.adapterName} · ${preset.toUpperCase()}`);
        await load();
      } else {
        pushToast('DNS değiştirilemedi', 'warning', res.error);
      }
    } finally {
      setBusyDns(null);
    }
  };

  const handlePingTest = async () => {
    if (!window.smp?.network) return;
    setPinging(true);
    try {
      const res = await window.smp.network.pingSuite();
      setPings(res);
    } finally {
      setPinging(false);
    }
  };

  const handleRunRepair = async (tool: RepairTool) => {
    if (!window.smp?.network || runningTool) return;
    setRunningTool(tool);
    setLogs([]);
    try {
      const res = await window.smp.network.runRepair(tool);
      pushToast(res.message, res.success ? 'success' : 'warning');
      if (tool === 'restorePoint') await load();
    } finally {
      setRunningTool(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight flex items-center gap-2.5">
            <Wifi className="w-6 h-6 text-cyan-400" />
            <span>Ağ, DNS & Sistem Onarım</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Tek tıkla DNS değiştirici, canlı oyun/DNS ping testi, SFC/DISM onarım ve geri yükleme noktaları
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Yenile
        </button>
      </div>

      {/* DNS Switcher */}
      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold">Aktif Bağdaştırıcı & DNS</div>
            <div className="text-xs text-[var(--text-muted)] mt-0.5">
              {state?.dns.interfaceDescription || 'Yükleniyor...'}
              {state?.dns.dnsServers.length ? ` · Mevcut: ${state.dns.dnsServers.join(', ')}` : ''}
            </div>
          </div>
          {state?.dns.adapterName && (
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25">
              {state.dns.adapterName}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {DNS_PRESETS.map((p) => {
            const active = state?.dns.activePreset === p.id;
            return (
              <button
                key={p.id}
                onClick={() => handleSetDns(p.id)}
                disabled={busyDns !== null || !state?.dns.adapterName}
                className={`rounded-xl p-3 text-left border transition ${
                  active
                    ? 'bg-cyan-500/15 border-cyan-500/50'
                    : 'glass-card hover:border-cyan-500/35'
                }`}
              >
                <div className="text-xs font-semibold flex items-center justify-between gap-1">
                  <span>{p.label}</span>
                  {busyDns === p.id && <Loader2 className="w-3 h-3 animate-spin text-cyan-400" />}
                </div>
                <div className="text-[10px] font-mono text-cyan-600 dark:text-cyan-300 mt-0.5">
                  {p.servers}
                </div>
                <div className="text-[10px] text-[var(--text-muted)] mt-1">{p.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Ping Test */}
      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-semibold flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            <span>Canlı Ping Testi</span>
          </div>
          <button
            onClick={handlePingTest}
            disabled={pinging}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition"
          >
            {pinging ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
            Ping Testi Başlat
          </button>
        </div>

        {pings.length === 0 ? (
          <div className="text-xs text-[var(--text-muted)] py-3">
            DNS ve oyun sunucularına olan gecikmeyi (ms) ölçmek için teste basın.
          </div>
        ) : (
          <div className="space-y-2">
            {pings.map((p) => {
              const barPct = p.avgMs === null ? 0 : Math.min(100, Math.max(8, (p.avgMs / 120) * 100));
              const barColor =
                p.status === 'good'
                  ? 'bg-emerald-500'
                  : p.status === 'fair'
                  ? 'bg-amber-500'
                  : p.status === 'high'
                  ? 'bg-rose-500'
                  : 'bg-slate-500';
              return (
                <div key={p.id} className="flex items-center gap-3 text-xs">
                  <div className="w-36 shrink-0 font-medium truncate">{p.label}</div>
                  <div className="w-28 shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                    {p.host}
                  </div>
                  <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
                    <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${barPct}%` }} />
                  </div>
                  <div className="w-16 text-right font-mono font-semibold tabular-nums">
                    {p.avgMs !== null ? `${p.avgMs} ms` : '—'}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* System Repair & Restore Point */}
      <div className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Sistem Onarım & Geri Yükleme
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {REPAIR_TOOLS.map((t) => (
            <button
              key={t.id}
              onClick={() => handleRunRepair(t.id)}
              disabled={runningTool !== null}
              className="glass-card rounded-2xl p-3.5 text-left hover:border-blue-500/40 disabled:opacity-50 transition"
            >
              <div className="flex items-center justify-between mb-2">
                <t.Icon className="w-4 h-4 text-blue-400" />
                {runningTool === t.id && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />}
              </div>
              <div className="text-xs font-semibold">{t.title}</div>
              <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{t.desc}</div>
            </button>
          ))}
        </div>

        {logs.length > 0 && (
          <div className="glass-card rounded-2xl p-4 bg-black/40">
            <div className="flex items-center gap-2 text-xs font-medium text-cyan-300 mb-2">
              <Terminal className="w-3.5 h-3.5" /> Onarım Günlüğü
            </div>
            <div className="max-h-48 overflow-y-auto font-mono text-[11px] space-y-1 text-slate-300">
              {logs.map((l, i) => (
                <div key={i}>{l}</div>
              ))}
            </div>
          </div>
        )}

        {state && state.restorePoints.length > 0 && (
          <div className="glass-card rounded-2xl p-4">
            <div className="text-xs font-semibold mb-2">Mevcut Geri Yükleme Noktaları</div>
            <div className="space-y-1.5">
              {state.restorePoints.map((rp) => (
                <div
                  key={rp.sequenceNumber}
                  className="flex items-center justify-between text-xs px-3 py-1.5 rounded-lg bg-white/5"
                >
                  <span className="font-medium truncate">
                    #{rp.sequenceNumber} · {rp.description}
                  </span>
                  <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                    {rp.creationTime.slice(0, 8)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
