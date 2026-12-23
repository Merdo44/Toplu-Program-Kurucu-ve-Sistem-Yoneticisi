import React from 'react';
import { ExternalLink, Globe, Moon, Store, Sun } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const SettingsPage: React.FC = () => {
  const { settings, updateSettings } = useApp();

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight">Ayarlar</h1>
        <p className="text-xs text-[var(--text-secondary)] mt-1">
          Görünüm, varsayılan kurulum kaynağı ve sistem tercihlerini yönetin.
        </p>
      </div>

      {/* Theme */}
      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="text-sm font-semibold">Tema Görünümü</div>
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => updateSettings({ theme: 'dark' })}
            className={`py-3 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
              settings.theme === 'dark'
                ? 'bg-blue-500/20 border-blue-500/50 text-blue-300'
                : 'border-[var(--border-subtle)] hover:bg-white/5'
            }`}
          >
            <Moon className="w-4 h-4" /> Koyu (Fluent Dark)
          </button>
          <button
            onClick={() => updateSettings({ theme: 'light' })}
            className={`py-3 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
              settings.theme === 'light'
                ? 'bg-blue-500/20 border-blue-500/50 text-blue-600'
                : 'border-[var(--border-subtle)] hover:bg-white/5'
            }`}
          >
            <Sun className="w-4 h-4" /> Açık (Fluent Light)
          </button>
        </div>
      </div>

      {/* Default Source */}
      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="text-sm font-semibold">Varsayılan Kurulum Kaynağı</div>
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => updateSettings({ defaultSource: 'winget' })}
            className={`py-3 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
              settings.defaultSource === 'winget'
                ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                : 'border-[var(--border-subtle)] hover:bg-white/5'
            }`}
          >
            <Globe className="w-4 h-4" /> WinGet / Web
          </button>
          <button
            onClick={() => updateSettings({ defaultSource: 'msstore' })}
            className={`py-3 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
              settings.defaultSource === 'msstore'
                ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300'
                : 'border-[var(--border-subtle)] hover:bg-white/5'
            }`}
          >
            <Store className="w-4 h-4" /> Microsoft Store
          </button>
        </div>
      </div>

      {/* Architecture */}
      <div className="glass-card rounded-2xl p-4 space-y-3">
        <div className="text-sm font-semibold">Varsayılan Mimari</div>
        <div className="grid grid-cols-4 gap-2">
          {([
            ['x64', 'x64 (Önerilen)'],
            ['x86', 'x86 (32-bit)'],
            ['arm64', 'ARM64'],
            ['', 'Otomatik'],
          ] as const).map(([val, label]) => (
            <button
              key={val || 'auto'}
              onClick={() => updateSettings({ defaultArch: val })}
              className={`py-2 px-2 rounded-xl border text-[11px] font-medium transition ${
                settings.defaultArch === val
                  ? 'bg-blue-500/20 border-blue-500/50 text-blue-300'
                  : 'border-[var(--border-subtle)] hover:bg-white/5'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* About */}
      <div className="glass-card rounded-2xl p-4 flex items-center justify-between gap-4">
        <div>
          <div className="text-sm font-semibold">System Manager Pro v2.3.1</div>
          <div className="text-xs text-[var(--text-muted)] mt-0.5">
            Electron + React + TypeScript + Tailwind + Framer Motion
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-1">
            Eski PowerShell sürümü <code className="text-blue-400">legacy/</code> klasöründe korunuyor.
          </div>
        </div>
        <button
          onClick={() =>
            window.smp?.system.openExternal(
              'https://github.com/Merdo44/Toplu-Program-Kurucu-ve-Sistem-Yoneticisi'
            )
          }
          className="glass-card px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 hover:border-blue-500/40 shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" /> GitHub
        </button>
      </div>
    </div>
  );
};
