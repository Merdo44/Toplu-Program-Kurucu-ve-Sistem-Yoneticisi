import React, { useState } from 'react';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { translate } from '../i18n/translations';
import type { PageId } from '../types/smp';

const ADMIN_PAGES = new Set<PageId>([
  'usb',
  'toolkit',
  'cleaner',
  'diskHealth',
  'monitor',
  'optimizer',
  'network',
  'repair',
  'security',
  'privacy',
  'drivers',
  'startup',
  'uninstaller',
]);

export const AdminRequiredBanner: React.FC = () => {
  const { telemetry, activePage, pushToast, settings } = useApp();
  const [busy, setBusy] = useState(false);
  const lang = settings.language || 'tr';

  if (!telemetry || telemetry.isAdmin || !ADMIN_PAGES.has(activePage)) return null;
  const reason = translate(lang, `admin.reason.${activePage}`);

  const handleElevate = async () => {
    setBusy(true);
    try {
      const ok = await window.smp?.system.relaunchAdmin();
      if (!ok) pushToast(translate(lang, 'admin.cancelled'), 'warning');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <span className="font-semibold text-amber-700 dark:text-amber-300">
            {translate(lang, 'admin.title')}
          </span>
          <span className="block text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
            {reason} {translate(lang, 'admin.stdSuffix')}
          </span>
        </div>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={handleElevate}
        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-60 transition cursor-pointer"
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldAlert className="w-3.5 h-3.5" />}
        {translate(lang, 'admin.button')}
      </button>
    </div>
  );
};
