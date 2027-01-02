import {useDiskReports} from '../context/DiskReports';
import { SwitchGuide } from '../components/SettingGuides';
import { LayoutSkeleton } from '../components/SkeletonLoader';
import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Cloud,
  ExternalLink,
  FolderSearch,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Square,
  Terminal,
  UploadCloud,
  Zap,
  Radar,
  Lock,
} from 'lucide-react';
import { DefenderStatus } from '../types/smp';
import { useApp } from '../context/AppContext';

type DefenderSettingKey = 'realTime' | 'ransomware' | 'cloud' | 'samples' | 'pua';
type SecuritySection = 'home' | 'virus' | 'ransomware' | 'appbrowser';

interface ProtectionToggleItem {
  key: DefenderSettingKey;
  title: string;
  description: string;
  Icon: React.ComponentType<{ className?: string }>;
  accent: string;
  tamperLocked?: boolean;
  securitySection?: SecuritySection;
  getValue: (s: DefenderStatus | null) => boolean;
}

const PROTECTION_TOGGLES: ProtectionToggleItem[] = [
  {
    key: 'realTime',
    title: 'Gerçek Zamanlı Koruma',
    description:
      'Kötü amaçlı yazılımların çalışmadan önce tespit edilmesini ve engellenmesini sağlar. Tamper Protection açıksa Windows Güvenliği üzerinden değiştirilmelidir.',
    Icon: ShieldCheck,
    accent: 'text-emerald-400',
    tamperLocked: true,
    securitySection: 'virus',
    getValue: (s) => Boolean(s?.realTimeProtectionEnabled),
  },
  {
    key: 'ransomware',
    title: 'Fidye Yazılımı Koruması (Denetimli Klasör Erişimi)',
    description:
      'Önemli klasörlerinizi yetkisiz uygulamalara ve fidye yazılımı şifreleme girişimlerine karşı korur.',
    Icon: Lock,
    accent: 'text-cyan-400',
    tamperLocked: true,
    securitySection: 'ransomware',
    getValue: (s) => Boolean(s?.controlledFolderAccess),
  },
  {
    key: 'cloud',
    title: 'Bulut Tabanlı Koruma',
    description:
      'Yeni ve gelişmekte olan tehditlere karşı gerçek zamanlı bulut koruması ve daha hızlı tespit sunar.',
    Icon: Cloud,
    accent: 'text-blue-400',
    tamperLocked: false,
    getValue: (s) => Boolean(s?.cloudProtection),
  },
  {
    key: 'samples',
    title: 'Otomatik Örnek Gönderimi',
    description:
      'Şüpheli dosyaları Microsoft\'a otomatik göndererek korumanızın hızlıca güncellenmesine yardımcı olur.',
    Icon: UploadCloud,
    accent: 'text-indigo-400',
    tamperLocked: false,
    getValue: (s) => Boolean(s?.sampleSubmission),
  },
  {
    key: 'pua',
    title: 'İstenmeyen Uygulama (PUA) Koruması',
    description:
      'Reklam yazılımı, paketlenmiş ek araçlar ve düşük itibarlı istenmeyen yazılımları engeller.',
    Icon: ShieldBan,
    accent: 'text-amber-400',
    tamperLocked: true,
    securitySection: 'appbrowser',
    getValue: (s) => Boolean(s?.puaProtection),
  },
];

