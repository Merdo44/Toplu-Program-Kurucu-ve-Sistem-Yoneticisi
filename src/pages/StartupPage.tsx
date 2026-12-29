import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Loader2, Power, RefreshCw } from 'lucide-react';
import { StartupItem } from '../types/smp';
import { useApp } from '../context/AppContext';
import { SkeletonLoader, useListRows } from '../components/SkeletonLoader';
import { AppIcon } from '../components/AppIcon';

export const StartupPage: React.FC = () => {
  const { pushToast } = useApp();
  const [items, setItems] = useState<StartupItem[]>([]);
  const loadingRows = useListRows(155, 63);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showUpdaters, setShowUpdaters] = useState(false);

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
  const updaterCount = safeItems.filter((it) => it.isUpdaterOrMaintenance).length;
  const visibleItems = showUpdaters
    ? safeItems
    : safeItems.filter((it) => !it.isUpdaterOrMaintenance);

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
          <p data-keep-minimal="" className="text-xs text-[var(--text-secondary)] mt-1">
            {loading
              ? 'Başlangıç uygulamaları taranıyor...'
              : `${visibleItems.length} başlangıç uygulaması gösteriliyor${
                  updaterCount > 0 && !showUpdaters ? ` (${updaterCount} güncelleyici gizlendi)` : ''
                } · Windows Görev Yöneticisi ile senkron`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {updaterCount > 0 && (
            <button
              onClick={() => setShowUpdaters((v) => !v)}
              className={`glass-card px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                showUpdaters ? 'border-blue-500/40 text-blue-600 dark:text-blue-300' : ''
              }`}
            >
              {showUpdaters ? 'Güncelleyicileri Gizle' : `Güncelleyicileri Göster (${updaterCount})`}
            </button>
          )}
          <button
            onClick={() => load(true)}
            disabled={loading}
            className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Yenile
          </button>
        </div>
      </div>

      <div className="glass-card rounded-2xl overflow-hidden">
        {loading ? (
          <SkeletonLoader rows={loadingRows} variant="startup" label="Başlangıç öğeleri okunuyor..." />
        ) : loadError ? (
          <div className="p-12 text-center text-sm text-rose-400">
            {loadError}
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="p-12 text-center text-sm text-[var(--text-muted)]">
            <Power className="w-8 h-8 mx-auto mb-2 opacity-30" />
            Kayıtlı başlangıç uygulaması bulunamadı.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {visibleItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-white/5 transition"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <AppIcon name={item.name} exePath={item.exePath} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold truncate">{item.name}</div>
                    <div className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                      {item.command}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={item.enabled}
                  onClick={() => handleToggle(item)}
                  disabled={busyId === item.id}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    item.enabled
                      ? 'bg-[var(--switch-on-bg)] border-[var(--switch-on-bg)]'
                      : 'bg-[var(--switch-off-bg)] border-[var(--border-strong)]'
                  }`}
                >
                  <motion.span
                    layout
                    transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow ${
                      item.enabled ? 'translate-x-6' : 'translate-x-1'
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
