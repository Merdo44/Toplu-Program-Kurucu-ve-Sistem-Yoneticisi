import { catalogDetails } from '../context/catalogTools';
import { ThemedSelect } from '../components/ThemedSelect';
import { ConfirmActionModal } from './ConfirmActionModal';
import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ExternalLink, Globe, Loader2, Package, Store, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CATEGORY_LABELS, resolveLogoSrc } from '../data/presets';

export const AppDetailModal: React.FC = () => {
  const {
    selectedDetailApp: app,
    setSelectedDetailApp,
    queue,
    toggleQueueItem,
    setQueueItemSource,
    setQueueItemVersion,
    installationLabel,
    installedStatus,excluded,toggleExclusion,isAppUpgradable,
    runBatch,
    batchRunning,
  } = useApp();

  const [confirmUninstall, setConfirmUninstall] = useState(false);
  const [versions, setVersions] = useState<string[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  const queueEntry = app ? queue.find((q) => q.app.id === app.id) : undefined;

  useEffect(() => {
    if (!app || !window.smp || app.storeOnly) {
      setVersions([]);
      return;
    }
    const targetId = app.normalId || app.wingetId;
    if (!targetId) return;
    let cancelled = false;
    setLoadingVersions(true);
    window.smp.winget
      .versions(targetId)
      .then((list) => {
        if (!cancelled) setVersions(list || []);
      })
      .catch(() => {
        if (!cancelled) setVersions([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingVersions(false);
      });
    return () => {
      cancelled = true;
    };
  }, [app]);

  const details=app && catalogDetails(app,installedStatus);
  const logoSrc = app ? resolveLogoSrc(app) : null;

  return (
    <>
      <ConfirmActionModal
        operation={confirmUninstall && app ? 'uninstall' : null}
        apps={app ? [app] : []}
        onCancel={() => setConfirmUninstall(false)}
        onConfirm={(deepClean) => {
          if (!app || batchRunning) return;
          const source = queueEntry?.source ?? (app.storeOnly ? 'msstore' : 'winget');
          setConfirmUninstall(false);
          setSelectedDetailApp(null);
          runBatch('uninstall', [{ app, source, version: queueEntry?.version }], deepClean);
        }}
      />
    <AnimatePresence>
      {app && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setSelectedDetailApp(null)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-6"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-xl rounded-2xl p-6 smp-dialog shadow-2xl border border-[var(--border-strong)] max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-start gap-4">
              <div className="w-16 h-16 rounded-2xl bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] p-2.5 flex items-center justify-center shrink-0">
                {logoSrc ? (
                  <img src={logoSrc} alt={app.name} className="w-full h-full object-contain" />
                ) : (
                  <Package className="w-8 h-8 text-blue-400" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl font-display font-bold">{app.name}</h2>
                  {installationLabel(app) && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                      {installationLabel(app)}
                    </span>
                  )}
                  {isAppUpgradable(app) && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/20">
                      Güncelleme Var
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  {app.publisher || 'Resmi Yayıncı'} · {CATEGORY_LABELS[app.category]}
                </p>
                <p className="text-[11px] font-mono text-[var(--text-muted)] mt-1">
                  {app.wingetId || (app.officialUrl ? 'Resmi Web / Portal' : '')}
                </p>
              </div>
              <button
                onClick={() => setSelectedDetailApp(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/10 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-[var(--text-secondary)] leading-relaxed mt-4">
              {app.details || app.description}
            </p>

            {details && installationLabel(app) && (details.current||details.next) &&
              <div className="mt-4 flex flex-wrap gap-4 text-xs rounded-xl glass-card px-4 py-3">
                {details.current && <span>Yüklü sürüm <strong className="font-mono ml-1">{details.current}</strong></span>}
                {details.next && <span>Yeni sürüm <strong className="font-mono ml-1 text-emerald-600 dark:text-emerald-400">{details.next}</strong></span>}
              </div>}
            {(installationLabel(app)||excluded.includes(app.id)) &&
              <div className="mt-4 flex items-center flex-wrap gap-2 justify-between glass-card rounded-xl p-3 text-xs">
                <span className="text-[var(--text-secondary)]">Bu tercih yalnızca System Manager Pro için geçerlidir.</span>
                <button disabled={batchRunning} className="glass-card rounded-lg px-3 py-2 font-medium" onClick={()=>toggleExclusion(app.id)}>
                  {excluded.includes(app.id)?'Güncellemelere dahil et':'Güncellemelerden hariç tut'}
                </button>
              </div>}
            {app.features.length > 0 && (
              <div className="mt-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
                  Öne Çıkan Özellikler
                </h4>
                <ul className="space-y-1.5">
                  {app.features.map((f, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                      <Check className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(app.hasDual || app.storeOnly) && (
              <div className="mt-5 p-3 rounded-xl bg-white/5 border border-[var(--border-subtle)]">
                <div className="text-xs font-medium mb-2">Kurulum Kaynağı</div>
                <div className="flex gap-2">
                  {!app.storeOnly && (
                    <button
                      onClick={() => {
                        if (!queueEntry) toggleQueueItem(app);
                        setQueueItemSource(app.id, 'winget');
                      }}
                      className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-medium border transition ${
                        (queueEntry?.source ?? 'winget') === 'winget'
                          ? 'bg-blue-500/20 border-blue-500/50 text-blue-300'
                          : 'border-[var(--border-subtle)] hover:bg-white/5'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" /> WinGet / Web
                    </button>
                  )}
                  {app.storeId && (
                    <button
                      onClick={() => {
                        if (!queueEntry) toggleQueueItem(app);
                        setQueueItemSource(app.id, 'msstore');
                      }}
                      className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-medium border transition ${
                        queueEntry?.source === 'msstore' || app.storeOnly
                          ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300'
                          : 'border-[var(--border-subtle)] hover:bg-white/5'
                      }`}
                    >
                      <Store className="w-3.5 h-3.5" /> Microsoft Store
                    </button>
                  )}
                </div>
              </div>
            )}

            {!app.storeOnly && (
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs font-medium mb-1.5">
                  <span>Sürüm Seçimi</span>
                  {loadingVersions && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />}
                </div>
                <ThemedSelect
                  value={queueEntry?.version || ''}
                  onChange={(e) => {
                    if (!queueEntry) toggleQueueItem(app);
                    setQueueItemVersion(app.id, e.target.value || undefined);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-xs outline-none focus:border-blue-500"
                >
                  <option value="">En güncel sürüm (önerilen)</option>
                  {versions.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </ThemedSelect>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 mt-6 pt-4 border-t border-[var(--border-subtle)]">
              {app.officialUrl ? (
                <button
                  onClick={() => window.smp?.system.openExternal(app.officialUrl)}
                  className="flex items-center gap-1.5 text-xs text-blue-400 hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Resmi Site
                </button>
              ) : (
                <span />
              )}
              {installationLabel(app)==='Node.js yüklü' && <span className="text-xs text-[var(--text-secondary)]">Node.js bulundu. LTS kanalı doğrulanamadı.</span>}
              <div className="flex items-center gap-2">
                {installationLabel(app)==='Yüklü' && (
                  <button
                    disabled={batchRunning}
                    onClick={() => setConfirmUninstall(true)}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25 flex items-center gap-1.5 disabled:opacity-40 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Bilgisayardan Kaldır
                  </button>
                )}
                <button
                  onClick={() => {
                    toggleQueueItem(app);
                    setSelectedDetailApp(null);
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                    queueEntry
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30 hover:bg-rose-500/30'
                      : 'bg-blue-500 text-white hover:bg-blue-600 shadow-glow'
                  }`}
                >
                  {queueEntry ? 'Kuyruktan Çıkar' : 'Kuyruğa Ekle'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
    </>
  );
};
