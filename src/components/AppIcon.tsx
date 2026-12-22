import React, { useEffect, useMemo, useState } from 'react';
import { AppWindow, Package } from 'lucide-react';
import { CatalogApp } from '../types/smp';
import { useApp } from '../context/AppContext';

export interface AppIconProps {
  name: string;
  exePath?: string;
  catalogApp?: CatalogApp;
  className?: string;
  size?: 'sm' | 'md';
}

const iconCache = new Map<string, string | null>();
const inflightRequests = new Map<string, Promise<string | null>>();

function normalizeKey(str: string): string {
  return str
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function findCatalogMatch(name: string, catalog: CatalogApp[]): CatalogApp | undefined {
  const norm = normalizeKey(name);
  if (!norm || norm.length < 2) return undefined;

  let best: CatalogApp | undefined;
  for (const app of catalog) {
    const appNorm = normalizeKey(app.name);
    const regNorm = app.registryName ? normalizeKey(app.registryName) : '';
    const slugNorm = app.slug ? normalizeKey(app.slug) : '';
    if (norm === appNorm || (regNorm && norm === regNorm) || (slugNorm && norm === slugNorm)) {
      return app;
    }
    if (!best && appNorm.length >= 4 && (norm.includes(appNorm) || appNorm.includes(norm))) {
      best = app;
    }
  }
  return best;
}

function getFileIconCached(exePath: string): Promise<string | null> {
  if (iconCache.has(exePath)) {
    return Promise.resolve(iconCache.get(exePath) ?? null);
  }
  const existing = inflightRequests.get(exePath);
  if (existing) return existing;

  const fn = window.smp?.icon?.getFileIcon;
  if (!fn) {
    iconCache.set(exePath, null);
    return Promise.resolve(null);
  }

  const req = fn(exePath)
    .then((res) => {
      const value = res && typeof res === 'string' ? res : null;
      iconCache.set(exePath, value);
      return value;
    })
    .catch(() => {
      iconCache.set(exePath, null);
      return null;
    })
    .finally(() => {
      inflightRequests.delete(exePath);
    });

  inflightRequests.set(exePath, req);
  return req;
}

export const AppIcon: React.FC<AppIconProps> = React.memo(
  ({ name, exePath, catalogApp, className = '', size = 'md' }) => {
    const { catalog } = useApp();

    const matchedApp = useMemo(() => {
      if (catalogApp) return catalogApp;
      return findCatalogMatch(name, catalog);
    }, [catalogApp, name, catalog]);

    const catalogCandidates = useMemo(() => {
      if (!matchedApp) return [];
      const list: string[] = [];
      if (matchedApp.localLogo) {
        list.push(`app-logo://${encodeURIComponent(matchedApp.localLogo)}`);
      }
      if (matchedApp.iconUrl && /^https?:\/\//i.test(matchedApp.iconUrl)) {
        list.push(matchedApp.iconUrl);
      }
      if (matchedApp.domain) {
        list.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(matchedApp.domain)}&sz=128`);
      }
      return list;
    }, [matchedApp]);

    const cacheKey = useMemo(
      () => `app:${matchedApp?.id ?? ''}|exe:${exePath ?? ''}|name:${normalizeKey(name)}`,
      [matchedApp?.id, exePath, name]
    );

    const [stage, setStage] = useState(0);
    const [exeIcon, setExeIcon] = useState<string | null>(() =>
      exePath && iconCache.has(exePath) ? (iconCache.get(exePath) ?? null) : null
    );
    const [exeAttempted, setExeAttempted] = useState<boolean>(() =>
      Boolean(exePath && iconCache.has(exePath))
    );

    // Reset stage when identity changes
    useEffect(() => {
      setStage(0);
      if (exePath && iconCache.has(exePath)) {
        setExeIcon(iconCache.get(exePath) ?? null);
        setExeAttempted(true);
      } else {
        setExeIcon(null);
        setExeAttempted(false);
      }
    }, [cacheKey, exePath]);

    const resolvedCatalogSrc = stage < catalogCandidates.length ? catalogCandidates[stage] : null;
    const needExeIcon = !resolvedCatalogSrc && Boolean(exePath) && !exeAttempted;

    useEffect(() => {
      if (!needExeIcon || !exePath) return;
      let cancelled = false;
      getFileIconCached(exePath).then((res) => {
        if (cancelled) return;
        setExeIcon(res);
        setExeAttempted(true);
      });
      return () => {
        cancelled = true;
      };
    }, [needExeIcon, exePath]);

    const imgSrc = resolvedCatalogSrc ?? exeIcon;

    const sizeBox = size === 'sm' ? 'w-7 h-7 rounded-lg p-1' : 'w-9 h-9 rounded-xl p-1.5';
    const iconSize = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

    return (
      <div
        className={`shrink-0 bg-white/10 dark:bg-slate-800/80 border border-white/10 flex items-center justify-center overflow-hidden ${sizeBox} ${className}`}
      >
        {imgSrc ? (
          <img
            src={imgSrc}
            alt={name}
            onError={() => {
              if (resolvedCatalogSrc) {
                setStage((s) => s + 1);
              } else {
                if (exePath) iconCache.set(exePath, null);
                setExeIcon(null);
                setExeAttempted(true);
              }
            }}
            className="w-full h-full object-contain"
            loading="lazy"
          />
        ) : matchedApp ? (
          <Package className={`${iconSize} text-blue-400`} />
        ) : (
          <AppWindow className={`${iconSize} text-[var(--text-muted)]`} />
        )}
      </div>
    );
  }
);

AppIcon.displayName = 'AppIcon';
