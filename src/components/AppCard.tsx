import React, { useMemo, useState } from 'react';
import { catalogDetails } from '../context/catalogTools';
import { Star, ArrowUpRight, ArrowUpCircle, Check, Globe, Info, Package, Store } from 'lucide-react';
import { CatalogApp } from '../types/smp';
import { useApp } from '../context/AppContext';

export const AppCard: React.FC<{ app: CatalogApp; enterIndex?: number }> = React.memo(
  ({ app, enterIndex = 0 }) => {
  const { excluded, installedStatus, favorites, toggleFavorite, pushToast, isInQueue, toggleQueueItem, installationLabel, isAppUpgradable, setSelectedDetailApp, settings } =
    useApp();
  const isMinimal = (settings.uiStyle || 'minimal') === 'minimal';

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
  const installed = installationLabel(app);
  const upgradable = isAppUpgradable(app);
  const favorite=favorites.includes(app.id);
  const {launch}=catalogDetails(app,installedStatus);
  const open=async(e:React.MouseEvent)=>{
    e.stopPropagation();
    try {
      if(launch && await window.smp?.winget.open(launch)) return;
    } catch { /* report below */ }
    pushToast('Uygulama açılamadı','warning','Başlat menüsünü kontrol edip listeyi yenileyin.');
  };
  const logoSrc = logoStage < logoCandidates.length ? logoCandidates[logoStage] : null;

  return (
    <div
      onClick={() => toggleQueueItem(app)}
      title={isMinimal ? app.description || app.publisher : undefined}
      style={{ '--i': enterIndex } as React.CSSProperties}
      className={`smp-card-enter app-card-surface group relative rounded-2xl p-3.5 cursor-pointer flex flex-col gap-2.5 transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.985] ${
        selected
          ? 'ring-1 ring-[var(--sel-border)] border-[var(--sel-border)] bg-[var(--sel-bg)]'
          : ''
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-xl shrink-0 bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] flex items-center justify-center overflow-hidden p-1.5">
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
          <h3 title={app.name} className="text-sm font-semibold truncate text-[var(--text-primary)] leading-snug">
            {app.name}
          </h3>
          {isMinimal ? (
            <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
              {app.publisher || app.description || app.wingetId}
            </p>
          ) : (
            <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 mt-0.5 leading-relaxed">
              {app.description || app.publisher || app.wingetId}
            </p>
          )}
        </div>

        <div
          className={`w-5 h-5 rounded-md shrink-0 flex items-center justify-center border transition ${
            selected
              ? 'bg-[var(--sel-solid)] border-[var(--sel-solid)] text-[var(--sel-solid-fg)]'
              : 'border-[var(--border-strong)] bg-white/5 group-hover:border-white/40'
          }`}
        >
          {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1 pt-1 mt-auto border-t border-[var(--border-subtle)]">
        <div className="flex items-center gap-1.5 flex-wrap">
          {excluded.includes(app.id) && <span className="text-[10px] text-[var(--text-secondary)]">Güncelleme hariç</span>}
          {installed && !upgradable && !excluded.includes(app.id) && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
              <Check className="w-2.5 h-2.5" /> {installed}
            </span>
          )}
          {upgradable && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/20">
              <ArrowUpCircle className="w-2.5 h-2.5" /> Güncelleme
            </span>
          )}
          {!isMinimal && (app.storeOnly ? (
            <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
              <Store className="w-2.5 h-2.5" /> Store
            </span>
          ) : app.hasDual ? (
            <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border border-cyan-500/20">
              <Globe className="w-2.5 h-2.5" /> Çift Kaynak
            </span>
          ) : null)}
        </div>

        <div className="catalog-actions flex items-center shrink-0 gap-0 ml-auto">
          {installed && launch && <button type="button" aria-label="Aç" data-hint="Aç" onClick={open}
            className="grid place-items-center rounded-lg h-6 w-6 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)]"><ArrowUpRight size={15}/></button>}
          <button type="button" aria-pressed={favorite} aria-label={favorite?'Favorilerden çıkar':'Favorilere ekle'} data-hint={favorite?'Favorilerden çıkar':'Favorilere ekle'}
            onClick={e=>{e.stopPropagation();toggleFavorite(app.id)}}
            className={'grid place-items-center h-6 w-6 rounded-lg hover:bg-[var(--bg-card-hover)] '+(favorite?'text-amber-600 dark:text-amber-300':'text-[var(--text-muted)]')}>
            <Star size={15} fill={favorite?'currentColor':'none'}/>
          </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            setSelectedDetailApp(app);
          }}
          title="Detay & Sürüm Seçimi"
          className="w-6 h-6 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 transition"
        >
          <Info size={15} />
        </button>
        </div>
      </div>
    </div>
  );
});

AppCard.displayName = 'AppCard';
