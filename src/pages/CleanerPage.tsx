import { ThemedSelect } from '../components/ThemedSelect';
import { SkeletonLoader } from '../components/SkeletonLoader';
import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  FolderOpen,
  HardDrive,
  Info,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { CleanerScanReport, LargeFileCategory, LargeFileEntry, TreemapNode } from '../types/smp';
import { formatBytes } from '../data/presets';
import { useApp } from '../context/AppContext';
import { InfoHint } from '../components/InfoHint';

const TREEMAP_COLORS = [
  'from-blue-600/80 to-indigo-700/80 border-blue-400/40',
  'from-cyan-600/80 to-teal-700/80 border-cyan-400/40',
  'from-violet-600/80 to-purple-700/80 border-violet-400/40',
  'from-emerald-600/80 to-green-700/80 border-emerald-400/40',
  'from-amber-600/80 to-orange-700/80 border-amber-400/40',
  'from-rose-600/80 to-pink-700/80 border-rose-400/40',
];

const MIN_FOLDER_BYTES = 100 * 1024 * 1024; // 100 MB

type LargeFileFilter = 'recommended' | 'media' | 'game' | 'all';

const CATEGORY_BADGE_MAP: Record<LargeFileCategory, { label: string; cls: string }> = {
  junk: {
    label: 'Gereksiz',
    cls: 'bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300',
  },
  installer: {
    label: 'Kurulum/Arşiv',
    cls: 'bg-cyan-500/15 border-cyan-500/30 text-cyan-700 dark:text-cyan-300',
  },
  media: {
    label: 'Medya',
    cls: 'bg-indigo-500/15 border-indigo-500/30 text-indigo-700 dark:text-indigo-300',
  },
  game: {
    label: 'Oyun',
    cls: 'bg-rose-500/15 border-rose-500/30 text-rose-700 dark:text-rose-300',
  },
  other: {
    label: 'Diğer',
    cls: 'bg-white/10 border-[var(--border-subtle)] text-[var(--text-secondary)]',
  },
};

