import {diskLevel,useDiskReports} from '../context/DiskReports';
import { version as APP_VERSION } from '../../package.json';
import React from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  Stethoscope,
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
  ChevronDown,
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

const groups: { id: PageId; tr: string; en: string; items: NavItem[] }[] = [
  { id: 'dashboard', tr: 'Genel', en: 'General', items: [
    { id: 'dashboard', label: 'Genel Bakış', icon: LayoutDashboard },
  ] },
  { id: 'catalog', tr: 'Uygulamalar', en: 'Applications', items: [
    { id: 'catalog', label: 'Program Kurucu', icon: Package },
    { id: 'uninstaller', label: 'Derin Kaldırıcı', icon: Trash2 },
    { id: 'startup', label: 'Başlangıç Yöneticisi', icon: Power },
  ] },
  { id: 'monitor', tr: 'Sistem', en: 'System', items: [
    { id: 'monitor', label: 'Sistem İzleyici', icon: Activity },
    { id: 'optimizer', label: 'Optimizasyon', icon: Gauge },
    { id: 'drivers', label: 'Sürücüler', icon: Cpu },
  ] },
  { id: 'cleaner', tr: 'Depolama', en: 'Storage', items: [
    { id: 'cleaner', label: 'Disk Temizleyici', icon: Sparkles },
    { id: 'diskHealth', label: 'Disk Sağlığı', icon: HardDrive },
    { id: 'usb', label: 'USB & Ventoy', icon: Usb },
  ] },
  { id: 'security', tr: 'Koruma', en: 'Protection', items: [
    { id: 'security', label: 'Güvenlik', icon: Shield },
    { id: 'privacy', label: 'Gizlilik & Servisler', icon: SlidersHorizontal },
  ] },
  { id: 'network', tr: 'Araçlar', en: 'Tools', items: [
    { id: 'network', label: 'Ağ & İnternet', icon: Wifi },
    { id: 'repair', label: 'Sistem Onarımı', icon: Stethoscope },
    { id: 'toolkit', label: 'Araç Kutusu', icon: Wrench },
  ] },
];

export const NAV_ITEMS = groups.flatMap(group => group.items);
const GROUP_KEY = 'smp.sidebar.closedGroups.v1';

function readClosedGroups(): PageId[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(GROUP_KEY) ?? '[]');
    if (Array.isArray(saved)) return groups.filter(g => saved.includes(g.id)).map(g => g.id);
  } catch { /* Storage can be unavailable. */ }
  return [];
}

