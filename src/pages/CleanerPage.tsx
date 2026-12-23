import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CheckSquare,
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
import { CleanerScanReport, LargeFileEntry } from '../types/smp';
import { formatBytes } from '../data/presets';
import { useApp } from '../context/AppContext';

const MIN_FOLDER_BYTES = 100 * 1024 * 1024; // 100 MB

export const CleanerPage: React.FC = () => {
  const { pushToast } = useApp();
  const [report, setReport] = useState<CleanerScanReport | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [scanning, setScanning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [lastFreed, setLastFreed] = useState<number | null>(null);
  const [largeFiles, setLargeFiles] = useState<LargeFileEntry[]>([]);
  const [largeMinMb, setLargeMinMb] = useState<number>(100);
  const [largeQuery, setLargeQuery] = useState('');
  const [scanningLarge, setScanningLarge] = useState(false);
  const [trashingPath, setTrashingPath] = useState<string | null>(null);

  const handleScanLargeFiles = async (overrideMb?: number) => {
    if (!window.smp?.cleaner) return;
    const minMb = overrideMb ?? largeMinMb;
    setScanningLarge(true);
    try {
      const files = await window.smp.cleaner.scanLargeFiles(minMb);
      const safe = Array.isArray(files) ? files : [];
      setLargeFiles(safe);
      pushToast(
        'Büyük dosya taraması tamamlandı',
        'success',
        `${safe.length} dosya bulundu (${minMb >= 1024 ? '1 GB+' : `${minMb} MB+`}).`
      );
    } catch {
      pushToast('Büyük dosya taraması başarısız', 'error');
    } finally {
      setScanningLarge(false);
    }
  };

  const filteredLargeFiles = useMemo(() => {
    const q = largeQuery.trim().toLowerCase();
    if (!q) return largeFiles;
    return largeFiles.filter((f) => `${f.name} ${f.path}`.toLowerCase().includes(q));
  }, [largeFiles, largeQuery]);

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
    setLastFreed(null);
    try {
      const res = await window.smp.cleaner.scan();
      applyReport(res, true);
      const count = Array.isArray(res?.categories) ? res.categories.length : 0;
      pushToast('Tarama tamamlandı', 'info', `${count} kategori analiz edildi.`);
    } catch {
      pushToast('Tarama başarısız', 'error', 'Disk kategorileri taranamadı.');
    } finally {
      setScanning(false);
    }
  };

  const handleClean = async () => {
    if (!window.smp || selectedIds.size === 0) return;
    setCleaning(true);
    try {
      const res = await window.smp.cleaner.clean(Array.from(selectedIds));
      setLastFreed(res?.freedBytes ?? 0);
      pushToast('Temizlik tamamlandı', 'success', `${formatBytes(res?.freedBytes ?? 0)} alan açıldı.`);
      const rescanned = await window.smp.cleaner.scan();
      setReport(rescanned);
    } catch {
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
          <h1 className="text-2xl font-display font-bold tracking-tight">Disk Temizleyici</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Win-Forge tarzı güvenli analiz: Temp dosyaları, önbellekler, Windows Update kalıntıları ve C:\ klasör dağılımı.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {(safeCategories.length > 0 || scanning) && (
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
      <div className="glass-card rounded-2xl px-4 py-3 border border-cyan-500/25 bg-cyan-500/5 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-cyan-700 dark:text-cyan-300 shrink-0 mt-0.5" />
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Tarayıcı önbelleği temizlenirken yalnızca geçici Cache dosyaları silinir; şifreleriniz, açık oturumlarınız, yer imleriniz ve arama geçmişiniz korunur.
        </p>
      </div>

      {safeCategories.length === 0 && !scanning ? (
        <div className="glass-card rounded-2xl p-14 flex flex-col items-center justify-center text-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shadow-[0_0_28px_-6px_rgba(6,182,212,0.55)]">
            <Sparkles className="w-8 h-8 text-cyan-400" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-display text-lg font-semibold">Temizlenecek alanları keşfedin</h3>
            <p className="text-xs text-[var(--text-muted)] max-w-md leading-relaxed">
              Gereksiz dosyaları, tarayıcı önbelleklerini ve C:\ üzerindeki en büyük klasörleri
              güvenle ölçmek için aşağıdaki <strong>Analiz Et</strong> butonuna tıklayın.
            </p>
          </div>
          <motion.button
            whileHover={{ scale: 1.03, y: -1 }}
            whileTap={{ scale: 0.97 }}
            onClick={handleScan}
            disabled={scanning || cleaning}
            className="mt-1 px-7 py-3 rounded-2xl bg-gradient-to-r from-cyan-500 via-blue-500 to-indigo-600 hover:from-cyan-400 hover:via-blue-400 hover:to-indigo-500 text-white text-sm font-semibold flex items-center gap-2.5 shadow-[0_0_32px_-6px_rgba(6,182,212,0.7)] transition cursor-pointer disabled:opacity-50"
          >
            <Search className="w-4 h-4" />
            Analiz Et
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
                        className={`w-[18px] h-[18px] rounded-[6px] flex items-center justify-center border transition-all duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-cyan-500/60 ${
                          checked
                            ? 'bg-gradient-to-br from-cyan-500 to-blue-600 border-cyan-400 text-white shadow-[0_0_10px_-2px_rgba(6,182,212,0.7)]'
                            : 'border-[var(--border-strong)] bg-white/10 dark:bg-white/5 hover:border-cyan-500/50'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-semibold truncate">{cat.name}</span>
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
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{cat.description}</p>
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
              <HardDrive className="w-4 h-4 text-rose-400" />
              <span>Büyük Dosyalar ({largeMinMb >= 1024 ? '1 GB+' : `${largeMinMb} MB+`})</span>
              {largeFiles.length > 0 && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 tabular-nums">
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
            className="glass-card px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:border-rose-500/40 disabled:opacity-50 transition"
          >
            {scanningLarge ? <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-400" /> : <Search className="w-3.5 h-3.5" />}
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
                onClick={() => {
                  setLargeMinMb(opt.mb);
                  if (largeFiles.length > 0) handleScanLargeFiles(opt.mb);
                }}
                disabled={scanningLarge}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
                  largeMinMb === opt.mb
                    ? 'bg-rose-500/20 border-rose-500/40 text-rose-700 dark:text-rose-300'
                    : 'glass-card text-[var(--text-secondary)] hover:border-rose-500/30'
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
              className="glass-card px-3 py-1 rounded-lg text-xs outline-none w-52 focus:ring-2 focus:ring-rose-500/40"
            />
          )}
        </div>

        {filteredLargeFiles.length > 0 && (() => {
          const maxFileBytes = Math.max(...filteredLargeFiles.map((f) => f.sizeBytes), 1);
          return (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {filteredLargeFiles.map((f) => {
                const pct = Math.max(4, Math.round((f.sizeBytes / maxFileBytes) * 100));
                return (
                  <div key={f.path} className="rounded-xl bg-white/[0.03] border border-[var(--border-subtle)] p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold truncate">{f.name}</div>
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
    </div>
  );
};
