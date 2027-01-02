import { RotateCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatBytes } from '../data/presets';

export function UpdateFailure() {
  const { updateDownloadProgress: progress, downloadingUpdate, resumeUpdateDownload, settings } = useApp();
  if (progress?.status !== 'error') return null;
  const en = settings.language === 'en';
  const message = progress.error || (en ? 'No error details available.' : 'Hata ayrıntısı alınamadı.');
  const advice = /ENOSPC|disk full|yeterli alan/i.test(message)
    ? (en ? 'Free up disk space before retrying.' : 'Yeniden denemeden önce diskte yer açın.')
    : /ENOTFOUND|ETIMEDOUT|ECONN|network|fetch failed/i.test(message)
      ? (en ? 'Check your internet connection.' : 'İnternet bağlantınızı kontrol edin.')
      : null;
  return (
    <div data-update-failure="" className="w-full min-w-0 space-y-2 text-xs font-sans">
      <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 space-y-1">
        <strong className="text-rose-700 dark:text-rose-300">{en ? 'Update failed' : 'Güncelleme başarısız'}</strong>
        <p className="break-all text-[var(--text-secondary)]">{progress.fileName} · {formatBytes(progress.downloadedBytes)}{progress.totalBytes>0 && ' / '+formatBytes(progress.totalBytes)}</p>
        <p className="max-h-24 overflow-auto break-words select-text text-[var(--text-primary)]">{message}</p>
        {advice && <p>{advice}</p>}
      </div>
      <button type="button" disabled={downloadingUpdate} onClick={()=>void resumeUpdateDownload()}
        className="update-action flex items-center justify-center gap-2 rounded-xl px-3 py-2 font-semibold disabled:opacity-50">
        <RotateCw className="w-3.5 h-3.5" />{en ? 'Retry' : 'Yeniden dene'}
      </button>
    </div>
  );
}