export const Sidebar: React.FC<{ collapsed: boolean; onToggle: () => void }> = ({
  collapsed,
  onToggle,
}) => {
  const { telemetry,activePage, setActivePage, queue, catalogUpgradableCount, settings, releasesReport, loadingReleases, pageActivity } = useApp();
  const [closed, setClosed] = React.useState(readClosedGroups);
  const previousPage = React.useRef(activePage);
  const activeGroup = groups.find(g => g.items.some(item => item.id === activePage));
  React.useEffect(() => {
    try { localStorage.setItem(GROUP_KEY, JSON.stringify(closed)); } catch { /* Keep the session state. */ }
  }, [closed]);
  React.useEffect(() => {
    if (previousPage.current === activePage) return;
    previousPage.current = activePage;
    if (activeGroup) setClosed(ids => ids.includes(activeGroup.id) ? ids.filter(id => id !== activeGroup.id) : ids);
  }, [activePage, activeGroup]);

  const {problem,defender}=useDiskReports();
  const issues:Partial<Record<PageId,'bad'|'caution'>>={};
  if (problem) issues.diskHealth=diskLevel(problem) ?? undefined;
  if (telemetry?.disks?.some(d=>!d.isRemovable && d.totalBytes>0 && Number.isFinite(d.freeBytes) && d.freeBytes/d.totalBytes<.1)) issues.cleaner='caution';
  if (defender?.available && defender.realTimeProtectionEnabled===false) issues.security='caution';
  const [hint, setHint] = React.useState<{label:string; y:number} | null>(null);
  const hideHint = () => setHint(null);
  const showHint = (el:HTMLElement) => {
    const rect = el.getBoundingClientRect();
    setHint({label:el.getAttribute('aria-label') || '', y:rect.top + rect.height/2});
  };
  React.useEffect(()=> {
    setHint(null);
    if (!collapsed) return;
    const close = () => setHint(null);
    const escape = (e:KeyboardEvent) => { if (e.key==='Escape') close(); };
    window.addEventListener('keydown',escape);
    window.addEventListener('resize',close);
    return () => {
      window.removeEventListener('keydown',escape);
      window.removeEventListener('resize',close);
    };
  },[collapsed,activePage]);
  const hints = collapsed ? {
    onMouseEnter:(e:React.MouseEvent<HTMLButtonElement>)=>showHint(e.currentTarget),
    onFocus:(e:React.FocusEvent<HTMLButtonElement>)=>showHint(e.currentTarget),
    onMouseLeave:hideHint, onBlur:hideHint, onClickCapture:hideHint,
  } : {};
  const upgradeCount = catalogUpgradableCount;
  const lang = settings.language || 'tr';
  const dot = (level:'bad'|'caution') => (
    <span data-issue={level} className={`z-10 shrink-0 rounded-full w-2 h-2 ${collapsed?'absolute top-1 right-1':'relative'} ${level==='bad'?'bg-rose-500':'bg-amber-400'}`}>
      <span className="sr-only">{issueText(level)}</span>
    </span>
  );
  const issueText = (level:'bad'|'caution') => level==='bad'
    ? (lang==='en'?'Critical alert':'Kritik uyarı') : (lang==='en'?'Warning':'Uyarı');
  const curVer = releasesReport?.currentVersion || APP_VERSION;
  const hasAppUpdate = Boolean(releasesReport?.hasUpdate);
  const isCurrent = !!releasesReport?.latestVersion && !releasesReport.error && !loadingReleases;
  const versionLabel = hasAppUpdate
    ? `v${releasesReport?.latestVersion} · ${translate(lang, 'topbar.updateAvail')}`
    : isCurrent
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
      {collapsed && hint && createPortal(
        <div id="sidebar-tip" role="tooltip" className="pointer-events-none fixed left-[72px] z-50 -translate-y-1/2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] shadow-lg" style={{top:hint.y}}>
          {hint.label}
        </div>, document.body
      )}
      <nav className="flex-1 min-h-0 flex flex-col gap-2">
        <div onScroll={hideHint} className={`sidebar-scroll flex-1 min-h-0 overflow-y-auto overflow-x-hidden ${
          collapsed ? '[scrollbar-gutter:stable_both-edges]' : 'pr-0.5'
        }`}>
          {groups.map((group, index) => {
            const items = group.items;
            const expanded = collapsed || !closed.includes(group.id);
            const groupIssue = items.some(i=>issues[i.id]==='bad') ? 'bad' : items.some(i=>issues[i.id]) ? 'caution' : null;
            const panelId = 'sidebar-' + group.id;
            const current = activeGroup === group && !expanded;
            return (
              <div key={group.id}>
                {collapsed ? (index > 0 && <div className="mx-2 my-1 border-t border-[var(--border-subtle)]" />) : (
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={panelId}
                    onClick={() => setClosed(ids => ids.includes(group.id)
                      ? ids.filter(id => id !== group.id) : [...ids, group.id])}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider hover:bg-[var(--nav-active-bg)] hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-500 ${current ? 'text-[var(--text-primary)] bg-[var(--nav-active-bg)]' : 'text-[var(--text-secondary)]'}`}
                  >
                    <span lang={lang}>{lang === 'en' ? group.en : group.tr}</span>
                    {!expanded && groupIssue && <span className="ml-auto mr-2 flex">{dot(groupIssue)}</span>}
                    <ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 motion-safe:transition-transform motion-safe:duration-150 ${expanded ? '' : '-rotate-90'}`} />
                  </button>
                )}
                <div id={panelId} hidden={!expanded}>
                  <div className="flex flex-col gap-0.5">
                  {items.map(item => {
                    const Icon = item.icon;
                    const issue = issues[item.id];
                    const active = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        data-page={item.id}
                        aria-label={translate(lang, `nav.${item.id}`)+(issue?' · '+issueText(issue):'')}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => setActivePage(item.id)}
                        {...hints}
                        className={`relative shrink-0 flex items-center gap-3 ${collapsed ? 'justify-center px-0' : 'px-3'} py-2 rounded-xl text-[13px] font-medium transition-colors ${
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
                        {issue && dot(issue)}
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
                              <span className={`absolute ${issue?'bottom-1':'top-1.5'} right-1.5 z-10 w-2 h-2 rounded-full ${dotCls}`} />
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
                </div>
              </div>
            );
          })}
        </div>
        <div className="shrink-0 border-t border-[var(--border-subtle)] pt-2">
          <button
            onClick={() => setActivePage('settings')}
            aria-current={activePage === 'settings' ? 'page' : undefined}
            data-page="settings"
            aria-label={`${translate(lang, 'nav.settings')} · ${versionLabel}`}
            {...hints}
            title={collapsed ? undefined : versionLabel}
            className={`relative w-full flex items-center gap-3 ${collapsed ? 'justify-center px-0' : 'px-3'} py-2 rounded-xl text-left text-[13px] font-medium transition-colors ${
              activePage === 'settings'
                ? 'text-[var(--nav-active-fg)] bg-[var(--nav-active-bg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--nav-active-bg)]'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            {!collapsed && (
              <>
                <span>{translate(lang, 'nav.settings')}</span>
                <span className={`ml-auto min-w-0 flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] ${
                  hasAppUpdate ? 'update-available' : 'bg-[var(--border-subtle)]'
                }`}>
                  {hasAppUpdate && <Download aria-hidden="true" className="w-3 h-3 shrink-0" />}
                  <span className="truncate">{hasAppUpdate ? `v${releasesReport?.latestVersion}` : isCurrent ? translate(lang, 'sidebar.upToDate') : `v${curVer}`}</span>
                </span>
              </>
            )}
            {collapsed && hasAppUpdate && <Download aria-hidden="true" className="absolute top-0 right-0 w-3 h-3 text-emerald-500" />}
          </button>
        </div>
      </nav>
      <div className="shrink-0">
        <button
          aria-label={collapsed ? (lang === 'en' ? 'Expand menu' : 'Menüyü genişlet') : translate(lang, 'nav.collapse')}
          {...hints}
          onClick={onToggle}
          className="w-full flex items-center justify-center gap-2 py-1.5 rounded-xl text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--nav-active-bg)] transition"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          {!collapsed && <span>{translate(lang, 'nav.collapse')}</span>}
        </button>
      </div>
    </motion.aside>
  );
};
