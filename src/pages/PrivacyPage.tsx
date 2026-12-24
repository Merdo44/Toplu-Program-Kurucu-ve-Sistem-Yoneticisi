import React, { useCallback, useEffect, useState } from 'react';
import {
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Wrench,
} from 'lucide-react';
import { ManagedServiceItem, PrivacyAndServicesState, PrivacyToggleItem } from '../types/smp';
import { useApp } from '../context/AppContext';

export const PrivacyPage: React.FC = () => {
  const { pushToast } = useApp();
  const [tab, setTab] = useState<'privacy' | 'services'>('privacy');
  const [state, setState] = useState<PrivacyAndServicesState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [applyingProfile, setApplyingProfile] = useState(false);

  const loadState = useCallback(async () => {
    if (!window.smp?.privacy) return;
    setLoading(true);
    try {
      const res = await window.smp.privacy.state();
      setState(res);
    } catch {
      pushToast('Gizlilik ve servis bilgileri alınamadı', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleToggle = async (item: PrivacyToggleItem) => {
    if (!window.smp?.privacy) return;
    setBusyId(item.id);
    try {
      const res = await window.smp.privacy.setToggle(item.id, !item.enabled);
      if (res.success) {
        await loadState();
        pushToast(item.title, 'success', !item.enabled ? 'Gizlilik koruması açıldı.' : 'Varsayılana döndürüldü.');
      } else {
        pushToast('Değişiklik uygulanamadı', 'warning', res.error || 'Yönetici yetkisi gerekebilir.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleProfile = async (profile: 'recommended' | 'default') => {
    if (!window.smp?.privacy) return;
    setApplyingProfile(true);
    try {
      const res = await window.smp.privacy.applyProfile(profile);
      setState(res.state);
      pushToast(
        profile === 'recommended' ? 'Önerilen tüm gizlilik ayarları uygulandı' : 'Varsayılan ayarlar geri yüklendi',
        res.failed > 0 ? 'warning' : 'success',
        `${res.applied} ayar güncellendi${res.failed > 0 ? `, ${res.failed} ayar için Yönetici izni gerekli` : ''}.`
      );
    } finally {
      setApplyingProfile(false);
    }
  };

  const handleServiceAction = async (
    svc: ManagedServiceItem,
    action: 'start' | 'stop' | 'disable' | 'manual' | 'auto'
  ) => {
    if (!window.smp?.privacy) return;
    setBusyId(svc.name);
    try {
      const res = await window.smp.privacy.setService(svc.name, action);
      if (res.success) {
        await loadState();
        pushToast(svc.displayName, 'success', `İşlem tamamlandı (${action}).`);
      } else {
        pushToast('Servis değiştirilemedi', 'warning', res.error || 'Yönetici izni gerekli.');
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight flex items-center gap-2.5">
            <SlidersHorizontal className="w-6 h-6 text-indigo-500" />
            Gizlilik & Windows Servisleri
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            O&O ShutUp10 tarzı telemetri, Copilot/Recall, reklam ayarları ve güvenli Windows servis kontrolü.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadState}
            disabled={loading}
            className="glass-card px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-blue-500/40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Yenile
          </button>
          <button
            onClick={() => handleProfile('default')}
            disabled={applyingProfile}
            className="glass-card px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-amber-500/40 disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Varsayılana Döndür
          </button>
          <button
            onClick={() => handleProfile('recommended')}
            disabled={applyingProfile}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-600 hover:from-emerald-400 hover:to-cyan-500 text-white text-xs font-semibold flex items-center gap-2 shadow-glow disabled:opacity-50 transition"
          >
            {applyingProfile ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            Önerilen Hepsini Uygula
          </button>
        </div>
      </div>

      {/* Score Banner */}
      {state && (
        <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-[var(--text-secondary)]">Gizlilik Koruma Skoru</div>
            <div className="text-2xl font-display font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              %{state.scorePercent}
            </div>
          </div>
          <div className="flex-1 min-w-[180px] max-w-md space-y-1.5">
            <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-300"
                style={{ width: `${state.scorePercent}%` }}
              />
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {state.toggles.filter((t) => t.enabled).length} / {state.toggles.length} gizlilik ayarı korumalı
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => setTab('privacy')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 border transition ${
            tab === 'privacy'
              ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
              : 'glass-card text-[var(--text-secondary)]'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Telemetri & Gizlilik ({state?.toggles.length ?? 0})
        </button>
        <button
          onClick={() => setTab('services')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 border transition ${
            tab === 'services'
              ? 'bg-blue-500/20 border-blue-500/40 text-blue-700 dark:text-blue-300'
              : 'glass-card text-[var(--text-secondary)]'
          }`}
        >
          <Wrench className="w-3.5 h-3.5" />
          Windows Servisleri ({state?.services.length ?? 0})
        </button>
      </div>

      {loading && !state ? (
        <div className="glass-card rounded-2xl p-10 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
          Ayarlar okunuyor...
        </div>
      ) : tab === 'privacy' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(state?.toggles || []).map((item) => {
            const busy = busyId === item.id;
            return (
              <div
                key={item.id}
                className={`glass-card rounded-2xl p-4 flex items-center justify-between gap-4 ${
                  item.enabled ? 'border-emerald-500/35 bg-emerald-500/[0.04]' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold">{item.title}</span>
                    {item.requiresAdmin && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300">
                        Yönetici
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                    {item.description}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={item.enabled}
                  disabled={busy}
                  onClick={() => handleToggle(item)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:opacity-50 ${
                    item.enabled
                      ? 'bg-emerald-500 border-emerald-400'
                      : 'bg-white/10 border-[var(--border-strong)]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      item.enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="glass-card rounded-2xl p-4 space-y-2.5">
          {(state?.services || []).map((svc) => {
            const busy = busyId === svc.name;
            const running = svc.status === 'Running';
            return (
              <div
                key={svc.name}
                className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold">{svc.displayName}</span>
                    <span className="text-[10px] font-mono text-[var(--text-muted)]">{svc.name}</span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${
                        running
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-500/15 border-slate-500/30 text-[var(--text-secondary)]'
                      }`}
                    >
                      {running ? 'Çalışıyor' : 'Durduruldu'}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/25 text-blue-700 dark:text-blue-300">
                      {svc.startType === 'Automatic'
                        ? 'Otomatik'
                        : svc.startType === 'Manual'
                          ? 'Manuel'
                          : svc.startType === 'Disabled'
                            ? 'Devre Dışı'
                            : svc.startType}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{svc.description}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    disabled={busy}
                    onClick={() => handleServiceAction(svc, running ? 'stop' : 'start')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border flex items-center gap-1 disabled:opacity-50 transition ${
                      running
                        ? 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-300 hover:bg-rose-500/25'
                        : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                    }`}
                  >
                    {running ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    {running ? 'Durdur' : 'Başlat'}
                  </button>
                  <select
                    disabled={busy}
                    value={svc.startType.toLowerCase()}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === 'automatic') handleServiceAction(svc, 'auto');
                      else if (v === 'manual') handleServiceAction(svc, 'manual');
                      else if (v === 'disabled') handleServiceAction(svc, 'disable');
                    }}
                    className="glass-card px-2 py-1 rounded-lg text-[11px] outline-none bg-transparent"
                  >
                    <option value="automatic" className="bg-slate-900 text-white">Otomatik</option>
                    <option value="manual" className="bg-slate-900 text-white">Manuel</option>
                    <option value="disabled" className="bg-slate-900 text-white">Devre Dışı</option>
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
