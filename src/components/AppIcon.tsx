import React, { useEffect, useMemo, useState } from 'react';
import { CatalogApp } from '../types/smp';
import { useApp } from '../context/AppContext';

export interface AppIconProps {
  name: string;
  exePath?: string;
  displayIcon?: string;
  catalogApp?: CatalogApp;
  className?: string;
  size?: 'sm' | 'md';
}

const MONOGRAM_GRADIENTS = [
  'from-blue-500 to-indigo-600',
  'from-cyan-500 to-blue-600',
  'from-emerald-500 to-teal-600',
  'from-violet-500 to-purple-600',
  'from-amber-500 to-orange-600',
  'from-rose-500 to-pink-600',
  'from-indigo-500 to-sky-500',
  'from-teal-500 to-cyan-600',
];

function getMonogram(name: string): { letters: string; gradient: string } {
  const cleaned = name.replace(/[^\p{L}\p{N}\s]/gu, '').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  let letters = 'AP';
  if (words.length >= 2) {
    letters = (words[0][0] + words[1][0]).toUpperCase();
  } else if (words.length === 1) {
    letters = words[0].slice(0, 2).toUpperCase();
  }
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  const gradient = MONOGRAM_GRADIENTS[Math.abs(hash) % MONOGRAM_GRADIENTS.length];
  return { letters, gradient };
}

const KNOWN_LOCAL_LOGO_FALLBACKS: Array<{ match: string; localLogo: string }> = [
  { match: 'realtek', localLogo: '2379.TW-3cbb6e43.png' },
];

const KNOWN_DOMAIN_FALLBACKS: Array<{ match: string; domain: string }> = [
  { match: 'realtek', domain: 'realtek.com' },
  { match: 'ffmpeg', domain: 'ffmpeg.org' },
  { match: 'file converter', domain: 'file-converter.org' },
  { match: 'ea sports fc', domain: 'ea.com' },
  { match: 'gametranslator', domain: 'github.com' },
  { match: 'yt-dlp', domain: 'github.com' },
];

function findLocalLogoFallback(name: string): string | null {
  const lower = name.toLowerCase();
  for (const entry of KNOWN_LOCAL_LOGO_FALLBACKS) {
    if (lower.includes(entry.match)) {
      return `app-logo://${encodeURIComponent(entry.localLogo)}`;
    }
  }
  return null;
}

