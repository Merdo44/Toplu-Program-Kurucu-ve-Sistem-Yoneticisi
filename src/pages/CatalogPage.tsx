import React, { useDeferredValue, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUpCircle,
  Check,
  Download,
  ListChecks,
  RefreshCw,
  Search,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppCategory, QueueItem } from '../types/smp';
import { CATEGORY_LABELS } from '../data/presets';
import { AppCard } from '../components/AppCard';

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

type StatusFilter = 'all' | 'installed' | 'upgradable' | 'selected';

interface CatalogPageProps {
  showDockedPanel?: boolean;
  dockCollapsed?: boolean;
  onExpandDock?: () => void;
}

export const CatalogPage: React.FC<CatalogPageProps> = ({
  showDockedPanel = false,
  dockCollapsed = false,
  onExpandDock,
}) => {
  const {
    catalog,
    isCheckingStatus,
    refreshInstalledStatus,
    isAppInstalled,
    isAppUpgradable,
    isInQueue,
    addManyToQueue,
    removeManyFromQueue,
    queue,
    batchRunning,
    pushToast,
  } = useApp();

  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [category, setCategory] = useState<AppCategory | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const upgradableApps = useMemo(
    () => catalog.filter((app) => isAppUpgradable(app)),
    [catalog, isAppUpgradable]
  );

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return catalog.filter((app) => {
      if (category !== 'All' && app.category !== category) return false;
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
    const additions = filtered.filter((app) => !isInQueue(app.id));
    if (!additions.length) return;
    addManyToQueue(additions);
    pushToast('Tümü seçildi', 'info', `${additions.length} uygulama kuyruğa eklendi.`);
  };

  const handleRemoveAllFiltered = () => {
    if (selectedInFilteredCount === 0) return;
    removeManyFromQueue(filtered.map((a) => a.id));
    pushToast('Seçim temizlendi', 'info', `${selectedInFilteredCount} uygulama seçimden çıkarıldı.`);
  };

  const handleUpdateAll = () => {
    if (upgradableApps.length === 0) return;
    addManyToQueue(upgradableApps);
    onExpandDock?.();
    pushToast(
      'Güncellemeler kuyruğa alındı',
      'success',
      `${upgradableApps.length} uygulama güncellenmeye hazır.`
    );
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
    const data = res.data as { apps?: unknown[] };
    const entries = Array.isArray(data.apps) ? data.apps : [];
    const preferences = new Map<string, Partial<Omit<QueueItem, 'app'>>>();
    const matched = [];
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const { id, name, source, version } = entry as Record<string, unknown>;
      const app = catalog.find((a) => a.id === id) ??
        catalog.find((a) => typeof name === 'string' && a.name.toLowerCase() === name.toLowerCase());
      if (!app || preferences.has(app.id)) continue;
      preferences.set(app.id, {
        source: source === 'msstore' && app.storeId ? 'msstore'
          : source === 'winget' && !app.storeOnly ? 'winget' : undefined,
        version: typeof version === 'string' ? version.trim() || undefined : undefined,
      });
      if (!isInQueue(app.id)) matched.push(app);
    }
    if (matched.length > 0) {
      addManyToQueue(matched, preferences);
      onExpandDock?.();
      pushToast('Profil yüklendi', 'success', `${matched.length} uygulama kuyruğa eklendi.`);
    } else if (preferences.size) {
      pushToast('Eşleşen uygulamalar zaten kuyrukta', 'info');
    } else {
      pushToast('Eşleşen uygulama bulunamadı', 'warning');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-display font-bold tracking-tight">Program Kurucu</h1>
            <p data-keep-minimal="" className="text-xs text-[var(--text-secondary)] mt-1">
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

      {/* Search + Status */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[240px] h-9 flex items-center gap-2 px-3 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus-within:border-[var(--sel-border)] transition">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] opacity-70 shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            spellCheck={false}
            placeholder="Program, yayıncı veya WinGet ID ara..."
            className="w-full bg-transparent py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              title="Aramayı temizle"
              className="p-0.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 transition shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl glass-card">
          {(
            [
              ['all', 'Tümü'],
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
                    ? 'text-[var(--pill-active-fg)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="catalogStatusPill"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-[var(--pill-active-bg)]"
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
                  ? 'text-[var(--pill-active-fg)] font-semibold'
                  : 'border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-white/5'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="catalogCatPill"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-[var(--pill-active-bg)]"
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
            disabled={filtered.length === selectedInFilteredCount}
            className="glass-card inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition disabled:opacity-40"
          >
            <Check className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
            Tümünü Seç ({filtered.length})
          </button>
          <button
            onClick={handleRemoveAllFiltered}
            disabled={selectedInFilteredCount === 0}
            title="Yalnızca listedeki seçimi temizler, bilgisayardan kaldırmaz"
            className="glass-card inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition disabled:opacity-40"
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
              onClick={() => onExpandDock?.()}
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
            showDockedPanel ? 'lg:grid-cols-3' : 'xl:grid-cols-3 2xl:grid-cols-4'
          }`}
        >
          {filtered.map((app, idx) => (
            <AppCard key={app.id} app={app} enterIndex={Math.min(idx, 14)} />
          ))}
        </div>
      )}
    </div>
  );
};