export const SecurityPage: React.FC = () => {
  const { pushToast, setPageActivity } = useApp();
  const {defender:status,setDefender:setStatus}=useDiskReports();
  const [scanning, setScanning] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [togglingKey, setTogglingKey] = useState<DefenderSettingKey | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [logs, setLogs] = useState<string[]>([]);

  const [readingStatus,setReadingStatus] = useState(Boolean(window.smp?.defender));
  const loadStatus = async () => {
    if (!window.smp) return;
    try {
      setReadingStatus(true);
      const s = await window.smp.defender.status();
      setStatus(s ?? null);
    } catch {
      setStatus(null);
      pushToast('Güvenlik durumu alınamadı', 'warning');
    } finally { setReadingStatus(false); }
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

  // Live auto-sync when returning from Windows Security or every 3s while open
  useEffect(() => {
    const onFocus = () => {
      if (togglingKey === null && !scanning && !updating) {
        loadStatus();
      }
    };
    const onVisibility = () => {
      if (!document.hidden && togglingKey === null && !scanning && !updating) {
        loadStatus();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = setInterval(() => {
      if (togglingKey === null && !scanning && !updating && !document.hidden) {
        loadStatus();
      }
    }, 3000);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(timer);
    };
  }, [togglingKey, scanning, updating]);

  const handleUpdateSignatures = async () => {
    if (!window.smp) return;
    setUpdating(true);
    setPageActivity('security', { status: 'running' });
    setLogs([]);
    try {
      const ok = await window.smp.defender.updateSignatures();
      setPageActivity('security', { status: ok ? 'done' : 'error' });
      pushToast(
        ok ? 'İmzalar güncellendi' : 'Güncelleme başarısız',
        ok ? 'success' : 'warning'
      );
      loadStatus();
    } catch {
      setPageActivity('security', { status: 'error' });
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
    setPageActivity('security', { status: 'running' });
    setLogs([]);
    try {
      const res = await window.smp.defender.scan(type, customPath);
      if (res.cancelled) {
        setPageActivity('security', null);
        pushToast('Tarama durduruldu', 'warning');
      } else if (res.success) {
        setPageActivity('security', { status: res.threatsFound > 0 ? 'error' : 'done' });
        pushToast(
          res.threatsFound > 0 ? 'Tehdit bulundu!' : 'Sistem temiz',
          res.threatsFound > 0 ? 'error' : 'success',
          res.threatsFound > 0 ? `${res.threatsFound} olası tehdit` : 'Tehdit tespit edilmedi.'
        );
      }
      loadStatus();
    } catch {
      setPageActivity('security', { status: 'error' });
      pushToast('Tarama başlatılamadı', 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleToggleSetting = async (item: ProtectionToggleItem) => {
    if (!window.smp || !status || togglingKey !== null) return;
    const next = !item.getValue(status);
    setTogglingKey(item.key);
    try {
      const res = await window.smp.defender.setSetting(item.key, next);
      if (typeof res?.actualValue === 'boolean') {
        setStatus((prev) => {
          if (!prev) return prev;
          switch (item.key) {
            case 'realTime':
              return { ...prev, realTimeProtectionEnabled: res.actualValue! };
            case 'ransomware':
              return { ...prev, controlledFolderAccess: res.actualValue! };
            case 'cloud':
              return { ...prev, cloudProtection: res.actualValue! };
            case 'samples':
              return { ...prev, sampleSubmission: res.actualValue! };
            case 'pua':
              return { ...prev, puaProtection: res.actualValue! };
          }
        });
      }
      if (res?.success) {
        pushToast(
          next ? `${item.title} açıldı` : `${item.title} kapatıldı`,
          next ? 'success' : 'warning'
        );
      } else {
        pushToast(
          res?.blockedByTamperProtection ? 'Tamper Protection Etkin' : 'Değişiklik engellendi',
          'warning',
          res?.error ||
            'Kurcalamaya Karşı Koruma (Tamper Protection) veya yönetici izni bu değişikliği engelliyor.'
        );
      }
      await loadStatus();
    } catch {
      pushToast(
        'İşlem başarısız',
        'error',
        'Windows Güvenliği ayarlarını manuel olarak kontrol edin.'
      );
      await loadStatus();
    } finally {
      setTogglingKey(null);
    }
  };

  const handleOpenSecurity = async (section: SecuritySection = 'home') => {
    await window.smp?.defender.openSecurity(section);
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
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleOpenSecurity('home')}
            className="glass-card px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-blue-500/40"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Windows Güvenliği'ni Aç
          </button>
          <button
            onClick={handleUpdateSignatures}
            disabled={updating || scanning}
            className="glass-card px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 hover:border-blue-500/40 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${updating ? 'animate-spin text-blue-400' : ''}`} />
            İmzaları Güncelle
          </button>
        </div>
      </div>

      <LayoutSkeleton loading={readingStatus && !status} label="Koruma durumu okunuyor…">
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

      {/* Tamper Protection Banner */}
      {status?.isTamperProtected && (
        <div className="rounded-2xl p-3.5 bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-700 dark:text-amber-200 leading-relaxed">
              <strong className="font-semibold">Kurcalamaya Karşı Koruma (Tamper Protection) etkin:</strong>{' '}
              Windows, üçüncü parti uygulamaların <strong>Gerçek Zamanlı Koruma</strong>, <strong>Fidye Yazılımı Koruması</strong> ve <strong>PUA</strong> ayarlarını değiştirmesini engeller. Bulut Koruması ve Otomatik Örnek Gönderimi doğrudan değiştirilebilir.
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={loadStatus}
              className="px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-700 dark:text-amber-200 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Durumu Yenile
            </button>
            <button
              onClick={() => handleOpenSecurity('virus')}
              className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/35 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Kurcalamaya Karşı Korumayı Yönet
            </button>
          </div>
        </div>
      )}

      {/* 5-Item Protection Toggle Panel */}
      <div className="glass-card rounded-2xl divide-y divide-[var(--border-subtle)] overflow-hidden">
        {PROTECTION_TOGGLES.map((item) => {
          const isEnabled = item.getValue(status);
          const isBusy = togglingKey === item.key;
          const isLocked = Boolean(status?.isTamperProtected && item.tamperLocked);
          return (
            <div
              key={item.key}
              className="p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 hover:bg-white/[0.02] transition"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white/5 border border-[var(--border-subtle)] flex items-center justify-center shrink-0 mt-0.5">
                  <item.Icon className={`w-4 h-4 ${isEnabled ? item.accent : 'text-[var(--text-muted)]'}`} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold flex flex-wrap items-center gap-2">
                    <span>{item.title}</span>
                    <SwitchGuide name={item.key === "samples" ? "samples" : "protection"} title={item.title} enabled={isEnabled} description={item.description} />
                    {isLocked && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                        <Lock className="w-2.5 h-2.5" />
                        Tamper Korumalı
                      </span>
                    )}
                    {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {isLocked && item.securitySection && (
                  <button
                    type="button"
                    onClick={() => handleOpenSecurity(item.securitySection)}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500/12 hover:bg-amber-500/22 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-semibold flex items-center gap-1 transition"
                  >
                    <span>Windows'ta Aç</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}

                <button
                  type="button"
                  role="switch"
                  aria-checked={isEnabled}
                  aria-label={item.title}
                  title={
                    isLocked
                      ? 'Tamper Protection etkin — bu ayar yalnızca Windows Güvenliği üzerinden değiştirilebilir.'
                      : undefined
                  }
                  disabled={status === null || togglingKey !== null || isLocked}
                  onClick={() => handleToggleSetting(item)}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition ${
                    isLocked
                      ? 'opacity-55 cursor-not-allowed'
                      : 'cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
                  } ${
                    isEnabled
                      ? 'bg-emerald-500 border-emerald-400'
                      : 'bg-slate-600/60 border-white/15'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      isEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          );
        })}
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
        <div className="smp-log rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-blue-300 mb-2">
            <Terminal className="w-3.5 h-3.5" /> Defender Günlüğü
          </div>
          <div className="max-h-48 overflow-y-auto font-mono space-y-1 smp-log-lines">
            {logs.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </div>
        </div>
      )}
    </LayoutSkeleton>
    </div>
  );
};
