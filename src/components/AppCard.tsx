import React, { useMemo, useState } from 'react';
import { ArrowUpCircle, Check, Globe, Info, Package, Star, Store } from 'lucide-react';
import { CatalogApp } from '../types/smp';
import { useApp } from '../context/AppContext';
import { isRecommendedApp } from '../data/presets';

export const AppCard: React.FC<{ app: CatalogApp; enterIndex?: number }> = React.memo(
  ({ app, enterIndex = 0 }) => {
  const { isInQueue, toggleQueueItem, isAppInstalled, isAppUpgradable, setSelectedDetailApp } =
    useApp();

  const logoCandidates = useMemo(() => {
    const list: string[] = [];
    if (app.localLogo) {
      list.push(`app-logo://${encodeURIComponent(app.localLogo)}`);
    }
    if (app.iconUrl && /^https?:\/\//i.test(app.iconUrl)) {
      list.push(app.iconUrl);
    }
    if (app.domain) {
      list.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(app.domain)}&sz=128`);
    }
    return list;
  }, [app.localLogo, app.iconUrl, app.domain]);

  const [logoStage, setLogoStage] = useState(0);

  const selected = isInQueue(app.id);
  const installed = isAppInstalled(app);
  const upgradable = isAppUpgradable(app);
  const recommended = isRecommendedApp(app.name);
  const logoSrc = logoStage < logoCandidates.length ? logoCandidates[logoStage] : null;

  return (
    <div
      onClick={() => toggleQueueItem(app)}
      style={{ '--i': enterIndex } as React.CSSProperties}
      className={`smp-card-enter app-card-surface group relative rounded-2xl p-3.5 cursor-pointer flex flex-col gap-2.5 transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.985] ${
        selected
          ? 'ring-2 ring-blue-500 border-blue-500/50 bg-blue-500/10 dark:bg-blue-500/12 shadow-glow'
          : ''
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-xl shrink-0 bg-white/10 dark:bg-slate-800/80 border border-white/10 flex items-center justify-center overflow-hidden p-1.5">
          {logoSrc ? (
            <img
              src={logoSrc}
              alt={app.name}
              onError={() => setLogoStage((s) => s + 1)}
              className="w-full h-full object-contain"
              loading="lazy"
            />
          ) : (
            <Package className="w-5 h-5 text-blue-400" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold truncate text-[var(--text-primary)] leading-snug">
            {app.name}
          </h3>
          <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 mt-0.5 leading-relaxed">
            {app.description || app.publisher || app.wingetId}
          </p>
        </div>

        <div
          className={`w-5 h-5 rounded-md shrink-0 flex items-center justify-center border transition ${
            selected
              ? 'bg-blue-500 border-blue-500 text-white'
              : 'border-[var(--border-strong)] bg-white/5 group-hover:border-blue-400/60'
          }`}
        >
          {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 mt-auto border-t border-[var(--border-subtle)]">
        <div className="flex items-center gap-1.5 flex-wrap">
          {recommended && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/35">
              <Star className="w-2.5 h-2.5 fill-current" /> Önerilen
            </span>
          )}
          {installed && !upgradable && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
              <Check className="w-2.5 h-2.5" /> Yüklü
            </span>
          )}
          {upgradable && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/20">
              <ArrowUpCircle className="w-2.5 h-2.5" /> Güncelleme
            </span>
          )}
          {app.storeOnly ? (
            <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
              <Store className="w-2.5 h-2.5" /> Store
            </span>
          ) : app.hasDual ? (
            <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border border-cyan-500/20">
              <Globe className="w-2.5 h-2.5" /> Çift Kaynak
            </span>
          ) : null}
        </div>

        <button
          onClick={(e) => {
            e.stopPropagation();
            setSelectedDetailApp(app);
          }}
          title="Detay & Sürüm Seçimi"
          className="w-6 h-6 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-blue-400 hover:bg-blue-500/10 transition"
        >
          <Info className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
});

AppCard.displayName = 'AppCard';