function findFallbackDomain(name: string): string | null {
  const lower = name.toLowerCase();
  for (const entry of KNOWN_DOMAIN_FALLBACKS) {
    if (lower.includes(entry.match)) {
      return entry.domain;
    }
  }
  return null;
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
  ({ name, exePath, displayIcon, catalogApp, className = '', size = 'md' }) => {
    const { catalog } = useApp();
    const iconPath = displayIcon || exePath;

    const matchedApp = useMemo(() => {
      if (catalogApp) return catalogApp;
      return findCatalogMatch(name, catalog);
    }, [catalogApp, name, catalog]);

    const monogram = useMemo(() => getMonogram(name), [name]);

    const localLogoSrc = useMemo(() => {
      if (matchedApp?.localLogo) {
        return `app-logo://${encodeURIComponent(matchedApp.localLogo)}`;
      }
      return findLocalLogoFallback(name);
    }, [matchedApp, name]);

    const remoteCandidates = useMemo(() => {
      if (!matchedApp) return [];
      const list: string[] = [];
      if (matchedApp.iconUrl && /^https?:\/\//i.test(matchedApp.iconUrl)) {
        list.push(matchedApp.iconUrl);
      }
      if (matchedApp.domain) {
        list.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(matchedApp.domain)}&sz=128`);
      }
      return list;
    }, [matchedApp]);

    const cacheKey = useMemo(
      () => `app:${matchedApp?.id ?? ''}|icon:${iconPath ?? ''}|name:${normalizeKey(name)}`,
      [matchedApp?.id, iconPath, name]
    );

    const [localFailed, setLocalFailed] = useState(false);
    const [remoteStage, setRemoteStage] = useState(0);
    const [exeIcon, setExeIcon] = useState<string | null>(() =>
      iconPath && iconCache.has(iconPath) ? (iconCache.get(iconPath) ?? null) : null
    );
    const [exeAttempted, setExeAttempted] = useState<boolean>(() =>
      Boolean(iconPath && iconCache.has(iconPath))
    );
    const [domainFallbackFailed, setDomainFallbackFailed] = useState(false);

    const fallbackDomainUrl = useMemo(() => {
      const domain = findFallbackDomain(name);
      return domain
        ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`
        : null;
    }, [name]);

    // Reset stage when identity changes
    useEffect(() => {
      setLocalFailed(false);
      setRemoteStage(0);
      setDomainFallbackFailed(false);
      if (iconPath && iconCache.has(iconPath)) {
        setExeIcon(iconCache.get(iconPath) ?? null);
        setExeAttempted(true);
      } else {
        setExeIcon(null);
        setExeAttempted(false);
      }
    }, [cacheKey, iconPath]);

    // Priority: bundled local logo -> real local .exe/.ico icon -> remote catalog URL/favicon -> known domain -> monogram
    const activeLocalSrc = localLogoSrc && !localFailed ? localLogoSrc : null;
    const needExeIcon = !activeLocalSrc && Boolean(iconPath) && !exeAttempted;

    useEffect(() => {
      if (!needExeIcon || !iconPath) return;
      let cancelled = false;
      getFileIconCached(iconPath).then((res) => {
        if (cancelled) return;
        setExeIcon(res);
        setExeAttempted(true);
      });
      return () => {
        cancelled = true;
      };
    }, [needExeIcon, iconPath]);

    const activeRemoteSrc =
      !activeLocalSrc && !exeIcon && (!iconPath || exeAttempted) && remoteStage < remoteCandidates.length
        ? remoteCandidates[remoteStage]
        : null;

    const resolvedDomainFallback =
      !activeLocalSrc &&
      !exeIcon &&
      !activeRemoteSrc &&
      (!iconPath || exeAttempted) &&
      !domainFallbackFailed
        ? fallbackDomainUrl
        : null;

    const imgSrc = activeLocalSrc ?? exeIcon ?? activeRemoteSrc ?? resolvedDomainFallback;

    const sizeBox = size === 'sm' ? 'w-7 h-7 rounded-lg' : 'w-9 h-9 rounded-xl';
    const imgPad = size === 'sm' ? 'p-1' : 'p-1.5';
    const monoText = size === 'sm' ? 'text-[10px]' : 'text-xs';

    if (!imgSrc) {
      return (
        <div
          className={`smp-monogram shrink-0 bg-gradient-to-br ${monogram.gradient} border border-white/15 flex items-center justify-center overflow-hidden shadow-sm ${sizeBox} ${className}`}
        >
          <span className={`font-display font-bold tracking-tight text-white select-none leading-none ${monoText}`}>
            {monogram.letters}
          </span>
        </div>
      );
    }

    return (
      <div
        className={`shrink-0 bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] flex items-center justify-center overflow-hidden ${sizeBox} ${imgPad} ${className}`}
      >
        <img
          src={imgSrc}
          alt={name}
          onError={() => {
            if (activeLocalSrc) {
              setLocalFailed(true);
            } else if (exeIcon) {
              if (iconPath) iconCache.set(iconPath, null);
              setExeIcon(null);
              setExeAttempted(true);
            } else if (activeRemoteSrc) {
              setRemoteStage((s) => s + 1);
            } else {
              setDomainFallbackFailed(true);
            }
          }}
          className="w-full h-full object-contain"
          loading="lazy"
        />
      </div>
    );
  }
);

AppIcon.displayName = 'AppIcon';
