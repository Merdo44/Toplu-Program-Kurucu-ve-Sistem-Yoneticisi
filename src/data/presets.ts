import { AppCategory } from '../types/smp';

export const CATEGORY_LABELS: Record<AppCategory | 'All', string> = {
  All: 'Tümü',
  Browsers: 'Tarayıcı & İletişim',
  Games: 'Oyun & Medya',
  Dev: 'Geliştirici & AI',
  Hardware: 'Donanım & Sürücü',
  Security: 'Güvenlik',
  Tools: 'Araçlar & Ofis',
  Runtimes: 'Runtime & C++',
};

export const RECOMMENDED_APP_NAMES = new Set<string>([
  'Google Chrome',
  'WhatsApp',
  'Discord',
  'Steam',
  'Microsoft Teams',
  'Epic Games',
  'VLC Media Player',
  'Spotify',
  'Microsoft 365',
  'Visual Studio Code',
  'NVIDIA App',
  'NVIDIA Control Panel',
  'Realtek Audio Control',
  'Intel Graphics Software',
  'HP Support Assistant',
  'Logitech G HUB',
  'Sysinternals Suite',
  'Rufus',
  'Ventoy',
  'Microsoft PowerToys',
  'Everything',
  'Adobe Acrobat Reader',
  'WinRAR',
  'TeamViewer',
  'AnyDesk',
  'Java Runtime Environment',
  'Visual C++ 2015-2022 (x64)',
  'Visual C++ 2015-2022 (x86)',
  'Visual C++ 2013 (x64)',
  'Visual C++ 2013 (x86)',
  'Visual C++ 2012 (x64)',
  'Visual C++ 2012 (x86)',
  'Visual C++ 2010 (x64)',
  'Visual C++ 2010 (x86)',
  'Visual C++ 2008 (x64)',
  'Visual C++ 2008 (x86)',
  'Visual C++ 2005 (x64)',
  'Visual C++ 2005 (x86)',
  '.NET Desktop Runtime 8.0 (x64)',
  '.NET Desktop Runtime 9.0 (x64)',
]);

export function isRecommendedApp(name: string): boolean {
  return RECOMMENDED_APP_NAMES.has(name);
}

export interface CompanionAppPair {
  ids: [string, string];
  title: string;
  reason: string;
}

export const COMPANION_APP_PAIRS: CompanionAppPair[] = [
  {
    ids: ['Guru3D.Afterburner', 'Guru3D.RTSS'],
    title: 'MSI Afterburner ve RTSS Birlikte Çalışır',
    reason:
      'MSI Afterburner ekran kartı ayarlarını ve sensör okumalarını yapar; oyun içinde canlı FPS, GPU/CPU sıcaklığı, kullanım yüzdesi ve frametime göstergesini (OSD) ekrana yazdırmak için RivaTuner Statistics Server (RTSS) gerekir. İkisini aynı anda eklemenizi öneririz.',
  },
];

export interface BundlePreset {
  id: string;
  name: string;
  description: string;
  accent: string;
  appNames: string[];
}

export const BUNDLE_PRESETS: BundlePreset[] = [
  {
    id: 'essentials',
    name: 'Temel Kurulum',
    description: 'Yeni format atılmış PC için olmazsa olmaz araçlar',
    accent: 'from-blue-500 to-cyan-500',
    appNames: [
      'Google Chrome',
      '7-Zip',
      'VLC Media Player',
      'Everything',
      'Adobe Acrobat Reader',
      'Lightshot',
      'Microsoft PowerToys',
      'Visual C++ 2015-2022 (x64)',
      'Visual C++ 2015-2022 (x86)',
    ],
  },
  {
    id: 'gamer',
    name: 'Oyuncu',
    description: 'Oyun başlatıcıları, iletişim ve performans araçları',
    accent: 'from-violet-500 to-fuchsia-500',
    appNames: [
      'Steam',
      'Epic Games',
      'Discord',
      'MSI Afterburner',
      'RivaTuner Statistics Server (RTSS)',
      'Visual C++ 2015-2022 (x64)',
      'Visual C++ 2015-2022 (x86)',
      'Visual C++ 2013 (x64)',
      'Visual C++ 2013 (x86)',
      '.NET Desktop Runtime 8.0 (x64)',
    ],
  },
  {
    id:'office', name:'Ofis', accent:'from-blue-500 to-indigo-500',
    description:'Belgeler, e-posta, toplantılar ve dosya paylaşımı',
    appNames:['LibreOffice','Thunderbird','Microsoft Teams','Microsoft OneDrive','PDF24 Creator','7-Zip'],
  },
  {
    id:'student', name:'Öğrenci', accent:'from-sky-500 to-teal-500',
    description:'Ders notları, ödevler, çevrimiçi dersler ve PDF okuma',
    appNames:['LibreOffice','Obsidian','Zoom Meetings','Adobe Acrobat Reader','VLC Media Player','Mozilla Firefox'],
  },
  {
    id: 'dev',
    name: 'Yazılımcı',
    description: 'Modern kod editörleri, SDK ve AI CLI araçları',
    accent: 'from-emerald-500 to-teal-500',
    appNames: [
      'Visual Studio Code',
      'Git SCM',
      'Python 3.13',
      'C# / .NET SDK',
      'Cursor AI Editor',
      'Claude Code CLI',
      'Everything',
      '7-Zip',
    ],
  },
  {
    id: 'creator',
    name: 'İçerik Üreticisi',
    description: 'Yayın, video kurgu, ses ve tasarım araçları',
    accent: 'from-amber-500 to-orange-500',
    appNames: [
      'OBS Studio',
      'CapCut',
      'GIMP',
      'Blender 3D',
      'HandBrake',
      'ShareX',
      'VLC Media Player',
      'Spotify',
    ],
  },
];

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, i);
  return `${value >= 10 || i === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`;
}

export function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}g ${h}s ${m}dk`;
  if (h > 0) return `${h}s ${m}dk`;
  return `${m}dk`;
}

export function resolveLogoSrc(app: { localLogo: string | null; iconUrl: string }): string | null {
  if (app.localLogo) return `app-logo://${encodeURIComponent(app.localLogo)}`;
  if (app.iconUrl && /^https?:\/\//i.test(app.iconUrl)) return app.iconUrl;
  return null;
}