export const CleanerPage: React.FC = () => {
  const { pushToast, telemetry, setPageActivity, settings } = useApp();
  const isMinimal = (settings.uiStyle || 'minimal') === 'minimal';
  const availableDrives = useMemo(() => {
    const list = (telemetry?.disks || [])
      .map((d) => (d.drive || '').trim().toUpperCase().replace(/[\\/]+$/, ''))
      .filter((d) => /^[A-Z]:$/.test(d))
      .map((d) => `${d}\\`);
    return list.length > 0 ? Array.from(new Set(list)) : ['C:\\'];
  }, [telemetry?.disks]);
  const [report, setReport] = useState<CleanerScanReport | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [scanning, setScanning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [lastFreed, setLastFreed] = useState<number | null>(null);
  const [lastCleanError, setLastCleanError] = useState<string | null>(null);
  const [largeFiles, setLargeFiles] = useState<LargeFileEntry[]>([]);
  const [largeMinMb, setLargeMinMb] = useState<number>(100);
  const [largeQuery, setLargeQuery] = useState('');
  const [largeFilter, setLargeFilter] = useState<LargeFileFilter>('recommended');
  const [selectedGame, setSelectedGame] = useState<string>('all');
  const [scanningLarge, setScanningLarge] = useState(false);
  const [trashingPath, setTrashingPath] = useState<string | null>(null);
  const [treemapPath, setTreemapPath] = useState('C:\\');
  const [treemapNodes, setTreemapNodes] = useState<TreemapNode[]>([]);
  const [scanningTreemap, setScanningTreemap] = useState(false);

  const handleScanTreemap = async (targetPath?: string) => {
    if (!window.smp?.cleaner?.scanTreemap) return;
    const nextPath = targetPath ?? treemapPath;
    setScanningTreemap(true);
    setPageActivity('cleaner', { status: 'running' });
    try {
      const nodes = await window.smp.cleaner.scanTreemap(nextPath);
      setTreemapPath(nextPath);
      setTreemapNodes(Array.isArray(nodes) ? nodes : []);
      setPageActivity('cleaner', { status: 'done' });
    } catch {
      setPageActivity('cleaner', { status: 'error' });
      pushToast('Disk haritası taranamadı', 'error');
    } finally {
      setScanningTreemap(false);
    }
  };

  const treemapUpPath = useMemo(() => {
    const clean = treemapPath.replace(/[\\/]+$/, '');
    if (clean.length <= 2) return null;
    const idx = Math.max(clean.lastIndexOf('\\'), clean.lastIndexOf('/'));
    if (idx <= 2) return `${clean.slice(0, 2)}\\`;
    return clean.slice(0, idx);
  }, [treemapPath]);

  const totalTreemapBytes = useMemo(
    () => treemapNodes.reduce((acc, n) => acc + (n.bytes || 0), 0),
    [treemapNodes]
  );

  const handleScanLargeFiles = async (overrideMb?: number) => {
    if (!window.smp?.cleaner) return;
    const minMb = overrideMb ?? largeMinMb;
    setScanningLarge(true);
    setPageActivity('cleaner', { status: 'running' });
    try {
      const files = await window.smp.cleaner.scanLargeFiles(minMb);
      const safe = Array.isArray(files) ? files : [];
      setLargeFiles(safe);
      setSelectedGame('all');
      const recCount = safe.filter((f) => f.category === 'junk' || f.category === 'installer').length;
      setPageActivity('cleaner', { status: 'done' });
      pushToast(
        'Büyük dosya taraması tamamlandı',
        'success',
        `${safe.length} dosya (${recCount} gereksiz/kurulum önerilen, ${minMb >= 1024 ? '1 GB+' : `${minMb} MB+`}).`
      );
    } catch {
      setPageActivity('cleaner', { status: 'error' });
      pushToast('Büyük dosya taraması başarısız', 'error');
    } finally {
      setScanningLarge(false);
    }
  };

  const largeCategoryCounts = useMemo(() => {
    let recommended = 0;
    let media = 0;
    let game = 0;
    const games = new Map<string, number>();
    for (const f of largeFiles) {
      const cat = f.category || 'other';
      if (cat === 'junk' || cat === 'installer') recommended++;
      else if (cat === 'media') media++;
      else if (cat === 'game') {
        game++;
        const gn = f.gameName || 'Bilinmeyen Oyun';
        games.set(gn, (games.get(gn) || 0) + 1);
      }
    }
    return {
      recommended,
      media,
      game,
      all: largeFiles.length,
      games: Array.from(games.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [largeFiles]);

  const filteredLargeFiles = useMemo(() => {
    const q = largeQuery.trim().toLowerCase();
    return largeFiles.filter((f) => {
      const cat = f.category || 'other';
      if (largeFilter === 'recommended' && cat !== 'junk' && cat !== 'installer') return false;
      if (largeFilter === 'media' && cat !== 'media') return false;
      if (largeFilter === 'game') {
        if (cat !== 'game') return false;
        if (selectedGame !== 'all' && (f.gameName || 'Bilinmeyen Oyun') !== selectedGame) {
          return false;
        }
      }
      if (!q) return true;
      return `${f.name} ${f.path} ${f.gameName || ''}`.toLowerCase().includes(q);
    });
  }, [largeFiles, largeQuery, largeFilter, selectedGame]);

  const totalLargeBytes = useMemo(
    () => filteredLargeFiles.reduce((acc, f) => acc + (f.sizeBytes || 0), 0),
    [filteredLargeFiles]
  );

  const handleTrashLargeFile = async (file: LargeFileEntry) => {
    if (!window.smp?.cleaner) return;
    setTrashingPath(file.path);
    try {
      const res = await window.smp.cleaner.trashFile(file.path);
      if (res.success) {
        setLargeFiles((prev) => prev.filter((f) => f.path !== file.path));
        pushToast('Geri Dönüşüm Kutusuna taşındı', 'success', file.name);
      } else {
        pushToast('Taşınamadı', 'warning', res.error);
      }
    } finally {
      setTrashingPath(null);
    }
  };

  const safeCategories = useMemo(
    () => (Array.isArray(report?.categories) ? report!.categories : []),
    [report]
  );

  const topFolders = useMemo(() => {
    const raw = Array.isArray(report?.topFolders) ? report!.topFolders : [];
    return raw.filter((f) => f.bytes >= MIN_FOLDER_BYTES).sort((a, b) => b.bytes - a.bytes);
  }, [report]);

  const systemFiles = useMemo(
    () => (Array.isArray(report?.systemFiles) ? report!.systemFiles : []),
    [report]
  );

  const wuActiveWarning = Boolean(report?.wuActiveWarning);

  const applyReport = (res: CleanerScanReport | null, preselectSafeOnly = false) => {
    setReport(res);
    const cats = Array.isArray(res?.categories) ? res!.categories : [];
    if (preselectSafeOnly) {
      setSelectedIds(
        new Set(cats.filter((r) => r.bytes > 0 && r.safety === 'safe').map((r) => r.id))
      );
    } else {
      setSelectedIds(new Set(cats.filter((r) => r.bytes > 0).map((r) => r.id)));
    }
  };

  const handleScan = async () => {
    if (!window.smp) return;
    setScanning(true);
    setPageActivity('cleaner', { status: 'running' });
    setLastFreed(null);
    setLastCleanError(null);
    try {
      const res = await window.smp.cleaner.scan();
      applyReport(res, true);
      setPageActivity('cleaner', { status: 'done' });
      const count = Array.isArray(res?.categories) ? res.categories.length : 0;
      pushToast('Tarama tamamlandı', 'info', `${count} kategori analiz edildi.`);
    } catch {
      setPageActivity('cleaner', { status: 'error' });
      pushToast('Tarama başarısız', 'error', 'Disk kategorileri taranamadı.');
    } finally {
      setScanning(false);
    }
  };

  const handleClean = async () => {
    if (!window.smp || selectedIds.size === 0) return;
    setCleaning(true);
    setLastFreed(null);
    setLastCleanError(null);
    setPageActivity('cleaner', { status: 'running' });
    try {
      const res = await window.smp.cleaner.clean(Array.from(selectedIds));
      const freed = res?.freedBytes ?? 0;
      setLastFreed(freed);
      setReport(null);
      setSelectedIds(new Set());
      setPageActivity('cleaner', { status: 'done' });
      pushToast('Temizlik tamamlandı', 'success', `${formatBytes(freed)} alan açıldı.`);
    } catch {
      setLastCleanError(
        'Dosyalar temizlenirken bir hata oluştu. Kullanımdaki veya korumalı dosyalar silinememiş olabilir.'
      );
      setReport(null);
      setSelectedIds(new Set());
      setPageActivity('cleaner', { status: 'error' });
      pushToast('Temizlik başarısız', 'error', 'Dosyalar temizlenirken hata oluştu.');
    } finally {
      setCleaning(false);
    }
  };

  const allSelected =
    safeCategories.length > 0 && safeCategories.every((c) => selectedIds.has(c.id));

  const handleToggleAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(safeCategories.map((c) => c.id)));
    }
  };

  const handleSelectSafeOnly = () => {
    setSelectedIds(
      new Set(safeCategories.filter((c) => c.safety === 'safe').map((c) => c.id))
    );
  };

  const totalSelectedBytes = useMemo(
    () => safeCategories.filter((c) => selectedIds.has(c.id)).reduce((acc, c) => acc + c.bytes, 0),
    [safeCategories, selectedIds]
  );

  const maxBytes = useMemo(
    () => Math.max(1, ...safeCategories.map((c) => c.bytes)),
    [safeCategories]
  );

  const maxFolderBytes = useMemo(
    () => Math.max(1, ...topFolders.map((f) => f.bytes)),
    [topFolders]
  );

  const hiberFile = systemFiles.find((f) => f.name.toLowerCase().includes('hiberfil'));
  const pageFile = systemFiles.find((f) => f.name.toLowerCase().includes('pagefile'));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight flex items-center gap-2">
            <span>Disk Temizleyici</span>
            {isMinimal && (
              <InfoHint text="Tarayıcı önbelleği temizlenirken yalnızca geçici Cache dosyaları silinir; şifreleriniz, açık oturumlarınız, yer imleriniz ve arama geçmişiniz korunur." />
            )}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Win-Forge tarzı güvenli analiz: Temp dosyaları, önbellekler, Windows Update kalıntıları ve C:\ klasör dağılımı.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {safeCategories.length > 0 && (
            <button
              onClick={handleScan}
              disabled={scanning || cleaning}
              className="glass-card px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 hover:border-blue-500/40 disabled:opacity-50"
            >
              {scanning ? (
                <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              {scanning ? 'Analiz Ediliyor...' : 'Yeniden Analiz Et'}
            </button>
          )}
          {safeCategories.length > 0 && (
            <button
              onClick={handleClean}
              disabled={cleaning || scanning || selectedIds.size === 0 || totalSelectedBytes === 0}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold flex items-center gap-2 shadow-glow disabled:opacity-40 transition"
            >
              {cleaning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              Temizle ({formatBytes(totalSelectedBytes)})
            </button>
          )}
        </div>
      </div>

      {/* Freed-space delta celebration banner */}
      {lastFreed !== null && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card rounded-2xl p-4 border-emerald-500/30 bg-emerald-500/10 flex items-center gap-3"
        >
          <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
          <div>
            <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              {formatBytes(lastFreed)} disk alanı başarıyla temizlendi!
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              Kullanımdaki kilitli sistem dosyaları güvenli biçimde atlandı.
            </div>
          </div>
        </motion.div>
      )}

      {/* Clean error banner */}
      {lastCleanError && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card rounded-2xl p-4 border-rose-500/35 bg-rose-500/10 flex items-center gap-3"
        >
          <AlertTriangle className="w-6 h-6 text-rose-400 shrink-0" />
          <div>
            <div className="text-sm font-semibold text-rose-700 dark:text-rose-300">
              Temizlik işlemi başarısız oldu
            </div>
            <div className="text-xs text-[var(--text-secondary)]">{lastCleanError}</div>
          </div>
        </motion.div>
      )}

      {/* Windows Update active warning banner */}
      {wuActiveWarning && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card rounded-2xl p-4 border-amber-500/40 bg-amber-500/10 flex items-start gap-3"
        >
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-semibold text-amber-700 dark:text-amber-300">
              Windows Update Son 2 Saat İçinde Aktifti
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Devam eden veya bekleyen bir güncelleme bozulmasın diye Windows Update önbelleğini temizlerken dikkatli olun.
            </p>
          </div>
        </motion.div>
      )}

      {/* Browser cache safety note */}
      {!isMinimal && (
        <div className="glass-card rounded-2xl px-4 py-3 border border-cyan-500/25 bg-cyan-500/5 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-cyan-700 dark:text-cyan-300 shrink-0 mt-0.5" />
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Tarayıcı önbelleği temizlenirken yalnızca geçici Cache dosyaları silinir; şifreleriniz, açık oturumlarınız, yer imleriniz ve arama geçmişiniz korunur.
          </p>
        </div>
      )}

      {scanning && !safeCategories.length ? <SkeletonLoader variant="cleaner" label="Temizlik alanları taranıyor…"/> : safeCategories.length === 0 ? (
        <div className="glass-card rounded-2xl p-14 flex flex-col items-center justify-center text-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shadow-[0_0_28px_-6px_rgba(6,182,212,0.55)]">
            {scanning ? (
              <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
            ) : (
              <Sparkles className="w-8 h-8 text-cyan-400" />
            )}
          </div>
          <div className="space-y-1.5">
            <h3 className="font-display text-lg font-semibold">
              {scanning ? 'Sistem analiz ediliyor...' : 'Temizlenecek alanları keşfedin'}
            </h3>
            <p className="text-xs text-[var(--text-muted)] max-w-md leading-relaxed">
              {scanning ? (
                <>Gereksiz dosyalar, tarayıcı önbellekleri ve C:\ üzerindeki en büyük klasörler taranıyor...</>
              ) : (
                <>
                  Gereksiz dosyaları, tarayıcı önbelleklerini ve C:\ üzerindeki en büyük klasörleri
                  güvenle ölçmek için aşağıdaki <strong>Analiz Et</strong> butonuna tıklayın.
                </>
              )}
            </p>
          </div>
          <motion.button
            whileHover={scanning ? undefined : { scale: 1.03, y: -1 }}
            whileTap={scanning ? undefined : { scale: 0.97 }}
            data-sel-btn=""
            onClick={handleScan}
            disabled={scanning || cleaning}
            className="mt-1 px-7 py-3 rounded-2xl bg-gradient-to-r from-cyan-500 via-blue-500 to-indigo-600 hover:from-cyan-400 hover:via-blue-400 hover:to-indigo-500 text-white text-sm font-semibold flex items-center gap-2.5 shadow-[0_0_32px_-6px_rgba(6,182,212,0.7)] transition cursor-pointer disabled:opacity-75 disabled:cursor-wait"
          >
            {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            {scanning ? 'Analiz Ediliyor...' : 'Analiz Et'}
          </motion.button>
        </div>
      ) : (
        <div className="space-y-4">
          {safeCategories.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleToggleAll}
                  className="glass-card px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 hover:border-cyan-500/40 transition"
                >
                  {allSelected ? (
                    <>
                      <Square className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      Tümünü Kaldır
                    </>
                  ) : (
                    <>
                      <CheckSquare className="w-3.5 h-3.5 text-cyan-400" />
                      Tümünü Seç
                    </>
                  )}
                </button>
                <button
                  onClick={handleSelectSafeOnly}
                  className="glass-card px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 transition"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Sadece Güvenlileri Seç
                </button>
              </div>
              <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {selectedIds.size} / {safeCategories.length} kategori seçili
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {safeCategories.map((cat) => {
              const checked = selectedIds.has(cat.id);
              const pct = Math.min(100, Math.round((cat.bytes / maxBytes) * 100));
              const isSafe = cat.safety !== 'conditional';
              return (
                <motion.label
                  key={cat.id}
                  layout
                  className={`glass-card rounded-2xl p-4 cursor-pointer flex flex-col gap-2.5 ${
                    checked ? 'border-cyan-500/40 bg-cyan-500/5' : ''
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="relative mt-0.5 shrink-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = new Set(selectedIds);
                          if (checked) next.delete(cat.id);
                          else next.add(cat.id);
                          setSelectedIds(next);
                        }}
                        className="sr-only peer"
                      />
                      <span
                        aria-hidden="true"
                        data-smp-checkbox=""
                        data-checked={checked ? '1' : '0'}
                        className={`w-[18px] h-[18px] rounded-[6px] flex items-center justify-center border transition-all duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--focus-ring)] ${
                          checked
                            ? 'bg-[var(--sel-solid)] border-[var(--sel-solid)] text-[var(--sel-solid-fg)]'
                            : 'border-[var(--border-strong)] bg-white/10 dark:bg-white/5 hover:border-[var(--sel-border)]'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-semibold truncate">{cat.name}</span>
                          {isMinimal && cat.description && <InfoHint text={cat.description} />}
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full border shrink-0 font-medium ${
                              isSafe
                                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                                : 'bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {isSafe ? '🟢 Güvenli' : '🟡 Koşullu'}
                          </span>
                        </div>
                        <span className="text-sm font-bold text-cyan-700 dark:text-cyan-300 tabular-nums shrink-0">
                          {formatBytes(cat.bytes)}
                        </span>
                      </div>
                      {!isMinimal && (
                        <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{cat.description}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        className="h-full bg-gradient-to-r from-cyan-400 to-blue-500"
                      />
                    </div>
                    <span className="text-[10px] text-[var(--text-muted)] tabular-nums shrink-0">
                      {cat.items} öğe
                    </span>
                  </div>
                </motion.label>
              );
            })}
          </div>

          {/* Win-Forge Disk Alanı Analizi */}
          {(topFolders.length > 0 || systemFiles.length > 0) && (
            <div className="glass-card rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-blue-400" />
                  <h2 className="text-sm font-display font-bold">
                    Win-Forge Disk Alanı Analizi (C:\)
                  </h2>
                </div>
                <span className="text-[11px] text-[var(--text-muted)]">
                  100 MB ve üzeri üst düzey klasörler & sistem dosyaları
                </span>
              </div>

              {(hiberFile || pageFile || systemFiles.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {hiberFile && (
                    <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-mono font-semibold">hiberfil.sys</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          Hazırda bekletme sistem dosyası
                        </div>
                      </div>
                      <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
                        {formatBytes(hiberFile.bytes)}
                      </span>
                    </div>
                  )}
                  {pageFile && (
                    <div className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-mono font-semibold">pagefile.sys</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          Sanal bellek disk alanı
                        </div>
                      </div>
                      <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
                        {formatBytes(pageFile.bytes)}
                      </span>
                    </div>
                  )}
                  {!hiberFile &&
                    !pageFile &&
                    systemFiles.map((sf) => (
                      <div
                        key={sf.path}
                        className="rounded-xl bg-white/5 border border-[var(--border-subtle)] p-3 flex items-center justify-between"
                      >
                        <div className="text-xs font-mono font-semibold truncate">{sf.name}</div>
                        <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
                          {formatBytes(sf.bytes)}
                        </span>
                      </div>
                    ))}
                </div>
              )}

              {topFolders.length > 0 && (
                <div className="space-y-2.5">
                  {topFolders.map((folder) => {
                    const pct = Math.max(2, Math.round((folder.bytes / maxFolderBytes) * 100));
                    return (
                      <div key={folder.path} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-1.5 min-w-0 font-medium">
                            <FolderOpen className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                            {folder.drive && (
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-cyan-500/15 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300 shrink-0">
                                {folder.drive}
                              </span>
                            )}
                            <span className="truncate">{folder.path || folder.name}</span>
                          </span>
                          <span className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums shrink-0">
                            {formatBytes(folder.bytes)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.35 }}
                            className="h-full rounded-full bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Large File Finder */}
      <div className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-display font-bold flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-[var(--text-secondary)]" />
              <span>Büyük Dosyalar ({largeMinMb >= 1024 ? '1 GB+' : `${largeMinMb} MB+`})</span>
              {largeFiles.length > 0 && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/5 text-[var(--text-secondary)] border border-[var(--border-subtle)] tabular-nums">
                  {filteredLargeFiles.length} dosya · {formatBytes(totalLargeBytes)}
                </span>
              )}
            </h2>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
              Tüm kullanıcı klasörleri ve ikincil disklerde yer kaplayan en büyük 100 dosyayı bulup güvenle Geri Dönüşüm Kutusuna taşıyın
            </p>
          </div>
          <button
            onClick={() => handleScanLargeFiles()}
            disabled={scanningLarge}
            className="glass-card px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition"
          >
            {scanningLarge ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--text-primary)]" /> : <Search className="w-3.5 h-3.5" />}
            {scanningLarge ? 'Taranıyor...' : 'Büyük Dosyaları Tara'}
          </button>
        </div>

        {/* Size threshold selector pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { mb: 50, label: '50 MB+' },
              { mb: 100, label: '100 MB+' },
              { mb: 250, label: '250 MB+' },
              { mb: 500, label: '500 MB+' },
              { mb: 1024, label: '1 GB+' },
            ].map((opt) => (
              <button
                key={opt.mb}
                data-sel-active={largeMinMb === opt.mb ? '1' : '0'}
                onClick={() => {
                  setLargeMinMb(opt.mb);
                  if (largeFiles.length > 0) handleScanLargeFiles(opt.mb);
                }}
                disabled={scanningLarge}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
                  largeMinMb === opt.mb
                    ? 'bg-[var(--sel-bg)] border-[var(--sel-border)] text-[var(--sel-fg)]'
                    : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {largeFiles.length > 0 && (
            <input
              value={largeQuery}
              onChange={(e) => setLargeQuery(e.target.value)}
              spellCheck={false}
              placeholder="Dosya veya klasör filtrele..."
              className="glass-card px-3 py-1 rounded-lg text-xs outline-none w-52 focus:border-[var(--sel-border)]"
            />
          )}
        </div>

        {/* Smart category filter pills */}
        {largeFiles.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                {
                  id: 'recommended' as LargeFileFilter,
                  label: `Gereksiz & Kurulum (Önerilen) · ${largeCategoryCounts.recommended}`,
                },
                {
                  id: 'media' as LargeFileFilter,
                  label: `Videolar & Medya · ${largeCategoryCounts.media}`,
                },
                {
                  id: 'game' as LargeFileFilter,
                  label: `Oyun Dosyaları · ${largeCategoryCounts.game}`,
                },
                {
                  id: 'all' as LargeFileFilter,
                  label: `Tümü · ${largeCategoryCounts.all}`,
                },
              ]).map((tab) => (
                <button
                  key={tab.id}
                  data-sel-active={largeFilter === tab.id ? '1' : '0'}
                  onClick={() => {
                    setLargeFilter(tab.id);
                    if (tab.id !== 'game') setSelectedGame('all');
                  }}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border transition ${
                    largeFilter === tab.id
                      ? 'bg-[var(--sel-bg)] border-[var(--sel-border)] text-[var(--sel-fg)]'
                      : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {largeFilter === 'game' && largeCategoryCounts.games.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pl-1">
                <span className="text-[11px] text-[var(--text-muted)] mr-1">Oyun seç:</span>
                <ThemedSelect
                  value={selectedGame}
                  onChange={(e) => setSelectedGame(e.target.value)}
                  className="glass-card px-2.5 py-1 rounded-lg text-[11px] font-medium outline-none focus:border-[var(--sel-border)] bg-transparent"
                >
                  <option value="all" className="bg-[var(--bg-card)] text-[var(--text-primary)]">
                    Tüm Oyunlar ({largeCategoryCounts.game})
                  </option>
                  {largeCategoryCounts.games.map(([gn, count]) => (
                    <option key={gn} value={gn} className="bg-[var(--bg-card)] text-[var(--text-primary)]">
                      {gn} ({count})
                    </option>
                  ))}
                </ThemedSelect>
                {largeCategoryCounts.games.slice(0, 6).map(([gn, count]) => (
                  <button
                    key={gn}
                    data-sel-active={selectedGame === gn ? '1' : '0'}
                    onClick={() => setSelectedGame(gn === selectedGame ? 'all' : gn)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-medium border transition ${
                      selectedGame === gn
                        ? 'bg-[var(--sel-bg)] border-[var(--sel-border)] text-[var(--sel-fg)]'
                        : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {gn} ({count})
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {scanningLarge && !largeFiles.length && <SkeletonLoader variant="files" label="Büyük dosyalar taranıyor…"/>}
        {largeFiles.length > 0 && filteredLargeFiles.length === 0 && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] p-4 text-center text-xs text-[var(--text-muted)]">
            Bu kategoride veya aramada eşleşen büyük dosya bulunamadı.
            {largeFilter === 'recommended' && largeCategoryCounts.all > 0 && (
              <button
                onClick={() => setLargeFilter('all')}
                className="ml-2 text-blue-500 dark:text-blue-400 hover:underline font-medium"
              >
                Tümünü göster ({largeCategoryCounts.all})
              </button>
            )}
          </div>
        )}

        {filteredLargeFiles.length > 0 && (() => {
          const maxFileBytes = Math.max(...filteredLargeFiles.map((f) => f.sizeBytes), 1);
          return (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {filteredLargeFiles.map((f) => {
                const pct = Math.max(4, Math.round((f.sizeBytes / maxFileBytes) * 100));
                const badge = CATEGORY_BADGE_MAP[f.category || 'other'];
                const badgeLabel =
                  f.category === 'game' && f.gameName ? `Oyun · ${f.gameName}` : badge.label;
                return (
                  <div key={f.path} className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-semibold truncate">{f.name}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded-full border font-medium shrink-0 ${badge.cls}`}
                          >
                            {badgeLabel}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">{f.path}</div>
                      </div>
                      <span className="text-xs font-bold font-mono text-rose-600 dark:text-rose-300 tabular-nums shrink-0">
                        {formatBytes(f.sizeBytes)}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => window.smp?.cleaner.revealFile(f.path)}
                          title="Klasörde Aç"
                          className="glass-card p-1.5 rounded-lg hover:border-blue-500/40 transition"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleTrashLargeFile(f)}
                          disabled={trashingPath === f.path}
                          title="Geri Dönüşüm Kutusuna Taşı"
                          className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-600 dark:text-rose-300 disabled:opacity-50 transition"
                        >
                          {trashingPath === f.path ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-400"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>

      {/* Visual Disk Map (WizTree Treemap) */}
      <div className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-sm font-display font-bold flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-[var(--text-secondary)]" />
              <span>Görsel Disk Haritası (WizTree Treemap)</span>
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              Diskinizde en çok yer kaplayan klasörleri orantılı renkli bloklar halinde gösterir. Alt klasörlere inmek için herhangi bir kutuya tıklayın, sağdaki klasör simgesiyle Gezgin&apos;de açın.
            </p>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {treemapUpPath && (
                <button
                  onClick={() => handleScanTreemap(treemapUpPath)}
                  disabled={scanningTreemap}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold glass-card hover:border-cyan-500/45 text-cyan-600 dark:text-cyan-300 transition disabled:opacity-50"
                >
                  <ArrowLeft className="w-3 h-3" />
                  Geri
                </button>
              )}
              <div className="inline-flex flex-wrap items-center gap-0.5 px-2.5 py-1 rounded-lg bg-[var(--pill-active-bg)] border border-[var(--pill-active-border)] text-[var(--pill-active-fg)] text-[11px] font-mono">
                {(() => {
                  const parts = treemapPath.replace(/[\\/]+$/, '').split(/[\\/]+/).filter(Boolean);
                  return parts.map((seg, idx) => {
                    const target =
                      idx === 0 ? `${seg}\\` : `${parts[0]}\\${parts.slice(1, idx + 1).join('\\')}`;
                    const isLast = idx === parts.length - 1;
                    return (
                      <React.Fragment key={`${target}-${idx}`}>
                        {idx > 0 && <ChevronRight className="w-3 h-3 opacity-55 shrink-0" />}
                        <button
                          type="button"
                          disabled={scanningTreemap || isLast}
                          onClick={() => handleScanTreemap(target)}
                          className={`px-1 rounded transition ${
                            isLast
                              ? 'text-[var(--pill-active-fg)] font-semibold cursor-default'
                              : 'text-[var(--pill-active-fg)] opacity-75 hover:opacity-100 hover:underline'
                          }`}
                        >
                          {seg}
                        </button>
                      </React.Fragment>
                    );
                  });
                })()}
              </div>
              {totalTreemapBytes > 0 && (
                <span className="text-[10px] font-mono px-2 py-1 rounded-lg bg-white/[0.03] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                  Toplam: {formatBytes(totalTreemapBytes)}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {availableDrives.map((drv) => {
              const isActive = treemapPath.toUpperCase().startsWith(drv.slice(0, 2));
              return (
                <button
                  key={drv}
                  data-sel-active={isActive ? '1' : '0'}
                  onClick={() => handleScanTreemap(drv)}
                  disabled={scanningTreemap}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border transition ${
                    isActive
                      ? 'bg-[var(--pill-active-bg)] border-[var(--pill-active-border)] text-[var(--pill-active-fg)]'
                      : 'glass-card text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {drv.slice(0, 2)}
                </button>
              );
            })}
            <button
              onClick={() => handleScanTreemap()}
              disabled={scanningTreemap}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              {scanningTreemap ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Haritayı Tara
            </button>
          </div>
        </div>

        {scanningTreemap && !treemapNodes.length && <SkeletonLoader variant="treemap" label="Disk haritası taranıyor…"/>}
        {treemapNodes.length > 0 && (() => {
          const hasLarge = treemapNodes.some((n) => n.bytes >= 1024 * 1024);
          const visibleNodes = (hasLarge
            ? treemapNodes.filter((n) => n.bytes >= 1024 * 1024)
            : treemapNodes
          ).slice(0, 14);
          return (
            <div className="flex flex-wrap gap-2">
              {visibleNodes.map((node, i) => {
                const rawPct = totalTreemapBytes > 0 ? (node.bytes / totalTreemapBytes) * 100 : 0;
                const pctLabel = rawPct > 0 && rawPct < 0.1 ? '<%0.1' : `%${rawPct.toFixed(1)}`;
                const basisPct = Math.min(100, Math.max(15, Math.round(rawPct * 1.45)));
                const colorCls = TREEMAP_COLORS[i % TREEMAP_COLORS.length];
                return (
                  <div
                    key={`${node.path}-${i}`}
                    onClick={() => {
                      if (!node.isFileGroup) handleScanTreemap(node.path);
                    }}
                    title={`${node.path} — ${formatBytes(node.bytes)} (${pctLabel})`}
                    style={{
                      flexBasis: `${basisPct}%`,
                      flexGrow: rawPct >= 5 ? Math.max(1, Math.round(rawPct)) : 0,
                      maxWidth: rawPct < 5 ? '260px' : '100%',
                    }}
                    className={`rounded-xl border bg-gradient-to-br ${colorCls} text-white p-3 min-w-[140px] flex flex-col justify-between gap-2 transition hover:brightness-110 ${
                      node.isFileGroup ? 'cursor-default opacity-90' : 'cursor-pointer'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold truncate">{node.name}</span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          window.smp?.cleaner.revealFile(node.path);
                        }}
                        title="Klasörde Aç"
                        className="p-1 rounded-md bg-black/25 hover:bg-black/40 shrink-0"
                      >
                        <FolderOpen className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 text-[11px] font-mono">
                      <span className="font-bold">{formatBytes(node.bytes)}</span>
                      <span className="opacity-85">{pctLabel}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>
    </div>
  );
};
