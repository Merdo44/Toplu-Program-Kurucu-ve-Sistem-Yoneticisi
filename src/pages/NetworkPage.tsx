import { LoadingRows, LayoutSkeleton } from '../components/SkeletonLoader';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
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
  User,
  Wifi,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  DiagnosticFinding,
  DnsPreset,
  NetworkAndRepairState,
  PingTargetResult,
  RepairTool,
  SpeedTestProgressEvent,
  SpeedTestResult,
  TcpConnectionEntry,
} from '../types/smp';
import { useApp } from '../context/AppContext';

const DNS_PRESETS: Array<{ id: DnsPreset; label: string; desc: string; servers: string }> = [
  { id: 'auto', label: 'Otomatik (ISP)', desc: 'Modem / ISS varsayılanı', servers: 'DHCP' },
  { id: 'cloudflare', label: 'Cloudflare', desc: 'En hızlı · oyun dostu DNS', servers: '1.1.1.1 · 1.0.0.1' },
  { id: 'cloudflareFamily', label: 'Cloudflare Aile', desc: 'Çocuk & kötü amaçlı site filtresi', servers: '1.1.1.3 · 1.0.0.3' },
  { id: 'google', label: 'Google DNS', desc: 'Yüksek kararlılık ve hız', servers: '8.8.8.8 · 8.8.4.4' },
  { id: 'adguard', label: 'AdGuard DNS', desc: 'Reklam & takipçi engelleyici', servers: '94.140.14.14' },
  { id: 'opendns', label: 'OpenDNS (Cisco)', desc: 'Oltalama & güvenlik filtresi', servers: '208.67.222.222' },
  { id: 'quad9', label: 'Quad9', desc: 'Zararlı site koruması', servers: '9.9.9.9' },
  { id: 'yandex', label: 'Yandex DNS', desc: 'Hızlı alternatif çözümleyici', servers: '77.88.8.8 · 77.88.8.1' },
];

const REPAIR_TOOLS: Array<{ id: RepairTool; title: string; desc: string; Icon: React.FC<{ className?: string }> }> = [
  { id: 'flushdns', title: 'DNS Temizle', desc: 'ipconfig /flushdns', Icon: Globe },
  { id: 'winsock', title: 'Winsock & IP Sıfırla', desc: 'Ağ yığınını onarır', Icon: RotateCcw },
  { id: 'sfc', title: 'SFC /scannow', desc: 'Bozuk sistem dosyalarını onarır', Icon: ShieldCheck },
  { id: 'dism', title: 'DISM /RestoreHealth', desc: 'Windows bileşen deposunu onarır', Icon: Wrench },
  { id: 'restorePoint', title: 'Geri Yükleme Noktası', desc: 'Windows ayarları için geri yükleme noktası oluşturur', Icon: History },
];

// Non-linear Ookla Speedtest scale stops (0..1000 Mbps across 270 deg arc)
const SPEED_STOPS = [0, 5, 10, 50, 100, 250, 500, 750, 1000];
const ARC_START_DEG = -135;
const ARC_SWEEP_DEG = 270;

