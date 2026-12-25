import React, { useState } from 'react';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { PageId } from '../types/smp';

const ADMIN_PAGE_REASONS: Partial<Record<PageId, string>> = {
  usb: 'USB bölümleme, Ventoy kurulum/kaldırma ve sıfırlama işlemleri için yönetici izni gerekir.',
  toolkit: 'Kilitli dosya kapatma ve sağ tık menüsü düzenlemeleri için yönetici izni gerekir.',
  cleaner: 'Windows Update önbelleği ve sistem düzeyi geçici dosyaları temizlemek için yönetici izni gerekir.',
  diskHealth: 'NVMe/SATA SMART sağlık verilerinin tamamını okumak için yönetici izni gerekir.',
  monitor: 'Arka plan sistem süreçlerini sonlandırmak ve Standby RAM temizlemek için yönetici izni gerekir.',
  optimizer: 'Güç planı ve Windows kayıt defteri performans ayarları için yönetici izni gerekir.',
  network: 'DNS ayarları, SFC/DISM ve ağ onarım araçları için yönetici izni gerekir.',
  security: 'Windows Defender ayarlarını değiştirmek ve tarama yönetmek için yönetici izni gerekir.',
  privacy: 'Sistem hizmetlerini ve gizlilik ilkelerini düzenlemek için yönetici izni gerekir.',
  drivers: 'Sürücü yedekleme, geri yükleme ve güncelleme işlemleri için yönetici izni gerekir.',
  startup: 'Tüm kullanıcılar için başlangıç girdilerini ve zamanlanmış görevleri yönetmek için yönetici izni gerekir.',
  uninstaller: 'Sistem genelindeki programları ve kalıntıları kaldırmak için yönetici izni gerekir.',
};

export const AdminRequiredBanner: React.FC = () => {
  const { telemetry, activePage, pushToast } = useApp();
  const [busy, setBusy] = useState(false);

  const reason = ADMIN_PAGE_REASONS[activePage];
  if (!telemetry || telemetry.isAdmin || !reason) return null;

  const handleElevate = async () => {
    setBusy(true);
    try {
      const ok = await window.smp?.system.relaunchAdmin();
      if (!ok) pushToast('Yönetici yükseltmesi iptal edildi', 'warning');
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
            Bu bölüm için Yönetici izni gerekiyor
          </span>
          <span className="block text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
            {reason} Uygulama şu an standart kullanıcı yetkisiyle çalışıyor.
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
        Yönetici Olarak Başlat
      </button>
    </div>
  );
};
