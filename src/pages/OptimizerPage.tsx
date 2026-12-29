import { ThemedSelect } from '../components/ThemedSelect';
import { SkeletonLoader } from '../components/SkeletonLoader';
import React, { useCallback, useEffect, useState } from 'react';
import {
  BatteryCharging,
  Cpu,
  ExternalLink,
  Gamepad2,
  Gauge,
  Laptop,
  Loader2,
  Monitor,
  Plus,
  RefreshCw,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { DetectedGame, Nvidia3DSettings, OptimizerState, WindowsTweakItem } from '../types/smp';
import { useApp } from '../context/AppContext';
import { AppIcon } from '../components/AppIcon';
import { InfoHint } from '../components/InfoHint';

const POWER_CARDS: Array<{
  mode: 'ultimate' | 'high' | 'balanced' | 'saver';
  title: string;
  desc: string;
  accent: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  {
    mode: 'ultimate',
    title: 'Nihai Performans',
    desc: 'Masaüstü oyun ve iş istasyonu için sıfır gecikmeli maksimum saat hızı.',
    accent: 'text-rose-400',
    Icon: Zap,
  },
  {
    mode: 'high',
    title: 'Yüksek Performans',
    desc: 'Güçlü FPS ve hızlı yanıt, laptop prizdeyken ideal.',
    accent: 'text-amber-400',
    Icon: Gauge,
  },
  {
    mode: 'balanced',
    title: 'Dengeli',
    desc: 'Sıcaklık, ses ve performans arasında otomatik denge.',
    accent: 'text-sky-400',
    Icon: Sliders,
  },
  {
    mode: 'saver',
    title: 'Güç Tasarrufu',
    desc: 'Laptop pil ömrünü uzatmak ve fan gürültüsünü düşürmek için.',
    accent: 'text-emerald-400',
    Icon: BatteryCharging,
  },
];

export const OptimizerPage: React.FC = () => {
  const { pushToast, settings } = useApp();
  const isMinimal = (settings.uiStyle || 'minimal') === 'minimal';
  const [state, setState] = useState<OptimizerState | null>(null);
  const [loading, setLoading] = useState(Boolean(window.smp?.optimizer));
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [busyTweak, setBusyTweak] = useState<string | null>(null);
  const [busyGame, setBusyGame] = useState<string | null>(null);
  const [optimizingAll, setOptimizingAll] = useState(false);
  const [busyPowerCustom, setBusyPowerCustom] = useState<string | null>(null);
  const [clearingNvCache, setClearingNvCache] = useState(false);
  const [busyNv3D, setBusyNv3D] = useState(false);
  const [tweakCat, setTweakCat] = useState<'all' | 'gaming' | 'privacy' | 'ui'>('all');

  const handleSetNv3D = async (patch: Partial<Nvidia3DSettings>, toastLabel?: string) => {
    if (!window.smp?.optimizer) return;
    setBusyNv3D(true);
    try {
      const res = await window.smp.optimizer.setNvidia3D(patch);
      if (res?.success) {
        setState((prev) =>
          prev && prev.nvidia
            ? {
                ...prev,
                nvidia: {
                  ...prev.nvidia,
                  settings3d: res.settings3d || {
                    ...(prev.nvidia.settings3d || {
                      powerMode: 'normal',
                      textureQuality: 'quality',
                      lowLatency: 'off',
                      vsync: 'app',
                      maxFps: 0,
                    }),
                    ...patch,
                  },
                },
              }
            : prev
        );
        if (res.error) {
          pushToast('Kısmi olarak uygulandı', 'warning', res.error);
        } else {
          pushToast(toastLabel || 'NVIDIA 3D ayarı uygulandı', 'success');
        }
      } else {
        pushToast('NVIDIA 3D ayarı uygulanamadı', 'warning', res?.error);
      }
    } finally {
      setBusyNv3D(false);
    }
  };

  const handleClearNvidiaCache = async () => {
    if (!window.smp?.optimizer) return;
    setClearingNvCache(true);
    try {
      const res = await window.smp.optimizer.clearNvidiaCache();
      pushToast(
        'NVIDIA Shader Cache temizlendi',
        'success',
        res?.freedMb > 0 ? `${res.freedMb} MB alan açıldı.` : 'Silinecek kullanılmayan önbellek yok.'
      );
      await load();
    } finally {
      setClearingNvCache(false);
    }
  };

  const handleSetPowerCustom = async (
    key: 'screenTimeoutMin' | 'sleepTimeoutMin' | 'minCpuPercent' | 'usbSelectiveSuspend',
    value: number | boolean
  ) => {
    if (!window.smp?.optimizer) return;
    setBusyPowerCustom(key);
    try {
      const res = await window.smp.optimizer.setPowerCustom(key, value);
      if (res.success) {
        setState((prev) =>
          prev
            ? {
                ...prev,
                powerCustom: {
                  ...prev.powerCustom,
                  [key]: value,
                },
              }
            : prev
        );
        pushToast('Özel güç ayarı güncellendi', 'success');
      } else {
        pushToast('Güç ayarı değiştirilemedi', 'warning', res.error);
      }
    } finally {
      setBusyPowerCustom(null);
    }
  };

  const handleAddCustomGame = async () => {
    if (!window.smp?.optimizer) return;
    const res = await window.smp.optimizer.pickAndAddGame();
    if (res?.cancelled) return;
    if (res?.success) {
      pushToast('Oyun eklendi', 'success', 'GPU önceliği atayabilirsiniz.');
      await load();
    } else {
      pushToast('Oyun eklenemedi', 'warning', res?.error);
    }
  };

  const handleRemoveCustomGame = async (id: string) => {
    if (!window.smp?.optimizer) return;
    await window.smp.optimizer.removeCustomGame(id);
    setState((prev) =>
      prev ? { ...prev, games: prev.games.filter((g) => g.id !== id) } : prev
    );
    pushToast('Özel oyun listeden çıkarıldı', 'info');
  };

  const load = useCallback(
    async (notify = false) => {
      if (!window.smp?.optimizer) return;
      setLoading(true);
      try {
        const res = await window.smp.optimizer.state();
        setState(res);
        if (notify) pushToast('Optimizasyon verileri yenilendi', 'success');
      } catch {
        pushToast('Optimizasyon verileri okunamadı', 'error');
      } finally {
        setLoading(false);
      }
    },
    [pushToast]
  );

  useEffect(() => {
    load();
  }, [load]);

  const activePlanMode = state?.powerPlans.find((p) => p.active)?.mode ?? null;

  const handleSetPlan = async (mode: 'ultimate' | 'high' | 'balanced' | 'saver') => {
    if (!window.smp?.optimizer) return;
    setBusyPlan(mode);
    try {
      const res = await window.smp.optimizer.setPowerPlan(mode);
      if (res.success) {
        pushToast('Güç planı güncellendi', 'success', res.message);
        await load();
      } else {
        pushToast('Güç planı değiştirilemedi', 'warning', res.message);
      }
    } finally {
      setBusyPlan(null);
    }
  };

  const handleToggleTweak = async (tweak: WindowsTweakItem) => {
    if (!window.smp?.optimizer) return;
    const next = !tweak.enabled;
    setBusyTweak(tweak.id);
    try {
      const res = await window.smp.optimizer.setTweak(tweak.id, next);
      if (res.success) {
        setState((prev) =>
          prev
            ? {
                ...prev,
                tweaks: prev.tweaks.map((t) =>
                  t.id === tweak.id ? { ...t, enabled: next } : t
                ),
              }
            : prev
        );
        pushToast(
          next ? `${tweak.title} açıldı` : `${tweak.title} kapatıldı`,
          'success',
          res.requiresReboot ? 'Etkisi için bilgisayarınızı yeniden başlatın.' : undefined
        );
      } else {
        pushToast('Değişiklik uygulanamadı', 'warning', res.error);
      }
    } finally {
      setBusyTweak(null);
    }
  };

  const handleToggleGameGpu = async (game: DetectedGame) => {
    if (!window.smp?.optimizer) return;
    const next = !game.highPerfGpu;
    setBusyGame(game.id);
    try {
      const res = await window.smp.optimizer.setGameGpu(game.exePath, next);
      if (res.success) {
        setState((prev) =>
          prev
            ? {
                ...prev,
                games: prev.games.map((g) =>
                  g.id === game.id ? { ...g, highPerfGpu: next } : g
                ),
              }
            : prev
        );
        pushToast(
          next ? 'Yüksek Performans GPU atandı' : 'Varsayılan GPU geri yüklendi',
          'success',
          game.name
        );
      } else {
        pushToast('GPU tercihi değiştirilemedi', 'warning', res.error);
      }
    } finally {
      setBusyGame(null);
    }
  };

  const handleOptimizeAllGames = async () => {
    if (!window.smp?.optimizer || !state || state.games.length === 0) return;
    setOptimizingAll(true);
    let count = 0;
    try {
      for (const g of state.games) {
        if (!g.highPerfGpu) {
          const res = await window.smp.optimizer.setGameGpu(g.exePath, true);
          if (res.success) count++;
        }
      }
      pushToast(
        'Oyun GPU optimizasyonu tamamlandı',
        'success',
        count > 0 ? `${count} oyun Yüksek Performans GPU'ya ayarlandı.` : 'Tüm oyunlar zaten optimize edilmiş.'
      );
      await load();
    } finally {
      setOptimizingAll(false);
    }
  };

  const profile = state?.profile;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight flex items-center gap-2.5">
            <Gauge className="w-6 h-6 text-blue-400" />
            <span>Optimizasyon & Oyun Merkezi</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Masaüstü / Laptop donanımına göre güç planı, Windows hızlandırma ayarları ve oyun GPU önceliklendirmesi
          </p>
        </div>
        <button
          onClick={() => load(true)}
          disabled={loading}
          className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Yenile
        </button>
      </div>

      {loading && !state ? <SkeletonLoader variant="optimizer" label="Optimizasyon ayarları okunuyor…"/> : <>
      {/* Hardware Profile Banner */}
      {profile && (
        <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 border border-blue-500/25">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0 text-blue-400">
              {profile.formFactor === 'laptop' ? (
                <Laptop className="w-5 h-5" />
              ) : (
                <Monitor className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold flex flex-wrap items-center gap-2">
                <span>
                  {profile.formFactor === 'laptop' ? 'Laptop / Dizüstü Profili' : 'Masaüstü PC Profili'}
                </span>
                {profile.hasBattery && profile.batteryPercent !== null && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                    Pil: %{profile.batteryPercent} · {profile.onAcPower ? 'Prizde' : 'Pilde'}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {profile.recommendationText}
              </p>
              <div className="text-[11px] font-mono text-[var(--text-muted)] mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="inline-flex items-center gap-1">
                  <Cpu className="w-3 h-3" /> {profile.cpuModel} ({profile.cpuCores}T)
                </span>
                <span>{profile.gpuName}</span>
                <span>{profile.ramTotalGb} GB RAM</span>
              </div>
            </div>
          </div>

          <button
            data-sel-btn=""
            onClick={() => handleSetPlan(profile.recommendedPlan)}
            disabled={busyPlan !== null}
            className="px-4 py-2 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-50 transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Önerilen Planı Uygula
          </button>
        </div>
      )}

      {/* Power Plans */}
      <div>
        <div className="mb-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Güç & Pil Planları
          </h2>
          {!isMinimal && (
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
              İşlemci hızı, uyku süresi ve pil tüketimini yönetir (alttaki Windows Ayarları ise işletim sistemi özelliklerini değiştirir).
            </p>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {POWER_CARDS.map((card) => {
            const isActive = activePlanMode === card.mode;
            const isRec = profile?.recommendedPlan === card.mode;
            const isBusy = busyPlan === card.mode;
            return (
              <button
                key={card.mode}
                onClick={() => handleSetPlan(card.mode)}
                disabled={busyPlan !== null}
                className={`glass-card rounded-2xl p-4 text-left transition border ${
                  isActive
                    ? 'border-blue-500/60 bg-blue-500/10'
                    : 'hover:border-blue-500/35'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <card.Icon className={`w-5 h-5 ${card.accent}`} />
                  <div className="flex items-center gap-1">
                    {isRec && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                        Önerilen
                      </span>
                    )}
                    {isActive && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                        Aktif
                      </span>
                    )}
                    {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />}
                  </div>
                </div>
                <div className="text-sm font-semibold flex items-center gap-1.5">
                  <span>{card.title}</span>
                  {isMinimal && <InfoHint align={card.mode === 'saver' ? 'right' : 'center'} text={card.desc} />}
                </div>
                {!isMinimal && (
                  <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-relaxed">
                    {card.desc}
                  </p>
                )}
              </button>
            );
          })}
        </div>

        {/* Custom Power Fine-Tuning */}
        {state?.powerCustom && (
          <div className="glass-card rounded-2xl p-4 mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                <span>{profile?.formFactor === 'laptop' ? 'Ekran Kapanma (Priz)' : 'Ekran Kapanma'}</span>
                {isMinimal && (
                  <InfoHint text="Bilgisayara dokunulmadığında monitörün kapanma süresi. Hem masaüstü hem laptopta OLED/elektrik tasarrufu sağlar." />
                )}
              </label>
              <ThemedSelect
                value={state.powerCustom.screenTimeoutMin}
                disabled={busyPowerCustom !== null}
                onChange={(e) => handleSetPowerCustom('screenTimeoutMin', Number(e.target.value))}
                className="w-full glass-card px-2.5 py-1.5 rounded-lg text-xs outline-none bg-transparent"
              >
                {[0, 5, 10, 15, 30, 60].map((m) => (
                  <option key={m} value={m} className="bg-[var(--bg-card)] text-[var(--text-primary)]">
                    {m === 0 ? 'Hiçbir zaman' : `${m} dakika`}
                  </option>
                ))}
              </ThemedSelect>
              {!isMinimal && (
                <p className="text-[10px] text-[var(--text-muted)] leading-snug">
                  Bilgisayara dokunulmadığında monitörün kapanma süresi. Hem masaüstü hem laptopta OLED/elektrik tasarrufu sağlar.
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                <span>{profile?.formFactor === 'laptop' ? 'Uyku Modu (Priz)' : 'Uyku Modu'}</span>
                {isMinimal && (
                  <InfoHint text="Boşta kaldığında PC'nin uyku moduna geçme süresi. Masaüstünde uzun indirme/oyun için 'Hiçbir zaman' uygundur." />
                )}
              </label>
              <ThemedSelect
                value={state.powerCustom.sleepTimeoutMin}
                disabled={busyPowerCustom !== null}
                onChange={(e) => handleSetPowerCustom('sleepTimeoutMin', Number(e.target.value))}
                className="w-full glass-card px-2.5 py-1.5 rounded-lg text-xs outline-none bg-transparent"
              >
                {[0, 15, 30, 60, 120].map((m) => (
                  <option key={m} value={m} className="bg-[var(--bg-card)] text-[var(--text-primary)]">
                    {m === 0 ? 'Hiçbir zaman' : `${m} dakika`}
                  </option>
                ))}
              </ThemedSelect>
              {!isMinimal && (
                <p className="text-[10px] text-[var(--text-muted)] leading-snug">
                  Boşta kaldığında PC'nin uyku moduna geçme süresi. Masaüstünde uzun indirme/oyun için "Hiçbir zaman" uygundur.
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                <span>Min. İşlemci Durumu</span>
                {isMinimal && (
                  <InfoHint text="CPU'nun boşta ineceği en düşük hız. %5 serin/sessiz tutar; %100 sadece masaüstü rekabetçi oyun içindir." />
                )}
              </label>
              <ThemedSelect
                value={state.powerCustom.minCpuPercent}
                disabled={busyPowerCustom !== null}
                onChange={(e) => handleSetPowerCustom('minCpuPercent', Number(e.target.value))}
                className="w-full glass-card px-2.5 py-1.5 rounded-lg text-xs outline-none bg-transparent"
              >
                {[5, 25, 50, 80, 100].map((p) => (
                  <option key={p} value={p} className="bg-[var(--bg-card)] text-[var(--text-primary)]">
                    %{p}
                  </option>
                ))}
              </ThemedSelect>
              {!isMinimal && (
                <p className="text-[10px] text-[var(--text-muted)] leading-snug">
                  CPU'nun boşta ineceği en düşük hız. %5 serin/sessiz tutar; %100 sadece masaüstü rekabetçi oyun içindir.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <span>USB Seçmeli Askı</span>
                  {isMinimal && (
                    <InfoHint text="Kullanılmayan USB portlarını uyutur. Laptopta pil kazandırır; masaüstünde kablosuz fare/kulaklık kopmaması için kapalı tutulabilir." />
                  )}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={state.powerCustom.usbSelectiveSuspend}
                  disabled={busyPowerCustom !== null}
                  onClick={() =>
                    handleSetPowerCustom(
                      'usbSelectiveSuspend',
                      !state.powerCustom.usbSelectiveSuspend
                    )
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition cursor-pointer disabled:opacity-50 ${
                    state.powerCustom.usbSelectiveSuspend
                      ? 'bg-emerald-500 border-emerald-400'
                      : 'bg-slate-600/60 border-white/15'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      state.powerCustom.usbSelectiveSuspend ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
              {!isMinimal && (
                <p className="text-[10px] text-[var(--text-muted)] leading-snug">
                  Kullanılmayan USB portlarını uyutur. Laptopta pil kazandırır; masaüstünde kablosuz fare/kulaklık kopmaması için kapalı tutulabilir.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* NVIDIA GPU & Control Panel */}
      {state?.nvidia?.detected && (
        <div className="glass-card rounded-2xl p-4 space-y-3 border border-emerald-500/25">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
                <span>{state.nvidia.name}</span>
                <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  Sürücü {state.nvidia.driverVersion}
                </span>
              </div>
              {!isMinimal && (
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Canlı NVIDIA GPU telemetrisi, Shader Cache temizliği ve Denetim Masası kısayolu
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleClearNvidiaCache}
                disabled={clearingNvCache}
                className="glass-card px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-emerald-500/40 disabled:opacity-50 transition"
              >
                {clearingNvCache ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5 text-emerald-400" />
                )}
                Shader Cache Temizle ({state.nvidia.shaderCacheMb} MB)
              </button>
              {isMinimal && (
                <InfoHint text="Oyunların önceden derlediği gölgelendirici dosyalarıdır. Temizlemek bozuk önbellek kaynaklı takılmaları azaltır ve disk alanı açar." />
              )}
              <button
                onClick={() => window.smp?.optimizer.openNvidiaApp()}
                className="glass-card px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-emerald-500/40 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                NVIDIA App'i Aç
              </button>
              <button
                onClick={() => window.smp?.optimizer.openNvidiaPanel()}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                NVIDIA Denetim Masası'nı Aç
              </button>
            </div>
          </div>

          {!isMinimal && (
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              <strong>Shader Cache nedir?</strong> Oyunların daha hızlı açılması için ekran kartı sürücüsünün önceden derlediği gölgelendirici dosyalarıdır. Temizlemek bozuk/eski önbellek kaynaklı oyun takılmalarını azaltır ve disk alanı açar (oyunlar ilk açılışta taze önbellek oluşturur).
            </p>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[
              { label: 'Sıcaklık', value: `${state.nvidia.tempC} °C` },
              { label: 'Fan Hızı', value: `%${state.nvidia.fanPercent}` },
              { label: 'VRAM', value: `${(state.nvidia.vramUsedMb / 1024).toFixed(1)} / ${(state.nvidia.vramTotalMb / 1024).toFixed(0)} GB` },
              { label: 'Güç Tüketimi', value: `${state.nvidia.powerWatts} W` },
            ].map((m) => (
              <div key={m.label} className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-[var(--border-subtle)] px-3 py-2">
                <div className="text-[10px] text-[var(--text-muted)]">{m.label}</div>
                <div className="text-sm font-bold font-mono tabular-nums mt-0.5">{m.value}</div>
              </div>
            ))}
          </div>

          {/* Native NVAPI DRS Global 3D Settings */}
          {state.nvidia.settings3d && (
            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold flex items-center gap-2">
                  <span>Genel 3D Ayarları (NVIDIA Denetim Masası Entegre)</span>
                  {busyNv3D && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--text-secondary)]" />}
                </div>
                {(() => {
                  const nv3d = state.nvidia?.settings3d;
                  const isPerf = nv3d?.powerMode === 'maxPerf' && nv3d?.textureQuality === 'highPerf';
                  const isBalanced = nv3d?.powerMode === 'normal' && nv3d?.textureQuality === 'quality';
                  const isQuality = nv3d?.powerMode === 'optimal' && nv3d?.textureQuality === 'highQuality';
                  const cls = (active: boolean) =>
                    active
                      ? 'px-2.5 py-1 rounded-lg border text-[11px] font-semibold bg-[var(--sel-bg)] border-[var(--sel-border)] text-[var(--sel-fg)] disabled:opacity-50 transition'
                      : 'px-2.5 py-1 rounded-lg glass-card text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50 transition';
                  return (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        disabled={busyNv3D}
                        data-sel-active={isPerf ? '1' : '0'}
                        onClick={() =>
                          handleSetNv3D(
                            { powerMode: 'maxPerf', textureQuality: 'highPerf', lowLatency: 'on', vsync: 'off' },
                            'NVIDIA Performans (FPS) profili uygulandı'
                          )
                        }
                        className={cls(isPerf)}
                      >
                        Performans · FPS
                      </button>
                      <button
                        disabled={busyNv3D}
                        data-sel-active={isBalanced ? '1' : '0'}
                        onClick={() =>
                          handleSetNv3D(
                            { powerMode: 'normal', textureQuality: 'quality', lowLatency: 'off', vsync: 'app' },
                            'NVIDIA Dengeli (Uygulama Kararı) profili uygulandı'
                          )
                        }
                        className={cls(isBalanced)}
                      >
                        Uygulama Kararı · Dengeli
                      </button>
                      <button
                        disabled={busyNv3D}
                        data-sel-active={isQuality ? '1' : '0'}
                        onClick={() =>
                          handleSetNv3D(
                            { powerMode: 'optimal', textureQuality: 'highQuality', lowLatency: 'off', vsync: 'on' },
                            'NVIDIA Yüksek Kalite profili uygulandı'
                          )
                        }
                        className={cls(isQuality)}
                      >
                        Yüksek Kalite
                      </button>
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-[var(--text-secondary)] block">
                    Güç Yönetimi Modu
                  </label>
                  <ThemedSelect
                    disabled={busyNv3D}
                    value={state.nvidia.settings3d.powerMode}
                    onChange={(e) => handleSetNv3D({ powerMode: e.target.value as Nvidia3DSettings['powerMode'] })}
                    className="w-full glass-card px-2 py-1.5 rounded-lg text-[11px] outline-none bg-transparent"
                  >
                    <option value="normal" className="bg-[var(--bg-card)] text-[var(--text-primary)]">Normal</option>
                    <option value="optimal" className="bg-[var(--bg-card)] text-[var(--text-primary)]">Optimum Güç</option>
                    <option value="maxPerf" className="bg-[var(--bg-card)] text-[var(--text-primary)]">Maksimum Performans</option>
                  </ThemedSelect>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-[var(--text-secondary)] block">
                    Doku Süzme — Kalite
                  </label>
                  <ThemedSelect
                    disabled={busyNv3D}
                    value={state.nvidia.settings3d.textureQuality}
                    onChange={(e) => handleSetNv3D({ textureQuality: e.target.value as Nvidia3DSettings['textureQuality'] })}
                    className="w-full glass-card px-2 py-1.5 rounded-lg text-[11px] outline-none bg-transparent"
                  >
                    <option value="highPerf" className="bg-[var(--bg-card)] text-[var(--text-primary)]">Yüksek Performans</option>
                    <option value="perf" className="bg-[var(--bg-card)] text-[var(--text-primary)]">Performans</option>
                    <option value="quality" className="bg-[var(--bg-card)] text-[var(--text-primary)]">Kalite (Varsayılan)</option>
                    <option value="highQuality" className="bg-[var(--bg-card)] text-[var(--text-primary)]">Yüksek Kalite</option>
                  </ThemedSelect>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-[var(--text-secondary)] block">
                    Düşük Gecikme Modu
                  </label>
                  <ThemedSelect
                    disabled={busyNv3D}
                    value={state.nvidia.settings3d.lowLatency}
                    onChange={(e) => handleSetNv3D({ lowLatency: e.target.value as Nvidia3DSettings['lowLatency'] })}
                    className="w-full glass-card px-2 py-1.5 rounded-lg text-[11px] outline-none bg-transparent"
                  >
                    <option value="off" className="bg-[var(--bg-card)] text-[var(--text-primary)]">Kapalı</option>
                    <option value="on" className="bg-[var(--bg-card)] text-[var(--text-primary)]">Açık (1 Kare)</option>
                    <option value="ultra" className="bg-[var(--bg-card)] text-[var(--text-primary)]">Ultra (Boost)</option>
                  </ThemedSelect>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Reversible Windows Tweaks */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Geri Alınabilir Windows Ayarları ({state?.tweaks.length ?? 12})
          </h2>
          <div className="flex items-center gap-1.5">
            {([
              ['all', 'Tümü'],
              ['gaming', 'Oyun & Performans'],
              ['privacy', 'Gizlilik'],
              ['ui', 'Arayüz'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTweakCat(key)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
                  tweakCat === key
                    ? 'bg-blue-500/20 border-blue-500/40 text-blue-700 dark:text-blue-300'
                    : 'glass-card hover:border-blue-500/30 text-[var(--text-secondary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className={`glass-card rounded-2xl divide-y divide-[var(--border-subtle)] ${isMinimal ? 'overflow-visible' : 'overflow-hidden'}`}>
          {(
            (state?.tweaks || [])
              .filter((t) => tweakCat === 'all' || t.category === tweakCat)
              .map((tweak) => (
              <div
                key={tweak.id}
                className="p-4 flex items-center justify-between gap-4 hover:bg-white/[0.02] transition"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold flex flex-wrap items-center gap-2">
                    <span>{tweak.title}</span>
                    {isMinimal && tweak.description && <InfoHint text={tweak.description} />}
                    {tweak.requiresAdmin && (
                      <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                        <Shield className="w-2.5 h-2.5" /> Yönetici
                      </span>
                    )}
                    {tweak.requiresReboot && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30">
                        Yeniden Başlatma
                      </span>
                    )}
                    {busyTweak === tweak.id && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                    )}
                  </div>
                  {!isMinimal && (
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{tweak.description}</p>
                  )}
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={tweak.enabled}
                  disabled={busyTweak !== null}
                  onClick={() => handleToggleTweak(tweak)}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition cursor-pointer disabled:opacity-50 ${
                    tweak.enabled
                      ? 'bg-emerald-500 border-emerald-400'
                      : 'bg-slate-600/60 border-white/15'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      tweak.enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Installed Games GPU Tuning */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <Gamepad2 className="w-3.5 h-3.5" />
            <span>Yüklü Oyunlar & GPU Önceliği ({state?.games.length ?? 0})</span>
          </h2>
          <div className="flex items-center gap-2">
            <button
              onClick={handleAddCustomGame}
              className="glass-card px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-blue-500/40 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Oyun Ekle (.exe)
            </button>
            {state && state.games.length > 0 && (
              <button
                onClick={handleOptimizeAllGames}
                disabled={optimizingAll}
                className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition"
              >
                {optimizingAll && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Tüm Oyunları Optimize Et
              </button>
            )}
          </div>
        </div>

        <div className="glass-card rounded-2xl overflow-hidden divide-y divide-[var(--border-subtle)]">
          {!state || state.games.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-muted)]">
              Steam, Epic, EA, Ubisoft, Rockstar, Xbox veya GOG kütüphanelerinde oyun algılanmadı. İsterseniz yukarıdaki <strong>Oyun Ekle (.exe)</strong> butonuyla manuel ekleyebilirsiniz.
            </div>
          ) : (
            state.games.map((g) => (
              <div
                key={g.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/5 transition"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <AppIcon name={g.name} exePath={g.exePath} size="md" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{g.name}</div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {g.launcher} · <span className="font-mono">{g.exePath}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleToggleGameGpu(g)}
                    disabled={busyGame === g.id}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition ${
                      g.highPerfGpu
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                        : 'glass-card hover:border-blue-500/40'
                    }`}
                  >
                    {busyGame === g.id
                      ? 'Kaydediliyor...'
                      : g.highPerfGpu
                      ? 'Yüksek Performans GPU ✓'
                      : 'GPU Önceliği Ver'}
                  </button>
                  {g.isCustom && (
                    <button
                      onClick={() => handleRemoveCustomGame(g.id)}
                      title="Listeden kaldır"
                      className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 transition"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>}
    </div>
  );
};
