import { ThemedSelect } from '../components/ThemedSelect';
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
import { SkeletonLoader } from '../components/SkeletonLoader';
import { PrivacyGuide, usageProfiles, recommendation } from '../components/SettingGuides';

export const PrivacyPage: React.FC = () => {
  const { pushToast } = useApp();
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

  const [usage,setUsage] = useState(2);
  const pending = (state?.toggles ?? []).filter(t=>!t.enabled && recommendation(t.id,usage)==='Evet');
  const locked = loading || applyingProfile || busyId!==null;
  async function applyUsage(){
    if(!window.smp?.privacy || locked || !pending.length) return;
    setApplyingProfile(true);
    const failed:string[]=[];
    try {
      for(const item of pending){
        try {
          const result=await window.smp.privacy.setToggle(item.id,true);
          if(!result.success) failed.push(item.title);
        } catch {failed.push(item.title)}
      }
      await loadState();
      pushToast(usageProfiles[usage]+' · '+(pending.length-failed.length)+' ayar uygulandı',
        failed.length?'warning':'success',failed.length?'Uygulanamadı · '+failed.join(', '):'Diğer ayarlar ve hizmetler değişmedi.');
    } finally {setApplyingProfile(false)}
  }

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

        <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
          <button
            onClick={loadState}
            disabled={locked}
            className="glass-card px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-blue-500/40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Yenile
          </button>
          <button
            onClick={() => handleProfile('default')}
            disabled={locked}
            className="glass-card px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-amber-500/40 disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Varsayılana Döndür
          </button>
          <ThemedSelect aria-label="Kullanım profili" className="glass-card px-3 py-2 rounded-xl text-xs font-semibold" disabled={locked} value={usage}
            onChange={e=>setUsage(Number(e.target.value))}>
            {usageProfiles.map((name,i)=><option key={name} value={i}>{name}</option>)}
            <option value={3}>Tüm korumalar</option>
          </ThemedSelect>
          <button
            data-sel-btn=""
            onClick={()=> usage===3 ? handleProfile('recommended') : applyUsage()}
            disabled={locked || !state || (usage!==3 && !pending.length)}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-600 hover:from-emerald-400 hover:to-cyan-500 text-white text-xs font-semibold flex items-center gap-2 shadow-glow disabled:opacity-50 transition"
          >
            {applyingProfile ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            {usage===3?'Hepsini Uygula':'Önerileri Uygula'}
          </button>
        </div>
      </div>

      {state && usage!==3 && <div role="status" className="text-xs text-[var(--text-secondary)]">
        <strong>{usageProfiles[usage]}</strong> · {pending.length ? pending.length+' önerilen koruma açılacak.' : 'Önerilen korumalar açık.'} Diğer ayarlar ve Windows servisleri değişmez.
      </div>}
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

      {loading && !state ? (
        <SkeletonLoader variant="privacy" label="Ayarlar okunuyor..." />
      ) : (
        <div className="space-y-5">
          {/* Telemetry & Privacy — 2-column compact cards */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] px-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Telemetri &amp; Gizlilik ({state?.toggles.length ?? 0})</span>
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
              {[0, 1].map((col) => {
                const allToggles = state?.toggles || [];
                const mid = Math.ceil(allToggles.length / 2);
                const slice = col === 0 ? allToggles.slice(0, mid) : allToggles.slice(mid);
                return (
                  <div key={col} className="glass-card rounded-2xl divide-y divide-[var(--border-subtle)] overflow-visible">
                    {slice.map((item) => {
                      const busy = busyId === item.id;
                      return (
                        <div
                          key={item.id}
                          className="px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex items-center gap-2 flex-wrap">
                            <span className="text-[13px] font-medium">{item.title}</span>
                            {item.description && <PrivacyGuide usage={usage} name={item.id} title={item.title} description={item.description} />}
                            {usage!==3 && recommendation(item.id,usage)==='Evet' &&
                              <span className="rounded-full px-2 py-0.5 text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">Önerilen</span>}
                            {item.requiresAdmin && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/[0.06] text-[var(--text-muted)]">
                                Admin
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={item.enabled}
                            disabled={locked}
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
                );
              })}
            </div>
          </div>

          {/* Windows Services — same 2-column compact layout directly underneath */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] px-1">
              <Wrench className="w-3.5 h-3.5" />
              <span>Windows Servisleri ({state?.services.length ?? 0})</span>
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
              {[0, 1].map((col) => {
                const allServices = state?.services || [];
                const mid = Math.ceil(allServices.length / 2);
                const slice = col === 0 ? allServices.slice(0, mid) : allServices.slice(mid);
                return (
                  <div key={col} className="glass-card rounded-2xl divide-y divide-[var(--border-subtle)] overflow-visible">
                    {slice.map((svc) => {
                      const busy = busyId === svc.name;
                      const running = svc.status === 'Running';
                      return (
                        <div
                          key={svc.name}
                          className="service-row px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex items-center gap-2 flex-wrap">
                            <span className="text-[13px] font-medium truncate">{svc.displayName}</span>
                            <PrivacyGuide usage={usage} name={svc.name} title={svc.displayName} description={svc.description} service />
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded-full border font-medium shrink-0 ${
                                running
                                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-white/[0.05] border-[var(--border-subtle)] text-[var(--text-muted)]'
                              }`}
                            >
                              {running ? 'Çalışıyor' : 'Durduruldu'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              disabled={locked}
                              onClick={() => handleServiceAction(svc, running ? 'stop' : 'start')}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border flex items-center gap-1 disabled:opacity-50 transition ${
                                running
                                  ? 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-300 hover:bg-rose-500/25'
                                  : 'bg-white/[0.06] hover:bg-white/[0.1] border-[var(--border-strong)] text-[var(--text-primary)]'
                              }`}
                            >
                              {running ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                              {running ? 'Durdur' : 'Başlat'}
                            </button>
                            <ThemedSelect
                              disabled={locked}
                              value={svc.startType.toLowerCase()}
                              onChange={(e) => {
                                const v = e.target.value;
                                if (v === 'automatic') handleServiceAction(svc, 'auto');
                                else if (v === 'manual') handleServiceAction(svc, 'manual');
                                else if (v === 'disabled') handleServiceAction(svc, 'disable');
                              }}
                              aria-label={svc.displayName + " başlangıç türü"} className="service-mode glass-card rounded-lg bg-transparent"
                            >
                              <option value="automatic" className="bg-[var(--bg-card)] text-[var(--text-primary)]">Otomatik</option>
                              <option value="manual" className="bg-[var(--bg-card)] text-[var(--text-primary)]">Manuel</option>
                              <option value="disabled" className="bg-[var(--bg-card)] text-[var(--text-primary)]">Devre Dışı</option>
                            </ThemedSelect>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
