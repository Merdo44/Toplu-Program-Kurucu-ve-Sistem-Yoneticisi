import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  FolderSearch,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Terminal,
  Zap,
  Radar,
} from 'lucide-react';
import { DefenderStatus } from '../types/smp';
import { useApp } from '../context/AppContext';

export const SecurityPage: React.FC = () => {
  const { pushToast } = useApp();
  const [status, setStatus] = useState<DefenderStatus | null>(null);
  const [scanning, setScanning] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [logs, setLogs] = useState<string[]>([]);

  const loadStatus = async () => {
    if (!window.smp) return;
    try {
      const s = await window.smp.defender.status();
      setStatus(s ?? null);
    } catch {
      setStatus(null);
      pushToast('Güvenlik durumu alınamadı', 'warning');
    }
  };

  useEffect(() => {
    loadStatus();
    if (!window.smp) return;
    return window.smp.defender.onLog((line) => {
      setLogs((prev) => [...prev.slice(-100), line]);
    });
  }, []);

  useEffect(() => {
    if (!scanning) return;
    setElapsed(0);
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [scanning]);

  const handleUpdateSignatures = async () => {
    if (!window.smp) return;
    setUpdating(true);
    setLogs([]);
    try {
      const ok = await window.smp.defender.updateSignatures();
      pushToast(
        ok ? 'İmzalar güncellendi' : 'Güncelleme başarısız',
        ok ? 'success' : 'warning'
      );
      loadStatus();
    } catch {
      pushToast('İmza güncelleme hatası', 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleScan = async (type: 'QuickScan' | 'FullScan' | 'CustomScan') => {
    if (!window.smp) return;
    let customPath: string | undefined;
    if (type === 'CustomScan') {
      const selected = await window.smp.system.selectFolder();
      if (!selected) return;
      customPath = selected;
    }
    setScanning(true);
    setLogs([]);
    try {
      const res = await window.smp.defender.scan(type, customPath);
      if (res.cancelled) {
        pushToast('Tarama durduruldu', 'warning');
      } else if (res.success) {
        pushToast(
          res.threatsFound > 0 ? 'Tehdit bulundu!' : 'Sistem temiz',
          res.threatsFound > 0 ? 'error' : 'success',
          res.threatsFound > 0 ? `${res.threatsFound} olası tehdit` : 'Tehdit tespit edilmedi.'
        );
      }
      loadStatus();
    } catch {
      pushToast('Tarama başlatılamadı', 'error');
    } finally {
      setScanning(false);
    }
  };

  const fmtTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const active = status?.realTimeProtectionEnabled;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Virüs & Tehdit Koruması</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Windows Defender gerçek zamanlı koruma durumu, imza güncellemesi ve canlı tarama motoru
          </p>
        </div>
        <button
          onClick={handleUpdateSignatures}
          disabled={updating || scanning}
          className="glass-card px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 hover:border-blue-500/40 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${updating ? 'animate-spin text-blue-400' : ''}`} />
          İmzaları Güncelle
        </button>
      </div>

      {/* Hero Shield Card */}
      <div className="glass-card rounded-2xl p-6 flex flex-col md:flex-row items-center gap-6">
        <div className="relative w-28 h-28 flex items-center justify-center shrink-0">
          {scanning && (
            <motion.div
              className="absolute inset-0 rounded-full border-2 border-dashed border-cyan-400/60 animate-radar"
            />
          )}
          <div
            className={`w-20 h-20 rounded-2xl flex items-center justify-center shadow-lg ${
              active
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
            }`}
          >
            {active ? <ShieldCheck className="w-10 h-10" /> : <ShieldAlert className="w-10 h-10" />}
          </div>
        </div>

        <div className="flex-1 text-center md:text-left">
          <h2 className="text-xl font-display font-bold">
            {scanning
              ? `Tarama Sürüyor · ${fmtTime(elapsed)}`
              : status === null
              ? 'Durum kontrol ediliyor...'
              : active
              ? 'Bilgisayarınız Korunuyor'
              : 'Gerçek Zamanlı Koruma Kapalı veya Erişim Yok'}
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            İmza sürümü: <span className="font-mono">{status?.signatureVersion || '—'}</span> · Motor:{' '}
            <span className="font-mono">{status?.engineVersion || '—'}</span>
          </p>
          <p className="text-[11px] text-[var(--text-muted)] mt-1">
            Son hızlı tarama:{' '}
            {status && status.quickScanAgeDays >= 0 ? `${status.quickScanAgeDays} gün önce` : 'Bilinmiyor'}
          </p>
        </div>

        {scanning && (
          <button
            onClick={() => window.smp?.defender.cancel()}
            className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold flex items-center gap-2 shrink-0"
          >
            <Square className="w-3.5 h-3.5 fill-current" /> Taramayı Durdur
          </button>
        )}
      </div>

      {/* Scan Buttons */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <button
          onClick={() => handleScan('QuickScan')}
          disabled={scanning || updating}
          className="glass-card rounded-2xl p-4 text-left hover:border-blue-500/40 disabled:opacity-50"
        >
          <Zap className="w-5 h-5 text-blue-400 mb-2" />
          <div className="text-sm font-semibold">Hızlı Tarama</div>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            Tehditlerin en sık gizlendiği kritik sistem klasörlerini tarar.
          </p>
        </button>

        <button
          onClick={() => handleScan('FullScan')}
          disabled={scanning || updating}
          className="glass-card rounded-2xl p-4 text-left hover:border-violet-500/40 disabled:opacity-50"
        >
          <Radar className="w-5 h-5 text-violet-400 mb-2" />
          <div className="text-sm font-semibold">Tam Tarama</div>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            Tüm disk ve çalışan programları derinlemesine denetler.
          </p>
        </button>

        <button
          onClick={() => handleScan('CustomScan')}
          disabled={scanning || updating}
          className="glass-card rounded-2xl p-4 text-left hover:border-cyan-500/40 disabled:opacity-50"
        >
          <FolderSearch className="w-5 h-5 text-cyan-400 mb-2" />
          <div className="text-sm font-semibold">Özel Klasör Taraması</div>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            Seçtiğiniz tek bir klasörü veya sürücüyü tarar.
          </p>
        </button>
      </div>

      {/* Live Output */}
      {logs.length > 0 && (
        <div className="glass-card rounded-2xl p-4 bg-black/40">
          <div className="flex items-center gap-2 text-xs font-medium text-blue-300 mb-2">
            <Terminal className="w-3.5 h-3.5" /> Defender Günlüğü
          </div>
          <div className="max-h-48 overflow-y-auto font-mono text-[11px] space-y-1 text-slate-300">
            {logs.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
