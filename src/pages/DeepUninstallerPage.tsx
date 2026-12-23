import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { InstalledProgram } from '../types/smp';
import { useApp } from '../context/AppContext';
import { AppIcon } from '../components/AppIcon';
import { DeepUninstallWizardModal } from '../components/DeepUninstallWizardModal';

export const DeepUninstallerPage: React.FC = () => {
  const { pushToast } = useApp();
  const [programs, setPrograms] = useState<InstalledProgram[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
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
    if (!q) return safePrograms;
    return safePrograms.filter((p) =>
      `${p.displayName} ${p.publisher}`.toLowerCase().includes(q)
    );
  }, [programs, query]);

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

      {/* Fixed flex search bar */}
      <div className="flex items-center gap-2.5 px-3.5 rounded-xl glass-card focus-within:ring-2 focus-within:ring-blue-500/50">
        <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          spellCheck={false}
          placeholder="Yüklü program veya yayıncı ara..."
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

      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="max-h-[calc(100vh-250px)] overflow-y-auto divide-y divide-[var(--border-subtle)]">
          {loading ? (
            <div className="p-10 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
              <Loader2 className="w-4 h-4 animate-spin" /> Programlar taranıyor...
            </div>
          ) : loadError ? (
            <div className="p-10 text-center text-sm text-rose-400">{loadError}</div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-[var(--text-muted)]">
              Program bulunamadı.
            </div>
          ) : (
            filtered.map((p) => (
              <div
                key={p.registryKey}
                className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-white/5 transition"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <AppIcon name={p.displayName} exePath={p.exePath} displayIcon={p.displayIcon} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold truncate">{p.displayName}</div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {p.publisher || 'Bilinmeyen yayıncı'} {p.version ? `· v${p.version}` : ''}
                    </div>
                  </div>
                </div>
                <div className="text-xs text-[var(--text-secondary)] tabular-nums shrink-0 font-medium">
                  {formatProgramSize(p.estimatedSizeKb)}
                </div>
                <button
                  onClick={() => setWizardApp(p)}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/25 text-rose-300 text-xs font-medium flex items-center gap-1.5 shrink-0 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Kaldır & Tara
                </button>
              </div>
            ))
          )}
        </div>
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
