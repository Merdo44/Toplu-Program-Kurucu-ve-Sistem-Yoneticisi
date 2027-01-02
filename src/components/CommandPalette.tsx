import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Command,
  FileText,
  Languages,
  Moon,
  Package,
  Search,
  Sparkles,
  Sun,
  Usb,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { translate } from '../i18n/translations';
import { PageId } from '../types/smp';

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  sublabel?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

import { NAV_ITEMS } from './Sidebar';

const PAGES: PageId[] = [...NAV_ITEMS.map(item => item.id), 'settings'];

export const CommandPalette: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const { setActivePage, catalog, toggleQueueItem, isInQueue, settings, updateSettings, pushToast } =
    useApp();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const lang = settings.language || 'tr';

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const pagesLabel = translate(lang, 'palette.pages');
    const actionsLabel = translate(lang, 'palette.actions');
    const appsLabel = translate(lang, 'palette.apps');

    const pageItems: PaletteItem[] = PAGES.map((id) => ({
      id: `page-${id}`,
      group: pagesLabel,
      label: translate(lang, `nav.${id}`),
      sublabel: id === 'repair' ? (lang === 'en' ? 'SFC · DISM · Restore points' : 'SFC · DISM · Geri yükleme noktaları')
        : id === 'network' ? (lang === 'en' ? 'DNS · Ping · Speed test' : 'DNS · Ping · Hız testi') : undefined,
      icon: <ArrowRight className="w-4 h-4 text-blue-400" />,
      onSelect: () => {
        setActivePage(id);
        onClose();
      },
    }));

    const actionItems: PaletteItem[] = [
      {
        id: 'act-ram',
        group: actionsLabel,
        label: lang === 'en' ? 'Standard RAM Cleaner' : 'Standart RAM Temizleyici',
        sublabel: lang === 'en' ? 'Free standby RAM now' : 'Bekleyen belleği hemen boşalt',
        icon: <Sparkles className="w-4 h-4 text-cyan-400" />,
        onSelect: async () => {
          onClose();
          const res = await window.smp?.monitor?.cleanRam();
          if (res?.success) {
            pushToast(
              lang === 'en' ? 'RAM cache cleaned' : 'RAM önbelleği temizlendi',
              'success',
              lang === 'en'
                ? `${Math.round((res.freedBytes || 0) / 1048576)} MB freed.`
                : `${Math.round((res.freedBytes || 0) / 1048576)} MB boşaltıldı.`
            );
          }
        },
      },
      {
        id: 'act-report',
        group: actionsLabel,
        label: lang === 'en' ? 'Export System Report (HTML/PDF)' : 'Sistem Raporu Oluştur (HTML / PDF)',
        icon: <FileText className="w-4 h-4 text-emerald-400" />,
        onSelect: async () => {
          onClose();
          const res = await window.smp?.toolkit?.exportHtmlReport();
          if (res?.success) pushToast(lang === 'en' ? 'Report generated' : 'Rapor oluşturuldu', 'success', res.filePath);
        },
      },
      {
        id: 'act-ventoy',
        group: actionsLabel,
        label: 'USB & Ventoy / Windows 10-11 ISO',
        icon: <Usb className="w-4 h-4 text-amber-400" />,
        onSelect: () => {
          setActivePage('usb');
          onClose();
        },
      },
      {
        id: 'act-theme',
        group: actionsLabel,
        label:
          settings.theme === 'dark'
            ? lang === 'en' ? 'Switch to Light Theme' : 'Açık Temaya Geç'
            : lang === 'en' ? 'Switch to Dark Theme' : 'Koyu Temaya Geç',
        icon:
          settings.theme === 'dark' ? (
            <Sun className="w-4 h-4 text-amber-300" />
          ) : (
            <Moon className="w-4 h-4 text-indigo-400" />
          ),
        onSelect: () => {
          updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
          onClose();
        },
      },
      {
        id: 'act-lang',
        group: actionsLabel,
        label: lang === 'tr' ? 'Switch language to English (EN)' : 'Dili Türkçeye Çevir (TR)',
        icon: <Languages className="w-4 h-4 text-violet-400" />,
        onSelect: () => {
          updateSettings({ language: lang === 'tr' ? 'en' : 'tr' });
          onClose();
        },
      },
    ];

    const appItems: PaletteItem[] = q
      ? catalog
          .filter((a) => `${a.name} ${a.wingetId} ${a.category}`.toLowerCase().includes(q))
          .slice(0, 8)
          .map((a) => ({
            id: `app-${a.id}`,
            group: appsLabel,
            label: a.name,
            sublabel: isInQueue(a.id)
              ? lang === 'en' ? 'In Queue · Click to remove' : 'Kuyrukta · Kaldırmak için tıkla'
              : lang === 'en' ? 'Click to add to queue' : 'Kuyruğa eklemek için tıkla',
            icon: <Package className="w-4 h-4 text-indigo-400" />,
            onSelect: () => {
              toggleQueueItem(a);
              setActivePage('catalog');
              onClose();
            },
          }))
      : [];

    const all = [...actionItems, ...pageItems, ...appItems];
    if (!q) return [...actionItems, ...pageItems.slice(0, 8)];
    return all.filter((it) => `${it.label} ${it.sublabel || ''} ${it.group}`.toLowerCase().includes(q));
  }, [query, lang, catalog, isInQueue, toggleQueueItem, setActivePage, onClose, settings.theme, updateSettings, pushToast]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      items[activeIndex].onSelect();
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[120] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -10 }}
            transition={{ duration: 0.14 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl glass-card rounded-2xl border border-[var(--border-strong)] smp-dialog shadow-2xl max-h-[90dvh] overflow-y-auto bg-[var(--bg-panel)]"
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border-subtle)]">
              <Search className="w-4 h-4 text-blue-400 shrink-0" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                spellCheck={false}
                placeholder={translate(lang, 'palette.placeholder')}
                className="flex-1 bg-transparent text-sm outline-none"
              />
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-[var(--text-muted)]">
                ESC
              </span>
            </div>

            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {items.length === 0 ? (
                <div className="text-center py-8 text-xs text-[var(--text-muted)]">
                  {translate(lang, 'palette.empty')}
                </div>
              ) : (
                items.map((item, idx) => (
                  <button
                    key={item.id}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.onSelect}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition ${
                      idx === activeIndex
                        ? 'bg-blue-500/20 border border-blue-500/35'
                        : 'border border-transparent hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.icon}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{item.label}</div>
                        {item.sublabel && (
                          <div className="text-[10px] text-[var(--text-muted)] truncate">
                            {item.sublabel}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 text-[var(--text-muted)] shrink-0">
                      {item.group}
                    </span>
                  </button>
                ))
              )}
            </div>

            <div className="px-4 py-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[10px] text-[var(--text-muted)]">
              <span className="flex items-center gap-1">
                <Command className="w-3 h-3" /> Ctrl + K
              </span>
              <span>↑↓ · Enter · Esc</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
