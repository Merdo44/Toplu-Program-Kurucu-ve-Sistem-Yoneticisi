import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Globe,
  History,
  Loader2,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
} from 'lucide-react';
import {
  ReleaseAssetInfo,
  ReleaseEntry,
  ReleasesReport,
  UpdateDownloadProgress,
} from '../types/smp';
import { formatBytes } from '../data/presets';
import { useApp } from '../context/AppContext';

export const SettingsPage: React.FC = () => {
  const { settings, updateSettings, telemetry, pushToast } = useApp();
  const [releasesReport, setReleasesReport] = useState<ReleasesReport | null>(null);
  const [loadingReleases, setLoadingReleases] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [expandedTag, setExpandedTag] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<UpdateDownloadProgress | null>(null);
  const [downloadingUrl, setDownloadingUrl] = useState<string | null>(null);

  const loadReleases = useCallback(
    async (notify = false) => {
      if (!window.smp?.app?.releases) return;
      setLoadingReleases(true);
      try {
        const rep = await window.smp.app.releases();
        setReleasesReport(rep);
        if (rep.error && notify) {
          pushToast('Sürüm kontrolü uyarısı', 'warning', rep.error);
        } else if (notify) {
          if (rep.hasUpdate) {
            pushToast(
              'Yeni sürüm mevcut!',
              'success',
              `v${rep.latestVersion} indirilebilir (mevcut: v${rep.currentVersion}).`
            );
          } else {
            pushToast('En güncel sürümü kullanıyorsunuz', 'success', `v${rep.currentVersion}`);
          }
        }
      } catch {
        if (notify) pushToast('Güncelleme kontrolü başarısız', 'error');
      } finally {
        setLoadingReleases(false);
      }
    },
    [pushToast]
  );

  useEffect(() => {
    loadReleases(false);
  }, [loadReleases]);

  useEffect(() => {
    if (!window.smp?.app?.onDownloadProgress) return;
    return window.smp.app.onDownloadProgress((ev) => {
      setDownloadProgress(ev);
      if (ev.status === 'done' || ev.status === 'error') {
        setDownloadingUrl(null);
      }
    });
  }, []);

  const handleDownloadAsset = async (asset: ReleaseAssetInfo) => {
    if (!window.smp?.app?.downloadRelease) return;
    setDownloadingUrl(asset.downloadUrl);
    setDownloadProgress({
      fileName: asset.name,
      percent: 0,
      downloadedBytes: 0,
      totalBytes: asset.size,
      status: 'downloading',
    });
    try {
      const res = await window.smp.app.downloadRelease(asset.downloadUrl, asset.name);
      if (res.success) {
        if (res.launched) {
          pushToast('Kurulum başlatıldı', 'success', `${asset.name} açılıyor...`);
          if (res.isInstaller) {
            setTimeout(() => {
              window.smp?.app?.quitForUpdate?.();
            }, 1200);
          }
        } else {
          pushToast('İndirme tamamlandı', 'success', `${asset.name} klasörde gösterildi.`);
        }
      } else {
        pushToast('İndirme başarısız', 'error', res.error);
      }
    } finally {
      setDownloadingUrl(null);
    }
  };

  const pickBestSetupAsset = (release?: ReleaseEntry): ReleaseAssetInfo | undefined => {
    if (!release) return undefined;
    const arch = releasesReport?.currentArch || 'x64';
    return (
      release.assets.find((a) => a.kind === 'setup' && a.arch === arch) ||
      release.assets.find((a) => a.kind === 'portable' && a.arch === arch) ||
      release.assets.find((a) => a.kind === 'setup') ||
      release.assets.find((a) => a.kind === 'portable')
    );
  };

  const latestRelease = releasesReport?.releases.find((r) => r.isLatest);
  const bestLatestAsset = pickBestSetupAsset(latestRelease);

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight">Ayarlar</h1>
        <p className="text-xs text-[var(--text-secondary)] mt-1">
          Görünüm, varsayılan kurulum kaynağı, sürüm güncelleme merkezi ve sistem tercihlerini yönetin.
        </p>
      </div>

      {/* Version & Update Center */}
      <div className="glass-card rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500/20 to-cyan-500/20 border border-blue-500/30 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-blue-400" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold flex items-center gap-2 flex-wrap">
                <span>Sürüm & Güncelleme Merkezi</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-700 dark:text-blue-300">
                  v{releasesReport?.currentVersion || '5.6.2'} · {releasesReport?.currentArch || 'x64'}
                </span>
              </div>
              <div className="text-xs text-[var(--text-muted)] mt-0.5">
                GitHub Releases üzerinden en son sürüme güncelleyin veya eski bir sürüme güvenle dönün.
              </div>
            </div>
          </div>

          <button
            onClick={() => loadReleases(true)}
            disabled={loadingReleases}
            className="glass-card px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-blue-500/40 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingReleases ? 'animate-spin' : ''}`} />
            Güncellemeleri Denetle
          </button>
        </div>

        {/* Status Banner */}
        {releasesReport && !releasesReport.error && (
          <div
            className={`rounded-xl p-3.5 border flex flex-wrap items-center justify-between gap-3 ${
              releasesReport.hasUpdate
                ? 'bg-emerald-500/10 border-emerald-500/35'
                : 'bg-white/[0.03] border-[var(--border-subtle)]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${
                  releasesReport.hasUpdate ? 'text-emerald-400' : 'text-blue-400'
                }`}
              />
              <div className="text-xs">
                {releasesReport.hasUpdate ? (
                  <>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                      Yeni Sürüm Mevcut: v{releasesReport.latestVersion}
                    </span>
                    <span className="text-[var(--text-muted)] ml-2">
                      (Mevcut sürümünüz: v{releasesReport.currentVersion})
                    </span>
                  </>
                ) : (
                  <span className="font-semibold text-blue-700 dark:text-blue-300">
                    En güncel sürümü kullanıyorsunuz (v{releasesReport.currentVersion})
                  </span>
                )}
              </div>
            </div>

            {releasesReport.hasUpdate &&
              (bestLatestAsset ? (
                <button
                  onClick={() => handleDownloadAsset(bestLatestAsset)}
                  disabled={Boolean(downloadingUrl)}
                  className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-600 hover:from-emerald-400 hover:to-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-glow disabled:opacity-50"
                >
                  {downloadingUrl === bestLatestAsset.downloadUrl ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Son Sürüme Güncelle ({bestLatestAsset.kind === 'setup' ? 'Setup.exe' : 'Portable.exe'})
                </button>
              ) : latestRelease ? (
                <button
                  onClick={() => window.smp?.system.openExternal(latestRelease.htmlUrl)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> GitHub'da Aç
                </button>
              ) : null)}
          </div>
        )}

        {/* Download Progress */}
        {downloadProgress && (
          <div className="rounded-xl bg-blue-500/10 border border-blue-500/30 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="font-mono font-semibold truncate">{downloadProgress.fileName}</span>
              <span className="font-mono font-bold tabular-nums shrink-0">
                {downloadProgress.status === 'launching'
                  ? 'Başlatılıyor...'
                  : downloadProgress.status === 'done'
                    ? 'Tamamlandı'
                    : downloadProgress.status === 'error'
                      ? 'Hata'
                      : `%${downloadProgress.percent}`}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  downloadProgress.status === 'error'
                    ? 'bg-rose-500'
                    : 'bg-gradient-to-r from-cyan-400 via-blue-500 to-emerald-400'
                }`}
                style={{
                  width: `${downloadProgress.status === 'done' || downloadProgress.status === 'launching' ? 100 : downloadProgress.percent}%`,
                }}
              />
            </div>
            <div className="text-[10px] text-[var(--text-muted)] font-mono">
              {downloadProgress.status === 'error'
                ? downloadProgress.error
                : `${formatBytes(downloadProgress.downloadedBytes)}${downloadProgress.totalBytes > 0 ? ` / ${formatBytes(downloadProgress.totalBytes)}` : ''}`}
            </div>
          </div>
        )}

        {/* Rollback / All Releases Toggle */}
        <div className="pt-1 border-t border-[var(--border-subtle)]">
          <button
            onClick={() => setShowHistory((v) => !v)}
            className="w-full flex items-center justify-between py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
          >
            <span className="flex items-center gap-2">
              <History className="w-3.5 h-3.5 text-indigo-400" />
              Tüm Sürümler & Eski Sürüme Dön (Rollback)
              {releasesReport && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-white/10">
                  {releasesReport.releases.length}
                </span>
              )}
            </span>
            {showHistory ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showHistory && releasesReport && (
            <div className="mt-2.5 space-y-2 max-h-80 overflow-y-auto pr-1">
              {releasesReport.releases.map((rel) => {
                const winAssets = rel.assets.filter(
                  (a) => a.kind === 'setup' || a.kind === 'portable' || a.kind === 'zip'
                );
                const isExpanded = expandedTag === rel.tagName;
                const dateStr = rel.publishedAt
                  ? new Date(rel.publishedAt).toLocaleDateString('tr-TR')
                  : '';
                return (
                  <div
                    key={rel.tagName}
                    className={`rounded-xl border p-3 space-y-2 ${
                      rel.isCurrent
                        ? 'border-blue-500/40 bg-blue-500/[0.06]'
                        : 'border-[var(--border-subtle)] bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold font-mono">{rel.tagName}</span>
                        {rel.isLatest && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-semibold">
                            En Güncel
                          </span>
                        )}
                        {rel.isCurrent && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-700 dark:text-blue-300 font-semibold">
                            Mevcut
                          </span>
                        )}
                        {dateStr && (
                          <span className="text-[10px] text-[var(--text-muted)]">{dateStr}</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {rel.body && (
                          <button
                            onClick={() => setExpandedTag(isExpanded ? null : rel.tagName)}
                            className="text-[10px] text-blue-500 dark:text-blue-400 hover:underline font-medium"
                          >
                            {isExpanded ? 'Notları Gizle' : 'Sürüm Notları'}
                          </button>
                        )}
                        <button
                          onClick={() => window.smp?.system.openExternal(rel.htmlUrl)}
                          className="glass-card p-1 rounded-md hover:border-blue-500/40"
                          title="GitHub Release Sayfasını Aç"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {isExpanded && rel.body && (
                      <pre className="text-[10px] font-sans whitespace-pre-wrap text-[var(--text-secondary)] bg-black/15 rounded-lg p-2 max-h-32 overflow-y-auto leading-relaxed">
                        {rel.body.slice(0, 1200)}
                      </pre>
                    )}

                    {winAssets.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {winAssets.slice(0, 6).map((a) => (
                          <button
                            key={a.name}
                            onClick={() => handleDownloadAsset(a)}
                            disabled={Boolean(downloadingUrl)}
                            className="glass-card px-2 py-1 rounded-lg text-[10px] font-medium flex items-center gap-1 hover:border-cyan-500/40 disabled:opacity-50"
                          >
                            <Download className="w-3 h-3 text-cyan-400" />
                            <span>
                              {a.kind === 'setup'
                                ? 'Setup'
                                : a.kind === 'portable'
                                  ? 'Portable'
                                  : 'ZIP'}{' '}
                              ({a.arch})
                            </span>
                            {a.size > 0 && (
                              <span className="text-[var(--text-muted)] font-mono">
                                {Math.round(a.size / 1048576)}MB
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Theme */}
      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="text-sm font-semibold">Tema Görünümü</div>
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => updateSettings({ theme: 'dark' })}
            className={`py-3 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
              settings.theme === 'dark'
                ? 'bg-blue-500/20 border-blue-500/50 text-blue-300'
                : 'border-[var(--border-subtle)] hover:bg-white/5'
            }`}
          >
            <Moon className="w-4 h-4" /> Koyu (Fluent Dark)
          </button>
          <button
            onClick={() => updateSettings({ theme: 'light' })}
            className={`py-3 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
              settings.theme === 'light'
                ? 'bg-blue-500/20 border-blue-500/50 text-blue-600'
                : 'border-[var(--border-subtle)] hover:bg-white/5'
            }`}
          >
            <Sun className="w-4 h-4" /> Açık (Fluent Light)
          </button>
        </div>
      </div>

      {/* Default Source */}
      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="text-sm font-semibold">Varsayılan Kurulum Kaynağı</div>
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => updateSettings({ defaultSource: 'winget' })}
            className={`py-3 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
              settings.defaultSource === 'winget'
                ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                : 'border-[var(--border-subtle)] hover:bg-white/5'
            }`}
          >
            <Globe className="w-4 h-4" /> WinGet / Web
          </button>
          <button
            onClick={() => updateSettings({ defaultSource: 'msstore' })}
            className={`py-3 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
              settings.defaultSource === 'msstore'
                ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300'
                : 'border-[var(--border-subtle)] hover:bg-white/5'
            }`}
          >
            <Store className="w-4 h-4" /> Microsoft Store
          </button>
        </div>
      </div>

      {/* Architecture */}
      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="text-sm font-semibold">Varsayılan Mimari</div>
        <div className="grid grid-cols-4 gap-2">
          {([
            ['x64', 'x64 (Önerilen)'],
            ['x86', 'x86 (32-bit)'],
            ['arm64', 'ARM64'],
            ['', 'Otomatik'],
          ] as const).map(([val, label]) => (
            <button
              key={val || 'auto'}
              onClick={() => updateSettings({ defaultArch: val })}
              className={`py-2 px-2 rounded-xl border text-[11px] font-medium transition ${
                settings.defaultArch === val
                  ? 'bg-blue-500/20 border-blue-500/50 text-blue-300'
                  : 'border-[var(--border-subtle)] hover:bg-white/5'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Always Run As Admin */}
      <div className="glass-card rounded-2xl p-4 flex items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/25 flex items-center justify-center shrink-0 mt-0.5">
            <ShieldCheck className="w-4 h-4 text-amber-400" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold">Her Zaman Yönetici Olarak Başlat</div>
            <div className="text-xs text-[var(--text-muted)] mt-0.5">
              Uygulama açılışında otomatik olarak Yönetici yetkisi (UAC) talep eder.
            </div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(settings.alwaysRunAsAdmin)}
          onClick={async () => {
            const nextVal = !settings.alwaysRunAsAdmin;
            await updateSettings({
              alwaysRunAsAdmin: nextVal,
              adminPromptDismissed: nextVal ? false : settings.adminPromptDismissed,
            });
            if (nextVal && !telemetry?.isAdmin) {
              const ok = await window.smp?.system.relaunchAdmin();
              if (!ok) pushToast('Yönetici yükseltme iptal edildi', 'warning');
            }
          }}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
            settings.alwaysRunAsAdmin
              ? 'bg-blue-500 border-blue-400'
              : 'bg-white/10 border-[var(--border-subtle)]'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
              settings.alwaysRunAsAdmin ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {/* Language, System Tray & Auto-Maintenance */}
      <div className="glass-card rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold">Uygulama Dili (TR / EN)</div>
            <div className="text-xs text-[var(--text-muted)] mt-0.5">Menü ve hızlı komut paleti dilini seçin.</div>
          </div>
          <div className="flex items-center gap-1.5">
            {(['tr', 'en'] as const).map((lng) => (
              <button
                key={lng}
                onClick={() => updateSettings({ language: lng })}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${
                  (settings.language || 'tr') === lng
                    ? 'bg-blue-500/20 border-blue-500/50 text-blue-500 dark:text-blue-300'
                    : 'border-[var(--border-subtle)] hover:bg-white/5'
                }`}
              >
                {lng === 'tr' ? 'Türkçe' : 'English'}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-semibold">ISO İndirme Hızı Limiti</div>
            <div className="text-xs text-[var(--text-muted)] mt-0.5">
              Araç Kutusu doğrudan ISO indirmeleri için maksimum hız sınırı (0 = sınırsız).
            </div>
          </div>
          <select
            value={settings.isoSpeedLimitMBps || 0}
            onChange={(e) => updateSettings({ isoSpeedLimitMBps: Number(e.target.value) || 0 })}
            className="glass-card px-3 py-1.5 rounded-lg text-xs font-semibold outline-none bg-transparent"
          >
            <option value={0} className="bg-slate-900 text-white">Sınırsız</option>
            <option value={2} className="bg-slate-900 text-white">2 MB/sn</option>
            <option value={5} className="bg-slate-900 text-white">5 MB/sn</option>
            <option value={10} className="bg-slate-900 text-white">10 MB/sn</option>
            <option value={25} className="bg-slate-900 text-white">25 MB/sn</option>
            <option value={50} className="bg-slate-900 text-white">50 MB/sn</option>
          </select>
        </div>

        <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-semibold">Kapatırken Sistem Tepsisine Küçült</div>
            <div className="text-xs text-[var(--text-muted)] mt-0.5">
              Çarpıya basıldığında tepsi simgesi üzerinden arka planda çalışmaya devam eder.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(settings.minimizeToTray)}
            onClick={() => updateSettings({ minimizeToTray: !settings.minimizeToTray })}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
              settings.minimizeToTray
                ? 'bg-emerald-500 border-emerald-400'
                : 'bg-white/10 border-[var(--border-subtle)]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                settings.minimizeToTray ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold">Zamanlanmış Otomatik Bakım</div>
              <div className="text-xs text-[var(--text-muted)] mt-0.5">
                Belirlenen aralıkta güvenli Temp ve küçük resim önbelleklerini otomatik temizler.
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={settings.autoMaintenance?.intervalDays || 7}
                onChange={(e) =>
                  updateSettings({
                    autoMaintenance: {
                      enabled: settings.autoMaintenance?.enabled ?? false,
                      intervalDays: Number(e.target.value) as 7 | 14 | 30,
                      cleanTemp: settings.autoMaintenance?.cleanTemp ?? true,
                      checkUpdates: settings.autoMaintenance?.checkUpdates ?? true,
                      lastRunAt: settings.autoMaintenance?.lastRunAt,
                    },
                  })
                }
                className="glass-card px-2.5 py-1 rounded-lg text-xs outline-none bg-transparent"
              >
                <option value={7} className="bg-slate-900 text-white">7 günde bir</option>
                <option value={14} className="bg-slate-900 text-white">14 günde bir</option>
                <option value={30} className="bg-slate-900 text-white">30 günde bir</option>
              </select>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(settings.autoMaintenance?.enabled)}
                onClick={() =>
                  updateSettings({
                    autoMaintenance: {
                      enabled: !(settings.autoMaintenance?.enabled ?? false),
                      intervalDays: settings.autoMaintenance?.intervalDays || 7,
                      cleanTemp: true,
                      checkUpdates: true,
                      lastRunAt: settings.autoMaintenance?.lastRunAt,
                    },
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                  settings.autoMaintenance?.enabled
                    ? 'bg-emerald-500 border-emerald-400'
                    : 'bg-white/10 border-[var(--border-subtle)]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    settings.autoMaintenance?.enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
            <span>
              Son çalışma:{' '}
              {settings.autoMaintenance?.lastRunAt
                ? new Date(settings.autoMaintenance.lastRunAt).toLocaleString('tr-TR')
                : 'Henüz çalışmadı'}
            </span>
            <button
              onClick={async () => {
                const res = await window.smp?.toolkit?.runMaintenance();
                if (res?.success) {
                  pushToast('Otomatik bakım tamamlandı', 'success', `${formatBytes(res.freedBytes)} temizlendi.`);
                  updateSettings({
                    autoMaintenance: {
                      enabled: settings.autoMaintenance?.enabled ?? false,
                      intervalDays: settings.autoMaintenance?.intervalDays || 7,
                      cleanTemp: true,
                      checkUpdates: true,
                      lastRunAt: res.ranAt,
                    },
                  });
                }
              }}
              className="glass-card px-2.5 py-1 rounded-lg text-[11px] font-semibold hover:border-cyan-500/40"
            >
              Şimdi Çalıştır
            </button>
          </div>
        </div>
      </div>

      {/* About */}
      <div className="glass-card rounded-2xl p-4 flex items-center justify-between gap-4">
        <div>
          <div className="text-sm font-semibold">System Manager Pro v5.6.2</div>
          <div className="text-xs text-[var(--text-muted)] mt-0.5">
            Electron + React + TypeScript + Tailwind + Framer Motion
          </div>
        </div>
        <button
          onClick={() =>
            window.smp?.system.openExternal(
              'https://github.com/Merdo44/Toplu-Program-Kurucu-ve-Sistem-Yoneticisi'
            )
          }
          className="glass-card px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 hover:border-blue-500/40 shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" /> GitHub
        </button>
      </div>
    </div>
  );
};
