import { SkeletonLoader } from '../components/SkeletonLoader';
import React, { useDeferredValue, useMemo, useState } from 'react';
import { InstallBundles } from '../components/InstallBundles';
import {
  ArrowUpCircle, History, Undo2,
  Eraser,
  Download,
  ListChecks,
  RefreshCw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppCategory, QueueItem } from '../types/smp';
import { CATEGORY_LABELS } from '../data/presets';
import { CatalogHistory } from '../components/CatalogHistory';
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

type StatusFilter = 'all' | 'installed' | 'excluded' | 'favorites' | 'missing' | 'upgradable' | 'selected';

interface CatalogPageProps {
  showDockedPanel?: boolean;
  onToggleDock?: ()=>void;
  onExpandDock?: () => void;
}

export const CatalogPage: React.FC<CatalogPageProps> = ({
  showDockedPanel = false,
  onToggleDock,
  onExpandDock,
}) => {
  const {
    activePage, excluded, favorites, reorderQueue, catalog,
    installedStatus,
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

  const [bundles,setBundles]=useState(false);
  const [showHistory,setShowHistory]=useState(false);
  const [restore,setRestore]=useState<{before:QueueItem[];after:QueueItem[]}|null>(null);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [category, setCategory] = useState<AppCategory | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  React.useEffect(()=>{
    if(statusFilter==='excluded' && !excluded.length) setStatusFilter('all');
  },[statusFilter,excluded.length]);

  const upgradableApps = useMemo(
    () => catalog.filter((app) => isAppUpgradable(app)),
    [catalog, isAppUpgradable]
  );

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return catalog.filter((app) => {
      if (category !== 'All' && app.category !== category) return false;
      if(statusFilter==='excluded' && !excluded.includes(app.id)) return false;
      if (statusFilter==='favorites' && !favorites.includes(app.id)) return false;
      if (statusFilter === 'missing' && (!installedStatus || isAppInstalled(app))) return false;
      if (statusFilter === 'installed' && !isAppInstalled(app)) return false;
      if (statusFilter === 'upgradable' && !isAppUpgradable(app)) return false;
      if (statusFilter === 'selected' && !isInQueue(app.id)) return false;
      if (q) {
        const hay = `${app.name} ${app.description} ${app.wingetId} ${app.publisher}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [excluded, favorites, catalog, category, deferredQuery, installedStatus, isAppInstalled, isAppUpgradable, isInQueue, statusFilter]);

  const selectedInFilteredCount = useMemo(
    () => filtered.filter((app) => isInQueue(app.id)).length,
    [filtered, isInQueue]
  );

  const handleRemoveAllFiltered = () => {
    if (selectedInFilteredCount === 0) return;
    const removed=new Set(filtered.map(a=>a.id));
    setRestore({before:queue,after:queue.filter(q=>!removed.has(q.app.id))});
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

  if (activePage !== 'catalog') return null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-display font-bold tracking-tight">Program Kurucu</h1>
            <p data-keep-minimal="" className="text-xs text-[var(--text-secondary)] mt-1">
              {filtered.length} / {catalog.length} uygulama gösteriliyor · WinGet & Microsoft Store çift kaynak
            </p>
          </div>

          {showHistory && <CatalogHistory close={()=>setShowHistory(false)}/>}
          <div className="flex flex-wrap items-center gap-2">
            <button aria-expanded={bundles} onClick={()=>setBundles(!bundles)} className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium flex gap-1.5 items-center">
              <ListChecks size={14}/> Kurulum Paketleri
            </button>
            <button onClick={()=>setShowHistory(true)} className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5">
              <History size={14}/> İşlem Geçmişi
            </button>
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
      {bundles && <InstallBundles expand={onExpandDock}/>}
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

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl glass-card">
          {(
            [
              ['all', 'Tümü'],
              ['installed', 'Yüklü'],
              ['missing', 'Yüklü Olmayan'],
              ['upgradable', 'Güncelleme'],
              ['favorites','Favoriler'],
              ...(excluded.length?[['excluded','Hariç tutulanlar']]:[]),
              ['selected', `Seçili (${queue.length})`],
            ] as Array<[StatusFilter, string]>
          ).map(([id, label]) => {
            const active = statusFilter === id;
            return (
              <button
                key={id}
                aria-pressed={active}
                onClick={() => setStatusFilter(id)}
                className={`relative px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? 'text-[var(--pill-active-fg)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <span className="catalog-highlight absolute inset-0 rounded-lg bg-[var(--pill-active-bg)]"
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
              key={cat} aria-pressed={active}
              onClick={() => setCategory(cat)}
              className={`relative shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
                active
                  ? 'text-[var(--pill-active-fg)] font-semibold border border-transparent'
                  : 'border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-white/5'
              }`}
            >
              {active && (
                <span className="catalog-highlight absolute inset-0 rounded-full bg-[var(--pill-active-bg)]"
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
            onClick={handleRemoveAllFiltered}
            disabled={selectedInFilteredCount === 0}
            title="Yalnızca listedeki seçimi temizler, bilgisayardan kaldırmaz"
            className="glass-card inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition disabled:opacity-40"
          >
            <Eraser className="w-4 h-4" />
            Seçimi Temizle
          </button>
          {restore && !batchRunning && queue.length===restore.after.length && queue.every((q,i)=>q===restore.after[i]) &&
            <button className="glass-card px-3 py-1.5 rounded-xl text-xs flex items-center gap-1" onClick={()=>{reorderQueue(restore.before);setRestore(null)}}>
              <Undo2 size={14}/> Seçimi geri al
            </button>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {upgradableApps.length > 0 && (
            <button
              onClick={handleUpdateAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 dark:bg-amber-500/20 hover:bg-amber-500/25 dark:hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 border border-amber-500/40 transition"
            >
              <ArrowUpCircle className="w-3.5 h-3.5" />
              Tümünü Güncelle ({upgradableApps.length})
            </button>
          )}
          <button type="button" disabled={!queue.length&&!batchRunning} aria-expanded={showDockedPanel}
            title={showDockedPanel?'Kuyruğu gizle':'Kuyruğu göster'} onClick={onToggleDock}
            className="glass-card rounded-xl px-3 py-1.5 flex items-center gap-2 text-xs font-semibold tabular-nums text-sky-700 dark:text-sky-300 hover:bg-sky-500/15 disabled:opacity-60">
            <ListChecks size={15}/> Kuyrukta: {queue.length}
          </button>
        </div>
      </div>

      {/* Cards Grid */}
      {isCheckingStatus && !installedStatus && (statusFilter === 'installed' || statusFilter === 'missing' || statusFilter === 'upgradable' || !catalog.length) ? <SkeletonLoader variant={showDockedPanel?'catalogDock':'catalog'} label="Programlar denetleniyor…"/> : filtered.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center text-sm text-[var(--text-muted)]">
          {statusFilter==='missing' && !installedStatus ? 'Yüklü uygulamalar okunamadı. Yenile ile tekrar deneyin.' : statusFilter==='favorites' && !favorites.length ? 'Program kartındaki yıldızla favorilerinizi ekleyin.' : 'Filtreyle eşleşen uygulama bulunamadı.'}
        </div>
      ) : (
        <div
          key={`${category}-${statusFilter}`}
          className={`grid grid-cols-1 md:grid-cols-2 gap-3 ${
            showDockedPanel ? 'min-[1340px]:grid-cols-3' : 'xl:grid-cols-3 2xl:grid-cols-4'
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