function mbpsToFraction(mbps: number): number {
  if (!Number.isFinite(mbps) || mbps <= 0) return 0;
  if (mbps >= 1000) return 1;
  for (let i = 0; i < SPEED_STOPS.length - 1; i++) {
    const a = SPEED_STOPS[i];
    const b = SPEED_STOPS[i + 1];
    if (mbps >= a && mbps <= b) {
      const local = (mbps - a) / (b - a);
      return (i + local) / (SPEED_STOPS.length - 1);
    }
  }
  return 0;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const SmoothSpeedBar: React.FC<{
  targetPercent: number;
  isUpload: boolean;
  active: boolean;
}> = ({ targetPercent, isUpload, active }) => {
  const barRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef(targetPercent);
  const targetRef = useRef(targetPercent);

  useEffect(() => {
    targetRef.current = targetPercent;
    if (targetPercent === 0 || (targetPercent < currentRef.current - 25 && active)) {
      currentRef.current = targetPercent;
      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${Math.max(0, Math.min(1, currentRef.current / 100))})`;
      }
      return;
    }
    let rafId = 0;
    const step = () => {
      const diff = targetRef.current - currentRef.current;
      if (Math.abs(diff) > 0.03) {
        currentRef.current += diff * 0.14;
        if (barRef.current) {
          barRef.current.style.transform = `scaleX(${Math.max(0, Math.min(1, currentRef.current / 100))})`;
        }
        rafId = requestAnimationFrame(step);
      } else {
        currentRef.current = targetRef.current;
        if (barRef.current) {
          barRef.current.style.transform = `scaleX(${Math.max(0, Math.min(1, currentRef.current / 100))})`;
        }
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [targetPercent, active]);

  return (
    <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-white/5 overflow-hidden">
      <div
        ref={barRef}
        className={`h-full w-full origin-left will-change-transform ${
          isUpload
            ? 'bg-gradient-to-r from-indigo-500 via-purple-400 to-fuchsia-400 shadow-[0_0_10px_rgba(168,85,247,0.75)]'
            : 'bg-gradient-to-r from-sky-500 via-cyan-400 to-teal-300 shadow-[0_0_10px_rgba(34,211,238,0.75)]'
        }`}
        style={{ transform: `scaleX(${Math.max(0, Math.min(1, targetPercent / 100))})` }}
      />
    </div>
  );
};

const SpeedometerGauge: React.FC<{
  mbps: number;
  phase: 'idle' | SpeedTestProgressEvent['phase'];
}> = ({ mbps, phase }) => {
  const [smoothMbps, setSmoothMbps] = useState(mbps);
  const currentRef = useRef(mbps);
  const targetRef = useRef(mbps);

  useEffect(() => {
    targetRef.current = mbps;
    if (Math.abs(targetRef.current - currentRef.current) <= 0.04) {
      if (currentRef.current !== targetRef.current) {
        currentRef.current = targetRef.current;
        setSmoothMbps(currentRef.current);
      }
      return;
    }
    let rafId = 0;
    const tick = () => {
      const diff = targetRef.current - currentRef.current;
      if (Math.abs(diff) > 0.04) {
        currentRef.current += diff * 0.16;
        setSmoothMbps(currentRef.current);
        rafId = requestAnimationFrame(tick);
      } else {
        currentRef.current = targetRef.current;
        setSmoothMbps(currentRef.current);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [mbps]);

  const cx = 170;
  const cy = 154;
  const r = 114;
  const frac = mbpsToFraction(smoothMbps);
  const needleAngle = ARC_START_DEG + frac * ARC_SWEEP_DEG;
  const activeEnd = ARC_START_DEG + Math.max(0.001, frac) * ARC_SWEEP_DEG;
  const isUpload = phase === 'upload';
  const trackPath = describeArc(cx, cy, r, ARC_START_DEG, ARC_START_DEG + ARC_SWEEP_DEG);
  const activePath = frac > 0.002 ? describeArc(cx, cy, r, ARC_START_DEG, activeEnd) : '';

  return (
    <div className="relative w-full max-w-[350px] mx-auto select-none">
      <svg viewBox="0 0 340 296" className="w-full h-auto overflow-visible">
        <defs>
          <linearGradient id="speedGradDl" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#0ea5e9" />
            <stop offset="55%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#7dd3fc" />
          </linearGradient>
          <linearGradient id="speedGradUl" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#d99b16" />
            <stop offset="55%" stopColor="#eab338" />
            <stop offset="100%" stopColor="#f5c451" />
          </linearGradient>
          <linearGradient id="needleGrad" x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="rgba(148,163,184,0)" />
            <stop offset="100%" stopColor="#e2e8f0" />
          </linearGradient>
        </defs>

        {/* Background track */}
        <path
          d={trackPath}
          fill="none"
          stroke="rgba(148,163,184,0.18)"
          strokeWidth="18"
          strokeLinecap="butt"
        />

        {/* Lightweight outer glow stroke (zero blur filter lag) */}
        {activePath && (
          <path
            d={activePath}
            fill="none"
            stroke={isUpload ? '#f5c451' : '#38bdf8'}
            strokeWidth="26"
            strokeOpacity="0.2"
            strokeLinecap="butt"
          />
        )}

        {/* Active main arc */}
        {activePath && (
          <path
            d={activePath}
            fill="none"
            stroke={isUpload ? 'url(#speedGradUl)' : 'url(#speedGradDl)'}
            strokeWidth="18"
            strokeLinecap="butt"
          />
        )}

        {/* Scale labels (cleanly separated from center readout) */}
        {SPEED_STOPS.map((stop, idx) => {
          const ang = ARC_START_DEG + (idx / (SPEED_STOPS.length - 1)) * ARC_SWEEP_DEG;
          const pt = polarToCartesian(cx, cy, 86, ang);
          return (
            <text
              key={stop}
              x={pt.x}
              y={pt.y + 4}
              textAnchor="middle"
              className="fill-[var(--text-muted)] text-[11px] font-semibold font-mono"
            >
              {stop}
            </text>
          );
        })}

        {/* Animated tapered needle (60 FPS interpolated) */}
        <g transform={`rotate(${needleAngle} ${cx} ${cy})`}>
          <polygon
            points={`${cx - 7.5},${cy + 8} ${cx + 7.5},${cy + 8} ${cx + 2.5},${cy - 74} ${cx - 2.5},${cy - 74}`}
            fill="url(#needleGrad)"
          />
        </g>

        {/* Center digital readout */}
        <text
          x={cx}
          y={cy + 78}
          textAnchor="middle"
          className="fill-[var(--text-primary)] font-mono font-bold tabular-nums"
          fontSize="32"
        >
          {smoothMbps > 0.05 ? smoothMbps.toFixed(2) : '— —'}
        </text>
        <text
          x={cx}
          y={cy + 100}
          textAnchor="middle"
          className="fill-[var(--text-secondary)] text-[11px] font-medium"
        >
          {phase === 'ip'
            ? 'Sunucu bulunuyor...'
            : phase === 'ping'
            ? 'Ping ölçülüyor...'
            : phase === 'download'
            ? '↓ Download Mbps'
            : phase === 'upload'
            ? '↑ Upload Mbps'
            : 'Mbps'}
        </text>
      </svg>
    </div>
  );
};

export const NetworkPage: React.FC<{repair?: boolean}> = ({repair = false}) => {
  const { pushToast, setPageActivity } = useApp();
  const [state, setState] = useState<NetworkAndRepairState | null>(null);
  const [loading, setLoading] = useState(Boolean(window.smp?.network));
  const [busyDns, setBusyDns] = useState<DnsPreset | null>(null);
  const [pings, setPings] = useState<PingTargetResult[]>([]);
  const [pinging, setPinging] = useState(false);
  const [runningTool, setRunningTool] = useState<RepairTool | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [repairPercent, setRepairPercent] = useState<number | null>(null);
  const [lastRepairNotice, setLastRepairNotice] = useState<string | null>(null);
  const [connections, setConnections] = useState<TcpConnectionEntry[]>([]);
  const [loadingConns, setLoadingConns] = useState(false);
  const [connFilter, setConnFilter] = useState<'ALL' | 'Established' | 'Listen'>('ALL');
  const [connQuery, setConnQuery] = useState('');

  const handleLoadConnections = async () => {
    if (!window.smp?.network?.connections) return;
    setLoadingConns(true);
    try {
      const list = await window.smp.network.connections();
      setConnections(Array.isArray(list) ? list : []);
    } catch {
      pushToast('Ağ bağlantıları okunamadı', 'error');
    } finally {
      setLoadingConns(false);
    }
  };

  const handleKillConnProc = async (conn: TcpConnectionEntry) => {
    if (!window.smp?.monitor?.killProcess) return;
    const ok = window.confirm(`"${conn.processName}" (PID: ${conn.pid}) sürecini sonlandırmak istiyor musunuz?`);
    if (!ok) return;
    const res = await window.smp.monitor.killProcess(conn.pid);
    if (res.success) {
      setConnections((prev) => prev.filter((c) => c.pid !== conn.pid));
      pushToast('Süreç sonlandırıldı', 'success', conn.processName);
    } else {
      pushToast('Süreç sonlandırılamadı', 'error', res.error);
    }
  };

  const filteredConnections = connections.filter((c) => {
    if (connFilter !== 'ALL' && c.state !== connFilter) return false;
    const q = connQuery.trim().toLowerCase();
    if (!q) return true;
    return `${c.processName} ${c.pid} ${c.localAddress}:${c.localPort} ${c.remoteAddress}:${c.remotePort}`
      .toLowerCase()
      .includes(q);
  });
  const logBoxRef = useRef<HTMLDivElement>(null);
  const [speedResult, setSpeedResult] = useState<SpeedTestResult | null>(null);
  const [speedLive, setSpeedLive] = useState<SpeedTestProgressEvent | null>(null);
  const [speedTesting, setSpeedTesting] = useState(false);
  const [hideIp, setHideIp] = useState(false);
  const [findings, setFindings] = useState<DiagnosticFinding[] | null>(null);
  const [diagnosing, setDiagnosing] = useState(false);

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
    const offLog = window.smp.network.onLog((line) => {
      const pctMatch = line.match(/Doğrulama\s*%(\d+)|(\d+(?:\.\d+)?)\s*%/i);
      const parsedPct = pctMatch ? Math.min(100, Math.round(Number(pctMatch[1] || pctMatch[2]))) : null;
      if (parsedPct !== null) {
        setRepairPercent(parsedPct);
      }
      const isProgressLine = /^Doğrulama\s*%\d+\s*tamamlandı$/i.test(line.trim());
      setLogs((prev) => {
        if (isProgressLine && prev.length > 0 && /^Doğrulama\s*%\d+\s*tamamlandı$/i.test(prev[prev.length - 1].trim())) {
          return [...prev.slice(0, -1), line];
        }
        return [...prev.slice(-150), line];
      });
    });
    const offSpeed = window.smp.network.onSpeedProgress?.((ev) => {
      setSpeedLive(ev);
    });
    return () => {
      offLog?.();
      offSpeed?.();
    };
  }, [load]);

  useEffect(() => {
    if (logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [logs]);

  const handleSpeedTest = async () => {
    if (!window.smp?.network) return;
    setSpeedTesting(true);
    setPageActivity('network', { status: 'running', percent: 0 });
    setSpeedLive({
      phase: 'ip',
      currentMbps: 0,
      downloadMbps: 0,
      uploadMbps: 0,
      pingMs: null,
      jitterMs: null,
      publicIp: '...',
      isp: '...',
      city: '',
    });
    try {
      const res = await window.smp.network.speedTest();
      setSpeedResult(res);
      setSpeedLive({
        phase: 'done',
        currentMbps: res.downloadMbps,
        downloadMbps: res.downloadMbps,
        uploadMbps: res.uploadMbps,
        pingMs: res.pingMs,
        jitterMs: res.jitterMs ?? null,
        publicIp: res.publicIp,
        isp: res.isp,
        city: res.city,
      });
      setPageActivity('network', { status: 'done', percent: 100 });
      pushToast(
        'Hız testi tamamlandı',
        'success',
        `↓ ${res.downloadMbps} Mbps · ↑ ${res.uploadMbps} Mbps · ${res.pingMs ?? '—'} ms`
      );
    } catch {
      setPageActivity('network', { status: 'error' });
      pushToast('Hız testi başarısız', 'error');
    } finally {
      setSpeedTesting(false);
    }
  };

  const handleDiagnose = async () => {
    if (!window.smp?.network) return;
    setDiagnosing(true);
    setPageActivity('repair', { status: 'running' });
    try {
      const res = await window.smp.network.diagnose();
      setFindings(Array.isArray(res) ? res : []);
      setPageActivity('repair', { status: 'done' });
    } catch {
      setPageActivity('repair', { status: 'error' });
      pushToast('Sistem teşhisi başarısız', 'error');
    } finally {
      setDiagnosing(false);
    }
  };

  const maskedIp = (ip: string) =>
    hideIp && ip && ip !== '...' ? ip.replace(/\d+\.\d+$/, '•••.•••') : ip;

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
    setPageActivity('network', { status: 'running' });
    try {
      const res = await window.smp.network.pingSuite();
      setPings(res);
      setPageActivity('network', { status: 'done' });
    } catch {
      setPageActivity('network', { status: 'error' });
    } finally {
      setPinging(false);
    }
  };

  const formatWmiDate = (raw: string): string => {
    const m = String(raw || '').match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/);
    if (!m) return raw.slice(0, 10);
    return `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}`;
  };

  const handleRunRepair = async (tool: RepairTool) => {
    if (!window.smp?.network || runningTool) return;
    setRunningTool(tool);
    setPageActivity(repair ? 'repair' : 'network', { status: 'running' });
    setLogs([]);
    setRepairPercent(null);
    setLastRepairNotice(null);
    try {
      const res = await window.smp.network.runRepair(tool);
      setPageActivity(repair ? 'repair' : 'network', { status: res.success ? 'done' : 'error' });
      pushToast(res.message, res.success ? 'success' : 'warning');
      if (res.success) {
        if (tool === 'winsock') {
          setLastRepairNotice('Winsock sıfırlandı · Tam etki için bilgisayarınızı yeniden başlatmanız önerilir.');
        } else if (tool === 'sfc' || tool === 'dism') {
          setLastRepairNotice('Onarım komutu tamamlandı. Ayrıntılar için işlem günlüğünü kontrol edin.');
        } else if (tool === 'restorePoint') {
          setLastRepairNotice('Geri yükleme noktası oluşturuldu. Kişisel dosyalar bu işleme dahil değildir.');
        } else {
          setLastRepairNotice('DNS önbelleği temizlendi · Yeniden başlatma gerekmiyor.');
        }
      }
      if (tool === 'restorePoint') await load();
      if (findings !== null) {
        await handleDiagnose();
      }
    } catch {
      setPageActivity(repair ? 'repair' : 'network', {status:'error'});
      pushToast('Onarım sonucu alınamadı', 'error', 'İşlem günlüğünü kontrol edin.');
    } finally {
      setRunningTool(null);
    }
  };

  const handleInternetTroubleshoot = async () => {
    if (!window.smp?.network || runningTool) return;
    setRunningTool('flushdns');
    setLogs([]);
    setRepairPercent(null);
    try {
      const dns = await window.smp.network.runRepair('flushdns');
      setRunningTool('winsock');
      const winsock = await window.smp.network.runRepair('winsock');
      const ok = dns.success && winsock.success;
      pushToast(ok ? 'Ağ onarımı tamamlandı' : 'Bazı ağ işlemleri başarısız',
        ok ? 'success' : 'warning', [dns.message, winsock.message].join(' · '));
    } catch {
      pushToast('Ağ onarımının sonucu alınamadı', 'error');
    } finally {
      setRunningTool(null);
    }
  };

  const displayDl = speedLive?.downloadMbps ?? speedResult?.downloadMbps ?? 0;
  const displayUl = speedLive?.uploadMbps ?? speedResult?.uploadMbps ?? 0;
  const displayPing = speedLive?.pingMs ?? speedResult?.pingMs ?? null;
  const displayJitter = speedLive?.jitterMs ?? speedResult?.jitterMs ?? null;
  const displayIp = speedLive?.publicIp ?? speedResult?.publicIp ?? '';
  const displayIsp = speedLive?.isp ?? speedResult?.isp ?? '';
  const displayCity = speedLive?.city ?? speedResult?.city ?? '';
  const gaugePhase: 'idle' | SpeedTestProgressEvent['phase'] = speedLive?.phase ?? 'idle';
  const gaugeMbps =
    gaugePhase === 'upload'
      ? speedLive?.currentMbps ?? displayUl
      : gaugePhase === 'download'
      ? speedLive?.currentMbps ?? displayDl
      : gaugePhase === 'done'
      ? displayDl
      : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight flex items-center gap-2.5">
            {repair ? <Stethoscope className="w-6 h-6 text-cyan-400" /> : <Wifi className="w-6 h-6 text-cyan-400" />}
            <span>{repair ? 'Sistem Onarımı' : 'Ağ & İnternet'}</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Ookla tarzı canlı hız testi, 8 popüler DNS ön ayarı, oyun ping testi ve kolay sorun giderme merkezi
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

      <LayoutSkeleton loading={loading && !state} label={repair ? 'Geri yükleme noktaları okunuyor…' : 'Ağ bağlantıları okunuyor…'}>
      {!repair && <>
      {/* Ookla Speedtest-style Card */}
      <div className="relative glass-card rounded-2xl overflow-hidden p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold flex items-center gap-2">
            <Gauge className="w-4 h-4 text-cyan-400" />
            <span>İnternet Hız Testi (Speedtest)</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setHideIp((v) => !v)}
              className="glass-card px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 hover:border-cyan-500/40 transition"
            >
              {hideIp ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{hideIp ? 'IP Göster' : 'IP Gizle'}</span>
            </button>
            <button
              data-sel-btn=""
              onClick={handleSpeedTest}
              disabled={speedTesting}
              className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition shadow-glow"
            >
              {speedTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Gauge className="w-3.5 h-3.5" />}
              {speedTesting ? 'Ölçülüyor...' : 'Hız Testi Başlat'}
            </button>
          </div>
        </div>

        {/* Top Download / Upload Cards */}
        <div className="grid grid-cols-2 gap-3 max-w-md mx-auto">
          <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-500 dark:text-cyan-400">
              <ArrowDown className="w-3.5 h-3.5" /> Download
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-right mt-1">
              {displayDl > 0 ? displayDl.toFixed(2) : '— —'}
            </div>
            <div className="text-[10px] text-[var(--text-muted)] text-right">Mbps</div>
          </div>

          <div className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-500 dark:text-violet-400">
              <ArrowUp className="w-3.5 h-3.5" /> Upload
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-right mt-1">
              {displayUl > 0 ? displayUl.toFixed(2) : '— —'}
            </div>
            <div className="text-[10px] text-[var(--text-muted)] text-right">Mbps</div>
          </div>
        </div>

        {/* Ping / Jitter strip */}
        <div className="flex items-center justify-center gap-5 text-xs font-medium">
          <span className="inline-flex items-center gap-1.5">
            <span className="text-[var(--text-muted)]">Ping ms</span>
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-mono font-bold tabular-nums">
              {displayPing !== null ? displayPing : '—'}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="text-[var(--text-muted)]">Jitter</span>
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            <span className="font-mono font-bold tabular-nums">
              {displayJitter !== null ? `${displayJitter} ms` : '—'}
            </span>
          </span>
        </div>

        {/* Animated Ookla-style SVG Speedometer */}
        <SpeedometerGauge mbps={gaugeMbps} phase={gaugePhase} />

        {/* ISP & IP Footer */}
        {(displayIp || displayIsp) && (
          <div className="flex flex-wrap items-center justify-center gap-8 mt-4 pt-4 pb-1 text-xs border-t border-[var(--border-subtle)]">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full border border-[var(--border-strong)] flex items-center justify-center text-[var(--text-muted)]">
                <User className="w-4 h-4" />
              </div>
              <div>
                <div className="font-semibold">{displayIsp || 'Bilinmiyor'}</div>
                <div className="font-mono text-[11px] text-[var(--text-muted)]">
                  {displayIp ? maskedIp(displayIp) : '—'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full border border-[var(--border-strong)] flex items-center justify-center text-cyan-400">
                <Globe className="w-4 h-4" />
              </div>
              <div>
                <div className="font-semibold">Cloudflare Edge</div>
                <div className="text-[11px] text-[var(--text-muted)]">{displayCity || 'Otomatik'}</div>
              </div>
            </div>
          </div>
        )}

        {/* Ookla-style Smooth 60fps Bottom Progress Bar */}
        {(speedTesting || (speedLive?.progressPercent ?? 0) > 0) && (
          <SmoothSpeedBar
            targetPercent={Math.min(100, Math.max(0, speedLive?.progressPercent ?? (speedTesting ? 5 : 0)))}
            isUpload={gaugePhase === 'upload'}
            active={speedTesting}
          />
        )}
      </div>

      {/* DNS Switcher (8 presets) */}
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

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {DNS_PRESETS.map((p) => {
            const active = state?.dns.activePreset === p.id;
            return (
              <button
                key={p.id}
                onClick={() => handleSetDns(p.id)}
                disabled={busyDns !== null || !state?.dns.adapterName}
                data-sel-active={active ? '1' : '0'}
                className={`rounded-xl p-3 text-left border transition ${
                  active
                    ? 'bg-[var(--sel-bg)] border-[var(--sel-border)]'
                    : 'glass-card hover:border-[var(--sel-border)]'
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
            <span>Oyun & DNS Ping Testi</span>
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
            7 DNS ve 6 gerçek oyun sunucusuna (TR & Avrupa) olan gecikmeyi (ms) ölçmek için teste basın.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {([
              { title: 'DNS Sunucuları', group: 'dns' as const },
              { title: 'Oyun Sunucuları (TR & Avrupa)', group: 'game' as const },
            ]).map((sec) => {
              const list = pings.filter((p) => (p.group || 'dns') === sec.group);
              if (list.length === 0) return null;
              return (
                <div key={sec.group} className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {sec.title} ({list.length})
                  </div>
                  {list.map((p) => {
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
                      <div key={p.id} className="flex items-center gap-2.5 text-xs">
                        <div className="w-44 shrink-0 font-medium truncate" title={p.host}>
                          {p.label}
                        </div>
                        <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
                          <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${barPct}%` }} />
                        </div>
                        <div className="w-14 text-right font-mono font-semibold tabular-nums shrink-0">
                          {p.avgMs !== null ? `${p.avgMs} ms` : '—'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>

      </>}
      {/* Beginner-Friendly Quick Troubleshooter */}
      <div className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {repair ? 'Windows sorun giderme' : 'Ağ sorun giderme'}
        </h2>
        <div className={repair ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : 'grid'}>
          {!repair ? <button
            onClick={handleInternetTroubleshoot}
            disabled={runningTool !== null}
            className="glass-card rounded-2xl p-4 text-left hover:border-cyan-500/45 disabled:opacity-50 transition"
          >
            <div className="text-sm font-semibold text-cyan-600 dark:text-cyan-300">
              İnternet yavaş / siteler açılmıyor
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mt-1">
              Önce DNS önbelleğini temizler, ardından Winsock ağ yığınını sıfırlar.
            </p>
          </button> : <>
          <button onClick={() => handleRunRepair('sfc')}
            disabled={runningTool !== null}
            className="glass-card rounded-2xl p-4 text-left hover:border-violet-500/45 disabled:opacity-50 transition"
          >
            <div className="text-sm font-semibold text-violet-600 dark:text-violet-300">
              Windows kasıyor / hata veriyor
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mt-1">
              Bozuk Windows sistem dosyalarını SFC /scannow ile otomatik tarayıp onarır.
            </p>
          </button>

          <button
            onClick={() => handleRunRepair('restorePoint')}
            disabled={runningTool !== null}
            className="glass-card rounded-2xl p-4 text-left hover:border-emerald-500/45 disabled:opacity-50 transition"
          >
            <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-300">
              Geri yükleme noktası oluştur
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mt-1">
              Bir sorun olursa geri dönebilmek için Windows Geri Yükleme Noktası oluşturur.
            </p>
          </button>
          </>}
        </div>
      </div>

      {repair && <>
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
            className="px-3.5 py-1.5 rounded-xl bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] border border-[var(--btn-primary-border)] text-[var(--btn-primary-fg)] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition"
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

      </>}
      {/* System Repair & Restore Point */}
      <div className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {repair ? 'Windows onarım araçları' : 'Ağ onarım araçları'}
        </h2>
        <div className={repair ? 'grid grid-cols-1 sm:grid-cols-3 gap-3' : 'grid grid-cols-1 sm:grid-cols-2 gap-3'}>
          {REPAIR_TOOLS.filter(t => (t.id === 'flushdns' || t.id === 'winsock') !== repair).map((t) => (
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
          <div className="smp-log rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-cyan-300">
              <span className="flex items-center gap-2">
                <Terminal className="w-3.5 h-3.5" /> Onarım Günlüğü
              </span>
              {repairPercent !== null && (
                <span className="font-mono font-bold tabular-nums text-emerald-300">
                  %{repairPercent}
                </span>
              )}
            </div>
            {repairPercent !== null && (
              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-500 to-emerald-400 transition-all duration-200"
                  style={{ width: `${repairPercent}%` }}
                />
              </div>
            )}
            <div
              ref={logBoxRef}
              className="max-h-52 overflow-y-auto font-mono space-y-1 smp-log-lines"
            >
              {logs.map((l, i) => (
                <div key={i}>{l}</div>
              ))}
            </div>
          </div>
        )}

        {lastRepairNotice && (
          <div className="rounded-xl px-3.5 py-2.5 bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{lastRepairNotice}</span>
          </div>
        )}

        {repair && state && state.restorePoints.length > 0 && (
          <div className="glass-card rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold">Mevcut Geri Yükleme Noktaları</div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Windows bu tarihlerde otomatik yedek aldı. Bilgisayarda sorun çıkarsa sistemi bu tarihlerden birine geri döndürebilirsiniz.
                </p>
              </div>
              <button
                onClick={() => window.smp?.network.openRestoreUi()}
                className="glass-card px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-blue-500/40 shrink-0 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Sistem Geri Yüklemeyi Aç
              </button>
            </div>
            <div className="space-y-1.5">
              {state.restorePoints.map((rp) => (
                <div
                  key={rp.sequenceNumber}
                  className="flex items-center justify-between gap-3 text-xs px-3 py-2 rounded-lg bg-black/[0.03] dark:bg-white/5"
                >
                  <span className="font-medium truncate">
                    #{rp.sequenceNumber} · {rp.description}
                  </span>
                  <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0 tabular-nums">
                    {formatWmiDate(rp.creationTime)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {!repair && <>
      {/* Live TCP Connections & Port Monitor (TCPView) */}
      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              <span>Canlı Ağ Bağlantıları & Port Monitörü (TCPView)</span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
              Hangi uygulamanın hangi IP ve porta bağlandığını görün, gerekirse süreci sonlandırın
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'Established', 'Listen'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setConnFilter(st)}
                data-sel-active={connFilter === st ? '1' : '0'}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                  connFilter === st
                    ? 'bg-[var(--sel-bg)] border-[var(--sel-border)] text-[var(--sel-fg)]'
                    : 'glass-card text-[var(--text-secondary)]'
                }`}
              >
                {st === 'ALL' ? 'Tümü' : st === 'Established' ? 'ESTABLISHED' : 'LISTEN'}
              </button>
            ))}
            <button
              onClick={handleLoadConnections}
              disabled={loadingConns}
              className="px-3 py-1.5 rounded-xl bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] border border-[var(--btn-primary-border)] text-[var(--btn-primary-fg)] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingConns ? 'animate-spin' : ''}`} />
              Bağlantıları Tara
            </button>
          </div>
        </div>

        {(connections.length > 0 || loadingConns) && (
          <>
            <input
              value={connQuery}
              onChange={(e) => setConnQuery(e.target.value)}
              spellCheck={false}
              placeholder="Süreç, IP veya port ara..."
              className="glass-card px-3 py-1.5 rounded-xl text-xs outline-none w-full max-w-sm focus:ring-2 focus:ring-cyan-500/40"
            />
            <div className="max-h-72 overflow-y-auto rounded-xl border border-[var(--border-subtle)]">
              <table className="w-full text-[11px] text-left">
                <thead className="sticky top-0 bg-[var(--bg-panel)] border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-2 px-3">Uygulama</th>
                    <th className="py-2 px-2">PID</th>
                    <th className="py-2 px-2">Yerel</th>
                    <th className="py-2 px-2">Uzak</th>
                    <th className="py-2 px-2">Durum</th>
                    <th className="py-2 px-3 text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingConns && !connections.length && <LoadingRows label="Ağ bağlantıları" columns={["72%","55%","76%","82%","62%","40%"]}/> }
                  {filteredConnections.map((c, idx) => (
                    <tr
                      key={`${c.pid}-${c.localPort}-${c.remoteAddress}-${c.remotePort}-${idx}`}
                      className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-white/[0.03]"
                    >
                      <td className="py-1.5 px-3 font-semibold truncate max-w-[160px]">{c.processName}</td>
                      <td className="py-1.5 px-2 font-mono text-[var(--text-muted)]">{c.pid}</td>
                      <td className="py-1.5 px-2 font-mono">{c.localAddress}:{c.localPort}</td>
                      <td className="py-1.5 px-2 font-mono">{c.remoteAddress}:{c.remotePort}</td>
                      <td className="py-1.5 px-2">
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] border font-medium ${
                            c.state === 'Established'
                              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                              : 'bg-blue-500/15 border-blue-500/30 text-blue-700 dark:text-blue-300'
                          }`}
                        >
                          {c.state}
                        </span>
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        {c.pid > 4 && (
                          <button
                            onClick={() => handleKillConnProc(c)}
                            className="px-2 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-[10px] font-semibold"
                          >
                            Sonlandır
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      </>}
    </LayoutSkeleton>
    </div>
  );
};
