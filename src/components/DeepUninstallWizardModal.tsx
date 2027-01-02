import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  File,
  Folder,
  KeyRound,
  Loader2,
  Square,
  X,
} from 'lucide-react';
import { InstalledProgram, LeftoverItem } from '../types/smp';
import { formatBytes } from '../data/presets';
import { useApp } from '../context/AppContext';
import { AppIcon } from './AppIcon';
import { CustomCheckbox } from './CustomCheckbox';

type WizardStep = 1 | 2 | 3 | 4;

const STEP_LABELS: Array<{ step: WizardStep; label: string }> = [
  { step: 1, label: 'Kaldır' },
  { step: 2, label: 'Klasörler' },
  { step: 3, label: 'Kayıt Defteri' },
  { step: 4, label: 'Özet' },
];

interface DeepUninstallWizardModalProps {
  program: InstalledProgram | null;
  initialStep?: 1 | 2;
  onClose: () => void;
  onCompleted?: () => void;
}

const formatProgramSize = (kb: number) => {
  if (!kb || kb <= 0) return '—';
  const mb = kb / 1024;
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(kb)} KB`;
};

export const DeepUninstallWizardModal: React.FC<DeepUninstallWizardModalProps> = ({
  program,
  initialStep = 1,
  onClose,
  onCompleted,
}) => {
  const { pushToast } = useApp();
  const [step, setStep] = useState<WizardStep>(initialStep);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fileLeftovers, setFileLeftovers] = useState<LeftoverItem[]>([]);
  const [regLeftovers, setRegLeftovers] = useState<LeftoverItem[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());
  const [selectedRegs, setSelectedRegs] = useState<Set<string>>(new Set());
  const [wizardMsg, setWizardMsg] = useState('');
  const [summary, setSummary] = useState({
    deletedFolders: 0,
    freedBytes: 0,
    deletedRegKeys: 0,
  });

  const scanSeqRef = useRef(0);

  const scanAndAdvance = async (app: InstalledProgram) => {
    if (!window.smp) return;
    const seq = ++scanSeqRef.current;
    setScanning(true);
    try {
      const found = await window.smp.uninstaller.scanLeftovers(
        app.displayName,
        app.publisher,
        app.installLocation
      );
      if (scanSeqRef.current !== seq) return;
      const safeFound = Array.isArray(found) ? found : [];
      const files = safeFound.filter((f) => f.type !== 'registry');
      const regs = safeFound.filter((f) => f.type === 'registry');
      setFileLeftovers(files);
      setRegLeftovers(regs);
      setSelectedFiles(new Set(files.map((f) => f.path)));
      setSelectedRegs(new Set(regs.map((r) => r.path)));
      setStep(2);
    } catch {
      if (scanSeqRef.current !== seq) return;
      pushToast('Kalıntı taraması başarısız', 'error');
      setStep(2);
    } finally {
      if (scanSeqRef.current === seq) setScanning(false);
    }
  };

  useEffect(() => {
    if (!program) return;
    scanSeqRef.current++;
    setStep(initialStep);
    setScanning(false);
    setBusy(false);
    setFileLeftovers([]);
    setRegLeftovers([]);
    setSelectedFiles(new Set());
    setSelectedRegs(new Set());
    setWizardMsg('');
    setSummary({ deletedFolders: 0, freedBytes: 0, deletedRegKeys: 0 });
    if (initialStep === 2) {
      scanAndAdvance(program);
    }
    return () => {
      scanSeqRef.current++;
    };
  }, [program?.registryKey, program?.id, initialStep]);

  const selectedFilesBytes = useMemo(
    () =>
      fileLeftovers
        .filter((f) => selectedFiles.has(f.path))
        .reduce((acc, f) => acc + (f.sizeBytes || 0), 0),
    [fileLeftovers, selectedFiles]
  );

  if (!program) return null;

  const runUninstallStep = async () => {
    if (!window.smp) return;
    setBusy(true);
    try {
      const res = await window.smp.uninstaller.uninstall(program);
      setWizardMsg(res.message);
      await scanAndAdvance(program);
    } finally {
      setBusy(false);
    }
  };

  const skipToScan = async () => {
    if (!window.smp) return;
    setBusy(true);
    try {
      await scanAndAdvance(program);
    } finally {
      setBusy(false);
    }
  };

  const deleteSelectedFilesAndNext = async () => {
    if (!window.smp) return;
    const toDelete = fileLeftovers.filter((l) => selectedFiles.has(l.path));
    if (toDelete.length === 0) {
      setStep(3);
      return;
    }
    setBusy(true);
    try {
      const res = await window.smp.uninstaller.deleteLeftovers(toDelete);
      setSummary((prev) => ({
        ...prev,
        deletedFolders: prev.deletedFolders + (res?.deletedCount ?? 0),
        freedBytes: prev.freedBytes + (res?.freedBytes ?? 0),
      }));
      pushToast(
        'Dosya kalıntıları temizlendi',
        'success',
        `${res?.deletedCount ?? 0} öğe silindi (${formatBytes(res?.freedBytes ?? 0)}).`
      );
      setStep(3);
    } catch {
      pushToast('Bazı klasörler silinemedi', 'warning');
      setStep(3);
    } finally {
      setBusy(false);
    }
  };

  const deleteSelectedRegsAndFinish = async () => {
    if (!window.smp) return;
    const toDelete = regLeftovers.filter((l) => selectedRegs.has(l.path));
    if (toDelete.length === 0) {
      setStep(4);
      onCompleted?.();
      return;
    }
    setBusy(true);
    try {
      const res = await window.smp.uninstaller.deleteLeftovers(toDelete);
      setSummary((prev) => ({
        ...prev,
        deletedRegKeys: prev.deletedRegKeys + (res?.deletedCount ?? 0),
        freedBytes: prev.freedBytes + (res?.freedBytes ?? 0),
      }));
      pushToast(
        'Kayıt defteri temizlendi',
        'success',
        `${res?.deletedCount ?? 0} anahtar kaldırıldı.`
      );
      setStep(4);
      onCompleted?.();
    } catch {
      pushToast('Bazı kayıtlar silinemedi', 'warning');
      setStep(4);
    } finally {
      setBusy(false);
    }
  };

  const allFilesSelected =
    fileLeftovers.length > 0 && fileLeftovers.every((f) => selectedFiles.has(f.path));
  const toggleAllFiles = () => {
    if (allFilesSelected) {
      setSelectedFiles(new Set());
    } else {
      setSelectedFiles(new Set(fileLeftovers.map((f) => f.path)));
    }
  };

  const allRegsSelected =
    regLeftovers.length > 0 && regLeftovers.every((r) => selectedRegs.has(r.path));
  const toggleAllRegs = () => {
    if (allRegsSelected) {
      setSelectedRegs(new Set());
    } else {
      setSelectedRegs(new Set(regLeftovers.map((r) => r.path)));
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-6">
      <div className="glass-panel w-full max-w-2xl rounded-2xl p-6 smp-dialog shadow-2xl border border-[var(--border-strong)]">
        {/* Header with AppIcon */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AppIcon
              name={program.displayName}
              exePath={program.exePath}
              displayIcon={program.displayIcon}
              size="md"
              className="w-11 h-11"
            />
            <div className="min-w-0">
              <h3 className="font-display font-bold text-lg truncate">
                {program.displayName}
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                4 Adımlı Derin Kaldırma Sihirbazı
                {program.estimatedSizeKb > 0
                  ? ` · ${formatProgramSize(program.estimatedSizeKb)}`
                  : ''}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Visible Stepper Pills */}
        <div className="grid grid-cols-4 gap-2 mt-5">
          {STEP_LABELS.map(({ step: s, label }) => {
            const active = step === s;
            const done = step > s;
            return (
              <div
                key={s}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition ${
                  active
                    ? 'bg-blue-500/20 border-blue-500/50 text-blue-300'
                    : done
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-white/5 border-[var(--border-subtle)] text-[var(--text-muted)]'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                    active
                      ? 'bg-blue-500 text-white'
                      : done
                      ? 'bg-emerald-500 text-white'
                      : 'bg-white/10 text-[var(--text-muted)]'
                  }`}
                >
                  {done ? <Check className="w-3 h-3" /> : s}
                </span>
                <span className="truncate">{label}</span>
              </div>
            );
          })}
        </div>

        {/* Step Body */}
        <div className="mt-5">
          {scanning ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-sm text-[var(--text-secondary)]">
              <Loader2 className="w-7 h-7 animate-spin text-blue-400" />
              <span>Klasörler ve kayıt defteri kalıntıları taranıyor...</span>
            </div>
          ) : step === 1 ? (
            <div className="space-y-4">
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                <strong>Adım 1 — Kaldır:</strong> Önce uygulamanın kendi kaldırma aracı
                çalıştırılacak, ardından sistemde kalan dosya/klasör kalıntıları ve kayıt
                defteri (Regedit) anahtarları adım adım taranacaktır.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={skipToScan}
                  disabled={busy}
                  className="px-3.5 py-2 rounded-xl glass-card text-xs font-medium hover:border-blue-500/40 disabled:opacity-40"
                >
                  Sadece Kalıntı Tara
                </button>
                <button
                  onClick={runUninstallStep}
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-40"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Kaldırmayı Başlat
                </button>
              </div>
            </div>
          ) : step === 2 ? (
            <div className="space-y-3">
              {wizardMsg && (
                <div className="text-xs px-3 py-2 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-300">
                  {wizardMsg}
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  Adım 2 — Dosya & Klasör Kalıntıları ({fileLeftovers.length})
                </div>
                {fileLeftovers.length > 0 && (
                  <button
                    onClick={toggleAllFiles}
                    className="glass-card px-2.5 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 hover:border-cyan-500/40 transition"
                  >
                    {allFilesSelected ? (
                      <>
                        <Square className="w-3 h-3 text-[var(--text-muted)]" />
                        Seçimi Temizle
                      </>
                    ) : (
                      <>
                        <CheckSquare className="w-3 h-3 text-cyan-400" />
                        Tümünü Seç
                      </>
                    )}
                  </button>
                )}
              </div>

              {fileLeftovers.length === 0 ? (
                <div className="py-8 text-center text-sm text-emerald-400">
                  <Check className="w-7 h-7 mx-auto mb-2" />
                  Dosya veya klasör kalıntısı bulunamadı.
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {fileLeftovers.map((l) => {
                    const checked = selectedFiles.has(l.path);
                    return (
                      <label
                        key={l.path}
                        className="flex items-center gap-2.5 p-2 rounded-xl glass-card cursor-pointer text-xs hover:bg-white/5"
                      >
                        <CustomCheckbox
                          checked={checked}
                          onChange={() => {
                            const next = new Set(selectedFiles);
                            if (checked) next.delete(l.path);
                            else next.add(l.path);
                            setSelectedFiles(next);
                          }}
                          tone="cyan"
                        />
                        {l.type === 'folder' ? (
                          <Folder className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        ) : (
                          <File className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        )}
                        <span className="truncate flex-1 font-mono text-[11px]">{l.path}</span>
                        {l.sizeBytes > 0 && (
                          <span className="text-[10px] text-[var(--text-muted)] tabular-nums shrink-0">
                            {formatBytes(l.sizeBytes)}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2">
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  Seçili: {selectedFiles.size} öğe ({formatBytes(selectedFilesBytes)})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setStep(3)}
                    disabled={busy}
                    className="px-3.5 py-2 rounded-xl glass-card text-xs font-medium hover:border-blue-500/40"
                  >
                    Klasörleri Atla
                  </button>
                  <button
                    onClick={deleteSelectedFilesAndNext}
                    disabled={busy}
                    className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-40"
                  >
                    {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Seçili Klasörleri Sil ve Kayıt Defterine Geç
                  </button>
                </div>
              </div>
            </div>
          ) : step === 3 ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  Adım 3 — Kayıt Defteri (Regedit) Kalıntıları ({regLeftovers.length})
                </div>
                {regLeftovers.length > 0 && (
                  <button
                    onClick={toggleAllRegs}
                    className="glass-card px-2.5 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 hover:border-amber-500/40 transition"
                  >
                    {allRegsSelected ? (
                      <>
                        <Square className="w-3 h-3 text-[var(--text-muted)]" />
                        Seçimi Temizle
                      </>
                    ) : (
                      <>
                        <CheckSquare className="w-3 h-3 text-amber-400" />
                        Tümünü Seç
                      </>
                    )}
                  </button>
                )}
              </div>

              {regLeftovers.length === 0 ? (
                <div className="py-8 text-center text-sm text-emerald-400">
                  <Check className="w-7 h-7 mx-auto mb-2" />
                  Kayıt defteri kalıntısı bulunamadı.
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {regLeftovers.map((l) => {
                    const checked = selectedRegs.has(l.path);
                    return (
                      <label
                        key={l.path}
                        className="flex items-center gap-2.5 p-2 rounded-xl glass-card cursor-pointer text-xs hover:bg-white/5"
                      >
                        <CustomCheckbox
                          checked={checked}
                          onChange={() => {
                            const next = new Set(selectedRegs);
                            if (checked) next.delete(l.path);
                            else next.add(l.path);
                            setSelectedRegs(next);
                          }}
                          tone="violet"
                        />
                        <KeyRound className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="truncate flex-1 font-mono text-[11px]">{l.path}</span>
                      </label>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2">
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  Seçili: {selectedRegs.size} anahtar
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setStep(4);
                      onCompleted?.();
                    }}
                    disabled={busy}
                    className="px-3.5 py-2 rounded-xl glass-card text-xs font-medium hover:border-blue-500/40"
                  >
                    Kayıt Defterini Atla
                  </button>
                  <button
                    onClick={deleteSelectedRegsAndFinish}
                    disabled={busy}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold flex items-center gap-2 disabled:opacity-40"
                  >
                    {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Seçili Kayıtları Sil ve Bitir
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-4 space-y-4">
              <div className="flex flex-col items-center text-center gap-2">
                <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
                  <Check className="w-6 h-6" />
                </div>
                <h4 className="text-base font-display font-bold">Adım 4 — Özet</h4>
                <p className="text-xs text-[var(--text-secondary)]">
                  {program.displayName} için derin temizlik işlemi tamamlandı.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="glass-card rounded-xl p-3 text-center">
                  <div className="text-lg font-bold text-cyan-400 tabular-nums">
                    {summary.deletedFolders}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Silinen Klasör/Dosya
                  </div>
                </div>
                <div className="glass-card rounded-xl p-3 text-center">
                  <div className="text-lg font-bold text-emerald-400 tabular-nums">
                    {formatBytes(summary.freedBytes)}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Açılan Alan
                  </div>
                </div>
                <div className="glass-card rounded-xl p-3 text-center">
                  <div className="text-lg font-bold text-amber-400 tabular-nums">
                    {summary.deletedRegKeys}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Silinen Kayıt Anahtarı
                  </div>
                </div>
              </div>

              <div className="flex justify-center pt-1">
                <button
                  onClick={onClose}
                  className="px-6 py-2 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-xs font-semibold transition"
                >
                  Tamam
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
