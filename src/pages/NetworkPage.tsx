import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  Gauge,
  Globe,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Stethoscope,
  Terminal,
  Wifi,
  Wrench,
} from 'lucide-react';
import {
  DiagnosticFinding,
  DnsPreset,
  NetworkAndRepairState,
  PingTargetResult,
  RepairTool,
  SpeedTestResult,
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
  const [speedResult, setSpeedResult] = useState<SpeedTestResult | null>(null);
  const [speedTesting, setSpeedTesting] = useState(false);
  const [hideIp, setHideIp] = useState(false);
  const [findings, setFindings] = useState<DiagnosticFinding[] | null>(null);
  const [diagnosing, setDiagnosing] = useState(false);

  const handleSpeedTest = async () => {
    if (!window.smp?.network) return;
    setSpeedTesting(true);
    try {
      const res = await window.smp.network.speedTest();
      setSpeedResult(res);
      pushToast(
        'Hız testi tamamlandı',
        'success',
        `↓ ${res.downloadMbps} Mbps · ↑ ${res.uploadMbps} Mbps`
      );
    } catch {
      pushToast('Hız testi başarısız', 'error');
    } finally {
      setSpeedTesting(false);
    }
  };

  const handleDiagnose = async () => {
    if (!window.smp?.network) return;
    setDiagnosing(true);
    try {
      const res = await window.smp.network.diagnose();
      setFindings(Array.isArray(res) ? res : []);
    } catch {
      pushToast('Sistem teşhisi başarısız', 'error');
    } finally {
      setDiagnosing(false);
    }
  };

  const maskedIp = (ip: string) =>
    hideIp ? ip.replace(/\d+\.\d+$/, '•••.•••') : ip;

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

      {/* Speedtest Card */}
      <div className="glass-card rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold flex items-center gap-2">
              <Gauge className="w-4 h-4 text-blue-400" />
              <span>İnternet Hız Testi (Speedtest)</span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
              Cloudflare ağı üzerinden indirme, yükleme, gecikme ve genel IP ölçümü
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setHideIp((v) => !v)}
              className="glass-card px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 hover:border-blue-500/40 transition"
            >
              {hideIp ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{hideIp ? 'IP Göster' : 'IP Gizle'}</span>
            </button>
            <button
              onClick={handleSpeedTest}
              disabled={speedTesting}
              className="px-3.5 py-1.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition"
            >
              {speedTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Gauge className="w-3.5 h-3.5" />}
              {speedTesting ? 'Ölçülüyor...' : 'Hız Testi Başlat'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
              <ArrowDown className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">İndirme (Download)</div>
              <div className="text-xl font-bold font-mono tabular-nums">
                {speedResult ? `${speedResult.downloadMbps} Mbps` : '—'}
              </div>
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
              <ArrowUp className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">Yükleme (Upload)</div>
              <div className="text-xl font-bold font-mono tabular-nums">
                {speedResult ? `${speedResult.uploadMbps} Mbps` : '—'}
              </div>
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">Ping (Gecikme)</div>
              <div className="text-xl font-bold font-mono tabular-nums">
                {speedResult?.pingMs != null ? `${speedResult.pingMs} ms` : '—'}
              </div>
            </div>
          </div>
        </div>

        {speedResult && (
          <div className="text-xs text-[var(--text-secondary)] flex flex-wrap items-center gap-x-4 gap-y-1 px-1">
            <span>
              Genel IP: <span className="font-mono font-semibold text-[var(--text-primary)]">{maskedIp(speedResult.publicIp)}</span>
            </span>
            <span>ISS: <strong>{speedResult.isp}</strong></span>
            {speedResult.city && <span>Konum: <strong>{speedResult.city}</strong></span>}
          </div>
        )}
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

      {/* Smart System Diagnostics */}
      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold flex items-center gap-2">
              <Stethoscope className="w-4 h-4 text-violet-400" />
              <span>Akıllı Sistem Teşhis & Öneri</span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
              Hangi onarım aracını kullanacağınızı bilmiyorsanız sistemi tarayın; uygun çözümü önerelim
            </div>
          </div>
          <button
            onClick={handleDiagnose}
            disabled={diagnosing}
            className="px-3.5 py-1.5 rounded-xl bg-violet-500 hover:bg-violet-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition"
          >
            {diagnosing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Stethoscope className="w-3.5 h-3.5" />}
            {diagnosing ? 'Taranıyor...' : 'Sorunları Tara & Öner'}
          </button>
        </div>

        {findings && (
          <div className="space-y-2">
            {findings.map((f) => (
              <div
                key={f.id}
                className={`rounded-xl p-3 border flex flex-wrap items-center justify-between gap-3 ${
                  f.severity === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : f.severity === 'warning'
                    ? 'bg-amber-500/10 border-amber-500/30'
                    : 'bg-rose-500/10 border-rose-500/30'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {f.severity === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        f.severity === 'error' ? 'text-rose-400' : 'text-amber-400'
                      }`}
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">{f.title}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{f.detail}</div>
                  </div>
                </div>
                {f.recommendedTool && (
                  <button
                    onClick={() => handleRunRepair(f.recommendedTool!)}
                    disabled={runningTool !== null}
                    className="px-3 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-600 text-white text-[11px] font-semibold shrink-0 disabled:opacity-50 transition"
                  >
                    {f.actionLabel || 'Şimdi Onar'}
                  </button>
                )}
              </div>
            ))}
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
