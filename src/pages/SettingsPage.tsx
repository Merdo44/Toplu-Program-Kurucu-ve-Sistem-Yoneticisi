import { version as APP_VERSION } from '../../package.json';
import { compatible, pickUpdate } from '../updateAssets';
import React, { useEffect, useState } from 'react';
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
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Store,
  Sun,
} from 'lucide-react';
import {
  ReleaseAssetInfo,
  ReleaseEntry,
} from '../types/smp';
import { formatBytes } from '../data/presets';
import { useApp } from '../context/AppContext';
import { InfoHint } from '../components/InfoHint';

function fmtDuration(sec?: number): string {
  if (sec === undefined || !Number.isFinite(sec) || sec < 0) return '--:--';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(rem)}` : `${pad(m)}:${pad(rem)}`;
}

function fmtSpeed(bps?: number): string {
  if (!bps || bps <= 0) return '';
  return bps >= 1024 * 1024
    ? `${(bps / (1024 * 1024)).toFixed(1)} MB/sn`
    : `${Math.round(bps / 1024)} KB/sn`;
}

export const SettingsPage: React.FC = () => {
  const {
    settings,
    updateSettings,
    telemetry,
    pushToast,
    updateDownloadProgress,
    downloadingUpdate,
    startInAppUpdate,
    pauseUpdateDownload,
    resumeUpdateDownload,
    cancelUpdateDownload,
    releasesReport,
    loadingReleases,
    refreshReleases,
  } = useApp();
  const [showHistory, setShowHistory] = useState(false);
  const [expandedTag, setExpandedTag] = useState<string | null>(null);
  const isMinimal = true;

  const loadReleases = (notify = false) => refreshReleases(notify);

  useEffect(() => {
    refreshReleases(false);
  }, [refreshReleases]);

  const handleDownloadAsset = async (asset: ReleaseAssetInfo) => {
    await startInAppUpdate(asset);
  };

  const latestRelease = releasesReport?.releases.find((r) => r.isLatest);
  const bestLatestAsset = pickUpdate(latestRelease?.assets, releasesReport);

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
            <div className="w-10 h-10 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[var(--text-secondary)]" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold flex items-center gap-2 flex-wrap">
                <span>Sürüm & Güncelleme Merkezi</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-700 dark:text-blue-300">
                  v{releasesReport?.currentVersion || APP_VERSION} · {releasesReport?.currentArch || '…'}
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
                ? 'bg-[var(--bg-panel)] border-[var(--border-strong)]'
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
                    <span className="font-semibold text-[var(--text-primary)]">
                      Yeni sürüm hazır · v{releasesReport.latestVersion}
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
                  disabled={downloadingUpdate}
                  className="px-3.5 py-1.5 rounded-xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] hover:bg-[var(--btn-primary-hover)] min-h-9 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {downloadingUpdate && updateDownloadProgress?.downloadUrl === bestLatestAsset.downloadUrl ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Son Sürüme Güncelle ({bestLatestAsset.kind === 'dmg' ? 'DMG indir' : bestLatestAsset.kind === 'setup' ? 'Setup.exe' : 'Portable.exe'})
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

        {releasesReport?.error && <p role="alert" className="text-sm text-amber-500">Güncelleme kontrol edilemedi. {releasesReport.error}</p>}
        {/* Download Progress */}
        {updateDownloadProgress && (
          <div className="rounded-xl bg-[var(--bg-panel)] border border-[var(--border-strong)] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono font-semibold truncate">{updateDownloadProgress.fileName}</span>
                <span
                  className={`font-mono font-bold tabular-nums text-[11px] px-2 py-0.5 rounded-full border shrink-0 ${
                    updateDownloadProgress.status === 'error'
                      ? 'bg-rose-500/15 border-rose-500/30 text-rose-400'
                      : updateDownloadProgress.status === 'paused'
                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                        : updateDownloadProgress.status === 'done'
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                          : 'bg-blue-500/15 border-blue-500/30 text-blue-400'
                  }`}
                >
                  {updateDownloadProgress.status === 'launching'
                    ? 'Başlatılıyor...'
                    : updateDownloadProgress.status === 'done'
                      ? 'İndirme tamamlandı'
                      : updateDownloadProgress.status === 'paused'
                        ? `Duraklatıldı · %${updateDownloadProgress.percent}`
                        : updateDownloadProgress.status === 'error'
                          ? 'Hata'
                          : `%${updateDownloadProgress.percent}`}
                </span>
              </div>

              {(updateDownloadProgress.status === 'downloading' ||
                updateDownloadProgress.status === 'paused') && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {updateDownloadProgress.status === 'paused' ? (
                    <button
                      onClick={() => resumeUpdateDownload()}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 text-[11px] font-semibold flex items-center gap-1 hover:bg-emerald-500/30 transition"
                    >
                      <Play className="w-3 h-3" />
                      Devam Et
                    </button>
                  ) : (
                    <button
                      onClick={() => pauseUpdateDownload()}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-600 dark:text-amber-300 text-[11px] font-semibold flex items-center gap-1 hover:bg-amber-500/30 transition"
                    >
                      <Pause className="w-3 h-3" />
                      Duraklat
                    </button>
                  )}
                  <button
                    onClick={() => cancelUpdateDownload()}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-600 dark:text-rose-300 text-[11px] font-semibold flex items-center gap-1 hover:bg-rose-500/25 transition"
                  >
                    <Square className="w-3 h-3" />
                    İptal
                  </button>
                </div>
              )}
            </div>

            <div className="h-2 rounded-full bg-[var(--border-strong)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  updateDownloadProgress.status === 'error'
                    ? 'bg-rose-500'
                    : updateDownloadProgress.status === 'paused'
                      ? 'bg-amber-400'
                      : 'bg-emerald-500'
                }`}
                style={{
                  width: `${
                    updateDownloadProgress.status === 'done' || updateDownloadProgress.status === 'launching'
                      ? 100
                      : updateDownloadProgress.percent
                  }%`,
                }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[10px] text-[var(--text-muted)] font-mono">
              {updateDownloadProgress.status === 'error' ? (
                <span className="text-rose-400">{updateDownloadProgress.error}</span>
              ) : (
                <>
                  <span>
                    {formatBytes(updateDownloadProgress.downloadedBytes)}
                    {updateDownloadProgress.totalBytes > 0
                      ? ` / ${formatBytes(updateDownloadProgress.totalBytes)}`
                      : ''}
                  </span>
                  {updateDownloadProgress.status === 'downloading' &&
                    fmtSpeed(updateDownloadProgress.speedBytesPerSec) && (
                      <span className="text-cyan-400 font-semibold">
                        {fmtSpeed(updateDownloadProgress.speedBytesPerSec)}
                      </span>
                    )}
                  <span>Geçen: {fmtDuration(updateDownloadProgress.elapsedSec)}</span>
                  {updateDownloadProgress.status === 'downloading' &&
                    updateDownloadProgress.etaSec !== undefined && (
                      <span>Kalan: ~{fmtDuration(updateDownloadProgress.etaSec)}</span>
                    )}
                </>
              )}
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
                const compatibleAssets = rel.assets.filter(a => compatible(a, releasesReport));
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

                    {compatibleAssets.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {compatibleAssets.slice(0, 6).map((a) => (
                          <button
                            key={a.name}
                            onClick={() => handleDownloadAsset(a)}
                            disabled={downloadingUpdate}
                            className="glass-card px-2 py-1 rounded-lg text-[10px] font-medium flex items-center gap-1 hover:border-cyan-500/40 disabled:opacity-50"
                          >
                            <Download className="w-3 h-3 text-cyan-400" />
                            <span>
                              {a.kind === 'setup'
                                ? 'Setup'
                                : a.kind === 'portable'
                                  ? 'Portable'
                                  : a.kind === 'dmg' ? 'DMG' : 'ZIP'}{' '}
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

      {/* General Settings — BatteryHub-style 2-column layout in minimal mode */}
      <div className={isMinimal ? 'grid grid-cols-1 lg:grid-cols-2 gap-4 items-start' : 'space-y-4'}>
        <div className="space-y-4">
          {isMinimal && (
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] px-1 -mb-2">
              Görünüm &amp; Kurulum
            </div>
          )}

          {/* Theme */}
          <div className="glass-card rounded-2xl p-4 space-y-3">
            <div className="text-sm font-semibold">Tema Görünümü</div>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => updateSettings({ theme: 'dark' })}
                data-sel-active={settings.theme === 'dark' ? '1' : '0'}
                className={`py-2.5 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
                  settings.theme === 'dark'
                    ? 'bg-[var(--sel-bg)] border-[var(--sel-border)] text-[var(--sel-fg)]'
                    : 'border-[var(--border-subtle)] hover:bg-white/5 text-[var(--text-secondary)]'
                }`}
              >
                <Moon className="w-4 h-4" /> Koyu (Fluent Dark)
              </button>
              <button
                onClick={() => updateSettings({ theme: 'light' })}
                data-sel-active={settings.theme === 'light' ? '1' : '0'}
                className={`py-2.5 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
                  settings.theme === 'light'
                    ? 'bg-[var(--sel-bg)] border-[var(--sel-border)] text-[var(--sel-fg)]'
                    : 'border-[var(--border-subtle)] hover:bg-white/5 text-[var(--text-secondary)]'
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
                data-sel-active={settings.defaultSource === 'winget' ? '1' : '0'}
                className={`py-2.5 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
                  settings.defaultSource === 'winget'
                    ? 'bg-[var(--sel-bg)] border-[var(--sel-border)] text-[var(--sel-fg)]'
                    : 'border-[var(--border-subtle)] hover:bg-white/5 text-[var(--text-secondary)]'
                }`}
              >
                <Globe className="w-4 h-4" /> WinGet / Web
              </button>
              <button
                onClick={() => updateSettings({ defaultSource: 'msstore' })}
                data-sel-active={settings.defaultSource === 'msstore' ? '1' : '0'}
                className={`py-2.5 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
                  settings.defaultSource === 'msstore'
                    ? 'bg-[var(--sel-bg)] border-[var(--sel-border)] text-[var(--sel-fg)]'
                    : 'border-[var(--border-subtle)] hover:bg-white/5 text-[var(--text-secondary)]'
                }`}
              >
                <Store className="w-4 h-4" /> Microsoft Store
              </button>
            </div>
          </div>

          {/* Architecture */}
          <div className="glass-card rounded-2xl p-4 space-y-3">
            <div className="text-sm font-semibold">Varsayılan Mimari</div>
            {(() => {
              const recommendedArch: string = releasesReport?.currentArch || 'x64';
              return (
                <div className="grid grid-cols-4 gap-2">
                  {([
                    ['x64', recommendedArch === 'x64' ? 'x64 (Önerilen)' : 'x64'],
                    ['x86', recommendedArch === 'x86' ? 'x86 (32-bit · Önerilen)' : 'x86 (32-bit)'],
                    ['arm64', recommendedArch === 'arm64' ? 'ARM64 (Önerilen)' : 'ARM64'],
                    ['', 'Otomatik'],
                  ] as const).map(([val, label]) => (
                    <button
                      key={val || 'auto'}
                      onClick={() => updateSettings({ defaultArch: val })}
                      data-sel-active={settings.defaultArch === val ? '1' : '0'}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-medium transition ${
                        settings.defaultArch === val
                          ? 'bg-[var(--sel-bg)] border-[var(--sel-border)] text-[var(--sel-fg)]'
                          : 'border-[var(--border-subtle)] hover:bg-white/5 text-[var(--text-secondary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>

        <div className="space-y-4">
          {isMinimal && (
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] px-1 -mb-2">
              Sistem &amp; Dil
            </div>
          )}

          {/* Always Run As Admin */}
          <div className="glass-card rounded-2xl px-4 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-[var(--tone-amber-fg)]" />
              </div>
              <div className="text-sm font-semibold leading-none flex items-center gap-1.5 min-w-0">
                <span className="truncate">Her Zaman Yönetici Olarak Başlat</span>
                <InfoHint text="Uygulama açılışında otomatik olarak Yönetici yetkisi (UAC) talep eder." />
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
          <div className="glass-card rounded-2xl divide-y divide-[var(--border-subtle)]">
            <div className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold flex items-center gap-1.5">
                  <span>Uygulama Dili (TR / EN)</span>
                  {isMinimal && (
                    <InfoHint text="Menü ve hızlı komut paleti dilini seçin." />
                  )}
                </div>
                {!isMinimal && (
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">Menü ve hızlı komut paleti dilini seçin.</div>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {(['tr', 'en'] as const).map((lng) => (
                  <button
                    key={lng}
                    onClick={() => updateSettings({ language: lng })}
                    data-sel-active={(settings.language || 'tr') === lng ? '1' : '0'}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${
                      (settings.language || 'tr') === lng
                        ? 'bg-[var(--sel-bg)] border-[var(--sel-border)] text-[var(--sel-fg)]'
                        : 'border-[var(--border-subtle)] hover:bg-white/5 text-[var(--text-secondary)]'
                    }`}
                  >
                    {lng === 'tr' ? 'Türkçe' : 'English'}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold flex items-center gap-1.5">
                  <span>ISO İndirme Hızı Limiti</span>
                  {isMinimal && (
                    <InfoHint text="Doğrudan ISO indirmeleri için maksimum hız sınırı (0 = sınırsız)." />
                  )}
                </div>
                {!isMinimal && (
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">
                    Araç Kutusu doğrudan ISO indirmeleri için maksimum hız sınırı (0 = sınırsız).
                  </div>
                )}
              </div>
              <select
                value={settings.isoSpeedLimitMBps || 0}
                onChange={(e) => updateSettings({ isoSpeedLimitMBps: Number(e.target.value) || 0 })}
                className="glass-card px-3 py-1.5 rounded-lg text-xs font-semibold outline-none bg-transparent"
              >
                <option value={0} className="bg-[var(--bg-card)] text-[var(--text-primary)]">Sınırsız</option>
                <option value={2} className="bg-[var(--bg-card)] text-[var(--text-primary)]">2 MB/sn</option>
                <option value={5} className="bg-[var(--bg-card)] text-[var(--text-primary)]">5 MB/sn</option>
                <option value={10} className="bg-[var(--bg-card)] text-[var(--text-primary)]">10 MB/sn</option>
                <option value={25} className="bg-[var(--bg-card)] text-[var(--text-primary)]">25 MB/sn</option>
                <option value={50} className="bg-[var(--bg-card)] text-[var(--text-primary)]">50 MB/sn</option>
              </select>
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold flex items-center gap-1.5">
                  <span>Kapatırken Sistem Tepsisine Küçült</span>
                  {isMinimal && (
                    <InfoHint text="Çarpıya basıldığında tepsi simgesi üzerinden arka planda çalışmaya devam eder." />
                  )}
                </div>
                {!isMinimal && (
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">
                    Çarpıya basıldığında tepsi simgesi üzerinden arka planda çalışmaya devam eder.
                  </div>
                )}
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

            <div className="p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold flex items-center gap-1.5">
                    <span>Zamanlanmış Otomatik Bakım</span>
                    {isMinimal && (
                      <InfoHint text="Belirlenen aralıkta güvenli Temp ve küçük resim önbelleklerini otomatik temizler." />
                    )}
                  </div>
                  {!isMinimal && (
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      Belirlenen aralıkta güvenli Temp ve küçük resim önbelleklerini otomatik temizler.
                    </div>
                  )}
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
                    <option value={7} className="bg-[var(--bg-card)] text-[var(--text-primary)]">7 günde bir</option>
                    <option value={14} className="bg-[var(--bg-card)] text-[var(--text-primary)]">14 günde bir</option>
                    <option value={30} className="bg-[var(--bg-card)] text-[var(--text-primary)]">30 günde bir</option>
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
              <div className="text-sm font-semibold">System Manager Pro v{releasesReport?.currentVersion || APP_VERSION}</div>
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
      </div>
    </div>
  );
};
