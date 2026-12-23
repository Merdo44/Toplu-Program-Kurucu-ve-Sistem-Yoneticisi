import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUpCircle,
  Check,
  Download,
  ListChecks,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppCategory } from '../types/smp';
import { BUNDLE_PRESETS, CATEGORY_LABELS, isRecommendedApp } from '../data/presets';
import { AppCard } from '../components/AppCard';
import { DockedQueuePanel } from '../components/DockedQueuePanel';

const CATEGORIES: Array<AppCategory | 'All'> = [
  'All',
  'Browsers',
  'Games',
  'Dev',
  'Hardware',
  'Security',
  'Tools',
  'Runtimes',
];

type StatusFilter = 'all' | 'recommended' | 'installed' | 'upgradable' | 'selected';

export const CatalogPage: React.FC = () => {
  const {
    catalog,
    isCheckingStatus,
    refreshInstalledStatus,
    isAppInstalled,
    isAppUpgradable,
    isInQueue,
    addManyToQueue,
    removeManyFromQueue,
    clearQueue,
    queue,
    batchRunning,
    pushToast,
  } = useApp();

  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [category, setCategory] = useState<AppCategory | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [dockCollapsed, setDockCollapsed] = useState(false);

  // Auto-open docked panel whenever queue has items or a batch operation starts
  useEffect(() => {
    if (queue.length > 0 || batchRunning) {
      setDockCollapsed(false);
    }
  }, [queue.length, batchRunning]);

  const showDockedPanel = (queue.length > 0 || batchRunning) && !dockCollapsed;

  const upgradableApps = useMemo(
    () => catalog.filter((app) => isAppUpgradable(app)),
    [catalog, isAppUpgradable]
  );

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return catalog.filter((app) => {
      if (category !== 'All' && app.category !== category) return false;
      if (statusFilter === 'recommended' && !isRecommendedApp(app.name)) return false;
      if (statusFilter === 'installed' && !isAppInstalled(app)) return false;
      if (statusFilter === 'upgradable' && !isAppUpgradable(app)) return false;
      if (statusFilter === 'selected' && !isInQueue(app.id)) return false;
      if (q) {
        const hay = `${app.name} ${app.description} ${app.wingetId} ${app.publisher}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, category, deferredQuery, isAppInstalled, isAppUpgradable, isInQueue, statusFilter]);

  const selectedInFilteredCount = useMemo(
    () => filtered.filter((app) => isInQueue(app.id)).length,
    [filtered, isInQueue]
  );

  const handleSelectAllFiltered = () => {
    if (filtered.length === 0) return;
    addManyToQueue(filtered);
    pushToast('Tümünü seçildi', 'info', `${filtered.length} uygulama kuyruğa eklendi.`);
  };

  const handleRemoveAllFiltered = () => {
    if (statusFilter === 'selected') {
      clearQueue();
      pushToast('Seçim temizlendi', 'info');
      return;
    }
    if (selectedInFilteredCount === 0) return;
    removeManyFromQueue(filtered.map((a) => a.id));
    pushToast('Seçim temizlendi', 'info', `${selectedInFilteredCount} uygulama seçimden çıkarıldı.`);
  };

  const handleUpdateAll = () => {
    if (upgradableApps.length === 0) return;
    addManyToQueue(upgradableApps);
    setDockCollapsed(false);
    pushToast(
      'Güncellemeler kuyruğa alındı',
      'success',
      `${upgradableApps.length} uygulama güncellenmeye hazır.`
    );
  };

  const applyPreset = (presetId: string) => {
    const preset = BUNDLE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const names = new Set(preset.appNames.map((n) => n.toLowerCase()));
    const matches = catalog.filter((a) => names.has(a.name.toLowerCase()));
    addManyToQueue(matches);
    setDockCollapsed(false);
    pushToast(`${preset.name} eklendi`, 'success', `${matches.length} uygulama kuyruğa alındı.`);
  };

  const handleExportProfile = async () => {
    if (queue.length === 0) {
      pushToast('Profil boş', 'info', 'Dışa aktarmak için önce uygulama seçin.');
      return;
    }
    const payload = {
      version: '2.0.0',
      exportedAt: new Date().toISOString(),
      apps: queue.map((q) => ({ id: q.app.id, name: q.app.name, source: q.source, version: q.version })),
    };
    const res = await window.smp?.profile.export(payload);
    if (res?.saved) pushToast('Profil kaydedildi', 'success', res.path);
  };

  const handleImportProfile = async () => {
    const res = await window.smp?.profile.import();
    if (!res?.loaded || !res.data) return;
    const data = res.data as { apps?: Array<{ id?: string; name?: string }> };
    const entries = Array.isArray(data.apps) ? data.apps : [];
    const matched = catalog.filter((a) =>
      entries.some((e) => e.id === a.id || e.name?.toLowerCase() === a.name.toLowerCase())
    );
    if (matched.length > 0) {
      addManyToQueue(matched);
      setDockCollapsed(false);
      pushToast('Profil yüklendi', 'success', `${matched.length} uygulama kuyruğa eklendi.`);
    } else {
      pushToast('Eşleşen uygulama bulunamadı', 'warning');
    }
  };

  return (
    <div className="flex items-start gap-4">
      <div className="flex-1 min-w-0 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-display font-bold tracking-tight">Program Kurucu</h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              {filtered.length} / {catalog.length} uygulama gösteriliyor · WinGet & Microsoft Store çift kaynak
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleImportProfile}
              className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 hover:border-blue-500/40"
            >
              <Upload className="w-3.5 h-3.5" /> İçe Aktar
            </button>
            <button
              onClick={handleExportProfile}
              className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 hover:border-blue-500/40"
            >
              <Download className="w-3.5 h-3.5" /> Dışa Aktar
            </button>
            <button
              onClick={() => refreshInstalledStatus(true)}
              disabled={isCheckingStatus}
              className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 hover:border-blue-500/40 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingStatus ? 'animate-spin' : ''}`} />
              <span>Yenile</span>
            </button>
          </div>
        </div>

      {/* Presets */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {BUNDLE_PRESETS.map((p) => (
          <motion.button
            key={p.id}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => applyPreset(p.id)}
            className="glass-card rounded-2xl p-3 text-left group relative overflow-hidden"
          >
            <div className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${p.accent} opacity-80`} />
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-blue-400" />
              <span>{p.name}</span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mt-1 line-clamp-1">{p.description}</p>
          </motion.button>
        ))}
      </div>

      {/* Search + Status */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[240px] flex items-center gap-2.5 px-3.5 rounded-xl glass-card focus-within:ring-2 focus-within:ring-blue-500/50">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            spellCheck={false}
            placeholder="Program, yayıncı veya WinGet ID ara..."
            className="w-full bg-transparent py-2.5 text-sm outline-none caret-blue-400"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              title="Aramayı temizle"
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 transition shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl glass-card">
          {(
            [
              ['all', 'Tümü'],
              ['recommended', 'Önerilen'],
              ['installed', 'Yüklü'],
              ['upgradable', 'Güncelleme'],
              ['selected', `Seçili (${queue.length})`],
            ] as Array<[StatusFilter, string]>
          ).map(([id, label]) => {
            const active = statusFilter === id;
            return (
              <button
                key={id}
                onClick={() => setStatusFilter(id)}
                className={`relative px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? 'text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="catalogStatusPill"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-blue-500 shadow-sm"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Category Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {CATEGORIES.map((cat) => {
          const active = category === cat;
          return (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`relative shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
                active
                  ? 'text-blue-700 dark:text-blue-200'
                  : 'border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-white/5'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="catalogCatPill"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-blue-500/15 dark:bg-blue-500/20 border border-blue-500/40 dark:border-blue-500/50"
                />
              )}
              <span className="relative z-10">{CATEGORY_LABELS[cat]}</span>
            </button>
          );
        })}
      </div>

      {/* Bulk Selection & Quick Update Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 glass-card rounded-xl px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleSelectAllFiltered}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-blue-500/15 hover:text-blue-700 dark:hover:text-blue-300 border border-[var(--border-subtle)] hover:border-blue-500/30 transition disabled:opacity-40"
          >
            <span className="w-4 h-4 rounded-md bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Check className="w-3 h-3 stroke-[2.5]" />
            </span>
            Tümünü Seç ({filtered.length})
          </button>
          <button
            onClick={handleRemoveAllFiltered}
            disabled={statusFilter === 'selected' ? queue.length === 0 : selectedInFilteredCount === 0}
            title="Yalnızca listedeki seçimi temizler, bilgisayardan kaldırmaz"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-rose-500/15 hover:text-rose-700 dark:hover:text-rose-300 border border-[var(--border-subtle)] hover:border-rose-500/30 transition disabled:opacity-40"
          >
            <Square className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            Seçimi Temizle
          </button>
        </div>

        <div className="flex items-center gap-2">
          {upgradableApps.length > 0 && (
            <button
              onClick={handleUpdateAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 dark:bg-amber-500/20 hover:bg-amber-500/25 dark:hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 border border-amber-500/40 transition"
            >
              <ArrowUpCircle className="w-3.5 h-3.5" />
              Tümünü Güncelle ({upgradableApps.length})
            </button>
          )}
          {(queue.length > 0 || batchRunning) && dockCollapsed && (
            <button
              onClick={() => setDockCollapsed(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-500/15 dark:bg-blue-500/20 hover:bg-blue-500/25 dark:hover:bg-blue-500/30 text-blue-700 dark:text-blue-300 border border-blue-500/40 transition"
            >
              <ListChecks className="w-3.5 h-3.5" />
              Kuyruğu Göster ({queue.length})
            </button>
          )}
          <span className="px-3 py-1.5 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-700 dark:text-blue-300 font-semibold text-xs flex items-center gap-1.5 tabular-nums shadow-[0_0_16px_-6px_rgba(59,130,246,0.6)]">
            <ListChecks className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Kuyrukta: <strong className="text-blue-900 dark:text-white">{queue.length}</strong>
          </span>
        </div>
      </div>

      {/* Cards Grid */}
      {filtered.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center text-sm text-[var(--text-muted)]">
          Filtreyle eşleşen uygulama bulunamadı.
        </div>
      ) : (
        <div
          key={`${category}-${statusFilter}`}
          className={`grid grid-cols-1 md:grid-cols-2 gap-3 ${
            showDockedPanel ? 'xl:grid-cols-2 2xl:grid-cols-3' : 'xl:grid-cols-3 2xl:grid-cols-4'
          }`}
        >
          {filtered.map((app, idx) => (
            <AppCard key={app.id} app={app} enterIndex={Math.min(idx, 14)} />
          ))}
        </div>
      )}
      </div>

      <DockedQueuePanel open={showDockedPanel} onCollapse={() => setDockCollapsed(true)} />
    </div>
  );
};
