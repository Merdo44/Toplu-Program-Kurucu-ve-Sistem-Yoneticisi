import { version as APP_VERSION } from '../../package.json';
import React from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  LayoutDashboard,
  Loader2,
  Package,
  Trash2,
  Sparkles,
  HardDrive,
  Gauge,
  Wifi,
  Shield,
  SlidersHorizontal,
  Cpu,
  Power,
  Usb,
  Wrench,
  Settings,
  ChevronLeft,
  ChevronRight,
  Download,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { translate } from '../i18n/translations';
import { PageId } from '../types/smp';

interface NavItem {
  id: PageId;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Genel Bakış', icon: LayoutDashboard },
  { id: 'catalog', label: 'Program Kurucu', icon: Package },
  { id: 'uninstaller', label: 'Derin Kaldırıcı', icon: Trash2 },
  { id: 'cleaner', label: 'Disk Temizleyici', icon: Sparkles },
  { id: 'diskHealth', label: 'Disk Sağlığı', icon: HardDrive },
  { id: 'monitor', label: 'Sistem İzleyici', icon: Activity },
  { id: 'optimizer', label: 'Optimizasyon', icon: Gauge },
  { id: 'network', label: 'Ağ & Onarım', icon: Wifi },
  { id: 'security', label: 'Güvenlik', icon: Shield },
  { id: 'privacy', label: 'Gizlilik & Servisler', icon: SlidersHorizontal },
  { id: 'drivers', label: 'Sürücüler', icon: Cpu },
  { id: 'startup', label: 'Başlangıç', icon: Power },
  { id: 'usb', label: 'USB & Ventoy', icon: Usb },
  { id: 'toolkit', label: 'Araç Kutusu', icon: Wrench },
];

export const Sidebar: React.FC<{ collapsed: boolean; onToggle: () => void }> = ({
  collapsed,
  onToggle,
}) => {
  const { activePage, setActivePage, queue, catalogUpgradableCount, settings, releasesReport, loadingReleases, pageActivity } = useApp();
  const upgradeCount = catalogUpgradableCount;
  const lang = settings.language || 'tr';
  const curVer = releasesReport?.currentVersion || APP_VERSION;
  const hasAppUpdate = Boolean(releasesReport?.hasUpdate);
  const versionLabel = hasAppUpdate
    ? `v${releasesReport?.latestVersion} · ${translate(lang, 'topbar.updateAvail')}`
    : releasesReport?.latestVersion && !releasesReport.error && !loadingReleases
      ? `v${curVer} · ${translate(lang, 'sidebar.upToDate')}`
      : `v${curVer}`;
  const isMinimal = (settings.uiStyle || 'minimal') === 'minimal';

  return (
    <motion.aside
      animate={{ width: collapsed ? 68 : isMinimal ? 212 : 228 }}
      transition={{ type: 'spring', stiffness: 320, damping: 32 }}
      className={`shrink-0 min-h-0 overflow-hidden flex flex-col gap-2 p-2.5 bg-[var(--bg-panel)] select-none z-20 ${
        isMinimal ? 'border-r-0' : 'border-r border-[var(--border-subtle)] backdrop-blur-xl'
      }`}
    >
      <nav className="flex-1 min-h-0 flex flex-col gap-2">
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-0.5 pr-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                aria-current={active ? 'page' : undefined}
                onClick={() => setActivePage(item.id)}
                title={collapsed ? translate(lang, `nav.${item.id}`) : undefined}
                className={`relative shrink-0 flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors ${
                  active
                    ? 'text-[var(--nav-active-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/5'
                }`}
              >
                {active && (
                  <motion.div
                    layoutId="activeNavPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-xl bg-[var(--nav-active-bg)]"
                  />
                )}
                <Icon className={`${isMinimal ? 'w-4 h-4' : 'w-[18px] h-[18px]'} shrink-0 relative z-10`} />
                {!collapsed && (
                  <span className="relative z-10 truncate flex-1 text-left">
                    {translate(lang, `nav.${item.id}`)}
                  </span>
                )}
                {!collapsed && item.id === 'catalog' && !pageActivity[item.id] && (queue.length > 0 || upgradeCount > 0) && (
                  <span className="relative z-10 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-blue-500/15 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-500/25">
                    {queue.length > 0 ? queue.length : upgradeCount}
                  </span>
                )}
                {(() => {
                  const act = pageActivity[item.id];
                  if (!act) return null;
                  if (collapsed) {
                    const dotCls =
                      act.status === 'running'
                        ? 'bg-blue-400 animate-pulse'
                        : act.status === 'done'
                          ? 'bg-emerald-400'
                          : 'bg-rose-400';
                    return (
                      <span className={`absolute top-1.5 right-1.5 z-10 w-2 h-2 rounded-full ${dotCls}`} />
                    );
                  }
                  if (act.status === 'running') {
                    return (
                      <span className="relative z-10 inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-blue-600 dark:text-blue-300 shrink-0">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        {act.percent !== undefined ? `%${act.percent}` : ''}
                      </span>
                    );
                  }
                  if (act.status === 'done') {
                    return (
                      <CheckCircle2 className="relative z-10 w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    );
                  }
                  return (
                    <AlertCircle className="relative z-10 w-3.5 h-3.5 text-rose-500 shrink-0" />
                  );
                })()}
              </button>
            );
          })}
        </div>
        <button
          onClick={() => setActivePage('settings')}
          aria-current={activePage === 'settings' ? 'page' : undefined}
          title={`${translate(lang, 'nav.settings')} · ${versionLabel}`}
          className={`relative shrink-0 flex items-center gap-3 px-3 py-2 rounded-xl text-left text-[13px] font-medium transition-colors ${
            activePage === 'settings'
              ? 'text-[var(--nav-active-fg)] bg-[var(--nav-active-bg)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/5'
          }`}
        >
          <Settings className="w-4 h-4 shrink-0" />
          {!collapsed && (
            <span className="min-w-0">
              {translate(lang, 'nav.settings')}
              <span className={`block text-[11px] truncate ${hasAppUpdate ? 'update-available' : ''}`}>{versionLabel}</span>
            </span>
          )}
          {hasAppUpdate && (
            <Download className={collapsed ? 'absolute top-0 right-0 w-3 h-3 text-emerald-500' : 'ml-auto w-4 h-4 shrink-0 text-emerald-500'} />
          )}
        </button>
      </nav>
      <div className="shrink-0 pt-2 border-t border-[var(--border-subtle)]">
        <button
          aria-label={collapsed ? (lang === 'en' ? 'Expand menu' : 'Menüyü genişlet') : translate(lang, 'nav.collapse')}
          onClick={onToggle}
          className="w-full flex items-center justify-center gap-2 py-1.5 rounded-xl text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/5 transition"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          {!collapsed && <span>{translate(lang, 'nav.collapse')}</span>}
        </button>
      </div>
    </motion.aside>
  );
};
