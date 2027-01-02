import {ProgramStorage} from '../components/ProgramStorage';
import { LayoutSkeleton } from '../components/SkeletonLoader';
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { InstalledProgram } from '../types/smp';
import { useApp } from '../context/AppContext';
import { AppIcon } from '../components/AppIcon';
import { DeepUninstallWizardModal } from '../components/DeepUninstallWizardModal';

type UninstallerSort = 'recent' | 'size-desc' | 'size-asc' | 'name';

export const DeepUninstallerPage: React.FC = () => {
  const { pushToast } = useApp();
  const [programs, setPrograms] = useState<InstalledProgram[]>([]);
  const [loading, setLoading] = useState(Boolean(window.smp?.uninstaller));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<UninstallerSort>('recent');
  const [wizardApp, setWizardApp] = useState<InstalledProgram | null>(null);

  const loadPrograms = async (notify = false) => {
    if (!window.smp) return;
    setLoading(true);
    setLoadError(null);
    try {
      const list = await window.smp.uninstaller.list();
      const safe = Array.isArray(list) ? list : [];
      setPrograms(safe);
      if (notify) {
        pushToast('Program listesi yenilendi', 'success', `${safe.length} yüklü program listelendi.`);
      }
    } catch (err) {
      setPrograms([]);
      setLoadError((err as Error)?.message || 'Yüklü program listesi okunamadı.');
      pushToast('Program listesi alınamadı', 'error', 'Lütfen tekrar deneyin.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPrograms();
  }, []);

  const filtered = useMemo(() => {
    const safePrograms = Array.isArray(programs) ? programs : [];
    const q = query.trim().toLowerCase();
    const list = q
      ? safePrograms.filter((p) =>
          `${p.displayName} ${p.publisher}`.toLowerCase().includes(q)
        )
      : [...safePrograms];

    list.sort((a, b) => {
      if (sortBy === 'recent') {
        const diff = (b.installedAtMs || 0) - (a.installedAtMs || 0);
        if (diff !== 0) return diff;
      } else if (sortBy === 'size-desc') {
        const diff = (b.estimatedSizeKb || 0) - (a.estimatedSizeKb || 0);
        if (diff !== 0) return diff;
      } else if (sortBy === 'size-asc') {
        const aSize = a.estimatedSizeKb || 0;
        const bSize = b.estimatedSizeKb || 0;
        if (aSize > 0 && bSize > 0) {
          if (aSize !== bSize) return aSize - bSize;
        } else if (aSize > 0) {
          return -1;
        } else if (bSize > 0) {
          return 1;
        }
      }
      return (a.displayName || '').localeCompare(b.displayName || '', 'tr');
    });

    return list;
  }, [programs, query, sortBy]);

  const formatProgramSize = (kb: number) => {
    if (!kb || kb <= 0) return '—';
    const mb = kb / 1024;
    if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
    if (mb >= 1) return `${mb.toFixed(1)} MB`;
    return `${Math.round(kb)} KB`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Derin Kaldırıcı</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {programs.length} yüklü Windows programı · 4 adımlı kalıntı dosya & kayıt defteri temizleme sihirbazı
          </p>
        </div>
        <button
          onClick={() => loadPrograms(true)}
          disabled={loading}
          className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Yenile
        </button>
      </div>

      {!loadError && <ProgramStorage loading={loading} programs={programs} select={name=>setQuery(name)}/>}
      {/* Unified calm search bar + sort pills */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex-1 min-w-[220px] h-9 flex items-center gap-2 px-3 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus-within:border-[var(--sel-border)] transition">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] opacity-70 shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            spellCheck={false}
            placeholder="Yüklü program veya yayıncı ara..."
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

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-sel-active={sortBy === 'recent' ? '1' : '0'}
            onClick={() => setSortBy('recent')}
            className={`h-9 px-3 rounded-xl text-xs font-medium border transition ${
              sortBy === 'recent'
                ? 'bg-[var(--pill-active-bg)] border-[var(--pill-active-border)] text-[var(--pill-active-fg)]'
                : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
            }`}
          >
            Son Yüklenenler
          </button>
          <button
            type="button"
            data-sel-active={sortBy === 'size-desc' || sortBy === 'size-asc' ? '1' : '0'}
            onClick={() =>
              setSortBy((prev) => (prev === 'size-desc' ? 'size-asc' : 'size-desc'))
            }
            className={`h-9 px-3 rounded-xl text-xs font-medium border inline-flex items-center gap-1.5 transition ${
              sortBy === 'size-desc' || sortBy === 'size-asc'
                ? 'bg-[var(--pill-active-bg)] border-[var(--pill-active-border)] text-[var(--pill-active-fg)]'
                : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
            }`}
          >
            <span>Boyut</span>
            {sortBy === 'size-desc' && <ArrowDown className="w-3.5 h-3.5" />}
            {sortBy === 'size-asc' && <ArrowUp className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            data-sel-active={sortBy === 'name' ? '1' : '0'}
            onClick={() => setSortBy('name')}
            className={`h-9 px-3 rounded-xl text-xs font-medium border transition ${
              sortBy === 'name'
                ? 'bg-[var(--pill-active-bg)] border-[var(--pill-active-border)] text-[var(--pill-active-fg)]'
                : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
            }`}
          >
            A–Z
          </button>
        </div>
      </div>

      <div className="glass-card rounded-2xl overflow-hidden">
        <LayoutSkeleton loading={loading} label="Programlar taranıyor…" className="max-h-[calc(100vh-250px)] overflow-y-auto [scrollbar-gutter:stable] divide-y divide-[var(--border-subtle)]">
          {!loading && loadError ? (
            <div className="p-10 text-center text-sm text-rose-400">{loadError}</div>
          ) : !loading && filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-[var(--text-muted)]">
              Program bulunamadı.
            </div>
          ) : (
            (loading ? Array<InstalledProgram | null>(Math.ceil(window.innerHeight / 40) + 1).fill(null) : filtered).map((p, index) => (
              <div
                key={p?.registryKey ?? index} data-program-row=""
                className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-white/5 transition"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {p ? <AppIcon name={p.displayName} exePath={p.exePath} displayIcon={p.displayIcon} size="md" /> : <div className="w-9 h-9 shrink-0 rounded-xl loading-bar" />}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold truncate">{p ? p.displayName : index % 2 ? "██████████" : "███████████████"}</div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {p ? p.publisher || 'Bilinmeyen yayıncı' : '████████████████████████'}
                      {p?.version ? ` · v${p.version}` : ''}
                      {p?.installDate ? ` · ${p.installDate}` : ''}
                    </div>
                  </div>
                </div>
                <div className="text-xs text-[var(--text-secondary)] tabular-nums shrink-0 font-medium text-right min-w-[5rem]">
                  {p ? formatProgramSize(p.estimatedSizeKb) : "000.0 MB"}
                </div>
                <button
                  disabled={!p}
                  onClick={() => p && setWizardApp(p)}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/25 text-rose-300 text-xs font-medium flex items-center gap-1.5 shrink-0 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Kaldır & Tara
                </button>
              </div>
            ))
          )}
        </LayoutSkeleton>
      </div>

      <DeepUninstallWizardModal
        program={wizardApp}
        initialStep={1}
        onClose={() => setWizardApp(null)}
        onCompleted={() => loadPrograms()}
      />
    </div>
  );
};
