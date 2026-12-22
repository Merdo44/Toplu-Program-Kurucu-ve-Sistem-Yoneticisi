import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Loader2, Power, RefreshCw } from 'lucide-react';
import { StartupItem } from '../types/smp';
import { useApp } from '../context/AppContext';
import { AppIcon } from '../components/AppIcon';

export const StartupPage: React.FC = () => {
  const { pushToast } = useApp();
  const [items, setItems] = useState<StartupItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async (notify = false) => {
    if (!window.smp) return;
    setLoading(true);
    setLoadError(null);
    try {
      const list = await window.smp.startup.list();
      const safe = Array.isArray(list) ? list : [];
      setItems(safe);
      if (notify) pushToast('Başlangıç listesi yenilendi', 'success', `${safe.length} başlangıç öğesi listelendi.`);
    } catch (err) {
      setItems([]);
      setLoadError((err as Error)?.message || 'Başlangıç öğeleri okunamadı.');
      pushToast('Başlangıç listesi alınamadı', 'error');
    } finally {
      setLoading(false);
    }
  };

  const safeItems = Array.isArray(items) ? items : [];

  useEffect(() => {
    load();
  }, []);

  const handleToggle = async (item: StartupItem) => {
    if (!window.smp) return;
    const nextEnabled = !item.enabled;
    setBusyId(item.id);
    try {
      const res = await window.smp.startup.toggle(item, nextEnabled);
      if (res.success) {
        setItems((prev) =>
          prev.map((it) => (it.id === item.id ? { ...it, enabled: nextEnabled } : it))
        );
        pushToast(
          nextEnabled ? 'Başlangıçta açılacak' : 'Devre dışı bırakıldı',
          'success',
          item.name
        );
      } else {
        pushToast('Değiştirilemedi', 'error', res.error);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Başlangıç Yöneticisi</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Windows açılışında çalışan uygulamaları kayıtları silmeden güvenle etkinleştirin veya devre dışı bırakın.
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

      <div className="glass-card rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
            <Loader2 className="w-4 h-4 animate-spin" /> Başlangıç öğeleri okunuyor...
          </div>
        ) : loadError ? (
          <div className="p-12 text-center text-sm text-rose-400">
            {loadError}
          </div>
        ) : safeItems.length === 0 ? (
          <div className="p-12 text-center text-sm text-[var(--text-muted)]">
            <Power className="w-8 h-8 mx-auto mb-2 opacity-30" />
            Kayıtlı başlangıç uygulaması bulunamadı.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {safeItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-white/5 transition"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <AppIcon name={item.name} exePath={item.exePath} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold truncate">{item.name}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/5 border border-[var(--border-subtle)] text-[var(--text-muted)] shrink-0">
                        {item.locationLabel}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                      {item.command}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => handleToggle(item)}
                  disabled={busyId === item.id}
                  className={`relative w-12 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                    item.enabled ? 'bg-blue-500' : 'bg-slate-600/60'
                  }`}
                >
                  <motion.span
                    layout
                    transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                    className={`block w-5 h-5 rounded-full bg-white shadow ${
                      item.enabled ? 'ml-auto' : 'mr-auto'
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
